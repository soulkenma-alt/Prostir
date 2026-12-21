// Раскладка плитки на стене (14.12.2026): рисунок, привязки по горизонтали (угол комнаты, центр стены, ось окна, швы пола, своё)
// и по высоте (целая снизу / сверху / по центру / шов на высоте), откосы, шов и запас; правка сразу у всех стен комнаты с этой плиткой.
import { useState } from 'react';
import { setWallLayout } from '../commands/wallCeilingActions';
import { sideFrame } from '../geometry/finish/wallFinish';
import { H_MODE_HINTS, H_MODE_NAMES, roomCorners, sideOpeningList, V_MODE_NAMES, wallLayoutGroup, wallLayoutOf, type WallHMode, type WallVMode } from '../geometry/finish/wallLayout';
import { getActiveVariant } from '../model/factory';
import type { WallFinish, WallLayout } from '../model/finish';
import type { Point } from '../model/types';
import { useEditor } from '../store/editor';
import { Check, NumberField, OptNumberField } from './fields';
import { SegmentedControl } from './kit';

const PATTERNS: { value: WallLayout['pattern']; label: string; title: string }[] = [
  { value: 'straight', label: 'Прямая', title: 'Шов в шов' },
  { value: 'offset', label: 'Со смещением', title: 'Ряды со сдвигом (кирпичиком)' },
  { value: 'herringbone', label: 'Ёлочка', title: 'Ёлочка' },
  { value: 'diagonal', label: 'Диагональ', title: 'Под 45°' },
];

const OFFSETS: { value: number; label: string }[] = [
  { value: 0.5, label: '½' },
  { value: 1 / 3, label: '⅓' },
  { value: 0.25, label: '¼' },
];

export function WallLayoutPanel({ w }: { w: WallFinish }) {
  const project = useEditor((s) => s.project);
  const v = getActiveVariant(project);
  const info = wallLayoutOf(v, project, w.id);
  const group = wallLayoutGroup(v, w.id);
  const [all, setAll] = useState(true);
  const f = sideFrame(v, w.wallId, w.side);
  if (!info || !f) return null;
  const L: WallLayout = w.layout ?? { pattern: 'straight' };
  const many = all && group.length > 1;
  const set = (patch: Partial<WallLayout>, label?: string) => setWallLayout(w.id, patch, many, label);
  const hMode: WallHMode = L.hMode ?? 'corner';
  const vMode: WallVMode = L.vMode ?? 'bottom';
  const corners = roomCorners(v, w.wallId, w.side);
  const holes = sideOpeningList(v, w.wallId, w.side);
  const cornerIdx = L.hRef && typeof L.hRef === 'object' ? corners.findIndex((c) => Math.hypot(c.x - (L.hRef as Point).x, c.y - (L.hRef as Point).y) < 1) : -1;
  const wallMid: Point = { x: f.a.x + f.axis.x * ((f.from + f.to) / 2), y: f.a.y + f.axis.y * ((f.from + f.to) / 2) };
  const setH = (m: WallHMode) => {
    if (m === 'center') set({ hMode: m, hRef: wallMid }, 'Раскладка по центру стены');
    else if (m === 'opening') set({ hMode: m, hRef: holes[0]?.id }, 'Раскладка по оси окна');
    else if (m === 'own') set({ hMode: m, hRef: undefined, origin: { x: f.from, y: 0 } }, 'Своё начало раскладки');
    else set({ hMode: m, hRef: undefined }, 'Привязка раскладки');
  };
  const canRows = L.pattern === 'straight' || L.pattern === 'offset';
  return (
    <div className="wall-layout">
      <div className="block-title">Раскладка плитки</div>
      {group.length > 1 && <Check label={`Для всех стен комнаты с этой плиткой (${group.length}) — сетка общая, через углы`} checked={all} onChange={setAll} />}
      <SegmentedControl label="Рисунок" value={L.pattern} options={PATTERNS} onChange={(pattern) => set({ pattern }, 'Рисунок раскладки')} />
      {canRows && <Check label="Плитка вертикально (длинной стороной вверх)" checked={!!L.vertical} onChange={(vertical) => set({ vertical: vertical || undefined }, 'Плитка вертикально')} />}
      {L.pattern === 'offset' && (
        <SegmentedControl label="Смещение рядов" value={OFFSETS.find((o) => Math.abs(o.value - (L.offset ?? 0.5)) < 0.01)?.value} options={OFFSETS} onChange={(offset) => set({ offset }, 'Смещение рядов')} />
      )}
      <label className="field">
        <span className="field-label">По горизонтали</span>
        <select value={hMode} onChange={(e) => setH(e.target.value as WallHMode)}>
          {(Object.keys(H_MODE_NAMES) as WallHMode[]).map((k) => (
            <option key={k} value={k} disabled={k === 'opening' && !holes.length && hMode !== 'opening'}>
              {H_MODE_NAMES[k]}
            </option>
          ))}
        </select>
      </label>
      <p className="muted small">{H_MODE_HINTS[hMode]}</p>
      {hMode === 'corner' && corners.length > 0 && (
        <label className="field">
          <span className="field-label">Угол подрезки</span>
          <select value={cornerIdx} onChange={(e) => set({ hRef: +e.target.value < 0 ? undefined : corners[+e.target.value] }, 'Угол подрезки')}>
            <option value={-1}>Авто — у двери</option>
            {corners.map((_, i) => (
              <option key={i} value={i}>
                Угол {i + 1}
              </option>
            ))}
          </select>
        </label>
      )}
      {hMode === 'opening' && holes.length > 1 && (
        <label className="field">
          <span className="field-label">Окно / ниша</span>
          <select value={typeof L.hRef === 'string' ? L.hRef : ''} onChange={(e) => set({ hRef: e.target.value }, 'Ось раскладки')}>
            {holes.map((o, i) => (
              <option key={o.id} value={o.id}>
                {i + 1}. {o.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {hMode === 'own' && (
        <NumberField label="Первый шов от левого края" value={(L.origin?.x ?? f.from) - f.from} suffix="мм" decimals={0} onCommit={(x) => set({ origin: { x: f.from + x, y: L.origin?.y ?? 0 } }, 'Начало раскладки')} />
      )}
      {info.floorMissing && <p className="warn small">⚠ В комнате нет плитки пола с раскладкой — швы взяты от края стены.</p>}
      {hMode !== 'opening' && holes.length > 0 && (
        <button className="link-btn" onClick={() => set({ hMode: 'opening', hRef: holes[0].id }, 'Шов по оси окна')} title="Ось окна / ниши — по шву или по середине плитки (что даёт края крупнее)">
          Шов по оси {holes[0].name === 'ниша' ? 'ниши' : 'окна'}
        </button>
      )}
      <label className="field">
        <span className="field-label">По высоте</span>
        <select value={vMode} onChange={(e) => set({ vMode: e.target.value as WallVMode }, 'Раскладка по высоте')}>
          {(Object.keys(V_MODE_NAMES) as WallVMode[]).map((k) => (
            <option key={k} value={k}>
              {V_MODE_NAMES[k]}
            </option>
          ))}
        </select>
      </label>
      {vMode === 'at' && <NumberField label="Шов на высоте" value={L.vAt ?? 1000} suffix="мм" decimals={0} min={0} onCommit={(vAt) => set({ vAt }, 'Шов на высоте')} />}
      {holes.length > 0 && <Check label="Откосы окон и ниш — тоже плиткой" checked={!!L.reveals} onChange={(reveals) => set({ reveals: reveals || undefined }, 'Откосы плиткой')} />}
      <div className="dim-fields">
        <OptNumberField label="Шов" value={L.joint} suffix="мм" placeholder="как у плитки" onCommit={(joint) => set({ joint }, 'Шов плитки')} />
        <OptNumberField label="Узкая, до" value={L.narrow} suffix="мм" placeholder="авто" onCommit={(narrow) => set({ narrow }, 'Порог узкой подрезки')} />
      </div>
      <OptNumberField label="Запас" value={L.reserve} suffix="%" placeholder="как у материала" onCommit={(reserve) => set({ reserve }, 'Запас плитки')} />
      <p className="small">
        Целых <b>{info.full}</b>, подрезок <b>{info.cuts}</b>
        {info.revealCount ? (
          <>
            , на откосы <b>{info.revealCount}</b>
          </>
        ) : null}
        . Купить с запасом {info.reserve}% — <b>{info.withReserve} шт.</b>
      </p>
      {info.narrow > 0 && (
        <p className="warn small">
          ⚠ Узких подрезок: <b>{info.narrow}</b> — их трудно резать и они заметны. Попробуйте другой угол подрезки, «По центру стены» или сдвиг по высоте.
        </p>
      )}
    </div>
  );
}
