// Сборка блока розеток (22.12.2026): рамка как на стене — щёлкнуть гнездо, выбрать, что в нём; добавить, убрать, повернуть.
import { useState } from 'react';
import { FRAME_PRESETS, keySlots, MAX_SOCKETS, moduleKeys, SOCKET_MODULES, STD_FRAME, frameOf, frameSize, socketsOf, socketsText, withSockets } from '../model/socketBlock';
import type { EngPoint, SocketFrame, SocketModule } from '../model/types';
import { useEditor } from '../store/editor';
import { LengthField } from './fields';
import { SegmentedControl } from './kit';

type BlockValue = Pick<EngPoint, 'type' | 'sockets' | 'socketsVertical' | 'power' | 'frame'>;

export function SocketBlockEditor({
  value,
  onChange,
}: {
  value: BlockValue;
  /** from — какое прежнее гнездо теперь на каждом месте (null — новое). */
  onChange: (patch: Partial<EngPoint>, label: string, from: (number | null)[]) => void;
}) {
  const list = socketsOf(value);
  const [picked, setPicked] = useState((list?.length ?? 1) - 1);
  if (!list) return null;
  const at = Math.min(picked, list.length - 1);
  const vertical = !!value.socketsVertical && list.length > 1;
  const all = list.map((_, i) => i);
  const put = (next: SocketModule[], label: string, from: (number | null)[] = all, vert = vertical) => onChange(withSockets(value, next, vert), label, from);
  const slots = keySlots(value);
  const f = frameOf(value);
  const zoom = Math.min(Math.min(f.w, f.h) / STD_FRAME.w, list.length > 1 ? f.step / STD_FRAME.step : Infinity);
  const { width, height } = frameSize(list.length, vertical, f);
  const pad = 6;
  return (
    <div className="field socket-block">
      <span className="field-label">Гнёзда в рамке: {list.length}</span>
      <svg viewBox={`${-pad} ${-pad} ${width + 2 * pad} ${height + 2 * pad}`} style={{ maxHeight: vertical ? 220 : 84 }} role="group" aria-label={`Рамка: ${socketsText(list)}`}>
        <rect width={width} height={height} rx={6} fill="#fbfbfa" stroke="#8a9099" vectorEffect="non-scaling-stroke" />
        {list.map((m, i) => {
          const [x, y] = vertical ? [f.w / 2, f.h / 2 + i * f.step] : [f.w / 2 + i * f.step, f.h / 2];
          return (
            <g
              key={i}
              transform={`translate(${x} ${y}) scale(${zoom})`}
              className={`socket-post${i === at ? ' active' : ''}`}
              role="button"
              tabIndex={0}
              aria-pressed={i === at}
              aria-label={`Гнездо ${i + 1}: ${SOCKET_MODULES.find((d) => d.id === m)?.name}`}
              onClick={() => setPicked(i)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' && e.key !== ' ') return;
                e.preventDefault();
                setPicked(i);
              }}
            >
              <rect className="post-frame" x={-30} y={-30} width={60} height={60} rx={4} vectorEffect="non-scaling-stroke" />
              <ModuleFace kind={m} keys={slots.length > 1 ? slots.filter((k) => k.post === i).map((k) => k.key) : []} />
            </g>
          );
        })}
      </svg>
      {[
        { title: 'Розетки', of: SOCKET_MODULES.filter((d) => !moduleKeys(d.id)) },
        { title: 'Выключатели', of: SOCKET_MODULES.filter((d) => moduleKeys(d.id)) },
      ].map((g) => (
        <div key={g.title}>
          <span className="muted small">{g.title}</span>
          <SegmentedControl
            label={`${g.title}: что в гнезде ${at + 1}`}
            value={g.of.some((d) => d.id === list[at]) ? list[at] : undefined}
            options={g.of.map((d) => ({ value: d.id, label: d.name }))}
            onChange={(m) => {
              const next = list.map((x, i) => (i === at ? m : x));
              put(next, 'Состав рамки');
            }}
          />
        </div>
      ))}
      <div className="btn-row">
        <button
          disabled={list.length >= MAX_SOCKETS}
          onClick={() => {
            put([...list.slice(0, at + 1), list[at], ...list.slice(at + 1)], 'Добавить гнездо', [...all.slice(0, at + 1), null, ...all.slice(at + 1)]);
            setPicked(at + 1);
          }}
        >
          +&nbsp;Добавить гнездо
        </button>
        <button
          disabled={list.length <= 1}
          onClick={() => {
            put(
              list.filter((_, i) => i !== at),
              'Убрать гнездо',
              all.filter((i) => i !== at),
            );
            setPicked(Math.max(0, at - 1));
          }}
        >
          Убрать гнездо
        </button>
      </div>
      {list.length > 1 && (
        <SegmentedControl
          label="Рамка"
          value={vertical}
          options={[
            { value: false, label: 'в ряд' },
            { value: true, label: 'столбиком' },
          ]}
          onChange={(vert) => put(list, 'Положение рамки', all, vert)}
        />
      )}
      <p className="muted small">Щёлкните гнездо, чтобы сменить его. В рамке до {MAX_SOCKETS} гнёзд.</p>
    </div>
  );
}

/** Размер рамки: у нестандартной серии — свой; можно сразу у всех розеток и выключателей (22.12.2026). */
export function FrameSizeFields({ p, onChange, onAll }: { p: BlockValue; onChange: (f: SocketFrame) => void; onAll?: (f: SocketFrame) => void }) {
  const unit = useEditor((s) => s.project.settings.unit);
  const f = frameOf(p);
  const n = socketsOf(p)?.length ?? 1;
  const vertical = !!p.socketsVertical && n > 1;
  const size = frameSize(n, vertical, f);
  const more = f.step * (n - 1);
  return (
    <div className="field">
      <span className="field-label">Размер рамки</span>
      <div className="dim-fields">
        <LengthField label={n > 1 && !vertical ? 'Ширина всей рамки' : 'Ширина'} value={size.width} unit={unit} min={40} onCommit={(x) => onChange({ ...f, w: vertical ? x : x - more })} />
        <LengthField label={vertical ? 'Высота всей рамки' : 'Высота'} value={size.height} unit={unit} min={40} onCommit={(x) => onChange({ ...f, h: vertical ? x - more : x })} />
        {n > 1 && <LengthField label="Между центрами гнёзд" value={f.step} unit={unit} min={40} onCommit={(step) => onChange({ ...f, step })} />}
      </div>
      {socketsOf(p) && (
        <>
          <span className="muted small">Рамка на одно гнездо</span>
          <SegmentedControl
            label="Рамка на одно гнездо"
            value={`${f.w}×${f.h}`}
            options={FRAME_PRESETS.map(([w, h]) => ({ value: `${w}×${h}`, label: `${w}×${h}` }))}
            onChange={(k) => {
              const [w, h] = k.split('×').map(Number);
              onChange({ ...f, w, h });
            }}
          />
        </>
      )}
      {onAll && socketsOf(p) && (
        <button className="small-btn" onClick={() => onAll(f)} title="Рамка на одно гнездо и шаг — такие же у всех розеток и выключателей этого варианта и у новых">
          Такой размер у всех розеток и выключателей
        </button>
      )}
    </div>
  );
}

function ModuleFace({ kind, keys }: { kind: SocketModule; /** Номера клавиш — те же, что в подписях «включает». */ keys: number[] }) {
  const ink = '#2b2f36';
  if (kind === 'power')
    return (
      <>
        <circle r={20} fill="#dfe2e6" stroke="#8a9099" vectorEffect="non-scaling-stroke" />
        <circle cx={-9.5} r={3} fill={ink} />
        <circle cx={9.5} r={3} fill={ink} />
      </>
    );
  if (kind === 'usb')
    return (
      <>
        {[-9, 9].map((x) => (
          <rect key={x} x={x - 3.5} y={-8} width={7} height={16} rx={1.5} fill={ink} />
        ))}
      </>
    );
  if (kind === 'lan') return <path d="M-8 6V-4H-4V-8H4V-4H8V6Z" fill={ink} />;
  if (kind === 'switch1' || kind === 'switch2' || kind === 'switchPass' || kind === 'master')
    return (
      <>
        <rect x={-23} y={-23} width={46} height={46} rx={3} fill="#ffffff" stroke="#8a9099" vectorEffect="non-scaling-stroke" />
        {kind === 'switch2' && <path d="M0 -23V23" stroke="#8a9099" vectorEffect="non-scaling-stroke" />}
        {keys.map((k, i) => (
          <text
            key={k}
            x={kind === 'switch2' ? (i ? 11.5 : -11.5) : 0}
            y={kind === 'switchPass' ? -16 : 0}
            fontSize={kind === 'switchPass' ? 11 : 17}
            textAnchor="middle"
            dominantBaseline="central"
            fill={ink}
          >
            {k}
          </text>
        ))}
        {kind === 'master' && (
          <text x={14} y={-14} fontSize={11} textAnchor="middle" dominantBaseline="central" fill="#d12f2f">
            М
          </text>
        )}
        {kind === 'switchPass' && <path d="M-8 -6L0 -14L8 -6M-8 6L0 14L8 6" fill="none" stroke={ink} strokeWidth={3} />}
      </>
    );
  if (kind === 'dimmer')
    return (
      <>
        <circle r={19} fill="#ffffff" stroke="#8a9099" vectorEffect="non-scaling-stroke" />
        <path d="M0 -6V-16" stroke={ink} strokeWidth={3} />
      </>
    );
  if (kind === 'tv')
    return (
      <>
        <circle r={9} fill="none" stroke={ink} strokeWidth={3} />
        <circle r={3} fill={ink} />
      </>
    );
  return null;
}
