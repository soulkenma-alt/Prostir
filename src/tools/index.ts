import { cancelPreview, flash, FINISH_TOOLS, useEditor, type ToolId } from '../store/editor';
import { BoxTool } from './boxTool';
import { CountertopTool } from './countertopTool';
import { PointTool } from './pointTool';
import { RouteTool } from './routeTool';
import { HeatTool } from './heatTool';
import { FloorAreaTool } from './floorAreaTool';
import { CalibrateTool } from './calibrateTool';
import { FurnitureTool } from './furnitureTool';
import { KitchenTool, refreshKitchenPreview } from './kitchenTool';
import { MeasureTool } from './measureTool';
import { OpeningTool } from './openingTool';
import { PanTool } from './panTool';
import { RectTool } from './rectTool';
import { SelectTool } from './selectTool';
import { SplitTool } from './splitTool';
import { ParallelTool } from './parallelTool';
import { SplitRoomTool } from './splitRoomTool';
import { SurfaceTool } from './surfaceTool';
import { MarqueeTool } from './marqueeTool';
import type { Tool } from './types';
import { WallTool } from './wallTool';

const calibrate = new CalibrateTool();
const furniture = new FurnitureTool();
const opening = new OpeningTool();
const box = new BoxTool();
const countertop = new CountertopTool();
const rect = new RectTool();
const heat = new HeatTool();
const floorArea = new FloorAreaTool();
const ceilingArea = new FloorAreaTool('ceilingArea');
const floorLevel = new FloorAreaTool('floorLevel');
const ceilingLevel = new FloorAreaTool('ceilingLevel');

const tools: Record<ToolId, Tool> = {
  select: new SelectTool(),
  wall: new WallTool(),
  rect,
  split: new SplitTool(),
  parallel: new ParallelTool(),
  splitRoom: new SplitRoomTool(),
  surface: new SurfaceTool(),
  marquee: new MarqueeTool(),
  calibrate,
  pan: new PanTool(),
  opening,
  furniture,
  kitchen: new KitchenTool(),
  measure: new MeasureTool(),
  box,
  countertop,
  point: new PointTool(),
  route: new RouteTool(),
  heat,
  floorArea,
  ceilingArea,
  floorLevel,
  ceilingLevel,
};

calibrate.onDone = () => switchTool('select');
furniture.onPlaced = () => switchTool('select');
box.onPlaced = () => switchTool('select');
countertop.onPlaced = () => switchTool('select');
rect.onPlaced = () => switchTool('select');
heat.onPlaced = () => switchTool('select');
floorArea.onPlaced = () => switchTool('select');
ceilingArea.onPlaced = () => switchTool('select');
floorLevel.onPlaced = () => switchTool('select');
ceilingLevel.onPlaced = () => switchTool('select');

export function currentTool(): Tool {
  return tools[useEditor.getState().tool];
}

export function switchTool(id: ToolId): void {
  const s = useEditor.getState();
  if (s.workspace === 'finish' && !FINISH_TOOLS.includes(id)) {
    flash('Этот инструмент — в «Проектировании». В «Отделке»: выбор, рука, рулетка, участок пола');
    return;
  }
  tools[s.tool].deactivate();
  cancelPreview();
  // рисовать можно только на плане — инструмент рисования возвращает в 2D
  // новый (ещё не поставленный) предмет живёт только в инструментах расстановки
  const keepDraft = id === 'furniture' || id === 'kitchen';
  useEditor.setState({
    tool: id,
    overlay: {},
    lengthInput: null,
    ...(id !== 'select' ? { viewMode: '2d' as const } : {}),
    ...(keepDraft ? {} : { furnitureDraft: null, draftPart: undefined }),
    ...(id !== 'kitchen' ? { kitchenBuild: null } : {}),
  });
  tools[id].activate();
}

/** Новый предмет поменяли в панели — обновить призрак под курсором. */
export function refreshFurniturePreview(): void {
  const t = useEditor.getState().tool;
  if (t === 'furniture') furniture.refresh();
  if (t === 'kitchen') refreshKitchenPreview();
}

/** Шаблон проёма поменяли в панели — обновить призрак под курсором. */
export function refreshOpeningPreview(): void {
  if (useEditor.getState().tool === 'opening') opening.recompute();
}

export function initTools(): void {
  tools[useEditor.getState().tool].activate();
}

export const TOOL_NAMES: Record<ToolId, string> = {
  select: 'Выбор',
  wall: 'Стена',
  rect: 'Комната',
  split: 'Разделить стену',
  parallel: 'Параллельная стена',
  splitRoom: 'Разделить комнату',
  surface: 'Выбор поверхности',
  marquee: 'Множественный выбор',
  calibrate: 'Калибровка',
  pan: 'Рука',
  opening: 'Проём',
  furniture: 'Мебель',
  kitchen: 'Кухня',
  measure: 'Рулетка',
  box: 'Короб',
  countertop: 'Столешница',
  point: 'Точки',
  route: 'Трасса (кабель/труба)',
  heat: 'Тёплый пол',
  floorArea: 'Участок пола',
  ceilingArea: 'Зона потолка',
  floorLevel: 'Перепад пола',
  ceilingLevel: 'Перепад потолка',
};
