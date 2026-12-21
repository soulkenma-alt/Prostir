import { Fragment } from 'react';
import { Circle, Group, Line, Text } from 'react-konva';
import { outsideWalls, visibleFaceSegments } from '../geometry/walls/faceVisibility';
import type { WallGeom, WallGeometry } from '../geometry/walls/joints';
import { cutPolygon, cutSegment, wallPlanCuts } from '../geometry/walls/wallCuts';
import { add, dist, normalize, scale as scaleVec, sub } from '../geometry/vec';
import type { Id, Point, Variant } from '../model/types';
import { COLORS, FONT, flat } from './style';

interface Props {
  variant: Variant;
  geom: WallGeometry;
  scale: number;
  selectedWalls: Id[];
  selectedNode: Id | null;
  /** Предпросмотр — полупрозрачные синие стены. */
  preview?: boolean;
  /** Стена под курсором — лёгкая подсветка. */
  hoverWall?: Id | null;
  /** Высота сечения плана (вырезы отверстий и ниш), мм. */
  cutZ?: number;
}

/** Подписи концов выбранной стены A и B — к ним привязан выбор опорной точки в панели. */
function EndLabels({ g, scale }: { g: WallGeom; scale: number }) {
  const d = normalize(sub(g.b, g.a));
  const off = 16 / scale;
  const r = 8 / scale;
  const items = [
    { t: 'A', p: add(g.a, scaleVec(d, -off)) },
    { t: 'B', p: add(g.b, scaleVec(d, off)) },
  ];
  return (
    <>
      {items.map((it) => (
        <Group key={it.t} x={it.p.x} y={it.p.y}>
          <Circle radius={r} fill={COLORS.selection} />
          <Text
            text={it.t}
            fontSize={11 / scale}
            fontStyle="700"
            fontFamily={FONT}
            fill="#fff"
            width={2 * r}
            height={2 * r}
            offsetX={r}
            offsetY={r}
            align="center"
            verticalAlign="middle"
          />
        </Group>
      ))}
    </>
  );
}

/** Кресты демонтажа: квадраты на всю толщину стены через одну клетку. */
function demolishCrosses(g: WallGeom): [Point, Point][] {
  const [m0, m1] = g.minFace;
  const [x0, x1] = g.maxFace;
  const L = Math.min(dist(m0, m1), dist(x0, x1));
  const cell = Math.max(g.wall.thickness, 100);
  const n = Math.max(1, Math.floor(L / (2 * cell)));
  const pad = (L - n * cell - (n - 1) * cell) / 2;
  const at = (a: Point, b: Point, s: number) => add(a, scaleVec(normalize(sub(b, a)), s));
  const out: [Point, Point][] = [];
  for (let k = 0; k < n; k++) {
    const s0 = Math.max(0, pad + 2 * k * cell);
    const s1 = Math.min(L, s0 + cell);
    out.push([at(m0, m1, s0), at(x0, x1, s1)], [at(x0, x1, s0), at(m0, m1, s1)]);
  }
  return out;
}

export function WallsView({ variant, geom, scale, selectedWalls, selectedNode, preview, hoverWall, cutZ = 1000 }: Props) {
  // проёмы вырезаются из тела стены (а не закрашиваются цветом фона)
  const cuts = wallPlanCuts(variant, geom, cutZ);
  const segs = (id: Id, list: Point[][]) => list.flatMap((seg) => cutSegment(seg, cuts.get(id) ?? []));
  const all = [...geom.walls.values()];
  // условные границы рисуются только пунктиром
  // тонкие раньше толстых: где стены пары наложены, видна большая (при равной — несущая)
  const walls = all
    .filter((g) => g.wall.kind !== 'virtual' && !g.wall.demolish)
    .sort((a, b) => a.wall.thickness - b.wall.thickness || (a.wall.kind === 'bearing' ? 1 : 0) - (b.wall.kind === 'bearing' ? 1 : 0));
  const virtual = all.filter((g) => g.wall.kind === 'virtual');
  const demolished = all.filter((g) => g.wall.kind !== 'virtual' && g.wall.demolish);
  const faces = visibleFaceSegments(geom);
  const selected = new Set(selectedWalls);
  const fillOf = (kind: string) => (preview ? COLORS.preview : kind === 'bearing' ? COLORS.bearing : COLORS.partition);
  const edge = preview ? COLORS.selection : COLORS.wallEdge;

  const hubFill = (nodeId: Id) => {
    const edges = geom.nodeEdges.get(nodeId) ?? [];
    const anyBearing = edges.some((e) => variant.walls[e.wallId]?.kind === 'bearing');
    return fillOf(anyBearing ? 'bearing' : 'partition');
  };

  const handleNodes = new Set<Id>();
  for (const id of selectedWalls) {
    const w = variant.walls[id];
    if (w) {
      handleNodes.add(w.startNodeId);
      handleNodes.add(w.endNodeId);
    }
  }
  if (selectedNode) handleNodes.add(selectedNode);

  return (
    <Group listening={false}>
      {/* под демонтаж: контур штрихом и кресты, под настоящими стенами */}
      {demolished.map((g) => {
        const color = selected.has(g.wall.id) || preview ? COLORS.selection : COLORS.wallEdge;
        return (
          <Fragment key={`d-${g.wall.id}`}>
            <Line points={flat(g.polygon)} closed fill="#ffffff" stroke={color} strokeWidth={selected.has(g.wall.id) ? 2 : 1.2} dash={[6, 4]} strokeScaleEnabled={false} />
            {demolishCrosses(g).map((seg, i) => (
              <Line key={i} points={flat(seg)} stroke={color} strokeWidth={1} strokeScaleEnabled={false} />
            ))}
          </Fragment>
        );
      })}
      {/* обводка цветом заливки закрывает швы сглаживания между соседними стенами */}
      {walls.flatMap((g) =>
        cutPolygon(g.polygon, cuts.get(g.wall.id) ?? []).map((poly, i) => (
          <Line
            key={`${g.wall.id}-${i}`}
            points={flat(poly)}
            closed
            fill={fillOf(g.wall.kind)}
            stroke={preview ? undefined : fillOf(g.wall.kind)}
            strokeWidth={1}
            strokeScaleEnabled={false}
            perfectDrawEnabled={false}
          />
        )),
      )}
      {geom.hubs.map((h) => (
        <Line
          key={`hub-${h.nodeId}`}
          points={flat(h.polygon)}
          closed
          fill={hubFill(h.nodeId)}
          stroke={preview ? undefined : hubFill(h.nodeId)}
          strokeWidth={1}
          strokeScaleEnabled={false}
          perfectDrawEnabled={false}
        />
      ))}
      {walls.map((g) => (
        <Fragment key={`e-${g.wall.id}`}>
          {segs(g.wall.id, [...(faces.get(g.wall.id)?.min ?? []), ...(faces.get(g.wall.id)?.max ?? [])]).map((seg, i) => (
            <Line key={i} points={flat(seg)} stroke={edge} strokeWidth={1.2} strokeScaleEnabled={false} />
          ))}
          {segs(g.wall.id, faces.get(g.wall.id)?.caps ?? []).map((seg, i) => (
            <Line key={`c${i}`} points={flat(seg)} stroke={edge} strokeWidth={1.2} strokeScaleEnabled={false} />
          ))}
        </Fragment>
      ))}
      {virtual.flatMap((g) =>
        // пунктир от грани до грани: часть внутри стен не рисуем
        outsideWalls(geom, g.a, g.b).map((seg, i) => (
        <Line
          key={`v-${g.wall.id}-${i}`}
          points={flat(seg)}
          stroke={selected.has(g.wall.id) ? COLORS.selection : preview ? COLORS.selection : COLORS.boundary}
          strokeWidth={selected.has(g.wall.id) ? 2.5 : 1.2}
          dash={g.wall.zone ? [2, 4] : [8, 5]}
          strokeScaleEnabled={false}
        />
        )),
      )}
      {hoverWall && !selected.has(hoverWall) && geom.walls.get(hoverWall) && (
        <Line
          points={flat(geom.walls.get(hoverWall)!.wall.kind === 'virtual' ? [geom.walls.get(hoverWall)!.a, geom.walls.get(hoverWall)!.b] : geom.walls.get(hoverWall)!.polygon)}
          closed={geom.walls.get(hoverWall)!.wall.kind !== 'virtual'}
          fill={COLORS.hoverFill}
          stroke={COLORS.hover}
          strokeWidth={1.5}
          strokeScaleEnabled={false}
        />
      )}
      {walls
        .filter((g) => selected.has(g.wall.id))
        .map((g) => (
          <Fragment key={`s-${g.wall.id}`}>
            <Line points={flat(g.polygon)} closed fill={COLORS.selectionFill} stroke={COLORS.selection} strokeWidth={2} strokeScaleEnabled={false} />
            {/* опорная линия — показывает, от какой грани отсчитывается толщина */}
            <Line points={flat([g.a, g.b])} stroke={COLORS.selection} strokeWidth={1} dash={[6, 4]} strokeScaleEnabled={false} />
          </Fragment>
        ))}
      {selectedWalls.length === 1 && geom.walls.get(selectedWalls[0]) && (
        <EndLabels g={geom.walls.get(selectedWalls[0])!} scale={scale} />
      )}
      {[...handleNodes].map((id) => {
        const n = variant.nodes[id];
        if (!n) return null;
        return (
          <Circle
            key={`n-${id}`}
            x={n.x}
            y={n.y}
            radius={(id === selectedNode ? 6 : 4.5) / scale}
            fill={id === selectedNode ? COLORS.selection : '#ffffff'}
            stroke={COLORS.selection}
            strokeWidth={1.5}
            strokeScaleEnabled={false}
          />
        );
      })}
    </Group>
  );
}
