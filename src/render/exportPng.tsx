// Экспорт плана в PNG: отдельная невидимая сцена Konva в нужном масштабе (без сетки, выделения и подсказок).
import { isPlumbingItem } from './exportPresets';
import Konva from 'konva';
import { createRoot } from 'react-dom/client';
import { Group, Image as KImage, Layer, Rect, Stage } from 'react-konva';
import { boxPolygon } from '../geometry/walls/boxes';
import { getDerived, type Derived } from '../geometry/derived';
import { footprint } from '../geometry/furniture/furniture';
import { getActiveVariant } from '../model/factory';
import { visibleVariant } from '../model/userLayers';
import type { Point, Project } from '../model/types';
import { BoxDims, BoxesView } from './BoxesView';
import { CountertopsView } from './CountertopsView';
import { DimensionsView } from './DimensionsView';
import { EngView } from './EngView';
import { HeatView } from './HeatView';
import { FinishView } from './FinishView';
import { FurnitureView } from './FurnitureView';
import { OpeningDims } from './OpeningDims';
import { OpeningsView } from './OpeningsView';
import { LevelsView } from './LevelsView';
import { roomLevelText } from '../geometry/walls/levels';
import { RoomFills, RoomLabels } from './RoomsView';
import { WallsView } from './WallsView';

export interface PngOptions {
  /** scale — по масштабу и DPI; width — по ширине картинки в пикселях. */
  mode: 'scale' | 'width';
  /** Знаменатель масштаба: 50 → 1:50. */
  scaleDen: number;
  dpi: number;
  widthPx: number;
  /** Что попадает в картинку. */
  layers: ExportLayers;
  /** Комнаты цветные (по типу) или белые. */
  roomColors: 'color' | 'white';
  /** Чёрно-белая картинка. */
  grayscale: boolean;
  background: 'white' | 'transparent';
  /** Мебель бледно: вся (набор «Электрика») или кроме сантехники (набор «Сантехника»). Нет — как есть. */
  fade?: 'all' | 'nonPlumbing';
}

export interface ExportLayers {
  underlay: boolean;
  walls: boolean;
  roomFill: boolean;
  roomLabels: boolean;
  furniture: boolean;
  countertops: boolean;
  electric: boolean;
  plumbing: boolean;
  heating: boolean;
  radiators: boolean;
  vent: boolean;
  finish: boolean;
  /** Размеры комнат: длины стен. */
  dimensions: boolean;
  /** Привязки проёмов, коробов, столешниц и точек (14.12.2026 — отдельно от размеров комнат). */
  ties: boolean;
}

export const EXPORT_LAYER_NAMES: Record<keyof ExportLayers, string> = {
  walls: 'Стены, двери, окна, короба',
  roomFill: 'Заливка комнат',
  roomLabels: 'Названия и площади комнат',
  furniture: 'Мебель',
  countertops: 'Столешницы',
  electric: 'Электрика',
  plumbing: 'Сантехника',
  heating: 'Тёплый пол',
  radiators: 'Отопление (радиаторы, конвекторы)',
  vent: 'Вентиляция, кондиционер',
  finish: 'Отделка пола (покрытия, перепады)',
  dimensions: 'Размеры комнат (стены)',
  ties: 'Привязки проёмов, коробов, столешниц и точек',
  underlay: 'Подложка (картинка плана)',
};

/** Слои по умолчанию — как сейчас видно на плане. */
export function defaultExportLayers(project: Project): ExportLayers {
  const l = project.layers;
  return {
    underlay: false,
    walls: l.walls.visible,
    roomFill: l.rooms.visible,
    roomLabels: l.rooms.visible,
    furniture: l.furniture.visible,
    countertops: l.furniture.visible,
    electric: l.electric.visible,
    plumbing: l.plumbing.visible,
    heating: l.heating.visible,
    radiators: l.radiators?.visible !== false,
    vent: l.vent?.visible !== false,
    finish: !!l.finish?.visible,
    dimensions: l.dimensions.visible,
    ties: l.dimensions.visible,
  };
}

/** Самая большая сторона, которую надёжно рисует браузер. */
export const MAX_SIDE = 16000;

/** Границы плана (стены, мебель, короба) с полем под размеры, мм. */
export function planBounds(project: Project, dims: boolean, withUnderlay = false): { minX: number; minY: number; maxX: number; maxY: number } | null {
  const v = getActiveVariant(project);
  const d = getDerived(v);
  const pts: Point[] = [];
  for (const w of d.geom.walls.values()) pts.push(...w.polygon);
  for (const f of Object.values(v.furniture)) pts.push(...footprint(f));
  for (const b of Object.values(v.boxes)) pts.push(...boxPolygon(b));
  for (const c of Object.values(v.countertops ?? {})) pts.push(...c.points);
  const u = project.underlay;
  if (withUnderlay && u) pts.push({ x: u.x, y: u.y }, { x: u.x + u.widthPx * u.scale, y: u.y + u.heightPx * u.scale });
  if (!pts.length) return null;
  const m = dims ? 900 : 300;
  return {
    minX: Math.min(...pts.map((p) => p.x)) - m,
    minY: Math.min(...pts.map((p) => p.y)) - m,
    maxX: Math.max(...pts.map((p) => p.x)) + m,
    maxY: Math.max(...pts.map((p) => p.y)) + m,
  };
}

/**
 * Пикселей на мм и «плотность» (pixelRatio): подписи и линии рисуются в css-пикселях и
 * умножаются на плотность — на бумаге при 300 dpi текст как на экране, независимо от масштаба.
 */
export function exportMetrics(project: Project, o: PngOptions) {
  const b = planBounds(project, o.layers.dimensions, o.layers.underlay);
  if (!b) return null;
  const wMm = b.maxX - b.minX;
  const hMm = b.maxY - b.minY;
  const pxPerMm = o.mode === 'scale' ? o.dpi / 25.4 / o.scaleDen : o.widthPx / wMm;
  const ratio = o.mode === 'scale' ? o.dpi / 96 : Math.max(1, o.widthPx / 1600);
  return { bounds: b, pxPerMm, ratio, width: Math.round(wMm * pxPerMm), height: Math.round(hMm * pxPerMm) };
}

function Scene({ project, derived, scale, o, underlay }: { project: Project; derived: Derived; scale: number; o: PngOptions; underlay: HTMLImageElement | null }) {
  const v = visibleVariant(getActiveVariant(project), project);
  const { settings } = project;
  const L = o.layers;
  const dims = L.dimensions;
  const ties = L.ties;
  const u = project.underlay;
  const openings = Object.values(v.openings);
  const furniture = Object.values(v.furniture);
  const boxes = Object.values(v.boxes);
  const none = new Set<string>();
  const labelObstacles = [
    ...furniture.filter((f) => f.elevation < 300).map((f) => footprint(f)),
    ...boxes.map((b) => boxPolygon(b)),
    ...[...derived.geom.walls.values()].filter((g) => g.wall.demolish).map((g) => g.polygon),
  ];
  return (
    <>
      {L.underlay && u && underlay && (
        <KImage image={underlay} x={u.x} y={u.y} width={u.widthPx * u.scale} height={u.heightPx * u.scale} opacity={u.opacity} />
      )}
      {L.roomFill && <RoomFills rooms={derived.rooms} selectedKey={null} hoverKey={null} fill={o.roomColors === 'white' ? '#ffffff' : undefined} />}
      {L.walls && <WallsView variant={v} geom={derived.geom} scale={scale} selectedWalls={[]} selectedNode={null} hoverWall={null} cutZ={project.settings.planCutHeight} />}
      {L.walls && <OpeningsView openings={openings} geom={derived.geom} roomSides={derived.roomSides} selectedId={null} cutZ={project.settings.planCutHeight} />}
      {L.walls && <BoxesView boxes={boxes} scale={scale} selectedIds={none} hoverId={null} />}
      {L.finish && <FinishView variant={v} project={project} scale={scale} focusId={null} />}
      {L.heating && <HeatView variant={v} scale={scale} selectedId={null} />}
      {L.furniture && (() => {
        const strong = o.fade === 'all' ? [] : o.fade === 'nonPlumbing' ? furniture.filter(isPlumbingItem) : furniture;
        const faded = furniture.filter((f) => !strong.includes(f));
        return (
          <>
            {faded.length > 0 && (
              <Group opacity={0.3}>
                <FurnitureView items={faded} scale={scale} selectedIds={none} hoverId={null} showOpening={false} />
              </Group>
            )}
            {strong.length > 0 && <FurnitureView items={strong} scale={scale} selectedIds={none} hoverId={null} showOpening={settings.showFurnitureOpening} />}
          </>
        );
      })()}
      {L.countertops && (
        <Group opacity={o.fade ? 0.3 : 1}>
          <CountertopsView items={Object.values(v.countertops ?? {})} scale={scale} selectedId={null} dims={ties} unit={settings.unit} marks={false} />
        </Group>
      )}
      {(L.electric || L.plumbing || L.radiators || L.vent) && (
        <EngView
          variant={v}
          scale={scale}
          layers={{ electric: { visible: L.electric }, plumbing: { visible: L.plumbing }, radiators: { visible: L.radiators }, vent: { visible: L.vent } }}
          settings={settings}
          tieDims={ties}
        />
      )}
      {dims && <DimensionsView boxes={boxes} derived={derived} scale={scale} unit={settings.unit} showOuter={settings.showOuterDimensions} />}
      {ties && L.walls && <BoxDims boxes={boxes} scale={scale} unit={settings.unit} />}
      {ties && L.walls && <OpeningDims openings={openings} derived={derived} scale={scale} unit={settings.unit} />}
      {L.roomLabels && settings.showLevels !== false && <LevelsView variant={v} scale={scale} />}
      {L.roomLabels && <RoomLabels rooms={derived.rooms} scale={scale} selectedKey={null} obstacles={labelObstacles} note={settings.showLevels === false ? undefined : (r) => roomLevelText(v, r)} />}
    </>
  );
}

/** Нарисовать план в PNG. */
export async function renderPng(project: Project, o: PngOptions): Promise<Blob> {
  const m = exportMetrics(project, o);
  if (!m) throw new Error('План пуст');
  if (m.width > MAX_SIDE || m.height > MAX_SIDE) throw new Error(`Слишком большая картинка: ${m.width}×${m.height} px (до ${MAX_SIDE})`);
  const s = m.pxPerMm / m.ratio;
  const w = m.width / m.ratio;
  const h = m.height / m.ratio;
  const derived = getDerived(getActiveVariant(project), project.settings.roomSort);
  const underlay = o.layers.underlay && project.underlay ? await loadImage(project.underlay.dataUrl) : null;
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-100000px;top:0;pointer-events:none;';
  document.body.appendChild(host);
  const root = createRoot(host);
  try {
    const stage = await new Promise<Konva.Stage>((resolve) => {
      root.render(
        <Stage
          width={w}
          height={h}
          ref={(st) => {
            if (st) requestAnimationFrame(() => resolve(st));
          }}
        >
          <Layer>
            {o.background === 'white' && <Rect x={0} y={0} width={w} height={h} fill="#ffffff" />}
            <Group x={-m.bounds.minX * s} y={-m.bounds.minY * s} scaleX={s} scaleY={s}>
              <Scene project={project} derived={derived} scale={s} o={o} underlay={underlay} />
            </Group>
          </Layer>
        </Stage>,
      );
    });
    await new Promise((r) => setTimeout(r, 30));
    stage.draw();
    const canvas = stage.toCanvas({ pixelRatio: m.ratio });
    if (o.grayscale) toGray(canvas);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('Не удалось нарисовать картинку');
    return blob;
  } finally {
    root.unmount();
    host.remove();
  }
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const i = new window.Image();
    i.onload = () => resolve(i);
    i.onerror = () => resolve(null);
    i.src = src;
  });
}

/** Перевести картинку в оттенки серого (прозрачность сохраняется). */
function toGray(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const y = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
    d[i] = d[i + 1] = d[i + 2] = y;
  }
  ctx.putImageData(img, 0, 0);
}

export { EXPORT_PRESETS, presetOptions, isPlumbingItem, type ExportPreset } from './exportPresets';
