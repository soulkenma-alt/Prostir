// Мебель стрелками (22.12.2026): 10 мм, Shift — 100, Ctrl — 1. На плане — по экрану, в 3D — от того, как смотрит камера,
// на развёртке — вдоль стены и по высоте. Предмет едет по своим осям: в комнате с косыми стенами — вдоль своей стены.
import { axes, collides, sweepTo } from '../geometry/furniture/furniture';
import { mountTarget, shiftOnTop } from '../geometry/furniture/fixtureMount';
import { buildElevation } from '../geometry/elevation';
import { dot, scale } from '../geometry/vec';
import { getActiveVariant } from '../model/factory';
import type { FurnitureItem, Id, Point, Variant } from '../model/types';
import { viewHeading } from '../render/viewHeading';
import { commitVariant, designOnly, flash, useEditor } from '../store/editor';
import { itemObstacles, openingKeepOut } from '../tools/furniturePlace';
import { furnitureLocked } from './actions';

export type NudgeDir = 'up' | 'down' | 'left' | 'right';

/** Поворот одинаковый с точностью до 90°. */
const sameAxes = (a: number, b: number) => {
  const d = Math.abs((((a - b) % 90) + 90) % 90);
  return d < 0.5 || d > 89.5;
};

/** Направление на плане: ближайшая к направлению взгляда ось предмета (у группы с разным поворотом — ось плана). */
export function nudgeVector(dir: NudgeDir, heading: Point, items: Pick<FurnitureItem, 'rotation'>[]): Point {
  const one = items.length > 0 && items.every((f) => sameAxes(f.rotation, items[0].rotation));
  const { ux, uy } = axes({ rotation: one ? items[0].rotation : 0 } as FurnitureItem);
  let up = ux;
  for (const u of [scale(ux, -1), uy, scale(uy, -1)]) if (dot(u, heading) > dot(up, heading) + 1e-6) up = u;
  const right = { x: -up.y, y: up.x };
  return dir === 'up' ? up : dir === 'down' ? scale(up, -1) : dir === 'right' ? right : scale(right, -1);
}

/** Насколько предмет проходит в сторону u (не больше step) до ближайшего препятствия. */
function reach(v: Variant, f: FurnitureItem, moving: Set<Id>, u: Point, step: number): number {
  // во что предмет уже заходит — не держит: иначе его было бы не вытащить
  const obs = [...itemObstacles(v, f, moving), ...openingKeepOut(v, f)].filter((o) => !collides(f, [o]));
  const to = sweepTo(f, { ...f, x: f.x + u.x * step, y: f.y + u.y * step }, obs);
  if (!to) return step;
  const k = dot({ x: to.x - f.x, y: to.y - f.y }, u);
  // упор срабатывает при заходе на 0,5 мм — ставим ровно вплотную
  return k >= step - 0.01 ? step : Math.max(0, Math.round((k - 0.5) * 100) / 100);
}

/** Сдвинуть выбранную мебель. false — выбрана не мебель (клавиша не наша). */
export function nudgeFurniture(dir: NudgeDir, step: number): boolean {
  const s = useEditor.getState();
  if (s.tool !== 'select' || s.selection.kind !== 'furniture') return false;
  if (designOnly('Перенос') || furnitureLocked()) return true;
  const v = getActiveVariant(s.project);
  const ids = new Set(s.selection.ids);
  const all = s.selection.ids.map((id) => v.furniture[id]).filter(Boolean);
  // то, что стоит в выбранном шкафу или на нём, едет само
  const items = all.filter((f) => !(f.host && ids.has(f.host.cabinetId)) && !(f.mountOn && ids.has(f.mountOn)));
  if (!items.length) return true;
  const inside = items.find((f) => f.host || (f.mountOn && mountTarget(f) !== 'top'));
  if (inside) {
    const h = v.furniture[inside.host?.cabinetId ?? inside.mountOn!];
    flash(`«${inside.name}» закреплён${h ? ` на месте в «${h.name}» — двигайте «${h.name}»` : ' на месте'}`);
    return true;
  }

  let u: Point;
  if (s.viewMode === 'elevation') {
    const ev = s.elevation && buildElevation(v, s.elevation);
    const it = ev && ev.items.find((x) => x.kind === 'furniture' && x.id === items[0].id);
    if (!ev || !it) return true;
    if (dir === 'up' || dir === 'down') {
      if (items.some((f) => f.mountOn || f.elevation < 1)) {
        flash('Стоит на полу или на мебели — по высоте стрелками двигается только навесное');
        return true;
      }
      const dz = Math.max(dir === 'up' ? step : -step, -Math.min(...items.map((f) => f.elevation)));
      write(v, items, (f) => ({ ...f, elevation: f.elevation + dz }));
      return true;
    }
    u = scale(ev.walls[it.wall].u, dir === 'right' ? 1 : -1);
  } else {
    u = nudgeVector(dir, (s.viewMode === '3d' && viewHeading()) || { x: 0, y: -1 }, items);
  }

  const moving = new Set<Id>(ids);
  for (const f of Object.values(v.furniture)) if ((f.mountOn && ids.has(f.mountOn)) || (f.host && ids.has(f.host.cabinetId))) moving.add(f.id);
  const free = s.freeMove || !s.project.settings.furnitureLimits;
  const k = free ? step : Math.min(...items.map((f) => (f.mountOn ? step : reach(v, f, moving, u, step))));
  if (k < 0.01) {
    flash('Дальше — стена, мебель или проём. Чтобы пройти, выключите «Ограничения»');
    return true;
  }
  write(v, items, (f) => (f.mountOn ? shiftOnTop(v, f, { x: f.x + u.x * k, y: f.y + u.y * k }) : { ...f, x: f.x + u.x * k, y: f.y + u.y * k }));
  return true;
}

/** Нажатия подряд — одна отмена. */
function write(v: Variant, items: FurnitureItem[], next: (f: FurnitureItem) => FurnitureItem): void {
  const furniture = { ...v.furniture };
  for (const f of items) furniture[f.id] = next(f);
  commitVariant('Сдвиг мебели', { ...v, furniture }, `nudge:${items.map((f) => f.id).join()}`);
}
