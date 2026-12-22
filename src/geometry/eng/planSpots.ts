// Где на плане стоят значки точек (22.12.2026): значок постоянного размера, поэтому соседние (горячая, холодная и слив через 75 мм)
// мелко на экране налезали друг на друга. Такие расходятся вдоль стены, от каждого — выноска к настоящему месту.
import { pointPlace } from '../../model/pointNiche';
import { pointBody } from '../../model/pointLook';
import { planStep, socketsOf } from '../../model/socketBlock';
import type { EngPoint, Id, Point, Variant } from '../../model/types';

export interface PlanSpot {
  /** Настоящее место на грани стены и поворот. */
  pos: Point & { rotation: number };
  /** Место значка. */
  at: Point;
  /** Значок отодвинут от настоящего места (рисуется выноска). */
  moved: boolean;
  /** Рядом другой значок: подпись — поперёк стены, а не вдоль. */
  dense: boolean;
  /** Приборы один над другим: на плане их место одно, отличается только высота. */
  level?: 'low' | 'high';
}

/** Половина значка вдоль стены, мм плана. */
export function iconHalf(p: EngPoint, scale: number): number {
  const b = pointBody(p);
  if (b) return Math.max(b.w / 2, 11 / scale);
  const n = p.type === 'socketIP' ? 1 : (socketsOf(p)?.length ?? 1);
  return ((n - 1) / 2) * planStep(scale) + 7 / scale;
}

/** Дальше этого значок от своего места не уходит, пикселей экрана. */
const MAX_SHIFT = 48;
/** Насколько отодвинутые значки отходят от стены — место для выноски, пикселей. */
const LIFT = 7;
/** Ближе этого соседний значок мешает подписи вдоль стены, пикселей. */
const LABEL = 78;

/** Середины ближе этого вдоль стены — приборы один над другим, мм. */
const SAME = 40;

export function planSpots(v: Variant, points: EngPoint[], scale: number): Map<Id, PlanSpot> {
  const out = new Map<Id, PlanSpot>();
  type Item = { p: EngPoint; s: number; x: number; half: number; pos: PlanSpot['pos']; free: boolean };
  const faces = new Map<string, Item[]>();
  for (const p of points) {
    const pos = pointPlace(v, p);
    const a = (pos.rotation * Math.PI) / 180;
    const u = { x: Math.cos(a), y: Math.sin(a) };
    const s = pos.x * u.x + pos.y * u.y;
    out.set(p.id, { pos, at: { x: pos.x, y: pos.y }, moved: false, dense: false });
    if (!p.host) continue;
    // одна грань: тот же поворот и та же линия
    const key = `${((Math.round(pos.rotation) % 360) + 360) % 360}:${Math.round((-pos.x * u.y + pos.y * u.x) / 20)}`;
    const list = faces.get(key) ?? [];
    list.push({ p, s, x: s, half: iconHalf(p, scale), pos, free: !pointBody(p) });
    faces.set(key, list);
  }
  for (const list of faces.values()) {
    list.sort((a, b) => a.s - b.s || a.p.height - b.p.height || (a.p.id < b.p.id ? -1 : 1));
    // приборы в настоящий размер стоят на месте, расходятся только значки
    const icons = list.filter((i) => i.free);
    for (const g of clusters(icons, 2 / scale)) {
      if (g.length < 2) continue;
      const far = Math.max(...g.map((i) => Math.abs(i.x - i.s)));
      if (far * scale < 0.5) continue;
      const k = Math.min(1, MAX_SHIFT / scale / far);
      for (const i of g) {
        i.x = i.s + (i.x - i.s) * k;
        const a = (i.pos.rotation * Math.PI) / 180;
        const d = i.x - i.s;
        const l = LIFT / scale;
        out.set(i.p.id, { pos: i.pos, at: { x: i.pos.x + Math.cos(a) * d - Math.sin(a) * l, y: i.pos.y + Math.sin(a) * d + Math.cos(a) * l }, moved: true, dense: true });
      }
    }
    // одно и то же место стены, разная высота: самый нижний и самый верхний так и подписываются
    for (const i of icons) {
      const same = icons.filter((j) => Math.abs(j.s - i.s) < SAME);
      const hs = same.map((j) => j.p.height);
      const [min, max] = [Math.min(...hs), Math.max(...hs)];
      if (max - min < 40) continue;
      if (i.p.height < min + 20) out.get(i.p.id)!.level = 'low';
      else if (i.p.height > max - 20) out.get(i.p.id)!.level = 'high';
    }
    for (const i of list) {
      const right = list.some((j) => j !== i && j.x >= i.x - 1e-6 && j.x - j.half - (i.x + i.half) < LABEL / scale);
      const left = list.some((j) => j !== i && j.x <= i.x + 1e-6 && i.x - i.half - (j.x + j.half) < LABEL / scale);
      if (right || left) out.get(i.p.id)!.dense = true;
    }
  }
  return out;
}

/** Раздвинуть значки, чтобы не налезали, сдвинув как можно меньше; ответ — кучками, которые стоят вплотную. */
function clusters<T extends { s: number; x: number; half: number }>(items: T[], gap: number): T[][] {
  const groups: { items: T[]; from: number; width: number }[] = [];
  for (const it of items) {
    let g = { items: [it], from: it.s - it.half, width: it.half * 2 };
    while (groups.length) {
      const prev = groups[groups.length - 1];
      if (prev.from + prev.width + gap <= g.from) break;
      groups.pop();
      const all = [...prev.items, ...g.items];
      // кучка встаёт так, чтобы её значки в среднем остались на своих местах
      let at = 0;
      let sum = 0;
      for (const i of all) {
        sum += i.s - (at + i.half);
        at += i.half * 2 + gap;
      }
      g = { items: all, from: sum / all.length, width: at - gap };
    }
    groups.push(g);
  }
  for (const g of groups) {
    let at = g.from;
    for (const i of g.items) {
      i.x = at + i.half;
      at += i.half * 2 + gap;
    }
  }
  return groups.map((g) => g.items);
}
