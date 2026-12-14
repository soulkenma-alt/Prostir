// Наглядные схемы проёма в панели: направление открывания двери (вид сверху, кликабельные четверти)
// и окно с балконной дверью (вид спереди). Рисунок строится той же геометрией, что и план.
import { doorDrawing, doorMechanism } from '../geometry/doors';
import type { WallGeom, WallGeometry } from '../geometry/joints';
import { openingGeom } from '../geometry/openings';
import { openingTotalWidth } from '../model/items';
import type { Opening, Point, Wall } from '../model/types';

type OpeningValue = Omit<Opening, 'id' | 'wallId' | 'offset'>;
type Patch = Partial<Pick<Opening, 'hinge' | 'swing'>>;

const INK = '#3a3f47';
const GLASS = '#3d9ad1';
const MARGIN = 450;

interface Line {
  pts: Point[];
  kind: 'leaf' | 'thin' | 'dash' | 'glass';
}

/**
 * Направление открывания: стена с проёмом сверху, как на плане (повёрнута по стене).
 * Клик по четверти — петли у этого края и открывание в эту сторону; у двустворчатой — только сторона,
 * у пенала — только куда уезжает.
 */
export function DoorDirectionScheme({
  o,
  wall,
  angle = 0,
  sides,
  onChange,
}: {
  o: OpeningValue;
  wall?: Pick<Wall, 'thickness' | 'alignment'>;
  /** Направление стены на плане, радианы. */
  angle?: number;
  /** Что по сторонам стены (названия комнат). */
  sides?: { min: string; max: string };
  onChange: (patch: Patch) => void;
}) {
  const L = openingTotalWidth(o) + 2 * MARGIN;
  const w: Wall = { id: 's', startNodeId: 'a', endNodeId: 'b', thickness: wall?.thickness ?? 150, alignment: wall?.alignment ?? 'center', kind: 'partition' } as Wall;
  const wg = { wall: w, a: { x: 0, y: 0 }, b: { x: L, y: 0 }, length: L } as WallGeom;
  const og = openingGeom({ walls: new Map([['s', wg]]) } as WallGeometry, { ...o, id: 's', wallId: 's', offset: L / 2 } as Opening);
  if (!og) return null;
  const door = og.parts.find((p) => p.kind === 'door');
  if (!door) return null;

  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const R = (p: Point): Point => ({ x: p.x * cos - p.y * sin, y: p.x * sin + p.y * cos });
  const P = (s: number, t: number): Point => ({ x: s, y: t });

  // рисунок в осях стены: s — вдоль, t — поперёк (t > 0 — сторона max)
  const lines: Line[] = [];
  for (const part of og.parts) {
    if (part.kind === 'door') {
      const d = doorDrawing(og, part);
      for (const st of d.strokes) lines.push({ pts: st.pts, kind: st.style });
      for (const a of d.arcs) {
        const pts: Point[] = [];
        for (let i = 0; i <= 24; i++) {
          const r = ((a.rotation + (a.angle * i) / 24) * Math.PI) / 180;
          pts.push({ x: a.center.x + a.radius * Math.cos(r), y: a.center.y + a.radius * Math.sin(r) });
        }
        lines.push({ pts, kind: a.dash ? 'dash' : 'thin' });
      }
    } else {
      const inset = (og.oMax - og.oMin) * 0.2;
      for (const t of [og.oMin + inset, (og.oMin + og.oMax) / 2, og.oMax - inset]) lines.push({ pts: [P(part.s0, t), P(part.s1, t)], kind: 'glass' });
    }
  }
  const ts = lines.flatMap((l) => l.pts.map((p) => p.y));
  const tMin = Math.min(og.oMin, ...ts) - 120;
  const tMax = Math.max(og.oMax, ...ts) + 120;
  const mid = (og.oMin + og.oMax) / 2;
  const sMid = (door.s0 + door.s1) / 2;

  // четверти для клика
  const mech = doorMechanism(o);
  const regions: { s: [number, number]; t: [number, number]; patch: Patch }[] = [];
  const sHalves: [number, number, Opening['hinge']][] = [
    [door.s0, sMid, 'start'],
    [sMid, door.s1, 'end'],
  ];
  const tHalves: [number, number, Opening['swing']][] = [
    [tMin, mid, 'min'],
    [mid, tMax, 'max'],
  ];
  if (o.kind === 'door' && mech === 'double') for (const [t0, t1, swing] of tHalves) regions.push({ s: [door.s0, door.s1], t: [t0, t1], patch: { swing } });
  else if (o.kind === 'door' && mech === 'pocket') for (const [s0, s1, hinge] of sHalves) regions.push({ s: [s0, s1], t: [tMin, tMax], patch: { hinge } });
  else for (const [s0, s1, hinge] of sHalves) for (const [t0, t1, swing] of tHalves) regions.push({ s: [s0, s1], t: [t0, t1], patch: { hinge, swing } });
  const current = (r: (typeof regions)[number]) => (r.patch.hinge ?? o.hinge) === o.hinge && (r.patch.swing ?? o.swing) === o.swing;

  const lab = sides
    ? [
        { at: P(sMid, tMin - 160), text: sides.min },
        { at: P(sMid, tMax + 160), text: sides.max },
      ]
    : [];
  // рамка по повёрнутым точкам
  const all = [P(0, og.oMin), P(L, og.oMin), P(0, og.oMax), P(L, og.oMax), P(door.s0, tMin), P(door.s1, tMax), ...lab.map((l) => l.at)].map(R);
  const xs = all.map((p) => p.x);
  const ys = all.map((p) => p.y);
  const pad = 140;
  const x0 = Math.min(...xs) - pad;
  const y0 = Math.min(...ys) - pad;
  const vw = Math.max(...xs) - x0 + pad;
  const vh = Math.max(...ys) - y0 + pad;
  const font = Math.max(vw, vh) * 0.05;
  const poly = (pts: Point[]) =>
    pts
      .map(R)
      .map((p) => `${p.x},${p.y}`)
      .join(' ');
  const rect = (s0: number, s1: number, t0: number, t1: number) => poly([P(s0, t0), P(s1, t0), P(s1, t1), P(s0, t1)]);

  return (
    <svg className="sketch door-scheme" viewBox={`${x0} ${y0} ${vw} ${vh}`} width="100%" style={{ maxHeight: 220 }} role="img" aria-label="Схема открывания">
      {regions.map((r, i) => (
        <polygon key={`r${i}`} className={`scheme-zone ${current(r) ? 'active' : ''}`} points={rect(r.s[0], r.s[1], r.t[0], r.t[1])} onClick={() => onChange(r.patch)} />
      ))}
      <polygon points={rect(0, og.s0, og.oMin, og.oMax)} fill="#c9ccd2" stroke={INK} vectorEffect="non-scaling-stroke" pointerEvents="none" />
      <polygon points={rect(og.s1, L, og.oMin, og.oMax)} fill="#c9ccd2" stroke={INK} vectorEffect="non-scaling-stroke" pointerEvents="none" />
      {lines.map((l, i) => (
        <polyline
          key={i}
          points={poly(l.pts)}
          fill="none"
          stroke={l.kind === 'glass' ? GLASS : INK}
          strokeWidth={l.kind === 'leaf' ? 2.5 : l.kind === 'glass' ? 2 : 1}
          strokeDasharray={l.kind === 'dash' ? '5 4' : undefined}
          vectorEffect="non-scaling-stroke"
          pointerEvents="none"
        />
      ))}
      {lab.map((l, i) => {
        const p = R(l.at);
        return (
          <text key={`l${i}`} x={p.x} y={p.y} fontSize={font} textAnchor="middle" dominantBaseline="middle" fill="#4a5059" pointerEvents="none">
            {l.text}
          </text>
        );
      })}
    </svg>
  );
}

/** Окно с балконной дверью спереди: части отдельно, створки, подоконник, размеры. */
export function WindowScheme({ o }: { o: OpeningValue }) {
  const bd = o.balconyDoor;
  const parts: { kind: 'window' | 'door'; w: number }[] = bd
    ? bd.side === 'start'
      ? [
          { kind: 'door', w: bd.width },
          { kind: 'window', w: o.width },
        ]
      : [
          { kind: 'window', w: o.width },
          { kind: 'door', w: bd.width },
        ]
    : [{ kind: 'window', w: o.width }];
  const total = parts.reduce((a, p) => a + p.w, 0);
  const top = Math.max(o.sill + o.height, bd?.height ?? 0);
  const W = 240;
  const H = 150;
  const k = Math.min((W - 40) / total, (H - 10) / top);
  const ox = (W - total * k) / 2;
  const floor = H;
  let x = ox;
  return (
    <svg className="sketch" viewBox={`0 0 ${W} ${H + 30}`} width="100%" role="img" aria-label="Эскиз окна">
      <rect x="0" y="0" width={W} height={H} fill="#eceae6" />
      {parts.map((p, i) => {
        const px = x;
        x += p.w * k;
        const pw = p.w * k;
        const y1 = p.kind === 'door' ? floor : floor - o.sill * k;
        const ph = (p.kind === 'door' ? (bd?.height ?? 0) : o.height) * k;
        const n = p.kind === 'door' ? 1 : Math.max(1, o.sections);
        return (
          <g key={i}>
            <rect x={px} y={y1 - ph} width={pw} height={ph} fill="#dcecf6" stroke={INK} strokeWidth="1.5" />
            {Array.from({ length: n - 1 }, (_, j) => (
              <line key={j} x1={px + (pw * (j + 1)) / n} y1={y1 - ph} x2={px + (pw * (j + 1)) / n} y2={y1} stroke={INK} />
            ))}
            {p.kind === 'door' && <rect x={px + pw * 0.12} y={y1 - ph * 0.35} width={pw * 0.76} height={ph * 0.3} fill="#ffffff" stroke={INK} strokeWidth="0.6" />}
            <text x={px + pw / 2} y={H + 12} textAnchor="middle" fontSize="10" fill="#4a5059">
              {Math.round(p.w)}
            </text>
            <text x={px + pw / 2} y={H + 24} textAnchor="middle" fontSize="9" fill="#6b7280">
              {p.kind === 'door' ? 'дверь' : `окно, створок ${n}`}
            </text>
          </g>
        );
      })}
      <line x1="0" y1={floor} x2={W} y2={floor} stroke={INK} />
    </svg>
  );
}
