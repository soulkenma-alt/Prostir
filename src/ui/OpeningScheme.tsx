// Наглядные схемы проёма в панели: направление открывания двери (вид сверху, кликабельные четверти)
// и окно с балконной дверью (вид спереди). Рисунок строится той же геометрией, что и план.
import { doorDrawing, doorMechanism } from '../geometry/walls/doors';
import type { WallGeom, WallGeometry } from '../geometry/walls/joints';
import { openingGeom } from '../geometry/walls/openings';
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
  roomSides,
  onChange,
}: {
  o: OpeningValue;
  wall?: Pick<Wall, 'thickness' | 'alignment'>;
  /** Направление стены на плане, радианы. */
  angle?: number;
  /** С каких сторон стены комнаты — от них отсчитано место окна в стене. */
  roomSides?: { min: boolean; max: boolean };
  /** Что по сторонам стены (названия комнат). */
  sides?: { min: string; max: string };
  onChange: (patch: Patch) => void;
}) {
  const L = openingTotalWidth(o) + 2 * MARGIN;
  const w: Wall = { id: 's', startNodeId: 'a', endNodeId: 'b', thickness: wall?.thickness ?? 150, alignment: wall?.alignment ?? 'center', kind: 'partition' } as Wall;
  const wg = { wall: w, a: { x: 0, y: 0 }, b: { x: L, y: 0 }, length: L } as WallGeom;
  const og = openingGeom({ walls: new Map([['s', wg]]), ...(roomSides ? { roomSides: new Map([['s', roomSides]]) } : {}) } as WallGeometry, { ...o, id: 's', wallId: 's', offset: L / 2 } as Opening);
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
      for (const t of og.block ? [og.block[0], (og.block[0] + og.block[1]) / 2, og.block[1]] : [og.oMin + inset, (og.oMin + og.oMax) / 2, og.oMax - inset]) lines.push({ pts: [P(part.s0, t), P(part.s1, t)], kind: 'glass' });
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

