import { CAPTION_FS, CAPTION_LINE, elevationCaptions, type Box } from '../render/elevationCaptions';
import { keyLines } from '../model/lightSwitch';
import { deviceFront } from '../geometry/eng/deviceForms';
import { devicePorts, portsText } from '../geometry/eng/devicePorts';
import { pointBody, pointShort } from '../model/pointLook';
import { nicheOf } from '../model/pointNiche';
import type { HeightFrom } from '../model/pointSize';
import { frameOf, moduleKeys, socketsOf } from '../model/socketBlock';
import { sashMarks } from '../model/windowLayout';
// Развёртка стены (ТЗ 29.11.2026, п. 61): рабочая область вида «Развёртка». Рисунок — из geometry/elevation (те же данные,
// что план и 3D); выбор — общий (Selection); в «Проектировании» перетаскивание меняет общую модель одной записью истории:
// мебель — вдоль стены и по высоте (низ от пола), розетки и другие точки — вдоль стены и по высоте, проёмы — вдоль стены,
// окна — и по высоте подоконника. В «Отделке» — только выбор. Колесо — масштаб, ПКМ / средняя кнопка — сдвиг, Esc / ПКМ — отмена.
import { Icon } from './icons';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { brushPick, stopBrush } from '../commands/brushActions';
import { Circle, Group, Layer, Line, Rect, Shape, Stage, Text } from 'react-konva';
import type { KonvaEventObject } from 'konva/lib/Node';
import { beyond, buildElevation, roomSequence, type ElevItem, type ElevWall, type ElevationView } from '../geometry/elevation';
import { getDerived } from '../geometry/derived';
import { pointLayer } from '../model/eng';
import { pointType, RETURN_RING, SYSTEM_COLORS } from '../model/engCatalog';
import { getActiveVariant } from '../model/factory';
import { groupMembers } from '../model/items';
import { formatLength } from '../model/units';
import { layerLocked, visibleVariant } from '../model/userLayers';
import type { Variant } from '../model/types';
import { itemSnap, itemSnapZ, snapGuides } from '../geometry/elevationSnap';
import { COLORS, FONT } from '../render/style';
import { flash, setSelection, useEditor, type ElevDraw, type ElevationTarget, type Selection } from '../store/editor';
import { setViewMode } from './workspace';
import { applyMove, holeFromOutline, placeHoleAt } from '../commands/elevationActions';
import { elevationFinish, regionName, sideFrame } from '../geometry/finish/wallFinish';
import { elevationTiles } from '../geometry/finish/wallLayout';
import { dragRegion, elevMap, regionBox, regionFromDrag, regionHandles, type RegionHandle } from '../geometry/finish/wallRegionEdit';
import { addWallFinish, defaultWallMaterial, updateWallFinish } from '../commands/wallCeilingActions';
import { getMaterial } from '../model/finishCatalog';

type View = { scale: number; ox: number; oy: number };
type Drag = { key: string; wall: number; sx: number; sy: number; dx: number; dz: number; moved: boolean; shift: boolean };
/** Правка области отделки мышью: ручка, начало (px), сдвиг (мм, вдоль стены и по высоте). */
type RDrag = { id: string; h: RegionHandle; sx: number; sy: number; dt: number; dy: number; moved: boolean };

const STEP = 10;
const snap = (x: number) => Math.round(x / STEP) * STEP;

export function WallElevationArea() {
  const project = useEditor((s) => s.project);
  const target = useEditor((s) => s.elevation);
  const selection = useEditor((s) => s.selection);
  const workspace = useEditor((s) => s.workspace);
  const unit = project.settings.unit;
  const v = getActiveVariant(project);
  const shown = useMemo(() => visibleVariant(v, project), [v, project]);
  const ev = target ? buildElevation(shown, target) : null;

  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [view, setView] = useState<View | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const pan = useRef<{ x: number; y: number; view: View } | null>(null);
  // поставить отверстие / нишу кликом или нарисовать контур по точкам (точки — на оси развёртки, мм)
  const draw = useEditor((s) => s.elevDraw);
  const [pts, setPts] = useState<{ x: number; z: number; wall: number }[]>([]);
  const [cursor, setCursor] = useState<{ x: number; z: number } | null>(null);
  useEffect(() => setPts([]), [draw]);
  // выбранная область отделки, её правка мышью и новая область протяжкой
  const [finSel, setFinSel] = useState<string | null>(null);
  const [rdrag, setRdrag] = useState<RDrag | null>(null);
  const [rnew, setRnew] = useState<{ wall: number; a: { x: number; z: number } } | null>(null);
  useEffect(() => setRnew(null), [draw]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  // новая цель (комната, стена, одна / все) — показать целиком
  const fitKey = ev ? `${ev.room.key}|${ev.walls[0]?.surface.wallId}|${ev.walls.length}|${Math.round(ev.width)}` : '';
  const fit = () => {
    if (!ev) return;
    const pad = 70;
    const top = 40;
    const W = ev.width + 600;
    const H = ev.height + 900;
    const scale = Math.max(0.01, Math.min((size.w - 2 * pad) / W, (size.h - top - pad) / H));
    setView({ scale, ox: (size.w - ev.width * scale) / 2, oy: top + (size.h - top + ev.height * scale) / 2 });
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(fit, [fitKey, size.w, size.h]);

  // рисование контура: Enter — замкнуть, Backspace — убрать последнюю точку, Esc — отмена
  const finishRef = useRef<() => void>(() => {});
  useEffect(() => {
    if (!draw) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest?.('input, textarea, select')) return;
      if (e.key === 'Escape') {
        e.stopPropagation();
        useEditor.setState({ elevDraw: null });
      } else if (e.key === 'Enter') {
        e.stopPropagation();
        finishRef.current();
      } else if (e.key === 'Backspace') {
        e.stopPropagation();
        e.preventDefault();
        setPts((p) => p.slice(0, -1));
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [draw]);

  // Esc — отменить перетаскивание
  useEffect(() => {
    if (!rdrag) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setRdrag(null);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [rdrag]);
  useEffect(() => {
    if (!drag) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setDrag(null);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [drag]);

  if (!target || !ev)
    return (
      <div className="elev-area" ref={box}>
        <div className="elev-empty">
          <p>Нет помещения со стенами для развёртки.</p>
          <p className="muted small">Нарисуйте комнату или выберите стену на плане и снова нажмите «Развёртка».</p>
          <button onClick={() => setViewMode('2d')}>Вернуться к плану</button>
        </div>
      </div>
    );

  const vw = view ?? { scale: 0.1, ox: 40, oy: size.h - 60 };
  const sx = (x: number) => vw.ox + x * vw.scale;
  const sy = (z: number) => vw.oy - z * vw.scale;
  const design = workspace === 'design';
  const layers = project.layers;

  const selected = (it: ElevItem) => isSelected(selection, it);
  const canDrag = (it: ElevItem): boolean => {
    if (!design) return false;
    if (it.kind === 'furniture') {
      const f = v.furniture[it.id];
      return !!f && !f.host && !layers.furniture.locked && !layerLocked(project, f);
    }
    if (it.kind === 'point') {
      const p = v.points[it.id];
      return !!p && !layers[pointLayer(p)].locked && !layerLocked(project, p);
    }
    if (it.kind === 'opening') return !layers.walls.locked;
    return false;
  };
  const visible = (it: ElevItem): boolean => {
    if (it.kind === 'furniture' || it.kind === 'countertop') return layers.furniture.visible;
    if (it.kind === 'point') return layers[pointLayer(v.points[it.id] ?? { type: '' })]?.visible ?? true;
    return layers.walls.visible;
  };
  const items = ev.items.filter(visible);

  // смещение перетаскиваемого
  const off = (it: ElevItem) => (drag && drag.key === it.key ? { dx: drag.dx, dz: allowZ(it, v) ? drag.dz : 0 } : { dx: 0, dz: 0 });

  const onItemDown = (it: ElevItem) => (e: KonvaEventObject<PointerEvent>) => {
    if (draw) return; // клик уходит в рисование (обработчик стадии)
    const btn = e.evt.button;
    if (btn !== 0) return;
    e.cancelBubble = true;
    const ids = it.kind === 'furniture' && !e.evt.altKey ? groupMembers(v, it.id) : [it.id];
    if (brushPick(selectionOf(it, [it.id]))) return;
    setSelection(selectionOf(it, ids));
    if (!canDrag(it)) return;
    const pos = e.target.getStage()?.getPointerPosition();
    if (pos) setDrag({ key: it.key, wall: it.wall, sx: pos.x, sy: pos.y, dx: 0, dz: 0, moved: false, shift: e.evt.shiftKey });
  };
  const onWallDown = (w: ElevWall) => (e: KonvaEventObject<PointerEvent>) => {
    if (draw || e.evt.button !== 0) return;
    e.cancelBubble = true;
    if (w.surface.wallId && brushPick({ kind: 'walls', ids: [w.surface.wallId] }, w.surface.side)) return;
    setFinSel(null);
    setSelection(w.surface.wallId ? { kind: 'walls', ids: [w.surface.wallId] } : { kind: 'none' });
    startTouchPan(e);
  };
  // телефон: палец по стене / пустому месту двигает вид (ПКМ нет)
  const startTouchPan = (e: KonvaEventObject<PointerEvent>) => {
    const pos = e.target.getStage()?.getPointerPosition();
    if (pos && e.evt.pointerType === 'touch') pan.current = { x: pos.x, y: pos.y, view: vw };
  };
  const zoomBy = (k: number) => {
    const c = { x: size.w / 2, y: size.h / 2 };
    const scale = Math.max(0.005, Math.min(2, vw.scale * k));
    const r = scale / vw.scale;
    setView({ scale, ox: c.x - (c.x - vw.ox) * r, oy: c.y - (c.y - vw.oy) * r });
  };
  // отделка: в «Отделке» области выбираются и правятся мышью (слой «Отделка» не скрыт и не заблокирован)
  const finishEditable = layers.finish?.visible !== false && !layers.finish?.locked;
  const finWall = (id: string) => {
    const wf = v.finishes.walls[id];
    if (!wf) return null;
    const w = ev.walls.find((x) => x.surface.wallId === wf.wallId && x.surface.side === wf.side);
    const f = sideFrame(v, wf.wallId, wf.side);
    return w && f ? { wf, w, f } : null;
  };
  const finMap = (id: string) => {
    const r = finWall(id);
    return r ? elevMap(r.f, r.w) : null;
  };
  const finBox = (() => {
    if (!finSel || design) return null;
    const r = finWall(finSel);
    if (!r) return null;
    const region = rdrag && rdrag.id === finSel ? dragRegion(r.wf.region, r.f, rdrag.h, rdrag.dt, rdrag.dy) : r.wf.region;
    const b = regionBox(region, r.f);
    if (!b) return null;
    const m = elevMap(r.f, r.w);
    const xa = m.toX(b.t0);
    const xb = m.toX(b.t1);
    return { x0: Math.min(xa, xb), x1: Math.max(xa, xb), y0: b.y0, y1: b.y1, k: m.k, name: regionName(region), handles: finishEditable ? regionHandles(region) : [] };
  })();
  const onFinishDown = (w: ElevWall, id: string) => (e: KonvaEventObject<PointerEvent>) => {
    if (draw || e.evt.button !== 0 || design) return; // в «Проектировании» клик — по стене, как раньше
    e.cancelBubble = true;
    if (w.surface.wallId && brushPick({ kind: 'walls', ids: [w.surface.wallId] }, w.surface.side)) return;
    setFinSel(id);
    if (w.surface.wallId) setSelection({ kind: 'walls', ids: [w.surface.wallId] });
    const pos = e.target.getStage()?.getPointerPosition();
    const wf = v.finishes.walls[id];
    if (pos && finishEditable && wf && regionHandles(wf.region).includes('move')) setRdrag({ id, h: 'move', sx: pos.x, sy: pos.y, dt: 0, dy: 0, moved: false });
    else startTouchPan(e);
  };
  const onHandleDown = (h: RegionHandle, e: KonvaEventObject<PointerEvent>) => {
    if (e.evt.button !== 0 || !finSel) return;
    e.cancelBubble = true;
    const pos = e.target.getStage()?.getPointerPosition();
    // на развёртке «лево» может быть концом стены (сторона min смотрится в обратную сторону) — ручки в осях стены
    const flip = (finMap(finSel)?.k ?? 1) < 0;
    const hh = (flip ? h.replace('l', 'L').replace('r', 'l').replace('L', 'r') : h) as RegionHandle;
    if (pos) setRdrag({ id: finSel, h: hh, sx: pos.x, sy: pos.y, dt: 0, dy: 0, moved: false });
  };
  const toAxis = (pos: { x: number; y: number }) => ({ x: snap((pos.x - vw.ox) / vw.scale), z: snap((vw.oy - pos.y) / vw.scale) });
  const wallAt = (x: number) => ev.walls.findIndex((w) => w.surface.wallId && x >= w.x0 - 0.5 && x <= w.x0 + w.length + 0.5);
  const finish = () => {
    if (!draw || draw.mode !== 'outline') return;
    if (pts.length < 3) return flash('Контур: нужно не меньше трёх точек');
    const id = holeFromOutline(v, ev.walls[pts[0].wall], pts, { openingId: draw.openingId, niche: draw.niche });
    if (id) useEditor.setState({ elevDraw: null });
  };
  finishRef.current = finish;
  const onDrawDown = (pos: { x: number; y: number }) => {
    if (!draw) return;
    const a = toAxis(pos);
    const wi = wallAt(a.x);
    if (wi < 0) return;
    if (draw.mode === 'region') {
      if (!finishEditable) return flash('Слой «Отделка» скрыт или заблокирован');
      setCursor(a);
      setRnew({ wall: wi, a });
      return;
    }
    if (draw.mode === 'place') {
      if (placeHoleAt(v, ev.walls[wi], a.x, a.z, draw.niche)) useEditor.setState({ elevDraw: null });
      return;
    }
    // замкнуть: клик у первой точки
    if (pts.length >= 3 && Math.hypot(sx(pts[0].x) - pos.x, sy(pts[0].z) - pos.y) <= 10) return finish();
    if (pts.length && wi !== pts[0].wall) return flash('Контур — только на одной стене');
    setPts([...pts, { ...a, wall: wi }]);
  };
  const onStageDown = (e: KonvaEventObject<PointerEvent>) => {
    const pos = e.target.getStage()?.getPointerPosition();
    if (!pos) return;
    if (draw && e.evt.button === 2) {
      // ПКМ в рисовании — убрать последнюю точку, без точек — выйти
      if (pts.length) setPts(pts.slice(0, -1));
      else useEditor.setState({ elevDraw: null });
      return;
    }
    if (draw && e.evt.button === 0) return onDrawDown(pos);
    if (e.evt.button === 2 && stopBrush()) return;
    if (e.evt.button === 1 || e.evt.button === 2) {
      // ПКМ во время перетаскивания — отмена; иначе сдвиг вида
      if (drag) return setDrag(null);
      if (rdrag) return setRdrag(null);
      pan.current = { x: pos.x, y: pos.y, view: vw };
      return;
    }
    if (e.target === e.target.getStage()) {
      setFinSel(null);
      setSelection({ kind: 'none' });
      startTouchPan(e);
    }
  };
  const onMove = (e: KonvaEventObject<PointerEvent>) => {
    const pos = e.target.getStage()?.getPointerPosition();
    if (!pos) return;
    if (draw) setCursor(toAxis(pos));
    if (rdrag) {
      const m = finMap(rdrag.id);
      if (!m) return;
      let dt = snap((pos.x - rdrag.sx) / vw.scale) * m.k;
      let dy = snap(-(pos.y - rdrag.sy) / vw.scale);
      if (e.evt.shiftKey) {
        if (Math.abs(dt) > Math.abs(dy)) dy = 0;
        else dt = 0;
      }
      setRdrag({ ...rdrag, dt, dy, moved: rdrag.moved || Math.hypot(pos.x - rdrag.sx, pos.y - rdrag.sy) > 3 });
      return;
    }
    if (pan.current) {
      const p = pan.current;
      setView({ ...p.view, ox: p.view.ox + pos.x - p.x, oy: p.view.oy + pos.y - p.y });
      return;
    }
    if (!drag) return;
    let dx = (pos.x - drag.sx) / vw.scale;
    let dz = -(pos.y - drag.sy) / vw.scale;
    const moved = drag.moved || Math.hypot(pos.x - drag.sx, pos.y - drag.sy) > 3;
    if (e.evt.shiftKey) {
      // Shift — только по одной оси (большей)
      if (Math.abs(dx) > Math.abs(dz)) dz = 0;
      else dx = 0;
    }
    const it = ev.items.find((x) => x.key === drag.key);
    if (it) {
      const w = ev.walls[it.wall];
      // не за края стены и не ниже пола
      dx = Math.max(w.x0 - it.x0, Math.min(w.x0 + w.length - it.x1, dx));
      dz = Math.max(-it.z0, dz);
    }
    // проём и точка — к краям и центрам остальных на этой стене (ниша — по центру окна), Alt — свободно (22.12.2026)
    const others = it ? ev.items.filter((x) => x.wall === it.wall && x.key !== it.key && !x.clipped) : [];
    const near = it && !e.evt.altKey && (it.kind === 'opening' || it.kind === 'point') ? itemSnap(it, others, dx, 10 / vw.scale) : null;
    // розетка и выключатель — и по высоте: низ к низу соседних
    const nearZ = it && !e.evt.altKey && it.kind === 'point' && !(e.evt.shiftKey && dz === 0) ? itemSnapZ(it, others, dz, 10 / vw.scale) : null;
    setDrag({ ...drag, dx: near ?? snap(dx), dz: nearZ ?? snap(dz), moved });
  };
  const onUp = () => {
    pan.current = null;
    if (rnew) {
      const w = ev.walls[rnew.wall];
      const f = w.surface.wallId ? sideFrame(v, w.surface.wallId, w.surface.side) : null;
      setRnew(null);
      if (!f || !cursor) return;
      const m = elevMap(f, w);
      const r = regionFromDrag(f, { t: m.toT(rnew.a.x), y: rnew.a.z }, { t: m.toT(cursor.x), y: cursor.z });
      if (!r) return flash('Протяните рамку: область не меньше 50 × 50 мм');
      const id = addWallFinish(w.surface.wallId!, w.surface.side, r, defaultWallMaterial(ev.room.type));
      if (id) {
        setFinSel(id);
        setSelection({ kind: 'walls', ids: [w.surface.wallId!] });
        useEditor.setState({ elevDraw: null });
      }
      return;
    }
    if (rdrag) {
      const wf = v.finishes.walls[rdrag.id];
      const f = wf && sideFrame(v, wf.wallId, wf.side);
      setRdrag(null);
      if (!wf || !f || !rdrag.moved || (rdrag.dt === 0 && rdrag.dy === 0)) return;
      const region = dragRegion(wf.region, f, rdrag.h, rdrag.dt, rdrag.dy);
      if (JSON.stringify(region) !== JSON.stringify(wf.region)) updateWallFinish(wf.id, { region }, 'Область отделки (мышью)');
      return;
    }
    if (!drag) return;
    const it = ev.items.find((x) => x.key === drag.key);
    setDrag(null);
    if (!it || !drag.moved || (drag.dx === 0 && drag.dz === 0)) return;
    applyMove(v, ev, it, drag.dx, allowZ(it, v) ? drag.dz : 0);
  };
  const onWheel = (e: KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault();
    const pos = e.target.getStage()?.getPointerPosition();
    if (!pos) return;
    const k = e.evt.deltaY < 0 ? 1.15 : 1 / 1.15;
    const scale = Math.max(0.005, Math.min(2, vw.scale * k));
    const r = scale / vw.scale;
    setView({ scale, ox: pos.x - (pos.x - vw.ox) * r, oy: pos.y - (pos.y - vw.oy) * r });
  };

  const dragged = drag?.moved ? ev.items.find((x) => x.key === drag.key && (x.kind === 'opening' || x.kind === 'point')) : undefined;
  const dragGuides =
    dragged && drag
      ? snapGuides(
          dragged,
          ev.items.filter((x) => x.wall === dragged.wall && x.key !== dragged.key && !x.clipped),
          drag.dx,
          allowZ(dragged, v) ? drag.dz : 0,
        )
      : [];
  const sel = items.find((it) => selected(it) && (it.kind !== 'furniture' || !it.host)) ?? null;

  /** Половина значка точки на экране, px. */
  const iconHalf = (it: ElevItem) => {
    const p = v.points[it.id];
    const [w, h] = [(it.x1 - it.x0) * vw.scale, (it.z1 - it.z0) * vw.scale];
    const r = Math.max(5, Math.min(w, h) / 2);
    const [hw, hh] = p && pointBody(p) ? [w / 2, h / 2] : p?.socketsVertical ? [r, Math.max(r, h / 2)] : [Math.max(r, w / 2), r];
    return { r, hw, hh };
  };
  // подписи приборов: мимо значков, мебели, проёмов и размеров выбранного
  const onScreen = (it: ElevItem): Box => {
    const o = off(it);
    const [cx, cy] = [sx((it.x0 + it.x1) / 2 + o.dx), sy((it.z0 + it.z1) / 2 + o.dz)];
    const { hw, hh } = it.kind === 'point' ? iconHalf(it) : { hw: ((it.x1 - it.x0) * vw.scale) / 2, hh: ((it.z1 - it.z0) * vw.scale) / 2 };
    return { x0: cx - hw, x1: cx + hw, y0: cy - hh, y1: cy + hh };
  };
  const captions = elevationCaptions(
    items
      .filter((it) => it.kind === 'point')
      .map((it) => {
        const p = v.points[it.id];
        const name = p ? pointShort(p) || pointType(p.type)?.tag : '';
        const lines = p ? [...(name ? [name] : []), ...keyLines(v, p), ...[portsText(p, (k) => formatLength(k, unit))].filter(Boolean)] : [];
        return { key: it.key, box: onScreen(it), lines, selected: selected(it) };
      }),
    items.flatMap((it) => {
      if (it.kind === 'point') {
        if (!selected(it)) return [];
        const b = onScreen(it);
        const [cx, cy] = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
        return [
          { x0: sx(0), x1: sx(ev.width), y0: cy - 15, y1: cy + 1 },
          { x0: cx - 18, x1: cx + 2, y0: b.y1, y1: sy(0) },
          { x0: cx - 25, x1: cx + 25, y0: b.y0 - 28, y1: b.y0 },
        ];
      }
      return it.kind === 'furniture' || it.kind === 'opening' ? [onScreen(it)] : [];
    }),
    { x0: Math.min(0, sx(0)), x1: Math.max(size.w, sx(ev.width)), y0: 0, y1: size.h },
  );

  return (
    <div className="elev-area" ref={box} onContextMenu={(e) => e.preventDefault()}>
      <ElevationBar v={shown} ev={ev} target={target} onFit={fit} onZoom={zoomBy} design={design && !layers.walls.locked} finish={!design && finishEditable} />
      <Stage width={size.w} height={size.h} onPointerDown={onStageDown} onPointerMove={onMove} onPointerUp={onUp} onPointerLeave={onUp} onWheel={onWheel}>
        <Layer>
          {/* стены: поле стены, пол, подписи */}
          {ev.walls.map((w, i) => {
            const open = !w.surface.wallId;
            const sel = !open && selection.kind === 'walls' && selection.ids.includes(w.surface.wallId!);
            return (
              <Group key={'w' + i}>
                <Rect
                  x={sx(w.x0)}
                  y={sy(open ? ev.height : w.height)}
                  width={w.length * vw.scale}
                  height={(open ? ev.height : w.height) * vw.scale}
                  fill={open ? undefined : '#fafbfc'}
                  stroke={sel ? COLORS.selection : open ? COLORS.boundary : COLORS.wallEdge}
                  strokeWidth={sel ? 2.5 : 1}
                  dash={open ? [6, 4] : undefined}
                  onPointerDown={onWallDown(w)}
                />
                <Text
                  x={sx(w.x0)}
                  y={sy(0) + 34}
                  width={w.length * vw.scale}
                  align="center"
                  text={w.label.replace(/ · \d+$/, '')}
                  fontSize={12}
                  fontFamily={FONT}
                  fill={COLORS.dimText}
                  listening={false}
                />
                <HDim x0={sx(w.x0)} x1={sx(w.x0 + w.length)} y={sy(0) + 16} text={formatLength(w.length, unit)} />
              </Group>
            );
          })}
          {/* отделка стен (п. 53): области цветом материала, проёмы и верхние области уже вычтены */}
          {project.layers.finish?.visible !== false &&
            ev.walls.flatMap((w, i) =>
              elevationFinish(shown, w).map((fp) => {
                const wf = shown.finishes.walls[fp.id];
                const m = getMaterial(project, wf?.materialId);
                const on = selection.kind === 'walls' && selection.ids.includes(w.surface.wallId!);
                return (
                  <Group key={`fin${i}-${fp.id}`} listening={!draw && !design} onPointerDown={onFinishDown(w, fp.id)}>
                    {fp.polys.map((poly, k) => (
                      <Line
                        key={k}
                        points={poly[0].flatMap((p) => [sx(p.x), sy(p.y)])}
                        closed
                        fill={wf?.color ?? m?.color ?? '#dddddd'}
                        opacity={on || finSel === fp.id ? 0.85 : 0.6}
                        stroke={finSel === fp.id ? COLORS.selection : wf?.review ? '#e67700' : '#8a8f96'}
                        strokeWidth={finSel === fp.id || wf?.review ? 2 : 0.5}
                        dash={wf?.apron ? [6, 3] : undefined}
                      />
                    ))}
                  </Group>
                );
              }),
            )}
          {/* раскладка плитки (14.12.2026): швы, подрезки светлее, узкие — розовым */}
          {project.layers.finish?.visible !== false &&
            ev.walls.flatMap((w, i) =>
              elevationTiles(shown, project, w).map((t) => (
                <Shape
                  key={`tile${i}-${t.id}`}
                  listening={false}
                  sceneFunc={(ctx) => {
                    const g = ctx._context;
                    const path = (pick: (e: (typeof t.elements)[number]) => boolean) => {
                      g.beginPath();
                      for (const e of t.elements)
                        if (pick(e)) {
                          e.poly.forEach((q, k) => (k ? g.lineTo(sx(q.x), sy(q.y)) : g.moveTo(sx(q.x), sy(q.y))));
                          g.closePath();
                        }
                    };
                    path((e) => !e.full && !e.narrow);
                    g.fillStyle = 'rgba(255,255,255,0.35)';
                    g.fill();
                    path((e) => e.narrow);
                    g.fillStyle = 'rgba(214,51,108,0.45)';
                    g.fill();
                    path(() => true);
                    g.strokeStyle = 'rgba(40,44,50,0.6)';
                    g.lineWidth = 1;
                    g.stroke();
                  }}
                />
              )),
            )}
          <Line points={[sx(0) - 20, sy(0), sx(ev.width) + 20, sy(0)]} stroke={COLORS.wallEdge} strokeWidth={2} listening={false} />
          <VDim x={sx(0) - 18} y0={sy(0)} y1={sy(ev.walls[0].height)} text={formatLength(ev.walls[0].height, unit)} />

          {/* направляющие выравнивания при переносе проёма или точки */}
          {dragGuides.map((g, i) => (
            <Line
              key={`sg${i}`}
              points={g.x !== undefined ? [sx(g.x), sy(g.a) + 12, sx(g.x), sy(g.b) - 12] : [sx(g.a) - 12, sy(g.z!), sx(g.b) + 12, sy(g.z!)]}
              stroke={COLORS.align}
              strokeWidth={1.5}
              listening={false}
            />
          ))}
          {/* предметы: дальние от зрителя (у стены) — раньше */}
          {items.map((it) => {
            const o = off(it);
            const x = sx(it.x0 + o.dx);
            const y = sy(it.z1 + o.dz);
            const w = (it.x1 - it.x0) * vw.scale;
            const h = (it.z1 - it.z0) * vw.scale;
            const on = selected(it);
            const stroke = on ? COLORS.selection : COLORS.furniture;
            const sw = on ? 2.5 : 1;
            const down = onItemDown(it);
            if (it.kind === 'opening' && it.outline) {
              // отверстие / ниша / арка — по контуру; ниша с другой стороны стены — пунктиром
              const pts = it.outline.flatMap((p) => [sx(p.x + o.dx), sy(p.y + o.dz)]);
              return (
                <Group key={it.key} onPointerDown={down}>
                  <Line
                    points={pts}
                    closed
                    fill={it.niche === 'behind' ? undefined : it.niche === 'open' ? '#e9ebee' : '#ffffff'}
                    stroke={stroke}
                    strokeWidth={sw}
                    dash={it.niche === 'behind' ? [6, 4] : undefined}
                    hitStrokeWidth={10}
                  />
                  {it.niche === 'open' && <Line points={pts} closed stroke={COLORS.partition} strokeWidth={4} opacity={0.35} listening={false} />}
                </Group>
              );
            }
            if (it.kind === 'opening' && it.panes)
              return (
                <Group key={it.key} onPointerDown={down}>
                  {it.panes.map((p, k) => {
                    const [px0, px1, py0, py1] = [sx(p.x0 + o.dx), sx(p.x1 + o.dx), sy(p.z1 + o.dz), sy(p.z0 + o.dz)];
                    return (
                      <Group key={k}>
                        <Rect x={px0} y={py0} width={px1 - px0} height={py1 - py0} fill="#ffffff" stroke={stroke} strokeWidth={sw} />
                        {sashMarks(p.type, p.hingeLeft, px0, py0, px1, py1).map((pts, m) => (
                          <Line key={m} points={pts} stroke={COLORS.partition} strokeWidth={1} listening={false} />
                        ))}
                      </Group>
                    );
                  })}
                </Group>
              );
            if (it.kind === 'opening')
              return (
                <Group key={it.key} onPointerDown={down}>
                  <Rect x={x} y={y} width={w} height={h} fill="#ffffff" stroke={stroke} strokeWidth={sw} dash={it.openingKind === 'passage' ? [6, 4] : undefined} />
                  {it.openingKind === 'window' && <Line points={[x + w / 2, y, x + w / 2, y + h]} stroke={COLORS.partition} strokeWidth={1} listening={false} />}
                  {it.openingKind === 'door' && <Line points={[x, y + h, x + w / 2, y, x + w, y + h]} stroke={COLORS.partition} strokeWidth={1} listening={false} />}
                </Group>
              );
            if (it.kind === 'point') {
              const p = v.points[it.id];
              const pt = p ? pointType(p.type) : undefined;
              const color = pt ? SYSTEM_COLORS[pt.system] : COLORS.furniture;
              const ms = p ? socketsOf(p) : null;
              const n = ms?.length ?? 1;
              const body = p ? pointBody(p) : null;
              const { r, hw, hh } = iconHalf(it);
              return (
                <Group key={it.key} onPointerDown={down}>
                  <Rect x={x + w / 2 - hw} y={y + h / 2 - hh} width={2 * hw} height={2 * hh} fill="#ffffff" stroke={on ? COLORS.selection : color} strokeWidth={on ? 2.5 : 1.5} cornerRadius={2} />
                  {Array.from({ length: n }, (_, i) => {
                    const k = (i - (n - 1) / 2) * (p ? frameOf(p).step : 71) * vw.scale;
                    const c = !ms || ms[i] === 'power' || ms[i] === 'usb' ? color : moduleKeys(ms[i]) ? SYSTEM_COLORS.light : SYSTEM_COLORS.lowvoltage;
                    return body || ms?.[i] === 'blank' ? null : (
                      <Circle key={i} x={x + w / 2 + (p?.socketsVertical ? 0 : k)} y={y + h / 2 + (p?.socketsVertical ? k : 0)} radius={r * 0.35} fill={c} listening={false} />
                    );
                  })}
                  {p &&
                    body &&
                    deviceFront(p, body.w, body.h).map((q, i) => (
                      <Rect
                        key={`f${i}`}
                        x={x + w / 2 + q.x0 * vw.scale}
                        y={y + h - q.z1 * vw.scale}
                        width={(q.x1 - q.x0) * vw.scale}
                        height={(q.z1 - q.z0) * vw.scale}
                        stroke={color}
                        strokeWidth={0.7}
                        listening={false}
                      />
                    ))}
                  {p &&
                    body &&
                    devicePorts(p).map((q) => {
                      // точка прибора по высоте — над низом рисунка
                      const zero = y + h + (body.z0 * h) / body.h;
                      const X = (k: number) => x + w / 2 + k * vw.scale;
                      const Z = (k: number) => zero - k * vw.scale;
                      const c = SYSTEM_COLORS[q.system];
                      return (
                        <Group key={q.key} listening={false}>
                          <Line points={[X(q.fx), Z(q.fz), X(q.mx ?? q.x), Z(q.fz), X(q.mx ?? q.x), Z(q.z), X(q.x), Z(q.z)]} stroke={c} strokeWidth={2} />
                          {q.key === 'return' && (
                            <Line points={[X(q.fx), Z(q.fz), X(q.mx ?? q.x), Z(q.fz), X(q.mx ?? q.x), Z(q.z), X(q.x), Z(q.z)]} stroke={RETURN_RING} strokeWidth={2} dash={[5, 5]} />
                          )}
                          <Circle x={X(q.x)} y={Z(q.z)} radius={4} fill={c} stroke={q.key === 'return' ? RETURN_RING : '#ffffff'} strokeWidth={q.key === 'return' ? 2 : 1} />
                        </Group>
                      );
                    })}
                  {captions.get(it.key)?.lines.map((text, i) => (
                    <Text
                      key={`t${i}`}
                      x={captions.get(it.key)!.x}
                      y={captions.get(it.key)!.y + i * CAPTION_LINE}
                      text={text}
                      fontSize={CAPTION_FS}
                      fontFamily={FONT}
                      fill={color}
                      wrap="none"
                      listening={false}
                    />
                  ))}
                </Group>
              );
            }
            if (it.kind === 'box')
              return <Rect key={it.key} x={x} y={y} width={w} height={h} fill={COLORS.boxFill} stroke={on ? COLORS.selection : COLORS.box} strokeWidth={sw} onPointerDown={down} />;
            if (it.kind === 'countertop') return <Rect key={it.key} x={x} y={y} width={w} height={Math.max(2, h)} fill={COLORS.partition} stroke={stroke} strokeWidth={sw} onPointerDown={down} />;
            // мебель: габарит, фасады, подпись
            return (
              <Group key={it.key} onPointerDown={down}>
                <Rect x={x} y={y} width={w} height={h} fill={COLORS.furnitureFill} stroke={stroke} strokeWidth={sw} opacity={it.host ? 0.95 : 1} />
                {it.fronts?.map((fr, k) => {
                  const fx = sx(ev.walls[it.wall].x0 + fr.x0 + o.dx);
                  const fy = sy(fr.z1 + o.dz);
                  const fw = (fr.x1 - fr.x0) * vw.scale;
                  const fh = (fr.z1 - fr.z0) * vw.scale;
                  const dark = fr.role === 'niche' || fr.role === 'handle' || fr.role === 'gola';
                  return (
                    <Rect
                      key={k}
                      x={fx}
                      y={fy}
                      width={fw}
                      height={Math.max(1, fh)}
                      fill={dark ? '#4a5059' : fr.role === 'glass' ? '#e8f1fb' : undefined}
                      stroke={COLORS.furniture}
                      strokeWidth={0.75}
                      listening={false}
                    />
                  );
                })}
                {w > 46 && h > 18 && !it.fronts?.length && (
                  <Text x={x + 2} y={y + h / 2 - 6} width={w - 4} align="center" text={it.label} fontSize={11} fontFamily={FONT} fill={COLORS.roomText} wrap="none" ellipsis listening={false} />
                )}
              </Group>
            );
          })}

          {finBox && !draw && <RegionFrame b={finBox} sx={sx} sy={sy} unit={unit} onHandle={onHandleDown} />}
          {rnew && cursor && (
            <Rect
              x={sx(Math.min(rnew.a.x, cursor.x))}
              y={sy(Math.max(rnew.a.z, cursor.z))}
              width={Math.abs(cursor.x - rnew.a.x) * vw.scale}
              height={Math.abs(cursor.z - rnew.a.z) * vw.scale}
              stroke={COLORS.selection}
              strokeWidth={1.5}
              dash={[6, 4]}
              listening={false}
            />
          )}
          {sel && !draw && (
            <SelectionDims
              niche={sel.kind === 'point' && v.points[sel.id] ? (ev.items.find((x) => x.key === `o:${nicheOf(v, v.points[sel.id])?.openingId}`) ?? null) : null}
              from={project.settings.heightFrom}
              ev={ev}
              it={sel}
              o={off(sel)}
              sx={sx}
              sy={sy}
              unit={unit}
            />
          )}
          {draw?.mode === 'outline' && (
            <Group listening={false}>
              <Line points={[...pts, ...(cursor ? [cursor] : [])].flatMap((p) => [sx(p.x), sy(p.z)])} stroke={COLORS.selection} strokeWidth={1.5} dash={[6, 4]} />
              {pts.map((p, i) => (
                <Circle key={i} x={sx(p.x)} y={sy(p.z)} radius={i === 0 && pts.length >= 3 ? 7 : 4} fill={i === 0 ? '#ffffff' : COLORS.selection} stroke={COLORS.selection} strokeWidth={1.5} />
              ))}
            </Group>
          )}
          {draw?.mode === 'place' && cursor && <Circle x={sx(cursor.x)} y={sy(cursor.z)} radius={5} stroke={COLORS.selection} strokeWidth={1.5} listening={false} />}
        </Layer>
      </Stage>
      <div className="elev-hint muted small">
        {draw?.mode === 'place'
          ? `Кликните по стене — там будет центр ${draw.niche ? 'ниши (с этой стороны стены)' : 'отверстия'}. Esc — отмена. `
          : draw?.mode === 'outline'
            ? `Контур ${draw.openingId ? 'отверстия' : draw.niche ? 'новой ниши' : 'нового отверстия'}: кликайте по точкам (шаг 10 мм), замкнуть — клик по первой точке или Enter; Backspace / правая кнопка мыши — убрать точку, Esc — отмена. `
            : draw?.mode === 'region'
              ? 'Протяните рамку по стене — новая область отделки (во всю длину — полоса, во всю высоту — участок). Esc — отмена. '
              : !design
                ? 'Клик по отделке — выбрать область; тяните её края, углы или саму область (шаг 10 мм, Shift — по одной оси, Esc / правая кнопка мыши — отмена). '
                : 'Перетащите мебель, точку или проём: вдоль стены и по высоте (Shift — по одной оси, Esc / правая кнопка мыши — отмена). '}
        <span className="hide-sm">Колесо — масштаб, правая кнопка мыши — сдвиг.</span>
        <span className="show-sm">Палец по пустому месту — сдвиг, − + — масштаб.</span>
      </div>
    </div>
  );
}

/** Рамка выбранной области отделки: пунктир, размеры, ручки по краям и углам (в координатах развёртки, слева направо для зрителя). */
function RegionFrame({
  b,
  sx,
  sy,
  unit,
  onHandle,
}: {
  b: { x0: number; x1: number; y0: number; y1: number; name: string; handles: RegionHandle[] };
  sx: (x: number) => number;
  sy: (z: number) => number;
  unit: Parameters<typeof formatLength>[1];
  onHandle: (h: RegionHandle, e: KonvaEventObject<PointerEvent>) => void;
}) {
  const X0 = sx(b.x0);
  const X1 = sx(b.x1);
  const Y0 = sy(b.y0);
  const Y1 = sy(b.y1);
  const xm = (X0 + X1) / 2;
  const ym = (Y0 + Y1) / 2;
  // ручки в экранных «лево/право» (развёртка уже повёрнута к зрителю)
  const spots: Record<Exclude<RegionHandle, 'move'>, [number, number, string]> = {
    l: [X0, ym, 'ew-resize'],
    r: [X1, ym, 'ew-resize'],
    b: [xm, Y0, 'ns-resize'],
    t: [xm, Y1, 'ns-resize'],
    lb: [X0, Y0, 'nesw-resize'],
    rb: [X1, Y0, 'nwse-resize'],
    lt: [X0, Y1, 'nwse-resize'],
    rt: [X1, Y1, 'nesw-resize'],
  };
  const cursor = (c: string) => (e: KonvaEventObject<PointerEvent>) => {
    const st = e.target.getStage();
    if (st) st.container().style.cursor = c;
  };
  return (
    <Group>
      <Rect x={X0} y={Y1} width={X1 - X0} height={Y0 - Y1} stroke={COLORS.selection} strokeWidth={1.5} dash={[6, 4]} listening={false} />
      <HDim x0={X0} x1={X1} y={Y1 - 14} text={formatLength(b.x1 - b.x0, unit)} accent />
      <VDim x={X1 + 16} y0={Y0} y1={Y1} text={formatLength(b.y1 - b.y0, unit)} accent />
      {b.y0 > 0 && <VDim x={X0 - 16} y0={sy(0)} y1={Y0} text={formatLength(b.y0, unit)} />}
      {b.handles
        .filter((h): h is Exclude<RegionHandle, 'move'> => h !== 'move')
        .map((h) => (
          <Rect
            key={h}
            x={spots[h][0] - 5}
            y={spots[h][1] - 5}
            width={10}
            height={10}
            fill="#ffffff"
            stroke={COLORS.selection}
            strokeWidth={1.5}
            hitStrokeWidth={8}
            onPointerDown={(e) => onHandle(h, e)}
            onPointerEnter={cursor(spots[h][2])}
            onPointerLeave={cursor('')}
          />
        ))}
    </Group>
  );
}

/** По высоте двигаются мебель, точки, окна (подоконник), отверстия и ниши; двери и проёмы — только вдоль стены. */
function allowZ(it: ElevItem, v: Variant): boolean {
  if (it.kind === 'opening') return v.openings[it.id]?.kind === 'window' || v.openings[it.id]?.kind === 'hole';
  return it.kind === 'furniture' || it.kind === 'point';
}

function selectionOf(it: ElevItem, ids: string[]): Selection {
  if (it.kind === 'furniture') return { kind: 'furniture', ids };
  if (it.kind === 'point') return { kind: 'points', ids: [it.id] };
  if (it.kind === 'opening') return { kind: 'opening', id: it.id };
  if (it.kind === 'box') return { kind: 'box', ids: [it.id] };
  return { kind: 'countertop', id: it.id };
}

function isSelected(s: Selection, it: ElevItem): boolean {
  if (it.kind === 'furniture') return s.kind === 'furniture' && s.ids.includes(it.id);
  if (it.kind === 'point') return s.kind === 'points' && s.ids.includes(it.id);
  if (it.kind === 'opening') return s.kind === 'opening' && s.id === it.id;
  if (it.kind === 'box') return s.kind === 'box' && s.ids.includes(it.id);
  return s.kind === 'countertop' && s.id === it.id;
}

/** Размеры выбранного: до краёв стены, от пола, ширина и высота. */
function SelectionDims({
  ev,
  it,
  o,
  sx,
  sy,
  unit,
  niche,
  from,
}: {
  ev: ElevationView;
  it: ElevItem;
  o: { dx: number; dz: number };
  sx: (x: number) => number;
  sy: (z: number) => number;
  unit: Parameters<typeof formatLength>[1];
  /** Прибор стоит в нише — размеры до её краёв. */
  niche: ElevItem | null;
  /** До какого края меряют высоту. */
  from?: HeightFrom;
}) {
  const w = ev.walls[it.wall];
  // как на плане и в свойствах: вдоль стены до краёв предмета, высота — до его низа или верха (настройка), не до середины
  const x0 = it.x0 + o.dx;
  const x1 = it.x1 + o.dx;
  const z0 = it.z0 + o.dz;
  const z1 = it.z1 + o.dz;
  const out: ReactNode[] = [];
  const ym = sy((z0 + z1) / 2);
  // прибор ещё в своей нише (не вынесли при переносе)
  const box = niche && x0 >= niche.x0 - 1 && x1 <= niche.x1 + 1 && z0 >= niche.z0 - 1 && z1 <= niche.z1 + 1 ? niche : null;
  // показана часть стены — расстояние всё равно до угла комнаты
  const more = beyond(ev, w);
  const text = (d: number, extra: number) => (extra > 1 ? `${formatLength(d + extra, unit)} от угла` : formatLength(d, unit));
  if (box) {
    if (x0 - box.x0 > 1) out.push(<HDim key="l" x0={sx(box.x0)} x1={sx(x0)} y={ym} text={formatLength(x0 - box.x0, unit)} accent />);
    if (box.x1 - x1 > 1) out.push(<HDim key="r" x0={sx(x1)} x1={sx(box.x1)} y={ym} text={formatLength(box.x1 - x1, unit)} accent />);
  }
  if (!box && x0 - w.x0 > 1) out.push(<HDim key="l" x0={sx(w.x0)} x1={sx(x0)} y={ym} text={text(x0 - w.x0, more.left)} accent />);
  if (!box && w.x0 + w.length - x1 > 1) out.push(<HDim key="r" x0={sx(x1)} x1={sx(w.x0 + w.length)} y={ym} text={text(w.x0 + w.length - x1, more.right)} accent />);
  const top = from === 'top';
  if (z0 > 1 || top) out.push(<VDim key="b" x={top ? sx(x0) - 10 : sx((x0 + x1) / 2)} y0={sy(0)} y1={sy(top ? z1 : z0)} text={formatLength(top ? z1 : z0, unit)} accent />);
  if (it.kind === 'point') out.push(<HDim key="w" x0={sx(x0)} x1={sx(x1)} y={sy(it.z1 + o.dz) - 12} text={formatLength(x1 - x0, unit)} accent />);
  if (it.kind !== 'point') {
    out.push(<HDim key="w" x0={sx(x0)} x1={sx(x1)} y={sy(z1) - 12} text={formatLength(x1 - x0, unit)} accent />);
    out.push(<VDim key="h" x={sx(x1) + 12} y0={sy(z0)} y1={sy(z1)} text={formatLength(z1 - z0, unit)} accent />);
  }
  return <Group listening={false}>{out}</Group>;
}

function HDim({ x0, x1, y, text, accent }: { x0: number; x1: number; y: number; text: string; accent?: boolean }) {
  const c = accent ? COLORS.selection : COLORS.dimText;
  return (
    <Group listening={false}>
      <Line points={[x0, y, x1, y]} stroke={c} strokeWidth={1} />
      <Line points={[x0, y - 4, x0, y + 4]} stroke={c} strokeWidth={1} />
      <Line points={[x1, y - 4, x1, y + 4]} stroke={c} strokeWidth={1} />
      {Math.abs(x1 - x0) > 24 && <Text x={Math.min(x0, x1)} y={y - 15} width={Math.abs(x1 - x0)} align="center" text={text} fontSize={12} fontFamily={FONT} fill={c} />}
    </Group>
  );
}

function VDim({ x, y0, y1, text, accent }: { x: number; y0: number; y1: number; text: string; accent?: boolean }) {
  const c = accent ? COLORS.selection : COLORS.dimText;
  const h = Math.abs(y1 - y0);
  return (
    <Group listening={false}>
      <Line points={[x, y0, x, y1]} stroke={c} strokeWidth={1} />
      <Line points={[x - 4, y0, x + 4, y0]} stroke={c} strokeWidth={1} />
      <Line points={[x - 4, y1, x + 4, y1]} stroke={c} strokeWidth={1} />
      {h > 24 && <Text x={x - 6} y={Math.max(y0, y1)} width={h} align="center" rotation={-90} text={text} fontSize={12} fontFamily={FONT} fill={c} />}
    </Group>
  );
}

/** Шапка развёртки: помещение, стена, ◀ ▶, «Одна / Все стены», «Весь вид». */
function ElevationBar({
  v,
  ev,
  target,
  onFit,
  onZoom,
  design,
  finish,
}: {
  v: Variant;
  ev: ElevationView;
  target: ElevationTarget;
  onFit: () => void;
  onZoom: (k: number) => void;
  design: boolean;
  finish: boolean;
}) {
  const draw = useEditor((s) => s.elevDraw);
  const on = (d: ElevDraw) => !!draw && JSON.stringify(draw) === JSON.stringify(d);
  const toggle = (d: ElevDraw) => useEditor.setState({ elevDraw: on(d) ? null : d });
  const rooms = getDerived(v).rooms.filter((r) => roomSequence(v, r).some((w) => w.surface.wallId));
  const seq = ev.sequence;
  const walls = seq.map((w, i) => ({ w, i })).filter(({ w }) => w.surface.wallId);
  const set = (t: Partial<ElevationTarget>) => useEditor.setState({ elevation: { ...target, ...t } });
  const goWall = (w: ElevWall) => set({ wallId: w.surface.wallId, side: w.surface.side });
  const curIdx = walls.findIndex(({ i }) => i === 0);
  const step = (d: number) => {
    if (!walls.length) return;
    const k = (Math.max(0, curIdx) + d + walls.length) % walls.length;
    goWall(walls[k].w);
  };
  return (
    <div className="elev-bar">
      <span className="elev-step-label">Комната</span>
      <select
        value={ev.room.key}
        onChange={(e) => {
          const r = rooms.find((x) => x.key === e.target.value);
          if (r) set({ roomLabel: r.labelId, roomPoint: r.labelPoint, wallId: null });
        }}
        title="Помещение"
      >
        {rooms.map((r) => (
          <option key={r.key} value={r.key}>
            {r.displayName}
          </option>
        ))}
      </select>
      <button className="tb-btn icon-btn ui-icon-button" onClick={() => step(-1)} title="Предыдущая стена (слева)" aria-label="Предыдущая стена">
        <Icon name="prev" size={18} />
      </button>
      <span className="elev-step-label">Стена</span>
      <select
        value={seq[0].surface.wallId ?? ''}
        onChange={(e) => {
          const w = seq.find((x) => x.surface.wallId === e.target.value);
          if (w) goWall(w);
        }}
        title="Стена (по порядку обхода помещения, слева направо)"
      >
        {[...walls]
          .sort((a, b) => a.w.number - b.w.number)
          .map(({ w }) => (
            <option key={w.surface.wallId! + w.number} value={w.surface.wallId!}>
              {w.label}
            </option>
          ))}
      </select>
      <button className="tb-btn icon-btn ui-icon-button" onClick={() => step(1)} title="Следующая стена (справа)" aria-label="Следующая стена">
        <Icon name="next" size={18} />
      </button>
      <div className="segmented" role="radiogroup" aria-label="Сколько стен">
        <button role="radio" aria-checked={!target.all} className={!target.all ? 'active' : ''} onClick={() => set({ all: false })}>
          Одна стена
        </button>
        <button role="radio" aria-checked={target.all} className={target.all ? 'active' : ''} onClick={() => set({ all: true })}>
          Все стены
        </button>
      </div>
      <button className="tb-btn" onClick={() => onZoom(1 / 1.25)} title="Мельче">
        −
      </button>
      <button className="tb-btn" onClick={() => onZoom(1.25)} title="Крупнее">
        +
      </button>
      <button className="tb-btn" onClick={onFit} title="Показать целиком">
        ⤢
      </button>
      {finish && (
        <button
          aria-pressed={on({ mode: 'region' })}
          className={'tb-btn' + (on({ mode: 'region' }) ? ' active' : '')}
          onClick={() => toggle({ mode: 'region' })}
          title="Новая область отделки: протяните рамку по стене"
        >
          ▭ Область
        </button>
      )}
      {design && (
        <div className="segmented elev-add" aria-label="Добавить на стену">
          <button
            aria-pressed={on({ mode: 'place', niche: false })}
            className={on({ mode: 'place', niche: false }) ? 'active' : ''}
            onClick={() => toggle({ mode: 'place', niche: false })}
            title="Сквозное отверстие: клик по стене — центр"
          >
            ○ Отверстие
          </button>
          <button
            aria-pressed={on({ mode: 'place', niche: true })}
            className={on({ mode: 'place', niche: true }) ? 'active' : ''}
            onClick={() => toggle({ mode: 'place', niche: true })}
            title="Ниша с этой стороны стены: клик — центр"
          >
            ◫ Ниша
          </button>
          <button
            aria-pressed={on({ mode: 'outline' })}
            className={on({ mode: 'outline' }) ? 'active' : ''}
            onClick={() => toggle({ mode: 'outline' })}
            title="Отверстие произвольной формы: контур по точкам"
          >
            ✎ По точкам
          </button>
        </div>
      )}
    </div>
  );
}
