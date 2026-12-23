// Рабочие пространства и виды (ТЗ 29.11.2026, п. 5–8): переключатели независимы; при смене сохраняются вариант,
// выбранное, масштаб плана, ракурс 3D, цель развёртки. Незавершённая операция инструмента отменяется (как Esc).
import { elevationTargetFor } from '../geometry/elevation';
import { getActiveVariant } from '../model/factory';
import type { CatalogId } from '../store/uiPrefs';
import { FINISH_TOOLS, screenToWorld, useEditor, type ToolId, type ViewMode, type Workspace } from '../store/editor';
export { FINISH_TOOLS };
import { switchTool } from '../tools';

/** Разделы левой полосы по пространствам. */
export const WORKSPACE_CATALOGS: Record<Workspace, readonly CatalogId[]> = {
  design: ['select', 'plan', 'openings', 'furniture', 'eng'],
  finish: ['select', 'fcolor', 'froller', 'fstyle', 'finish', 'ffloor', 'fwalls', 'fceiling', 'fzones', 'flayout'],
};

export const WORKSPACE_NAMES: Record<Workspace, string> = { design: 'Проектирование', finish: 'Отделка' };
export const VIEW_NAMES: Record<ViewMode, string> = { '2d': '2D', '3d': '3D', elevation: 'Развёртка' };

export function toolAllowed(ws: Workspace, tool: ToolId): boolean {
  return ws === 'design' ? tool !== 'floorArea' && tool !== 'ceilingArea' && tool !== 'surface' : FINISH_TOOLS.includes(tool);
}

export function setWorkspace(ws: Workspace): void {
  const s = useEditor.getState();
  if (s.workspace === ws) return;
  // незавершённое построение / новый предмет — отменить, выбор остаётся
  if (!toolAllowed(ws, s.tool) || s.tool !== 'select') switchTool('select');
  const catalog = s.catalog && !WORKSPACE_CATALOGS[ws].includes(s.catalog) ? null : useEditor.getState().catalog;
  useEditor.setState({ workspace: ws, catalog, contextMenu: null, pickWall: null, kitchenBuild: null, elevDraw: null, brush: null });
}

/** Где был план, когда уходили в 3D: не сдвинули с тех пор — 3D как оставили. */
let seenPlan = '';
/** План → 3D: то же место, что на экране (23.12.2026). */
function start3d(s: ReturnType<typeof useEditor.getState>): Partial<typeof s> {
  if (s.viewMode !== '2d') return {};
  const { view, viewSize } = s;
  const key = [s.project.id, s.project.activeVariantId, view.scale, view.x, view.y].join();
  if (key === seenPlan || !viewSize.h) return { view3d: { ...s.view3d, from: null } };
  seenPlan = key;
  const c = screenToWorld({ x: viewSize.w / 2, y: viewSize.h / 2 }, view);
  return { view3d: { ...s.view3d, focus: 0, from: { ...c, h: viewSize.h / view.scale } } };
}

export function setViewMode(mode: ViewMode): void {
  const s = useEditor.getState();
  if (s.viewMode === mode) return;
  if (s.tool !== 'select') switchTool('select');
  const phone = typeof window !== 'undefined' && window.innerWidth <= 760;
  if (mode === '2d') return useEditor.setState({ viewMode: '2d', elevDraw: null });
  if (mode === '3d') return useEditor.setState(phone ? { ...start3d(s), viewMode: '3d', panelOpen: false, catalog: null, elevDraw: null } : { ...start3d(s), viewMode: '3d', elevDraw: null });
  // развёртка: прежняя цель, если она ещё есть; иначе — по выбранной стене / комнате / первой комнате
  const v = getActiveVariant(s.project);
  const target = elevationTargetFor(v, s.selection, s.elevation);
  useEditor.setState({ viewMode: 'elevation', elevation: target, ...(phone ? { catalog: null } : {}) });
}

/** Открыть развёртку конкретной стороны стены (из панели стены, контекстного меню). */
export function openElevation(wallId: string, side?: 'min' | 'max'): void {
  const s = useEditor.getState();
  if (s.tool !== 'select') switchTool('select');
  const v = getActiveVariant(s.project);
  const target = elevationTargetFor(v, { kind: 'walls', ids: [wallId] }, s.elevation, side);
  useEditor.setState({ viewMode: 'elevation', elevation: target });
}
