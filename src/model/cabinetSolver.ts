// Решатель зон секции: пользователь говорит намерение («вставить ящик между духовкой и нижним ящиком», «высота фасада 400»),
// решатель считает допустимые варианты и что они меняют. Проект не меняется — результат применяет команда.
// Правила: закреплённые высоты и ниши техники не трогаются; ничего не масштабируется «чтобы сошлось»;
// нет решения — честный отказ с нехваткой в мм.
import { newCornerBlockers } from '../geometry/kitchen/cornerAccess';
import { cornerSideOf, fitCabinet, frontZoneH, sectionWidthError, type CabinetSpec, type NicheKind, type NicheSpec, type OpenKind, type SectionSpec, type ZoneKind, type ZoneSpec } from './cabinet';
import { ensureZones, hasFront, stackError, stackLayout, syncCabinet, syncZones, zonesError, ZONE_MIN, ZONE_NAMES, zoneFacadeKey, type StackLayout } from './cabinetStack';
import { uid } from './factory';
import { SECTION_OVERFLOW } from './sectionTree';
import { cabinetNiches, nicheFit } from './niches';
import type { FurnitureItem, Id } from './types';

type Size = Pick<FurnitureItem, 'width' | 'depth' | 'height'>;

export interface NewZone {
  kind: ZoneKind;
  height: number;
  doors?: 1 | 2;
  opening?: OpenKind;
  /** Ниша: под какую технику (создаётся сама ниша). */
  niche?: NicheKind;
}

export type ZoneRequest =
  | { kind: 'insert'; sectionId: Id; /** Место: индекс в зонах снизу вверх (0 — в самый низ). */ at: number; zone: NewZone }
  | { kind: 'remove'; sectionId: Id; zoneId: Id }
  | { kind: 'resize'; sectionId: Id; zoneId: Id; height: number }
  | { kind: 'changeType'; sectionId: Id; zoneId: Id; next: ZoneKind }
  | { kind: 'lock'; sectionId: Id; zoneId: Id; lock: boolean }
  | { kind: 'auto'; sectionId: Id; zoneId: Id }
  /** Поменять зону местами с соседней: dir 1 — выше, −1 — ниже (высоты зон не меняются). */
  | { kind: 'move'; sectionId: Id; zoneId: Id; dir: 1 | -1 };

/** Что вариант меняет у других зон. */
export interface ZoneChange {
  zoneId: Id;
  name: string;
  /** Высота фасада до/после, мм (нет — высота та же). */
  from?: number;
  to?: number;
  /** Сдвиг по высоте, мм (+ вверх). */
  moved?: number;
  removed?: boolean;
}

export interface LayoutCandidate {
  id: string;
  /** Коротко: что будет сделано. */
  title: string;
  /** Почему так. */
  reason: string;
  cabinet: CabinetSpec;
  /** Высота шкафа меняется на столько, мм. */
  heightDelta?: number;
  changes: ZoneChange[];
  /** Замечания (не мешают применить): низкий ящик, техника, «проверить по паспорту». */
  warnings: string[];
  /** Раскладка корректна (всё помещается, зоны не ниже минимума). */
  ok: boolean;
}

export type LayoutResult =
  | {
      ok: true;
      candidates: LayoutCandidate[];
      /** Одно ожидаемое решение — применить сразу (отмена доступна); иначе — показать предпросмотр. */
      direct: boolean;
      /** Нехватка, если решить можно только увеличив шкаф, мм. */
      shortage?: number;
      /** SECTION_OVERFLOW — в секции не хватает места (решение — только увеличить шкаф). */
      code?: string;
    }
  | { ok: false; reason: string; conflicts: Id[]; suggestions: string[]; code?: string };

/** Встроенная техника в нишах шкафа (из варианта) — для проверки «помещается ли» после правки. */
export type HostedAppliances = Map<Id, Pick<FurnitureItem, 'type' | 'width' | 'height' | 'depth' | 'name' | 'install'>>;

const fail = (reason: string, conflicts: Id[] = [], suggestions: string[] = []): LayoutResult => ({ ok: false, reason, conflicts, suggestions });
const r1 = (x: number) => Math.round(x * 10) / 10;
const mm = (x: number) => `${Math.round(x)} мм`;

/** Подпись зоны: «Ящик 2», «Распашная дверь», «Ниша (духовка)». */
export function zoneName(zones: ZoneSpec[], z: ZoneSpec, niches: NicheSpec[] = []): string {
  const same = zones.filter((x) => x.kind === z.kind);
  const base = ZONE_NAMES[z.kind];
  const n = niches.find((x) => x.id === z.nicheId);
  const NK: Record<string, string> = { oven: 'духовка', microwave: 'СВЧ', dishwasher: 'посудомойка', fridge: 'холодильник', any: 'техника' };
  if (z.kind === 'niche') return `Ниша (${n ? NK[n.kind] : 'техника'})`;
  // зоны хранятся снизу вверх, номер — сверху вниз (как читают схему)
  return same.length > 1 ? `${base} ${same.length - same.indexOf(z)}` : base;
}

/** Высоты всех зон по раскладке. */
const heightsOf = (L: StackLayout) => new Map(L.boxes.map((b) => [b.zone.id, { z0: b.z0, h: b.z1 - b.z0 }]));

/** Зона может отдать место: не закреплена, не ниша техники, задана числом. */
const donor = (z: ZoneSpec) => !z.lock && z.kind !== 'niche' && z.height !== null;

interface Ctx {
  f: Size;
  c: CabinetSpec;
  sec: SectionSpec;
  F: number;
  gap: number;
  L: StackLayout;
  hosted?: HostedAppliances;
}

/** Собрать шкаф с новыми зонами секции (зеркало полей обновлено; тип шкафа — по секциям). */
function build(ctx: Ctx, zones: ZoneSpec[], patch: Partial<SectionSpec> = {}, heightDelta = 0): CabinetSpec {
  const sec = syncZones({ ...ctx.f, height: ctx.f.height + heightDelta }, ctx.c, { ...ctx.sec, ...patch, zones });
  return { ...ctx.c, layout: undefined, sections: ctx.c.sections.map((s) => (s.id === sec.id ? sec : s)) };
}

/** Что изменилось у зон (кроме target): высота, положение, удаление. */
function diff(ctx: Ctx, next: CabinetSpec, target: Id | null, heightDelta = 0): ZoneChange[] {
  const before = heightsOf(ctx.L);
  const ns = next.sections.find((s) => s.id === ctx.sec.id)!;
  const after = heightsOf(stackLayout(ns.zones!, ctx.F + heightDelta, ctx.gap));
  const out: ZoneChange[] = [];
  for (const z of ctx.sec.zones!) {
    if (z.id === target) continue;
    const a = before.get(z.id)!;
    const b = after.get(z.id);
    const name = zoneName(ctx.sec.zones!, z, ctx.sec.niches);
    if (!b) {
      out.push({ zoneId: z.id, name, removed: true });
      continue;
    }
    const ch: ZoneChange = { zoneId: z.id, name };
    if (Math.abs(b.h - a.h) > 0.5) Object.assign(ch, { from: r1(a.h), to: r1(b.h) });
    if (Math.abs(b.z0 - a.z0) > 0.5) ch.moved = r1(b.z0 - a.z0);
    if (ch.from !== undefined || ch.moved !== undefined) out.push(ch);
  }
  return out;
}

/** Замечания к результату: низкие ящики, техника в нишах (помещается ли), монтажные зазоры. */
function warningsFor(ctx: Ctx, next: CabinetSpec, touched: Set<Id>, heightDelta = 0): string[] {
  const w: string[] = [];
  const ns = next.sections.find((s) => s.id === ctx.sec.id)!;
  const L = stackLayout(ns.zones!, ctx.F + heightDelta, ctx.gap);
  for (const b of L.boxes) {
    const h = b.z1 - b.z0;
    if (b.zone.kind === 'drawer' && h < 100 && touched.has(b.zone.id)) w.push(`${zoneName(ns.zones!, b.zone)}: фасад ${mm(h)} — проверьте по фурнитуре, помещаются ли направляющие и короб`);
  }
  const f2 = { ...ctx.f, height: ctx.f.height + heightDelta };
  for (const g of cabinetNiches(f2, next)) {
    if (g.section.id !== ctx.sec.id) continue;
    const a = ctx.hosted?.get(g.niche.id);
    const zone = ns.zones!.find((z) => z.nicheId === g.niche.id);
    const moved = zone && touched.has(zone.id);
    const fit = a ? nicheFit(a, g) : null;
    if (a && fit?.status === 'invalid') w.push(`${a.name} не помещается: ${fit.problems.map((p) => p.text).join('; ')}`);
    else if (a && moved) w.push(`${a.name}: ниша изменилась — монтажные зазоры проверьте по паспорту прибора`);
  }
  return w;
}

function candidate(
  ctx: Ctx,
  id: string,
  title: string,
  reason: string,
  zones: ZoneSpec[],
  target: Id | null,
  opts: { patch?: Partial<SectionSpec>; heightDelta?: number; extraWarn?: string[] } = {},
): LayoutCandidate {
  const hd = opts.heightDelta ?? 0;
  const cabinet = build(ctx, zones, opts.patch, hd);
  const changes = diff(ctx, cabinet, target, hd);
  const touched = new Set([...(target ? [target] : []), ...changes.map((c) => c.zoneId)]);
  const ns = cabinet.sections.find((s) => s.id === ctx.sec.id)!;
  const ok = !stackError(stackLayout(ns.zones!, ctx.F + hd, ctx.gap));
  return { id, title, reason, cabinet, changes, warnings: [...(opts.extraWarn ?? []), ...warningsFor(ctx, cabinet, touched, hd)], ok, ...(hd ? { heightDelta: hd } : {}) };
}

/**
 * Где взять need мм для зоны target (новой или растущей), стоящей на месте index.
 * Варианты: зоны «авто» (если хватает — сразу), одна незакреплённая зона (ближние первыми; свободная часть — первой),
 * все незакреплённые понемногу, увеличить шкаф. Ничего не подошло — только «увеличить шкаф» и нехватка.
 */
function take(ctx: Ctx, zones: ZoneSpec[], target: Id, index: number, need: number, what: string): LayoutResult {
  const others = zones.filter((z) => z.id !== target);
  const hs = heightsOf(ctx.L);
  const cur = (z: ZoneSpec) => hs.get(z.id)?.h ?? z.height ?? 0;
  const out: LayoutCandidate[] = [];
  const autos = others.filter((z) => z.height === null);
  const autoRoom = autos.reduce((s, z) => s + cur(z) - ZONE_MIN[z.kind], 0);
  if (autos.length && autoRoom >= need - 0.5) out.push(candidate(ctx, 'auto', `${what} — за счёт зон «авто»`, 'Зоны «авто» делят остаток секции', zones, target));
  // одна зона-донор: свободная (открытая) — первой, затем ближние к месту
  const donors = others
    .filter((z) => donor(z) && cur(z) - need >= ZONE_MIN[z.kind] - 0.5)
    .sort((a, b) => (a.kind === 'open' ? 0 : 1) - (b.kind === 'open' ? 0 : 1) || Math.abs(zones.indexOf(a) - index) - Math.abs(zones.indexOf(b) - index));
  for (const d of donors.filter((x) => x.kind === 'open' || !out.length || !quiet(ctx, out[0]))) {
    const nz = zones.map((z) => (z.id === d.id ? { ...z, height: r1(cur(z) - need) } : z));
    out.push(
      candidate(
        ctx,
        `from:${d.id}`,
        `${what} — ${zoneName(zones, d, ctx.sec.niches)} станет ${mm(cur(d) - need)}`,
        d.kind === 'open' ? 'Занять свободное место' : 'Уменьшить незакреплённую зону',
        nz,
        target,
      ),
    );
  }
  // свободная часть целиком (вместе с зазором) — ровно нужное место
  for (const d of others.filter((z) => z.kind === 'open' && !z.lock && Math.abs(cur(z) + ctx.gap - need) < 0.5)) {
    out.unshift(
      candidate(
        ctx,
        `fill:${d.id}`,
        `${what} — на место свободной части`,
        'Свободная часть занята целиком',
        zones.filter((z) => z.id !== d.id),
        target,
      ),
    );
  }
  // все незакреплённые понемногу (пропорционально их запасу) — только явным выбором
  const pool = others.filter((z) => donor(z));
  const room = pool.reduce((s, z) => s + cur(z) - ZONE_MIN[z.kind], 0);
  if (pool.length > 1 && room >= need - 0.5 && !donors.length && !autos.length) {
    const nz = zones.map((z) => (pool.includes(z) ? { ...z, height: r1(cur(z) - (need * (cur(z) - ZONE_MIN[z.kind])) / room) } : z));
    out.push(candidate(ctx, 'spread', `${what} — уменьшить ${pool.length} незакреплённые зоны понемногу`, 'Одной зоне места не хватает', nz, target));
  }
  // увеличить шкаф: свободная часть (если есть) занимается целиком, шкаф растёт на недостающее
  const spare = others.filter((z) => z.kind === 'open' && !z.lock).sort((p, q) => cur(q) - cur(p))[0];
  const short = spare && cur(spare) + ctx.gap < need ? r1(need - cur(spare) - ctx.gap) : need;
  const growZones = spare && short < need ? zones.filter((z) => z.id !== spare.id) : zones;
  const grow = candidate(ctx, 'grow', `${what} — увеличить высоту шкафа на ${mm(short)}`, 'Меняется высота шкафа: проверьте ряд, столешницу и верхние модули', growZones, target, {
    heightDelta: short,
  });
  // сначала варианты, где ниши с техникой и закреплённые зоны остаются на местах
  const valid = out.filter((cd) => cd.ok).sort((a, b) => Number(quiet(ctx, b)) - Number(quiet(ctx, a)));
  if (!valid.length) return { ok: true, candidates: [grow], direct: false, shortage: short };
  // сразу — только ожидаемое: за счёт «авто» или свободной части, и ниши с техникой и закреплённые зоны остаются на местах
  const first = valid[0];
  return {
    ok: true,
    candidates: [...valid, grow],
    direct: (first.id === 'auto' || first.id.startsWith('fill:') || (first.id.startsWith('from:') && ctx.sec.zones!.find((z) => `from:${z.id}` === first.id)?.kind === 'open')) && quiet(ctx, first),
  };
}

/** Вариант не двигает и не меняет ниши техники и закреплённые зоны. */
function quiet(ctx: Ctx, cd: LayoutCandidate): boolean {
  const z = new Map(ctx.sec.zones!.map((x) => [x.id, x]));
  return cd.changes.every((ch) => {
    const x = z.get(ch.zoneId);
    return !x || (!x.lock && x.kind !== 'niche' && !x.nicheId);
  });
}

/**
 * Куда деть освободившиеся free мм у зоны target на месте index (удалили или уменьшили).
 * Есть зоны «авто» — им (сразу). Иначе — спросить: оставить свободным, отдать соседней незакреплённой зоне.
 */
function give(ctx: Ctx, zones: ZoneSpec[], target: Id | null, index: number, free: number, what: string, emptyAt: { index: number; height: number } | null, subject: Id | null = target): LayoutResult {
  const hs = heightsOf(ctx.L);
  const cur = (z: ZoneSpec) => hs.get(z.id)?.h ?? z.height ?? 0;
  const out: LayoutCandidate[] = [];
  if (zones.some((z) => z.id !== target && z.height === null)) {
    const a = candidate(ctx, 'auto', `${what} — место достанется зонам «авто»`, 'Зоны «авто» делят остаток секции', zones, subject);
    if (quiet(ctx, a)) return { ok: true, candidates: [a], direct: true };
    out.push(a);
  }
  // соседняя свободная часть — растёт
  const near = [zones[index - 1], zones[index + (target && zones[index]?.id === target ? 1 : 0)]].filter((z): z is ZoneSpec => !!z && z.id !== target);
  for (const z of near.filter((x) => x.kind === 'open' && !x.lock)) {
    out.push(
      candidate(
        ctx,
        `open:${z.id}`,
        `${what} — свободная часть станет ${mm(cur(z) + free)}`,
        'Место остаётся пустым (без фасада)',
        zones.map((x) => (x.id === z.id ? { ...x, height: r1(cur(x) + free) } : x)),
        subject,
      ),
    );
  }
  if (!out.some((x) => x.id.startsWith('open:')) && emptyAt && emptyAt.height >= ZONE_MIN.open - 0.5) {
    const nz = [...zones];
    nz.splice(emptyAt.index, 0, { id: uid(), kind: 'open', height: r1(emptyAt.height) });
    out.push(candidate(ctx, 'empty', `${what} — оставить ${mm(emptyAt.height)} свободными`, 'Место остаётся пустым (без фасада) — потом можно вставить туда элемент', nz, subject));
  }
  for (const z of near.filter((x) => donor(x) && x.kind !== 'open')) {
    out.push(
      candidate(
        ctx,
        `to:${z.id}`,
        `${what} — ${zoneName(zones, z, ctx.sec.niches)} станет ${mm(cur(z) + free)}`,
        'Отдать место соседней незакреплённой зоне',
        zones.map((x) => (x.id === z.id ? { ...x, height: r1(cur(x) + free) } : x)),
        subject,
      ),
    );
  }
  const valid = out.filter((cd) => cd.ok).sort((a, b) => Number(quiet(ctx, b)) - Number(quiet(ctx, a)));
  if (!valid.length) return fail(`${what}: освобождается ${mm(free)}, а рядом нет незакреплённой зоны и места для свободной части`, [], ['Открепите соседнюю зону или сделайте её «авто»']);
  return { ok: true, candidates: valid, direct: false };
}

/** Новая зона с id и настройками по типу. */
function makeZone(z: NewZone): ZoneSpec {
  const id = uid();
  return {
    id,
    kind: z.kind,
    height: z.height,
    ...(z.kind === 'door' ? { doors: z.doors ?? 1, opening: z.opening ?? 'left' } : {}),
    ...(z.kind === 'flap' ? { opening: z.opening ?? 'up' } : {}),
    ...(z.kind === 'drawer' ? { fill: 'none' as const } : {}),
  };
}

/** Рассчитать правку зон секции: варианты решения или отказ. Проект не меняется. */
export function planZones(f: Size, c: CabinetSpec, req: ZoneRequest, hosted?: HostedAppliances): LayoutResult {
  const blind = blindRefusal(c, req);
  if (blind) return blind;
  const r = planRaw(f, c, req, hosted);
  if (!r.ok) return r;
  let candidates = r.candidates.filter((cd) => cd.ok || cd.id === 'grow');
  if (!candidates.length)
    return { ...fail(r.candidates[0]?.title ? `Нельзя: ${r.candidates[0].title.toLowerCase()} — зоны не помещаются` : 'Нельзя: зоны не помещаются'), code: SECTION_OVERFLOW } as LayoutResult;
  // угловой Г: варианты, после которых ящик плеча не выдвигается (полка, фасад или ручка другого плеча на пути), — не предлагаем
  if (c.corner) {
    const blocked = new Map<string, string>();
    candidates = candidates.filter((cd) => {
      const bad = newCornerBlockers(f, c, { ...f, height: f.height + (cd.heightDelta ?? 0) }, cd.cabinet);
      if (bad.length) blocked.set(cd.id, bad[0].text);
      return !bad.length;
    });
    // остался только «увеличить шкаф», а прочие отсеяны конфликтом угла — это не решение конфликта, а обход (полки «поровну» уехали)
    if (blocked.size && candidates.every((cd) => cd.id === 'grow')) candidates = [];
    if (!candidates.length) {
      const why = [...blocked.values()][0] ?? '';
      return fail(
        `Нельзя: ${why}`,
        [],
        ['Планка у угла (Конструкция → плечи) — фасады отходят от угла', 'Полки «свои в каждом плече» или без полки на этой высоте', 'Вместо ящика — полки или угловой механизм'],
      );
    }
  }
  return { ...r, candidates, direct: r.direct && candidates.length === r.candidates.length, ...(r.shortage ? { code: SECTION_OVERFLOW } : {}) };
}

/** Секция — слепая часть углового модуля (закрыта соседним рядом; доступ только с открытой стороны). */
export function isBlindSection(c: CabinetSpec, sectionId: Id): boolean {
  if (c.corner || c.sections.length < 2) return false;
  const side = cornerSideOf(c);
  if (!side) return false;
  const s = side === 'left' ? c.sections[0] : c.sections[c.sections.length - 1];
  return s.id === sectionId && s.front === 'blind' && (!s.zones || s.zones.every((z) => z.kind === 'blind'));
}

/** В слепую часть нельзя поставить то, что открывается спереди: доступа там нет — фиктивный ящик/дверь не создаём. */
function blindRefusal(c: CabinetSpec, req: ZoneRequest): LayoutResult | null {
  if (!isBlindSection(c, req.sectionId)) return null;
  const next = req.kind === 'insert' ? req.zone.kind : req.kind === 'changeType' ? req.next : null;
  if (!next || next === 'blind') return null;
  return fail(
    `Нельзя: слепая часть углового шкафа закрыта соседним рядом — ${ZONE_NAMES[next].toLowerCase()} здесь не откроется. Доступ в угол — только через открытую секцию`,
    [],
    ['Ящики и двери — в открытой секции', 'Для доступа в слепой угол — полки или угловой механизм в открытой секции'],
  );
}

function planRaw(f: Size, c: CabinetSpec, req: ZoneRequest, hosted?: HostedAppliances): LayoutResult {
  const sec0 = c.sections.find((s) => s.id === req.sectionId);
  if (!sec0) return fail('Секция не найдена');
  const sec = ensureZones(f, c, sec0);
  if ('error' in sec) return fail(sec.error);
  const F = frontZoneH(f, c);
  const ctx: Ctx = { f, c, sec, F, gap: c.gap, L: stackLayout(sec.zones!, F, c.gap), hosted };
  const zones = sec.zones!;
  const cur = (z: ZoneSpec) => ctx.L.boxes.find((b) => b.zone.id === z.id)!;
  const curH = (z: ZoneSpec) => cur(z).z1 - cur(z).z0;

  if (req.kind === 'insert') {
    const h = req.zone.height;
    if (!(h > 0) || !Number.isFinite(h)) return fail('Высота должна быть больше нуля');
    if (h < ZONE_MIN[req.zone.kind]) return fail(`${ZONE_NAMES[req.zone.kind]}: не ниже ${ZONE_MIN[req.zone.kind]} мм`);
    const nz = makeZone(req.zone);
    if (nz.kind === 'niche') {
      nz.nicheId = uid();
      ctx.sec = { ...ctx.sec, niches: [...(ctx.sec.niches ?? []), { id: nz.nicheId, kind: req.zone.niche ?? 'any', bottom: 0, height: h }] };
    }
    const at = Math.max(0, Math.min(zones.length, req.at));
    const list = [...zones.slice(0, at), nz, ...zones.slice(at)];
    const what = `Вставить ${ZONE_NAMES[req.zone.kind].toLowerCase()} ${mm(h)}`;
    return take(ctx, list, nz.id, at, h + ctx.gap, what);
  }

  const z = zones.find((x) => x.id === req.zoneId);
  if (!z) return fail('Зона не найдена');
  const i = zones.indexOf(z);
  const name = zoneName(zones, z, sec.niches);

  if (req.kind === 'lock') {
    const list = zones.map((x) => (x.id === z.id ? { ...x, lock: req.lock || undefined, ...(req.lock && x.height === null ? { height: r1(curH(x)) } : {}) } : x));
    // закрепили единственную «авто» — дальше места берутся явным выбором
    return { ok: true, candidates: [candidate(ctx, 'lock', req.lock ? `Закрепить высоту: ${name}` : `Открепить высоту: ${name}`, '', list, z.id)], direct: true };
  }

  if (req.kind === 'move') {
    const j = i + req.dir;
    if (j < 0 || j >= zones.length) return fail(req.dir > 0 ? `${name} уже в самом верху` : `${name} уже в самом низу`, [z.id]);
    const other = zones[j];
    const list = [...zones];
    list[i] = other;
    list[j] = z;
    const cd = candidate(ctx, 'move', `${name} — ${req.dir > 0 ? 'выше' : 'ниже'}, на место «${zoneName(zones, other, sec.niches)}»`, 'Зоны меняются местами, высоты прежние', list, z.id);
    // перенос закреплённой или ниши с техникой — только после предпросмотра
    const a = (x: ZoneSpec) => !!(x.nicheId && hosted?.get(x.nicheId));
    return { ok: true, candidates: [cd], direct: quiet(ctx, cd) && !a(z) };
  }

  if (req.kind === 'auto') {
    const list = zones.map((x) => (x.id === z.id ? { ...x, height: null, lock: undefined } : x));
    return { ok: true, candidates: [candidate(ctx, 'auto', `${name}: высота «авто»`, 'Зоны «авто» делят остаток секции', list, z.id)], direct: true };
  }

  if (req.kind === 'remove') {
    if (zones.length === 1) return fail('В секции должна остаться хотя бы одна зона', [z.id], ['Поменяйте тип зоны или тип секции']);
    const a = z.nicheId ? hosted?.get(z.nicheId) : undefined;
    const warn = a ? [`${a.name} останется на месте без привязки к нише`] : [];
    const list = zones.filter((x) => x.id !== z.id);
    const patch: Partial<SectionSpec> = {
      ...(z.nicheId ? { niches: (sec.niches ?? []).filter((n) => n.id !== z.nicheId) } : {}),
      facades: Object.fromEntries(Object.entries(sec.facades ?? {}).filter(([k]) => !k.includes(z.id))),
    };
    const r = give(ctx, list, null, i, curH(z) + ctx.gap, `Удалить: ${name}`, { index: i, height: curH(z) }, z.id);
    if (!r.ok) return r;
    // правка секции (ниши, фасады) — во всех вариантах
    const cands = r.candidates.map((cd) => withPatch(ctx, cd, patch, warn));
    // ТЗ v2 §9 (решение пользователя): размеры закреплены (удаляемая зона или соседняя) — место освобождается сразу
    // и остаётся пустым, остальное не двигается; не закреплены — как было (варианты, «авто» делит высоту)
    const lockedNear = !!z.lock || [zones[i - 1], zones[i + 1]].some((x) => x && x.lock && x.kind !== 'niche');
    const empty = cands.find((cd) => cd.id === 'empty');
    if (lockedNear && empty) return { ok: true, candidates: [empty], direct: true };
    return { ...r, candidates: cands };
  }

  if (req.kind === 'resize') {
    const h = req.height;
    if (!(h > 0) || !Number.isFinite(h)) return fail('Высота должна быть больше нуля');
    if (h < ZONE_MIN[z.kind]) return fail(`${name}: не ниже ${ZONE_MIN[z.kind]} мм`, [z.id]);
    const old = curH(z);
    const list = zones.map((x) => (x.id === z.id ? { ...x, height: r1(h) } : x));
    const d = h - old;
    if (Math.abs(d) < 0.5) return { ok: true, candidates: [candidate(ctx, 'same', `${name}: ${mm(h)}`, '', list, z.id)], direct: true };
    const what = `${name}: ${mm(old)} → ${mm(h)}`;
    if (d > 0) return take(ctx, list, z.id, i, d, what);
    return give(ctx, list, z.id, i, -d, what, { index: i + 1, height: -d - ctx.gap });
  }

  // смена типа: высота та же, своё оформление фасада переносится на новый ключ
  const next = req.next;
  if (next === z.kind) return { ok: true, candidates: [candidate(ctx, 'same', name, '', zones, z.id)], direct: true };
  const h = curH(z);
  if (h < ZONE_MIN[next] - 0.5) return fail(`${ZONE_NAMES[next]}: не ниже ${ZONE_MIN[next]} мм, а зона ${mm(h)}`, [z.id], ['Сначала увеличьте высоту зоны']);
  const a = z.nicheId ? hosted?.get(z.nicheId) : undefined;
  if (a && next !== 'niche' && !(next === 'door' && z.kind === 'door')) {
    return fail(`В нише стоит ${a.name} — сначала уберите технику из ниши`, [z.id]);
  }
  const nz: ZoneSpec = { id: z.id, kind: next, height: z.height, ...(z.lock ? { lock: true } : {}), ...makeZoneOpts(next, z) };
  let niches = sec.niches;
  if (next === 'niche') {
    const n: NicheSpec = { id: uid(), kind: 'any', bottom: cur(z).z0, height: h };
    niches = [...(niches ?? []), n];
    nz.nicheId = n.id;
  } else if (z.nicheId && z.kind === 'niche') niches = (niches ?? []).filter((n) => n.id !== z.nicheId);
  const oldKeys = z.kind === 'door' ? [0, 1].map((k) => zoneFacadeKey(z, k)) : [zoneFacadeKey(z)];
  const ov = oldKeys.map((k) => sec.facades?.[k]).find(Boolean);
  const facades = Object.fromEntries(Object.entries(sec.facades ?? {}).filter(([k]) => !oldKeys.includes(k)));
  if (ov && hasFront(next)) facades[zoneFacadeKey(nz, 0)] = ov;
  const list = zones.map((x) => (x.id === z.id ? nz : x));
  const cd = candidate(ctx, 'type', `${name} → ${ZONE_NAMES[next].toLowerCase()}`, '', list, z.id, { patch: { ...(niches ? { niches } : {}), facades } });
  return { ok: true, candidates: [cd], direct: true };
}

/** Настройки новой зоны при смене типа (дверь — 1 створка, откидной — вверх; прочее — без лишнего). */
function makeZoneOpts(next: ZoneKind, z: ZoneSpec): Partial<ZoneSpec> {
  if (next === 'door') return { doors: z.doors ?? 1, opening: z.opening && z.opening !== 'up' && z.opening !== 'down' && z.opening !== 'lift' ? z.opening : 'left' };
  if (next === 'flap') return { opening: z.opening === 'down' || z.opening === 'lift' ? z.opening : 'up' };
  if (next === 'drawer') return { fill: z.fill ?? 'none', ...(z.depth !== undefined ? { depth: z.depth } : {}) };
  return {};
}

/** Добавить к варианту правку полей секции (ниши, фасады) и замечания. */
function withPatch(ctx: Ctx, cd: LayoutCandidate, patch: Partial<SectionSpec>, warn: string[]): LayoutCandidate {
  const ns = cd.cabinet.sections.find((s) => s.id === ctx.sec.id)!;
  const sec = syncZones({ ...ctx.f, height: ctx.f.height + (cd.heightDelta ?? 0) }, ctx.c, { ...ns, ...patch });
  return { ...cd, cabinet: { ...cd.cabinet, sections: cd.cabinet.sections.map((s) => (s.id === sec.id ? sec : s)) }, warnings: [...warn, ...cd.warnings] };
}

/**
 * Применить вариант «увеличить шкаф» (heightDelta): тот же путь, что у правки размеров и editCabinet —
 * остальные секции подгоняются (fitCabinet от прежней высоты), зеркала зон и фасады сводятся (syncCabinet),
 * затем проверка всех секций. Ошибка — правка не применяется.
 */
export function growCabinet(
  f: Pick<FurnitureItem, 'width' | 'depth' | 'height'>,
  c: CabinetSpec,
  cd: Pick<LayoutCandidate, 'cabinet' | 'heightDelta'>,
): { height: number; cabinet: CabinetSpec; notes: string[] } | { error: string } {
  const height = f.height + (cd.heightDelta ?? 0);
  const nf = { ...f, height };
  const fit = fitCabinet(nf, cd.cabinet, { f, c: cd.cabinet });
  const cabinet = syncCabinet(nf, fit.cabinet);
  const err = zonesError(nf, cabinet) ?? sectionWidthError(nf, cabinet);
  if (err && !(zonesError(f, c) ?? sectionWidthError(f, c))) return { error: err };
  return { height, cabinet, notes: fit.notes };
}
