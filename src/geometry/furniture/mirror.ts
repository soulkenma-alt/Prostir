// Зеркальное отражение предмета (23.12.2026): тумба стола, подлокотник, скос, петли — на другую сторону; спинка остаётся у стены.
// Шкаф отражается данными (секции в обратном порядке, петли напротив). Остальная мебель — своими настройками «слева / справа»,
// а если их не хватает — признаком `FurnitureItem.mirror` (вся форма зеркально, families/core `paramGeom`).
import { cabinetOf, cornerSideOf, frameOf, sectionSpans, type CabinetSpec, type OpenKind, type SectionSpec, type ZoneSpec } from '../../model/cabinet';
import { fridgeHinge, isFreestandingFridge } from '../../model/fridgeFit';
import { presetSignature } from '../../model/cabinetPresets';
import { spanSuffix } from '../../model/frontSpans';
import type { ParamValues } from '../../model/param';
import type { FurnitureItem, Point } from '../../model/types';
import { ctxOf, paramGeom, paramOf } from '../families';
import { cabinetParts } from './cabinetParts';

type Side = 'left' | 'right';
const other = (s: Side): Side => (s === 'left' ? 'right' : 'left');
const flipOpen = (o: OpenKind): OpenKind => (o === 'left' || o === 'right' ? other(o) : o);

function mirrorZone(z: ZoneSpec): ZoneSpec {
  return {
    ...z,
    ...(z.opening ? { opening: flipOpen(z.opening) } : {}),
    ...(z.doorSplit !== undefined ? { doorSplit: 1 - z.doorSplit } : {}),
    ...(z.notch ? { notch: { ...z.notch, x: -z.notch.x } } : {}),
    ...(z.cols ? { cols: [...z.cols].reverse().map((c) => ({ ...c, zones: c.zones.map(mirrorZone) })) } : {}),
  };
}

/** Створки пары меняются местами: своя отделка и ручка едут за своей створкой. */
function doorKeys(s: SectionSpec): (key: string) => string {
  const pairs = new Set<string>();
  const walk = (zs: ZoneSpec[]) => zs.forEach((z) => (z.doors === 2 && pairs.add(z.id), z.cols?.forEach((c) => walk(c.zones))));
  walk(s.zones ?? []);
  return (key) => key.replace(/door(@([^:]+)|:r\d+)?:([01])(?=$|:)/, (all, mid = '', zone, k) => ((zone ? pairs.has(zone) : s.doors === 2) ? `door${mid}:${1 - Number(k)}` : all));
}
const renamed = <T>(rec: Record<string, T>, f: (k: string) => string): Record<string, T> => Object.fromEntries(Object.entries(rec).map(([k, x]) => [f(k), x]));

function mirrorSection(s: SectionSpec, width: number): SectionSpec {
  return {
    ...s,
    opening: flipOpen(s.opening),
    ...(s.doorSplit !== undefined ? { doorSplit: 1 - s.doorSplit } : {}),
    ...(s.dividers ? { dividers: s.dividers.map((d) => ({ ...d, x: width - d.x })) } : {}),
    ...(s.zones ? { zones: s.zones.map(mirrorZone) } : {}),
    ...(s.facades ? { facades: renamed(s.facades, doorKeys(s)) } : {}),
  };
}

/** Шкаф зеркально: то же устройство, левое — справа. */
export function mirrorSpec(f: Pick<FurnitureItem, 'width' | 'depth' | 'height'>, c: CabinetSpec): CabinetSpec {
  // Г-угловой: плечи и петли описаны от угла и торца — меняется только сторона угла
  const L = !!c.corner;
  const spans = L ? [] : sectionSpans(c, frameOf(f, c));
  let sections = L ? c.sections : c.sections.map((s, i) => mirrorSection(s, spans[i] ? spans[i].x1 - spans[i].x0 : 0)).reverse();
  // вид общего фасада хранится у первой (левой) его секции
  for (const sp of c.spans ?? []) {
    const key = spanSuffix(sp.id);
    const mine = sections.filter((s) => sp.sections.includes(s.id));
    const look = mine.map((s) => s.facades?.[key]).find(Boolean);
    if (!look) continue;
    sections = sections.map((s) => {
      if (!mine.includes(s)) return s;
      const { [key]: _old, ...rest } = s.facades ?? {};
      void _old;
      return { ...s, facades: s === mine[0] ? { ...rest, [key]: look } : rest };
    });
  }
  const { left, right, ...panels } = c.panels ?? {};
  const n = c.sections.length;
  const lookKey = (k: string) => {
    if (L) return k;
    if (/^body:(left|right)(?=$|:)/.test(k)) return k.replace(/left|right/, (s) => other(s as Side));
    if (/^body:partition\d+/.test(k)) return k.replace(/\d+/, (i) => String(n - 2 - Number(i)));
    const s = c.sections.find((x) => k.startsWith(`sec:${x.id}:`));
    return s ? doorKeys(s)(k) : k;
  };
  return {
    ...c,
    sections,
    ...(c.panels && !L ? { panels: { ...panels, ...(right ? { left: right } : {}), ...(left ? { right: left } : {}) } } : {}),
    ...(c.looks ? { looks: renamed(c.looks, lookKey) } : {}),
    ...(c.shape ? { shape: { ...c.shape, side: other(c.shape.side) } } : {}),
    ...(c.slope ? { slope: { ...c.slope, side: other(c.slope.side) } } : {}),
    ...(c.corner ? { corner: { ...c.corner, side: other(c.corner.side) } } : {}),
    ...(c.spans ? { spans: c.spans.map((s) => ({ ...s, opening: flipOpen(s.opening), ...(s.split !== undefined ? { split: 1 - s.split } : {}) })) } : {}),
    ...(c.sink
      ? {
          sink: {
            ...c.sink,
            x: -c.sink.x,
            ...(c.sink.shift !== undefined ? { shift: -c.sink.shift } : {}),
            ...(c.sink.volumes ? { volumes: Object.fromEntries(Object.entries(c.sink.volumes).map(([k, b]) => [k, b && { ...b, x0: -b.x1, x1: -b.x0 }])) } : {}),
          },
        }
      : {}),
    ...(c.dishwasher
      ? {
          dishwasher: {
            ...c.dishwasher,
            storage: c.dishwasher.storage === 'none' ? 'none' : other(c.dishwasher.storage),
            ...(c.dishwasher.hinge ? { hinge: other(c.dishwasher.hinge) } : {}),
          },
        }
      : {}),
    // отражённая готовая конфигурация — та же, а не «изменена вручную»
    ...(c.preset && c.preset.sig === presetSignature(c.sections) ? { preset: { ...c.preset, sig: presetSignature(sections) } } : {}),
  };
}

interface Piece {
  poly: Point[];
  z0: number;
  z1: number;
  color: string;
  role?: string;
}
/** Отпечаток формы; mirrored — отражённой. Порядок деталей и названия не важны. */
function signature(list: Piece[], mirrored = false): string {
  const r = (x: number) => Math.sign(x) * Math.round(Math.abs(x) - 0.01) || 0;
  return list
    .map((p) => {
      const pts = p.poly.map((q) => `${r(mirrored ? -q.x : q.x)},${r(q.y)}`).sort();
      return `${pts.join(' ')}|${r(p.z0)}|${r(p.z1)}|${p.color}`;
    })
    .sort()
    .join(';');
}
export const shapeSignature = signature;

const piecesOf = (f: FurnitureItem): Piece[] => {
  const c = cabinetOf(f);
  return c ? cabinetParts(f, c) : (paramGeom(f)?.parts ?? []);
};

/** Настройки «слева / справа» наоборот. */
function flippedValues(f: FurnitureItem): ParamValues {
  const spec = paramOf(f)!;
  const c = ctxOf(f)!;
  const v: ParamValues = { ...spec.v };
  for (const x of c.fam.fields) {
    const now = c.get(x.key);
    if (x.kind !== 'select' || (now !== 'left' && now !== 'right') || !x.options?.some((o) => o.id === other(now))) continue;
    v[x.key] = other(now);
  }
  return v;
}

function build(f: FurnitureItem): Partial<FurnitureItem> | null {
  const sides = {
    ...(f.counterOver ? { counterOver: { ...f.counterOver, left: f.counterOver.right, right: f.counterOver.left } } : {}),
    ...(f.gapsOk ? { gapsOk: f.gapsOk.map(other) } : {}),
    ...(f.fridgeFit?.hinge ? { fridgeFit: { ...f.fridgeFit, hinge: other(f.fridgeFit.hinge) } } : {}),
  };
  const c = cabinetOf(f);
  if (c) {
    const cabinet = mirrorSpec(f, c);
    const same = !cornerSideOf(c) && !Object.keys(sides).length && signature(cabinetParts(f, c)) === signature(cabinetParts(f, cabinet));
    return same ? null : { ...sides, cabinet };
  }
  if (f.sinkObj?.wing === 'left' || f.sinkObj?.wing === 'right') return { sinkObj: { ...f.sinkObj, wing: other(f.sinkObj.wing) } };
  // холодильник сам по себе: дверь — на другую сторону
  if (isFreestandingFridge(f)) return { doorHinge: other(fridgeHinge(undefined, f)) };
  const spec = paramOf(f);
  if (!spec) return null;
  const parts = piecesOf(f);
  const want = signature(parts, true);
  if (!parts.length || want === signature(parts)) return null;
  if (f.mirror) return { mirror: undefined };
  const own: Partial<FurnitureItem> = { param: { ...spec, v: flippedValues(f) } };
  return signature(piecesOf({ ...f, ...own })) === want ? own : { mirror: true };
}

const cache = new WeakMap<FurnitureItem, Partial<FurnitureItem> | null>();
/** Что изменить, чтобы предмет стал зеркальным; null — он одинаковый с обеих сторон. */
export function mirrorPatch(f: FurnitureItem): Partial<FurnitureItem> | null {
  if (!cache.has(f)) cache.set(f, build(f));
  return cache.get(f)!;
}
