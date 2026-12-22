import { Fragment } from 'react';
import { Arc, Group, Line, Text } from 'react-konva';
import type { WallGeometry } from '../geometry/walls/joints';
import { doorDrawing } from '../geometry/walls/doors';
import { openingGeom, wallPoint, type OpeningGeom, type OpeningPart } from '../geometry/walls/openings';
import { secondDoor } from '../geometry/walls/secondDoor';
import { insideSide, trimPieces } from '../geometry/walls/openingTrim';
import { openingOutline, spansAt } from '../geometry/walls/openingProfile';
import { holeDepthRange } from '../geometry/walls/wallCuts';
import type { Id, Opening } from '../model/types';
import { COLORS, flat } from './style';
import { windowCells } from '../model/windowLayout';
import { postSquare } from '../geometry/walls/windowCorner';

interface Props {
  openings: Opening[];
  geom: WallGeometry;
  selectedId: Id | null;
  /** Призрак инструмента — синим. */
  preview?: boolean;
  /** С какой стороны стены комнаты (для наличников «изнутри», подоконника и значка входа). */
  roomSides?: Map<Id, { min: boolean; max: boolean }>;
  /** Высота сечения плана, мм: отверстия и ниши, которые его не пересекают, — пунктиром. */
  cutZ?: number;
}

const WALL_GAP = '#ffffff';
const GLASS = '#3d9ad1';

/** Условные обозначения проёмов (ДСТУ Б А.2.4-7 / ГОСТ 21.201): вырез в стене, четверти, полотно и дуга двери, переплёт окна. */
export function OpeningsView({ openings, geom, selectedId, preview, roomSides, cutZ = 1000 }: Props) {
  return (
    <Group listening={false}>
      {openings.map((o) => {
        const og = openingGeom(geom, o);
        if (!og) return null;
        const color = preview ? COLORS.selection : COLORS.wallEdge;
        const inside = insideSide(o, roomSides?.get(o.wallId));
        const trim = trimPieces(og, inside);
        if (o.kind === 'hole')
          return (
            <Group key={o.id} opacity={preview ? 0.8 : 1}>
              <HoleSymbol og={og} cutZ={cutZ} color={color} preview={!!preview} />
              {(o.id === selectedId || preview) && <Line points={flat(holeQuad(og))} closed stroke={COLORS.selection} strokeWidth={2} strokeScaleEnabled={false} dash={preview ? [6, 4] : undefined} />}
            </Group>
          );
        return (
          <Group key={o.id} opacity={preview ? 0.8 : 1}>
            {/* стена вырезана в WallsView; у призрака инструмента выреза ещё нет — закрыть стену под ним */}
            {preview && <Line points={flat(og.cut)} closed fill={WALL_GAP} />}
            {og.parts.map((part, i) => (
              <PartSymbol key={i} og={og} part={part} color={color} />
            ))}
            {/* откосы на краях проёма и между частями блока; у углового остекления — стойка в углу вместо откоса */}
            {[og.corner?.start ? null : og.s0, ...og.parts.slice(1).map((p) => p.s0), og.corner?.end ? null : og.s1].map((s, i) =>
              s === null ? null : <Line key={`j${i}`} points={flat([wallPoint(og, s, og.oMin), wallPoint(og, s, og.oMax)])} stroke={color} strokeWidth={1.2} strokeScaleEnabled={false} />,
            )}
            {[og.corner?.start, og.corner?.end].map((j, i) => j?.lead && <Line key={`p${i}`} points={flat(postSquare(og, j))} closed fill={color} strokeScaleEnabled={false} />)}
            {/* наличники и подоконник — тонкие выступы на гранях стены */}
            {trim.map((t, i) => (
              <Line key={`t${i}`} points={flat(t.poly)} closed fill="#ffffff" stroke={color} strokeWidth={t.kind === 'sill' ? 0.8 : 1} strokeScaleEnabled={false} />
            ))}
            {o.kind === 'door' && o.entrance && <EntranceMark og={og} inside={inside} color={color} />}
            {(o.id === selectedId || preview) && <Line points={flat(og.cut)} closed stroke={COLORS.selection} strokeWidth={2} strokeScaleEnabled={false} dash={preview ? [6, 4] : undefined} />}
          </Group>
        );
      })}
    </Group>
  );
}

/** Импосты окна на плане: границы створок среднего ряда внутри части (21.12.2026). */
function mullionsIn(og: OpeningGeom, s0: number, s1: number): number[] {
  return windowCells(og.opening)
    .filter((c) => c.row === 'main' && !c.overDoor)
    .map((c) => og.s0 + c.x1)
    .filter((s) => s > s0 + 1 && s < s1 - 1);
}

/** Часть окна с угловым остеклением — до угловой стойки. */
function glassRange(og: OpeningGeom, part: OpeningPart): [number, number] {
  const a = Math.abs(part.s0 - og.s0) < 0.5 && og.corner?.start ? og.corner.start.glassS : part.s0;
  const b = Math.abs(part.s1 - og.s1) < 0.5 && og.corner?.end ? og.corner.end.glassS : part.s1;
  return [a, b];
}

function PartSymbol({ og, part: part0, color }: { og: OpeningGeom; part: OpeningPart; color: string }) {
  const { oMin, oMax } = og;
  const [g0, g1] = part0.kind === 'window' ? glassRange(og, part0) : [part0.s0, part0.s1];
  const part = { ...part0, s0: g0, s1: g1 };
  const ms = part.kind === 'window' ? mullionsIn(og, part.s0, part.s1) : [];
  if (part.kind === 'window' && og.block) {
    // место рамы в стене известно: края подоконной части — по граням стены, рама — там, где стоит
    const [b0, b1] = og.block;
    const ln = (key: string, s0: number, t0: number, s1: number, t1: number, w: number) => (
      <Line key={key} points={flat([wallPoint(og, s0, t0), wallPoint(og, s1, t1)])} stroke={color} strokeWidth={w} strokeScaleEnabled={false} />
    );
    return (
      <>
        {[oMin, oMax].map((t, i) => ln(`e${i}`, part.s0, t, part.s1, t, 0.7))}
        {[b0, (b0 + b1) / 2, b1].map((t, i) => ln(`b${i}`, part.s0, t, part.s1, t, i === 1 ? 1.4 : 1))}
        {ms.map((s, i) => ln(`m${i}`, s, b0, s, b1, 1))}
      </>
    );
  }
  if (part.kind === 'window') {
    // рама по граням + стекло посередине, импосты между створками
    const mid = (oMin + oMax) / 2;
    const inset = (oMax - oMin) * 0.18;
    return (
      <>
        {[oMin + inset, mid, oMax - inset].map((t, i) => (
          <Line key={i} points={flat([wallPoint(og, part.s0, t), wallPoint(og, part.s1, t)])} stroke={color} strokeWidth={i === 1 ? 1.4 : 1} strokeScaleEnabled={false} />
        ))}
        {ms.map((s, i) => {
          return <Line key={`m${i}`} points={flat([wallPoint(og, s, oMin + inset), wallPoint(og, s, oMax - inset)])} stroke={color} strokeWidth={1} strokeScaleEnabled={false} />;
        })}
      </>
    );
  }
  if (part.kind === 'door') {
    const d = doorDrawing(og, part);
    const entrance = og.opening.kind === 'door' && og.opening.entrance;
    return (
      <Fragment>
        {/* коробка — на своём месте в толще стены */}
        {[og.block, secondDoor(og)?.block].flatMap((bl, k) =>
          !bl
            ? []
            : [
                [part.s0, part.s0 + 40],
                [part.s1 - 40, part.s1],
              ].map(([s0, s1], i) => (
                <Line
                  key={`f${k}-${i}`}
                  points={flat([wallPoint(og, s0, bl[0]), wallPoint(og, s1, bl[0]), wallPoint(og, s1, bl[1]), wallPoint(og, s0, bl[1])])}
                  closed
                  fill={WALL_GAP}
                  stroke={color}
                  strokeWidth={1}
                  strokeScaleEnabled={false}
                />
              )),
        )}
        {d.strokes.map((st, i) => (
          <Line
            key={i}
            points={flat(st.pts)}
            stroke={st.style === 'glass' ? GLASS : color}
            strokeWidth={st.style === 'leaf' ? (entrance ? 3 : 2) : st.style === 'glass' ? 2.5 : 1}
            dash={st.style === 'dash' ? [6, 4] : undefined}
            strokeScaleEnabled={false}
          />
        ))}
        {d.arcs.map((a, i) => (
          <Arc
            key={`a${i}`}
            x={a.center.x}
            y={a.center.y}
            innerRadius={a.radius}
            outerRadius={a.radius}
            angle={a.angle}
            rotation={a.rotation}
            stroke={color}
            strokeWidth={0.8}
            dash={a.dash ? [6, 4] : undefined}
            strokeScaleEnabled={false}
          />
        ))}
      </Fragment>
    );
  }
  // арка / скругление — над проёмом (по чертёжным правилам: пунктир по оси стены)
  if (og.opening.shape && og.opening.shape !== 'rect') {
    const mid = (oMin + oMax) / 2;
    return <Line points={flat([wallPoint(og, part.s0, mid), wallPoint(og, part.s1, mid)])} stroke={color} strokeWidth={1} dash={[6, 4]} strokeScaleEnabled={false} />;
  }
  return null; // проём без заполнения — только вырез и откосы
}

/**
 * Отверстие / ниша на плане: пересекает сечение — откосы по краям среза (у ниши ещё задняя стенка на глубине);
 * выше или ниже сечения — пунктир по контуру выреза (как поднятый короб).
 */
function HoleSymbol({ og, cutZ, color, preview }: { og: OpeningGeom; cutZ: number; color: string; preview: boolean }) {
  const o = og.opening;
  const [t0, t1] = holeDepthRange(og);
  const ta = Math.max(t0, og.oMin);
  const tb = Math.min(t1, og.oMax);
  const recess = o.cut?.kind === 'recess' ? o.cut : null;
  const back = recess ? (recess.side === 'max' ? ta : tb) : null;
  const spans = spansAt(openingOutline(o), cutZ);
  const quad = (s0: number, s1: number) => [wallPoint(og, s0, ta), wallPoint(og, s1, ta), wallPoint(og, s1, tb), wallPoint(og, s0, tb)];
  if (!spans.length) return <Line points={flat(quad(og.s0, og.s1))} closed stroke={color} strokeWidth={1} dash={[6, 4]} strokeScaleEnabled={false} />;
  return (
    <>
      {preview && spans.map(([x0, x1], i) => <Line key={`f${i}`} points={flat(quad(og.s0 + x0, og.s0 + x1))} closed fill={WALL_GAP} />)}
      {spans.flatMap(([x0, x1], i) => [
        ...[x0, x1].map((x, k) => <Line key={`j${i}-${k}`} points={flat([wallPoint(og, og.s0 + x, ta), wallPoint(og, og.s0 + x, tb)])} stroke={color} strokeWidth={1.2} strokeScaleEnabled={false} />),
        back !== null ? <Line key={`b${i}`} points={flat([wallPoint(og, og.s0 + x0, back), wallPoint(og, og.s0 + x1, back)])} stroke={color} strokeWidth={1.2} strokeScaleEnabled={false} /> : null,
      ])}
    </>
  );
}

/** Отверстие в толще стены: ниша — только на свою глубину. */
function holeQuad(og: OpeningGeom) {
  const [t0, t1] = holeDepthRange(og);
  return [wallPoint(og, og.s0, t0), wallPoint(og, og.s1, t0), wallPoint(og, og.s1, t1), wallPoint(og, og.s0, t1)];
}

/** Значок входной двери: залитый треугольник снаружи, остриём в квартиру, и подпись «Вход». */
function EntranceMark({ og, inside, color }: { og: OpeningGeom; inside: 'min' | 'max'; color: string }) {
  const sg = inside === 'max' ? -1 : 1; // наружу — от комнаты
  const outer = inside === 'max' ? og.oMin : og.oMax;
  const sm = (og.s0 + og.s1) / 2;
  const t0 = outer + sg * 120; // остриё — у грани (за наличником)
  const t1 = outer + sg * 380;
  const tri = [wallPoint(og, sm, t0), wallPoint(og, sm - 150, t1), wallPoint(og, sm + 150, t1)];
  // подпись горизонтальная: у вертикальной стены отходит от треугольника на половину своей ширины, а не высоты
  const lab = wallPoint(og, sm, t1 + sg * (90 + 130 * Math.abs(og.n.x)));
  return (
    <>
      <Line points={flat(tri)} closed fill={color} stroke={color} strokeWidth={1} strokeScaleEnabled={false} />
      <Text x={lab.x - 300} y={lab.y - 70} width={600} align="center" text="Вход" fontSize={140} fontStyle="bold" fill={color} />
    </>
  );
}
