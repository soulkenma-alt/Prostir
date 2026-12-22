import { uid } from '../model/factory';
import { RoomLock } from './roomLock';
import { loadPrefs } from '../store/uiPrefs';
import { addFurniture, manualFromCatalog, normDeg } from '../model/items';
import { expandKit, withHostedAppliance } from '../model/kits';
import { expandMyGroup } from '../commands/myModuleActions';
import { linksToWindow, nearestWindow, windowPose } from '../geometry/walls/windowLink';
import type { FurnitureItem } from '../model/types';
import { commitVariant, flash, setSelection, useEditor, activeProfile } from '../store/editor';
import { FurnitureAligner } from '../geometry/furniture/furnitureAlign';
import { autoFixtures } from '../commands/fixtureActions';
import { distanceDims, placeItem } from './furniturePlace';
import { setOverlay, setStatus, tolerance, variant } from './helpers';
import type { Tool, ToolPointer } from './types';

/** После ручного поворота (R) авторазворот спинкой к стене снова включается, когда курсор ушёл дальше этого, мм. */
const MANUAL_RELEASE = 600;

/** Расстановка предмета из библиотеки: призрак следует за курсором, клик — поставить. */
export class FurnitureTool implements Tool {
  id = 'furniture' as const;
  private ghost: FurnitureItem | null = null;
  /** Комната под курсором: призрак не проваливается к соседям (14.12.2026). */
  private roomLock = new RoomLock();
  private rotation = 0;
  /** Повернули вручную (R) — спинка к стене не разворачивает, пока курсор не отойдёт от места поворота. */
  private manualAt: { x: number; y: number } | null = null;
  private pressed = false;
  private aligner = new FurnitureAligner();
  private last: ToolPointer | null = null;
  /** После установки — переход к «Выбору» (задаётся в tools/index). */
  onPlaced: () => void = () => {};

  activate(): void {
    this.ghost = null;
    this.rotation = 0;
    this.manualAt = null;
    this.aligner.reset();
    this.update();
  }

  deactivate(): void {
    this.ghost = null;
    this.last = null;
    setOverlay({});
  }

  /** Новый предмет поменяли в панели — пересчитать призрак на прежнем месте. */
  refresh(): void {
    if (this.last) this.track(this.last);
  }

  private track(e: ToolPointer): void {
    this.last = e;
    const st = useEditor.getState();
    const tmpl = st.furnitureTemplate;
    if (!tmpl) return;
    // всё, что задали в панели до установки (размеры, конструкция), — из черновика
    const d = st.furnitureDraft;
    const raw: FurnitureItem = d ? { ...structuredClone(d), id: uid(), x: e.world.x, y: e.world.y, rotation: this.rotation } : manualFromCatalog(tmpl, e.world, this.rotation, activeProfile());
    const v = variant();
    const set = st.project.settings;
    if (this.manualAt && Math.hypot(e.world.x - this.manualAt.x, e.world.y - this.manualAt.y) > MANUAL_RELEASE) this.manualAt = null;
    const free = e.alt || st.freeMove;
    const room = this.roomLock.update(v, e.world, free);
    const r = placeItem(v, raw, new Set(), {
      room,
      free,
      backTurn: !free && !this.manualAt,
      onTop: loadPrefs().onFurniture ?? true,
      snap: set.snapObjects,
      limits: set.furnitureLimits && !free,
      tol: tolerance(e, 14),
      alignTol: tolerance(e, 10),
      release: tolerance(e, 32),
      aligner: this.aligner,
      ...(this.ghost && !free ? { from: { x: this.ghost.x, y: this.ghost.y } } : {}),
    });
    this.ghost = r.item;
    setOverlay({
      previewFurniture: [this.ghost],
      guides: r.guides,
      alignGuides: r.alignGuides,
      alignTargets: r.alignTargets,
      ...(r.niche ? { labels: [{ at: { x: r.item.x, y: r.item.y }, text: r.niche }] } : {}),
      ...(r.backWall ? { backWall: r.backWall } : {}),
      dims: distanceDims(v, this.ghost, new Set(), st.project.settings.unit),
    });
  }

  pointerDown(e: ToolPointer): void {
    if (e.button !== 0) return;
    this.pressed = true;
    this.track(e);
  }

  pointerMove(e: ToolPointer): void {
    this.track(e);
  }

  pointerUp(e: ToolPointer): void {
    if (!this.pressed) return;
    this.pressed = false;
    this.track(e);
    const g = this.ghost;
    if (!g) return;
    const layer = useEditor.getState().project.layers.furniture;
    if (!layer.visible || layer.locked) {
      flash('Слой «Мебель» скрыт или заблокирован');
      return;
    }
    // комплект — несколько предметов одной группой
    // стол-подоконник и шторы у окна — встают по окну и привязываются к нему
    const win = linksToWindow(g) ? nearestWindow(variant(), g) : null;
    const placed = win ? { ...g, ...windowPose(variant(), g, win, true), opening: { openingId: win } } : g;
    // своя группа мебели (п. 28) — все её предметы на месте призрака
    const items = expandMyGroup(placed) ?? expandKit(placed) ?? withHostedAppliance(placed) ?? [placed];
    if (!items.length) return flash('Группа не найдена в «Моих модулях»');
    const eng = autoFixtures(addFurniture(variant(), items), items.map((x) => x.id));
    commitVariant(`Мебель: ${g.name}`, eng.variant);
    if (eng.text) flash(eng.text);
    // техника в нише модуля выбирается отдельно — выбран сам модуль
    setSelection({ kind: 'furniture', ids: items.filter((x) => !x.host).map((x) => x.id) });
    this.ghost = null;
    setOverlay({});
    this.onPlaced();
  }

  abortGesture(): void {
    this.pressed = false;
  }

  /** ПКМ / Esc: незавершённое размещение отменяется целиком — инструмент сам вернёт «Выбор» (предмет не создаётся, история не меняется). */
  cancel(): boolean {
    return false;
  }

  keyDown(e: KeyboardEvent): boolean {
    if (e.code === 'KeyR') {
      // от того, как предмет стоит сейчас (в т.ч. развёрнутый спинкой к стене)
      this.rotation = normDeg((this.ghost?.rotation ?? this.rotation) + (e.shiftKey ? -90 : 90));
      if (this.last) this.manualAt = { ...this.last.world };
      if (this.ghost) {
        this.ghost = { ...this.ghost, rotation: this.rotation };
        setOverlay({ ...useEditor.getState().overlay, previewFurniture: [this.ghost], backWall: undefined });
      }
      return true;
    }
    return false;
  }

  private update(): void {
    const t = useEditor.getState().furnitureTemplate;
    setStatus({
      hint: t
        ? `Щелчок — поставить · правая кнопка или Esc — отменить · у стены — спинкой к ней (Alt — без поворота, R — повернуть на 90°)`
        : 'Выберите предмет в библиотеке (панель справа, раздел «Мебель»).',
      acceptsLength: false,
    });
  }
}
