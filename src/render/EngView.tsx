import { Fragment } from 'react';
import { Circle, Group, Line, Rect, Text } from 'react-konva';
import { pointTieDims, routeLength } from '../geometry/eng/eng';
import { add, angleOf, midpoint, normalize, sub } from '../geometry/vec';
import { pointType, SYSTEM_COLORS, systemLayer, type PointSymbol } from '../model/engCatalog';
import { pointLayer, pointPos, pointSystem, routePath, routePoints } from '../model/eng';
import { switchKeys } from '../model/lightSwitch';
import { drainProfile } from '../geometry/eng/drainSlope';
import { formatLength } from '../model/units';
import type { EngPoint, EngRoute, Id, LayerId, LengthUnit, ProjectSettings, Variant } from '../model/types';
import { COLORS, FONT, flat, readableAngleDeg } from './style';

interface Props {
  variant: Variant;
  scale: number;
  layers: Record<LayerId, { visible: boolean }> | Partial<Record<LayerId, { visible: boolean }>>;
  settings: ProjectSettings;
  selectedPoints?: Set<Id>;
  selectedRoute?: Id | null;
  selectedVertex?: number;
  selectedSegment?: number;
  hoverId?: Id | null;
  /** Привязки к углам у всех точек (иначе только у выбранных). */
  tieDims?: boolean;
  /** Подписи длин трасс. */
  routeLabels?: boolean;
}

/** Инженерия на плане: трассы (под точками), условные обозначения точек, высоты и привязки к углам. */
export function EngView({ variant, scale, layers, settings, selectedPoints, selectedRoute, selectedVertex, selectedSegment, hoverId, tieDims, routeLabels = true }: Props) {
  const visible = (l: LayerId) => layers[l]?.visible !== false;
  const routes = Object.values(variant.routes ?? {}).filter((r) => visible(systemLayer(r.system)));
  const points = Object.values(variant.points ?? {}).filter((p) => visible(pointLayer(p)));
  return (
    <Group listening={false}>
      {routes.map((r) => (
        <RouteShape
          key={r.id}
          v={variant}
          r={r}
          scale={scale}
          settings={settings}
          selected={r.id === selectedRoute}
          hover={r.id === hoverId}
          vertex={r.id === selectedRoute ? selectedVertex : undefined}
          segment={r.id === selectedRoute ? selectedSegment : undefined}
          label={routeLabels}
        />
      ))}
      <LightLinks v={variant} selected={selectedPoints} scale={scale} />
      {points.map((p) => (
        <PointShape
          key={p.id}
          v={variant}
          p={p}
          scale={scale}
          unit={settings.unit}
          selected={!!selectedPoints?.has(p.id)}
          hover={p.id === hoverId}
          tie={!!tieDims || !!selectedPoints?.has(p.id)}
        />
      ))}
    </Group>
  );
}

function RouteShape({
  v,
  r,
  scale,
  settings,
  selected,
  hover,
  vertex,
  segment,
  label,
}: {
  v: Variant;
  r: EngRoute;
  scale: number;
  settings: ProjectSettings;
  selected: boolean;
  hover: boolean;
  vertex?: number;
  segment?: number;
  label: boolean;
}) {
  const pts = routePoints(v, r);
  const path = flat(routePath(v, r));
  const group = r.groupId ? v.groups[r.groupId] : undefined;
  const color = group?.color ?? SYSTEM_COLORS[r.system];
  const dash = r.level === 'floor' ? [10, 5] : r.level === 'custom' ? [3, 3] : undefined;
  const L = routeLength(v, r, settings);
  const dp = r.system === 'drain' ? drainProfile(v, r, settings) : null;
  const slope = dp ? (Math.round(dp.slope * 10) / 10).toString().replace('.', ',') : '';
  // подпись — у самого длинного участка
  let li = 0;
  let lm = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const d = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
    if (d > lm) {
      lm = d;
      li = i;
    }
  }
  const fs = 9 / scale;
  const text = r.zone
    ? `${r.label ?? 'Тёплый пол'} ${(Math.round(((L.area ?? 0) / 1e6) * 100) / 100).toString().replace('.', ',')} м²`
    : `${group ? group.name + ': ' : r.label ? r.label + ': ' : ''}${(Math.round(L.total / 100) / 10).toString().replace('.', ',')} м${slope ? ` · уклон ${slope} %` : ''}`;
  return (
    <Group>
      {(selected || hover) && (
        <Line points={path} closed={r.closed} stroke={selected ? COLORS.selection : COLORS.hover} strokeWidth={6} opacity={0.35} strokeScaleEnabled={false} lineJoin="round" />
      )}
      <Line
        points={path}
        closed={r.closed}
        stroke={color}
        fill={r.zone ? 'rgba(226, 96, 42, 0.12)' : undefined}
        strokeWidth={1.6}
        dash={dash}
        strokeScaleEnabled={false}
        lineJoin="round"
      />
      {label && pts.length >= 2 && lm * scale > 40 && (
        <Text
          x={midpoint(pts[li], pts[li + 1]).x}
          y={midpoint(pts[li], pts[li + 1]).y}
          width={160 / scale}
          offsetX={80 / scale}
          offsetY={fs * 1.4}
          align="center"
          rotation={readableAngleDeg(angleOf(sub(pts[li + 1], pts[li])))}
          text={text}
          fontSize={fs}
          fontFamily={FONT}
          fill={color}
        />
      )}
      {selected && segment !== undefined && pts[segment] && pts[(segment + 1) % pts.length] && (
        <Line points={flat([pts[segment], pts[(segment + 1) % pts.length]])} stroke={COLORS.selection} strokeWidth={4} strokeScaleEnabled={false} />
      )}
      {selected &&
        r.shape !== 'curve' &&
        pts.map((q, i) => {
          // длины участков у выбранной трассы
          const j = i + 1 < pts.length ? i + 1 : r.closed ? 0 : -1;
          if (j < 0) return null;
          const d = Math.hypot(pts[j].x - q.x, pts[j].y - q.y);
          if (d * scale < 50) return null;
          const c = midpoint(q, pts[j]);
          return (
            <Text
              key={`d${i}`}
              x={c.x}
              y={c.y}
              width={80 / scale}
              offsetX={40 / scale}
              offsetY={-fs * 0.6}
              align="center"
              rotation={readableAngleDeg(angleOf(sub(pts[j], q)))}
              text={formatLength(d, settings.unit)}
              fontSize={fs}
              fontFamily={FONT}
              fill={COLORS.selection}
            />
          );
        })}
      {selected &&
        pts.map((q, i) => {
          const s = (vertex === i ? 9 : 7) / scale;
          return (
            <Rect key={i} x={q.x - s / 2} y={q.y - s / 2} width={s} height={s} fill={vertex === i ? COLORS.selection : '#fff'} stroke={COLORS.selection} strokeWidth={1.2} strokeScaleEnabled={false} />
          );
        })}
    </Group>
  );
}

/** Связи «выключатель → светильники» у выбранного выключателя или светильника: пунктир. */
function LightLinks({ v, selected, scale }: { v: Variant; selected?: Set<Id>; scale: number }) {
  if (!selected?.size) return null;
  const pairs: [EngPoint, EngPoint, number][] = [];
  for (const p of Object.values(v.points ?? {})) {
    for (const c of p.control ?? []) {
      const sw = v.points[c.switchId];
      if (sw && (selected.has(p.id) || selected.has(sw.id))) pairs.push([sw, p, c.key]);
    }
  }
  if (!pairs.length) return null;
  return (
    <Group>
      {pairs.map(([sw, l, key]) => {
        const a = pointPos(v, sw);
        const b = pointPos(v, l);
        return (
          <Group key={`${sw.id}-${l.id}`}>
            <Line points={[a.x, a.y, b.x, b.y]} stroke={SYSTEM_COLORS.light} strokeWidth={1.4} dash={[6 / scale, 4 / scale]} strokeScaleEnabled={false} opacity={0.9} />
            {key > 1 || (v.points[sw.id] && switchKeys(sw) > 1) ? <Text x={(a.x + b.x) / 2 + 4 / scale} y={(a.y + b.y) / 2} text={`клавиша ${key}`} fontSize={8 / scale} fontFamily={FONT} fill={SYSTEM_COLORS.light} /> : null}
          </Group>
        );
      })}
    </Group>
  );
}

function PointShape({ v, p, scale, unit, selected, hover, tie }: { v: Variant; p: EngPoint; scale: number; unit: LengthUnit; selected: boolean; hover: boolean; tie: boolean }) {
  const pos = pointPos(v, p);
  const t = pointType(p.type);
  const sys = pointSystem(p);
  const group = p.groupId ? v.groups[p.groupId] : undefined;
  const color = selected ? COLORS.selection : (group?.color ?? SYSTEM_COLORS[sys]);
  const r = 7 / scale;
  const fs = 8 / scale;
  const td = tie ? pointTieDims(v, p) : null;
  return (
    <Group>
      <Group x={pos.x} y={pos.y} rotation={pos.rotation}>
        {(selected || hover) && <Circle x={0} y={r} radius={r * 1.9} fill={selected ? COLORS.selectionFill : COLORS.hoverFill} />}
        <PointSymbolShape symbol={t?.symbol ?? 'output'} r={r} color={color} tag={p.label && t?.symbol === 'output' ? undefined : t?.tag} fs={fs} />
      </Group>
      {/* высота от пола */}
      <Text x={pos.x + r * 1.3} y={pos.y + r * 1.3} text={`${Math.round(p.height)}`} fontSize={fs} fontFamily={FONT} fill={color} />
      {p.label && <Text x={pos.x + r * 1.3} y={pos.y + r * 1.3 + fs * 1.15} text={p.label} fontSize={fs} fontFamily={FONT} fill={COLORS.dimText} />}
      {td && <TieDim td={td} scale={scale} unit={unit} color={color} />}
    </Group>
  );
}

/** Привязка к ближнему углу (размерная линия вдоль грани стены). */
function TieDim({ td, scale, unit, color }: { td: NonNullable<ReturnType<typeof pointTieDims>>; scale: number; unit: LengthUnit; color: string }) {
  const [d, from] = td.toStart <= td.toEnd ? [td.toStart, td.a] : [td.toEnd, td.b];
  if (d < 1) return null;
  const fs = 8 / scale;
  const m = midpoint(from, td.at);
  const tick = 3 / scale;
  const u = normalize(sub(td.at, from));
  const nn = { x: -u.y * tick, y: u.x * tick };
  return (
    <Fragment>
      <Line points={flat([from, td.at])} stroke={color} strokeWidth={0.7} dash={[4, 3]} strokeScaleEnabled={false} />
      <Line points={flat([add(from, nn), sub(from, nn)])} stroke={color} strokeWidth={0.8} strokeScaleEnabled={false} />
      <Text
        x={m.x}
        y={m.y}
        width={60 / scale}
        offsetX={30 / scale}
        offsetY={fs * 1.2}
        align="center"
        rotation={readableAngleDeg(angleOf(u))}
        text={formatLength(d, unit)}
        fontSize={fs}
        fontFamily={FONT}
        fill={color}
      />
    </Fragment>
  );
}

/**
 * Условные обозначения в локальных осях точки: стена — по y = 0, комната — в сторону +y.
 * r — «радиус» значка (постоянный на экране).
 */
export function PointSymbolShape({ symbol, r, color, tag, fs }: { symbol: PointSymbol; r: number; color: string; tag?: string; fs: number }) {
  const sw = 1.3;
  const L = (pts: number[], extra: Record<string, unknown> = {}) => <Line points={pts} stroke={color} strokeWidth={sw} strokeScaleEnabled={false} {...extra} />;
  const T = (text: string, y = r, size = fs) => (
    <Text x={-r * 2} y={y - size / 2} width={r * 4} align="center" text={text} fontSize={size} fontFamily={FONT} fill={color} fontStyle="bold" />
  );
  const semi = (fill?: string) => {
    // полукруг, обращённый в комнату, диаметр — у стены
    const pts: number[] = [];
    for (let i = 0; i <= 12; i++) {
      const a = (Math.PI * i) / 12;
      pts.push(-Math.cos(a) * r, Math.sin(a) * r);
    }
    return <Line points={pts} closed={!!fill} fill={fill} stroke={color} strokeWidth={sw} strokeScaleEnabled={false} />;
  };
  switch (symbol) {
    case 'socket':
    case 'socketIP':
      return (
        <>
          {semi(symbol === 'socketIP' ? color : '#ffffff')}
          {L([0, r, 0, r * 1.8])}
          {L([-r * 0.45, r * 1.8, r * 0.45, r * 1.8])}
        </>
      );
    case 'socketDouble':
      return (
        <>
          {semi('#ffffff')}
          {L([-r * 0.35, r * 0.95, -r * 0.35, r * 1.8])}
          {L([r * 0.35, r * 0.95, r * 0.35, r * 1.8])}
          {L([-r * 0.7, r * 1.8, r * 0.7, r * 1.8])}
        </>
      );
    case 'socketPower':
      return (
        <>
          {semi(color)}
          {L([-r * 0.5, r * 0.85, -r * 0.5, r * 1.8])}
          {L([0, r, 0, r * 1.8])}
          {L([r * 0.5, r * 0.85, r * 0.5, r * 1.8])}
        </>
      );
    case 'lowSocket':
      return (
        <>
          {semi('#ffffff')}
          {L([0, r, 0, r * 1.5])}
          {tag && T(tag, r * 2.1)}
        </>
      );
    case 'switch1':
    case 'switch2':
    case 'switchPass':
    case 'dimmer': {
      const c = r * 0.55;
      return (
        <>
          <Circle x={0} y={c} radius={c} fill="#ffffff" stroke={color} strokeWidth={sw} strokeScaleEnabled={false} />
          {L([c * 0.7, c * 1.7, r * 1.4, r * 2.0])}
          {L([r * 1.4, r * 2.0, r * 1.7, r * 1.6])}
          {symbol === 'switch2' && L([c * 0.2, c * 1.9, r * 0.6, r * 2.4])}
          {symbol === 'switch2' && L([r * 0.6, r * 2.4, r * 0.95, r * 2.05])}
          {symbol === 'switchPass' && L([-c * 0.7, c * 1.7, -r * 1.4, r * 2.0])}
          {symbol === 'switchPass' && L([-r * 1.4, r * 2.0, -r * 1.7, r * 1.6])}
          {symbol === 'dimmer' && L([-c * 0.6, c * 1.6, c * 0.6, c * 0.4])}
        </>
      );
    }
    case 'lightCeiling':
    case 'lightPendant': {
      const k = r * 0.7;
      return (
        <>
          <Circle x={0} y={0} radius={r} fill="#ffffff" stroke={color} strokeWidth={sw} strokeScaleEnabled={false} />
          {L([-k, -k, k, k])}
          {L([-k, k, k, -k])}
          {symbol === 'lightPendant' && <Circle x={0} y={0} radius={r * 0.25} fill={color} />}
        </>
      );
    }
    case 'lightSpot':
      return (
        <>
          <Circle x={0} y={0} radius={r * 0.6} fill="#ffffff" stroke={color} strokeWidth={sw} strokeScaleEnabled={false} />
          <Circle x={0} y={0} radius={r * 0.22} fill={color} />
        </>
      );
    case 'lightWall': {
      const k = r * 0.55;
      return (
        <>
          {semi('#ffffff')}
          {L([-k, r * 0.15, k, r * 0.8])}
          {L([-k, r * 0.8, k, r * 0.15])}
        </>
      );
    }
    case 'output':
      return (
        <>
          <Circle x={0} y={r} radius={r * 0.75} fill="#ffffff" stroke={color} strokeWidth={sw} strokeScaleEnabled={false} />
          <Circle x={0} y={r} radius={r * 0.22} fill={color} />
          {L([0, 0, 0, r * 0.25])}
          {tag && T(tag, r * 2.4)}
        </>
      );
    case 'panel':
      return (
        <>
          <Rect x={-r * 1.5} y={0} width={r * 3} height={r * 1.4} fill="#ffffff" stroke={color} strokeWidth={sw} strokeScaleEnabled={false} />
          <Line points={[-r * 1.5, r * 1.4, r * 1.5, 0, r * 1.5, r * 1.4]} closed fill={color} />
        </>
      );
    case 'lvPanel':
      return (
        <>
          <Rect x={-r * 1.5} y={0} width={r * 3} height={r * 1.4} fill="#ffffff" stroke={color} strokeWidth={sw} strokeScaleEnabled={false} />
          {T('СЩ', r * 0.7, fs * 0.9)}
        </>
      );
    case 'junction':
      return <Circle x={0} y={r * 0.6} radius={r * 0.45} fill={color} />;
    case 'thermostat':
      return (
        <>
          <Rect x={-r * 0.8} y={0} width={r * 1.6} height={r * 1.6} fill="#ffffff" stroke={color} strokeWidth={sw} strokeScaleEnabled={false} />
          {T('t°', r * 0.8)}
        </>
      );
    case 'ac':
      return (
        <>
          <Rect x={-r * 2} y={0} width={r * 4} height={r} fill="#ffffff" stroke={color} strokeWidth={sw} strokeScaleEnabled={false} />
          {T('К', r * 0.5, fs * 0.9)}
        </>
      );
    case 'fan':
      return (
        <>
          <Circle x={0} y={r} radius={r} fill="#ffffff" stroke={color} strokeWidth={sw} strokeScaleEnabled={false} />
          {[0, 120, 240].map((a) => {
            const ra = (a * Math.PI) / 180;
            return <Fragment key={a}>{L([0, r, Math.cos(ra) * r * 0.8, r + Math.sin(ra) * r * 0.8])}</Fragment>;
          })}
        </>
      );
    case 'water':
      return (
        <>
          <Circle x={0} y={r} radius={r} fill="#ffffff" stroke={color} strokeWidth={sw} strokeScaleEnabled={false} />
          {tag && T(tag, r, fs * 0.85)}
        </>
      );
    case 'riser':
      return (
        <>
          <Circle x={0} y={0} radius={r * 1.3} fill="#ffffff" stroke={color} strokeWidth={sw} strokeScaleEnabled={false} />
          <Circle x={0} y={0} radius={r * 0.95} stroke={color} strokeWidth={sw} strokeScaleEnabled={false} />
          {T(tag ? `Ст ${tag}` : 'Ст', 0, fs * 0.7)}
        </>
      );
    case 'floorDrain':
      return (
        <>
          <Rect x={-r} y={-r} width={r * 2} height={r * 2} fill="#ffffff" stroke={color} strokeWidth={sw} strokeScaleEnabled={false} />
          {L([-r, -r, r, r])}
          {L([-r, r, r, -r])}
        </>
      );
    case 'meter':
      return (
        <>
          <Rect x={-r * 1.1} y={0} width={r * 2.2} height={r * 1.4} fill="#ffffff" stroke={color} strokeWidth={sw} strokeScaleEnabled={false} />
          {T('СЧ', r * 0.7, fs * 0.85)}
        </>
      );
    case 'manifold':
      return (
        <>
          <Rect x={-r * 2} y={0} width={r * 4} height={r * 0.8} fill="#ffffff" stroke={color} strokeWidth={sw} strokeScaleEnabled={false} />
          {[-1.2, -0.4, 0.4, 1.2].map((k) => (
            <Fragment key={k}>{L([k * r, r * 0.8, k * r, r * 1.5])}</Fragment>
          ))}
        </>
      );
    case 'boiler':
      return (
        <>
          <Circle x={0} y={r * 1.6} radius={r * 1.6} fill="#ffffff" stroke={color} strokeWidth={sw} strokeScaleEnabled={false} />
          {T('Б', r * 1.6)}
        </>
      );
    case 'filter':
      return (
        <>
          <Line points={[0, 0, r, r, 0, r * 2, -r, r]} closed fill="#ffffff" stroke={color} strokeWidth={sw} strokeScaleEnabled={false} />
          {T('Ф', r, fs * 0.8)}
        </>
      );
    case 'valve':
      return <Line points={[-r, r * 0.4, r, r * 1.6, r, r * 0.4, -r, r * 1.6]} closed fill={color} stroke={color} strokeWidth={sw} strokeScaleEnabled={false} />;
    case 'towelRail': {
      const pts: number[] = [];
      for (let i = 0; i <= 6; i++) pts.push(-r * 1.5 + (i * r * 3) / 6, i % 2 ? r * 1.4 : r * 0.4);
      return L(pts);
    }
    // отопление: радиатор — прямоугольник с секциями, конвектор — с волной (ГОСТ 21.205: прибор вдоль стены)
    case 'radiator':
      return (
        <>
          <Rect x={-r * 2} y={0} width={r * 4} height={r * 1.2} fill="#ffffff" stroke={color} strokeWidth={sw} strokeScaleEnabled={false} />
          {[-1, 0, 1].map((k) => (
            <Fragment key={k}>{L([k * r, 0, k * r, r * 1.2])}</Fragment>
          ))}
        </>
      );
    case 'convector': {
      const pts: number[] = [];
      for (let i = 0; i <= 8; i++) pts.push(-r * 1.8 + (i * r * 3.6) / 8, i % 2 ? r * 0.9 : r * 0.3);
      return (
        <>
          <Rect x={-r * 2} y={0} width={r * 4} height={r * 1.2} fill="#ffffff" stroke={color} strokeWidth={sw} strokeScaleEnabled={false} />
          {L(pts)}
        </>
      );
    }
    // вентканал — квадрат с диагоналями; смеситель — круг с двумя подводами
    case 'vent':
      return (
        <>
          <Rect x={-r} y={0} width={r * 2} height={r * 2} fill="#ffffff" stroke={color} strokeWidth={sw} strokeScaleEnabled={false} />
          {L([-r, 0, r, r * 2])}
          {L([r, 0, -r, r * 2])}
        </>
      );
    case 'mixer':
      return (
        <>
          <Circle x={0} y={r} radius={r} fill="#ffffff" stroke={color} strokeWidth={sw} strokeScaleEnabled={false} />
          {L([-r * 0.5, 0, -r * 0.5, -r * 0.6])}
          {L([r * 0.5, 0, r * 0.5, -r * 0.6])}
          {T('С', r, fs * 0.8)}
        </>
      );
  }
}
