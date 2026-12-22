// Проверки модуля под посудомойку (ТЗ 29.11.2026, п. 41–42) и подводки к посудомойке. Ничего не исправляет и не придумывает норм:
// размеры — по данным машины в нише (nicheFit — в cabinetChecks), здесь — то, что зависит от модуля: машина есть, хранение не
// исчезло, общий фасад и порядок открывания общей двери, подтверждена ли совместимость. Без React и Konva.
import { applianceBase, installSpecOf } from '../../model/appliance';
import { cabinetOf } from '../../model/cabinet';
import { dwHinge, dwHingeAngle, dwLayout, dwMetrics, isDishwasherModule } from '../../model/dishwasherModule';
import { pointPos } from '../../model/eng';
import { pointType } from '../../model/engCatalog';
import { cabinetNiches, nicheFit } from '../../model/niches';
import type { FurnitureItem, Point, Variant } from '../../model/types';
import { footprint } from '../furniture/furniture';
import type { KitchenIssue } from './kitchenChecks';
import { pointInPolygon } from '../polygon';

/** Текст ТЗ (п. 42), когда монтажная инструкция машины неизвестна. */
export const DW_UNVERIFIED_TEXT = 'Требуется техническая проверка: совместимость не подтверждена. Проверьте требования производителя.';
/** Шланги посудомойки — обычно до 1,5 м: дальше вывода воды / слива нужна удлинённая подводка. */
export const DW_HOSE_REACH = 1500;
/** Дверь распашная, открытая меньше чем на 95°: полотно у петли стоит перед соседней частью фасада. */
const MIN_CLEAR_ANGLE = 95;

const mm = (x: number) => `${Math.round(x)} мм`;

function segDist(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
}
const distTo = (p: Point, fp: Point[]) => (pointInPolygon(p, fp) ? 0 : Math.min(...fp.map((a, i) => segDist(p, a, fp[(i + 1) % fp.length]))));

export function dishwasherChecks(v: Variant): KitchenIssue[] {
  const out: KitchenIssue[] = [];
  const items = Object.values(v.furniture);
  for (const f of items) {
    if (!isDishwasherModule(f)) continue;
    const c = cabinetOf(f);
    const d = c?.dishwasher;
    const L = c ? dwLayout(f, c) : null;
    if (!c || !d || !L) continue;
    const fp = footprint(f);
    const g = cabinetNiches(f, c).find((n) => n.niche.kind === 'dishwasher');
    const a = g ? items.find((x) => x.host?.cabinetId === f.id && x.host.nicheId === g.niche.id) : undefined;
    if (!a) {
      out.push({ code: 'DW_NO_APPLIANCE', level: 'info', ids: [f.id], polygon: fp, text: `«${f.name}»: в нише нет посудомойки — поставьте встраиваемую («Техника» → «Посудомойки») в нишу модуля` });
    } else {
      // совместимость: монтажные данные машины — пример редактора / неизвестны → не подтверждена (п. 42)
      const s = installSpecOf(a);
      const fit = g ? nicheFit(a, g) : null;
      if (s && fit && fit.status !== 'invalid' && (s.evidence === 'generic-example' || s.evidence === 'unknown')) {
        const m = dwMetrics(f, c)!;
        const what = [
          ...fit.unverified,
          `цоколь ${mm(m.plinthHeight)}, отступ ${mm(m.plinthSetback)} — фасад при открывании не должен задевать цоколь`,
          'вентиляция, подвод воды, слив и розетка — по инструкции',
        ];
        out.push({ code: 'DW_UNVERIFIED', level: 'info', ids: [a.id, f.id], polygon: fp, text: `«${f.name}» + «${a.name}»: ${DW_UNVERIFIED_TEXT} Сверить: ${what.join('; ')}` });
      }
    }
    // общий откидной фасад шире машины — на её дверь ложится чужой вес и рычаг (п. 42: не универсальное решение)
    if (d.front === 'common-flap') {
      const w = f.width - c.gap;
      out.push({
        code: 'DW_COMMON_FLAP',
        level: 'warning',
        ids: [f.id, ...(a ? [a.id] : [])],
        polygon: fp,
        text: `«${f.name}»: общий фасад ${mm(w)} на двери посудомойки ${d.applianceWidth} — пружины двери рассчитаны на фасад своей ширины и веса. ${DW_UNVERIFIED_TEXT} Надёжнее — общая распашная дверь или своя дверца хранения`,
      });
    }
    // общая распашная дверь: сначала она, потом дверь машины (п. 42)
    if (d.front === 'common-door') {
      const ang = dwHingeAngle(d);
      const hinge = dwHinge(d);
      const W = f.width;
      const zoneAtHinge = hinge === 'left' ? L.zone[0] <= -W / 2 + 1 : L.zone[1] >= W / 2 - 1;
      if (ang < MIN_CLEAR_ANGLE && zoneAtHinge)
        out.push({ code: 'DW_DOOR_ORDER', level: 'error', ids: [f.id], polygon: fp, text: `«${f.name}»: общая дверь открывается на ${ang}° — у петли полотно остаётся перед дверью посудомойки, её не откинуть. Нужны петли на 110° и больше или петли со стороны хранения` });
      if (ang < MIN_CLEAR_ANGLE && !zoneAtHinge && L.storeSpan)
        out.push({ code: 'DW_STORAGE_ACCESS', level: 'warning', ids: [f.id], polygon: fp, text: `«${f.name}»: общая дверь открывается на ${ang}° — у петли полотно закрывает хранение, взять из него неудобно. Нужны петли на 110° и больше` });
    }
    // хранение рядом с узкой машиной: по реальной конструкции, не по номиналу 150
    const m = dwMetrics(f, c);
    if (m && L.storeSpan) {
      if (m.storageWidth < 50)
        out.push({ code: 'DW_STORAGE_NONE', level: 'error', ids: [f.id], polygon: fp, text: `«${f.name}»: на хранение остаётся ${mm(m.storageWidth)} внутри (модуль ${mm(m.moduleWidth)} − ниша ${mm(m.nicheWidth)} − перегородка и боковина) — хранения фактически нет, модуль шире или машина уже` });
      else if (m.storageWidth < 100)
        out.push({ code: 'DW_STORAGE_NARROW', level: 'info', ids: [f.id], polygon: fp, text: `«${f.name}»: хранение ${mm(m.storageWidth)} внутри при номинальных ${mm(m.storageNominal)} — войдут противни, доски, бутылки` });
    }
  }

  // вода и слив у работающей посудомойки — только если в проекте уже есть сантехника (как розетки у техники)
  const points = Object.values(v.points ?? {});
  const sys = (p: (typeof points)[number]) => pointType(p.type)?.system;
  if (points.some((p) => sys(p) === 'cold' || sys(p) === 'hot' || sys(p) === 'drain')) {
    const water = points.filter((p) => sys(p) === 'cold').map((p) => pointPos(v, p));
    const drain = points.filter((p) => sys(p) === 'drain').map((p) => pointPos(v, p));
    for (const f of items as FurnitureItem[]) {
      if (applianceBase(f)?.category !== 'dishwasher' || f.storageOnly) continue;
      const fp = footprint(f);
      for (const [code, list, what] of [
        ['DW_NO_WATER', water, 'вывода холодной воды'],
        ['DW_NO_DRAIN', drain, 'слива (канализации)'],
      ] as const) {
        const dd = Math.min(Infinity, ...list.map((p) => distTo(p, fp)));
        if (dd <= DW_HOSE_REACH) continue;
        out.push({
          code,
          level: 'info',
          ids: [f.id],
          polygon: fp,
          text: `«${f.name}»: нет ${what} в пределах 1,5 м${Number.isFinite(dd) ? ` (ближайший — ${mm(dd)})` : ''} — шлангов не хватит; добавьте точку («Инженерия» → «Вода» / «Канализация») или удлинённую подводку`,
        });
      }
    }
  }
  return out;
}

/** Подводка к посудомойке для панели: расстояние в плане до ближайшего вывода воды, слива и розетки (null — таких точек в проекте нет). */
export function dwServices(v: Variant, f: FurnitureItem): { key: 'water' | 'drain' | 'power'; name: string; dist: number | null; reach: number }[] {
  const points = Object.values(v.points ?? {});
  const fp = footprint(f);
  const near = (ok: (p: (typeof points)[number]) => boolean) => {
    const list = points.filter(ok).map((p) => pointPos(v, p));
    return list.length ? Math.min(...list.map((p) => distTo(p, fp))) : null;
  };
  return [
    { key: 'water', name: 'Холодная вода', dist: near((p) => pointType(p.type)?.system === 'cold'), reach: DW_HOSE_REACH },
    { key: 'drain', name: 'Слив', dist: near((p) => pointType(p.type)?.system === 'drain'), reach: DW_HOSE_REACH },
    { key: 'power', name: 'Розетка', dist: near((p) => p.type.startsWith('socket') || p.type === 'outDishwasher'), reach: 1000 },
  ];
}
