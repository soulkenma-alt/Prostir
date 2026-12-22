import { Fragment } from 'react';
import { Circle, Group, Line, Shape, Text } from 'react-konva';
import type { NamedRoom } from '../geometry/derived';
import { formatArea } from '../model/units';
import type { Point } from '../model/types';
import { rotateHandlePoint } from '../tools/handles';
import { placeLabel } from './labelPlacement';
import { COLORS, FONT } from './style';

interface FillProps {
  rooms: NamedRoom[];
  selectedKey: string | null;
  hoverKey: string | null;
}

/** Заливка комнат цветом по типу; выбранная — ярче с толстым синим контуром, под курсором — лёгкая подсветка. */
/** part: base — только заливка, highlight — только подсветка выбранной/наведённой (поверх отделки пола). */
export function RoomFills({ rooms, selectedKey, hoverKey, fill, part = 'all' }: FillProps & { fill?: string; part?: 'all' | 'base' | 'highlight' }) {
  return (
    <Group listening={false}>
      {rooms.map((r) => {
        const selected = r.key === selectedKey;
        const hover = !selected && r.key === hoverKey;
        const path = (ctx: import('konva/lib/Context').Context) => {
          ctx.beginPath();
          for (const poly of [r.contour, ...r.holes]) {
            poly.forEach((p, k) => (k === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
            ctx.closePath();
          }
        };
        return (
          <Group key={r.key}>
            {part !== 'highlight' && <Shape
              sceneFunc={(ctx, shape) => {
                path(ctx);
                ctx.fillStrokeShape(shape);
              }}
              fill={fill ?? r.color}
              perfectDrawEnabled={false}
            />}
            {part !== 'base' && (selected || hover) && (
              <Shape
                sceneFunc={(ctx, shape) => {
                  path(ctx);
                  ctx.fillStrokeShape(shape);
                }}
                fill={selected ? COLORS.selectedRoomFill : COLORS.hoverFill}
                stroke={selected ? COLORS.selection : COLORS.hover}
                strokeWidth={selected ? 3.5 : 1.5}
                strokeScaleEnabled={false}
                perfectDrawEnabled={false}
              />
            )}
          </Group>
        );
      })}
    </Group>
  );
}

interface LabelProps {
  rooms: NamedRoom[];
  scale: number;
  selectedKey: string | null;
  /** Мебель и короба — подпись их обходит. */
  obstacles: Point[][];
  /** Отображение: названия / площади (нет — показывать). */
  names?: boolean;
  areas?: boolean;
  /** Третья строка: уровни пола и потолка. */
  note?: (r: NamedRoom) => string;
  /** На экране: подпись, которая заметно шире комнаты, — только номер (полностью — у выбранной и при приближении). */
  compact?: boolean;
}

export function RoomLabels({ rooms, scale, selectedKey, obstacles, names = true, areas = true, note, compact }: LabelProps) {
  const fontSize = 13 / scale;
  if (!names && !areas && !note) return null;
  return (
    <Group listening={false}>
      {rooms.map((r) => {
        const xs = r.contour.map((p) => p.x);
        const roomW = Math.max(...xs) - Math.min(...xs);
        const full = names ? r.displayName : '';
        const tight = !!compact && r.key !== selectedKey && Math.max(full.length, 7) * fontSize * 0.6 > roomW;
        const title = tight ? (/^\S+?(?=\.\s)/.exec(full)?.[0] ?? '') : full;
        const area = areas && (!tight || formatArea(r.area).length * fontSize * 0.75 < roomW) ? formatArea(r.area) : '';
        const levels = tight ? '' : (note?.(r) ?? '');
        const chars = Math.max(title.length, area.length, levels.length);
        const w = Math.min(chars * fontSize * 0.6, 320 / scale);
        const h = fontSize * (levels ? 3.85 : 2.6);
        // комната с зонами: название — в большей зоне (не на границе зон)
        const big = r.zones.length ? r.zones.reduce((a, b) => (b.area > a.area ? b : a)) : null;
        const at = big ? placeLabel(big.contour, big.holes, big.labelPoint, w, h, obstacles) : placeLabel(r.contour, r.holes, r.labelPoint, w, h, obstacles);
        const selected = r.key === selectedKey;
        const boxW = 320 / scale;
        // зоны: подпись мельче, курсивом; рядом с названием комнаты — сдвигается под него
        const zf = 11 / scale;
        const zones = r.zones.map((z) => {
          const zt = [names ? z.name : '', areas ? formatArea(z.area) : ''].filter(Boolean).join('\n');
          const zw = Math.min(Math.max(z.name.length, 8) * zf * 0.6, 260 / scale);
          const zh = zf * 2.6;
          const p = placeLabel(z.contour, z.holes, z.labelPoint, zw, zh, obstacles);
          const q = Math.abs(p.x - at.x) < (w + zw) / 2 && Math.abs(p.y - at.y) < (h + zh) / 2 ? { x: p.x, y: at.y + h / 2 + zh / 2 + 2 / scale } : p;
          return (
            <Text
              key={`z-${z.key}`}
              x={q.x - 130 / scale}
              y={q.y - zf * 1.25}
              width={260 / scale}
              align="center"
              text={zt}
              fontSize={zf}
              lineHeight={1.25}
              fontFamily={FONT}
              fill={COLORS.roomText}
              fontStyle="italic"
              opacity={0.85}
            />
          );
        });
        return (
          <Fragment key={r.key}>
          {zones}
          <Text
            key={r.key}
            x={at.x - boxW / 2}
            y={at.y - fontSize * 1.25}
            width={boxW}
            align="center"
            text={[title, area, levels].filter(Boolean).join('\n')}
            fontSize={fontSize}
            lineHeight={1.25}
            fontFamily={FONT}
            fill={selected ? COLORS.selection : COLORS.roomText}
            fontStyle={selected ? 'bold' : '600'}
          />
          </Fragment>
        );
      })}
    </Group>
  );
}

/** Ручка поворота выбранной комнаты. */
export function RotateHandle({ center, scale, active, handle }: { center: Point; scale: number; active: boolean; handle?: Point }) {
  const h = handle ?? rotateHandlePoint(center, scale);
  const r = 11 / scale;
  return (
    <Group listening={false}>
      <Line points={handle ? [center.x, center.y, h.x, h.y + r] : [center.x, center.y - 22 / scale, h.x, h.y + r]} stroke={COLORS.selection} strokeWidth={1} dash={[3, 3]} strokeScaleEnabled={false} />
      <Circle x={h.x} y={h.y} radius={r} fill={active ? COLORS.selection : '#ffffff'} stroke={COLORS.selection} strokeWidth={2} strokeScaleEnabled={false} />
      <Text
        x={h.x - r}
        y={h.y - r}
        width={2 * r}
        height={2 * r}
        align="center"
        verticalAlign="middle"
        text="⟳"
        fontSize={14 / scale}
        fontFamily={FONT}
        fill={active ? '#ffffff' : COLORS.selection}
      />
    </Group>
  );
}
