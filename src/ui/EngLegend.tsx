// «Обозначения» (22.12.2026): что за значки инженерии стоят на плане — тот же рисунок, название и сколько штук; щелчок — выбрать все такие.
import { Group, Layer, Stage } from 'react-konva';
import { isReturnPoint, RETURN_RING, SYSTEM_COLORS, SYSTEM_NAMES, systemLayer, type PointType } from '../model/engCatalog';
import { devicePorts } from '../geometry/eng/devicePorts';
import { pointLayer } from '../model/eng';
import { getActiveVariant } from '../model/factory';
import { bodyFrom, pointBody } from '../model/pointLook';
import { MODULE_SYMBOL, pointName, socketsOf } from '../model/socketBlock';
import { pointType } from '../model/engCatalog';
import type { EngPoint, EngSystem } from '../model/types';
import { BodyShape, PointSymbolShape } from '../render/EngView';
import { setSelection, useEditor } from '../store/editor';
import { Icon } from './icons';
import { DropMenu } from './Toolbar';

const W = 34;
const H = 24;

/** Значок точки, как на плане. */
export function PointIcon({ type }: { type: PointType }) {
  const color = SYSTEM_COLORS[type.system];
  const body = pointBody({ type: type.type });
  const r = 6;
  const free = ['lightCeiling', 'lightPendant', 'lightSpot', 'riser', 'floorDrain'].includes(type.symbol);
  const n = body ? 1 : Math.min(3, socketsOf({ type: type.type })?.length ?? 1);
  const ms = type.type === 'socketIP' ? null : socketsOf({ type: type.type });
  // прибор — уменьшенным габаритом
  const k = body ? Math.min(30 / body.w, 18 / body.d) : 1;
  return (
    <span className="point-icon" aria-hidden="true">
      <Stage width={W} height={H} listening={false}>
        {body ? (
          <Layer x={W / 2} y={H / 2 - (bodyFrom(body, true) + body.d / 2) * k} scaleX={k} scaleY={k}>
            <BodyShape body={body} symbol={type.symbol} hosted scale={k} color={color} />
          </Layer>
        ) : (
          <Layer x={W / 2} y={free ? H / 2 : 4}>
            {ms ? (
              ms.slice(0, 3).map((m, i) => (
                <Group key={i} x={(i - (n - 1) / 2) * 10.5}>
                  <PointSymbolShape symbol={m === 'blank' ? 'junction' : MODULE_SYMBOL[m].symbol} r={n > 1 ? 4.6 : r} color={color} fs={6} />
                </Group>
              ))
            ) : (
              <PointSymbolShape symbol={type.symbol} r={r} color={color} back={isReturnPoint(type.type)} tag={type.symbol === 'water' || type.symbol === 'riser' ? type.tag : undefined} fs={7} />
            )}
          </Layer>
        )}
      </Stage>
    </span>
  );
}

export function EngLegend() {
  const project = useEditor((s) => s.project);
  const v = getActiveVariant(project);
  const shown = (p: EngPoint) => project.layers[pointLayer(p)]?.visible !== false;
  const points = Object.values(v.points ?? {}).filter(shown);
  const routes = Object.values(v.routes ?? {}).filter((r) => !r.zone && project.layers[systemLayer(r.system)]?.visible !== false);
  if (!points.length && !routes.length) return null;
  const rows = new Map<string, EngPoint[]>();
  for (const p of points) rows.set(pointName(p), [...(rows.get(pointName(p)) ?? []), p]);
  const systems = [...new Set(routes.map((r) => r.system))] as EngSystem[];
  const back = routes.some((r) => r.line === 'return') || points.some((p) => isReturnPoint(p.type) || devicePorts(p).some((q) => q.key === 'return'));
  return (
    <DropMenu
      btnClass="corner-btn"
      className="legend-menu"
      alignRight
      title="Что за значки инженерии на плане"
      button={
        <>
          <Icon name="eng" size={16} /> <span className="hide-sm">Обозначения</span>
        </>
      }
    >
      {[...rows].map(([name, list]) => (
        <button key={name} className="legend-row" title="Выбрать все такие" onClick={() => setSelection({ kind: 'points', ids: list.map((p) => p.id) })}>
          {pointType(list[0].type) && <PointIcon type={pointType(list[0].type)!} />}
          <span>{name}</span>
          <b>{list.length}</b>
        </button>
      ))}
      {systems.map((s) => (
        <p key={s} className="legend-row">
          <span className="point-icon">
            <i style={{ background: SYSTEM_COLORS[s] }} />
          </span>
          <span>Трасса: {SYSTEM_NAMES[s].toLowerCase()}</span>
        </p>
      ))}
      {back && (
        <p className="legend-row">
          <span className="point-icon">
            <i style={{ background: `repeating-linear-gradient(90deg, ${SYSTEM_COLORS.heat} 0 6px, ${RETURN_RING} 6px 12px)` }} />
          </span>
          <span>Обратка: вода уходит от прибора — с синими кольцами</span>
        </p>
      )}
      <p className="muted small menu-note">
        h — высота от пола до {useEditor.getState().project.settings.heightFrom === 'top' ? 'верха' : 'низа'} прибора. Трасса сплошной линией — под потолком, пунктиром — в полу.
      </p>
    </DropMenu>
  );
}
