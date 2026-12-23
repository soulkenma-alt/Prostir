// Единый валидатор кухни (ТЗ «Мебель → Кухня» v1.1, §15): плита и столешница, вытяжка и варочная поверхность,
// обрамление холодильника, мойка и вырез, варочная и вырез, неизвестный старый модуль. Уровни: error → critical,
// warning/info → note. Код ошибки — в тексте и в ключе. Ничего не проверяется по придуманным нормам: только по
// данным, введённым для конкретной модели; нет данных — «не проверено». Без React и Konva.
import { cabinetOf, cornerSideOf, frameOf } from '../../model/cabinet';
import { kitchenGaps } from './fillers';
import { isSolidWall } from '../../model/wallKind';
import { applianceBase } from '../../model/appliance';
import { pointPos } from '../../model/eng';
import { pointType } from '../../model/engCatalog';
import { getDerived } from '../derived';
import { fridgeGaps, isFreestandingFridge } from '../../model/fridgeFit';
import { fridgeDoorCheck } from './fridgeDoor';

const GAP_NAMES = { side: 'сбоку', top: 'сверху', rear: 'сзади' } as const;
import { moduleTypeOf } from '../../model/moduleRegistry';
import { changedGuides, kitchensOf } from '../../model/kitchenLayout';
import {
  cooktopZ,
  HEAT_NAMES,
  heatSourceOf,
  HOOD_HOUSING,
  HOOD_NAMES,
  hoodKindOf,
  housingModeFor,
  isCooker,
  isCooktop,
  isFreeFridge,
  isFridgeSurround,
  isHob,
  isHood,
  isHoodHousing,
  isSinkObject,
  linkedOf,
  requiredClearance,
} from '../../model/kitchenAppliance';
import type { Countertop, FurnitureItem, Point, Variant } from '../../model/types';
import { cutoutPolygon } from './countertop';
import { counterContours, overlap, topOf, underCounter } from './countertopBuild';
import { bowlPanelHits } from './sinkObjectFit';
import type { WarningFix } from '../furniture/clearance';
import { axes, footprint, toLocal, toWorld } from '../furniture/furniture';
import { furniturePieces } from '../furniture/furnitureShape';
import { pointInPolygon, signedArea } from '../polygon';
import type { PlanWarning } from '../furniture/clearance';
import { cabinetParts } from '../furniture/cabinetParts';
import { dishwasherChecks } from './dishwasherChecks';
import { isBought } from '../../model/ownership';

export interface KitchenIssue {
  code: string;
  level: 'error' | 'warning' | 'info';
  text: string;
  ids: string[];
  polygon?: Point[];
  /** Кнопка исправления в списке ⚠. */
  fix?: WarningFix;
  fixes?: WarningFix[];
}

/** Наименьшее расстояние между контурами (по вершинам и сторонам). */
function polyGap(a: Point[], b: Point[]): number {
  if (a.some((p) => pointInPolygon(p, b)) || b.some((p) => pointInPolygon(p, a))) return 0;
  const one = (p: Point[], q: Point[]) => Math.min(...p.map((x) => Math.min(...q.map((s, i) => segDist(x, s, q[(i + 1) % q.length])))));
  return Math.min(one(a, b), one(b, a));
}

/**
 * Нижние модули, поставленные вручную: ряды без столешницы (кнопка «Столешница по модулям») и ряд разной высоты
 * (кнопка «Выровнять»). Ряд — модули под столешницу, стоящие вплотную (≤ 25 мм).
 */
function lowerRowChecks(v: Variant, items: FurnitureItem[]): KitchenIssue[] {
  const out: KitchenIssue[] = [];
  const lows = items.filter(underCounter);
  if (!lows.length) return out;
  const fps = new Map(lows.map((f) => [f.id, footprint(f)]));
  // ряды: связные группы вплотную стоящих
  const seen = new Set<string>();
  const rows: FurnitureItem[][] = [];
  for (const f of lows) {
    if (seen.has(f.id)) continue;
    const row: FurnitureItem[] = [];
    const stack = [f];
    seen.add(f.id);
    while (stack.length) {
      const a = stack.pop()!;
      row.push(a);
      for (const b of lows) if (!seen.has(b.id) && polyGap(fps.get(a.id)!, fps.get(b.id)!) <= 25) (seen.add(b.id), stack.push(b));
    }
    rows.push(row);
  }
  const cts = Object.values(v.countertops ?? {});
  for (const row of rows) {
    if (!row.some((f) => cabinetOf(f))) continue; // одна техника без шкафов — не кухонный ряд
    const poly = row.length === 1 ? fps.get(row[0].id)! : undefined;
    // разная высота: столешница одним уровнем не ляжет
    const tops = [...new Set(row.map((f) => Math.round(topOf(f))))].sort((a, b) => a - b);
    if (tops.length > 1 && tops[tops.length - 1] - tops[0] > 3) {
      const count = (h: number) => row.filter((f) => Math.round(topOf(f)) === h).length;
      out.push({
        code: 'ROW_HEIGHT_MISMATCH',
        level: 'warning',
        ids: row.map((f) => f.id),
        polygon: poly,
        text: `Нижние модули в ряду разной высоты: ${tops.map((h) => `${h} мм (${count(h)})`).join(', ')} — столешница одним уровнем не ляжет; часто так бывает, когда модули поставлены с разными профилями размеров`,
        fix: { kind: 'alignHeight', ids: row.map((f) => f.id), label: 'выровнять по профилю' },
      });
    }
    // без столешницы: модуль не накрыт ни одной столешницей хотя бы наполовину
    const bare = row.filter((f) => {
      const fp = fps.get(f.id)!;
      const a = Math.abs(signedArea(fp));
      return !cts.some((c) => overlap(fp, c.points) > 0.5 * a);
    });
    if (!bare.length || !bare.some((f) => cabinetOf(f))) continue;
    let ids = bare.map((f) => f.id);
    let polygon = poly;
    try {
      const b = counterContours(bare, 20);
      if (b.pieces.length === 1) polygon = b.pieces[0].points;
    } catch {
      /* контур не нужен для сообщения */
    }
    ids = [...new Set(ids)];
    out.push({
      code: 'COUNTERTOP_MISSING',
      level: 'info',
      ids,
      polygon,
      text: `Нижние модули без столешницы (${bare.length} шт.) — на плане и в 3D видны открытые короба`,
      fix: { kind: 'countertop', ids, label: 'столешница по модулям' },
    });
  }
  return out;
}

const area = (p: Point[]) => Math.abs(signedArea(p));
const center = (f: FurnitureItem): Point => ({ x: f.x, y: f.y });
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const mm = (x: number) => `${Math.round(x)} мм`;
/** Розетка «рядом» с прибором — в плане не дальше 1 м от его контура. */
const SOCKET_REACH = 1000;
function segDist(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

/** Варочная под вытяжкой: пересечение в плане, иначе ближайшая в пределах 600 мм. */
function cooktopUnder(hood: FurnitureItem, cooktops: FurnitureItem[]): FurnitureItem | undefined {
  const hp = footprint(hood);
  const over = cooktops.filter((c) => overlap(hp, footprint(c)) > 0.2 * area(footprint(c)));
  const pool = over.length ? over : cooktops.filter((c) => dist(center(c), center(hood)) < 600);
  return pool.sort((a, b) => dist(center(a), center(hood)) - dist(center(b), center(hood)))[0];
}

/** Столешницы, лежащие рядом с предметом (в плане касаются или ближе 60 мм). */
function countertopsNear(v: Variant, f: FurnitureItem): Countertop[] {
  const fp = footprint(f);
  const grow = fp.map((q) => ({ x: f.x + (q.x - f.x) * 1.15, y: f.y + (q.y - f.y) * 1.15 }));
  return Object.values(v.countertops ?? {}).filter((c) => overlap(grow, c.points) > 1);
}

export function kitchenChecks(v: Variant): KitchenIssue[] {
  const out: KitchenIssue[] = [];
  const items = Object.values(v.furniture);
  const cooktops = items.filter(isCooktop);

  // ── столешницы одна на другой (13.12.2026: повторное «по модулям» клало вторую поверх) — лишнюю (позднюю) удалить
  const cts = Object.values(v.countertops ?? {});
  for (let i = 0; i < cts.length; i++)
    for (let j = i + 1; j < cts.length; j++) {
      const A = cts[i];
      const B = cts[j];
      if (Math.abs(A.elevation - B.elevation) > A.thickness + B.thickness) continue;
      const small = Math.min(area(A.points), area(B.points));
      if (overlap(A.points, B.points) < 0.5 * small) continue;
      out.push({
        code: 'COUNTERTOP_OVERLAP',
        level: 'warning',
        ids: [A.id, B.id], // ключ ⚠ уникален по паре; мебели с такими id нет — подсветки не будет
        polygon: B.points,
        text: `Столешницы «${A.name}» и «${B.name}» лежат одна на другой — лишнюю удалите`,
        fix: { kind: 'deleteCountertop', ids: [B.id], label: `удалить «${B.name}»` },
      });
    }

  // ── газ (решение 26.11.2026): газовой плите / варочной нужен вывод газа на плане
  const gasPoints = Object.values(v.points ?? {}).filter((p) => pointType(p.type)?.system === 'gas' && p.type !== 'gasMeter');
  if (!gasPoints.length)
    for (const f of cooktops.filter((x) => heatSourceOf(x) === 'gas' || heatSourceOf(x) === 'mixed'))
      if (!f.storageOnly)
        out.push({
          code: 'GAS_NO_POINT',
          level: 'warning',
          ids: [f.id],
          polygon: footprint(f),
          text: `«${f.name}» (газ): на плане нет вывода газа — добавьте точку «Вывод газа» (Инженерия → Газ). Подводку согласуйте с газовой службой`,
        });
  for (const f of cooktops.filter((x) => isHob(x) && heatSourceOf(x) === 'gas' && !x.storageOnly))
    out.push({
      code: 'UNVERIFIED_APPLIANCE_VENTILATION',
      level: 'warning',
      ids: [f.id],
      polygon: footprint(f),
      text: `«${f.name}»: газовая — подключение, вентиляция и отступы до боковых шкафов и стен — по инструкции модели и местным правилам; в программе не проверены`,
    });

  // ── плита (отдельностоящая): столешница не проходит сквозь, разница уровней, газ (§7.2)
  for (const f of items.filter(isCooker)) {
    const fp = footprint(f);
    const heat = heatSourceOf(f);
    for (const c of Object.values(v.countertops ?? {})) {
      const o = overlap(fp, c.points);
      if (o > 0.05 * area(fp))
        out.push({
          code: 'WORKTOP_INTERSECTS_COOKER',
          level: 'error',
          ids: [f.id],
          polygon: fp,
          text: `«${c.name}» проходит через плиту «${f.name}» — над отдельностоящей плитой столешницу обрывают: две части слева и справа («По нижним модулям» строит так сама)`,
        });
    }
    const near = countertopsNear(v, f).filter((c) => overlap(fp, c.points) <= 0.05 * area(fp));
    const top = cooktopZ(f);
    const lv = near.map((c) => c.elevation + (c.thickness ?? 38));
    const diff = lv.length ? Math.max(...lv.map((z) => Math.abs(z - top))) : 0;
    if (diff >= 1)
      out.push({
        code: 'WORKTOP_COOKER_LEVEL_DIFFERENCE',
        level: diff > 20 ? 'warning' : 'info',
        ids: [f.id],
        polygon: fp,
        text: `Плита «${f.name}» ${mm(top)}, столешница рядом ${mm(lv[0])} — разница ${mm(diff)}. Габарит плиты не меняется; регулировка ножками — только если модель это допускает`,
      });
    if ((heat === 'gas' || heat === 'mixed') && !f.storageOnly)
      out.push({
        code: 'UNVERIFIED_APPLIANCE_VENTILATION',
        level: 'warning',
        ids: [f.id],
        polygon: fp,
        text: `«${f.name}» (${HEAT_NAMES[heat]}): подключение газа, вентиляция и допустимые расстояния до боковых панелей — по инструкции модели и местным правилам; в программе не проверены`,
      });
  }

  // ── варочная панель: вырез по данным модели, не по габариту (§7.3)
  for (const f of items.filter(isHob)) {
    const fp = footprint(f);
    const ct = Object.values(v.countertops ?? {}).find((c) => overlap(fp, c.points) > 0.5 * area(fp));
    const hasCut = ct?.cutouts?.some((x) => x.kind === 'hob' && overlap(cutoutPolygon(ct, x), fp) > 0);
    if (!f.install?.cutout && !hasCut)
      out.push({
        code: 'WORKTOP_CUTOUT_UNKNOWN',
        level: 'warning',
        ids: [f.id],
        polygon: fp,
        text: `«${f.name}»: вырез в столешнице не задан — введите размеры выреза из инструкции модели (из габарита панели он не выводится)`,
      });
  }

  // ── вытяжка над варочной (§8.4, §8.5) и шкаф под вытяжку (§8.2)
  for (const h of items.filter(isHood)) {
    const kind = hoodKindOf(h);
    const housing = linkedOf(v.furniture, h);
    const fp = footprint(h);
    if (housing && isHoodHousing(housing)) {
      const mode = housing.housingMode ?? housingModeFor(kind);
      if (HOOD_HOUSING[kind] === 'none' || (mode && mode !== housingModeFor(kind)))
        out.push({
          code: 'HOOD_HOUSING_MISMATCH',
          level: 'error',
          ids: [h.id, housing.id],
          polygon: fp,
          text: `«${housing.name}» не подходит к вытяжке «${HOOD_NAMES[kind]}»: ${HOOD_HOUSING[kind] === 'none' ? 'этой конструкции шкаф не нужен' : 'выберите другой режим шкафа'}`,
        });
      // воздуховод через полки шкафа (§8.3)
      const duct = h.install?.duct;
      if (duct && duct.width > 0 && duct.depth > 0) {
        const c = cabinetOf(housing);
        if (c) {
          const dc = { x: h.x + axes(h).ux.x * (duct.x ?? 0), y: h.y + axes(h).ux.y * (duct.x ?? 0) };
          const loc = toLocal(housing, dc);
          const shelves = cabinetParts(housing, c).filter((p) => p.role === 'shelf');
          const hit = shelves.filter((p) => {
            const xs = p.poly.map((q) => q.x);
            const ys = p.poly.map((q) => q.y);
            return Math.min(...xs) < loc.x + duct.width / 2 && Math.max(...xs) > loc.x - duct.width / 2 && Math.min(...ys) < loc.y + duct.depth / 2 && Math.max(...ys) > loc.y - duct.depth / 2;
          });
          if (hit.length)
            out.push({
              code: 'DUCT_SHELF_COLLISION',
              level: 'error',
              ids: [h.id, housing.id],
              polygon: footprint(housing),
              text: `Воздуховод вытяжки проходит через ${hit.length === 1 ? 'полку' : `${hit.length} полки`} «${housing.name}» — вырежьте отверстие в полке, уберите или сдвиньте её`,
            });
        }
      }
    } else if (HOOD_HOUSING[kind] === 'required')
      out.push({
        code: 'HOOD_HOUSING_MISMATCH',
        level: 'warning',
        ids: [h.id],
        polygon: fp,
        text: `«${h.name}» (${HOOD_NAMES[kind].toLowerCase()}) ставится в шкаф — добавьте «Шкаф под вытяжку» (кнопка в панели вытяжки)`,
      });

    const ck = cooktopUnder(h, cooktops);
    if (!ck) {
      // варочную передвинули, а вытяжка осталась (§21.7): предложить перенести вытяжку (только её и её шкаф, не всю кухню)
      const near = cooktops
        .filter((c) => Math.abs((((c.rotation - h.rotation) % 360) + 360) % 360) < 1 && dist(center(c), center(h)) < 3000)
        .sort((a, b) => dist(center(a), center(h)) - dist(center(b), center(h)))[0];
      if (near)
        out.push({
          code: 'HOOD_NOT_OVER_HOB',
          level: 'warning',
          ids: [h.id, near.id],
          polygon: fp,
          text: `Под вытяжкой «${h.name}» нет варочной — «${near.name}» в ${mm(dist(center(near), center(h)))}: перенесите вытяжку к ней (и проверьте верхний ряд, воздуховод)`,
          fix: { kind: 'hoodToHob', ids: [h.id, near.id], label: 'вытяжку — к варочной' },
        });
      continue;
    }
    const heat = heatSourceOf(ck);
    const req = requiredClearance(h.install, ck.install, heat);
    const actual = h.elevation - cooktopZ(ck);
    if (!req)
      out.push({
        code: 'UNVERIFIED_HOOD_CLEARANCE',
        level: 'warning',
        ids: [h.id, ck.id],
        polygon: fp,
        text: `Вытяжка «${h.name}» над «${ck.name}» (${HEAT_NAMES[heat]}): сейчас ${mm(actual)}. Укажите минимальное расстояние из инструкции к выбранной вытяжке и плите — без него не проверено`,
      });
    else if (actual < req.value)
      out.push({
        code: 'HOOD_CLEARANCE_TOO_SMALL',
        level: 'error',
        ids: [h.id, ck.id],
        polygon: fp,
        text: `Вытяжка «${h.name}» ниже требуемого: сейчас ${mm(actual)}, нужно не меньше ${mm(req.value)} (${HEAT_NAMES[heat]}) — не хватает ${mm(req.value - actual)}`,
      });
    else if (req.partial)
      out.push({
        code: 'UNVERIFIED_HOOD_CLEARANCE',
        level: 'warning',
        ids: [h.id, ck.id],
        polygon: fp,
        text: `Вытяжка «${h.name}»: ${mm(actual)} ≥ ${mm(req.value)} — проверено частично: требование задано только у ${h.install?.hoodMinClearance ? 'вытяжки' : 'плиты'}`,
      });
    // центр вытяжки по оси варочной
    const off = Math.abs((ck.x - h.x) * axes(h).ux.x + (ck.y - h.y) * axes(h).ux.y);
    if (off > 20)
      out.push({
        code: 'HOOD_ALIGNMENT_WARNING',
        level: 'info',
        ids: [h.id, ck.id],
        polygon: fp,
        text: `Центр вытяжки «${h.name}» смещён от центра «${ck.name}» на ${mm(off)} — можно выровнять`,
        fix: { kind: 'hoodToHob', ids: [h.id, ck.id], label: 'вытяжку — к варочной' },
      });
  }

  // ── обычный холодильник в обрамлении (§7.6, §16.5)
  for (const s of items.filter(isFridgeSurround)) {
    const sp = footprint(s);
    const fr =
      items.find((x) => x.host?.cabinetId === s.id && isFreestandingFridge(x)) ??
      items.find((x) => (isFreeFridge(x) || isFreestandingFridge(x)) && overlap(footprint(x), sp) > 0.3 * area(footprint(x)));
    if (!fr) continue;
    const c = cabinetOf(s);
    if (!c) continue;
    const g = fridgeGaps(s.fridgeFit, fr);
    const frame = frameOf(s, c);
    const inner = frame.x1 - frame.x0;
    const innerH = frame.z1 - frame.z0;
    const needW = fr.width + 2 * g.side;
    const needH = fr.height + g.top;
    // холодильник не должен пересекать боковины и верх (ни в плане, ни в 3D)
    // причина (по какому размеру и на сколько) и что можно сделать (сценарий Д)
    const fix = (shortW: boolean, shortH: boolean) => {
      const fit = s.fridgeFit;
      if (fit?.auto === false) return 'включите «Подгонку под холодильник» в панели обрамления — размеры подстроятся сами';
      const locked = [shortW && fit?.locks?.includes('width') ? 'ширины' : '', shortH && fit?.locks?.includes('height') ? 'высоты' : ''].filter(Boolean);
      if (locked.length) return `снимите закрепление ${locked.join(' и ')} в «Подгонке под холодильник» — обрамление подрастёт само`;
      return `обрамлению некуда расти${shortH ? ' (высота упирается в верхний ряд или потолок)' : ''} — освободите место рядом (сдвиньте или уменьшите соседний модуль) или выберите холодильник ${shortW && shortH ? 'меньше' : shortW ? 'уже' : 'ниже'}`;
    };
    const by = (dw: number, dh: number) => [dw > 0.5 ? `по ширине на ${mm(dw)}` : '', dh > 0.5 ? `по высоте на ${mm(dh)}` : ''].filter(Boolean).join(' и ');
    if (fr.width > inner + 0.5 || fr.height > innerH + 0.5)
      out.push({
        code: 'FRIDGE_SURROUND_TOO_SMALL',
        level: 'error',
        ids: [s.id, fr.id],
        polygon: sp,
        text: `«${fr.name}» ${mm(fr.width)} × ${mm(fr.height)} не входит в «${s.name}» (ниша ${mm(inner)} × ${mm(innerH)}): не хватает ${by(fr.width - inner, fr.height - innerH)}. Что можно: ${fix(fr.width > inner + 0.5, fr.height > innerH + 0.5)}`,
      });
    else if (needW > inner + 0.5 || needH > innerH + 0.5)
      out.push({
        code: 'FRIDGE_SURROUND_GAPS',
        level: 'warning',
        ids: [s.id, fr.id],
        polygon: sp,
        text: `«${s.name}»: холодильник входит, но без воздушных зазоров — перегрев и шум (нужно ${mm(needW)} × ${mm(needH)}, ниша ${mm(inner)} × ${mm(innerH)}, не хватает ${by(needW - inner, needH - innerH)}). Что можно: ${fix(needW > inner + 0.5, needH > innerH + 0.5)}`,
      });
    const pre = (['side', 'top', 'rear'] as const).filter((k) => g.source[k] === 'preliminary');
    if (pre.length)
      out.push({
        code: 'FRIDGE_SURROUND_UNVERIFIED',
        level: 'warning',
        ids: [s.id, fr.id],
        polygon: sp,
        text: `«${s.name}»: зазоры ${pre.map((k) => GAP_NAMES[k]).join(', ')} — предварительные, сверьте с инструкцией холодильника`,
      });
    // выступ — по фактическому положению: передняя грань холодильника против передней кромки боковин
    const protr = toLocal(s, { x: fr.x, y: fr.y }).y + fr.depth / 2 - s.depth / 2;
    if (protr > 0.5)
      out.push({
        code: 'FRIDGE_PROTRUSION',
        level: 'info',
        ids: [s.id, fr.id],
        polygon: footprint(fr),
        text: `«${fr.name}» выступает из «${s.name}» на ${mm(protr)} — так дверь открывается, не задевая боковину; проверьте проход`,
      });
    const dc = fridgeDoorCheck(v, fr, s);
    if (dc.status !== 'ok') {
      // что можно: перевесить дверь (если с другой стороны свободно), иначе — отступ от препятствия
      const other = dc.hinge === 'left' ? 'right' : 'left';
      const alt = fridgeDoorCheck(v, fr, { ...s, fridgeFit: { ...s.fridgeFit, hinge: other } });
      const rank = { ok: 2, drawers: 1, door: 0 } as const;
      const doFix =
        rank[alt.status] > rank[dc.status]
          ? `перевесьте дверь петлями ${other === 'left' ? 'слева' : 'справа'} («Петли» в панели обрамления, если модель это позволяет) — тогда откроется на ${alt.max}°`
          : `отодвиньте обрамление от препятствия (добор 50–100 мм) или выдвиньте холодильник вперёд`;
      if (dc.status === 'door')
        out.push({
          code: 'FRIDGE_DOOR_BLOCKED',
          level: 'error',
          ids: [s.id, fr.id],
          polygon: footprint(fr),
          text: `Дверь «${fr.name}» открывается только на ${dc.max}° (нужно ${dc.need.door}°) — мешает ${dc.blocker}. Что можно: ${doFix}`,
        });
      else
        out.push({
          code: 'FRIDGE_DRAWERS_BLOCKED',
          level: 'warning',
          ids: [s.id, fr.id],
          polygon: footprint(fr),
          text: `Дверь «${fr.name}» открывается на ${dc.max}°, а ящики выдвигаются при ${dc.need.drawers}° — мешает ${dc.blocker}. Что можно: ${doFix}`,
        });
    }
  }

  // ── мойка-объект (§9.2, §9.3, §16.7)
  for (const f of items.filter(isSinkObject)) {
    const fp = footprint(f);
    const sp = f.sinkObj;
    const ct = Object.values(v.countertops ?? {}).find((c) => overlap(fp, c.points) > 0.5 * area(fp));
    const cut = ct?.cutouts?.find((x) => x.kind === 'sink' && overlap(cutoutPolygon(ct, x), fp) > 0);
    if (!sp?.cutout || !sp.installationType)
      out.push({
        code: 'SINK_INSTALLATION_UNVERIFIED',
        level: 'warning',
        ids: [f.id],
        polygon: fp,
        text: `Мойка «${f.name}»: ${!sp?.cutout ? 'вырез не задан' : 'тип монтажа не задан'} — введите данные изделия (вырез — не габарит мойки)`,
      });
    else if (ct && !cut)
      out.push({ code: 'WORKTOP_CUTOUT_UNKNOWN', level: 'warning', ids: [f.id], polygon: fp, text: `Мойка «${f.name}»: в «${ct.name}» нет выреза — «Вырезать в столешнице» в панели мойки` });
    if (cut && ct) {
      const poly = cutoutPolygon(ct, cut);
      if (poly.some((q) => !pointInPolygon(q, ct.points)))
        out.push({ code: 'WORKTOP_CUTOUT_OUTSIDE', level: 'error', ids: [f.id], polygon: poly, text: `Вырез мойки «${f.name}» выходит за край «${ct.name}» — сдвиньте или уменьшите` });
    }
    if (!ct) out.push({ code: 'SINK_NO_WORKTOP', level: 'info', ids: [f.id], polygon: fp, text: `Мойка «${f.name}» не лежит на столешнице` });
  }
  // чаша мойки-объекта упирается в боковину / перегородку шкафа под ней (например, одна чаша над стыком двух тумб)
  const hits = bowlPanelHits(v);
  for (const sinkId of [...new Set(hits.map((h) => h.sinkId))]) {
    const s = v.furniture[sinkId];
    const cabs = [...new Set(hits.filter((h) => h.sinkId === sinkId).map((h) => h.cabinetId))].map((id) => v.furniture[id]).filter(Boolean);
    if (!s || !cabs.length) continue;
    const names = [...new Set(cabs.map((c) => `«${c.name}»`))];
    const what = cabs.length === 1 ? `боковину шкафа ${names[0]}` : names.length === 1 ? `боковины шкафов ${names[0]} (${cabs.length} шт.)` : `боковины шкафов ${names.join(' и ')}`;
    out.push({
      code: 'SINK_BOWL_HITS_PANEL',
      level: 'warning',
      ids: [s.id, ...cabs.map((c) => c.id)],
      polygon: footprint(s),
      text: `Чаша мойки «${s.name}» упирается в ${what}. Боковины под чашей подрезают по месту (в 3D показаны подрезанными) — корпус в этом месте слабее. Надёжнее: один шкаф под мойку на всю её ширину (например, 900 с двумя дверями) или мойка с двумя чашами, у которой перемычка над стыком шкафов`,
    });
  }

  // ── старый модуль, которого нет в реестре (§14, S03)
  for (const f of items)
    if (moduleTypeOf(f) === 'legacy.custom')
      out.push({
        code: 'LEGACY_MIGRATION_UNMAPPED',
        level: 'warning',
        ids: [f.id],
        polygon: furniturePieces(f)[0],
        text: `«${f.name}»: тип из старой версии, в новом каталоге его нет — сохранён как есть`,
      });

  // направляющие-«Границы» кухни изменились или удалены: мебель на месте, перепривязка — только по явному действию
  for (const k of kitchensOf(v)) {
    const ch = changedGuides(v, k);
    const ids = [...k.corners, ...k.furniture];
    if (ch.length && ids.length)
      out.push({
        code: 'KITCHEN_GUIDE_REFERENCE_CHANGED',
        level: 'warning',
        ids,
        polygon: furniturePieces(v.furniture[ids[0]])[0],
        text: `«${k.name}»: «Граница», по которой собрана кухня, изменена или удалена (${ch.length}) — мебель оставлена на месте; при необходимости «Обновить компоновку»`,
      });
  }

  // ── «слепой угол»: перед глухой частью должен стоять соседний ряд или стена; иначе глухая панель смотрит в комнату
  const walls = [...getDerived(v).geom.walls.values()].filter((w) => isSolidWall(w.wall)).map((w) => w.polygon);
  for (const f of items) {
    const c = cabinetOf(f);
    const side = c && !c.corner ? cornerSideOf(c) : null;
    if (!c || !side || f.host) continue;
    // точка перед глухой частью (150 мм от боковой кромки, 120 мм перед фасадом) и такая же у другой стороны
    const probe = (sd: 'left' | 'right') => toWorld(f, { x: (sd === 'right' ? 1 : -1) * (f.width / 2 - 150), y: f.depth / 2 + 120 });
    const covered = (q: Point) =>
      walls.some((w) => pointInPolygon(q, w)) ||
      items.some((o) => o.id !== f.id && !o.host && o.elevation < f.elevation + f.height && o.elevation + o.height > f.elevation + 100 && furniturePieces(o).some((pc) => pointInPolygon(q, pc)));
    const here = probe(side);
    if (covered(here)) continue;
    const other = covered(probe(side === 'left' ? 'right' : 'left'));
    out.push({
      code: 'BLIND_CORNER_EXPOSED',
      level: 'warning',
      ids: [f.id],
      polygon: footprint(f),
      text: `«${f.name}»: глухая часть открыта в комнату — перед ней нет соседнего ряда или стены${other ? '; с другой стороны соседний ряд есть — переключите «Глухая часть» в «Конструкции»' : ''}`,
    });
  }

  // ── розетка у работающей техники (согласовано): только если в проекте уже есть электрика
  const points = Object.values(v.points ?? {});
  if (points.length) {
    const sockets = points.filter((p) => p.type.startsWith('socket') || (p.type.startsWith('out') && pointType(p.type)?.system === 'power')).map((p) => pointPos(v, p));
    for (const f of items) {
      const base = applianceBase(f);
      if (!base || f.storageOnly) continue;
      if (base.category === 'cooker' && heatSourceOf(f) === 'gas') continue; // газовая плита без электроподжига — не нужна
      const fp = footprint(f);
      const d = Math.min(Infinity, ...sockets.map((s) => (pointInPolygon(s, fp) ? 0 : Math.min(...fp.map((a, i) => segDist(s, a, fp[(i + 1) % fp.length]))))));
      if (d <= SOCKET_REACH) continue;
      out.push({
        code: 'APPLIANCE_NO_SOCKET',
        level: 'info',
        ids: [f.id],
        polygon: fp,
        text: `«${f.name}»: нет розетки в пределах 1 м${Number.isFinite(d) ? ` (ближайшая — ${mm(d)})` : ''} — добавьте розетку («Инженерия» → «Розетки») или отметьте у прибора «Только хранение»`,
      });
    }
  }

  out.push(...lowerRowChecks(v, items));
  out.push(...dishwasherChecks(v));
  // свободные зазоры (§31): не ошибка — выбор, чем закрыть
  for (const g of kitchenGaps(v)) {
    const f = v.furniture[g.cabinetId];
    const other = g.otherId ? v.furniture[g.otherId] : undefined;
    const fixed = !!(isBought(f) || f.kitchenLock?.dimensions);
    out.push({
      code: 'KITCHEN_GAP',
      level: 'info',
      ids: [f.id, ...(other ? [other.id] : [])],
      polygon: footprint(f),
      text: `Свободный зазор ${g.width} мм: «${f.name}» — ${other ? `«${other.name}»` : 'стена'}. Заполнить добором, увеличить обычный шкаф или оставить свободным${fixed ? ' (шкаф куплен или закреплён — его размер не меняется)' : ''}`,
      fixes: [
        { kind: 'fillGap', ids: [f.id], side: g.side, width: g.width, label: 'Заполнить добором' },
        ...(fixed ? [] : [{ kind: 'growCabinet' as const, ids: [f.id], side: g.side, width: g.width, label: `Шкаф шире на ${g.width} мм` }]),
        { kind: 'leaveGap', ids: [f.id, ...(other ? [other.id] : [])], side: g.side, width: g.width, label: 'Оставить свободным' },
      ],
    });
  }
  return out;
}

const cache = new WeakMap<object, PlanWarning[]>();

/** Проверки кухни — в список ⚠ (раздел «Конструкция мебели»). */
export function kitchenIssues(v: Variant): PlanWarning[] {
  // ключ — весь вариант: проверки зависят и от стен/«Границ» (направляющие кухни), не только от мебели и столешниц
  const hit = cache.get(v);
  if (hit) return hit;
  const list = kitchenChecks(v).map((i): PlanWarning => ({
    key: `kit-${i.code}-${i.ids.join('-')}`,
    kind: 'cabinet',
    message: `${i.text} (${i.code})`,
    furnitureIds: i.ids,
    level: i.level === 'error' ? 'critical' : 'note',
    polygon: i.polygon,
    ...(i.fix ? { fix: i.fix } : {}),
    ...(i.fixes ? { fixes: i.fixes } : {}),
  }));
  cache.set(v, list);
  return list;
}
