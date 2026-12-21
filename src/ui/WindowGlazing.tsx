// Окно по створкам (21.12.2026): схема с выбором створки, типовые наборы, тип и сторона створки, ширина, штульп,
// фрамуга сверху и нижняя часть, витраж на всю стену. Своё число — в полях; правка пишет `glazing` (ширина — весь блок).
import { useState } from 'react';
import type { Opening, SashType, WindowGlazing, WindowRow, WindowSash } from '../model/types';
import {
  SASH_TYPES,
  WINDOW_PRESETS,
  blockWidth,
  countsText,
  glazingOf,
  hasSide,
  opens,
  sashLabel,
  sashMarks,
  vitrageSashes,
  windowCells,
  type GlazingRow,
  type WindowCell,
} from '../model/windowLayout';
import { SegmentedControl } from './kit';
import { Check, LengthField } from './fields';
import type { LengthUnit } from '../model/types';

type OpeningValue = Omit<Opening, 'id' | 'wallId' | 'offset'>;
const INK = '#4a5059';
const ROW_NAME: Record<GlazingRow, string> = { main: 'основной ряд', top: 'фрамуга', bottom: 'нижняя часть' };
const ROW_DEFAULT = { top: 500, bottom: 500 };

interface Props {
  o: OpeningValue;
  unit: LengthUnit;
  /** Высота стены — для витража «от пола до потолка». */
  wallHeight: number;
  onChange: (patch: Partial<Opening>, label: string) => void;
}

export function WindowGlazingEditor({ o, unit, wallHeight, onChange }: Props) {
  const g = glazingOf(o);
  const cells = windowCells(o);
  const [pick, setPick] = useState<{ row: GlazingRow; index: number } | null>(null);
  const cur = pick ? cells.find((c) => c.row === pick.row && c.index === pick.index && !c.overDoor) : undefined;
  const total = blockWidth(o);

  /** Запись остекления: старое окно с балконной дверью сбоку становится блоком той же ширины. */
  const write = (next: WindowGlazing, label: string, extra: Partial<Opening> = {}) =>
    onChange({ glazing: next, balconyDoor: null, width: Math.round(total), sections: Math.max(1, next.sashes.filter((s) => s.type !== 'door').length), ...extra }, label);

  const rowOf = (row: GlazingRow): WindowSash[] => (row === 'main' ? g.sashes : (g[row]?.sashes ?? []));
  const withRow = (row: GlazingRow, sashes: WindowSash[]): WindowGlazing => (row === 'main' ? { ...g, sashes } : { ...g, [row]: { ...(g[row] as WindowRow), sashes } });
  const editSash = (patch: Partial<WindowSash>, label: string) => {
    if (!cur) return;
    const list = rowOf(cur.row).slice();
    // нижняя часть без своих створок — глухие под каждым окном
    while (cur.row !== 'main' && list.length <= cur.index) list.push({ type: 'fixed' });
    const s = { ...list[cur.index], ...patch };
    for (const k of Object.keys(patch) as (keyof WindowSash)[]) if (patch[k] === undefined) delete s[k];
    list[cur.index] = s;
    write(withRow(cur.row, list), label);
  };
  const addSash = () => {
    const row = cur?.row ?? 'main';
    const list = rowOf(row).slice();
    const at = cur ? cur.index + 1 : list.length;
    list.splice(at, 0, { type: 'fixed' });
    write(withRow(row, list), 'Створка добавлена');
    setPick({ row, index: at });
  };
  const removeSash = () => {
    if (!cur) return;
    const list = rowOf(cur.row).filter((_, i) => i !== cur.index);
    if (cur.row === 'main' && !list.length) return;
    write(withRow(cur.row, list), 'Створка убрана');
    setPick(null);
  };
  const setRow = (row: 'top' | 'bottom', on: boolean) => {
    const next: WindowGlazing = { ...g, [row]: on ? { height: ROW_DEFAULT[row], sashes: row === 'top' ? [{ type: 'fixed' }] : [] } : null };
    write(next, row === 'top' ? 'Фрамуга' : 'Нижняя часть');
    if (!on && pick?.row === row) setPick(null);
  };
  const vitrage = () => {
    const sashes = vitrageSashes(total);
    write({ ...g, sashes, fullWall: true }, 'Витраж', { sill: 0, height: Math.round(wallHeight) });
    setPick(null);
  };

  const mainCount = rowOf('main').length;
  const canShtulp = cur && cur.row !== 'bottom' && cur.index > 0 && opens(cur.sash.type) && opens(rowOf(cur.row)[cur.index - 1]?.type ?? 'fixed');

  return (
    <>
      <GlazingScheme o={o} cells={cells} pick={cur} onPick={(c) => setPick(c && !c.overDoor ? { row: c.row, index: c.index } : null)} />
      <p className="muted small">Нажмите на створку, чтобы выбрать её тип. {countsText(o)}.</p>
      <div className="field">
        <span className="field-label">Типовые</span>
        <div className="glazing-presets">
          {WINDOW_PRESETS.map((p) => (
            <button
              key={p.id}
              title={p.hint}
              aria-pressed={same(g.sashes, p.sashes)}
              className={same(g.sashes, p.sashes) ? 'active' : ''}
              onClick={() => (write({ ...g, sashes: p.sashes }, p.label), setPick(null))}
            >
              <PresetThumb sashes={p.sashes} />
              <span>{p.label}</span>
            </button>
          ))}
          <button onClick={vitrage} title="Вся стена окнами от пола до потолка: створки около 1000 мм, через одну — поворотно-откидные; ширина следует за стеной">
            <PresetThumb sashes={vitrageSashes(4000)} tall />
            <span>Витраж</span>
          </button>
        </div>
      </div>
      {cur && (
        <div className="field glazing-sash">
          <span className="field-label">
            Створка {cur.index + 1}, {ROW_NAME[cur.row]}
          </span>
          <div className="segmented wrap" role="radiogroup" aria-label="Тип створки">
            {SASH_TYPES.filter((t) => cur.row === 'main' || t.id !== 'door').map((t) => (
              <button key={t.id} role="radio" aria-checked={cur.sash.type === t.id} className={cur.sash.type === t.id ? 'active' : ''} onClick={() => editSash(sashPatch(cur, t.id), 'Тип створки')}>
                {t.label}
              </button>
            ))}
          </div>
          {hasSide(cur.sash.type) && (
            <SegmentedControl
              label={cur.sash.type === 'slide' ? 'Куда уезжает' : 'Петли'}
              value={cur.sash.hinge ?? 'start'}
              options={
                cur.sash.type === 'slide'
                  ? [
                      { value: 'start', label: 'уезжает влево' },
                      { value: 'end', label: 'уезжает вправо' },
                    ]
                  : [
                      { value: 'start', label: 'петли слева' },
                      { value: 'end', label: 'петли справа' },
                    ]
              }
              onChange={(hinge) => editSash({ hinge }, 'Сторона створки')}
            />
          )}
          {cur.row !== 'bottom' && (
            <div className="dim-fields">
              <LengthField label="Ширина створки" value={Math.round(cur.x1 - cur.x0)} unit={unit} min={200} onCommit={(width) => editSash({ width }, 'Ширина створки')} />
              {cur.sash.type === 'door' && <LengthField label="Высота двери" value={Math.round(cur.z1)} unit={unit} min={1500} onCommit={(height) => editSash({ height }, 'Высота двери')} />}
            </div>
          )}
          {cur.row !== 'bottom' && cur.sash.width != null && (
            <button className="link-btn" onClick={() => editSash({ width: undefined }, 'Ширина створки')}>
              Ширина поровну с остальными
            </button>
          )}
          {canShtulp && <Check label="Штульп — без стойки с предыдущей створкой" checked={!!cur.sash.shtulp} onChange={(shtulp) => editSash({ shtulp: shtulp || undefined }, 'Штульп')} />}
          <div className="btn-row">
            {cur.row !== 'bottom' && <button onClick={addSash}>＋ Створка рядом</button>}
            {cur.row !== 'bottom' && (cur.row !== 'main' || mainCount > 1) && <button onClick={removeSash}>Убрать створку</button>}
          </div>
        </div>
      )}
      {!cur && (
        <div className="btn-row">
          <button onClick={addSash}>＋ Створка</button>
        </div>
      )}
      <div className="field">
        <Check label="Фрамуга сверху" checked={!!g.top} onChange={(on) => setRow('top', on)} />
        {g.top && <LengthField label="Высота фрамуги" value={g.top.height} unit={unit} min={150} onCommit={(height) => write({ ...g, top: { ...g.top!, height } }, 'Высота фрамуги')} />}
        <Check label="Нижняя часть (глухая под окнами)" checked={!!g.bottom} onChange={(on) => setRow('bottom', on)} />
        {g.bottom && (
          <LengthField label="Высота нижней части" value={g.bottom.height} unit={unit} min={150} onCommit={(height) => write({ ...g, bottom: { ...g.bottom!, height } }, 'Высота нижней части')} />
        )}
        <Check label="На всю стену — ширина следует за стеной" checked={!!g.fullWall} onChange={(fullWall) => write({ ...g, fullWall: fullWall || undefined }, 'На всю стену')} />
      </div>
    </>
  );
}

const same = (a: WindowSash[], b: WindowSash[]) => a.length === b.length && a.every((s, i) => s.type === b[i].type && (s.hinge ?? 'start') === (b[i].hinge ?? 'start') && !!s.shtulp === !!b[i].shtulp);

/** Значок набора: створки с обозначениями открывания. */
function PresetThumb({ sashes, tall }: { sashes: WindowSash[]; tall?: boolean }) {
  const o = { kind: 'window' as const, width: tall ? 2400 : 1500, height: 1400, sill: 0, sections: 1, balconyDoor: null, hinge: 'start' as const, glazing: { sashes } };
  const cells = windowCells(o);
  const W = 48;
  const H = 32;
  const top = Math.max(...cells.map((c) => c.z1));
  const k = Math.min(W / o.width, H / top);
  const ox = (W - o.width * k) / 2;
  const oy = (H - top * k) / 2;
  return (
    <svg viewBox={`-1 -1 ${W + 2} ${H + 2}`} width={W} height={H} aria-hidden="true">
      {cells.map((c, i) => {
        const [x0, x1, y0, y1] = [ox + c.x0 * k, ox + c.x1 * k, oy + (top - c.z1) * k, oy + (top - c.z0) * k];
        return (
          <g key={i}>
            <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} fill="#dcecf6" stroke={INK} strokeWidth="1" />
            {sashMarks(c.sash.type, (c.sash.hinge ?? 'start') === 'start', x0 + 1.5, y0 + 1.5, x1 - 1.5, y1 - 1.5).map((pts, m) => (
              <polyline key={m} points={pts.join(' ')} fill="none" stroke={INK} strokeWidth="0.6" />
            ))}
          </g>
        );
      })}
    </svg>
  );
}

/** Сменили тип: у двери — от пола, у поворотной — петли с внешней стороны блока. */
function sashPatch(c: WindowCell, type: SashType): Partial<WindowSash> {
  const p: Partial<WindowSash> = { type };
  if (hasSide(type) && !c.sash.hinge) p.hinge = c.index === 0 ? 'start' : 'end';
  if (type === 'door' && c.sash.width == null) p.width = 700;
  if (type !== 'door') p.height = undefined;
  if (!opens(type)) p.shtulp = undefined;
  return p;
}

/** Схема окна спереди (из комнаты): створки с обозначениями открывания, выбранная — синим, размеры снизу. */
export function GlazingScheme({ o, cells, pick, onPick }: { o: OpeningValue; cells: WindowCell[]; pick?: WindowCell; onPick?: (c: WindowCell | null) => void }) {
  const total = blockWidth(o);
  // в кадре — само окно с полоской стены под ним (дверь в ряду — до пола)
  const zLow = Math.max(0, Math.min(...cells.map((c) => c.z0)) - 200);
  const zHigh = o.sill + o.height + 80;
  const W = 260;
  const H = 170;
  const k = Math.min((W - 20) / total, (H - 8) / (zHigh - zLow));
  const ox = (W - total * k) / 2;
  const X = (x: number) => ox + x * k;
  const Y = (z: number) => H - (z - zLow) * k;
  const main = cells.filter((c) => c.row === 'main' && !c.overDoor);
  return (
    <svg className="sketch" viewBox={`0 0 ${W} ${H + 18}`} width="100%" role="img" aria-label={`Окно: ${countsText(o)}`} onClick={() => onPick?.(null)}>
      <rect x="0" y="0" width={W} height={H} fill="#eceae6" />
      {cells.map((c, i) => {
        const on = pick && c.row === pick.row && c.index === pick.index && !c.overDoor;
        const [x0, x1, y0, y1] = [X(c.x0), X(c.x1), Y(c.z1), Y(c.z0)];
        return (
          <g
            key={i}
            style={{ cursor: onPick && !c.overDoor ? 'pointer' : undefined }}
            onClick={(e) => {
              e.stopPropagation();
              onPick?.(c);
            }}
          >
            <title>{c.overDoor ? 'глухая вставка над дверью' : `${sashLabel(c.sash.type)}, ${Math.round(c.x1 - c.x0)} мм`}</title>
            <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} fill={on ? '#cfe2ff' : '#dcecf6'} stroke={on ? '#185fdf' : INK} strokeWidth={on ? 2 : c.shtulp ? 0.6 : 1.2} />
            {sashMarks(c.sash.type, (c.sash.hinge ?? 'start') === 'start', x0 + 3, y0 + 3, x1 - 3, y1 - 3).map((pts, m) => (
              <polyline key={m} points={pts.join(' ')} fill="none" stroke={INK} strokeWidth="0.8" />
            ))}
          </g>
        );
      })}
      {main.map((c, i) => (
        <text key={`w${i}`} x={(X(c.x0) + X(c.x1)) / 2} y={H + 13} textAnchor="middle" fontSize="10" fill={INK}>
          {Math.round(c.x1 - c.x0)}
        </text>
      ))}
      {zLow === 0 && <line x1="0" y1={H} x2={W} y2={H} stroke={INK} />}
    </svg>
  );
}
