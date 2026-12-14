// «Общий фасад на несколько секций» (ТЗ v2 §9): список общих фасадов шкафа и добавление нового.
// Данные и правила — model/frontSpans.ts, детали — spanFrontParts (geometry/cabinetParts.ts).
import { useState } from 'react';
import { editCabinet, setSection } from '../../commands/cabinetActions';
import type { CabinetSpec, FrontSpan, OpenKind } from '../../model/cabinet';
import { uid } from '../../model/factory';
import { addSpan, patchSpan, removeSpan, spanError, spanSections, spanSuffix, SPAN_KIND_NAMES } from '../../model/frontSpans';
import type { FurnitureItem } from '../../model/types';
import { pickCabinetPart } from '../../store/editor';
import { OptNumberField } from '../fields';
import { FacadeOwn } from './CabinetFronts';
import { IconButton, RadioOptionGroup } from '../kit';
import { FrontIcon, type FrontIconName } from './FrontIcons';

const KIND_ICON: Record<FrontSpan['kind'], FrontIconName> = { door: 'hinged-left', doors: 'two', flap: 'lift' };
const KIND_OPTIONS = (Object.keys(SPAN_KIND_NAMES) as FrontSpan['kind'][]).map((k) => ({ value: k, label: SPAN_KIND_NAMES[k], icon: <FrontIcon name={KIND_ICON[k]} /> }));
const DOOR_OPENINGS: [OpenKind, string, FrontIconName][] = [
  ['left', 'Петли слева', 'hinged-left'],
  ['right', 'Петли справа', 'hinged-right'],
  ['sliding', 'Купе', 'sliding'],
];
const FLAP_OPENINGS: [OpenKind, string, FrontIconName][] = [
  ['up', 'Вверх', 'lift'],
  ['down', 'Вниз', 'flap'],
  ['lift', 'Подъёмник', 'lift'],
];

/** Номера секций «1–3» или «1, 2». */
function secRange(idx: number[]): string {
  const n = idx.map((i) => i + 1);
  return n.length > 2 ? `${n[0]}–${n[n.length - 1]}` : n.join(', ');
}

/** only — только переданные общие фасады (в «Выбрано»), без добавления. */
export function FrontSpansPanel({ f, c, only }: { f: FurnitureItem; c: CabinetSpec; only?: boolean }) {
  const spans = c.spans ?? [];
  if (c.corner || c.shape || c.sections.length < 2) return null;
  // правки идут в настоящий шкаф предмета: c здесь может быть урезан до одного фасада
  const full = only ? null : c;
  return (
    <div className="front-spans">
      {!only && <div className="field-label">Общий фасад на несколько секций</div>}
      {spans.map((sp) => (
        <SpanRow key={sp.id} f={f} c={full ?? c} sp={sp} />
      ))}
      {!only && <AddSpan f={f} c={c} />}
    </div>
  );
}

function SpanRow({ f, c, sp }: { f: FurnitureItem; c: CabinetSpec; sp: FrontSpan }) {
  const idx = spanSections(c, sp);
  const err = spanError(c, sp);
  const edit = (p: Partial<FrontSpan>, label: string) => editCabinet(f.id, (x) => patchSpan(x, sp.id, p), label);
  const first = c.sections[idx[0]];
  const openings = sp.kind === 'flap' ? FLAP_OPENINGS : sp.kind === 'door' ? DOOR_OPENINGS : DOOR_OPENINGS.filter(([o]) => o !== 'right');
  return (
    <div className="span-row">
      <div className="span-row-head">
        <button className="link-btn" onClick={() => pickCabinetPart(f.id, sp.kind === 'flap' ? `span:${sp.id}:flap` : `span:${sp.id}:door:0`)} title="Выбрать на схеме">
          Секции {secRange(idx)} · {SPAN_KIND_NAMES[sp.kind].toLowerCase()}
        </button>
        <IconButton icon="close" label="Убрать общий фасад — вернуть фасады секций" onClick={() => editCabinet(f.id, (x) => removeSpan(x, sp.id), 'Убрать общий фасад')} />
      </div>
      {err && <p className="field-error small">{err}</p>}
      <RadioOptionGroup label="Вид общего фасада" value={sp.kind} options={KIND_OPTIONS} onChange={(kind) => edit({ kind }, 'Вид общего фасада')} />
      <RadioOptionGroup
        label="Открывание общего фасада"
        value={sp.opening}
        options={openings.map(([value, label, icon]) => ({ value, label, icon: <FrontIcon name={icon} /> }))}
        onChange={(opening) => edit({ opening }, 'Открывание общего фасада')}
      />
      <div className="dim-fields">
        <OptNumberField label="Низ от низа шкафа" value={sp.z0} suffix="мм" decimals={0} placeholder="все фасады" onCommit={(v) => edit({ z0: v }, 'Низ общего фасада')} />
        <OptNumberField label="Верх от низа шкафа" value={sp.z1} suffix="мм" decimals={0} placeholder="все фасады" onCommit={(v) => edit({ z1: v }, 'Верх общего фасада')} />
      </div>
      <p className="muted small">Закрывает фасады секций, середина которых попадает между низом и верхом; пусто — все фасады этих секций. Полки, внутренние ящики и ниши остаются.</p>
      {first && (
        <details className="cab-more">
          <summary>Вид и цвет общего фасада</summary>
          <FacadeOwn f={f} c={c} sec={first} suffix={spanSuffix(sp.id)} onlyThis onEdit={(p, label) => editCabinet(f.id, (x) => setSection(x, first.id, p), label)} />
        </details>
      )}
    </div>
  );
}

function AddSpan({ f, c }: { f: FurnitureItem; c: CabinetSpec }) {
  const [sel, setSel] = useState<string[]>(() => c.sections.map((s) => s.id));
  const [kind, setKind] = useState<FrontSpan['kind']>('doors');
  const picked = c.sections.filter((s) => sel.includes(s.id)).map((s) => s.id);
  const err = spanError({ ...c, spans: [...(c.spans ?? []), { id: '_new', sections: picked, kind, opening: 'left' }] }, { id: '_new', sections: picked, kind, opening: 'left' });
  return (
    <details className="cab-more span-add">
      <summary>＋ Объединить секции общим фасадом</summary>
      <div className="span-secs" role="group" aria-label="Секции общего фасада">
        {c.sections.map((s, i) => (
          <label key={s.id} className="check">
            <input type="checkbox" checked={sel.includes(s.id)} onChange={(e) => setSel(e.target.checked ? [...sel, s.id] : sel.filter((x) => x !== s.id))} />
            Секция {i + 1}
          </label>
        ))}
      </div>
      <RadioOptionGroup label="Вид нового общего фасада" value={kind} options={KIND_OPTIONS} onChange={setKind} />
      {err && <p className="field-error small">{err}</p>}
      <div className="btn-row">
        <button disabled={!!err} onClick={() => editCabinet(f.id, (x) => addSpan(x, picked, kind, uid()), 'Общий фасад на несколько секций')}>
          Объединить
        </button>
      </div>
    </details>
  );
}
