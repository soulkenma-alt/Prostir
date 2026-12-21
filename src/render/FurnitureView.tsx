import { defaultSinkObject, hobZoneSpots, hobZonesOf, sinkBowls, sinkOutline, sinkWingRect, type SinkObjectSpec } from '../model/kitchenAppliance';
import { Fragment } from 'react';
import type { ReactNode } from 'react';
import { Circle, Ellipse, Group, Line, Rect, Text } from 'react-konva';
import { frontZone } from '../geometry/furniture/furniture';
import { cabinetOf, cabinetTopLook } from '../model/cabinet';
import { cabinetParts, cornerBodyOutline } from '../geometry/furniture/cabinetParts';
import { discPoly, mechanismGeom, mechanismMoving } from '../geometry/kitchen/mechanism';
import { catalogEntry, type SymbolKind } from '../model/catalog';
import type { FurnitureItem, Id } from '../model/types';
import { COLORS, FONT, flat } from './style';
import { paramGeom, type ParamGeom } from '../geometry/families';

interface Props {
  items: FurnitureItem[];
  scale: number;
  selectedIds: Set<Id>;
  preview?: boolean;
  hoverId?: Id | null;
  /** Дуги открывания дверей корпусной мебели. */
  showOpening?: boolean;
}

/** Мебель: нижний ярус, затем верхние шкафы пунктиром поверх. */
export function FurnitureView({ items, scale, selectedIds, preview, hoverId, showOpening = true }: Props) {
  const sorted = [...items].sort((a, b) => a.elevation - b.elevation);
  // подписи техники в одном шкафу (духовка + СВЧ в пенале) — друг под другом, а не одна на другой; шкаф с техникой без своей «ВТ» (14.12.2026)
  const hosting = new Set(items.filter((f) => f.host).map((f) => f.host!.cabinetId));
  // техника одного шкафа: подписи столбиком по центру шкафа (свои центры и размеры у приборов разные — подписи налезали)
  const stacked = new Map<string, FurnitureItem[]>();
  for (const cid of hosting) {
    const list = items.filter((f) => f.host?.cabinetId === cid && SYMBOL_LABEL[catalogEntry(f.type)?.symbol ?? 'box']).sort((a, b) => b.elevation - a.elevation);
    if (list.length > 1) stacked.set(cid, list);
  }
  const inStack = new Set([...stacked.values()].flat().map((f) => f.id));
  return (
    <Group listening={false} opacity={preview ? 0.6 : 1}>
      {sorted.map((f) => {
        const selected = selectedIds.has(f.id);
        const color = preview || selected ? COLORS.selection : COLORS.furniture;
        // поднятое и встроенное в нишу шкафа — пунктиром (видно сквозь шкаф)
        const upper = f.elevation >= 300 || !!f.host;
        const cab = cabinetOf(f);
        // тумба под мойку без своей мойки — как обычный нижний шкаф (мойка, если есть, — отдельным предметом)
        const symbol0 = catalogEntry(f.type)?.symbol ?? 'box';
        const symbol = symbol0 === 'kitchenSink' && cab?.sinkOff && !cab.sink ? 'kitchenCabinet' : symbol0;
        // заливка корпусной мебели — цветом корпуса сверху (осветлённым, чтобы обозначение читалось); по умолчанию — белая
        const top = cab ? cabinetTopLook(cab) : null;
        const fill = top ? lighten(top.color, 0.35) : COLORS.furnitureFill;
        const pg = cab ? null : paramGeom(f);
        return (
          <Group key={f.id}>
            {selected && f.clearance > 0 && <Line points={flat(frontZone(f, f.clearance))} closed stroke={COLORS.selection} strokeWidth={1} dash={[4, 4]} strokeScaleEnabled={false} />}
            <Group x={f.x} y={f.y} rotation={f.rotation}>
              {pg ? (
                <ParamSymbol g={pg} color={color} upper={upper} selected={selected || !!preview} />
              ) : cabinetOf(f)?.shape || cabinetOf(f)?.corner ? (
                <CabinetOutline f={f} color={color} upper={upper} fill={fill} />
              ) : (
                <Symbol
                  kind={symbol}
                  w={f.width}
                  d={f.depth}
                  color={color}
                  upper={upper}
                  fill={fill}
                  sink={f.sinkObj}
                  noLabel={(symbol === 'kitchenAppliance' && hosting.has(f.id)) || inStack.has(f.id)}
                  zones={symbol === 'kitchenHob' || symbol === 'stove' ? (f.type === 'kitchen-hob' ? 4 : hobZonesOf(f)) : undefined}
                />
              )}
              {showOpening && <CabinetOpening f={f} color={color} />}
              {selected && cab?.mechanism && <MechanismPath f={f} />}
              {!selected && f.id === hoverId && (
                <Rect x={-f.width / 2} y={-f.depth / 2} width={f.width} height={f.depth} fill={COLORS.hoverFill} stroke={COLORS.hover} strokeWidth={1.5} strokeScaleEnabled={false} />
              )}
              {/* выбранный — сплошной контур чуть снаружи; новый (ещё не поставлен) — пунктиром */}
              {preview && <OrientMarks f={f} scale={scale} />}
              {(selected || preview) && (
                <Rect
                  x={-f.width / 2 - 3 / scale}
                  y={-f.depth / 2 - 3 / scale}
                  width={f.width + 6 / scale}
                  height={f.depth + 6 / scale}
                  stroke={COLORS.selection}
                  strokeWidth={preview ? 1.5 : 2}
                  dash={preview ? [6, 4] : undefined}
                  strokeScaleEnabled={false}
                />
              )}
            </Group>
            {selected && !preview && <NameLabel f={f} scale={scale} />}
          </Group>
        );
      })}
      {[...stacked.entries()].map(([cid, list]) => {
        const cab = items.find((x) => x.id === cid);
        if (!cab) return null;
        const size = Math.min(cab.width, cab.depth) * 0.22;
        const color = preview || selectedIds.has(cid) || list.some((x) => selectedIds.has(x.id)) ? COLORS.selection : COLORS.furniture;
        return (
          <Group key={'stack' + cid} x={cab.x} y={cab.y} rotation={cab.rotation}>
            {list.map((f, i) => (
              <Text
                key={f.id}
                x={-cab.width / 2}
                y={(i - (list.length - 1) / 2) * size * 1.2 - size / 2}
                width={cab.width}
                align="center"
                text={SYMBOL_LABEL[catalogEntry(f.type)?.symbol ?? 'box']}
                fontSize={size}
                fontFamily={FONT}
                fill={color}
              />
            ))}
          </Group>
        );
      })}
    </Group>
  );
}

/** Подписи техники на плане — те же, что в обозначениях. */
const SYMBOL_LABEL: Partial<Record<SymbolKind, string>> = { oven: 'Д', microwave: 'СВЧ', fridge: 'Х', fridgeBuiltIn: 'Х', dishwasher: 'ПМ', hood: 'В' };

/**
 * Параметрический предмет на плане — вид сверху из тех же деталей, что в 3D (нижние раньше верхних, верхние закрывают),
 * плюс пометки (ход механизма пунктиром). Заливка — цветом детали (осветлённым), как у корпусной мебели.
 */
function ParamSymbol({ g, color, upper, selected }: { g: ParamGeom; color: string; upper: boolean; selected: boolean }) {
  const parts = g.parts.filter((p) => !p.noPlan && (p.opacity === undefined || p.opacity > 0.2)).sort((a, b) => a.z1 - b.z1);
  return (
    <>
      {parts.map((p, i) => (
        <Line
          key={i}
          points={flat(p.poly)}
          closed
          fill={upper ? undefined : lighten(p.color, selected ? 0.55 : 0.35)}
          stroke={color}
          strokeWidth={1}
          dash={upper ? [6, 4] : undefined}
          strokeScaleEnabled={false}
        />
      ))}
      {g.marks.map((m, i) => (
        <Line key={'m' + i} points={flat(m.pts)} closed={m.closed} stroke={color} strokeWidth={1} dash={m.dash ? [5, 4] : undefined} strokeScaleEnabled={false} />
      ))}
    </>
  );
}

/**
 * Пометки ориентации у предмета, который ставят или переносят (в его локальных осях): толстая линия по спинке
 * и стрелка-«галочка» перед фасадом — видно, какой стороной он встанет к стене.
 */
export function OrientMarks({ f, scale }: { f: FurnitureItem; scale: number }) {
  const px = (v: number) => v / scale;
  const d = f.depth / 2;
  const w = f.width / 2;
  const a = Math.min(px(9), w * 0.6);
  const y0 = d + px(5);
  return (
    <>
      <Line points={[-w, -d, w, -d]} stroke={COLORS.selection} strokeWidth={4} lineCap="round" strokeScaleEnabled={false} />
      <Line points={[-a, y0, 0, y0 + a * 0.8, a, y0]} stroke={COLORS.selection} strokeWidth={2} lineCap="round" lineJoin="round" strokeScaleEnabled={false} />
    </>
  );
}

function NameLabel({ f, scale }: { f: FurnitureItem; scale: number }) {
  const size = 11 / scale;
  const w = 220 / scale;
  return (
    <Text
      x={f.x - w / 2}
      y={f.y - size / 2}
      width={w}
      align="center"
      text={`${f.name}\n${Math.round(f.width)}×${Math.round(f.depth)}`}
      fontSize={size}
      lineHeight={1.2}
      fontFamily={FONT}
      fill={COLORS.selection}
      fontStyle="600"
    />
  );
}

interface SymbolProps {
  kind: SymbolKind;
  w: number;
  d: number;
  color: string;
  upper: boolean;
  /** Заливка контура (нижний ярус). */
  fill?: string;
  /** Мойка-объект: пресет чаш. */
  sink?: SinkObjectSpec;
  /** Варочная / плита: число зон нагрева. */
  zones?: number;
  /** Без подписи (шкаф, у которого техника в нише подписана сама). */
  noLabel?: boolean;
}

/** Условное обозначение в локальных осях: центр в (0,0), спинка сверху (y = −d/2), фасад снизу. */
function Symbol({ kind, w, d, color, upper, fill = COLORS.furnitureFill, sink, zones, noLabel }: SymbolProps) {
  const sw = 1;
  const x0 = -w / 2;
  const y0 = -d / 2;
  const line = (pts: number[], extra: Record<string, unknown> = {}) => <Line points={pts} stroke={color} strokeWidth={sw} strokeScaleEnabled={false} {...extra} />;
  const rect = (x: number, y: number, rw: number, rh: number, extra: Record<string, unknown> = {}) => (
    <Rect x={x} y={y} width={rw} height={rh} stroke={color} strokeWidth={sw} strokeScaleEnabled={false} {...extra} />
  );
  const label = (text: string) => {
    if (noLabel) return null;
    const size = Math.min(w, d) * 0.28;
    return <Text key={'lbl' + text} x={-w / 2} y={-size / 2} width={w} align="center" text={text} fontSize={size} fontFamily={FONT} fill={color} />;
  };
  const outline = rect(x0, y0, w, d, upper ? { dash: [6, 4] } : { fill });
  const m = Math.min(w, d);
  const parts: ReactNode[] = [];

  switch (kind) {
    case 'bed': {
      const ph = d * 0.13;
      const py = y0 + d * 0.05;
      if (w >= 1200) {
        const pw = w / 2 - w * 0.08;
        parts.push(rect(x0 + w * 0.05, py, pw, ph, { cornerRadius: ph * 0.3 }), rect(w * 0.03, py, pw, ph, { cornerRadius: ph * 0.3 }));
      } else parts.push(rect(x0 + w * 0.1, py, w * 0.8, ph, { cornerRadius: ph * 0.3 }));
      const by = y0 + d * 0.26;
      parts.push(line([x0, by, -x0, by]), line([-x0 - w * 0.35, by, -x0, by + w * 0.35 * 0.6]));
      break;
    }
    case 'sofa':
    case 'armchair': {
      const back = d * 0.24;
      const arm = Math.min(w * 0.12, 200);
      parts.push(rect(x0, y0, w, back), rect(x0, y0 + back, arm, d - back), rect(-x0 - arm, y0 + back, arm, d - back));
      break;
    }
    case 'tableRound':
      return <Ellipse radiusX={w / 2} radiusY={d / 2} stroke={color} strokeWidth={sw} strokeScaleEnabled={false} fill={COLORS.furnitureFill} />;
    case 'chair':
      parts.push(rect(x0, y0, w, d * 0.16));
      break;
    case 'wardrobe':
      parts.push(line([x0, -y0 - d * 0.08, -x0, -y0 - d * 0.08]), line([x0, y0, -x0, -y0], { dash: [5, 4] }), line([x0, -y0, -x0, y0], { dash: [5, 4] }));
      break;
    case 'chest':
    case 'nightstand':
    case 'tvStand':
    case 'kitchenCabinet':
      parts.push(line([x0, -y0 - d * 0.1, -x0, -y0 - d * 0.1]));
      if (kind === 'chest') parts.push(line([-w * 0.1, -y0 - d * 0.05, w * 0.1, -y0 - d * 0.05]));
      break;
    case 'washer':
      parts.push(<Circle key="c" radius={m * 0.34} stroke={color} strokeWidth={sw} strokeScaleEnabled={false} />);
      break;
    case 'fridge':
      parts.push(label('Х'));
      break;
    case 'dishwasher':
      parts.push(label('ПМ'));
      break;
    case 'bath': {
      const i = m * 0.1;
      parts.push(
        rect(x0 + i, y0 + i, w - 2 * i, d - 2 * i, { cornerRadius: (d - 2 * i) * 0.4 }),
        <Circle key="dr" x={x0 + w * 0.15} y={0} radius={m * 0.05} stroke={color} strokeWidth={sw} strokeScaleEnabled={false} />,
      );
      break;
    }
    case 'shower':
      parts.push(line([x0, y0, -x0, -y0]), line([x0, -y0, -x0, y0]), <Circle key="dr" radius={m * 0.06} stroke={color} strokeWidth={sw} strokeScaleEnabled={false} fill={COLORS.furnitureFill} />);
      break;
    case 'toilet': {
      // бачок у стены и чаша — как в ДСТУ/ГОСТ на санприборы
      const tank = d * 0.28;
      return (
        <>
          {rect(x0, y0, w, tank, { fill: COLORS.furnitureFill })}
          <Ellipse x={0} y={y0 + tank + (d - tank) / 2} radiusX={w / 2} radiusY={(d - tank) / 2} stroke={color} strokeWidth={sw} strokeScaleEnabled={false} fill={COLORS.furnitureFill} />
        </>
      );
    }
    case 'sinkBowl': {
      // мойка-объект: контур по форме (тот же, что в 3D) и чаши по пресету (§9.2)
      const spec = sink ?? defaultSinkObject();
      if ((spec.shape ?? 'rect') !== 'rect' && (spec.shape ?? 'rect') !== 'square')
        parts.push(<Line key="rim" points={sinkOutline(spec, w, d).flatMap((q) => [q.x, q.y])} closed stroke={color} strokeWidth={sw} strokeScaleEnabled={false} />);
      for (const [i, b] of sinkBowls(spec, w, d).entries())
        parts.push(
          b.r ? (
            <Ellipse key={`bowl${i}`} x={(b.x0 + b.x1) / 2} y={(b.y0 + b.y1) / 2} radiusX={(b.x1 - b.x0) / 2} radiusY={(b.y1 - b.y0) / 2} stroke={color} strokeWidth={sw} strokeScaleEnabled={false} />
          ) : (
            <Rect
              key={`bowl${i}`}
              x={b.x0}
              y={b.y0}
              width={b.x1 - b.x0}
              height={b.y1 - b.y0}
              cornerRadius={Math.min(40, (b.x1 - b.x0) / 4)}
              stroke={color}
              strokeWidth={sw}
              strokeScaleEnabled={false}
            />
          ),
        );
      // крыло — рифлёная сушка: рамка и продольные риски
      const wr = sinkWingRect(sink ?? defaultSinkObject(), w, d);
      if (wr) {
        parts.push(<Rect key="wing" x={wr.x0} y={wr.y0} width={wr.x1 - wr.x0} height={wr.y1 - wr.y0} cornerRadius={20} stroke={color} strokeWidth={sw} strokeScaleEnabled={false} dash={[30, 20]} />);
        for (let k = 1; k < 4; k++) {
          const xx = wr.x0 + ((wr.x1 - wr.x0) * k) / 4;
          parts.push(<Line key={`wl${k}`} points={[xx, wr.y0 + 40, xx, wr.y1 - 40]} stroke={color} strokeWidth={sw} strokeScaleEnabled={false} />);
        }
      }
      break;
    }
    case 'washbasin':
    case 'kitchenSink':
      parts.push(
        <Ellipse key="b" x={0} y={d * 0.05} radiusX={w * 0.34} radiusY={d * 0.3} stroke={color} strokeWidth={sw} strokeScaleEnabled={false} />,
        <Circle key="dr" x={0} y={d * 0.05} radius={m * 0.04} stroke={color} strokeWidth={sw} strokeScaleEnabled={false} />,
      );
      break;
    case 'stove':
    case 'kitchenHob': {
      // зоны нагрева — по числу у прибора (шкаф под варочную — четыре, как раньше)
      for (const z of hobZoneSpots(zones ?? 4, w, d)) parts.push(<Circle key={`${z.x},${z.y}`} x={z.x} y={z.y} radius={z.r} stroke={color} strokeWidth={sw} strokeScaleEnabled={false} />);
      break;
    }
    case 'kitchenUpper':
      parts.push(line([x0, y0, -x0, -y0], { dash: [6, 4] }), line([x0, -y0, -x0, y0], { dash: [6, 4] }));
      break;
    case 'kitchenCorner': {
      // угловой: Г-образная столешница — внутренний угол вырезан диагональю дверцы
      const k = Math.min(w, d) * 0.4;
      parts.push(line([-x0 - k, -y0, -x0, -y0 - k]), line([x0, -y0 - d * 0.1, -x0 - k, -y0 - d * 0.1], { dash: [4, 3] }));
      break;
    }
    case 'kitchenTall':
      parts.push(line([x0, y0, -x0, -y0]), line([x0, -y0, -x0, y0]));
      break;
    case 'kitchenDrawers':
      for (const f of [0.35, 0.6, 0.85]) parts.push(line([x0, y0 + d * f, -x0, y0 + d * f]));
      break;
    case 'kitchenBottle':
      for (const f of [0.33, 0.66]) parts.push(line([x0 + w * f, y0, x0 + w * f, -y0]));
      break;
    case 'kitchenOpen':
      parts.push(line([x0, y0 + d * 0.5, -x0, y0 + d * 0.5], { dash: [3, 3] }));
      break;
    case 'kitchenAppliance':
      parts.push(label('ВТ'));
      break;
    case 'kitchenDishwasher':
      break; // машина в нише рисуется сама («ПМ»)
    case 'oven':
      parts.push(rect(x0 + w * 0.12, y0 + d * 0.2, w * 0.76, d * 0.6), label('Д'));
      break;
    case 'hobInduction':
    case 'hobElectric': {
      const r = m * 0.17;
      for (const [cx, cy] of [
        [-w / 4, -d / 4],
        [w / 4, -d / 4],
        [-w / 4, d / 4],
        [w / 4, d / 4],
      ])
        parts.push(<Circle key={`${cx},${cy}`} x={cx} y={cy} radius={r} stroke={color} strokeWidth={sw} strokeScaleEnabled={false} dash={kind === 'hobInduction' ? [3, 2] : undefined} />);
      break;
    }
    case 'hood':
      parts.push(line([x0, y0, -x0, -y0], { dash: [6, 4] }), line([x0, -y0, -x0, y0], { dash: [6, 4] }), label('В'));
      break;
    case 'microwave':
      parts.push(rect(x0 + w * 0.1, y0 + d * 0.15, w * 0.6, d * 0.7), label('СВЧ'));
      break;
    case 'dryer':
      parts.push(<Circle key="c" radius={m * 0.34} stroke={color} strokeWidth={sw} strokeScaleEnabled={false} dash={[4, 3]} />);
      break;
    case 'fridgeBuiltIn':
      parts.push(line([x0, y0, -x0, -y0]), label('Х'));
      break;
    case 'cornerSofa': {
      // Г-образный: длинная часть по спинке, короткая — по левому краю
      const seat = Math.min(900, d * 0.6);
      return (
        <>
          <Line
            points={[x0, y0, -x0, y0, -x0, y0 + seat, x0 + seat, y0 + seat, x0 + seat, -y0, x0, -y0]}
            closed
            fill={COLORS.furnitureFill}
            stroke={color}
            strokeWidth={sw}
            strokeScaleEnabled={false}
          />
          {line([x0, y0 + seat * 0.25, -x0, y0 + seat * 0.25])}
          {line([x0 + seat * 0.25, y0 + seat * 0.25, x0 + seat * 0.25, -y0])}
        </>
      );
    }
    case 'coffeeTable':
      parts.push(rect(x0 + w * 0.08, y0 + d * 0.12, w * 0.84, d * 0.76, { cornerRadius: d * 0.1 }));
      break;
    case 'shelving':
      for (const f of [0.25, 0.5, 0.75]) parts.push(line([x0 + w * f, y0, x0 + w * f, -y0]));
      break;
    case 'shoeCabinet':
      parts.push(line([x0, y0, -x0, -y0]), line([x0, -y0 - d * 0.15, -x0, -y0 - d * 0.15]));
      break;
    case 'bench':
      parts.push(line([x0, 0, -x0, 0], { dash: [4, 3] }));
      break;
    case 'crib':
      for (let i = 1; i < 8; i++) parts.push(line([x0 + (w * i) / 8, y0, x0 + (w * i) / 8, -y0]));
      break;
    case 'dresser':
      parts.push(
        line([x0, -y0 - d * 0.1, -x0, -y0 - d * 0.1]),
        <Ellipse key="mirror" x={0} y={y0 + d * 0.15} radiusX={w * 0.25} radiusY={d * 0.08} stroke={color} strokeWidth={sw} strokeScaleEnabled={false} />,
      );
      break;
    case 'installation':
      parts.push(line([x0, y0, -x0, -y0]), line([x0, -y0, -x0, y0]));
      break;
    case 'bidet':
      return <Ellipse radiusX={w / 2} radiusY={d / 2} stroke={color} strokeWidth={sw} strokeScaleEnabled={false} fill={COLORS.furnitureFill} />;
    case 'towelRail':
      for (const f of [0.2, 0.4, 0.6, 0.8]) parts.push(line([x0 + w * f, y0, x0 + w * f, -y0]));
      break;
    default:
      break;
  }
  return (
    <>
      {outline}
      {parts.map((p, i) => (
        <Group key={i}>{p}</Group>
      ))}
    </>
  );
}

/** Контур нестандартного корпуса (трапеция, скос, радиус, Г-угловой) — по дну и фасадам. */
function CabinetOutline({ f, color, upper, fill = COLORS.furnitureFill }: { f: FurnitureItem; color: string; upper: boolean; fill?: string }) {
  const c = cabinetOf(f)!;
  const parts = cabinetParts(f, c);
  // Г-угловой: полный контур корпуса (дно уже на толщину торцов — фасады казались выступающими), остальное — по дну
  const bottom = c.corner ? { poly: cornerBodyOutline(f, c) } : parts.find((p) => p.key === 'body:bottom');
  const fronts = parts.filter((p) => (p.role === 'door' || p.role === 'flap' || p.role === 'drawerFront') && !p.key.includes(':frame'));
  const dash = upper ? [6, 4] : undefined;
  return (
    <>
      {bottom && <Line points={flat(bottom.poly)} closed fill={upper ? COLORS.furnitureFill : fill} stroke={color} strokeWidth={1.2} dash={dash} strokeScaleEnabled={false} />}
      {fronts.map((p, i) => (
        <Line key={p.key + '#' + i} points={flat(p.poly)} closed fill={COLORS.furnitureFill} stroke={color} strokeWidth={1} dash={dash} strokeScaleEnabled={false} />
      ))}
    </>
  );
}

/** Открывание дверей на плане: дуга от закрытого положения до открытого на 90° (пунктир). */
function CabinetOpening({ f, color }: { f: FurnitureItem; color: string }) {
  const c = cabinetOf(f);
  if (!c) return null;
  const closed = cabinetParts(f, c).filter((p) => p.role === 'door' && !p.key.includes(':frame') && !p.key.includes(':glass'));
  const opened = new Map(cabinetParts(f, c, { doorAngle: 90, drawers: 0, hideFronts: false }).map((p) => [p.key, p]));
  const out: { key: string; pts: number[]; leaf: number[] }[] = [];
  for (const d of closed) {
    const o = opened.get(d.key);
    if (!o) continue;
    // петля — вершина, оставшаяся на месте; свободный край — самая дальняя от неё; створка книжки — ось в углу
    const hinge = d.pivot ?? d.poly.find((q) => o.poly.some((r) => Math.hypot(r.x - q.x, r.y - q.y) < 0.5));
    if (!hinge) continue; // купе — без дуги
    const far = (poly: typeof d.poly) => poly.reduce((a, q) => (Math.hypot(q.x - hinge.x, q.y - hinge.y) > Math.hypot(a.x - hinge.x, a.y - hinge.y) ? q : a));
    const p0 = far(d.poly);
    const p1 = far(o.poly);
    const a0 = Math.atan2(p0.y - hinge.y, p0.x - hinge.x);
    let da = Math.atan2(p1.y - hinge.y, p1.x - hinge.x) - a0;
    while (da > Math.PI) da -= 2 * Math.PI;
    while (da < -Math.PI) da += 2 * Math.PI;
    if (d.pivot && d.sweep) da = d.sweep;
    const r = Math.hypot(p0.x - hinge.x, p0.y - hinge.y);
    const pts: number[] = [];
    for (let i = 0; i <= 16; i++) {
      const a = a0 + (da * i) / 16;
      pts.push(hinge.x + r * Math.cos(a), hinge.y + r * Math.sin(a));
    }
    // створка книжки — линия сложенной створки (до поворота пары), у обычной двери — открытое полотно
    const end = d.pivot ? { x: hinge.x + r * Math.cos(a0 + da), y: hinge.y + r * Math.sin(a0 + da) } : p1;
    out.push({ key: d.key, pts, leaf: [hinge.x, hinge.y, end.x, end.y] });
  }
  return (
    <>
      {out.map((o) => (
        <Fragment key={o.key}>
          <Line points={o.pts} stroke={color} strokeWidth={0.7} dash={[4, 3]} opacity={0.7} strokeScaleEnabled={false} />
          <Line points={o.leaf} stroke={color} strokeWidth={0.7} opacity={0.7} strokeScaleEnabled={false} />
        </Fragment>
      ))}
    </>
  );
}

/** Угловой механизм выбранного шкафа: ось и зона вращения карусели; у LeMans / Magic — положение при полном открывании и ход. */
function MechanismPath({ f }: { f: FurnitureItem }) {
  const g = mechanismGeom(f, cabinetOf(f)!);
  if (!g || g.conflicts.length) return null;
  const col = COLORS.selection;
  if (g.axis && g.radius) {
    const a = g.axis;
    return (
      <>
        <Line points={flat(discPoly(a, g.radius, false, 0, 12))} closed stroke={col} strokeWidth={0.8} dash={[5, 4]} strokeScaleEnabled={false} />
        <Line points={[a.x - 25, a.y, a.x + 25, a.y]} stroke={col} strokeWidth={1} strokeScaleEnabled={false} />
        <Line points={[a.x, a.y - 25, a.x, a.y + 25]} stroke={col} strokeWidth={1} strokeScaleEnabled={false} />
      </>
    );
  }
  const parts = mechanismMoving(g, 1).filter((p) => p.role === 'basket' && p.z0 < g.z0 + 100);
  return (
    <>
      {parts.map((p) => (
        <Line key={p.key} points={flat(p.poly)} closed stroke={col} strokeWidth={0.8} dash={[5, 4]} strokeScaleEnabled={false} />
      ))}
    </>
  );
}

/** Осветлить цвет к белому на долю k (0 — как есть, 1 — белый). */
function lighten(hex: string, k: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return COLORS.furnitureFill;
  const n = parseInt(m[1], 16);
  const ch = (v: number) =>
    Math.round(v + (255 - v) * k)
      .toString(16)
      .padStart(2, '0');
  return `#${ch((n >> 16) & 255)}${ch((n >> 8) & 255)}${ch(n & 255)}`;
}
