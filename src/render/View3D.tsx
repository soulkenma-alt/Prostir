// 3D-просмотр: строится из той же модели, что и план (geometry/solids.ts). Правка — в панели свойств,
// любое изменение данных сразу перестраивает сцену.
import { setHeadingSource } from './viewHeading';
import { pointPos } from '../model/eng';
import { useDeferredValue, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { roomAt } from '../geometry/walls/rooms';
import { getDerived } from '../geometry/derived';
import { wallSideAt } from '../geometry/finish/wallFinish';
import { buildScene, mergeScenes, sceneInRoom, type Prism, type Scene3, type SolidPick } from '../geometry/solids';
import { cabinetOf } from '../model/cabinet';
import { engLabels, labelLayer } from './engLabels3d';
import { pointLayer } from '../model/eng';
import type { Id, Point } from '../model/types';
import {
  azimuthOf,
  ISO_DEFAULT_AZIMUTH,
  ISO_POLAR,
  isoDir,
  PERSP_DEFAULT,
  PERSP_POLAR_MAX,
  PERSP_POLAR_MIN,
  perspFrameHeight,
  relativeDir,
  roomFrame,
  roomSideLook,
  SIDE_DIRS,
  wallLook,
  type InnerLook,
  type Vec3,
} from '../geometry/camera3d';
import { centroid, pointInPolygon } from '../geometry/polygon';
import { getActiveVariant } from '../model/factory';
import { visibleVariant } from '../model/userLayers';
import { materialRoughness, materialTexture } from './textures';
import { finishTexture } from './finishTextures';
import type { Selection } from '../store/editor';
import { flash, setSelection, useEditor } from '../store/editor';
import { pipesOffered } from '../commands/pipeActions';
import { brushPick, stopBrush } from '../commands/brushActions';

export type CameraView = 'persp' | 'iso' | 'top' | 'front' | 'back' | 'left' | 'right' | 'wall';
export type WallMode = 'solid' | 'transparent' | 'hidden';

const M = 0.001; // мм → м

function prismGeometry(p: Prism): THREE.BufferGeometry {
  const shape = new THREE.Shape(p.polygon.map((q) => new THREE.Vector2(q.x * M, q.y * M)));
  for (const h of p.holes ?? []) shape.holes.push(new THREE.Path(h.map((q) => new THREE.Vector2(q.x * M, q.y * M))));
  const g = new THREE.ExtrudeGeometry(shape, { depth: (p.z1 - p.z0) * M, bevelEnabled: false });
  // контур в плоскости XY, выдавливание по +Z → поворот: план y → мир Z, высота → мир Y
  g.rotateX(Math.PI / 2);
  g.translate(0, p.z1 * M, 0);
  const h = p.hidden;
  if (h && (h.top || h.bottom || h.sides.length || h.allSides)) dropFaces(g, p, h);
  return g;
}

/** Убрать треугольники закрытых торцов (`Prism.hidden`). */
function dropFaces(g: THREE.BufferGeometry, p: Prism, h: NonNullable<Prism['hidden']>): void {
  const pos = g.getAttribute('position');
  const on = (i: number, [a, b]: [Point, Point]) => {
    const [x, y] = [pos.getX(i) / M, pos.getZ(i) / M];
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return Math.abs((x - a.x) * (b.y - a.y) - (y - a.y) * (b.x - a.x)) / l < 0.1;
  };
  const keep: number[] = [];
  for (let i = 0; i + 2 < pos.count; i += 3) {
    const t = [i, i + 1, i + 2];
    const flat = (z: number) => t.every((k) => Math.abs(pos.getY(k) / M - z) < 0.1);
    if (flat(p.z0) ? h.bottom : flat(p.z1) ? h.top : h.allSides || h.sides.some((s) => t.every((k) => on(k, s)))) continue;
    keep.push(...t);
  }
  g.clearGroups();
  g.setIndex(keep);
}

const samePick = (a: SolidPick | null, s: Selection): boolean => {
  if (!a) return false;
  if (a.kind === 'room') return s.kind === 'room' && Math.abs(s.point.x - a.point.x) < 1 && Math.abs(s.point.y - a.point.y) < 1;
  if (a.kind === 'walls') return s.kind === 'walls' && s.ids.includes(a.id);
  if (a.kind === 'box') return s.kind === 'box' && s.ids.includes(a.id);
  // у корпусной мебели с выбранной деталью подсвечивается только эта деталь
  if (a.kind === 'furniture') return s.kind === 'furniture' && s.ids.includes(a.id) && (!s.part || s.part === a.part);
  if (a.kind === 'points') return s.kind === 'points' && s.ids.includes(a.id);
  if (a.kind === 'opening') return s.kind === 'opening' && s.id === a.id;
  if (a.kind === 'countertop') return s.kind === 'countertop' && s.id === a.id;
  if (a.kind === 'heat') return s.kind === 'heat' && s.id === a.id;
  return s.kind === 'route' && s.id === a.id;
};

/** Технический вид: однотонные светлые поверхности по виду объекта (стекло остаётся стеклом). */
function techColor(kind: string, opacity?: number): string {
  if (opacity !== undefined && opacity < 1) return '#cfe3f2';
  if (kind === 'wall') return '#eceae6';
  if (kind === 'floor') return '#f5f5f3';
  if (kind === 'countertop') return '#d9d9d6';
  return '#fbfbfa';
}

function toSelection(p: SolidPick): Selection {
  switch (p.kind) {
    case 'walls':
      return { kind: 'walls', ids: [p.id] };
    case 'box':
      return { kind: 'box', ids: [p.id] };
    case 'furniture':
      return { kind: 'furniture', ids: [p.id], ...(p.part ? { part: p.part } : {}) };
    case 'points':
      return { kind: 'points', ids: [p.id] };
    case 'opening':
      return { kind: 'opening', id: p.id };
    case 'countertop':
      return { kind: 'countertop', id: p.id };
    case 'route':
      return { kind: 'route', id: p.id };
    case 'heat':
      return { kind: 'heat', id: p.id };
    case 'room':
      return { kind: 'room', point: p.point };
  }
}

export interface Open3D {
  open: boolean;
  openings?: boolean;
  openFor?: string[] | null;
  hideFor?: string[] | null;
  ceiling?: boolean;
  angle: number;
  hideFronts: boolean;
}

export function View3D({
  camera: cameraView,
  walls: wallMode,
  open,
  focus,
  room,
  reset = 0,
  wallId = null,
  engNames = true,
  from = null,
}: {
  camera: CameraView;
  walls: WallMode;
  open: Open3D;
  focus: number;
  room?: Point[] | null;
  reset?: number;
  wallId?: Id | null;
  engNames?: boolean;
  /** Пришли с плана: на что смотрели там (стор `view3d.from`). */
  from?: { x: number; y: number; h: number } | null;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const ctx = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    persp: THREE.PerspectiveCamera;
    ortho: THREE.OrthographicCamera;
    controls: OrbitControls;
    content: THREE.Group;
    camera: THREE.Camera;
    frame: number;
    dirty: boolean;
    labels: ReturnType<typeof labelLayer>;
  } | null>(null);
  const project = useEditor((s) => s.project);
  const selection = useEditor((s) => s.selection);
  const v = getActiveVariant(project);

  // создание рендера один раз
  useEffect(() => {
    const el = wrap.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0xf3f5f8);
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0xb9bec6, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 1.4);
    sun.position.set(6, 12, 8);
    scene.add(sun);
    const persp = new THREE.PerspectiveCamera(50, 1, 0.05, 500);
    const ortho = new THREE.OrthographicCamera(-5, 5, 5, -5, -500, 500);
    const controls = new OrbitControls(persp, renderer.domElement);
    controls.enableDamping = true;
    controls.screenSpacePanning = true;
    // ЛКМ — вращать, средняя и ПКМ — двигать (параллельно экрану), колесо — масштаб; ЛКМ по объекту без движения — выбрать
    controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.PAN };
    // колесо — плавнее, в разумных пределах; приближает к месту под курсором (22.12.2026): к центру вращения к розетке у стены было не подлететь
    controls.zoomSpeed = 0.8;
    controls.zoomToCursor = true;
    controls.minDistance = 0.12;
    controls.maxDistance = 200;
    controls.minZoom = 0.1;
    controls.maxZoom = 40;
    controls.minPolarAngle = PERSP_POLAR_MIN;
    controls.maxPolarAngle = PERSP_POLAR_MAX;
    const content = new THREE.Group();
    scene.add(content);
    const c = { renderer, scene, persp, ortho, controls, content, camera: persp as THREE.Camera, frame: 0, dirty: true, labels: labelLayer(scene) };
    ctx.current = c;
    // для проверки в браузере (только dev-сервер): камера, центр вращения
    if (import.meta.env.DEV) (window as unknown as { __view3d?: unknown }).__view3d = c;
    controls.addEventListener('change', () => (c.dirty = true));

    const resize = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      renderer.setSize(w, h);
      persp.aspect = w / Math.max(1, h);
      persp.updateProjectionMatrix();
      const k = (ortho.top - ortho.bottom) / 2;
      ortho.left = (-k * w) / Math.max(1, h);
      ortho.right = (k * w) / Math.max(1, h);
      ortho.updateProjectionMatrix();
      c.dirty = true;
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();

    // «от себя» на плане: взгляд камеры, а сверху — верх экрана
    setHeadingSource(() => {
      c.camera.updateMatrixWorld();
      const d = c.camera.getWorldDirection(new THREE.Vector3());
      if (Math.hypot(d.x, d.z) < 0.3) d.setFromMatrixColumn(c.camera.matrixWorld, 1);
      const l = Math.hypot(d.x, d.z);
      return l > 1e-6 ? { x: d.x / l, y: d.z / l } : null;
    });
    const loop = () => {
      c.frame = requestAnimationFrame(loop);
      if (controls.update() || c.dirty) {
        c.labels.update(c.camera, el.clientHeight, () =>
          content.children.flatMap((g) => g.children.filter((o) => o.visible && (o.userData.pick?.kind === 'walls' || o.userData.pick?.kind === 'box'))),
        );
        renderer.render(scene, c.camera);
        c.dirty = false;
      }
    };
    loop();

    // кисть по стене: сторона — по точке попадания; перед кликом подсвечивается одна грань (11.12.2026)
    const faceMat = new THREE.MeshBasicMaterial({ color: 0x2f7cf6, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthTest: false });
    const faceMesh = new THREE.Mesh(new THREE.BufferGeometry(), faceMat);
    faceMesh.visible = false;
    faceMesh.renderOrder = 10;
    faceMesh.raycast = () => {};
    scene.add(faceMesh);
    const hitAt = (e: PointerEvent) => {
      const r = renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      const ray = new THREE.Raycaster();
      ray.params.Line = { threshold: 0.03 };
      ray.setFromCamera(ndc, c.camera);
      return ray.intersectObjects(content.children, true).find((h) => h.object.visible && h.object.userData.pick);
    };
    // центр вращения — на глубину предмета под курсором (вид не меняется): приближение доходит до него, а не останавливается в воздухе
    const onWheel = (e: WheelEvent) => {
      if (c.camera !== persp) return;
      const hit = hitAt(e as unknown as PointerEvent);
      if (!hit) return;
      const fwd = persp.getWorldDirection(new THREE.Vector3());
      const depth = hit.point.clone().sub(persp.position).dot(fwd);
      if (depth > controls.minDistance) controls.target.copy(persp.position).addScaledVector(fwd, depth);
    };
    el.addEventListener('wheel', onWheel, { capture: true, passive: true });
    const wallFaceOf = (hit: THREE.Intersection | undefined) => {
      const pick = hit?.object.userData.pick as SolidPick | undefined;
      if (!hit || pick?.kind !== 'walls') return null;
      const v = getActiveVariant(useEditor.getState().project);
      const s = wallSideAt(v, pick.id, { x: hit.point.x / M, y: hit.point.z / M });
      return s ? { id: pick.id, ...s, height: v.walls[pick.id]?.height ?? 2700 } : null;
    };
    const onHover = (e: PointerEvent) => {
      if (e.buttons) return;
      const wf = useEditor.getState().brush ? wallFaceOf(hitAt(e)) : null;
      if (!wf) {
        if (faceMesh.visible) ((faceMesh.visible = false), (c.dirty = true));
        return;
      }
      const [a, b] = wf.face;
      const h = wf.height * M;
      const pts = [a, b, b, a].map((q, i) => new THREE.Vector3(q.x * M, i < 2 ? 0.005 : h - 0.005, q.y * M));
      faceMesh.geometry.dispose();
      faceMesh.geometry = new THREE.BufferGeometry().setFromPoints(pts).setIndex([0, 1, 2, 0, 2, 3]);
      faceMesh.visible = true;
      c.dirty = true;
    };
    renderer.domElement.addEventListener('pointermove', onHover);
    renderer.domElement.addEventListener('pointerleave', () => ((faceMesh.visible = false), (c.dirty = true)));

    // клик без перетаскивания — выбрать объект
    let down: { x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => (down = { x: e.clientX, y: e.clientY });
    const onUp = (e: PointerEvent) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return;
      // короткий ПКМ при пипетке / валике — закончить
      if (e.button === 2) {
        stopBrush();
        return;
      }
      if (e.button !== 0) return;
      const hit = hitAt(e);
      const pick = hit?.object.userData.pick as SolidPick | undefined;
      // стена — только та сторона, по которой попали (без стороны кисть красила обе стороны общей стены)
      if (pick && useEditor.getState().brush && pick.kind !== 'room' && brushPick(toSelection(pick), wallFaceOf(hit)?.side)) return;
      if (!pick) setSelection({ kind: 'none' });
      else if (pick.kind === 'room') {
        const room = roomAt(getDerived(getActiveVariant(useEditor.getState().project)).rooms, pick.point);
        setSelection(room ? { kind: 'room', point: room.labelPoint } : { kind: 'none' });
      } else {
        setSelection(toSelection(pick));
        const f = pick.kind === 'furniture' && pick.cord ? getActiveVariant(useEditor.getState().project).furniture[pick.id] : undefined;
        if (f) flash(`Шнур питания: ${f.name}`);
      }
    };
    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointerup', onUp);
    renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());

    return () => {
      cancelAnimationFrame(c.frame);
      setHeadingSource(null);
      el.removeEventListener('wheel', onWheel, { capture: true });
      ro.disconnect();
      controls.dispose();
      disposeGroup(content);
      c.labels.dispose();
      faceMesh.geometry.dispose();
      faceMat.dispose();
      renderer.dispose();
      el.removeChild(renderer.domElement);
      ctx.current = null;
    };
  }, []);

  // сцена из данных — двумя частями (14.12.2026): квартира (стены, проёмы, пол, отделка, инженерия) и мебель.
  // «Двери и окна» перестраивают только квартиру, «Дверцы мебели» и угол — только мебель; щелчок по предмету — ничего
  // (подсветка перекрашивает готовые детали). Раньше любое из этого перестраивало всю сцену — 3D подвисало.
  // предложенные трубы видны и здесь: иначе «Показать, как провести трубы» в 3D ничего не меняло (23.12.2026)
  const pipeOffer = useEditor((s) => (s.workspace === 'design' && !s.kitchenWizard && !s.kitchenBuild ? s.pipeOffer : null));
  const shownV = useMemo(() => pipesOffered(v, pipeOffer)?.next ?? v, [v, pipeOffer]);
  const vis = useMemo(() => visibleVariant(shownV, project), [shownV, project.userLayers]);
  // в «Проектировании» отделка (пол, стены, потолок) не показывается — только в «Отделке» (11.12.2026)
  const design = useEditor((s) => s.workspace) === 'design';
  const layers = useMemo(() => (design && project.layers.finish ? { ...project.layers, finish: { ...project.layers.finish, visible: false } } : project.layers), [design, project.layers]);
  // подписи инженерии: соседние выводы одной табличкой
  useEffect(() => {
    const c = ctx.current;
    if (!c) return;
    c.labels.set(
      engNames
        ? engLabels(
            vis,
            Object.values(vis.points ?? {}).filter((p) => layers[pointLayer(p)]?.visible !== false),
            room,
          )
        : [],
    );
    c.dirty = true;
  }, [vis, layers, room, engNames]);
  // у кого открыто / без фасадов — запомнено при нажатии кнопки (ui/view3dOpen.ts), выбор на это не влияет
  const selIds = selection.kind === 'furniture' ? selection.ids : [];
  const openIds = open.open ? (open.openFor?.join(',') ?? '') : '';
  const hideIds = open.hideFronts ? (open.hideFor?.join(',') ?? '') : '';
  // сифон, шланги, трубы под мойкой — только у выбранного шкафа с мойкой
  const serviceIds = selIds.filter((id) => !!(v.furniture[id] && cabinetOf(v.furniture[id])?.sink)).join(',');
  // угол двигают ползунком — сцену мебели догоняет отложенно, ползунок не залипает
  // (сама кнопка срабатывает сразу)
  const slid = useDeferredValue(open.angle);
  const angle = open.open ? slid : 0;
  const rest3 = useMemo(
    () => buildScene(vis, project.settings, { layers, materials: { materials: project.materials }, openings: !!open.openings, part: 'rest' }),
    [vis, project.settings, layers, project.materials, open.openings],
  );
  const furn3 = useMemo(
    () =>
      buildScene(vis, project.settings, {
        layers,
        materials: { materials: project.materials },
        open: {
          doorAngle: angle,
          drawers: angle > 0 ? 1 : 0,
          hideFronts: open.hideFronts,
          ...(openIds ? { ids: new Set(openIds.split(',')) } : {}),
          ...(hideIds ? { hideIds: new Set(hideIds.split(',')) } : {}),
        },
        ...(serviceIds ? { service: new Set(serviceIds.split(',')) } : {}),
        part: 'furniture',
      }),
    [vis, project.settings, layers, project.materials, angle, open.hideFronts, openIds, hideIds, serviceIds],
  );
  // «Выбранная комната»: остальная квартира временно скрыта (проект не меняется)
  const roomKey = room ? room.map((q) => `${Math.round(q.x)},${Math.round(q.y)}`).join(';') : '';
  // «Технический вид» — переключатель только в «Отделке»; в «Проектировании» всегда с материалами
  const tech = useEditor((s) => s.finishView === 'technical' && s.workspace === 'finish');
  const restIn = useMemo(() => (room ? sceneInRoom(rest3, room) : rest3), [rest3, roomKey]);
  const furnIn = useMemo(() => (room ? sceneInRoom(furn3, room, 400, false) : furn3), [furn3, roomKey]);
  const all3 = useMemo(() => mergeScenes(rest3, furn3, project.settings.defaultHeight), [rest3, furn3, project.settings.defaultHeight]);
  const s3 = useMemo(() => mergeScenes(restIn, furnIn, project.settings.defaultHeight), [restIn, furnIn, project.settings.defaultHeight]);
  // «Выбранная комната»: виды по осям комнаты изнутри неё; «На стену» — изнутри комнаты (без комнаты — со стороны камеры)
  const rf = useMemo(() => (room && room.length >= 3 && !(focus > 0) ? roomFrame(room) : null), [roomKey, focus > 0]);
  const sideView = cameraView === 'front' || cameraView === 'back' || cameraView === 'left' || cameraView === 'right';
  const wall = cameraView === 'wall' && wallId ? v.walls[wallId] : undefined;
  const wa = wall ? v.nodes[wall.startNodeId] : undefined;
  const wb = wall ? v.nodes[wall.endNodeId] : undefined;
  const camNow = ctx.current?.camera.position;
  const inner: InnerLook | null =
    wa && wb
      ? wallLook(
          wa,
          wb,
          room && room.length >= 3 ? room : null,
          camNow ? { x: camNow.x / M, y: camNow.z / M } : { x: (all3.bounds.minX + all3.bounds.maxX) / 2, y: all3.bounds.maxY + 5000 },
          (q) => !!room && pointInPolygon(q, room),
        )
      : rf && sideView
        ? roomSideLook(rf, cameraView as 'front' | 'back' | 'left' | 'right')
        : null;
  // стены за камерой (между ней и зрителем) не рисуются — только на экране, модель не меняется
  const cut = inner ? { look: inner.look, s: inner.target.x * inner.look.x + inner.target.y * inner.look.y - inner.depth + 5 } : null;
  const cutKey = cut ? `${cut.look.x.toFixed(4)},${cut.look.y.toFixed(4)},${Math.round(cut.s)}` : '';
  // объекты three — по частям: меняется одна часть — пересоздаются только её детали
  const restGroup = useRef<THREE.Group | null>(null);
  const furnGroup = useRef<THREE.Group | null>(null);
  const edgeStyle = tech ? 'tech' : 'normal';
  useEffect(() => {
    const c = ctx.current;
    if (!c) return;
    const g = (restGroup.current ??= new THREE.Group());
    if (g.parent !== c.content) c.content.add(g);
    fillGroup(g, restIn, tech, (p) => {
      if (p.kind === 'wall' && wallMode === 'hidden') return null;
      // потолок закрыл бы всё при виде сверху — только изнутри комнаты или по кнопке «Потолок»
      if (p.kind === 'ceiling' && !open.ceiling && !cut) return null;
      if (p.kind === 'wall' && cut) {
        const q = centroid(p.polygon);
        if (q.x * cut.look.x + q.y * cut.look.y < cut.s) return null;
      }
      return p.opacity ?? (p.kind === 'wall' && wallMode === 'transparent' ? 0.25 : 1);
    });
    paintSelection(g, useEditor.getState().selection);
    c.dirty = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restIn, wallMode, cutKey, edgeStyle, open.ceiling]);
  useEffect(() => {
    const c = ctx.current;
    if (!c) return;
    const g = (furnGroup.current ??= new THREE.Group());
    if (g.parent !== c.content) c.content.add(g);
    fillGroup(g, furnIn, tech, (p) => p.opacity ?? 1);
    paintSelection(g, useEditor.getState().selection);
    c.dirty = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [furnIn, edgeStyle]);
  // выбор — только перекрасить (синий подмешивается к цвету детали), без перестройки сцены
  useEffect(() => {
    const c = ctx.current;
    if (!c) return;
    if (restGroup.current) paintSelection(restGroup.current, selection);
    if (furnGroup.current) paintSelection(furnGroup.current, selection);
    c.dirty = true;
  }, [selection]);

  // вид камеры
  // «К выбранному»: рамка по деталям того, что было выбрано в момент нажатия; иначе — весь план (или комната).
  // Щелчок по другому предмету камеру не трогает (14.12.2026): подлететь к нему — снова «К выбранному».
  // Спереди / сзади / слева / справа после «К выбранному» на одном предмете — относительно него (его фасада).
  // рамка запоминается в момент нажатия: открытые потом дверцы и новый выбор кадр не сдвигают
  const fz = useRef<{ n: number; facingId?: Id; /** Точка на стене: поворот — смотреть из комнаты. */ rot?: number; box: Box3 | null }>({ n: 0, box: null });
  if (fz.current.n !== focus) {
    const sel: Selection = selection.kind === 'furniture' ? { ...selection, part: undefined } : selection;
    const ps = focus > 0 && sel.kind !== 'none' ? all3.prisms.filter((p) => samePick(p.pick, sel)) : [];
    fz.current = {
      n: focus,
      ...(sel.kind === 'furniture' && sel.ids.length === 1 ? { facingId: sel.ids[0] } : {}),
      ...(focus > 0 && sel.kind === 'points' && v.points[sel.ids[0]]?.host ? { rot: pointPos(v, v.points[sel.ids[0]]).rotation } : {}),
      box: ps.length
        ? {
            minX: Math.min(...ps.flatMap((p) => p.polygon.map((q) => q.x))),
            maxX: Math.max(...ps.flatMap((p) => p.polygon.map((q) => q.x))),
            minY: Math.min(...ps.flatMap((p) => p.polygon.map((q) => q.y))),
            maxY: Math.max(...ps.flatMap((p) => p.polygon.map((q) => q.y))),
            minZ: Math.min(...ps.map((p) => p.z0)),
            maxZ: Math.max(...ps.map((p) => p.z1)),
          }
        : null,
    };
  }
  const objectFocus = focus > 0 && !!fz.current.box;
  const b: Box3 = objectFocus ? fz.current.box! : { ...s3.bounds, minZ: 0 };
  const wallKey = wa && wb ? `${Math.round(wa.x)},${Math.round(wa.y)},${Math.round(wb.x)},${Math.round(wb.y)}` : '';
  const roomRot = rf ? (rf.angle * 180) / Math.PI : 0;
  const boundsKey = `${Math.round(b.minX)},${Math.round(b.minY)},${Math.round(b.maxX)},${Math.round(b.maxY)},${focus},${roomKey},${objectFocus}`;
  // у предмета, к которому подлетели, «спереди» — со стороны его фасада
  const facing = objectFocus && fz.current.facingId ? v.furniture[fz.current.facingId] : undefined;
  const facingRot = facing?.rotation ?? fz.current.rot ?? 0;
  // ракурс каждого режима (перспектива / изометрия) помнится отдельно, пока не сменился кадр (комната, «К выбранному», план)
  const saved = useRef<{ persp?: CamSnap; iso?: CamSnap; frame: string; view: CameraView | null; reset: number; ctx: unknown }>({ frame: '', view: null, reset: 0, ctx: null });
  useEffect(
    () => () => {
      const m = saved.current;
      const c = m.ctx as Parameters<typeof snapCamera>[0] | null;
      if (c && (m.view === 'persp' || m.view === 'iso')) m[m.view] = snapCamera(c, m.view);
      kept = { frame: m.frame, view: m.view, persp: m.persp, iso: m.iso };
    },
    [],
  );
  useEffect(() => {
    const c = ctx.current;
    if (!c) return;
    // 3D пересоздан (новое окно рендера): ракурсы, оставленные при уходе в 2D / развёртку, возвращаются (ТЗ 29.11 п. 5, 60)
    let fresh = false;
    if (saved.current.ctx !== c) {
      saved.current = kept ? { ...kept, reset, ctx: c } : { frame: '', view: null, reset, ctx: c };
      fresh = true;
    }
    const mem = saved.current;
    const frame = `${boundsKey}|${facingRot}|${wallKey}|${roomRot.toFixed(2)}`;
    // уходящий режим — запомнить, как его оставили
    if (!fresh && (mem.view === 'persp' || mem.view === 'iso')) mem[mem.view] = snapCamera(c, mem.view);
    const sameFrame = frame === mem.frame;
    if (!sameFrame) {
      mem.persp = undefined;
      mem.iso = undefined;
    }
    // «Сбросить ракурс» — стандартный вид только текущего режима
    if (!fresh && reset !== mem.reset && (cameraView === 'persp' || cameraView === 'iso')) mem[cameraView] = undefined;
    const prevView = mem.view;
    mem.frame = frame;
    mem.view = cameraView;
    mem.reset = reset;

    // пришли с плана — смотрим на то же место: верх плана — вдали; один раз, дальше камера сама по себе
    const plan = fresh && from && from !== usedFrom && !inner && !rf && !objectFocus && (cameraView === 'persp' || cameraView === 'iso' || cameraView === 'top') ? from : null;
    if (fresh) usedFrom = from ?? null;
    if (plan) mem.persp = mem.iso = undefined;

    const cx = ((b.minX + b.maxX) / 2) * M;
    const cz = ((b.minY + b.maxY) / 2) * M;
    const cy = ((b.minZ + b.maxZ) / 2) * M;
    const size = Math.max(b.maxX - b.minX, b.maxY - b.minY, b.maxZ - b.minZ) * M;
    let dist = size * (cameraView === 'persp' ? 1.9 : 1.6) + (objectFocus ? 0.5 : 1.5);
    let target = new THREE.Vector3(cx, cameraView === 'top' && !objectFocus ? 0 : cy, cz);
    const cam = cameraView === 'persp' ? c.persp : c.ortho;
    const el = c.renderer.domElement;
    const aspect = el.clientWidth / Math.max(1, el.clientHeight);
    if (cameraView === 'persp' && !objectFocus) {
      // вся квартира (или комната) — по размеру окна, а не маленькой посередине
      const v2 = (c.persp.fov * Math.PI) / 360;
      const h2 = Math.atan(Math.tan(v2) * aspect);
      const r = (Math.hypot(b.maxX - b.minX, b.maxY - b.minY, b.maxZ - b.minZ) / 2) * M;
      dist = (r / Math.sin(Math.min(v2, h2))) * (aspect < 1 ? 1.08 : 0.95) + 0.3;
    }
    let half = size * (cameraView === 'iso' ? 0.85 : 0.62);
    let near = -500;
    let dir: Vec3;
    let zoom = 1;
    const back = cameraView === 'persp' || cameraView === 'iso' ? mem[cameraView] : undefined;

    let up: Vec3 = [0, 1, 0];
    if (inner) {
      // изнутри комнаты прямо на стену: камера у противоположной стороны, без перспективы; стены за ней не рисуются
      const hgt = (s3.bounds.maxZ || 2700) * M;
      target = new THREE.Vector3(inner.target.x * M, hgt / 2, inner.target.y * M);
      dir = [-inner.look.x, 0, -inner.look.y];
      dist = Math.max(0.05, (inner.depth - 10) * M);
      half = Math.max(hgt / 2, (inner.width * M) / 2 / Math.max(0.5, aspect)) * 1.1;
      near = 0;
    } else if (cameraView === 'top' && rf) {
      // комната сверху: строго вертикально, стороны комнаты — по краям экрана (как план, повёрнутый по осям комнаты)
      const uc = (rf.uMin + rf.uMax) / 2;
      const wc = (rf.wMin + rf.wMax) / 2;
      target = new THREE.Vector3((rf.u.x * uc + rf.w.x * wc) * M, 0, (rf.u.y * uc + rf.w.y * wc) * M);
      dir = SIDE_DIRS.top;
      up = [-rf.w.x, 0, -rf.w.y];
      half = Math.max((rf.wMax - rf.wMin) / 2, (rf.uMax - rf.uMin) / 2 / Math.max(0.5, aspect)) * M * 1.15;
    } else if (cameraView === 'persp') {
      dir = rf ? relativeDir(PERSP_DEFAULT, roomRot) : PERSP_DEFAULT;
      if (facing || (objectFocus && fz.current.rot !== undefined)) {
        // спереди-сбоку от фасада предмета
        const r = (facingRot * Math.PI) / 180;
        const fx = -Math.sin(r);
        const fz = Math.cos(r);
        dir = [fx + 0.6 * fz, 0.7, fz - 0.6 * fx];
      }
    } else if (cameraView === 'iso') {
      // из перспективы — с той же стороны и примерно того же размера; иначе — стандартная изометрия
      const fromPersp = !back && prevView === 'persp' && sameFrame && reset === mem.reset;
      if (fromPersp) {
        const p = c.persp.position.clone().sub(c.controls.target);
        dir = isoDir(azimuthOf([p.x, p.y, p.z]));
        target = c.controls.target.clone();
        zoom = Math.min(40, Math.max(0.1, (2 * half) / Math.max(0.01, perspFrameHeight(p.length(), c.persp.fov))));
      } else dir = rf ? relativeDir(isoDir(ISO_DEFAULT_AZIMUTH), roomRot) : isoDir(ISO_DEFAULT_AZIMUTH);
    } else {
      const d = SIDE_DIRS[cameraView as keyof typeof SIDE_DIRS];
      dir = facing && cameraView !== 'top' ? relativeDir(d, facingRot) : d;
      // вид на предмет: то, что стоит перед ним ближе 0,3 м (стена, соседний шкаф), не загораживает
      if (facing && cameraView !== 'top') near = Math.max(0, dist - size / 2 - 0.3);
    }

    if (plan) {
      const y = cameraView === 'top' ? 0 : Math.min(cy, 1);
      // весь план на экране — вся квартира в кадре; приблизили — тот же кусок
      const all = plan.h * M >= (b.maxY - b.minY) * M && plan.h * aspect * M >= (b.maxX - b.minX) * M;
      if (!all) {
        target = new THREE.Vector3(plan.x * M, y, plan.y * M);
        // не ближе 2,8 м: камера — выше стен, ближняя стена не загораживает
        dist = Math.max(2.8, Math.min(dist, (plan.h * M) / perspFrameHeight(1, c.persp.fov)));
        half = Math.min(half, (plan.h * M) / 2);
      }
      if (cameraView === 'persp') dir = PLAN_DIR;
    }
    if (cam === c.ortho) {
      c.ortho.top = half;
      c.ortho.bottom = -half;
      c.ortho.left = -half * aspect;
      c.ortho.right = half * aspect;
      c.ortho.near = near;
      c.ortho.zoom = zoom;
      c.ortho.updateProjectionMatrix();
    }
    const dirV = new THREE.Vector3(...dir).normalize();
    cam.position.copy(target.clone().add(dirV.multiplyScalar(dist)));
    cam.up.set(...up);
    if (cameraView === 'top' && !rf) cam.up.set(0, 0, -1);
    c.controls.target.copy(target);
    if (back) restoreCamera(c, cam, back, aspect);
    cam.lookAt(c.controls.target);
    c.camera = cam;
    c.controls.object = cam;
    // перспектива — свободно (но не под пол и не через верх); изометрия — только поворот вокруг вертикали, наклон постоянный;
    // ортогональные виды — без вращения (только масштаб и сдвиг)
    c.controls.enableRotate = cameraView === 'persp' || cameraView === 'iso';
    c.controls.minPolarAngle = cameraView === 'iso' ? ISO_POLAR : cameraView === 'persp' ? PERSP_POLAR_MIN : 0;
    c.controls.maxPolarAngle = cameraView === 'iso' ? ISO_POLAR : cameraView === 'persp' ? PERSP_POLAR_MAX : Math.PI;
    c.controls.update();
    c.dirty = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraView, boundsKey, facingRot, reset, wallKey, cutKey]);

  return <div ref={wrap} className="view3d" />;
}

/** Ракурс камеры режима: положение, центр вращения, масштаб (у изометрии). */
/** Ракурсы последнего 3D — переживают уход в 2D / развёртку и смену рабочего пространства. */
let kept: { frame: string; view: CameraView | null; persp?: CamSnap; iso?: CamSnap } | null = null;
/** С какого места плана 3D уже начиналось. */
let usedFrom: { x: number; y: number; h: number } | null = null;
/** Начало с плана: сверху и чуть с нижней его стороны — как лежит план. */
const PLAN_DIR: Vec3 = [0, 1, 0.6];

interface CamSnap {
  pos: THREE.Vector3;
  target: THREE.Vector3;
  zoom: number;
  half: number;
}

function snapCamera(c: { persp: THREE.PerspectiveCamera; ortho: THREE.OrthographicCamera; controls: OrbitControls }, view: 'persp' | 'iso'): CamSnap {
  const cam = view === 'persp' ? c.persp : c.ortho;
  return { pos: cam.position.clone(), target: c.controls.target.clone(), zoom: view === 'iso' ? c.ortho.zoom : 1, half: c.ortho.top };
}

function restoreCamera(c: { ortho: THREE.OrthographicCamera; controls: OrbitControls }, cam: THREE.Camera, s: CamSnap, aspect: number): void {
  c.controls.target.copy(s.target);
  cam.position.copy(s.pos);
  if (cam === c.ortho) {
    c.ortho.top = s.half;
    c.ortho.bottom = -s.half;
    c.ortho.left = -s.half * aspect;
    c.ortho.right = s.half * aspect;
    c.ortho.zoom = s.zoom;
    c.ortho.updateProjectionMatrix();
  }
}

function disposeGroup(g: THREE.Group): void {
  g.traverse((o) => {
    const cache = o.userData.cache as GroupCache | undefined;
    if (cache) {
      for (const m of cache.mats.values()) m.dispose();
      cache.edgeMat?.dispose();
      for (const x of cache.geo.values()) (x.mesh.dispose(), x.edges?.dispose());
      o.userData.cache = undefined;
    }
    const m = o as THREE.Mesh;
    m.geometry?.dispose?.();
    const mat = m.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
    else mat?.dispose?.();
  });
}

type Box3 = { minX: number; minY: number; maxX: number; maxY: number; minZ: number; maxZ: number };

/** Запасы части сцены: геометрия деталей и материалы переживают перестройку, если деталь та же (ключ — форма и высоты). */
interface GroupCache {
  geo: Map<string, { mesh: THREE.BufferGeometry; edges: THREE.BufferGeometry | null }>;
  mats: Map<string, THREE.Material>;
  edgeMat: THREE.LineBasicMaterial | null;
  tech: boolean | null;
}
const cacheOf = (g: THREE.Group): GroupCache => (g.userData.cache ??= { geo: new Map(), mats: new Map(), edgeMat: null, tech: null });
const n1 = (x: number) => Math.round(x * 10) / 10;
const ringKey = (r: Point[]) => r.map((q) => `${n1(q.x)},${n1(q.y)}`).join(' ');

/**
 * Обновить детали части сцены в группе. opacity(p) — прозрачность детали или null (не рисовать).
 * Не изменившиеся детали (та же форма) берут прежнюю геометрию, одинаковый вид — общий материал:
 * открыть дверцы — заново только дверцы (14.12.2026). Выделение — paintSelection (материал «с синим»).
 */
function fillGroup(g: THREE.Group, s: Scene3, tech: boolean, opacity: (p: Prism) => number | null): void {
  const cache = cacheOf(g);
  if (cache.tech !== tech) {
    for (const m of cache.mats.values()) m.dispose();
    cache.mats.clear();
    cache.edgeMat?.dispose();
    // технический вид (п. 56): без рисунков, светлые однотонные поверхности, чёткие контуры; данные не меняются
    cache.edgeMat = tech ? new THREE.LineBasicMaterial({ color: 0x22262b }) : new THREE.LineBasicMaterial({ color: 0x4a4f57, transparent: true, opacity: 0.55 });
    cache.tech = tech;
  }
  // линии и швы — свои материалы и геометрия, пересоздаются всегда (их мало)
  for (const o of g.children)
    if (!(o instanceof THREE.Mesh) && !(o.userData.cached as boolean)) {
      (o as THREE.Line).geometry.dispose();
      ((o as THREE.Line).material as THREE.Material).dispose();
    }
  g.clear();
  const nextGeo: GroupCache['geo'] = new Map();
  for (const p of s.prisms) {
    const op = opacity(p);
    if (op === null) continue;
    const withEdges = (tech || p.kind !== 'floor') && p.kind !== 'glass' && !p.noEdges;
    const gk = `${ringKey(p.polygon)}|${(p.holes ?? []).map(ringKey).join('/')}|${n1(p.z0)}|${n1(p.z1)}|${withEdges ? 1 : 0}${withEdges && p.edges ? ringKey(p.edges) + p.edges.map((q) => n1(q.z)).join() : ''}${p.hidden ? `h${p.hidden.sides.map(ringKey).join('/')}${p.hidden.bottom ? 'b' : ''}${p.hidden.top ? 't' : ''}${p.hidden.allSides ? 'a' : ''}` : ''}`;
    let geo = nextGeo.get(gk) ?? cache.geo.get(gk);
    if (!geo) {
      const mesh = prismGeometry(p);
      geo = {
        mesh,
        edges: !withEdges ? null : p.edges ? new THREE.BufferGeometry().setFromPoints(p.edges.map((q) => new THREE.Vector3(q.x * M, q.z * M, q.y * M))) : new THREE.EdgesGeometry(mesh, 20),
      };
    }
    nextGeo.set(gk, geo);
    const tex = tech ? null : p.finish ? finishTexture(p.finish, p.color, !p.laid) : materialTexture(p.material);
    // с рисунком материала цвет берётся из рисунка (белый множитель), иначе — цвет детали
    const color = tech ? techColor(p.kind, p.opacity) : tex ? '#ffffff' : p.color;
    const selColor = tech ? techColor(p.kind) : color;
    const rough = !tech && p.material ? materialRoughness(p.material) : 0.85;
    const mk = `${color}|${selColor}|${tex?.uuid ?? ''}|${rough}|${op}`;
    const mesh = new THREE.Mesh(
      geo.mesh,
      matFor(cache, mk, false, () => ({ color, tex, rough, op, selColor })),
    );
    mesh.userData.pick = p.pick;
    mesh.userData.mk = mk;
    g.add(mesh);
    if (geo.edges) {
      const edges = new THREE.LineSegments(geo.edges, cache.edgeMat!);
      edges.raycast = () => {};
      edges.userData.cached = true;
      g.add(edges);
    }
  }
  for (const [k, geo] of cache.geo)
    if (nextGeo.get(k) !== geo) {
      geo.mesh.dispose();
      geo.edges?.dispose();
    }
  cache.geo = nextGeo;
  // материалы, которыми больше никто не окрашен (сменили цвет) — освободить
  const used = new Set(g.children.map((o) => o.userData.mk as string | undefined));
  for (const [k, m] of cache.mats)
    if (!used.has(k.replace(/#sel$/, ''))) {
      m.dispose();
      cache.mats.delete(k);
    }
  // швы раскладки пола — настоящие, как на плане (14.12.2026); одним объектом
  if (s.seams?.length) {
    const sg = new THREE.BufferGeometry().setFromPoints(s.seams.map((q) => new THREE.Vector3(q.x * M, q.z * M, q.y * M)));
    const seamLines = new THREE.LineSegments(sg, new THREE.LineBasicMaterial({ color: tech ? 0x3a3f45 : 0x2a2a2a, transparent: true, opacity: tech ? 0.7 : 0.35 }));
    seamLines.raycast = () => {};
    g.add(seamLines);
  }
  for (const l of s.lines) {
    const lg = new THREE.BufferGeometry().setFromPoints(l.points.map((q) => new THREE.Vector3(q.x * M, q.z * M, q.y * M)));
    const line = new (l.closed ? THREE.LineLoop : THREE.Line)(lg, new THREE.LineBasicMaterial({ color: l.color }));
    line.userData.pick = l.pick;
    line.userData.base = new THREE.Color(l.color);
    g.add(line);
  }
}

type MatSpec = { color: string; tex: THREE.Texture | null; rough: number; op: number; selColor: string };
const SEL_TINT = new THREE.Color(0x3d86ff);
const SEL_LINE = new THREE.Color(0x1e6fff);

/** Общий материал вида mk; выделенный — тот же с подмешанным синим (у шкафа видны детали). */
function matFor(cache: GroupCache, mk: string, selected: boolean, spec: () => MatSpec): THREE.Material {
  const key = selected ? mk + '#sel' : mk;
  let m = cache.mats.get(key);
  if (!m) {
    const x = spec();
    m = new THREE.MeshStandardMaterial({
      color: selected ? new THREE.Color(x.selColor).lerp(SEL_TINT, 0.45) : new THREE.Color(x.color),
      map: x.tex,
      roughness: x.rough,
      metalness: 0,
      transparent: x.op < 1,
      opacity: x.op,
      depthWrite: x.op >= 1,
      side: THREE.DoubleSide,
    });
    m.userData.spec = x;
    cache.mats.set(key, m);
  }
  return m;
}

/** Выделение: выбранным деталям — материал «с синим», линиям — синий цвет; остальным — их обычный вид. */
function paintSelection(g: THREE.Group, sel: Selection): void {
  const cache = cacheOf(g);
  for (const o of g.children) {
    const on = samePick(o.userData.pick as SolidPick | null, sel);
    if (o instanceof THREE.Mesh) {
      const mk = o.userData.mk as string;
      const base = cache.mats.get(mk)!;
      o.material = on ? matFor(cache, mk, true, () => base.userData.spec as MatSpec) : base;
    } else if (o.userData.base) ((o as THREE.Line).material as THREE.LineBasicMaterial).color.copy(on ? SEL_LINE : (o.userData.base as THREE.Color));
  }
}
