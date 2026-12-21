import type { FurnitureItem, Point } from '../../model/types';
import { axes, footprint, toWorld } from './furniture';
import type { WallGeometry } from '../walls/joints';
import { add, dot, normalize, perp, scale, sub } from '../vec';
import { isSolidWall } from '../../model/wallKind';
import { pointInPolygon } from '../polygon';

/** Угол в диапазоне (−45, 45] — разница направлений с точностью до 90°. */
export const wrap45 = (d: number) => {
  let x = d % 90;
  if (x > 45) x -= 90;
  if (x <= -45) x += 90;
  return x;
};

/** Линия, к которой можно прижать край предмета. out — наружу, в свободное пространство. */
export interface SnapLine {
  a: Point;
  b: Point;
  out: Point;
  /** Грань стены: прижимать можно только со свободной стороны. */
  wall: boolean;
  /** Грань смотрит в комнату (не наружная): предмет «спинкой к стене» предпочитает её и возвращается к ней из толщи стены. */
  room?: boolean;
  /** Толщина стены (для room — насколько центр может уйти за грань). */
  thick?: number;
}

export function wallSnapLines(g: WallGeometry, rooms?: Point[][]): SnapLine[] {
  const out: SnapLine[] = [];
  // грань в комнату: точка в 30 мм перед серединой грани внутри контура комнаты
  const inRoom = (a: Point, b: Point, n: Point) => {
    if (!rooms) return undefined;
    const q = { x: (a.x + b.x) / 2 + n.x * 30, y: (a.y + b.y) / 2 + n.y * 30 };
    return rooms.some((r) => pointInPolygon(q, r));
  };
  for (const gw of g.walls.values()) {
    if (!isSolidWall(gw.wall)) continue;
    const n = normalize(perp(sub(gw.b, gw.a)));
    const m = scale(n, -1);
    const thick = gw.wall.thickness;
    out.push({ a: gw.maxFace[0], b: gw.maxFace[1], out: n, wall: true, room: inRoom(gw.maxFace[0], gw.maxFace[1], n), thick });
    out.push({ a: gw.minFace[0], b: gw.minFace[1], out: m, wall: true, room: inRoom(gw.minFace[0], gw.minFace[1], m), thick });
  }
  return out;
}

export function furnitureSnapLines(items: FurnitureItem[]): SnapLine[] {
  const out: SnapLine[] = [];
  for (const f of items) {
    const p = footprint(f);
    for (let i = 0; i < 4; i++) {
      const a = p[i];
      const b = p[(i + 1) % 4];
      // обход углов по часовой на экране → наружная нормаль = −perp
      out.push({ a, b, out: scale(normalize(perp(sub(b, a))), -1), wall: false });
    }
  }
  return out;
}

type Frame = Pick<FurnitureItem, 'x' | 'y' | 'rotation' | 'width' | 'depth'> & { wallGap?: number };

export interface FurnitureSnap {
  x: number;
  y: number;
  rotation: number;
  guides: { from: Point; to: Point }[];
  /** По каким осям предмета сработала привязка (x — по ширине, y — по глубине). */
  snapped: { x: boolean; y: boolean };
  /** Спинка развёрнута к стене: участок грани стены за спинкой (для подсветки). */
  backWall?: { a: Point; b: Point; out: Point };
}

export interface SnapOptions {
  /** Предмет со спинкой (задняя стенка, техника): у любой ближней стены разворачивается спинкой к ней. */
  backTurn?: boolean;
}

/**
 * Привязка предмета: спинка прилипает к ближайшей стене (с поворотом вдоль неё),
 * края — к стенам и краям соседних предметов (вплотную или вровень).
 */
export function snapFurniture(f: Frame, lines: SnapLine[], tol: number, opts: SnapOptions = {}): FurnitureSnap {
  // отступ от стены (сервисная зона за нижним шкафом): привязываем габарит «шкаф + отступ», затем возвращаем центр шкафа
  const g = f.wallGap ?? 0;
  if (g <= 0) return snapCore(f, lines, tol, opts);
  const { uy } = axes(f);
  const ext = { x: f.x - (uy.x * g) / 2, y: f.y - (uy.y * g) / 2, rotation: f.rotation, width: f.width, depth: f.depth + g };
  const r = snapCore(ext, lines, tol, opts);
  const u2 = axes({ ...ext, rotation: r.rotation }).uy;
  return { ...r, x: r.x + (u2.x * g) / 2, y: r.y + (u2.y * g) / 2 };
}

/**
 * Ближняя стена для предмета со спинкой: при любом его повороте (боком, фасадом, спинкой). Расстояние — от грани стены
 * до ближайшего края предмета; стена, к которой спинка уже повёрнута, в выигрыше на `bias` — в углу предмет не мечется.
 */
/** Предмет переходит спинкой к другой стене, когда курсор к ней ближе (мм от центра). */
export const SWITCH_WALL = 300;

function backWallFor(f: Frame, lines: SnapLine[], tol: number): { line: SnapLine; cd: number } | null {
  const { ux, uy } = axes(f);
  const c = { x: f.x, y: f.y };
  const w = f.width / 2;
  const d = f.depth / 2;
  const cands: { line: SnapLine; cd: number; score: number; cur: boolean }[] = [];
  for (const l of lines) {
    if (!l.wall) continue;
    const cd = dot(sub(c, l.a), l.out); // центр — со свободной стороны стены
    // грань в комнату: центр может быть и в толще стены, и чуть за ней (курсор у наружной грани) — предмет вернётся в комнату;
    // наружная грань — только если центр с её стороны и комнатной грани рядом нет (штраф)
    if (cd <= 0 && !(l.room && cd > -((l.thick ?? 200) + Math.max(w, d)))) continue;
    const ext = Math.abs(dot(ux, l.out)) * w + Math.abs(dot(uy, l.out)) * d;
    const gap = cd - ext;
    if (gap > 3 * tol || gap < -2 * Math.max(w, d)) continue;
    const dir = normalize(sub(l.b, l.a));
    const len = dot(sub(l.b, l.a), dir);
    const t = dot(sub(c, l.a), dir);
    const along = Math.abs(dot(ux, dir)) * w + Math.abs(dot(uy, dir)) * d;
    if (t < -along / 2 || t > len + along / 2) continue;
    // стена под курсором (центр предмета идёт за курсором): ближняя к нему, а не к краю предмета (13.12.2026)
    const cur = dot(uy, l.out) > 0.7;
    const score = Math.max(0, cd) + (l.room === false ? 600 : 0);
    cands.push({ line: l, cd, score, cur });
  }
  if (!cands.length) return null;
  cands.sort((p, q) => p.score - q.score);
  const now = cands.find((x) => x.cur);
  // к другой стене — только если курсор подвели к ней ближе SWITCH_WALL и ближе, чем к нынешней
  if (now && !(cands[0] !== now && cands[0].score < SWITCH_WALL && cands[0].score < now.score)) return now;
  return cands[0];
}

function snapCore(f: Frame, lines: SnapLine[], tol: number, opts: SnapOptions = {}): FurnitureSnap {
  let rotation = f.rotation;
  const guides: { from: Point; to: Point }[] = [];
  let c = { x: f.x, y: f.y };
  let backWall: FurnitureSnap['backWall'];

  // 0. Предмет со спинкой: у ближней стены — спинкой к ней и вплотную (из любого положения)
  const bw = opts.backTurn ? backWallFor(f, lines, tol) : null;
  if (bw) {
    const o = bw.line.out;
    rotation = ((Math.atan2(-o.x, o.y) * 180) / Math.PI + 360) % 360;
    if (Math.abs(rotation - Math.round(rotation)) < 1e-6) rotation = Math.round(rotation) % 360;
    c = sub(c, scale(o, bw.cd - f.depth / 2));
    const dir = normalize(sub(bw.line.b, bw.line.a));
    const t = dot(sub(c, bw.line.a), dir);
    const len = dot(sub(bw.line.b, bw.line.a), dir);
    const t0 = Math.max(0, t - f.width / 2);
    const t1 = Math.min(len, t + f.width / 2);
    if (t1 > t0) backWall = { a: add(bw.line.a, scale(dir, t0)), b: add(bw.line.a, scale(dir, t1)), out: o };
  }

  // 1. Поворот спинкой к стене
  const back = toWorld(f, { x: 0, y: -f.depth / 2 });
  let bestWall: { line: SnapLine; d: number } | null = null;
  const { uy: uy0 } = axes(f);
  for (const l of lines) {
    if (!l.wall) continue;
    const d = dot(sub(back, l.a), l.out);
    if (d < -tol || d > 3 * tol) continue;
    const dir = normalize(sub(l.b, l.a));
    const t = dot(sub(back, l.a), dir);
    const len = dot(sub(l.b, l.a), dir);
    if (t < -f.width / 2 || t > len + f.width / 2) continue;
    // косая стена (не под 90°): спинка ловит стену, отклонённую до 45°
    if (dot(uy0, l.out) < Math.cos((45 * Math.PI) / 180)) continue;
    if (!bestWall || Math.abs(d) < bestWall.d) bestWall = { line: l, d: Math.abs(d) };
  }
  if (bw) {
    // уже развёрнут шагом 0
  } else if (bestWall) {
    const o = bestWall.line.out;
    rotation = ((Math.atan2(-o.x, o.y) * 180) / Math.PI + 360) % 360;
    if (Math.abs(rotation - Math.round(rotation)) < 1e-6) rotation = Math.round(rotation) % 360;
  } else {
    // боком (или фасадом) у косой стены: предмет разворачивается параллельно ей, сторона к стене остаётся той же
    const { ux: ux0 } = axes(f);
    const corners = [-1, 1].flatMap((sx) => [-1, 1].map((sy) => toWorld(f, { x: (sx * f.width) / 2, y: (sy * f.depth) / 2 })));
    let side: { d: number; turn: number } | null = null;
    for (const l of lines) {
      if (!l.wall) continue;
      const dir = normalize(sub(l.b, l.a));
      const len = dot(sub(l.b, l.a), dir);
      const turn = wrap45((Math.atan2(dir.y, dir.x) * 180) / Math.PI - (Math.atan2(ux0.y, ux0.x) * 180) / Math.PI);
      if (Math.abs(turn) < 0.05 || Math.abs(turn) > 45) continue;
      // ближайший к стене угол предмета — в пределах захвата и напротив стены
      for (const p of corners) {
        const dd = dot(sub(p, l.a), l.out);
        const t = dot(sub(p, l.a), dir);
        if (dd < -tol || dd > 3 * tol || t < 0 || t > len) continue;
        if (!side || Math.abs(dd) < side.d) side = { d: Math.abs(dd), turn };
      }
    }
    if (side) rotation = Math.round(((((f.rotation + side.turn) % 360) + 360) % 360) * 1e6) / 1e6;
  }

  // 2. Сдвиг по двум осям предмета
  const fr = { ...f, rotation };
  const { ux, uy } = axes(fr);
  const w = f.width / 2;
  const dd = f.depth / 2;

  const axisSnap = (axis: Point, other: Point, half: number, otherHalf: number) => {
    let best: { delta: number; line: SnapLine } | null = null;
    // упор: предмет залез в стену — выталкиваем к грани (важнее мелких привязок)
    let push: { delta: number; line: SnapLine } | null = null;
    for (const l of lines) {
      if (Math.abs(dot(l.out, axis)) < 0.999) continue;
      if (l.wall && dot(sub(c, l.a), l.out) < 0) continue; // предмет за стеной
      const lc = dot(sub(l.a, c), axis);
      const r0 = dot(sub(l.a, c), other);
      const r1 = dot(sub(l.b, c), other);
      const margin = l.wall ? 0 : 400;
      if (Math.max(r0, r1) < -otherHalf - margin || Math.min(r0, r1) > otherHalf + margin) continue;
      for (const edge of [-half, half]) {
        const delta = lc - edge;
        const s = edge > 0 ? 1 : -1;
        const facing = s * dot(l.out, axis) < 0;
        const inside = s * delta < 0;
        if (l.wall && facing && inside && Math.abs(delta) <= 2 * half) {
          if (!push || Math.abs(delta) > Math.abs(push.delta)) push = { delta, line: l };
        } else if (Math.abs(delta) <= tol && (!best || Math.abs(delta) < Math.abs(best.delta))) best = { delta, line: l };
      }
    }
    return push ?? best;
  };

  const sy = axisSnap(uy, ux, dd, w);
  const sx = axisSnap(ux, uy, w, dd);
  let p = c;
  if (sy) {
    p = add(p, scale(uy, sy.delta));
    guides.push({ from: sy.line.a, to: sy.line.b });
  }
  if (sx) {
    p = add(p, scale(ux, sx.delta));
    guides.push({ from: sx.line.a, to: sx.line.b });
  }
  return { x: p.x, y: p.y, rotation, guides, snapped: { x: !!sx, y: !!sy }, ...(backWall ? { backWall } : {}) };
}
