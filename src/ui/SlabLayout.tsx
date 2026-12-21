// Раскрой столешницы по плитам (14.12.2026, по скриншотам пользователя): 2–3 варианта схемами (куски, швы, плиты, цена),
// у выбранного — прямые швы тянутся мышью, ниже таблица кусков и плит.
import { useRef, useState } from 'react';
import { updateCountertopAction } from '../commands/countertopActions';
import { cutoutPolygon } from '../geometry/kitchen/countertop';
import { slabChoices, slabToWorld, type SlabPart, type SlabVariant } from '../geometry/kitchen/countertopSlabs';
import type { SlabSpec } from '../model/estimateSettings';
import type { Countertop, Point } from '../model/types';

const FILLS = ['#e8d6b8', '#cfe0f3', '#d9ecd2', '#f3d9d9', '#e6dcf3'];
const n0 = (x: number) => Math.round(x).toLocaleString('ru-RU');
const money = (x: number | undefined) => (x === undefined ? '—' : `${(Math.round(x * 100) / 100).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₴`);
const ending = (n: number, one: string, few: string, many: string) => (n % 10 === 1 && n % 100 !== 11 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? few : many);

/** Отрезок шва внутри куска (в осях варианта). */
function seamLine(pt: SlabPart, at: number): [Point, Point] {
  return pt.along === 'x' ? [{ x: pt.box.x0 + at, y: pt.box.y0 }, { x: pt.box.x0 + at, y: pt.box.y1 }] : [{ x: pt.box.x0, y: pt.box.y0 + at }, { x: pt.box.x1, y: pt.box.y0 + at }];
}

function Scheme({ ct, vr, big, drag, onDrag, onDrop }: { ct: Countertop; vr: SlabVariant; big?: boolean; drag?: { k: number; i: number; at: number } | null; onDrag?: (d: { k: number; i: number; at: number }) => void; onDrop?: () => void }) {
  const svg = useRef<SVGSVGElement>(null);
  const xs = ct.points.map((p) => p.x);
  const ys = ct.points.map((p) => p.y);
  const pad = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) * 0.04;
  const vb = [Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) - Math.min(...xs) + 2 * pad, Math.max(...ys) - Math.min(...ys) + 2 * pad];
  const W = (p: Point) => slabToWorld(vr, p);
  const pts = (ps: Point[]) => ps.map((p) => `${p.x},${p.y}`).join(' ');
  const stroke = vb[2] / (big ? 220 : 110);
  const toLocal = (e: React.PointerEvent): Point | null => {
    const m = svg.current?.getScreenCTM();
    if (!m) return null;
    const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    // план → оси варианта (обратный поворот)
    return { x: q.x * vr.c + q.y * vr.s, y: -q.x * vr.s + q.y * vr.c };
  };
  return (
    <svg
      ref={svg}
      className={big ? 'slab-scheme big' : 'slab-scheme'}
      viewBox={vb.join(' ')}
      preserveAspectRatio="xMidYMid meet"
      onPointerMove={(e) => {
        if (!drag || !onDrag) return;
        const l = toLocal(e);
        if (!l) return;
        const pt = vr.parts[drag.k];
        const at = pt.along === 'x' ? l.x - pt.box.x0 : l.y - pt.box.y0;
        onDrag({ ...drag, at: Math.max(100, Math.min(pt.length - 100, Math.round(at / 5) * 5)) });
      }}
      onPointerUp={() => onDrop?.()}
      onPointerLeave={() => onDrop?.()}
    >
      {vr.parts.map((pt, k) =>
        pt.cells.map((cl, i) => <polygon key={`${k}-${i}`} points={pts([W({ x: cl.x0, y: cl.y0 }), W({ x: cl.x1, y: cl.y0 }), W({ x: cl.x1, y: cl.y1 }), W({ x: cl.x0, y: cl.y1 })])} fill={FILLS[k % FILLS.length]} stroke={FILLS[k % FILLS.length]} strokeWidth={stroke * 0.6} />),
      )}
      {(ct.cutouts ?? []).map((cu) => (
        <polygon key={cu.id} points={pts(cutoutPolygon(ct, cu))} fill="none" stroke="#6b7280" strokeWidth={stroke * 0.7} strokeDasharray={`${stroke * 3} ${stroke * 2}`} />
      ))}
      <polygon points={pts(ct.points)} fill="none" stroke="#3a3f45" strokeWidth={stroke} />
      {vr.cuts.map(([a, b], i) => {
        const p = W(a);
        const q = W(b);
        return <line key={`c${i}`} x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke="#d6336c" strokeWidth={stroke * 1.6} />;
      })}
      {vr.parts.map((pt, k) =>
        pt.seams.map((at0, i) => {
          const at = drag && drag.k === k && drag.i === i ? drag.at : at0;
          const [a, b] = seamLine(pt, at).map(W);
          return (
            <g key={`s${k}-${i}`}>
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#d6336c" strokeWidth={stroke * 1.6} strokeDasharray={`${stroke * 4} ${stroke * 2}`} />
              {big && (
                <line
                  className="slab-seam-grip"
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke="transparent"
                  strokeWidth={stroke * 12}
                  onPointerDown={(e) => {
                    (e.target as Element).setPointerCapture?.(e.pointerId);
                    onDrag?.({ k, i, at: at0 });
                  }}
                >
                  <title>Шов — тяните вдоль столешницы</title>
                </line>
              )}
            </g>
          );
        }),
      )}
    </svg>
  );
}

const summary = (vr: SlabVariant) => {
  const n = vr.parts.length;
  const sl = vr.plan.slabs.reduce((s, x) => s + x.count, 0);
  return `${n} ${ending(n, 'кусок', 'куска', 'кусков')} · ${vr.plan.seams} ${ending(vr.plan.seams, 'шов', 'шва', 'швов')} · ${sl} ${ending(sl, 'плита', 'плиты', 'плит')}`;
};

/** Раскрой столешницы: варианты, схема выбранного, куски и плиты. */
export function CountertopSlabLayout({ ct, spec }: { ct: Countertop; spec: SlabSpec }) {
  const { list, chosen } = slabChoices(ct, spec);
  const [drag, setDrag] = useState<{ k: number; i: number; at: number } | null>(null);
  if (!chosen) return null;
  const choose = (vr: SlabVariant) => vr.key !== ct.slabPlan?.key && updateCountertopAction(ct.id, { slabPlan: { key: vr.key } }, 'Раскрой столешницы');
  const drop = () => {
    if (!drag) return;
    const pt = chosen.parts[drag.k];
    const seams = pt.seams.map((x, i) => (i === drag.i ? drag.at : x));
    setDrag(null);
    if (seams[drag.i] === pt.seams[drag.i]) return;
    updateCountertopAction(ct.id, { slabPlan: { key: chosen.key, seams: { ...(ct.slabPlan?.key === chosen.key ? ct.slabPlan.seams : {}), [String(drag.k)]: seams } } }, 'Шов столешницы');
  };
  const straight = chosen.parts.some((p) => p.seams.length);
  return (
    <div className="slab-layout">
      {list.length > 1 && (
        <>
          <p className="field-label">Как резать — варианты</p>
          <div className="slab-variants">
            {list.map((vr, i) => (
              <button key={vr.key} className={vr === chosen ? 'active' : ''} aria-pressed={vr === chosen} onClick={() => choose(vr)} title={summary(vr)}>
                <Scheme ct={ct} vr={vr} />
                <span className="small">
                  {i + 1}. {summary(vr)}
                </span>
                <span className="small muted">{money(vr.plan.cost)}</span>
              </button>
            ))}
          </div>
        </>
      )}
      <Scheme ct={ct} vr={chosen} big drag={drag} onDrag={setDrag} onDrop={drop} />
      <p className="muted small">
        Красное — швы{straight ? '; пунктирный шов на прямом участке можно тянуть мышью (не ближе 100 мм к вырезам, куски не длиннее плиты)' : ''}.
      </p>
      <table className="slab-table">
        <thead>
          <tr>
            <th>Кусок</th>
            <th>Длина × ширина, мм</th>
          </tr>
        </thead>
        <tbody>
          {chosen.parts.flatMap((pt, k) => {
            const cuts = [0, ...pt.seams, pt.length];
            return cuts.slice(1).map((x, i) => (
              <tr key={`${k}-${i}`}>
                <td>
                  <i className="slab-dot" style={{ background: FILLS[k % FILLS.length] }} /> {k + 1}
                  {pt.seams.length ? String.fromCharCode(1072 + i) : ''}
                </td>
                <td>
                  {n0(x - cuts[i])} × {n0(pt.width)}
                </td>
              </tr>
            ));
          })}
        </tbody>
      </table>
      <table className="slab-table">
        <thead>
          <tr>
            <th>Плита магазина</th>
            <th>Шт.</th>
            <th>Сумма</th>
          </tr>
        </thead>
        <tbody>
          {chosen.plan.slabs.map((s) => (
            <tr key={`${s.length}x${s.width}`}>
              <td>
                {n0(s.length)} × {n0(s.width)}
              </td>
              <td>{s.count}</td>
              <td>{spec.mode === 'm' ? '—' : money(s.price === undefined ? undefined : s.price * s.count)}</td>
            </tr>
          ))}
          <tr className="slab-total">
            <td>{spec.mode === 'm' ? `${chosen.plan.metres.toLocaleString('ru-RU')} пог. м` : 'Итого'}</td>
            <td />
            <td>{money(chosen.plan.cost)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
