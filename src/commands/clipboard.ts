// Копировать / вставить (Ctrl+C / Ctrl+V): мебель, короба, столешницы, точки, трассы — внутри приложения,
// в том числе в другой вариант планировки. Вставка — к курсору (если он на плане), иначе со сдвигом от оригинала.
import { pointPos, pointSystem, routePoints, wallHostAt } from '../model/eng';
import { pointType, systemLayer } from '../model/engCatalog';
import { getActiveVariant, uid } from '../model/factory';
import { regroupCopies, rehostCopy } from '../model/items';
import type { Countertop, DuctBox, EngPoint, EngRoute, FurnitureItem, Id, Point, Variant } from '../model/types';
import { autoFixtures } from './fixtureActions';
import { commitVariant, designOnly, flash, screenToWorld, setSelection, useEditor } from '../store/editor';

export interface Clip {
  furniture: FurnitureItem[];
  boxes: DuctBox[];
  countertops: Countertop[];
  points: EngPoint[];
  routes: EngRoute[];
  /** Центр скопированного — от него считается вставка. */
  center: Point;
}

let clip: Clip | null = null;
/** Сколько раз вставили без нового копирования — каждая следующая вставка сдвигается дальше. */
let pastes = 0;

const PASTE_STEP = 300;

function centerOf(pts: Point[]): Point {
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
}

/** Что скопировать из выделения (чистая функция — для тестов). */
export function clipFrom(v: Variant, sel: ReturnType<typeof useEditor.getState>['selection']): Clip | null {
  const c: Clip = { furniture: [], boxes: [], countertops: [], points: [], routes: [], center: { x: 0, y: 0 } };
  const pts: Point[] = [];
  if (sel.kind === 'furniture')
    for (const id of sel.ids) {
      const f = v.furniture[id];
      if (!f) continue;
      c.furniture.push(f);
      pts.push({ x: f.x, y: f.y });
    }
  else if (sel.kind === 'box')
    for (const id of sel.ids) {
      const b = v.boxes[id];
      if (!b) continue;
      c.boxes.push(b);
      pts.push(...(b.shape === 'rect' ? [{ x: b.x, y: b.y }] : b.points));
    }
  else if (sel.kind === 'countertop') {
    const t = v.countertops?.[sel.id];
    if (t) {
      c.countertops.push(t);
      pts.push(...t.points);
    }
  } else if (sel.kind === 'points')
    for (const id of sel.ids) {
      const p = v.points[id];
      if (!p) continue;
      // в своём месте; при вставке настенная снова встанет на стену
      c.points.push({ ...p, ...pointPos(v, p) });
      pts.push(pointPos(v, p));
    }
  else if (sel.kind === 'route') {
    const r = v.routes[sel.id];
    if (r) {
      const rp = routePoints(v, r);
      c.routes.push({ ...r, points: rp, attach: rp.map(() => null) });
      pts.push(...rp);
    }
  }
  if (!pts.length) return null;
  c.center = centerOf(pts);
  return c;
}

/** Вставить копию со сдвигом d; возвращает вариант и выделение. Техника встаёт в нишу копии шкафа (шкаф не скопирован — без привязки). */
export function pasteInto(v: Variant, c: Clip, d: Point): { variant: Variant; sel: ReturnType<typeof useEditor.getState>['selection'] } {
  const mv = (p: Point): Point => ({ x: p.x + d.x, y: p.y + d.y });
  const furniture = { ...v.furniture };
  const fIds: Id[] = [];
  // встроенная техника вставляется в нишу копии шкафа, если шкаф тоже в буфере
  const newIds = new Map(c.furniture.map((f) => [f.id, uid()]));
  for (const f of regroupCopies(c.furniture.map((f) => ({ ...f, id: newIds.get(f.id)! })))) {
    furniture[f.id] = rehostCopy({ ...f, ...mv(f) }, newIds);
    fIds.push(f.id);
  }
  const boxes = { ...v.boxes };
  const bIds: Id[] = [];
  for (const b of c.boxes) {
    const id = uid();
    boxes[id] = { ...b, id, ...mv(b), points: b.points.map(mv) };
    bIds.push(id);
  }
  const countertops = { ...(v.countertops ?? {}) };
  const tIds: Id[] = [];
  for (const t of c.countertops) {
    const id = uid();
    countertops[id] = { ...t, id, points: t.points.map(mv) };
    tIds.push(id);
  }
  const points = { ...v.points };
  const pIds: Id[] = [];
  const newId = new Map(c.points.map((p) => [p.id, uid()] as const));
  const copied = new Set(newId.values());
  for (const p of c.points) {
    const id = newId.get(p.id)!;
    const at = mv(p);
    // настенная — снова на ближайшую грань стены (до 600 мм), иначе свободно; группа — если она есть в этом варианте
    const hit = pointType(p.type)?.mount === 'wall' ? wallHostAt(v, at, 600) : null;
    points[id] = { ...p, id, ...(hit ? hit.pos : at), host: hit ? hit.host : null, groupId: p.groupId && v.groups[p.groupId] ? p.groupId : undefined };
    // связь светильника с выключателем: скопированный выключатель — копия, иначе прежний (если он есть в этом варианте)
    const control = p.control?.map((k) => ({ ...k, switchId: newId.get(k.switchId) ?? k.switchId })).filter((k) => copied.has(k.switchId) || v.points[k.switchId]);
    points[id] = { ...points[id], control: control?.length ? control : undefined, serves: undefined };
    pIds.push(id);
  }
  const routes = { ...v.routes };
  const rIds: Id[] = [];
  for (const r of c.routes) {
    const id = uid();
    routes[id] = { ...r, id, points: r.points.map(mv), groupId: r.groupId && v.groups[r.groupId] ? r.groupId : undefined, auto: false };
    rIds.push(id);
  }
  const variant: Variant = { ...v, furniture, boxes, countertops, points, routes };
  const sel = fIds.length
    ? { kind: 'furniture' as const, ids: fIds }
    : bIds.length
      ? { kind: 'box' as const, ids: bIds }
      : tIds.length
        ? { kind: 'countertop' as const, id: tIds[0] }
        : pIds.length
          ? { kind: 'points' as const, ids: pIds }
          : rIds.length
            ? { kind: 'route' as const, id: rIds[0] }
            : { kind: 'none' as const };
  return { variant, sel };
}

export function copySelection(): void {
  const s = useEditor.getState();
  const c = clipFrom(getActiveVariant(s.project), s.selection);
  if (!c) {
    flash('Копируются мебель, короба, столешницы, точки и трассы — выберите их');
    return;
  }
  clip = c;
  pastes = 0;
  const n = c.furniture.length + c.boxes.length + c.countertops.length + c.points.length + c.routes.length;
  flash(`Скопировано: ${n}. Ctrl+V — вставить (можно в другой вариант)`);
}

export function hasClip(): boolean {
  return !!clip;
}

/** Вставить; at — точка на плане (из контекстного меню), иначе курсор или сдвиг. */
export function pasteClip(at?: Point): void {
  if (designOnly('Вставка')) return;
  if (!clip) {
    flash('Буфер пуст: выберите предмет и Ctrl+C');
    return;
  }
  const s = useEditor.getState();
  const layers = s.project.layers;
  const need = [
    ...(clip.furniture.length || clip.countertops.length ? (['furniture'] as const) : []),
    ...(clip.boxes.length ? (['walls'] as const) : []),
    ...clip.points.map((p) => systemLayer(pointSystem(p))),
    ...clip.routes.map((r) => systemLayer(r.system)),
  ];
  const bad = need.find((l) => layers[l].locked);
  if (bad) {
    flash('Слой заблокирован — вставить нельзя');
    return;
  }
  pastes++;
  // к курсору, если он на плане; иначе — со сдвигом от оригинала
  const cur = at ?? (s.cursor && s.viewMode === '2d' ? screenToWorld(s.cursor, s.view) : null);
  const d = cur ? { x: cur.x - clip.center.x, y: cur.y - clip.center.y } : { x: PASTE_STEP * pastes, y: PASTE_STEP * pastes };
  const r = pasteInto(getActiveVariant(s.project), clip, d);
  const eng = autoFixtures(r.variant, r.sel.kind === 'furniture' ? r.sel.ids : []);
  commitVariant('Вставка', eng.variant);
  if (eng.text) flash(eng.text);
  setSelection(r.sel);
}
