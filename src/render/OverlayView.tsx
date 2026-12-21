import { Circle, Group, Label, Line, Rect, Tag, Text } from 'react-konva';
import { computeWallGeometry, type WallGeometry } from '../geometry/walls/joints';
import { BoxesView } from './BoxesView';
import { DimLine } from './DimLine';
import { FurnitureView, OrientMarks } from './FurnitureView';
import { OpeningsView } from './OpeningsView';
import type { Overlay } from '../store/editor';
import type { Point } from '../model/types';
import { COLORS, FONT, flat, readableAngleDeg } from './style';
import { WallsView } from './WallsView';

const NONE = new Set<string>();

/** Участок стены, к которой предмет встаёт спинкой: яркая полоса по грани и подпись «спинкой к стене» со стороны комнаты. */
function BackWallMark({ a, b, out, gap, scale }: { a: Point; b: Point; out: Point; gap?: number; scale: number }) {
  // отступ нижних от стены по профилю (место под трубы) — подписываем, чтобы зазор не казался ошибкой
  const text = gap ? `спинкой к стене · отступ ${Math.round(gap)} мм` : 'спинкой к стене';
  const px = (v: number) => v / scale;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const ang = readableAngleDeg(Math.atan2(dy, dx));
  // подпись — за спинкой, по ту сторону грани стены (не закрывает предмет и его размеры), по центру участка
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const fs = px(11);
  const w = fs * 0.58 * text.length + 2 * px(4);
  const h = fs + 2 * px(2);
  const at = { x: mid.x - out.x * (px(6) + h / 2), y: mid.y - out.y * (px(6) + h / 2) };
  return (
    <>
      <Line points={[a.x, a.y, b.x, b.y]} stroke={COLORS.align} strokeWidth={5} opacity={0.75} lineCap="round" strokeScaleEnabled={false} />
      <Label x={at.x} y={at.y} rotation={ang} offsetX={w / 2} offsetY={h / 2}>
        <Tag fill="rgba(255,255,255,0.92)" stroke={COLORS.align} strokeWidth={1} strokeScaleEnabled={false} cornerRadius={px(3)} />
        <Text text={text} width={w} align="center" fontSize={fs} padding={px(2)} fontFamily={FONT} fill={COLORS.align} fontStyle="600" />
      </Label>
    </>
  );
}

const PICK = '#1e6fff';
const PICK_HOVER = '#ff8a00';

/** «Собрать кухню» вручную: все стены, которые можно выбрать, — мягкой полосой; выбранные — ярко, с номером; под курсором — оранжевым с подсказкой. */
function WallPickMarks({ pick, scale }: { pick: NonNullable<Overlay['wallPick']>; scale: number }) {
  const px = (v: number) => v / scale;
  const mid = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const h = pick.hover;
  const hm = h && mid(h.a, h.b);
  const tip = h ? (h.picked ? 'Нажмите — убрать' : 'Нажмите — шкафы встанут здесь') : '';
  const fs = px(13);
  return (
    <>
      {pick.faces.map((f, i) => (
        <Line key={`pf${i}`} points={[f.a.x, f.a.y, f.b.x, f.b.y]} stroke={PICK} strokeWidth={9} opacity={0.22} lineCap="round" strokeScaleEnabled={false} />
      ))}
      {pick.picked.map((f, i) => (
        <Line key={`pp${i}`} points={[f.a.x, f.a.y, f.b.x, f.b.y]} stroke={PICK} strokeWidth={9} opacity={0.9} lineCap="round" strokeScaleEnabled={false} />
      ))}
      {h && <Line points={[h.a.x, h.a.y, h.b.x, h.b.y]} stroke={h.picked ? '#d93025' : PICK_HOVER} strokeWidth={11} opacity={0.85} lineCap="round" strokeScaleEnabled={false} />}
      {pick.picked.map((f, i) => {
        const m = mid(f.a, f.b);
        const c = { x: m.x + f.out.x * px(26), y: m.y + f.out.y * px(26) };
        return (
          <Group key={`pn${i}`} x={c.x} y={c.y}>
            <Circle radius={px(14)} fill={PICK} stroke="#fff" strokeWidth={2} strokeScaleEnabled={false} />
            <Text text={String(f.n)} x={px(-14)} y={px(-8)} width={px(28)} align="center" fontSize={px(16)} fontStyle="bold" fontFamily={FONT} fill="#fff" />
          </Group>
        );
      })}
      {h && hm && (
        <Label x={hm.x + h.out.x * px(58)} y={hm.y + h.out.y * px(58)} offsetX={fs * 9} offsetY={fs}>
          <Tag fill={h.picked ? '#d93025' : PICK_HOVER} cornerRadius={px(4)} />
          <Text text={tip} width={fs * 18} align="center" fontSize={fs} padding={px(4)} fontFamily={FONT} fill="#fff" fontStyle="600" />
        </Label>
      )}
    </>
  );
}

export function OverlayView({ overlay, scale, geom }: { overlay: Overlay; scale: number; geom: WallGeometry }) {
  const px = (v: number) => v / scale;
  const snap = overlay.snap;
  const preview = overlay.previewVariant;

  return (
    <Group listening={false}>
      {preview && (
        <WallsView variant={preview} geom={computeWallGeometry(preview)} scale={scale} selectedWalls={[]} selectedNode={null} preview />
      )}
      {overlay.previewOpenings && <OpeningsView openings={overlay.previewOpenings} geom={geom} selectedId={null} preview />}
      {overlay.previewBoxes && <BoxesView boxes={overlay.previewBoxes} scale={scale} selectedIds={NONE} preview />}
      {overlay.previewFurniture && (
        <FurnitureView items={overlay.previewFurniture} scale={scale} selectedIds={NONE} preview />
      )}
      {overlay.orient?.map((f) => (
        <Group key={`o${f.id}`} x={f.x} y={f.y} rotation={f.rotation} opacity={0.85}>
          <OrientMarks f={f} scale={scale} />
        </Group>
      ))}
      {overlay.backWall && <BackWallMark {...overlay.backWall} scale={scale} />}
      {overlay.wallPick && <WallPickMarks pick={overlay.wallPick} scale={scale} />}
      {overlay.dims?.map((d, i) => <DimLine key={`d${i}`} from={d.from} to={d.to} text={d.text} scale={scale} />)}
      {overlay.outline && (
        <Line points={flat(overlay.outline)} closed stroke={COLORS.selection} strokeWidth={1.5} dash={[6, 4]} strokeScaleEnabled={false} />
      )}
      {overlay.path && overlay.path.length >= 2 && (
        <Line points={flat(overlay.path)} stroke={COLORS.selection} strokeWidth={1.5} dash={[6, 4]} strokeScaleEnabled={false} lineJoin="round" />
      )}
      {overlay.closeTarget && (
        <Circle x={overlay.closeTarget.x} y={overlay.closeTarget.y} radius={px(10)} stroke={COLORS.align} strokeWidth={2.5} fill="rgba(255,45,138,0.2)" strokeScaleEnabled={false} />
      )}
      {overlay.alignGuides?.map((g, i) => (
        <Line key={`ag${i}`} points={flat([g.from, g.to])} stroke={COLORS.align} strokeWidth={1.5} strokeScaleEnabled={false} />
      ))}
      {overlay.alignTargets?.map((p, i) => (
        <Circle key={`at${i}`} x={p.x} y={p.y} radius={px(7)} stroke={COLORS.align} strokeWidth={2} fill="rgba(255,45,138,0.15)" strokeScaleEnabled={false} />
      ))}
      {overlay.guides?.map((g, i) => (
        <Line key={`g${i}`} points={flat([g.from, g.to])} stroke={COLORS.snap} strokeWidth={1} dash={[5, 4]} strokeScaleEnabled={false} />
      ))}
      {overlay.markers?.map((m, i) => (
        <Circle key={`m${i}`} x={m.x} y={m.y} radius={px(4)} fill="#fff" stroke={COLORS.selection} strokeWidth={1.5} strokeScaleEnabled={false} />
      ))}
      {snap && snap.kind !== 'none' && (
        <Group x={snap.point.x} y={snap.point.y}>
          {(snap.kind === 'node' || snap.kind === 'corner') && <Rect x={px(-6)} y={px(-6)} width={px(12)} height={px(12)} stroke={COLORS.snap} strokeWidth={2} strokeScaleEnabled={false} />}
          {snap.kind === 'midpoint' && (
            <Line points={[0, px(-7), px(7), px(6), px(-7), px(6)]} closed stroke={COLORS.snap} strokeWidth={2} strokeScaleEnabled={false} />
          )}
          {snap.kind === 'wall' && (
            <>
              <Line points={[px(-6), px(-6), px(6), px(6)]} stroke={COLORS.snap} strokeWidth={2} strokeScaleEnabled={false} />
              <Line points={[px(-6), px(6), px(6), px(-6)]} stroke={COLORS.snap} strokeWidth={2} strokeScaleEnabled={false} />
            </>
          )}
          {(snap.kind === 'grid' || snap.kind === 'angle') && (
            <>
              <Line points={[px(-6), 0, px(6), 0]} stroke={COLORS.snap} strokeWidth={1.5} strokeScaleEnabled={false} />
              <Line points={[0, px(-6), 0, px(6)]} stroke={COLORS.snap} strokeWidth={1.5} strokeScaleEnabled={false} />
            </>
          )}
        </Group>
      )}
      {overlay.labels?.map((l, i) => (
        <Label key={`l${i}`} x={l.at.x} y={l.at.y} rotation={readableAngleDeg(l.angle ?? 0)}>
          <Tag fill="rgba(255,255,255,0.92)" stroke={COLORS.selection} strokeWidth={1} strokeScaleEnabled={false} cornerRadius={px(3)} />
          <Text text={l.text} fontSize={px(12)} padding={px(3)} fontFamily={FONT} fill={COLORS.selection} fontStyle="600" />
        </Label>
      ))}
    </Group>
  );
}
