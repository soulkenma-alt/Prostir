// Столешница и фартук по плитам магазина (14.12.2026). Контур столешницы режется на прямые участки (в углу — шов по умолчанию:
// угол целиком у одного плеча), длинный участок — швами не ближе 100 мм к вырезам мойки / варочной (или где угодно);
// участки раскладываются по плитам (3050 / 4100 / 4200 × 600 по умолчанию; у материала — свои), считается число плит
// и стоимость — за плиту или за погонный метр. Без React/Konva.
import type { SlabSpec } from '../../model/estimateSettings';
import type { Countertop, Point } from '../../model/types';
import { cutoutPolygon } from './countertop';

export const SEAM_CLEAR = 100;
const KERF = 5;

export interface SlabPiece {
  length: number;
  width: number;
  /** Участок длиннее плиты разрезан швом не в углу. */
  extraSeam?: boolean;
}

export interface SlabPlan {
  pieces: SlabPiece[];
  /** Плиты: размер → штук. */
  slabs: { length: number; width: number; count: number; price?: number }[];
  /** Швы: всего и не в углу. */
  seams: number;
  straightSeams: number;
  /** Участки шире самой широкой плиты. */
  tooWide: number;
  /** Погонные метры участков. */
  metres: number;
  cost?: number;
  notes: string[];
}

const rot = (p: Point, c: number, s: number): Point => ({ x: p.x * c + p.y * s, y: -p.x * s + p.y * c });

/** Прямоугольные участки контура (в осях самой длинной стороны); не прямоугольный — один участок по габариту. */
export function counterRects(points: Point[]): { x0: number; x1: number; y0: number; y1: number; c: number; s: number }[] {
  let best = 0;
  let k0 = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    if (l > best) {
      best = l;
      k0 = i;
    }
  }
  const a = points[k0];
  const b = points[(k0 + 1) % points.length];
  const ang = Math.atan2(b.y - a.y, b.x - a.x);
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  const loc = points.map((p) => rot(p, c, s));
  const ortho = loc.every((p, i) => {
    const q = loc[(i + 1) % loc.length];
    return Math.abs(p.x - q.x) < 0.5 || Math.abs(p.y - q.y) < 0.5;
  });
  const xs0 = loc.map((p) => p.x);
  const ys0 = loc.map((p) => p.y);
  if (!ortho) return [{ x0: Math.min(...xs0), x1: Math.max(...xs0), y0: Math.min(...ys0), y1: Math.max(...ys0), c, s }];
  // полосы по x между вершинами; в полосе — интервалы по y (горизонтальные рёбра, пересекающие середину полосы)
  const xs = [...new Set(xs0.map((x) => Math.round(x * 10) / 10))].sort((m, n) => m - n);
  const strips: { x0: number; x1: number; ys: [number, number][] }[] = [];
  for (let i = 0; i + 1 < xs.length; i++) {
    const xm = (xs[i] + xs[i + 1]) / 2;
    const hits: number[] = [];
    for (let k = 0; k < loc.length; k++) {
      const p = loc[k];
      const q = loc[(k + 1) % loc.length];
      if (Math.abs(p.y - q.y) < 0.5 && (p.x - xm) * (q.x - xm) < 0) hits.push(p.y);
    }
    hits.sort((m, n) => m - n);
    const ys: [number, number][] = [];
    for (let j = 0; j + 1 < hits.length; j += 2) ys.push([hits[j], hits[j + 1]]);
    strips.push({ x0: xs[i], x1: xs[i + 1], ys });
  }
  // соседние полосы с одинаковыми интервалами — одним участком
  const out: { x0: number; x1: number; y0: number; y1: number; c: number; s: number }[] = [];
  const open = new Map<string, { x0: number; x1: number; y0: number; y1: number; c: number; s: number }>();
  for (const st of strips) {
    const keys = new Set<string>();
    for (const [y0, y1] of st.ys) {
      const key = `${Math.round(y0)}|${Math.round(y1)}`;
      keys.add(key);
      const r = open.get(key);
      if (r && Math.abs(r.x1 - st.x0) < 0.5) r.x1 = st.x1;
      else {
        const nr = { x0: st.x0, x1: st.x1, y0, y1, c, s };
        open.set(key, nr);
        out.push(nr);
      }
    }
    for (const k of [...open.keys()]) if (!keys.has(k)) open.delete(k);
  }
  return out;
}

/** Раскладка участков по плитам: от крупных, первая плита с остатком; потом каждая плита — до наименьшего подходящего размера. */
export function packSlabs(pieces: SlabPiece[], spec: SlabSpec): Pick<SlabPlan, 'slabs' | 'tooWide'> {
  const sizes = [...spec.sizes].sort((a, b) => b.length - a.length);
  const maxW = Math.max(...sizes.map((x) => x.width));
  let tooWide = 0;
  const bins: { width: number; used: number; items: number[] }[] = [];
  for (const p of [...pieces].sort((a, b) => b.length - a.length)) {
    if (p.width > maxW + 0.5) {
      tooWide++;
      continue;
    }
    const big = sizes.filter((x) => x.width + 0.5 >= p.width)[0];
    const bin = bins.find((b) => b.width + 0.5 >= p.width && b.used + p.length <= big.length + 0.5);
    if (bin) {
      bin.used += p.length + KERF;
      bin.items.push(p.length);
    } else bins.push({ width: big.width, used: p.length + KERF, items: [p.length] });
  }
  const count = new Map<string, { length: number; width: number; count: number; price?: number }>();
  for (const b of bins) {
    const need = b.used - KERF;
    const fit = [...sizes].filter((x) => x.width === b.width && x.length + 0.5 >= need).sort((x, y) => x.length - y.length)[0] ?? sizes[0];
    const k = `${fit.length}×${fit.width}`;
    const cur = count.get(k) ?? { length: fit.length, width: fit.width, count: 0, ...(fit.price !== undefined ? { price: fit.price } : {}) };
    cur.count++;
    count.set(k, cur);
  }
  return { slabs: [...count.values()], tooWide };
}

/** Деление длинного участка швами: не ближе SEAM_CLEAR к вырезам (интервалы запрета по длине участка). */
function splitRun(length: number, width: number, max: number, banned: [number, number][]): SlabPiece[] {
  if (length <= max + 0.5) return [{ length, width }];
  const out: SlabPiece[] = [];
  let start = 0;
  while (length - start > max + 0.5) {
    let cut = start + max;
    // шов в запретной зоне — отступаем к началу
    for (const [a, b] of [...banned].sort((m, n) => n[0] - m[0])) if (cut > a && cut < b) cut = a;
    if (cut <= start + 100) cut = start + max; // некуда отступить — режем по плите
    out.push({ length: cut - start, width, extraSeam: true });
    start = cut;
  }
  out.push({ length: length - start, width, extraSeam: true });
  return out;
}

export interface SlabCell {
  /** Прямоугольник сетки в осях участка (локальные). */
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

export interface SlabPart {
  /** Кусок столешницы — ячейки сетки (контур может быть не прямоугольным: нужна плита по габариту). */
  cells: SlabCell[];
  /** Габарит куска в локальных осях. */
  box: SlabCell;
  along: 'x' | 'y';
  length: number;
  width: number;
  /** Прямые швы внутри куска: мм от начала (box.x0 или box.y0). */
  seams: number[];
  /** Запрет швов (интервалы от начала) — у вырезов. */
  banned: [number, number][];
}

export interface SlabVariant {
  key: string;
  parts: SlabPart[];
  /** Швы между кусками: отрезки в локальных осях. */
  cuts: [Point, Point][];
  /** Шов между кусками ближе SEAM_CLEAR к вырезу. */
  nearCutout: boolean;
  plan: SlabPlan;
  /** Из локальных осей в план. */
  c: number;
  s: number;
}

const unrot = (p: Point, c: number, s: number): Point => ({ x: p.x * c - p.y * s, y: p.x * s + p.y * c });
/** Точка локальных осей варианта → план. */
export const slabToWorld = (v: Pick<SlabVariant, 'c' | 's'>, p: Point): Point => unrot(p, v.c, v.s);

function planOf(parts: SlabPart[], extraSeams: number, spec: SlabSpec): SlabPlan {
  const pieces: SlabPiece[] = [];
  let straight = 0;
  for (const pt of parts) {
    const cuts = [0, ...pt.seams, pt.length];
    for (let i = 0; i + 1 < cuts.length; i++) pieces.push({ length: cuts[i + 1] - cuts[i], width: pt.width, ...(pt.seams.length ? { extraSeam: true } : {}) });
    straight += pt.seams.length;
  }
  const maxL = Math.max(...spec.sizes.map((x) => x.length));
  const notes: string[] = [];
  if (straight && spec.seams === 'corner') notes.push(`Кусок длиннее плиты ${maxL} мм — нужен шов на прямом участке (не ближе ${SEAM_CLEAR} мм к вырезам)`);
  const packed = packSlabs(pieces, spec);
  if (packed.tooWide) notes.push(`Кусков шире плиты: ${packed.tooWide} — нужна плита шире или склейка`);
  const metres = Math.round((pieces.reduce((s, x) => s + x.length, 0) / 1000) * 100) / 100;
  const cost =
    spec.mode === 'm'
      ? spec.perMetre === undefined
        ? undefined
        : Math.round(metres * spec.perMetre * 100) / 100
      : packed.slabs.every((x) => x.price !== undefined)
        ? packed.slabs.reduce((s, x) => s + x.count * x.price!, 0)
        : undefined;
  return { pieces, ...packed, seams: extraSeams + straight, straightSeams: straight, metres, ...(cost !== undefined ? { cost } : {}), notes };
}

/** Деление длинного куска: швы равномерно по плите, мимо запретов; свои места — если подходят. */
function seamsFor(length: number, maxL: number, banned: [number, number][], own?: number[]): number[] {
  if (own?.length) {
    const cuts = [0, ...[...own].sort((a, b) => a - b), length];
    const ok = cuts.every((x, i) => i === 0 || (x - cuts[i - 1] <= maxL + 0.5 && x - cuts[i - 1] >= 100)) && own.every((x) => !banned.some(([a, b]) => x > a && x < b));
    if (ok) return [...own].sort((a, b) => a - b);
  }
  if (length <= maxL + 0.5) return [];
  return splitRun(length, 0, maxL, banned)
    .slice(0, -1)
    .reduce<number[]>((acc, p) => [...acc, (acc[acc.length - 1] ?? 0) + p.length], []);
}

const VARIANTS_MAX = 3;

/**
 * Варианты раскроя столешницы (14.12.2026): у каждого внутреннего угла контура — шов по одной из двух сторон или без шва
 * (кусок не прямоугольный — плита по габариту). Годятся варианты, где каждый кусок не шире плиты; лучшие — меньше кусков и швов,
 * меньше отходов, меньше плит. Не прямоугольный в целом контур (не под 90°) — один кусок по габариту.
 */
export function slabVariants(ct: Pick<Countertop, 'points' | 'cutouts' | 'slabPlan'>, spec: SlabSpec): SlabVariant[] {
  const pts = ct.points;
  const maxL = Math.max(...spec.sizes.map((x) => x.length));
  const maxW = Math.max(...spec.sizes.map((x) => x.width));
  // оси — по самой длинной стороне
  let best = 0;
  let k0 = 0;
  for (let i = 0; i < pts.length; i++) {
    const l = Math.hypot(pts[(i + 1) % pts.length].x - pts[i].x, pts[(i + 1) % pts.length].y - pts[i].y);
    if (l > best) {
      best = l;
      k0 = i;
    }
  }
  const ang = Math.atan2(pts[(k0 + 1) % pts.length].y - pts[k0].y, pts[(k0 + 1) % pts.length].x - pts[k0].x);
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  const loc = pts.map((p) => rot(p, c, s));
  const cutBoxes = (ct.cutouts ?? [])
    .filter((cu) => cu.kind !== 'other')
    .map((cu) => {
      const q = cutoutPolygon(ct as Countertop, cu).map((p) => rot(p, c, s));
      return { x0: Math.min(...q.map((p) => p.x)), x1: Math.max(...q.map((p) => p.x)), y0: Math.min(...q.map((p) => p.y)), y1: Math.max(...q.map((p) => p.y)) };
    });
  const ortho = loc.every((p, i) => {
    const q = loc[(i + 1) % loc.length];
    return Math.abs(p.x - q.x) < 0.5 || Math.abs(p.y - q.y) < 0.5;
  });
  const rnd = (x: number) => Math.round(x * 10) / 10;
  const xs = [...new Set(loc.map((p) => rnd(p.x)))].sort((m, n) => m - n);
  const ys = [...new Set(loc.map((p) => rnd(p.y)))].sort((m, n) => m - n);
  const nx = xs.length - 1;
  const ny = ys.length - 1;
  const inPoly = (p: Point) => {
    let inside = false;
    for (let i = 0, j = loc.length - 1; i < loc.length; j = i++) {
      const a = loc[i];
      const b = loc[j];
      if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
  };
  const inside: boolean[][] = [];
  for (let i = 0; i < nx; i++) {
    inside.push([]);
    for (let j = 0; j < ny; j++) inside[i].push(inPoly({ x: (xs[i] + xs[i + 1]) / 2, y: (ys[j] + ys[j + 1]) / 2 }));
  }
  const cellOk = (i: number, j: number) => i >= 0 && j >= 0 && i < nx && j < ny && inside[i][j];
  // внутренние углы: шаг по стороне продолжается в контур
  const area2 = loc.reduce((acc, p, i) => acc + p.x * loc[(i + 1) % loc.length].y - loc[(i + 1) % loc.length].x * p.y, 0);
  type Ray = { a: number; b: number; dx: number; dy: number };
  const reflex: Ray[][] = [];
  if (ortho)
    for (let k = 0; k < loc.length; k++) {
      const pr = loc[(k - 1 + loc.length) % loc.length];
      const p = loc[k];
      const nx2 = loc[(k + 1) % loc.length];
      const din = { x: Math.sign(rnd(p.x - pr.x)), y: Math.sign(rnd(p.y - pr.y)) };
      const dout = { x: Math.sign(rnd(nx2.x - p.x)), y: Math.sign(rnd(nx2.y - p.y)) };
      const cross = din.x * dout.y - din.y * dout.x;
      if (cross === 0 || Math.sign(cross) === Math.sign(area2)) continue; // выпуклый
      const a = xs.indexOf(rnd(p.x));
      const b = ys.indexOf(rnd(p.y));
      // продолжение входящей стороны и обратное исходящей
      reflex.push([
        { a, b, dx: din.x, dy: din.y },
        { a, b, dx: -dout.x, dy: -dout.y },
      ]);
    }
  if (!ortho || reflex.length > 7 || !nx || !ny) {
    // один кусок по габариту
    const box = { x0: Math.min(...loc.map((p) => p.x)), x1: Math.max(...loc.map((p) => p.x)), y0: Math.min(...loc.map((p) => p.y)), y1: Math.max(...loc.map((p) => p.y)) };
    const along = box.x1 - box.x0 >= box.y1 - box.y0 ? 'x' : 'y';
    const length = along === 'x' ? box.x1 - box.x0 : box.y1 - box.y0;
    const part: SlabPart = { cells: [box], box, along, length, width: along === 'x' ? box.y1 - box.y0 : box.x1 - box.x0, seams: [], banned: [] };
    part.seams = seamsFor(length, maxL, [], ct.slabPlan?.seams?.['0']);
    return [{ key: 'one', parts: [part], cuts: [], nearCutout: false, plan: planOf([part], 0, spec), c, s }];
  }
  // рёбра сетки: v — вертикальное ребро слева от ячейки i (x = xs[i]), h — горизонтальное снизу от ячейки j
  const out: SlabVariant[] = [];
  const seen = new Set<string>();
  const total = 3 ** reflex.length;
  for (let combo = 0; combo < total; combo++) {
    const vCut = new Set<string>();
    const hCut = new Set<string>();
    const cuts: [Point, Point][] = [];
    let m = combo;
    for (const rays of reflex) {
      const pick = m % 3;
      m = Math.floor(m / 3);
      if (pick === 2) continue;
      const r = rays[pick];
      if (r.dx !== 0) {
        // горизонтальный шов по y = ys[b], идём по x
        let i = r.dx > 0 ? r.a : r.a - 1;
        const i0 = i;
        while (cellOk(i, r.b - 1) && cellOk(i, r.b)) {
          hCut.add(`${i}|${r.b}`);
          i += r.dx;
        }
        if (i !== i0) cuts.push([{ x: xs[r.a], y: ys[r.b] }, { x: r.dx > 0 ? xs[i] : xs[i + 1], y: ys[r.b] }]);
      } else {
        let j = r.dy > 0 ? r.b : r.b - 1;
        const j0 = j;
        while (cellOk(r.a - 1, j) && cellOk(r.a, j)) {
          vCut.add(`${r.a}|${j}`);
          j += r.dy;
        }
        if (j !== j0) cuts.push([{ x: xs[r.a], y: ys[r.b] }, { x: xs[r.a], y: r.dy > 0 ? ys[j] : ys[j + 1] }]);
      }
    }
    // куски — связные ячейки без шва между ними
    const id = new Map<string, number>();
    const comps: [number, number][][] = [];
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < ny; j++) {
        if (!inside[i][j] || id.has(`${i},${j}`)) continue;
        const comp: [number, number][] = [];
        const stack: [number, number][] = [[i, j]];
        id.set(`${i},${j}`, comps.length);
        while (stack.length) {
          const [a, b] = stack.pop()!;
          comp.push([a, b]);
          const nb: [number, number, boolean][] = [
            [a + 1, b, !vCut.has(`${a + 1}|${b}`)],
            [a - 1, b, !vCut.has(`${a}|${b}`)],
            [a, b + 1, !hCut.has(`${a}|${b + 1}`)],
            [a, b - 1, !hCut.has(`${a}|${b}`)],
          ];
          for (const [p, q, open] of nb)
            if (open && cellOk(p, q) && !id.has(`${p},${q}`)) {
              id.set(`${p},${q}`, comps.length);
              stack.push([p, q]);
            }
        }
        comps.push(comp);
      }
    const sig = comps
      .map((cm) =>
        cm
          .map(([a, b]) => `${a},${b}`)
          .sort()
          .join(';'),
      )
      .sort()
      .join('/');
    if (seen.has(sig)) continue;
    seen.add(sig);
    const parts: SlabPart[] = comps.map((cm, k) => {
      const cells = cm.map(([a, b]) => ({ x0: xs[a], x1: xs[a + 1], y0: ys[b], y1: ys[b + 1] }));
      const box = { x0: Math.min(...cells.map((x) => x.x0)), x1: Math.max(...cells.map((x) => x.x1)), y0: Math.min(...cells.map((x) => x.y0)), y1: Math.max(...cells.map((x) => x.y1)) };
      const along: 'x' | 'y' = box.x1 - box.x0 >= box.y1 - box.y0 ? 'x' : 'y';
      const length = along === 'x' ? box.x1 - box.x0 : box.y1 - box.y0;
      const width = along === 'x' ? box.y1 - box.y0 : box.x1 - box.x0;
      const banned: [number, number][] = cutBoxes
        .filter((b) => b.x1 > box.x0 && b.x0 < box.x1 && b.y1 > box.y0 && b.y0 < box.y1)
        .map((b) => (along === 'x' ? [b.x0 - box.x0 - SEAM_CLEAR, b.x1 - box.x0 + SEAM_CLEAR] : [b.y0 - box.y0 - SEAM_CLEAR, b.y1 - box.y0 + SEAM_CLEAR]) as [number, number]);
      return { cells, box, along, length, width, seams: [], banned, k } as SlabPart & { k: number };
    });
    const key = sig;
    for (const [k, pt] of parts.entries()) pt.seams = seamsFor(pt.length, maxL, pt.banned, ct.slabPlan?.key === key ? ct.slabPlan.seams?.[String(k)] : undefined);
    const nearCutout = cuts.some(([a, b]) =>
      cutBoxes.some((bx) => Math.max(a.x, b.x) > bx.x0 - SEAM_CLEAR && Math.min(a.x, b.x) < bx.x1 + SEAM_CLEAR && Math.max(a.y, b.y) > bx.y0 - SEAM_CLEAR && Math.min(a.y, b.y) < bx.y1 + SEAM_CLEAR),
    );
    out.push({ key, parts, cuts, nearCutout, plan: planOf(parts, parts.length - 1, spec), c, s });
  }
  const waste = (vr: SlabVariant) => vr.parts.reduce((acc, pt) => acc + (pt.box.x1 - pt.box.x0) * (pt.box.y1 - pt.box.y0) - pt.cells.reduce((q, x) => q + (x.x1 - x.x0) * (x.y1 - x.y0), 0), 0);
  const slabsN = (vr: SlabVariant) => vr.plan.slabs.reduce((acc, x) => acc + x.count, 0);
  const narrow = (vr: SlabVariant) => vr.parts.filter((pt) => pt.width < 150).length;
  const wide = (vr: SlabVariant) => vr.parts.filter((pt) => pt.width > maxW + 0.5).length;
  out.sort(
    (a, b) =>
      wide(a) - wide(b) ||
      Number(a.nearCutout) - Number(b.nearCutout) ||
      narrow(a) - narrow(b) ||
      a.plan.seams - b.plan.seams ||
      slabsN(a) - slabsN(b) ||
      waste(a) - waste(b),
  );
  return out;
}

/** Лучшие варианты для показа (выбранный — всегда среди них). */
export function slabChoices(ct: Pick<Countertop, 'points' | 'cutouts' | 'slabPlan'>, spec: SlabSpec): { list: SlabVariant[]; chosen: SlabVariant } {
  const all = slabVariants(ct, spec);
  const chosen = all.find((x) => x.key === ct.slabPlan?.key) ?? all[0];
  const list = all.slice(0, VARIANTS_MAX);
  if (chosen && !list.includes(chosen)) list[list.length - 1] = chosen;
  return { list, chosen };
}

/** План плит для столешницы — по выбранному варианту раскроя (нет — лучший). */
export function countertopSlabs(ct: Pick<Countertop, 'points' | 'cutouts'> & { slabPlan?: Countertop['slabPlan'] }, spec: SlabSpec): SlabPlan {
  const { chosen } = slabChoices(ct, spec);
  return chosen ? chosen.plan : planOf([], 0, spec);
}

/** План плит для фартука: участки — длина × высота (полосы фартука по стенам). */
export function apronSlabs(runs: { length: number; height: number }[], spec: SlabSpec): SlabPlan {
  const maxL = Math.max(...spec.sizes.map((x) => x.length));
  const pieces: SlabPiece[] = [];
  let straight = 0;
  for (const r of runs) {
    const parts = splitRun(r.length, r.height, maxL, []);
    straight += parts.length - 1;
    pieces.push(...parts);
  }
  const packed = packSlabs(pieces, spec);
  const notes = packed.tooWide ? [`Фартук выше плиты (${Math.max(...spec.sizes.map((x) => x.width))} мм): участков ${packed.tooWide}`] : [];
  const metres = Math.round((pieces.reduce((s, p) => s + p.length, 0) / 1000) * 100) / 100;
  const cost =
    spec.mode === 'm'
      ? spec.perMetre === undefined
        ? undefined
        : Math.round(metres * spec.perMetre * 100) / 100
      : packed.slabs.every((x) => x.price !== undefined)
        ? packed.slabs.reduce((s, x) => s + x.count * x.price!, 0)
        : undefined;
  return { pieces, ...packed, seams: straight + Math.max(0, runs.length - 1), straightSeams: straight, metres, ...(cost !== undefined ? { cost } : {}), notes };
}
