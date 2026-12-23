import { getDerived } from '../geometry/derived';
import { axes, footprint } from '../geometry/furniture/furniture';
import { boxOverlapsZ, boxPolygon } from '../geometry/walls/boxes';
import { hitWall } from '../geometry/hit';
import { add, dist, dot, normalize, perp, scale, sub } from '../geometry/vec';
import { kitchenModule } from '../model/catalog';
import { orientCorner } from './furniturePlace';
import { addFurniture, manualFromCatalog } from '../model/items';
import { withHostedAppliance } from '../model/kits';
import { uid } from '../model/factory';
import { autoFixtures } from '../commands/fixtureActions';
import { wallOffsets } from '../geometry/walls/joints';
import type { FurnitureItem, Id, KitchenTier, Point, Variant } from '../model/types';
import { askChoice, commitVariant, flash, setSelection, useEditor, activeProfile } from '../store/editor';
import { setOverlay, setStatus, tolerance, variant } from './helpers';
import { overlapArea, planKitchen, type KitchenPlan } from '../geometry/kitchen/kitchenPlan';
import { SHAPE_ARMS, SHAPE_NAMES, toggledWall, type KitchenBuildSpec, type KitchenWallRef } from '../model/kitchenLayout';
import type { Tool, ToolPointer } from './types';
import { roomSurfaces } from '../geometry/walls/surfaces';

const pickCache = new WeakMap<Variant, { a: Point; b: Point }[]>();
/** Стены, вдоль которых можно собрать кухню: стороны кухонных комнат (нет кухни — всех комнат). */
function pickableFaces(v: Variant): { a: Point; b: Point }[] {
  const hit = pickCache.get(v);
  if (hit) return hit;
  const rooms = getDerived(v).rooms;
  const kitchens = rooms.filter((r) => r.type === 'kitchen' || r.type === 'kitchenLiving');
  const list = (kitchens.length ? kitchens : rooms).flatMap((r) => roomSurfaces(v, r).walls.filter((w) => w.wallId && w.length > 300).map((w) => ({ a: w.a, b: w.b })));
  pickCache.set(v, list);
  return list;
}

export interface KitchenRun {
  wallId: Id;
  side: 'min' | 'max';
  /** Ряд начинается от угла у начала стены (иначе — у конца). */
  fromStart: boolean;
}

export interface RunFrame {
  corner: Point;
  /** Вдоль ряда. */
  u: Point;
  /** От стены в комнату. */
  out: Point;
  length: number;
}

function runFrame(v: Variant, run: KitchenRun): RunFrame | null {
  const gw = getDerived(v).geom.walls.get(run.wallId);
  if (!gw) return null;
  const face = run.side === 'max' ? gw.maxFace : gw.minFace;
  const n = normalize(perp(sub(gw.b, gw.a)));
  const out = run.side === 'max' ? n : scale(n, -1);
  const corner = run.fromStart ? face[0] : face[1];
  const end = run.fromStart ? face[1] : face[0];
  return { corner, u: normalize(sub(end, corner)), out, length: dist(corner, end) };
}

/** Ярус предмета в ряду: у кухонных модулей задан, у пеналов и техники — по высоте от пола. */
export const rowTier = (f: Pick<FurnitureItem, 'tier' | 'elevation'>): KitchenTier => f.tier ?? (f.elevation < 300 ? 'lower' : 'upper');

/** Предмет — модуль этого ряда: тот же ярус, фасадом от стены, спинкой к ней, в пределах стены. */
export function inRow(f: FurnitureItem, fr: RunFrame, tier: KitchenTier): boolean {
  if (rowTier(f) !== tier) return false;
  if (dot(axes(f).uy, fr.out) < 0.99) return false;
  const c = sub({ x: f.x, y: f.y }, fr.corner);
  if (Math.abs(dot(c, fr.out) - f.depth / 2) > 5) return false;
  const along = dot(c, fr.u);
  return !(along + f.width / 2 < 0 || along - f.width / 2 > fr.length);
}

/** Где кончаются уже стоящие в ряду модули этого яруса. */
function runEnd(v: Variant, fr: RunFrame, tier: KitchenTier): number {
  let end = 0;
  for (const f of Object.values(v.furniture)) if (inRow(f, fr, tier)) end = Math.max(end, dot(sub({ x: f.x, y: f.y }, fr.corner), fr.u) + f.width / 2);
  return end;
}

/** Следующий модуль ряда (без добавления в модель). */
function nextModule(v: Variant, run: KitchenRun): { item: FurnitureItem; fits: boolean; jumped?: { name: string; gap: number; start: number } } | null {
  const fr = runFrame(v, run);
  if (!fr) return null;
  const st = useEditor.getState();
  // модуль ряда — новый предмет из каталога «Кухня», настроенный в панели; без него — простой модуль по старым настройкам
  const d = st.furnitureDraft;
  const k = d ? { tier: rowTier(d), width: d.width } : st.kitchen;
  const cat = kitchenModule(st.kitchen.tier, st.kitchen.width, st.kitchen.kind);
  const entry = d ?? cat;
  const rotation = Math.round(((((Math.atan2(-fr.out.x, fr.out.y) * 180) / Math.PI) % 360) + 360) % 360 * 1e6) / 1e6;
  const make = (start: number): FurnitureItem => {
    const at = add(add(fr.corner, scale(fr.u, start + k.width / 2)), scale(fr.out, entry.depth / 2));
    return d ? { ...structuredClone(d), id: uid(), x: at.x, y: at.y, rotation } : manualFromCatalog(cat, at, rotation, activeProfile());
  };
  // Короба, инсталляции и другая мебель — препятствия: модуль не встаёт за ними молча — addKitchenModule спрашивает.
  const obstacles: { name: string; poly: Point[] }[] = [
    ...Object.values(v.boxes ?? {})
      .filter((b) => boxOverlapsZ(b, entry.elevation, entry.elevation + entry.height))
      .map((b) => ({ name: b.name || 'Короб', poly: boxPolygon(b) })),
    ...Object.values(v.furniture)
      // всё, что не модуль этого ряда: другой ярус, ряд другой стены (угловой модуль), тот же ярус не у стены
      // (стол, пенал другой глубины, чужая мебель на пути) — по высоте пересекается с модулем
      .filter((f) => !inRow(f, fr, k.tier) && Math.min(f.elevation + f.height, entry.elevation + entry.height) - Math.max(f.elevation, entry.elevation) > 1)
      .map((f) => ({ name: f.name, poly: footprint(f) })),
  ];
  const first = runEnd(v, fr, k.tier);
  let start = first;
  let item = make(start);
  let jumped: { name: string; gap: number; start: number } | undefined;
  for (let guard = 0; guard < 40; guard++) {
    // по площади пересечения: произвольный короб — не выпуклый, его рёбра нулевой толщины SAT не видел
    const fp = footprint(item);
    const hit = obstacles.find((o) => overlapArea(fp, o.poly) > 100);
    if (!hit) break;
    const near = Math.min(...hit.poly.map((p) => dot(sub(p, fr.corner), fr.u)));
    if (!jumped) jumped = { name: hit.name, gap: Math.max(0, Math.round(near - first)), start: first };
    start = Math.max(...hit.poly.map((p) => dot(sub(p, fr.corner), fr.u)));
    item = make(start);
  }
  // угловой модуль в начале ряда — стеной сбоку к углу
  return { item: orientCorner(v, item), fits: start + k.width <= fr.length + 1, jumped };
}

/** Добавить модуль в выбранный ряд (кнопки в панели и клик по стене ряда). */
export function addKitchenModule(): void {
  const run = useEditor.getState().kitchenRun;
  if (!run) {
    flash('Сначала кликните по стене у угла, от которого начинается кухня');
    return;
  }
  const v = variant();
  const next = nextModule(v, run);
  if (!next) return;
  const layer = useEditor.getState().project.layers.furniture;
  if (layer.locked || !layer.visible) {
    flash('Слой «Мебель» скрыт или заблокирован');
    return;
  }
  const place = () => {
    if (!next.fits) {
      flash('Модуль не помещается до конца стены');
      return;
    }
    const items = withHostedAppliance(next.item) ?? [next.item];
    const eng = autoFixtures(addFurniture(variant(), items), items.map((x) => x.id));
    commitVariant(`Кухня: ${next.item.name}`, eng.variant);
    if (eng.text) flash(eng.text);
    setSelection({ kind: 'furniture', ids: [next.item.id] });
    refreshKitchenPreview();
  };
  // препятствие на пути: не перепрыгиваем молча — остановить ряд или поставить за препятствием (промежуток остаётся)
  if (next.jumped) {
    const j = next.jumped;
    askChoice(
      'Препятствие на пути ряда',
      `«${j.name}» мешает: до него свободно ${j.gap} мм — модуль ${Math.round(next.item.width)} не помещается.${next.fits ? '' : ' За препятствием до конца стены места тоже нет.'}`,
      [
        ...(next.fits ? [{ label: `Поставить за препятствием (${j.gap} мм останутся свободными)`, primary: true, run: place }] : []),
        {
          label: 'Остановить ряд здесь',
          primary: !next.fits,
          run: () => {
            useEditor.setState({ kitchenRun: null });
            refreshKitchenPreview();
            flash(`Ряд остановлен перед «${j.name}». Свободно ${j.gap} мм — добор или узкий модуль можно поставить вручную`);
          },
        },
      ],
    );
    return;
  }
  place();
}

let refresh: () => void = () => {};
export const refreshKitchenPreview = () => refresh();

/**
 * Кухня: клик по стене выбирает ряд (сторону стены и угол, ближний к клику),
 * дальше модули добавляются по одному вплотную друг к другу — кнопками в панели или кликом по той же стене.
 */
export class KitchenTool implements Tool {
  id = 'kitchen' as const;
  private hover: KitchenRun | null = null;
  private pressed = false;

  constructor() {
    refresh = () => this.update();
  }

  activate(): void {
    this.hover = null;
    this.update();
  }

  deactivate(): void {
    this.hover = null;
    setOverlay({});
  }

  private runAt(e: ToolPointer): KitchenRun | null {
    const g = getDerived(variant()).geom;
    const wallId = hitWall(g, e.world, tolerance(e, 12));
    if (!wallId) return null;
    const gw = g.walls.get(wallId)!;
    const dir = normalize(sub(gw.b, gw.a));
    const n = perp(dir);
    const [oMin, oMax] = wallOffsets(gw.wall);
    const t = dot(sub(e.world, gw.a), n);
    const side = t > (oMin + oMax) / 2 ? 'max' : 'min';
    const s = dot(sub(e.world, gw.a), dir);
    return { wallId, side, fromStart: s < gw.length / 2 };
  }

  pointerDown(e: ToolPointer): void {
    if (e.button === 0) this.pressed = true;
  }

  pointerMove(e: ToolPointer): void {
    this.hover = this.runAt(e);
    this.update();
  }

  pointerUp(e: ToolPointer): void {
    if (!this.pressed) return;
    this.pressed = false;
    const run = this.runAt(e);
    if (!run) return;
    if (useEditor.getState().kitchenBuild) {
      this.toggle({ wallId: run.wallId, side: run.side });
      return;
    }
    const cur = useEditor.getState().kitchenRun;
    if (cur && cur.wallId === run.wallId && cur.side === run.side) {
      addKitchenModule();
      return;
    }
    useEditor.setState({ kitchenRun: run });
    this.update();
  }

  abortGesture(): void {
    this.pressed = false;
  }

  cancel(): boolean {
    const b = useEditor.getState().kitchenBuild;
    if (b?.walls.length) {
      this.toggle(b.walls[b.walls.length - 1]);
      return true;
    }
    // ряд от угла: правая кнопка или Esc завершают серию — очередной модуль (призрак) не ставится, поставленные остаются
    if (useEditor.getState().kitchenRun) useEditor.setState({ kitchenRun: null });
    return false;
  }

  private toggle(ref: KitchenWallRef): void {
    const b = useEditor.getState().kitchenBuild;
    if (!b) return;
    useEditor.setState({ kitchenBuild: toggledWall(b, ref) });
    this.update();
  }

  private planCache: { v: Variant; b: KitchenBuildSpec; plan: KitchenPlan } | null = null;

  /** «Собрать кухню»: выбранные грани (номера по порядку), углы, призраки всех модулей плана. */
  private updateBuild(b: KitchenBuildSpec): void {
    const v = variant();
    const c = this.planCache;
    const plan = c && c.v === v && c.b === b ? c.plan : planKitchen(v, b, activeProfile());
    this.planCache = { v, b, plan };
    const g = getDerived(v).geom;
    const faces = b.walls
      .map((w) => g.walls.get(w.wallId))
      .filter((gw): gw is NonNullable<typeof gw> => !!gw)
      .map((gw, i) => {
        const face = b.walls[i].side === 'max' ? gw.maxFace : gw.minFace;
        return { from: face[0], to: face[1] };
      });
    const hov = this.hover ? g.walls.get(this.hover.wallId) : undefined;
    const hovFace = hov && this.hover ? (this.hover.side === 'max' ? hov.maxFace : hov.minFace) : null;
    // сторона грани, куда смотрит комната (номер и подсказка — внутри комнаты)
    const outOf = (wallId: string, side: 'min' | 'max'): Point => {
      const gw = g.walls.get(wallId);
      if (!gw) return { x: 0, y: 0 };
      const n = perp(normalize(sub(gw.b, gw.a)));
      return side === 'max' ? n : scale(n, -1);
    };
    const picked = b.walls.map((w, i) => ({ w, i, face: faces[i] })).filter((x) => x.face);
    const isPicked = !!this.hover && b.walls.some((w) => w.wallId === this.hover!.wallId && w.side === this.hover!.side);
    setOverlay({
      wallPick: {
        faces: pickableFaces(v),
        picked: picked.map((x) => ({ a: x.face.from, b: x.face.to, n: x.i + 1, out: outOf(x.w.wallId, x.w.side) })),
        ...(hovFace && this.hover ? { hover: { a: hovFace[0], b: hovFace[1], picked: isPicked, out: outOf(this.hover.wallId, this.hover.side) } } : {}),
      },
      markers: plan.corners.map((k) => k.P),
      previewFurniture: plan.items,
    });
    const need = SHAPE_ARMS[b.shape];
    setStatus({
      hint:
        plan.arms.length < need || plan.error
          ? `Щёлкайте по стенам — выбрать (нужно ${need}) · правая кнопка или Esc — убрать последнюю, без стен — выйти. Собрать кухню (${SHAPE_NAMES[b.shape].toLowerCase()}): по стенам или «Границе» со стороны кухни, по порядку обхода; повторный клик — убрать.`
          : `Проверьте план в панели и нажмите «Создать» · правая кнопка или Esc — убрать последнюю стену. Клик по стене — добавить/убрать.`,
      acceptsLength: false,
    });
  }

  private update(): void {
    const build = useEditor.getState().kitchenBuild;
    if (build) {
      this.updateBuild(build);
      return;
    }
    const v = variant();
    const run = useEditor.getState().kitchenRun;
    const shown = run ?? this.hover;
    const fr = shown ? runFrame(v, shown) : null;
    const next = run ? nextModule(v, run) : null;
    setOverlay(
      fr
        ? {
            guides: [{ from: fr.corner, to: add(fr.corner, scale(fr.u, fr.length)) }],
            markers: [fr.corner],
            previewFurniture: next ? [next.item] : undefined,
          }
        : {},
    );
    setStatus({
      hint: run
        ? 'Щёлкайте по стене ряда — модуль вплотную · правая кнопка или Esc — закончить ряд (поставленные остаются). «+ Добавить» в панели — тоже модуль; клик по другой стене — новый ряд.'
        : 'Щёлкайте по стене у угла — начать ряд · правая кнопка или Esc — отменить. Ряд идёт от ближнего к клику угла.',
      acceptsLength: false,
    });
  }
}
