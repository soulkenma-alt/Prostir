// «Поставить под окно» (22.12.2026): радиатор — по середине ниши или окна, на высоту с воздухом снизу и под подоконником;
// ниша мала — увеличивается под прибор (не выше подоконника).
import { radiatorSpot, RAD_FLOOR, RAD_SILL } from '../geometry/eng/radiatorPlace';
import { dot, normalize, sub } from '../geometry/vec';
import { connectionOf } from '../geometry/eng/devicePorts';
import { hostOnWall, updatePoints } from '../model/eng';
import { getActiveVariant } from '../model/factory';
import { updateOpening } from '../model/items';
import { pointBox } from '../model/pointSize';
import type { EngPoint, Id, Variant } from '../model/types';
import { commitVariant, flash, useEditor } from '../store/editor';

export type RadiatorFit = { v: Variant; height: number; top: number; nicheGrown: boolean } | { maxHeight: number } | null;

/** Готовый вариант с радиатором на месте; maxHeight — прибор не помещается даже с нишей во всю высоту; null — ни окна, ни ниши. */
export function fitRadiator(v: Variant, id: Id): RadiatorFit {
  const p = v.points[id];
  const near = p ? radiatorSpot(v, p) : null;
  if (!p?.host || !near) return null;
  const w = v.walls[p.host.wallId];
  const u = normalize(sub(v.nodes[w.endNodeId], v.nodes[w.startNodeId]));
  const shift = near.niche ? (near.niche.s0 + near.niche.s1) / 2 : near.window ? near.window.toCenter * Math.sign(dot(near.window.dir, u)) : 0;
  const q: EngPoint = { ...p, host: hostOnWall(v, { ...p.host, offset: p.host.offset + shift }) };
  const b = pointBox(q);
  const H = b.hi - b.lo;
  const spot = radiatorSpot(v, q) ?? near;
  const n = spot.niche;
  let next = v;
  let height = spot.height;
  const grow = !!n && (height === null || !n.fits);
  if (grow) {
    // боковым подводкам нужно место в нише сбоку от прибора
    // над полом ниша начинается там же; выше подоконника её не поднять
    const top = spot.window?.top ?? n.z0 + RAD_FLOOR + H + RAD_SILL * 2;
    const free = radiatorSpot(v, q, true);
    const room = top - n.z0;
    if (room < H + RAD_FLOOR + RAD_SILL - 0.5) return { maxHeight: Math.max(0, Math.floor((room - RAD_FLOOR - RAD_SILL) / 10) * 10) };
    height = n.z0 < 1 && free?.height != null && spot.window ? free.height : Math.round(n.z0 + Math.max(RAD_FLOOR, Math.min(150, room - H - 100)));
    const z1 = spot.window ? top : Math.max(n.z1, top);
    next = updateOpening(next, n.openingId, { height: z1 - n.z0, width: Math.max(n.s1 - n.s0, b.w + (connectionOf(q) === 'bottom' ? 100 : 200)) });
  }
  if (height === null) return { maxHeight: spot.maxHeight };
  next = updatePoints(next, [id], { host: q.host, height: height - b.lo, heightAuto: true });
  return { v: next, height, top: height + H, nicheGrown: grow };
}

export function fitRadiatorAction(id: Id): void {
  const s = useEditor.getState();
  const v = getActiveVariant(s.project);
  if (s.project.layers.radiators?.locked) return flash('Слой «Отопление» заблокирован');
  const r = fitRadiator(v, id);
  if (!r) return flash('Рядом нет окна или ниши');
  if ('maxHeight' in r) return flash(r.maxHeight >= 200 ? `Не помещается: сюда встанет прибор высотой до ${r.maxHeight} мм — уменьшите высоту прибора` : 'Здесь не хватает высоты для радиатора');
  commitVariant('Радиатор на место', r.v);
  flash(`Радиатор: от ${Math.round(r.height)} до ${Math.round(r.top)} мм от пола${r.nicheGrown ? ', ниша увеличена под него' : ''}`);
}
