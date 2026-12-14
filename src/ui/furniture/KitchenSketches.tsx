// Схемы-рисунки для мастера кухни (ТЗ «Регрессии» §16, решение 26.11.2026: схемы в стиле каталога, без фотографий):
// холодильник, варочная (нагрев и число зон), место духовки и СВЧ, посудомойка, вытяжка, мойка. Цвета — как у ApplianceThumb.
import { hobZoneSpots } from '../../model/kitchenAppliance';
import type { HoodKind, SinkShape } from '../../model/kitchenAppliance';
import type { SinkKind } from '../../model/sink';

const BODY = '#eef1f5';
const LINE = '#8a919b';
const DARK = '#4a4f57';
const GLASS = '#bfe0f5';
const CAB = '#f7f8fa';
const ACCENT = '#1e6fff';
const s = { stroke: LINE, strokeWidth: 2.5, fill: BODY } as const;
const cab = { stroke: LINE, strokeWidth: 1.5, fill: CAB } as const;

function Svg({ children, label }: { children: React.ReactNode; label?: string }) {
  return (
    <svg className="kw-sketch" viewBox="0 0 100 80" aria-hidden={label ? undefined : true} role={label ? 'img' : undefined} aria-label={label}>
      {children}
    </svg>
  );
}

const handle = (x: number, y: number, h: number) => <rect x={x} y={y} width={2.5} height={h} rx={1.2} fill={DARK} />;

/** Холодильник: встроенный (за фасадом), обычный двухкамерный, широкий двухдверный (Side-by-Side). */
export function FridgeSketch({ kind }: { kind: 'builtIn' | 'free' | 'wide' }) {
  if (kind === 'builtIn')
    return (
      <Svg>
        <rect x={30} y={4} width={40} height={72} {...cab} />
        <rect x={33} y={7} width={34} height={66} fill="none" stroke={LINE} strokeDasharray="3 2" />
        <line x1={30} y1={46} x2={70} y2={46} stroke={LINE} strokeWidth={1.5} />
        {handle(63, 20, 14)}
        {handle(63, 52, 12)}
      </Svg>
    );
  if (kind === 'wide')
    return (
      <Svg>
        <rect x={22} y={4} width={56} height={72} rx={4} {...s} />
        <line x1={50} y1={4} x2={50} y2={76} stroke={LINE} strokeWidth={2.5} />
        {handle(44, 24, 20)}
        {handle(53.5, 24, 20)}
      </Svg>
    );
  return (
    <Svg>
      <rect x={32} y={4} width={36} height={72} rx={4} {...s} />
      <line x1={32} y1={48} x2={68} y2={48} stroke={LINE} strokeWidth={2.5} />
      {handle(62, 18, 18)}
      {handle(62, 54, 14)}
    </Svg>
  );
}

/** Отдельностоящий: в обрамлении (боковины и верх в цвет кухни) или открыто рядом со шкафами. */
export function FridgeSurroundSketch({ wrap }: { wrap: boolean }) {
  return (
    <Svg>
      {wrap && <path d="M 24 76 L 24 2 L 76 2 L 76 76 L 72 76 L 72 6 L 28 6 L 28 76 Z" fill={CAB} stroke={LINE} strokeWidth={1.5} />}
      <rect x={31} y={10} width={38} height={66} rx={3} {...s} />
      <line x1={31} y1={48} x2={69} y2={48} stroke={LINE} strokeWidth={2} />
      {!wrap && <rect x={74} y={44} width={24} height={32} {...cab} />}
      {!wrap && <rect x={2} y={44} width={24} height={32} {...cab} />}
    </Svg>
  );
}

/** Варочная сверху: нагрев (газ — решётки и горелки, индукция — тёмное стекло) и зоны — как у прибора на плане. */
export function HobSketch({ heat, zones, width = 600 }: { heat: 'induction' | 'electric' | 'gas'; zones: number; width?: number }) {
  const W = Math.max(36, Math.min(88, (width / 900) * 88));
  const D = 60;
  const x0 = 50 - W / 2;
  const y0 = 40 - D / 2;
  const spots = hobZoneSpots(zones, W, D);
  const dark = heat === 'induction';
  return (
    <Svg>
      <rect x={x0} y={y0} width={W} height={D} rx={4} {...s} fill={dark ? '#5d636b' : heat === 'gas' ? '#d9dde2' : BODY} />
      {spots.map((p, i) =>
        heat === 'gas' ? (
          <g key={i}>
            <circle cx={50 + p.x} cy={40 + p.y} r={p.r} fill="none" stroke={DARK} strokeWidth={1.2} />
            <circle cx={50 + p.x} cy={40 + p.y} r={p.r * 0.45} fill={DARK} />
            <line x1={50 + p.x - p.r * 1.3} y1={40 + p.y} x2={50 + p.x + p.r * 1.3} y2={40 + p.y} stroke={DARK} strokeWidth={1.2} />
            <line x1={50 + p.x} y1={40 + p.y - p.r * 1.3} x2={50 + p.x} y2={40 + p.y + p.r * 1.3} stroke={DARK} strokeWidth={1.2} />
          </g>
        ) : (
          <circle key={i} cx={50 + p.x} cy={40 + p.y} r={p.r} fill="none" stroke={dark ? '#d6dade' : DARK} strokeWidth={2} />
        ),
      )}
    </Svg>
  );
}

const ovenFront = (x: number, y: number, w: number, h: number) => (
  <>
    <rect x={x} y={y} width={w} height={h} rx={1.5} {...s} strokeWidth={1.8} />
    <rect x={x + w * 0.15} y={y + h * 0.35} width={w * 0.7} height={h * 0.5} rx={1.5} fill={GLASS} stroke={LINE} strokeWidth={1.2} />
    <rect x={x + w * 0.25} y={y + h * 0.15} width={w * 0.5} height={2.5} rx={1} fill={DARK} />
  </>
);
const mwFront = (x: number, y: number, w: number, h: number) => (
  <>
    <rect x={x} y={y} width={w} height={h} rx={1.5} {...s} strokeWidth={1.8} />
    <rect x={x + w * 0.1} y={y + h * 0.2} width={w * 0.6} height={h * 0.6} rx={1.5} fill={GLASS} stroke={LINE} strokeWidth={1.2} />
    <rect x={x + w * 0.78} y={y + h * 0.25} width={w * 0.12} height={h * 0.5} rx={1} fill={DARK} />
  </>
);

/** Где духовка (и СВЧ над ней в пенале): спереди — нижний ряд, столешница, пенал. */
export function OvenPlaceSketch({ place, microwave }: { place: 'underHob' | 'tall'; microwave?: boolean }) {
  return (
    <Svg>
      <rect x={4} y={46} width={58} height={30} {...cab} />
      <rect x={2} y={43} width={62} height={3} fill={LINE} />
      {place === 'underHob' ? (
        <>
          <rect x={14} y={40} width={28} height={3} fill={DARK} />
          {ovenFront(14, 50, 28, 22)}
        </>
      ) : (
        <>
          <rect x={14} y={40} width={28} height={3} fill={DARK} />
          <rect x={68} y={4} width={28} height={72} {...cab} />
          {ovenFront(71, 36, 22, 18)}
          {microwave && mwFront(71, 18, 22, 14)}
        </>
      )}
    </Svg>
  );
}

/** Где СВЧ: в пенале над духовкой, в верхнем шкафу, на столешнице. */
export function MicrowavePlaceSketch({ place }: { place: 'tall' | 'upper' | 'counter' }) {
  return (
    <Svg>
      <rect x={4} y={50} width={60} height={26} {...cab} />
      <rect x={2} y={47} width={64} height={3} fill={LINE} />
      <rect x={4} y={4} width={60} height={24} {...cab} />
      {place === 'tall' && (
        <>
          <rect x={68} y={4} width={28} height={72} {...cab} />
          {mwFront(71, 18, 22, 14)}
          {ovenFront(71, 36, 22, 18)}
        </>
      )}
      {place === 'upper' && mwFront(20, 10, 28, 14)}
      {place === 'counter' && mwFront(30, 32, 28, 15)}
    </Svg>
  );
}

/** Посудомойка в ряду: ширина видна относительно соседнего шкафа 600. */
export function DishwasherSketch({ width }: { width: number }) {
  const w = width >= 600 ? 34 : 26;
  return (
    <Svg>
      <rect x={2} y={34} width={34} height={42} {...cab} />
      <rect x={2} y={31} width={40 + w} height={3} fill={LINE} />
      <rect x={38} y={36} width={w} height={40} rx={1.5} {...s} strokeWidth={1.8} />
      <rect x={38 + w / 2 - 6} y={41} width={12} height={2.5} rx={1} fill={DARK} />
      <text x={38 + w / 2} y={64} textAnchor="middle" fontSize={9} fill={DARK}>
        {width / 10}
      </text>
    </Svg>
  );
}

/** Вытяжка над варочной спереди: купольная, наклонная, телескопическая и полновстраиваемая (в шкафу), подвесная. */
export function HoodSketch({ kind }: { kind: HoodKind }) {
  const hob = <rect x={30} y={70} width={40} height={4} fill={DARK} />;
  const uppers = (
    <>
      <rect x={2} y={8} width={24} height={34} {...cab} />
      <rect x={74} y={8} width={24} height={34} {...cab} />
    </>
  );
  switch (kind) {
    case 'angled':
      return (
        <Svg>
          {uppers}
          <rect x={44} y={2} width={12} height={18} {...s} strokeWidth={1.8} />
          <path d="M 32 44 L 38 20 L 66 20 L 68 44 Z" {...s} strokeWidth={1.8} fill={GLASS} />
          {hob}
        </Svg>
      );
    case 'telescopic':
    case 'fully_integrated':
      return (
        <Svg>
          {uppers}
          <rect x={28} y={8} width={44} height={34} {...cab} />
          {kind === 'telescopic' ? <rect x={30} y={42} width={40} height={6} {...s} strokeWidth={1.5} /> : <rect x={30} y={38} width={40} height={4} fill={DARK} />}
          {hob}
        </Svg>
      );
    case 'under_cabinet':
      return (
        <Svg>
          {uppers}
          <rect x={28} y={8} width={44} height={22} {...cab} />
          <rect x={28} y={30} width={44} height={10} {...s} strokeWidth={1.8} />
          {hob}
        </Svg>
      );
    default:
      return (
        <Svg>
          {uppers}
          <rect x={44} y={2} width={12} height={26} {...s} strokeWidth={1.8} />
          <path d="M 30 44 L 40 28 L 60 28 L 70 44 Z" {...s} strokeWidth={1.8} />
          {hob}
        </Svg>
      );
  }
}

/** Мойка: форма (прямоугольная, квадратная, круглая, овальная, трапециевидная, угловая) и чаши (одна, полторы, две, с крылом слева / справа). */
export function SinkSketch({ kind, shape = 'rect', wingSide = 'right' }: { kind: SinkKind; shape?: SinkShape; wingSide?: 'left' | 'right' }) {
  const bowl = (x: number, w: number, k = 0, y = 22, h = 42) => <rect key={`${x}${k}`} x={x} y={y} width={w} height={h} rx={6} fill="#fff" stroke={LINE} strokeWidth={2} />;
  const tap = <circle cx={50} cy={15} r={3} fill={DARK} />;
  if (kind === 'corner' || shape === 'corner')
    return (
      <Svg>
        <path d="M 8 6 L 92 6 L 92 30 L 32 30 L 32 76 L 8 76 Z" {...s} />
        <rect x={12} y={10} width={16} height={16} rx={3} fill="#fff" stroke={LINE} strokeWidth={1.5} />
        <rect x={36} y={10} width={20} height={16} rx={3} fill="#fff" stroke={LINE} strokeWidth={1.5} />
        <rect x={12} y={34} width={16} height={22} rx={3} fill="#fff" stroke={LINE} strokeWidth={1.5} />
      </Svg>
    );
  if (shape === 'round')
    return (
      <Svg>
        <circle cx={50} cy={42} r={34} {...s} />
        <circle cx={50} cy={44} r={24} fill="#fff" stroke={LINE} strokeWidth={2} />
        <circle cx={50} cy={44} r={3} fill={DARK} />
      </Svg>
    );
  if (shape === 'oval')
    return (
      <Svg>
        <ellipse cx={50} cy={42} rx={44} ry={32} {...s} />
        <ellipse cx={50} cy={45} rx={32} ry={21} fill="#fff" stroke={LINE} strokeWidth={2} />
        {tap}
      </Svg>
    );
  const wing = kind === 'wing';
  const left = wing && wingSide === 'left';
  // крыло: рёбра сушки с одной стороны, чаша — с другой
  const ribs = wing ? (left ? [16, 24, 32, 40] : [58, 66, 74, 82]).map((x) => <line key={x} x1={x} y1={24} x2={x} y2={62} stroke={LINE} strokeWidth={1.2} />) : null;
  const body =
    shape === 'trapezoid' ? (
      <path d="M 6 10 L 94 10 L 84 72 L 16 72 Z" {...s} />
    ) : shape === 'square' ? (
      <rect x={14} y={6} width={72} height={70} rx={5} {...s} />
    ) : (
      <rect x={6} y={10} width={88} height={60} rx={5} {...s} />
    );
  return (
    <Svg>
      {body}
      {kind === 'single' && (shape === 'square' ? bowl(24, 52, 0, 18, 50) : bowl(26, 48))}
      {wing && (
        <>
          {bowl(left ? 48 : 12, 40)}
          {ribs}
        </>
      )}
      {kind === 'one_and_half' && (
        <>
          {bowl(shape === 'trapezoid' ? 20 : 12, 40)}
          {bowl(shape === 'trapezoid' ? 64 : 60, shape === 'trapezoid' ? 18 : 24, 1)}
        </>
      )}
      {kind === 'double' && (
        <>
          {bowl(12, 36)}
          {bowl(52, 36, 1)}
        </>
      )}
      {tap}
    </Svg>
  );
}

/** Значок прибора в строке шага «Техника». */
/** Нижний угловой сверху (угол стен — слева вверху): Г-образный, «слепой угол» (глухая часть штрихом), диагональный. */
export function CornerSketch({ kind }: { kind: 'L' | 'blind' | 'diagonal' }) {
  const wall = <path d="M 4 4 L 96 4 M 4 4 L 4 76" stroke={DARK} strokeWidth={3} fill="none" />;
  if (kind === 'blind')
    return (
      <Svg>
        {wall}
        <rect x={6} y={6} width={86} height={34} {...s} />
        <rect x={6} y={6} width={40} height={34} fill="url(#kw-hatch)" stroke="none" />
        <defs>
          <pattern id="kw-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="6" stroke={LINE} strokeWidth="1.2" />
          </pattern>
        </defs>
        <line x1={46} y1={6} x2={46} y2={40} stroke={LINE} strokeWidth={1.5} />
        {handle(80, 30, 8)}
      </Svg>
    );
  if (kind === 'diagonal')
    return (
      <Svg>
        {wall}
        <path d="M 6 6 L 66 6 L 66 34 L 34 66 L 6 66 Z" {...s} />
        <line x1={66} y1={34} x2={34} y2={66} stroke={ACCENT} strokeWidth={3} />
      </Svg>
    );
  return (
    <Svg>
      {wall}
      <path d="M 6 6 L 72 6 L 72 34 L 34 34 L 34 72 L 6 72 Z" {...s} />
      <line x1={72} y1={34} x2={34} y2={34} stroke={ACCENT} strokeWidth={3} />
      <line x1={34} y1={34} x2={34} y2={72} stroke={ACCENT} strokeWidth={3} />
    </Svg>
  );
}

export function TechIcon({ kind }: { kind: 'fridge' | 'hob' | 'oven' | 'microwave' | 'dishwasher' | 'hood' | 'sink' | 'small' }) {
  const box = (children: React.ReactNode) => (
    <svg className="kw-tech-icon" viewBox="0 0 40 40" aria-hidden>
      {children}
    </svg>
  );
  const st = { stroke: LINE, strokeWidth: 2, fill: BODY } as const;
  switch (kind) {
    case 'fridge':
      return box(
        <>
          <rect x={11} y={3} width={18} height={34} rx={2} {...st} />
          <line x1={11} y1={22} x2={29} y2={22} stroke={LINE} strokeWidth={2} />
        </>,
      );
    case 'hob':
      return box(
        <>
          <rect x={4} y={6} width={32} height={28} rx={3} {...st} fill="#5d636b" />
          {[
            [13, 14],
            [27, 14],
            [13, 26],
            [27, 26],
          ].map(([x, y]) => (
            <circle key={`${x}${y}`} cx={x} cy={y} r={4} fill="none" stroke="#d6dade" strokeWidth={1.6} />
          ))}
        </>,
      );
    case 'oven':
      return box(
        <>
          <rect x={5} y={5} width={30} height={30} rx={2} {...st} />
          <rect x={10} y={16} width={20} height={14} rx={1.5} fill={GLASS} stroke={LINE} strokeWidth={1.2} />
        </>,
      );
    case 'microwave':
      return box(
        <>
          <rect x={3} y={10} width={34} height={20} rx={2} {...st} />
          <rect x={7} y={14} width={20} height={12} rx={1.5} fill={GLASS} stroke={LINE} strokeWidth={1.2} />
        </>,
      );
    case 'dishwasher':
      return box(
        <>
          <rect x={8} y={4} width={24} height={32} rx={2} {...st} />
          <line x1={8} y1={11} x2={32} y2={11} stroke={LINE} strokeWidth={2} />
        </>,
      );
    case 'hood':
      return box(
        <>
          <rect x={16} y={3} width={8} height={14} {...st} />
          <path d="M 5 30 L 12 17 L 28 17 L 35 30 Z" {...st} />
        </>,
      );
    case 'sink':
      return box(
        <>
          <rect x={3} y={8} width={34} height={26} rx={3} {...st} />
          <rect x={9} y={13} width={22} height={17} rx={4} fill="#fff" stroke={LINE} strokeWidth={1.6} />
        </>,
      );
    default:
      return box(
        <>
          <rect x={6} y={14} width={14} height={20} rx={3} {...st} />
          <rect x={23} y={20} width={12} height={14} rx={2} {...st} />
          <line x1={2} y1={34} x2={38} y2={34} stroke={ACCENT} strokeWidth={2} />
        </>,
      );
  }
}
