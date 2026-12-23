import { iconHalf, planSpots, type PlanSpot } from '../geometry/eng/planSpots';
import { outletsOf } from '../geometry/eng/deviceForms';
import { fitLabels, iconDeep, LABEL_FS, LABEL_LINE, labelPoly, textPx, rowHalf, type LabelFit, type LabelShow } from './engLabelFit';
import { devicePorts, exitOf, portsText } from '../geometry/eng/devicePorts';
import { bodyFrom, isHosted, pointBody, pointCaption, type PointBody } from '../model/pointLook';
import type { HeightFrom } from '../model/pointSize';
import { keySlots, MODULE_SYMBOL, planStep, socketsOf } from '../model/socketBlock';
import { Fragment } from 'react';
import { Circle, Group, Line, Rect, Text } from 'react-konva';
import { pointTieDims, routeLength } from '../geometry/eng/eng';
import { add, angleOf, midpoint, normalize, sub } from '../geometry/vec';
import { isReturnPoint, pointType, RETURN_RING, routeColor, SYSTEM_COLORS, systemLayer, type PointSymbol } from '../model/engCatalog';
import { pointLayer, pointPos, pointSystem, routePath, routePoints } from '../model/eng';
import { keyLines, keyName, masterLights, switchKeys } from '../model/lightSwitch';
import { drainProfile } from '../geometry/eng/drainSlope';
import { formatLength } from '../model/units';
import type { EngPoint, EngRoute, Id, LayerId, LengthUnit, ProjectSettings, Variant } from '../model/types';
import { freeDims } from '../geometry/eng/pointAlign';
import { DimLine } from './DimLine';
import { COLORS, FONT, flat, readableAngleDeg } from './style';

interface Props {
  /** Предложенные точки (ещё не поставлены): бледные, в пунктирном кружке. */
  offer?: boolean;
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
export function EngView({ variant, scale, layers, settings, selectedPoints, selectedRoute, selectedVertex, selectedSegment, hoverId, tieDims, routeLabels = true, offer }: Props) {
  const visible = (l: LayerId) => layers[l]?.visible !== false;
  const routes = Object.values(variant.routes ?? {}).filter((r) => visible(systemLayer(r.system)));
  const points = Object.values(variant.points ?? {}).filter((p) => visible(pointLayer(p)));
  const spots = planSpots(variant, points, scale);
  const { show } = engLabelFit(variant, points, spots, scale, settings.unit, (p) => !!selectedPoints?.has(p.id) || p.id === hoverId, settings.heightFrom);
  // сначала крупные приборы, поверх — значки
  points.sort((a, b) => Number(!!pointBody(b)) - Number(!!pointBody(a)));
  return (
    <Group listening={false} opacity={offer ? 0.75 : 1}>
      {offer &&
        points.map((p) => {
          const { at, pos } = spots.get(p.id)!;
          // значок настенной точки — перед стеной
          const k = p.host ? 7 / scale : 0;
          const a = (pos.rotation * Math.PI) / 180;
          return (
            <Circle
              key={'of-' + p.id}
              x={at.x - Math.sin(a) * k}
              y={at.y + Math.cos(a) * k}
              radius={12 / scale}
              fill="#ffffff"
              stroke={COLORS.selection}
              strokeWidth={1.5}
              dash={[4, 3]}
              strokeScaleEnabled={false}
            />
          );
        })}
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
          spot={spots.get(p.id)!}
          show={show.get(p.id) ?? 'full'}
          scale={scale}
          unit={settings.unit}
          from={settings.heightFrom}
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
  const color = group?.color ?? routeColor(r);
  // подача и обратка идут рядом — на плане чуть раздвинуты
  const aside = r.line === 'return' && !selected ? 4 / scale : 0;
  // обратка — свой цвет и синий по очереди; в полу между ними просветы
  const dash = r.line === 'return' ? (r.level === 'floor' ? [7, 13] : [10, 10]) : r.level === 'floor' ? [10, 5] : r.level === 'custom' ? [3, 3] : undefined;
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
    <Group x={aside} y={aside}>
      {(selected || hover) && <Line points={path} closed={r.closed} stroke={selected ? COLORS.selection : COLORS.hover} strokeWidth={6} opacity={0.35} strokeScaleEnabled={false} lineJoin="round" />}
      <Line
        points={path}
        closed={r.closed}
        stroke={color}
        fill={r.zone ? 'rgba(226, 96, 42, 0.12)' : undefined}
        strokeWidth={r.line === 'return' ? 2 : 1.6}
        dash={dash}
        strokeScaleEnabled={false}
        lineJoin="round"
      />
      {r.line === 'return' && <Line points={path} closed={r.closed} stroke={RETURN_RING} strokeWidth={2} dash={dash} dashOffset={10} strokeScaleEnabled={false} lineJoin="round" />}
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
  const pairs = new Map<string, { sw: EngPoint; light: EngPoint; keys: number[] }>();
  const link = (sw: EngPoint, light: EngPoint, key?: number) => {
    if (!selected.has(light.id) && !selected.has(sw.id)) return;
    const id = `${sw.id}-${light.id}`;
    if (!pairs.has(id)) pairs.set(id, { sw, light, keys: [] });
    if (key) pairs.get(id)!.keys.push(key);
  };
  for (const p of Object.values(v.points ?? {})) for (const c of p.control ?? []) if (v.points[c.switchId]) link(v.points[c.switchId], p, c.key);
  // мастер — ко всему свету, который он гасит (только когда выбран он сам)
  for (const id of selected) if (v.points[id] && keySlots(v.points[id]).some((k) => k.module === 'master')) for (const l of masterLights(v, v.points[id])) link(v.points[id], l);
  if (!pairs.size) return null;
  return (
    <Group>
      {[...pairs].map(([id, { sw, light, keys }]) => {
        const a = pointPos(v, sw);
        const b = pointPos(v, light);
        const text = switchKeys(sw) < 2 || !keys.length ? '' : keys.length > 1 ? `клавиши ${keys.sort((x, y) => x - y).join(' и ')}` : keyName(sw, keys[0]);
        return (
          <Group key={id}>
            <Line points={[a.x, a.y, b.x, b.y]} stroke={SYSTEM_COLORS.light} strokeWidth={1.4} dash={[6, 4]} strokeScaleEnabled={false} opacity={0.9} />
            {text ? (
              <Group x={(a.x + b.x) / 2 + 6 / scale} y={(a.y + b.y) / 2}>
                <Rect x={-2 / scale} y={-2 / scale} width={(textPx(text) + 5) / scale} height={(LABEL_FS + 4) / scale} fill="#ffffff" opacity={0.92} cornerRadius={2 / scale} />
                <Text text={text} fontSize={LABEL_FS / scale} fontFamily={FONT} fill={SYSTEM_COLORS.light} wrap="none" />
              </Group>
            ) : null}
          </Group>
        );
      })}
    </Group>
  );
}

/** Приборы один над другим — на плане в одном месте: какой из них нижний, какой верхний. */
const onLevel = (text: string, level?: PlanSpot['level']): string => (level ? `${level === 'low' ? 'снизу' : 'сверху'}: ${text}` : text);

/** Подписи точки на плане: высота, своя подпись, что включают клавиши. */
const pointLines = (v: Variant, p: EngPoint, unit: LengthUnit, scale: number, selected = false, from: HeightFrom = 'bottom', level?: PlanSpot['level']): string[] => [
  onLevel(
    pointCaption(p, (x) => formatLength(x, unit), selected || !!p.label || scale >= NAMES_FROM, from),
    level,
  ),
  ...keyLines(v, p, selected),
  // где у прибора выводы — у выбранного и вблизи
  ...(p.host && (selected || scale >= PORTS_FROM) ? [portsText(p, (x) => formatLength(x, unit))].filter(Boolean) : []),
];
const PORTS_FROM = 0.1;
/** Мельче — только высоты: имена закрыли бы план. */
const NAMES_FROM = 0.05;

/** Подписи без наложений; что показать у каждой точки и занятые места. */
export const engLabelFit = (v: Variant, points: EngPoint[], spots: Map<Id, PlanSpot>, scale: number, unit: LengthUnit, first?: (p: EngPoint) => boolean, from: HeightFrom = 'bottom'): LabelFit =>
  fitLabels(
    points,
    spots,
    scale,
    (p, full) =>
      full
        ? pointLines(v, p, unit, scale, !!first?.(p), from, spots.get(p.id)?.level)
        : [
            onLevel(
              pointCaption(p, (x) => formatLength(x, unit), false, from),
              spots.get(p.id)?.level,
            ),
          ],
    first,
  );

/** Сколько места вдоль стены занимают значки и подписи точки (назад и вперёд — вправо или вниз), мм: туда не ставим длину стены. */
export function pointRoom(v: Variant, p: EngPoint, scale: number, unit: LengthUnit, spot: PlanSpot): { at: { x: number; y: number }; back: number; fwd: number } {
  const pos = { ...spot.pos, ...spot.at };
  const half = iconHalf(p, scale) - 7 / scale;
  if (spot.dense) return { at: spot.at, back: half + 12 / scale, fwd: half + 12 / scale };
  const lines = pointLines(v, p, unit, scale);
  const horizontal = Math.abs(Math.sin((pos.rotation * Math.PI) / 180)) < 0.7;
  return { at: { x: pos.x, y: pos.y }, back: half + 12 / scale, fwd: half + (horizontal ? 15 + Math.max(...lines.map(textPx)) : 14 + lines.length * LABEL_LINE) / scale };
}

function PointShape({
  v,
  p,
  spot,
  show,
  scale,
  unit,
  from,
  selected,
  hover,
  tie,
}: {
  v: Variant;
  p: EngPoint;
  spot: PlanSpot;
  show: LabelShow;
  scale: number;
  unit: LengthUnit;
  from?: HeightFrom;
  selected: boolean;
  hover: boolean;
  tie: boolean;
}) {
  const pos = { ...spot.pos, ...spot.at };
  const t = pointType(p.type);
  const body = pointBody(p);
  const sys = pointSystem(p);
  const group = p.groupId ? v.groups[p.groupId] : undefined;
  const color = selected ? COLORS.selection : (group?.color ?? SYSTEM_COLORS[sys]);
  const fs = LABEL_FS / scale;
  const td = tie ? pointTieDims(v, p) : null;
  const a = (pos.rotation * Math.PI) / 180;
  const out = { x: -Math.sin(a), y: Math.cos(a) };
  const flip = Math.cos(a) < -0.1;
  // у каждого гнезда свой значок, в том порядке, как они стоят в рамке (влагозащищённая — одним)
  const ms = p.type === 'socketIP' ? null : socketsOf(p);
  const n = ms?.length ?? 1;
  const r = (n > 1 ? 5.6 : 7) / scale;
  const half = rowHalf(p, scale);
  const slots = keySlots(p);
  // подсветка — на приборе, и когда он утоплен в стену
  const glow = body && p.recess ? bodyFrom(body, true) + body.d / 2 : r;
  const lines =
    show === 'full'
      ? pointLines(v, p, unit, scale, selected || hover, from, spot.level)
      : show === 'short'
        ? [
            onLevel(
              pointCaption(p, (x) => formatLength(x, unit), false, from),
              spot.level,
            ),
          ]
        : [''];
  const horizontal = Math.abs(out.x) < 0.7;
  // сколько места от стены занимает сам значок
  const deep = iconDeep(p, scale);
  const dense = lines.join(' · ');
  // подписи: у горизонтальной стены — справа от значков, у вертикальной — под ними, с той стороны, где комната
  const side = (line: number) => {
    const w = 200 / scale;
    const dy = line * fs * 1.15;
    if (horizontal) return { x: pos.x + half + 13 / scale, y: pos.y + (out.y > 0 ? 4 / scale + dy : -3 / scale - (lines.length - line) * fs * 1.15) };
    const y = pos.y + half + 11 / scale + dy;
    return out.x > 0 ? { x: pos.x + 3 / scale, y } : { x: pos.x - 3 / scale - w, y, width: w, align: 'right' as const };
  };
  // размерная цепочка — дальше подписей
  const pad =
    spot.dense || (body && !horizontal)
      ? deep + Math.min(190, textPx(dense) + 12) / scale
      : (horizontal ? Math.max(40, 18 + lines.length * LABEL_LINE) : Math.max(40, 14 + Math.min(170, Math.max(...lines.map(textPx))))) / scale;
  const has = lines.some((x) => x);
  const plate = has ? labelPoly(p, spot, lines, scale) : [];
  return (
    <Group>
      {spot.moved && (
        <>
          <Line points={[spot.pos.x, spot.pos.y, pos.x, pos.y]} stroke={color} strokeWidth={0.9} strokeScaleEnabled={false} />
          <Circle x={spot.pos.x} y={spot.pos.y} radius={1.8 / scale} fill={color} />
        </>
      )}
      <Group x={pos.x} y={pos.y} rotation={pos.rotation}>
        {(selected || hover) && <Line points={[-half, glow, half + 0.01 / scale, glow]} stroke={selected ? COLORS.selectionFill : COLORS.hoverFill} strokeWidth={26 / scale} lineCap="round" />}
        {body ? (
          <>
            <BodyShape outlets={outletsOf(p)} body={body} symbol={t?.symbol ?? 'output'} hosted={isHosted(p)} scale={scale} color={color} />
            {p.host && body.w * scale > 24 && <PortDots p={p} y={bodyFrom(body, true) + body.d / 2} scale={scale} />}
          </>
        ) : ms ? (
          ms.map((m, k) => {
            const x = k * planStep(scale) - half;
            if (m === 'blank') return <Rect key={k} x={x - r * 0.5} y={0} width={r} height={r * 0.6} fill="#ffffff" stroke={color} strokeWidth={1} strokeScaleEnabled={false} />;
            const s = MODULE_SYMBOL[m];
            // клавиши — теми же номерами, что в подписях рядом
            // (номера — только когда рядом написано, что клавиша включает)
            const keys = slots.length > 1 && lines.length > 1 ? slots.filter((q) => q.post === k).map((q) => q.key) : [];
            return (
              <Group key={k} x={x}>
                <PointSymbolShape symbol={s.symbol} r={r} color={color} tag={keys.length ? keys.join('·') : s.tag} fs={(n > 1 ? 6.5 : 9) / scale} flip={flip} />
              </Group>
            );
          })
        ) : (
          <PointSymbolShape symbol={t?.symbol ?? 'output'} r={r} color={color} back={isReturnPoint(p.type)} tag={t?.symbol === 'output' ? undefined : t?.tag} fs={9 / scale} flip={flip} />
        )}
      </Group>
      {spot.dense && has && <Plate poly={plate} scale={scale} />}
      {spot.dense && dense && <AcrossText at={{ x: pos.x + out.x * deep, y: pos.y + out.y * deep }} out={out} text={dense} fs={fs} scale={scale} color={color} />}
      {!spot.dense && has && <Plate poly={plate} scale={scale} />}
      {!spot.dense && lines.map((text, k) => <Text key={k} {...side(k)} text={text} fontSize={fs} fontFamily={FONT} fill={k ? COLORS.dimText : color} wrap="none" {...halo(scale)} />)}
      {selected && tie && !p.host && freeDims(v, pos, unit).map((d, k) => <DimLine key={`fd${k}`} from={d.from} to={d.to} text={d.text} scale={scale} />)}
      {td && (selected ? <TieChain td={td} out={out} pad={pad} scale={scale} unit={unit} /> : <TieDim td={td} scale={scale} unit={unit} color={color} />)}
    </Group>
  );
}

/** Белая подложка подписи: штриховка короба, мебель и размеры не просвечивают сквозь буквы. */
function Plate({ poly, scale }: { poly: { x: number; y: number }[]; scale: number }) {
  return <Line points={flat(poly)} closed fill="#ffffff" stroke="#ffffff" strokeWidth={4 / scale} lineJoin="round" opacity={0.92} />;
}

/** Белая кромка подписи: читается поверх трассы, стены и заливки. */
const halo = (scale: number) => ({ stroke: '#ffffff', strokeWidth: 2.4 / scale, lineJoin: 'round' as const, fillAfterStrokeEnabled: true });

/** Подпись поперёк стены, от значка в комнату: рядом другие значки, вдоль стены текст закрыл бы их. */
function AcrossText({ at, out, text, fs, scale, color }: { at: { x: number; y: number }; out: { x: number; y: number }; text: string; fs: number; scale: number; color: string }) {
  const rot = readableAngleDeg(angleOf(out));
  const w = 320 / scale;
  // читаемый поворот смотрит в комнату — текст начинается у значка, иначе — кончается у него
  const fwd = Math.cos((rot * Math.PI) / 180) * out.x + Math.sin((rot * Math.PI) / 180) * out.y > 0;
  return (
    <Text
      x={at.x}
      y={at.y}
      rotation={rot}
      width={w}
      offsetX={fwd ? 0 : w}
      offsetY={fs / 2}
      align={fwd ? 'left' : 'right'}
      text={text}
      fontSize={fs}
      fontFamily={FONT}
      fill={color}
      wrap="none"
      {...halo(scale)}
    />
  );
}

/** Прибор настоящего размера (радиатор, конвектор, щит, кондиционер, бойлер, коллектор, полотенцесушитель); мелко — не меньше значка. */
export function BodyShape({ body, symbol, hosted, scale, color, outlets = 4 }: { outlets?: number; body: PointBody; symbol: PointSymbol; hosted: boolean; scale: number; color: string }) {
  const w = Math.max(body.w, 22 / scale);
  const d = Math.max(body.d, 7 / scale);
  const y = bodyFrom(body, hosted);
  const L = (pts: number[], sw = 1) => <Line points={pts} stroke={color} strokeWidth={sw} strokeScaleEnabled={false} />;
  const n = Math.max(3, Math.min(24, Math.round(w / Math.max(80, 5 / scale))));
  const at = (i: number) => -w / 2 + (w * i) / n;
  if (body.round)
    return (
      <>
        <Circle x={0} y={y + d / 2} radius={w / 2} fill="#ffffff" stroke={color} strokeWidth={1.5} strokeScaleEnabled={false} />
        <Circle x={0} y={y + d / 2} radius={w * 0.36} stroke={color} strokeWidth={0.8} strokeScaleEnabled={false} />
      </>
    );
  return (
    <>
      <Rect x={-w / 2} y={y} width={w} height={d} fill="#ffffff" stroke={color} strokeWidth={1.5} strokeScaleEnabled={false} />
      {/* радиатор — секции, конвектор — решётка, щит — диагональ с заливкой, кондиционер — щель выдува */}
      {symbol === 'radiator' && Array.from({ length: n - 1 }, (_, i) => <Fragment key={i}>{L([at(i + 1), y, at(i + 1), y + d], 0.8)}</Fragment>)}
      {symbol === 'convector' &&
        Array.from({ length: n * 2 - 1 }, (_, i) => <Fragment key={i}>{L([-w / 2 + (w * (i + 1)) / (n * 2), y + d * 0.2, -w / 2 + (w * (i + 1)) / (n * 2), y + d * 0.8], 0.8)}</Fragment>)}
      {symbol === 'panel' && <Line points={[-w / 2, y + d, w / 2, y, w / 2, y + d]} closed fill={color} />}
      {symbol === 'lvPanel' && L([-w / 2, y + d, w / 2, y])}
      {symbol === 'cabinet' && <Circle x={0} y={y + d / 2} radius={Math.min(d, w) * 0.3} stroke={color} strokeWidth={1} strokeScaleEnabled={false} />}
      {symbol === 'cabinet' && L([-w / 2, y + d * 0.88, w / 2, y + d * 0.88])}
      {symbol === 'acOut' && <Circle x={-w * 0.14} y={y + d / 2} radius={d * 0.36} stroke={color} strokeWidth={1} strokeScaleEnabled={false} />}
      {symbol === 'ac' && L([-w * 0.42, y + d * 0.78, w * 0.42, y + d * 0.78])}
      {symbol === 'manifold' &&
        Array.from({ length: outlets }, (_, i) => (i + 0.5) / outlets - 0.5).map((k) => (
          <Circle key={k} x={k * w} y={y + d / 2} radius={d * 0.24} stroke={color} strokeWidth={0.8} strokeScaleEnabled={false} />
        ))}
      {symbol === 'towelRail' && L([-w / 2, y + d / 2, w / 2, y + d / 2])}
    </>
  );
}

/** Выводы прибора на плане: цветом системы, обратка — с синим ободком; один над другим — рядом, чтобы видны были оба. */
function PortDots({ p, y, scale }: { p: EngPoint; y: number; scale: number }) {
  const r = 3.2 / scale;
  const seen = new Map<number, number>();
  // в нише трубы идут ближе к её дну (открытые — перед стеной)
  const line = p.sideAt?.gap ?? y;
  return (
    <>
      {devicePorts(p)
        .filter((q) => p.type === 'towelRail' || !['power', 'lowvoltage'].includes(q.system))
        .map((q) => {
          const n = seen.get(q.x) ?? 0;
          seen.set(q.x, n + 1);
          const at = r + n * (2 * r + 1.5 / scale);
          const exit = exitOf(p);
          if (exit === 'side' || exit === 'open')
            return (
              <Fragment key={q.key}>
                <Line points={[q.fx, y, q.fx, line, q.x, line]} stroke={SYSTEM_COLORS[q.system]} strokeWidth={1.5} strokeScaleEnabled={false} />
                {q.key === 'return' && <Line points={[q.fx, y, q.fx, line, q.x, line]} stroke={RETURN_RING} strokeWidth={1.5} dash={[4, 4]} strokeScaleEnabled={false} />}
                {exit === 'side' && (
                  <Circle
                    x={q.x - Math.sign(q.x) * (r + n * (2 * r + 1.5 / scale))}
                    y={line}
                    radius={r}
                    fill={SYSTEM_COLORS[q.system]}
                    stroke={q.key === 'return' ? RETURN_RING : '#ffffff'}
                    strokeWidth={q.key === 'return' ? 1.8 : 1}
                    strokeScaleEnabled={false}
                  />
                )}
              </Fragment>
            );
          return (
            <Fragment key={q.key}>
              <Line points={[q.fx, y, q.x, y, q.x, at]} stroke={SYSTEM_COLORS[q.system]} strokeWidth={1.5} strokeScaleEnabled={false} />
              <Circle
                x={q.x}
                y={at}
                radius={r}
                fill={SYSTEM_COLORS[q.system]}
                stroke={q.key === 'return' ? RETURN_RING : '#ffffff'}
                strokeWidth={q.key === 'return' ? 1.8 : 1}
                strokeScaleEnabled={false}
              />
            </Fragment>
          );
        })}
    </>
  );
}

/** Место выбранной точки — цепочка, как у двери: угол — край рамки — край рамки — угол (22.12.2026). */
function TieChain({ td, out, pad, scale, unit }: { td: NonNullable<ReturnType<typeof pointTieDims>>; out: { x: number; y: number }; pad: number; scale: number; unit: LengthUnit }) {
  const fs = 10 / scale;
  const u = normalize(sub(td.b, td.a));
  const at = (k: number, t: number) => ({ x: td.at.x + u.x * k + out.x * t, y: td.at.y + u.y * k + out.y * t });
  const tick = { x: ((u.x + out.x) * 3) / scale, y: ((u.y + out.y) * 3) / scale };
  const color = COLORS.selection;
  const stops = [-td.toStart, ...(td.half ? [-td.half, td.half] : [0]), td.toEnd];
  return (
    <Fragment>
      {td.half > 0 && <Line points={flat([at(-td.half, 0), at(td.half, 0)])} stroke={color} strokeWidth={4} strokeScaleEnabled={false} />}
      <Line points={flat([at(stops[0], pad), at(stops[stops.length - 1], pad)])} stroke={color} strokeWidth={0.8} strokeScaleEnabled={false} />
      {stops.map((k, i) => (
        <Fragment key={i}>
          {i > 0 && i < stops.length - 1 && <Line points={flat([at(k, 0), at(k, pad + 4 / scale)])} stroke={color} strokeWidth={0.6} opacity={0.5} dash={[3, 3]} strokeScaleEnabled={false} />}
          <Line points={flat([sub(at(k, pad), tick), add(at(k, pad), tick)])} stroke={color} strokeWidth={1.4} strokeScaleEnabled={false} />
        </Fragment>
      ))}
      {stops.slice(1).map((k, i) => {
        const d = k - stops[i];
        if (d * scale < 16) return null;
        const m = at((k + stops[i]) / 2, pad + fs * 0.9);
        const w = 80 / scale;
        return (
          <Text
            key={`d${i}`}
            x={m.x}
            y={m.y}
            width={w}
            offsetX={w / 2}
            offsetY={fs / 2}
            align="center"
            rotation={readableAngleDeg(angleOf(u))}
            text={formatLength(d, unit)}
            fontSize={fs}
            fontStyle="bold"
            fontFamily={FONT}
            fill={color}
          />
        );
      })}
    </Fragment>
  );
}

/** Привязка к ближнему углу (размерная линия вдоль грани стены). */
function TieDim({ td, scale, unit, color }: { td: NonNullable<ReturnType<typeof pointTieDims>>; scale: number; unit: LengthUnit; color: string }) {
  const [d, from] = td.toStart <= td.toEnd ? [td.toStart - td.half, td.a] : [td.toEnd - td.half, td.b];
  if (d < 1) return null;
  // до края рамки
  const dir = normalize(sub(td.at, from));
  const edge = { x: from.x + dir.x * d, y: from.y + dir.y * d };
  const fs = 8 / scale;
  const m = midpoint(from, edge);
  const tick = 3 / scale;
  const u = normalize(sub(td.at, from));
  const nn = { x: -u.y * tick, y: u.x * tick };
  return (
    <Fragment>
      <Line points={flat([from, edge])} stroke={color} strokeWidth={0.7} dash={[4, 3]} strokeScaleEnabled={false} />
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
export function PointSymbolShape({
  symbol,
  r,
  color,
  tag,
  fs,
  flip,
  back,
}: {
  symbol: PointSymbol;
  r: number;
  color: string;
  tag?: string;
  fs: number;
  /** Значок повёрнут вверх ногами — подпись перевернуть обратно. */ flip?: boolean;
  /** Обратка отопления — с синим пунктиром по ободку. */ back?: boolean;
}) {
  const sw = 1.3;
  const ring = (x: number, y: number, k: number) => back && <Circle x={x} y={y} radius={k} stroke={RETURN_RING} strokeWidth={1.8} dash={[4, 4]} strokeScaleEnabled={false} />;
  const L = (pts: number[], extra: Record<string, unknown> = {}) => <Line points={pts} stroke={color} strokeWidth={sw} strokeScaleEnabled={false} {...extra} />;
  const T = (text: string, y = r, size = fs) => (
    <Text
      x={0}
      y={y}
      offsetX={r * 8}
      offsetY={size / 2}
      rotation={flip ? 180 : 0}
      width={r * 16}
      wrap="none"
      align="center"
      text={text}
      fontSize={size}
      fontFamily={FONT}
      fill={color}
      fontStyle="bold"
    />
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
          {tag && T(tag, r * 2.4)}
        </>
      );
    case 'socketDouble':
      return (
        <>
          {semi('#ffffff')}
          {L([-r * 0.35, r * 0.95, -r * 0.35, r * 1.8])}
          {L([r * 0.35, r * 0.95, r * 0.35, r * 1.8])}
          {L([-r * 0.7, r * 1.8, r * 0.7, r * 1.8])}
          {tag && T(tag, r * 2.4)}
        </>
      );
    case 'socketTriple':
      return (
        <>
          {semi('#ffffff')}
          {[-0.55, 0, 0.55].map((k) => (
            <Fragment key={k}>{L([r * k, r * Math.sqrt(1 - k * k), r * k, r * 1.8])}</Fragment>
          ))}
          {L([-r * 0.9, r * 1.8, r * 0.9, r * 1.8])}
          {tag && T(tag, r * 2.4)}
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
          {tag && T(tag, r * 3)}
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
    case 'acOut':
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
          {ring(0, r, r)}
          {tag && T(tag, r, fs * 0.85)}
        </>
      );
    case 'riser':
      return (
        <>
          <Circle x={0} y={0} radius={r * 1.3} fill="#ffffff" stroke={color} strokeWidth={sw} strokeScaleEnabled={false} />
          <Circle x={0} y={0} radius={r * 0.95} stroke={color} strokeWidth={sw} strokeScaleEnabled={false} />
          {ring(0, 0, r * 1.3)}
          {T(tag ?? 'Ст', 0, fs * 0.85)}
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
    case 'cabinet':
      return (
        <>
          <Rect x={-r * 1.5} y={0} width={r * 3} height={r * 1.4} fill="#ffffff" stroke={color} strokeWidth={sw} strokeScaleEnabled={false} />
          <Circle x={0} y={r * 0.7} radius={r * 0.4} stroke={color} strokeWidth={sw} strokeScaleEnabled={false} />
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
