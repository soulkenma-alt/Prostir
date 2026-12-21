import { Circle, Group, Line, Text } from 'react-konva';
import { MARK_MERGE_PX, warningMarks, type PlanWarning } from '../geometry/furniture/clearance';
import type { Id } from '../model/types';
import { COLORS, flat } from './style';
import { DimLine } from './DimLine';

const NOTE = '#d99a00';

/**
 * На плане — только критические проблемы: проблемная дверца / зона и участок прохода (не весь предмет).
 * Замечания — только в списке ⚠; выбранный в списке пункт (focus) показывается любой, ярче.
 * Треугольники (ТЗ v2 §14) — по warningMarks: критичные всегда, замечания — у выбранного; соседние сливаются в один с числом.
 * Клик (selectTool, hitMark) открывает пункт в списке ⚠.
 */
export function WarningsView({ warnings, scale, focus, selected }: { warnings: PlanWarning[]; scale: number; focus: string | null; selected?: Id[] }) {
  const marks = warningMarks(warnings, { focus, selected, merge: MARK_MERGE_PX / scale });
  return (
    <Group listening={false}>
      {warnings
        .filter((w) => w.level === 'critical' || w.key === focus)
        .map((w) => {
          const color = w.level === 'critical' ? COLORS.warn : NOTE;
          const on = w.key === focus;
          return (
            <Group key={w.key}>
              {w.polygon && (
                <Line
                  points={flat(w.polygon)}
                  closed
                  fill={w.level === 'critical' ? COLORS.warnFill : 'rgba(230, 160, 0, 0.14)'}
                  stroke={color}
                  strokeWidth={on ? 2.5 : 1}
                  dash={on ? undefined : [5, 3]}
                  strokeScaleEnabled={false}
                />
              )}
              {w.line && <DimLine from={w.line[0]} to={w.line[1]} text={`${Math.round(Math.hypot(w.line[1].x - w.line[0].x, w.line[1].y - w.line[0].y))}`} scale={scale} color={color} />}
            </Group>
          );
        })}
      {marks.map((m) => {
        const on = !!focus && m.keys.includes(focus);
        const r = (on ? 11 : 9) / scale;
        const color = m.level === 'critical' ? COLORS.warn : NOTE;
        return (
          <Group key={'mark-' + m.keys[0]} x={m.at.x} y={m.at.y}>
            <Line points={[0, -r, r * 0.95, r * 0.7, -r * 0.95, r * 0.7]} closed fill={color} stroke="#ffffff" strokeWidth={1.2} strokeScaleEnabled={false} />
            <Text text="!" x={-r} y={-r * 0.45} width={2 * r} align="center" fontSize={r * 1.05} fontStyle="bold" fill="#ffffff" />
            {m.keys.length > 1 && (
              <Group x={r * 0.95} y={-r * 0.55}>
                <Circle radius={r * 0.62} fill="#ffffff" stroke={color} strokeWidth={1} strokeScaleEnabled={false} />
                <Text text={String(m.keys.length)} x={-r} y={-r * 0.4} width={2 * r} align="center" fontSize={r * 0.85} fontStyle="bold" fill={color} />
              </Group>
            )}
          </Group>
        );
      })}
    </Group>
  );
}
