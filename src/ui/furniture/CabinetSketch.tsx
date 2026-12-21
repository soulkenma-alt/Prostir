// Схема шкафа спереди (детали кликаются, ручки и полки тянутся мышью) и маленькая схема для карточек каталога.
import { useRef, useState } from 'react';
import { paramOf } from '../../geometry/families';
import { ParamThumb } from './ParamThumb';
import { editCabinet, setSection } from '../../commands/cabinetActions';
import { cabinetParts, CLOSED, cornerUnfold, type CabinetPart } from '../../geometry/furniture/cabinetParts';
import { cabinetOf, frameOf, sectionSpans, type CabinetSpec, type HandleSpec } from '../../model/cabinet';
import type { FurnitureItem, Id } from '../../model/types';
import { zoneOfPart } from '../../model/cabinetStack';
import { ApplianceThumb, applianceKind } from './ApplianceThumb';

/** Схема шкафа спереди: детали проецируются на плоскость фасада; клик — выбрать деталь. */
export function CabinetSketch({
  f,
  c,
  view,
  part,
  highlight,
  spots,
  onSpot,
  onPick,
  onHandleMove,
  onShelfMove,
  dims = true,
}: {
  f: FurnitureItem;
  c: CabinetSpec;
  view: 'fronts' | 'inside';
  /** Размерные линии и цифры (галочка «Показывать размеры») — только отображение. */
  dims?: boolean;
  part?: string;
  /** Предпросмотр: детали, которые изменятся (обводка). */
  highlight?: Set<string>;
  /** «＋» на границах зон — вставить новую зону. */
  spots?: { sectionId: Id; at: number; x: number; z: number }[];
  onSpot?: (s: { sectionId: Id; at: number }) => void;
  onPick: (key: string) => void;
  onHandleMove?: (handleKey: string, dx: number, dz: number) => void;
  /** Полку потянули мышью: новая высота (верх полки от дна секции), мм. */
  onShelfMove?: (shelfKey: string, z: number) => void;
}) {
  const parts = cabinetParts(f, c, { ...CLOSED, hideFronts: view === 'inside' });
  const svgRef = useRef<SVGSVGElement>(null);
  // перетаскивание ручки: смещение в мм по фасаду (x вправо, z вверх)
  // перетаскивание полки: только по высоте; level — её высота в начале
  const [drag, setDrag] = useState<{ key: string; x0: number; y0: number; dx: number; dz: number; level?: number } | null>(null);
  const shelfZ = (d: { level?: number; dz: number }) => Math.round(((d.level ?? 0) + d.dz) / 5) * 5;
  const toSvg = (e: React.PointerEvent) => {
    const svg = svgRef.current!;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const m = svg.getScreenCTM();
    return m ? pt.matrixTransform(m.inverse()) : { x: 0, y: 0 };
  };
  // угловой Г — развёртка: боковое плечо рядом с плечом вдоль стены, зоны обоих кликаются
  const uf = c.corner ? cornerUnfold(f, c) : null;
  const W = uf ? uf.s1 - uf.s0 : f.width;
  const X0 = uf ? uf.s0 : -f.width / 2;
  const H = f.height;
  const pad = 30;
  const box = (p: CabinetPart) => {
    if (uf) return uf.project(p);
    const xs = p.poly.map((q) => q.x);
    const ys = p.poly.map((q) => q.y);
    return { x0: Math.min(...xs), x1: Math.max(...xs), y1: Math.max(...ys) };
  };
  // сзади — вперёд: передние детали рисуются поверх
  const sorted = parts
    .filter((p) => p.role !== 'back')
    .map((p) => ({ p, b: box(p) }))
    .sort((a, b) => a.b.y1 - b.b.y1);
  const fr = frameOf(f, c);
  const spans = sectionSpans(c, fr);
  const sel = (k: string) => part === k || (part && k.startsWith(part + ':'));
  const Y = (z: number) => H - z;
  const hl = (k: string) => !!highlight && [...highlight].some((h) => k === h || k.startsWith(h + ':'));
  const sr = Math.max(W, H) / 45;
  // подписи под схемой: ширины секций и габарит — шрифт растёт с размером шкафа, поэтому и место под ними (иначе у высоких обрезаются)
  const m = Math.max(W, H);
  const yW = H + m / 60 + (m / 24) * 0.85;
  // размерная линия — под цифрами ширин, засечки на границах секций (у углового — плеч, у нестандартного — по краям)
  const yL = yW + m / 70;
  const tick = m / 90;
  const yT = yL + (m / 22) * 1.15;
  const foot = dims ? yT + (m / 22) * 0.35 + m / 100 - H : m / 60;
  const ticks = uf ? [uf.legBEnd, uf.xB, uf.legAEnd] : !c.shape ? [...new Set(spans.flatMap((sp) => [sp.x0, sp.x1]))] : [X0, X0 + W];
  return (
    <svg
      ref={svgRef}
      className="cab-sketch"
      viewBox={`${X0 - pad} ${-pad} ${W + 2 * pad} ${H + pad + foot}`}
      preserveAspectRatio="xMidYMid meet"
      onPointerMove={(e) => {
        if (!drag) return;
        const q = toSvg(e);
        setDrag({ ...drag, dx: drag.level !== undefined ? 0 : q.x - drag.x0, dz: -(q.y - drag.y0) });
      }}
      onPointerUp={() => {
        if (drag && drag.level !== undefined) {
          if (Math.abs(drag.dz) > 2) onShelfMove?.(drag.key, shelfZ(drag));
        } else if (drag && (Math.abs(drag.dx) > 2 || Math.abs(drag.dz) > 2)) onHandleMove?.(drag.key, drag.dx, drag.dz);
        setDrag(null);
      }}
      onPointerLeave={() => setDrag(null)}
    >
      {sorted.map(({ p, b }, i) => {
        const isFront = p.role === 'door' || p.role === 'flap' || p.role === 'drawerFront';
        const fill = sel(p.key) ? '#5b9bff' : p.role === 'handle' || p.role === 'gola' || p.role === 'leg' ? '#4a4f57' : p.role === 'drawerBox' ? '#dfe2e6' : p.color;
        return (
          <rect
            key={p.key + '#' + i}
            x={b.x0}
            y={Y(p.z1)}
            width={Math.max(1, b.x1 - b.x0)}
            height={Math.max(1, p.z1 - p.z0)}
            fill={fill}
            fillOpacity={isFront && view === 'fronts' ? 0.95 : 1}
            stroke={hl(p.key) ? '#e8590c' : '#5a6069'}
            strokeWidth={Math.max(W, H) / (hl(p.key) ? 120 : 400)}
            transform={drag && drag.key === p.key ? `translate(${drag.dx} ${-drag.dz})` : undefined}
            style={(p.role === 'handle' && onHandleMove) || (p.role === 'shelf' && onShelfMove) ? { cursor: p.role === 'shelf' ? 'ns-resize' : 'move' } : undefined}
            onPointerDown={(e) => {
              const shelf = p.role === 'shelf' && !!onShelfMove;
              if (!shelf && (p.role !== 'handle' || !onHandleMove)) return;
              e.stopPropagation();
              (e.target as Element).setPointerCapture?.(e.pointerId);
              const q = toSvg(e);
              setDrag({ key: p.key, x0: q.x, y0: q.y, dx: 0, dz: 0, ...(shelf ? { level: p.z1 - fr.z0 } : {}) });
              if (shelf) onPick(p.key);
            }}
            onClick={(e) => {
              e.stopPropagation();
              onPick(p.key);
            }}
          >
            <title>{p.role === 'handle' ? `${p.name} — тяните, чтобы сдвинуть` : p.role === 'shelf' && onShelfMove ? `${p.name} — тяните вверх или вниз` : p.name}</title>
          </rect>
        );
      })}
      {/* направление открывания: вершина — у петель */}
      {view === 'fronts' &&
        parts
          .filter((p) => (p.role === 'door' && !p.key.includes(':frame')) || p.role === 'flap')
          .map((p) => {
            const b = box(p);
            const secId = p.sectionId;
            const s = c.sections.find((x) => x.id === secId);
            const zone = s ? zoneOfPart(s, p.key) : undefined;
            const opening = p.opening ?? zone?.opening ?? s?.opening;
            const doors = zone?.doors ?? s?.doors;
            if (!s || opening === 'sliding') return null;
            const doorIdx = Number(/door(?:@[^:]+)?:(?:r\d+:)?(\d)/.exec(p.key)?.[1] ?? 0);
            // у углового: петли «right» — у торца плеча; торец бокового на развёртке — с другой стороны
            const atEnd = doors === 2 ? doorIdx === 1 : opening !== 'left';
            const hingeLeft = uf ? ((uf.project(p).leg === 'B') !== uf.right ? atEnd : !atEnd) : p.role === 'door' ? (doors === 2 ? doorIdx === 0 : opening !== 'right') : true;
            const top = Y(p.z1);
            const bot = Y(p.z0);
            const mid = (top + bot) / 2;
            let pts: string;
            if (p.role === 'flap') {
              const cx = (b.x0 + b.x1) / 2;
              pts = opening === 'down' ? `${b.x0},${top} ${cx},${bot} ${b.x1},${top}` : `${b.x0},${bot} ${cx},${top} ${b.x1},${bot}`;
            } else pts = hingeLeft ? `${b.x1},${top} ${b.x0},${mid} ${b.x1},${bot}` : `${b.x0},${top} ${b.x1},${mid} ${b.x0},${bot}`;
            return <polyline key={`o${p.key}`} points={pts} fill="none" stroke="#8a8f98" strokeWidth={Math.max(W, H) / 500} strokeDasharray={`${W / 60} ${W / 80}`} pointerEvents="none" />;
          })}
      {/* высоты полок (верх полки от дна секции) — на виде «Без фасадов»; у перетаскиваемой — новая */}
      {view === 'inside' &&
        parts
          // без размеров — только у перетаскиваемой полки (её новая высота при правке мышью)
          .filter((p) => p.role === 'shelf' && (dims || (drag?.key === p.key && drag.level !== undefined)))
          .map((p) => {
            const b = box(p);
            const moving = drag?.key === p.key && drag.level !== undefined;
            const fs = Math.max(W, H) / (moving ? 20 : 30);
            const z = moving ? shelfZ(drag) : p.z1 - fr.z0;
            return (
              <text
                key={`z${p.key}`}
                x={(b.x0 + b.x1) / 2}
                y={Y(p.z1 + (moving ? drag.dz : 0)) - fs * 0.35}
                fontSize={fs}
                textAnchor="middle"
                fill={moving ? '#1f5fd1' : '#6a707a'}
                fontWeight={moving ? 600 : 400}
                pointerEvents="none"
              >
                {Math.round(z)}
              </text>
            );
          })}
      {/* высоты ящиков — прямо на фасадах */}
      {dims &&
        parts
        .filter((p) => p.role === 'drawerFront')
        .map((p) => {
          const b = box(p);
          const fs = Math.min(Math.max(W, H) / 26, (p.z1 - p.z0) * 0.6);
          return (
            <text key={`h${p.key}`} x={(b.x0 + b.x1) / 2} y={Y((p.z0 + p.z1) / 2) + fs / 3} fontSize={fs} textAnchor="middle" fill="#30343a" pointerEvents="none">
              {Math.round(p.z1 - p.z0)}
            </text>
          );
        })}
      {/* «＋» на границах зон: вставить новую зону в это место */}
      {spots?.map((sp) => (
        <g
          key={`${sp.sectionId}:${sp.at}`}
          className="cab-spot"
          role="button"
          tabIndex={0}
          aria-label="Вставить зону здесь"
          onClick={(e) => {
            e.stopPropagation();
            onSpot?.(sp);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onSpot?.(sp);
            }
          }}
        >
          <title>Вставить зону здесь (ящик, дверь, полку…)</title>
          <circle cx={sp.x} cy={Y(sp.z)} r={sr} fill="#ffffff" stroke="#1f5fd1" strokeWidth={sr / 5} />
          <path d={`M${sp.x - sr * 0.55} ${Y(sp.z)}H${sp.x + sr * 0.55}M${sp.x} ${Y(sp.z) - sr * 0.55}V${Y(sp.z) + sr * 0.55}`} stroke="#1f5fd1" strokeWidth={sr / 4} />
        </g>
      ))}
      {/* размерная линия под схемой */}
      {dims && (
        <g className="cab-dimline" stroke="#8a8f98" strokeWidth={m / 500} pointerEvents="none">
          <line x1={Math.min(...ticks)} x2={Math.max(...ticks)} y1={yL} y2={yL} />
          {ticks.map((x) => (
            <line key={x} x1={x} x2={x} y1={yL - tick} y2={yL + tick} />
          ))}
        </g>
      )}
      {/* ширины секций и общая ширина */}
      {dims &&
        !c.corner &&
        !c.shape &&
        spans.map((sp, i) => (
          <text key={i} x={(sp.x0 + sp.x1) / 2} y={yW} fontSize={Math.max(W, H) / 24} textAnchor="middle" fill="#4a5059">
            {Math.round(sp.x1 - sp.x0)}
          </text>
        ))}
      {/* угловой: стык плеч и подписи (ширина фасадной части каждого плеча) */}
      {uf && (
        <>
          <line x1={uf.xB} x2={uf.xB} y1={-pad / 2} y2={H + pad / 2} stroke="#8a8f98" strokeWidth={Math.max(W, H) / 500} strokeDasharray={`${W / 80} ${W / 100}`} pointerEvents="none" />
          {dims &&
            (
            [
              [uf.legBEnd, 'боковое'],
              [uf.legAEnd, 'вдоль стены'],
            ] as const
          ).map(([end, nm]) => (
            <text key={nm} x={(end + uf.xB) / 2} y={yW} fontSize={Math.max(W, H) / 26} textAnchor="middle" fill="#4a5059">
              {nm} · {Math.round(Math.abs(end - uf.xB))}
            </text>
          ))}
        </>
      )}
      {dims && (
        <text className="cab-total" x={X0 + W / 2} y={yT} fontSize={Math.max(W, H) / 22} textAnchor="middle" fill="#30343a" fontWeight={600}>
          {Math.round(f.width)} × {Math.round(f.depth)} × {Math.round(H)}
        </text>
      )}
    </svg>
  );
}

/** Ручку сдвинули мышью на чертеже: пересчитать отступы от края двери и от верха/низа (у секции со своей ручкой — у неё). */
export function moveHandle(f: FurnitureItem, c: CabinetSpec, handleKey: string, dx: number, dz: number): void {
  const facadeKey = handleKey.replace(/:handle$/, '');
  const parts = cabinetParts(f, c);
  const fp = parts.find((p) => p.key === facadeKey);
  const hp = parts.find((p) => p.key === handleKey);
  const sec = c.sections.find((s) => s.id === fp?.sectionId);
  if (!fp || !hp || !sec) return;
  const h: HandleSpec = { ...c.handle, ...(sec.handle ?? {}) };
  const xs = fp.poly.map((q) => q.x);
  const fx0 = Math.min(...xs);
  const fx1 = Math.max(...xs);
  const hx = hp.poly.map((q) => q.x);
  const cx = (Math.min(...hx) + Math.max(...hx)) / 2 + dx;
  const cz = (hp.z0 + hp.z1) / 2 + dz;
  const isDoor = facadeKey.includes(':door:');
  const k = Number(facadeKey.split(':door:')[1] ?? 0);
  const hingeLeft = sec.doors === 2 ? k === 0 : sec.opening !== 'right';
  const vertical = isDoor && h.orientation === 'vertical';
  const L = hp.z1 - hp.z0;
  const patch: Partial<HandleSpec> = {};
  if (isDoor) {
    patch.offsetEdge = Math.max(0, Math.round(hingeLeft ? fx1 - cx : cx - fx0));
    // положение по высоте — от ближнего края двери
    const fromTop = fp.z1 - cz - (vertical ? L / 2 : 0);
    const fromBottom = cz - fp.z0 - (vertical ? L / 2 : 0);
    if (fromTop <= fromBottom) {
      patch.place = 'top';
      patch.offsetY = Math.max(0, Math.round(fromTop));
    } else {
      patch.place = 'bottom';
      patch.offsetY = Math.max(0, Math.round(fromBottom));
    }
  } else patch.offsetY = Math.max(0, Math.round(fp.z1 - cz));
  editCabinet(f.id, (x) => (sec.handle ? setSection(x, sec.id, { handle: { ...h, ...patch } }) : { ...x, handle: { ...x.handle, ...patch } }), 'Ручка мышью');
}

/** Прямоугольники маленькой схемы — кэш по типу и размерам (каталог перерисовывается часто). */
const thumbCache = new Map<string, { x: number; y: number; w: number; h: number; fill: string }[] | null>();

/**
 * Маленькая схема для карточки каталога: корпусная мебель — вид спереди (те же детали, что в редакторе),
 * остальное — контур в плане по ширине и глубине.
 */
export function CatalogThumb({
  f,
  cacheKey,
  className = 'lib-thumb',
}: {
  f: FurnitureItem | null;
  /** Своя конструкция (пресет, «Мои модули») — свой ключ кэша. */ cacheKey?: string;
  className?: string;
}) {
  if (!f) return <svg className={className} viewBox="0 0 10 10" aria-hidden="true" />;
  // техника — свой рисунок по виду прибора (духовка, холодильник, варочная…)
  const app = applianceKind(f);
  if (app) return <ApplianceThumb kind={app.kind} subtype={app.subtype} className={className} />;
  // параметрическая мебель — из своей формы
  if ((!f.cabinet && paramOf(f)) || !cabinetOf(f)) return <ParamThumb f={f} cacheKey={cacheKey} className={className} />;
  const key = `${cacheKey ?? f.type}:${f.width}:${f.depth}:${f.height}`;
  let rects = thumbCache.get(key);
  if (rects === undefined) {
    const c = cabinetOf(f);
    if (c) {
      const uf = c.corner ? cornerUnfold(f, c) : null;
      rects = cabinetParts(f, c, CLOSED)
        .filter((p) => p.role !== 'back')
        .map((p) => {
          const b = uf ? uf.project(p) : { x0: Math.min(...p.poly.map((q) => q.x)), x1: Math.max(...p.poly.map((q) => q.x)), y1: Math.max(...p.poly.map((q) => q.y)) };
          return { b, p };
        })
        .sort((a, b) => a.b.y1 - b.b.y1)
        .map(({ b, p }) => ({
          x: b.x0,
          y: f.height - p.z1,
          w: Math.max(1, b.x1 - b.x0),
          h: Math.max(1, p.z1 - p.z0),
          fill: p.role === 'handle' || p.role === 'gola' || p.role === 'leg' ? '#4a4f57' : p.color,
        }));
    } else rects = null;
    thumbCache.set(key, rects);
  }
  if (!rects) {
    // некорпусная мебель и техника: контур в плане
    const s = Math.max(f.width, f.depth);
    return (
      <svg className={className} viewBox={`${-s * 0.6} ${-s * 0.6} ${s * 1.2} ${s * 1.2}`} aria-hidden="true">
        <rect x={-f.width / 2} y={-f.depth / 2} width={f.width} height={f.depth} rx={s * 0.04} fill="#eef1f5" stroke="#8a919b" strokeWidth={s / 30} />
      </svg>
    );
  }
  const xs = rects.map((r) => r.x);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...rects.map((r) => r.x + r.w));
  const s = Math.max(x1 - x0, f.height);
  return (
    <svg className={className} viewBox={`${(x0 + x1) / 2 - s * 0.55} ${f.height / 2 - s * 0.55} ${s * 1.1} ${s * 1.1}`} aria-hidden="true">
      {rects.map((r, i) => (
        <rect key={i} x={r.x} y={r.y} width={r.w} height={r.h} fill={r.fill} stroke="#5a6069" strokeWidth={s / 120} />
      ))}
    </svg>
  );
}
