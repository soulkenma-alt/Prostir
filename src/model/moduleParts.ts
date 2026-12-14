// «Мои модули» по частям (ТЗ 29.11.2026, п. 28): что сохранить и что перенести на шкаф — конструкция, размеры, наполнение,
// фасады, механизмы, отделка. Вид шаблона: конструктивный / отделки / группа мебели. Части — поля CabinetSpec и секций,
// разложенные один раз здесь; применение — сборка нового CabinetSpec из шкафа и модуля, затем подгонка (fitCabinet / syncCabinet).
// Без React, Konva и стора.
import { fitCabinet, type CabinetSpec, type SectionSpec } from './cabinet';
import { syncCabinet } from './cabinetStack';
import type { FurnitureItem } from './types';

export type ModulePart = 'construction' | 'sizes' | 'fill' | 'fronts' | 'mechanisms' | 'finish';
export const MODULE_PARTS: { id: ModulePart; name: string; hint: string }[] = [
  { id: 'construction', name: 'Конструкция', hint: 'секции, ящики и двери по местам, корпус, основание, задняя стенка' },
  { id: 'sizes', name: 'Размеры', hint: 'ширина, глубина, высота, уровень от пола' },
  { id: 'fill', name: 'Наполнение', hint: 'полки, штанга, корзины, перегородки, внутренние ящики, подсветка' },
  { id: 'fronts', name: 'Фасады', hint: 'вид фасадов, открывание, ручки, зазоры' },
  { id: 'mechanisms', name: 'Механизмы', hint: 'угловой механизм, дверь углового, ящики: наполнение и длина направляющих' },
  { id: 'finish', name: 'Отделка', hint: 'материалы и цвета корпуса, фасадов, деталей, ручек' },
];
export const ALL_PARTS: ModulePart[] = MODULE_PARTS.map((p) => p.id);

export type ModuleKind = 'construction' | 'finish' | 'group';
export const MODULE_KIND_NAMES: Record<ModuleKind, string> = { construction: 'Конструктивный шаблон', finish: 'Шаблон отделки', group: 'Группа мебели' };

/** Вид шаблона: несколько предметов — группа; только отделка — шаблон отделки; иначе конструктивный. */
export function moduleKind(parts: ModulePart[] | undefined, groupSize = 0): ModuleKind {
  if (groupSize > 1) return 'group';
  const p = parts ?? ALL_PARTS;
  return p.length > 0 && p.every((x) => x === 'finish') ? 'finish' : 'construction';
}

/** Шаблон можно поставить на план (есть размеры и конструкция); шаблон отделки — только применить к выбранному. */
export const placeable = (parts: ModulePart[] | undefined) => !parts || (parts.includes('construction') && parts.includes('sizes'));

type C = CabinetSpec;
type S = SectionSpec;
const clone = <T>(x: T): T => (x === undefined ? x : structuredClone(x));

// ───── поля по частям ─────
const TOP: Record<Exclude<ModulePart, 'sizes' | 'construction'>, (keyof C)[]> = {
  fill: ['shelfInset', 'light'],
  fronts: ['facade', 'gap', 'handle'],
  mechanisms: ['mechanism'],
  finish: ['bodyColor', 'facadeColor', 'bodyMaterial', 'facadeMaterial', 'bodyPerPart', 'looks'],
};
const SEC: Record<'fill' | 'fronts', (keyof S)[]> = {
  fill: ['shelves', 'shelfMode', 'rod', 'rodZ', 'baskets', 'dividers'],
  fronts: ['style', 'opening', 'handle', 'doorSplit'],
};

/** Секции одинаково устроены: то же число, тот же вид фасада, те же зоны (вид) — тогда части секций переносятся по номеру. */
export function sameStructure(a: C, b: C): boolean {
  if (a.sections.length !== b.sections.length) return false;
  return a.sections.every((s, i) => {
    const t = b.sections[i];
    if (s.front !== t.front || s.drawers.length !== t.drawers.length || !!s.drawersInside !== !!t.drawersInside) return false;
    const za = s.zones ?? [];
    const zb = t.zones ?? [];
    return za.length === zb.length && za.every((z, k) => z.kind === zb[k].kind);
  });
}

/** Скопировать часть p из src в dst (dst — уже копия). Секции — по номеру; у зон и ящиков — только их поля части. */
function copyPart(dst: C, src: C, p: Exclude<ModulePart, 'sizes' | 'construction'>, sections: boolean): void {
  const d = dst as unknown as Record<string, unknown>;
  const s = src as unknown as Record<string, unknown>;
  for (const k of TOP[p]) {
    if (p === 'fronts' && k === 'handle') {
      d.handle = { ...clone(src.handle), color: dst.handle.color };
      continue;
    }
    if (s[k] === undefined) delete d[k];
    else d[k] = clone(s[k]);
  }
  if (p === 'fill' && dst.light && src.light === undefined) delete d.light;
  if (p === 'finish') {
    dst.handle = { ...dst.handle, color: src.handle.color };
    if (dst.light) dst.light = { ...dst.light, ...(src.light?.color ? { color: src.light.color } : {}) };
    const keys = new Set([...Object.keys(dst.panels ?? {}), ...Object.keys(src.panels ?? {})]) as Set<keyof NonNullable<C['panels']>>;
    if (keys.size) {
      const panels = { ...dst.panels };
      for (const k of keys) {
        const { material, color } = src.panels?.[k] ?? {};
        const { material: _m, color: _c, ...rest } = panels[k] ?? {};
        panels[k] = { ...rest, ...(material ? { material } : {}), ...(color ? { color } : {}) };
      }
      dst.panels = panels;
    }
  }
  if (p === 'mechanisms' && (src.corner || dst.corner) && dst.corner) {
    dst.corner = { ...dst.corner, door: src.corner?.door, foldHinge: src.corner?.foldHinge };
    if (dst.corner.door === undefined) delete dst.corner.door;
    if (dst.corner.foldHinge === undefined) delete dst.corner.foldHinge;
  }
  if (!sections) return;
  dst.sections = dst.sections.map((t, i) => {
    const f = src.sections[i];
    const n: S = { ...t };
    const nr = n as unknown as Record<string, unknown>;
    const fr = f as unknown as Record<string, unknown>;
    if (p === 'fill' || p === 'fronts')
      for (const k of SEC[p]) {
        if (fr[k] === undefined) delete nr[k];
        else nr[k] = clone(fr[k]);
      }
    if (p === 'fronts' || p === 'finish') {
      // свои настройки фасадов: вид — «Фасады», цвет и материал — «Отделка»
      const keys = new Set([...Object.keys(t.facades ?? {}), ...Object.keys(f.facades ?? {})]);
      const out: NonNullable<S['facades']> = {};
      for (const k of keys) {
        const mine = t.facades?.[k] ?? {};
        const their = f.facades?.[k] ?? {};
        const look = p === 'finish' ? { color: their.color, material: their.material } : { style: their.style, glassShare: their.glassShare, handle: clone(their.handle) };
        const keep = p === 'finish' ? { style: mine.style, glassShare: mine.glassShare, handle: mine.handle } : { color: mine.color, material: mine.material };
        const o = Object.fromEntries(Object.entries({ ...keep, ...look }).filter(([, v]) => v !== undefined));
        if (Object.keys(o).length) out[k] = o;
      }
      if (Object.keys(out).length) n.facades = out;
      else delete n.facades;
    }
    if (p === 'mechanisms') {
      n.drawers = t.drawers.map((dr, k) => ({ ...dr, fill: f.drawers[k]?.fill ?? dr.fill, ...(f.drawers[k]?.depth !== undefined ? { depth: f.drawers[k].depth } : {}) }));
      if (t.zones && f.zones)
        n.zones = t.zones.map((z, k) => ({ ...z, ...(f.zones![k]?.fill ? { fill: f.zones![k].fill } : {}), ...(f.zones![k]?.depth !== undefined ? { depth: f.zones![k].depth } : {}) }));
    }
    if (p === 'fill') {
      n.drawersInside = f.drawersInside;
      if (n.drawersInside === undefined) delete nr.drawersInside;
    }
    return n;
  });
}

type Sized = Pick<FurnitureItem, 'width' | 'depth' | 'height' | 'elevation'>;
export interface ModuleSource extends Sized {
  type: string;
  cabinet?: CabinetSpec;
}

export interface ApplyResult {
  patch: Partial<Pick<FurnitureItem, 'width' | 'depth' | 'height' | 'elevation' | 'cabinet'>>;
  /** Что перенесено и что нет (почему). */
  done: ModulePart[];
  skipped: { part: ModulePart; why: string }[];
  notes: string[];
}

/**
 * Перенести части модуля m на шкаф f. Конструкция — только на тот же тип (иначе пропуск); наполнение, фасады и механизмы без
 * конструкции — только если секции устроены одинаково; отделка — на любой шкаф. После — подгонка под размеры (fitCabinet).
 */
export function applyModuleParts(f: FurnitureItem & { cabinet?: CabinetSpec }, target: CabinetSpec, m: ModuleSource, parts: ModulePart[]): ApplyResult {
  const done: ModulePart[] = [];
  const skipped: ApplyResult['skipped'] = [];
  const mc = m.cabinet;
  const want = new Set(parts);
  if (!mc) {
    if (want.has('sizes')) done.push('sizes');
    for (const p of parts) if (p !== 'sizes') skipped.push({ part: p, why: 'в модуле нет конструкции шкафа' });
    return { patch: want.has('sizes') ? { width: m.width, depth: m.depth, height: m.height, elevation: m.elevation } : {}, done, skipped, notes: [] };
  }
  let construction = want.has('construction');
  if (construction && m.type !== f.type) {
    construction = false;
    skipped.push({ part: 'construction', why: 'другой вид мебели — конструкция переносится только на такой же' });
  }
  // основа — конструкция модуля или шкафа; остальные части — из модуля (отмечены) или из шкафа (не отмечены)
  const out: C = structuredClone(construction ? mc : target);
  if (construction) {
    done.push('construction');
    delete out.preset;
    if (mc.preset) out.preset = mc.preset;
  }
  const same = sameStructure(mc, target);
  for (const p of ['fill', 'fronts', 'mechanisms', 'finish'] as const) {
    const fromModule = want.has(p);
    const src = fromModule ? mc : target;
    // основа уже из нужного источника — нечего копировать
    if ((construction && fromModule) || (!construction && !fromModule)) {
      if (fromModule) done.push(p);
      continue;
    }
    const sectionPart = p !== 'finish';
    if (sectionPart && !same) {
      if (fromModule) skipped.push({ part: p, why: 'секции шкафа устроены иначе, чем в модуле — перенесите вместе с конструкцией' });
      copyPart(out, src, p, false);
      continue;
    }
    copyPart(out, src, p, true);
    if (fromModule) done.push(p);
  }
  const size: Sized = want.has('sizes') ? { width: m.width, depth: m.depth, height: m.height, elevation: m.elevation } : { width: f.width, depth: f.depth, height: f.height, elevation: f.elevation };
  if (want.has('sizes')) done.push('sizes');
  const prevSize = construction ? m : f;
  const fit = fitCabinet(size, out, { f: prevSize, c: out });
  const cabinet = syncCabinet(size, fit.cabinet);
  return { patch: { ...(want.has('sizes') ? size : {}), cabinet }, done, skipped, notes: fit.notes };
}

/** Какие части несёт модуль: сохранённые (нет списка — всё); без конструкции шкафа — только размеры. */
export function moduleParts(m: { parts?: ModulePart[]; cabinet?: CabinetSpec }): ModulePart[] {
  const p = m.parts ?? ALL_PARTS;
  return m.cabinet ? p : p.filter((x) => x === 'sizes');
}
