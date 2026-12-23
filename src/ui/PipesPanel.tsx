// «Трубы» (23.12.2026): по каждой системе — откуда идёт, к скольким приборам, что не подведено. Прокладка — сначала предложением на плане.
import { useMemo, useState } from 'react';
import {
  acceptPipes,
  changePipeSetup,
  declinePipes,
  offerPipes,
  PIPE_NAMES,
  pipesFor,
  pipesOf,
  pipesOffered,
  removePipes,
  removeSystemPipes,
  togglePipeTarget,
  placeSource,
  setupOf,
} from '../commands/pipeActions';
import { routeLength } from '../geometry/eng/eng';
import { blocksOpening, pipeStatus, PIPE_SOURCES, PIPE_SYSTEMS, usualLevel, type PipeStatus, type PipeSystem } from '../geometry/eng/pipes';
import { getDerived, type NamedRoom } from '../geometry/derived';
import { roomAt } from '../geometry/walls/rooms';
import { pointPos } from '../model/eng';
import { pointShort } from '../model/pointLook';
import { pointType, SYSTEM_COLORS, systemLayer } from '../model/engCatalog';
import { getActiveVariant } from '../model/factory';
import type { EngPoint, PipeSetup, Variant } from '../model/types';
import { useEditor } from '../store/editor';
import { LengthField } from './fields';
import { setViewMode } from './workspace';

/** «Стояк горячей — Ванна»: по комнате; одинаковые — с номером. */
function sourceNames(v: Variant, list: EngPoint[], own = (p: EngPoint): string => p.label || pointShort(p) || pointType(p.type)?.name || 'Источник'): string[] {
  const names = list.map((p) => {
    const pos = pointPos(v, p);
    const a = (pos.rotation * Math.PI) / 180;
    // настенный стоит на самой грани: смотрим чуть внутрь комнаты
    const at = p.host ? { x: pos.x - Math.sin(a) * 50, y: pos.y + Math.cos(a) * 50 } : pos;
    const room = roomAt(getDerived(v).rooms, at) as NamedRoom | null;
    return own(p) + (room?.name ? ` — ${room.name}` : '');
  });
  return names.map((n, i) => (names.filter((x) => x === n).length > 1 ? `${n}, ${names.slice(0, i + 1).filter((x) => x === n).length}-й` : n));
}

/** К чему ведут трубы: «Ванна — Санвузол, холодная вода». */
const targetNames = (v: Variant, ids: string[]): string[] =>
  sourceNames(
    v,
    ids.map((id) => v.points[id]),
    (p) => {
      const item = p.serves && v.furniture[p.serves.itemId]?.name;
      const own = p.label || pointShort(p) || pointType(p.type)?.name || 'Прибор';
      return item ? `${item}: ${own.toLowerCase()}` : own;
    },
  );

/** Как вести трубы одной системы: откуда, каким путём, на какой высоте, одной трубой или каждому свою. */
function PipeSetupFields({ r }: { r: PipeStatus }) {
  const project = useEditor((s) => s.project);
  const v = getActiveVariant(project);
  const setup = setupOf(
    v,
    useEditor((s) => s.pipeOffer),
    r.system,
  );
  const names = sourceNames(v, r.sources);
  const chosen = r.sources.some((p) => p.id === setup.sourceId) ? setup.sourceId! : '';
  const set = (patch: Partial<PipeSetup>) => changePipeSetup(r.system, patch);
  return (
    <div className="pipes-setup">
      <label className="field">
        <span className="field-label">Откуда</span>
        {r.sources.length > 1 ? (
          <select value={chosen} onChange={(e) => set({ sourceId: e.target.value || undefined })}>
            <option value="">К каждому от ближайшего</option>
            {r.sources.map((p, i) => (
              <option key={p.id} value={p.id}>
                Общий: {names[i]}
              </option>
            ))}
          </select>
        ) : (
          <span>{names[0]}, общий для всех</span>
        )}
      </label>
      <div className="btn-row">
        {PIPE_SOURCES[r.system].map((s) => (
          <button key={s.type} onClick={() => placeSource(s.type)}>
            ＋ {s.label}
          </button>
        ))}
      </div>
      <label className="field">
        <span className="field-label">Путь</span>
        <select value={setup.path ?? ''} onChange={(e) => set({ path: (e.target.value || undefined) as PipeSetup['path'] })}>
          <option value="">Вдоль стен</option>
          <option value="corner">Углом, коротко</option>
          <option value="flip">Углом в другую сторону</option>
          <option value="direct">Напрямик</option>
        </select>
      </label>
      <label className="field">
        <span className="field-label">Высота</span>
        <select value={setup.level ?? usualLevel(r.system)} onChange={(e) => set({ level: e.target.value as PipeSetup['level'] })}>
          {r.system !== 'vent' && <option value="floor">В полу</option>}
          <option value="port">На высоте выводов прибора</option>
          <option value="custom">Своя высота от пола</option>
          {r.system !== 'drain' && <option value="ceiling">Под потолком</option>}
        </select>
      </label>
      {setup.level === 'custom' && <LengthField label="Высота от пола" value={setup.height ?? 300} unit={project.settings.unit} min={0} onCommit={(height) => set({ height })} />}
      {r.system !== 'freon' && (
        <label className="field">
          <span className="field-label">К приборам</span>
          <select value={setup.scheme ?? ''} onChange={(e) => set({ scheme: (e.target.value || undefined) as PipeSetup['scheme'] })}>
            <option value="">Одна труба на всех</option>
            <option value="star">Каждому своя труба</option>
          </select>
        </label>
      )}
    </div>
  );
}

/** У прибора: показать, как пройдут его трубы. Ответ — здесь же, под кнопкой. */
export function DevicePipes({ p }: { p: EngPoint }) {
  const project = useEditor((s) => s.project);
  const v = getActiveVariant(project);
  const offer = useEditor((s) => s.pipeOffer);
  const systems = pipesFor(p, v);
  const rows = useMemo(() => pipeStatus(v).filter((r) => systems.includes(r.system)), [v, systems.join()]);
  if (!systems.length) return null;
  const ready = rows.filter((r) => r.sources.length);
  const none = rows.filter((r) => !r.sources.length);
  const locked = ready.some((r) => project.layers[systemLayer(r.system)].locked);
  const shown = offer?.variantId === v.id && (offer.only ?? offer.list).includes(p.id) && offer.list.includes(p.id);
  const laid = pipesOf(v, p, systems).length > 0;
  return (
    <div className="field">
      {none.map((r) => (
        <div key={r.system} className="field">
          <span>{PIPE_NAMES[r.system]}: на плане нет, откуда вести трубу. Поставьте:</span>
          <div className="btn-row">
            {PIPE_SOURCES[r.system].map((s) => (
              <button key={s.type} onClick={() => placeSource(s.type)}>
                {s.label}
              </button>
            ))}
          </div>
        </div>
      ))}
      {ready.length > 0 &&
        (locked ? (
          <p className="muted small">Слой с трубами заблокирован — снимите замок в «Слоях».</p>
        ) : shown ? (
          <>
            <p className="small" aria-live="polite">
              {offer.list.length > 1
                ? `Трубы показаны на чертеже, приборов: ${(offer.only ?? offer.list).filter((id) => offer.list.includes(id)).length}. `
                : 'Трубы только к этому прибору показаны на чертеже. '}
              {offer.replace ? 'Прежние заменятся. ' : ''}Проложить так?
            </p>
            <div className="btn-row">
              <button className="primary" onClick={acceptPipes}>
                Проложить
              </button>
              <button onClick={declinePipes}>Не нужно</button>
            </div>
          </>
        ) : (
          <button
            onClick={() =>
              offerPipes(
                ready.map((r) => r.system),
                undefined,
                p.id,
              )
            }
          >
            {laid ? 'Провести трубы заново' : 'Показать, как провести трубы'}
          </button>
        ))}
      {laid && !locked && !shown && <button onClick={() => removePipes(p)}>Убрать трубы этого прибора</button>}
    </div>
  );
}

/** Чем подвести, если приборов у системы ещё нет. */
const WHAT_FOR: Record<PipeSystem, string> = { cold: 'холодная вода', hot: 'горячая вода', drain: 'канализация', heat: 'отопление', gas: 'газ', vent: 'вентиляция', freon: 'кондиционер' };

export function PipesPanel() {
  const [open, setOpen] = useState<PipeSystem | null>(null);
  const v = getActiveVariant(useEditor((s) => s.project));
  const offer = useEditor((s) => s.pipeOffer);
  const rows = useMemo(() => pipeStatus(v).filter((r) => r.targets), [v]);
  const ready = rows.filter((r) => r.left && r.sources.length);
  const none = PIPE_SYSTEMS.filter((s) => !rows.some((r) => r.system === s));
  return (
    <div className="field pipes-panel">
      {rows.map((r) => (
        <div key={r.system} className="pipes-row">
          <div className="pipes-head">
            <span className="sys-dot" style={{ background: SYSTEM_COLORS[r.system] }} aria-hidden="true" />
            <span className="pipes-name">{PIPE_NAMES[r.system]}</span>
            <span className={r.left ? 'pipes-state todo' : 'pipes-state'}>{!r.left ? 'готово' : `${r.targets - r.left} из ${r.targets}`}</span>
          </div>
          {!r.sources.length ? (
            r.left > 0 && (
              <>
                <p className="muted small">Откуда идёт? Поставьте на план:</p>
                <div className="btn-row">
                  {PIPE_SOURCES[r.system].map((s) => (
                    <button key={s.type} onClick={() => placeSource(s.type)}>
                      {s.label}
                    </button>
                  ))}
                </div>
              </>
            )
          ) : (
            <div className="btn-row">
              {r.left > 0 && <button onClick={() => offerPipes([r.system])}>Проложить…</button>}
              <button aria-expanded={open === r.system} onClick={() => setOpen(open === r.system ? null : r.system)}>
                {open === r.system ? 'Свернуть' : 'Как вести'}
              </button>
              {r.routes.length > 0 && <button onClick={() => removeSystemPipes(r.system)}>Убрать</button>}
            </div>
          )}
          {open === r.system && r.sources.length > 0 && <PipeSetupFields r={r} />}
        </div>
      ))}
      {ready.length > 1 && !offer && (
        <button className="primary" onClick={() => offerPipes(ready.map((r) => r.system))}>
          Проложить все трубы…
        </button>
      )}
      {none.length > 0 && (
        <p className="muted small">
          {rows.length ? 'Ещё нет приборов: ' : 'Здесь появятся трубы, когда на плане будут приборы: '}
          {none.map((s) => WHAT_FOR[s]).join(', ')}.
        </p>
      )}
    </div>
  );
}

export function PipeOffer() {
  const [open, setOpen] = useState(false);
  const project = useEditor((s) => s.project);
  const offer = useEditor((s) => s.pipeOffer);
  const busy = useEditor((s) => !!s.kitchenWizard || !!s.kitchenBuild || s.workspace !== 'design');
  const view = useEditor((s) => s.viewMode);
  const v = getActiveVariant(project);
  const r = useMemo(() => (busy ? null : pipesOffered(v, offer)), [busy, v, offer]);
  // к чему ведём: все сняты — список остаётся, чтобы отметить снова
  const list = offer?.variantId === v.id ? offer.list.filter((id) => v.points[id]) : [];
  if (busy || !offer || !list.length || (!r && !offer.only)) return null;
  const names = targetNames(v, list);
  const isOn = (id: string) => !offer.only || offer.only.includes(id);
  const on = names.filter((_, i) => isOn(list[i]));
  const len = (s: string) => (r?.routes ?? []).filter((q) => q.system === s).reduce((a, q) => a + routeLength(r!.next, q, project.settings).total, 0);
  return (
    <div className="fix-offer" role="region" aria-label="Предложение: трубы">
      <p className="fix-offer-text" aria-live="polite">
        <strong>Проложить так?</strong> {!on.length ? 'Отметьте приборы.' : `${on.slice(0, 2).join(', ')}${on.length > 2 ? ` и ещё ${on.length - 2}` : ''}: `}
        {offer.systems
          .filter((s) => len(s))
          .map((s) => `${PIPE_NAMES[s].toLowerCase()}\u00a0— ${(Math.round(len(s) / 100) / 10).toString().replace('.', ',')}\u00a0м`)
          .join(', ')}
        {on.length ? '. ' : ' '}
        {offer.replace && on.length > 0 && 'Прежние трубы к ним заменятся. '}Поменять путь или высоту — слева, «Как вести». Это схема для длины и сметы, не проект.
      </p>
      {r?.routes.some((q) => blocksOpening(r.next, q)) && <p className="warn-text small">На этой высоте труба проходит через дверь или окно — выберите «В полу» или другую высоту.</p>}
      {open && list.length > 1 && (
        <div className="fix-offer-list">
          {list.map((id, i) => (
            <label key={id}>
              <input type="checkbox" checked={isOn(id)} onChange={() => togglePipeTarget(id)} />
              <span>{names[i]}</span>
            </label>
          ))}
        </div>
      )}
      <div className="fix-offer-btns">
        <button className="primary" disabled={!r} onClick={acceptPipes}>
          Проложить
        </button>
        {list.length > 1 && (
          <button aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? 'Скрыть список' : 'Выбрать приборы…'}
          </button>
        )}
        {view !== '2d' && <button onClick={() => setViewMode('2d')}>Показать на плане</button>}
        <button onClick={declinePipes}>Не нужно</button>
      </div>
    </div>
  );
}
