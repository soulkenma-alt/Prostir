// Редактор параметрической мебели в правой панели — по образцу конструктора шкафов: [Готовые конфигурации | Ручная настройка],
// в ручной — раскрывающиеся разделы (открыт один): Размеры, Конструкция, Секции и элементы, Фасады и открывание, Наполнение,
// Материалы и цвета, Механизмы и состояния, Дополнительно, Размещение. Показываются только разделы, где есть поля.
// Каждый элемент (подушка, ящик, полотно) правится отдельно — своё значение перекрывает общее, «Как у всех» — сбросить.
// Все правки — через историю (updateFurnitureAction / patchDraft), новый предмет правится без истории (DRAFT_ID).
import type { ConfigDef } from '../../geometry/families/core';
import { formConfigs, groupConfigs, MOUNT_NAMES, sizeVariants } from './pageModel';
import { useState, type ReactNode } from 'react';
import { applyConfig, configLoses, configModified, ctxOf, SECTION_TITLES, withState, withValue, type Ctx, type ElementDef, type FieldDef, type SectionId } from '../../geometry/families';
import type { ParamValue } from '../../model/param';
import type { FurnitureItem } from '../../model/types';
import { askConfirm, useEditor } from '../../store/editor';
import { Check, LengthField, NumberField } from '../fields';
import { MaterialPicker } from '../MaterialPicker';
import { Fold, patchItem } from './cabinetUi';
import { ParamThumb } from './ParamThumb';

type Group = SectionId | 'place';
let lastMode: 'presets' | 'manual' = 'presets';
let lastOpen: Group | null = 'size';
const ORDER: SectionId[] = ['size', 'construction', 'elements', 'fronts', 'fill', 'materials', 'mechanism', 'extra'];

export function ParamEditor({ f, sizes, placement }: { f: FurnitureItem; sizes: ReactNode; placement: ReactNode }) {
  useEditor((s) => s.project);
  const c = ctxOf(f);
  const [mode, setModeS] = useState(lastMode);
  const [open, setOpenS] = useState<Group | null>(lastOpen);
  const [el, setEl] = useState<string | null>(null);
  if (!c) return null;
  const setMode = (m: typeof mode) => setModeS((lastMode = m));
  const toggle = (g: Group) => setOpenS((prev) => (lastOpen = prev === g ? null : g));
  // только виды того же типа (журнальный столик — формы журнального, не письменный и барный; 13.12.2026)
  const typeRef = { type: f.type, param: { family: c.spec.family, config: c.spec.config } };
  const same = new Set(groupConfigs(typeRef));
  // «Готовые» — по одной на форму; размер и крепление той же формы — в «Размерах» (14.12.2026)
  const forms = new Set(formConfigs(typeRef, c.spec.config));
  const configs = c.fam.configs.filter((x) => (same.size ? forms.has(x.id) : !x.group || x.group === c.cfg?.group));
  const sizes2 = same.size ? sizeVariants(typeRef, c.spec.config).map((id) => c.fam.configs.find((x) => x.id === id)!) : [];
  const modified = configModified(c.spec);
  const cfg = c.cfg;

  const pickConfig = (to: (typeof configs)[number]) => {
    const run = () => patchItem(f, applyConfig(c.spec, to), `Конфигурация: ${to.name}`);
    const lost = to.id === c.spec.config ? (modified ? ['свои изменения'] : []) : configLoses(c.spec, to);
    if (lost.length) askConfirm('Сменить конфигурацию?', `Будут заменены: ${lost.join(', ')}. Материалы и цвета сохранятся. Отменить — Ctrl+Z.`, run, 'Заменить');
    else run();
  };

  // правка значения: размеры, которые за ним следуют (матрас → ширина), и само значение (вычисляемое из габарита не хранится)
  const setValue = (field: FieldDef, value: ParamValue | undefined, elKey?: string) => {
    const size = value !== undefined && !elKey ? (c.fam.sizeFor?.(c, field.key, value) ?? null) : null;
    const computed = !elKey && !!c.fam.computed?.[field.key];
    const param = computed ? c.spec : withValue(c.spec, field.key, value, elKey);
    patchItem(f, { ...size, param }, field.label);
  };
  const setStateV = (key: string, value: string, label: string) => patchItem(f, { param: withState(c.spec, key, value) }, label);

  const visible = (x: FieldDef) => !x.when || x.when(c);
  const bySection = new Map<SectionId, FieldDef[]>();
  for (const x of c.fam.fields.filter(visible)) bySection.set(x.section, [...(bySection.get(x.section) ?? []), x]);
  const states = (c.fam.states ?? []).filter((s) => !s.when || s.when(c));
  const elements = c.fam.elements?.(c) ?? [];

  const fold = (g: Group, title: string, summary: string, body: ReactNode) => (
    <Fold key={g} title={title} summary={summary} open={open === g} onToggle={() => toggle(g)}>
      {body}
    </Fold>
  );

  return (
    <div className="cab param-editor">
      {configs.length > 1 && (
        <div className="segmented cfg-mode" role="tablist" aria-label="Способ настройки">
          <button role="tab" aria-selected={mode === 'presets'} className={mode === 'presets' ? 'active' : ''} onClick={() => setMode('presets')}>
            Готовые конфигурации
          </button>
          <button role="tab" aria-selected={mode === 'manual'} className={mode === 'manual' ? 'active' : ''} onClick={() => setMode('manual')}>
            Ручная настройка
          </button>
        </div>
      )}
      {/* состояния механизмов — всегда на виду (сложен / разложен, ящики), а не только в разделе */}
      {states.length > 0 && <States c={c} states={states} onSet={setStateV} />}
      {mode === 'presets' && configs.length > 1 ? (
        <div className="preset-gallery">
          <p className="small preset-status">
            Сейчас: <b>{cfg?.name}</b>
            {modified && (
              <>
                {' '}
                — <span className="preset-modified">изменено вручную</span>
              </>
            )}
          </p>
          <div className="preset-grid" role="radiogroup" aria-label="Готовые конфигурации">
            {configs.map((x) => {
              const active = x.id === c.spec.config;
              const pf: FurnitureItem = { ...f, ...applyConfig(c.spec, x) };
              return (
                <button
                  key={x.id}
                  role="radio"
                  aria-checked={active}
                  className={`preset-card ${active ? 'active' : ''} ${active && modified ? 'modified' : ''}`}
                  onClick={() => pickConfig(x)}
                  title={`${x.name}${active && modified ? ' (изменено вручную — выбрать снова, чтобы вернуть)' : ''}`}
                >
                  <ParamThumb f={pf} cacheKey={`cfg:${c.fam.id}:${x.id}${f.mirror ? ':m' : ''}`} className="preset-thumb" />
                  <span className="preset-name">{x.name}</span>
                </button>
              );
            })}
          </div>
          <p className="muted small">
            Конфигурация задаёт устройство и размеры; материалы и цвета при смене сохраняются. Точная настройка —{' '}
            <button className="link-btn" onClick={() => setMode('manual')}>
              ручная настройка
            </button>
            .
          </p>
        </div>
      ) : null}
      <div className="cab-groups">
        {fold(
          'size',
          SECTION_TITLES.size,
          `${Math.round(f.width)} × ${Math.round(f.depth)} × ${Math.round(f.height)}`,
          <>
            {sizes2.length > 1 && <SizeVariants cur={c.spec.config} list={sizes2} onPick={pickConfig} />}
            {sizes}
            <Fields c={c} fields={bySection.get('size') ?? []} onSet={setValue} />
          </>,
        )}
        {mode === 'manual' &&
          ORDER.filter((s) => s !== 'size').map((s) => {
            const fields = bySection.get(s) ?? [];
            const hasEls = s === 'elements' && elements.length > 0;
            const hasStates = s === 'mechanism' && states.length > 0;
            if (!fields.length && !hasEls && !hasStates) return null;
            return fold(
              s,
              SECTION_TITLES[s],
              summaryOf(c, fields, s === 'elements' ? elements.length : 0),
              <>
                <Fields c={c} fields={fields} onSet={setValue} />
                {hasEls && <Elements c={c} els={elements} sel={el} onSel={setEl} onSet={setValue} />}
              </>,
            );
          })}
        {fold('place', 'Расположение', `от пола ${Math.round(f.elevation)}`, placement)}
      </div>
    </div>
  );
}

function summaryOf(c: Ctx, fields: FieldDef[], els: number): string {
  if (els) return `${els} шт.`;
  const sel = fields.find((x) => x.kind === 'select');
  if (sel) return sel.options?.find((o) => o.id === c.s(sel.key))?.name ?? '';
  const look = fields.find((x) => x.kind === 'look');
  if (look) return c.look(look.key, look.fallback ?? '#ccc').material ? 'материал' : 'цвет';
  return '';
}

function States({ c, states, onSet }: { c: Ctx; states: NonNullable<Ctx['fam']['states']>; onSet: (key: string, v: string, label: string) => void }) {
  return (
    <div className="param-states">
      {states.map((s) => (
        <div key={s.key} className="field">
          <span className="field-label">{s.label}</span>
          <div className="segmented wrap" role="radiogroup" aria-label={s.label}>
            {s.options.map((o) => (
              <button
                key={o.id}
                role="radio"
                aria-checked={c.st(s.key) === o.id}
                className={c.st(s.key) === o.id ? 'active' : ''}
                onClick={() => onSet(s.key, o.id, `${s.label}: ${o.name.toLowerCase()}`)}
              >
                {o.name}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function Fields({ c, fields, onSet, el }: { c: Ctx; fields: FieldDef[]; onSet: (x: FieldDef, v: ParamValue | undefined, el?: string) => void; el?: string }) {
  const unit = useEditor((s) => s.project.settings.unit);
  // отражённый предмет: «слева / справа» — как видно, а в данных — до отражения
  const seen = (x: FieldDef, v: ParamValue | undefined) => {
    const o = v === 'left' ? 'right' : v === 'right' ? 'left' : null;
    return c.f.mirror && o && x.options?.some((q) => q.id === o) ? o : v;
  };
  const val = (x: FieldDef) => seen(x, el ? c.part(el, x.key) : c.get(x.key));
  return (
    <>
      {fields.map((x) => {
        const v = val(x);
        switch (x.kind) {
          case 'length':
            return (
              <div key={x.key}>
                <LengthField label={x.label} value={typeof v === 'number' ? v : 0} unit={unit} min={x.min ?? 0} onCommit={(n) => onSet(x, clamp(n, x), el)} />
                {x.presets && (
                  <div className="width-buttons">
                    {x.presets.map((p) => (
                      <button aria-pressed={!!(Math.round(Number(v)) === p)} key={p} className={Math.round(Number(v)) === p ? 'active' : ''} onClick={() => onSet(x, p, el)}>
                        {p}
                      </button>
                    ))}
                  </div>
                )}
                {x.hint && <p className="muted small">{x.hint}</p>}
              </div>
            );
          case 'number':
            return <NumberField key={x.key} label={x.label} value={typeof v === 'number' ? v : 0} suffix={x.suffix ?? 'шт.'} decimals={0} onCommit={(n) => onSet(x, clamp(Math.round(n), x), el)} />;
          case 'bool':
            return <Check key={x.key} label={x.label} checked={v === true} onChange={(on) => onSet(x, on, el)} />;
          case 'select':
            return (
              <div key={x.key} className="field">
                <span className="field-label">{x.label}</span>
                <div className="segmented wrap" role="radiogroup" aria-label={x.label}>
                  {x.options?.map((o) => (
                    <button key={o.id} role="radio" aria-checked={v === o.id} className={v === o.id ? 'active' : ''} onClick={() => onSet(x, seen(x, o.id), el)}>
                      {o.name}
                    </button>
                  ))}
                </div>
                {x.hint && <p className="muted small">{x.hint}</p>}
              </div>
            );
          case 'look': {
            const s = typeof v === 'string' ? v : undefined;
            const own = el ? c.spec.parts?.[el]?.[x.key] !== undefined : c.spec.v[x.key] !== undefined;
            return (
              <MaterialPicker
                key={x.key}
                label={x.label}
                groups={x.groups}
                material={s && !s.startsWith('#') ? s : undefined}
                color={s && s.startsWith('#') ? s : (c.look(x.key, x.fallback ?? '#cccccc', el).color ?? x.fallback)}
                inherit={el ? { ...c.look(x.key, x.fallback ?? '#cccccc'), source: 'inherited', label: 'как у всех' } : undefined}
                onMaterial={(m) => onSet(x, m, el)}
                onColor={(col) => onSet(x, col, el)}
                onReset={own ? () => onSet(x, undefined, el) : undefined}
                resetLabel={el ? 'Как у всех' : 'По умолчанию'}
              />
            );
          }
        }
        return null;
      })}
    </>
  );
}

const clamp = (n: number, x: FieldDef) => Math.max(x.min ?? -Infinity, Math.min(x.max ?? Infinity, n));

function Elements({
  c,
  els,
  sel,
  onSel,
  onSet,
}: {
  c: Ctx;
  els: ElementDef[];
  sel: string | null;
  onSel: (k: string | null) => void;
  onSet: (x: FieldDef, v: ParamValue | undefined, el?: string) => void;
}) {
  const cur = els.find((e) => e.key === sel) ?? null;
  return (
    <>
      <div className="segmented wrap" role="radiogroup" aria-label="Элемент">
        {els.map((e) => (
          <button
            key={e.key}
            role="radio"
            aria-checked={sel === e.key}
            className={`${sel === e.key ? 'active' : ''} ${c.spec.parts?.[e.key] ? 'own' : ''}`}
            onClick={() => onSel(sel === e.key ? null : e.key)}
          >
            {e.name}
            {c.spec.parts?.[e.key] ? ' •' : ''}
          </button>
        ))}
      </div>
      {cur ? <Fields c={c} fields={cur.fields} onSet={onSet} el={cur.key} /> : <p className="muted small">Выберите элемент — его настройки меняются только у него («•» — настроен отдельно).</p>}
    </>
  );
}

/**
 * Только материалы и цвета не-корпусной мебели (обивка, ткань, дерево, металл) — для «Отделки» (ТЗ 29.11 п. 46, 50):
 * общие поля раздела «Материалы и цвета» и свои у элементов (подушка, сиденье), если у элемента есть поле вида.
 */
export function ParamLooks({ f }: { f: FurnitureItem }) {
  useEditor((s) => s.project);
  const [el, setEl] = useState<string | null>(null);
  const c = ctxOf(f);
  if (!c) return null;
  const looks = c.fam.fields.filter((x) => x.kind === 'look' && (!x.when || x.when(c)));
  const els = (c.fam.elements?.(c) ?? []).filter((e) => e.fields.some((x) => x.kind === 'look'));
  const setValue = (field: FieldDef, value: ParamValue | undefined, elKey?: string) => patchItem(f, { param: withValue(c.spec, field.key, value, elKey) }, field.label);
  if (!looks.length && !els.length) return <p className="muted small">У этого предмета нет настроек материала и цвета.</p>;
  const cur = els.find((e) => e.key === el) ?? null;
  return (
    <div className="cab param-editor">
      <Fields c={c} fields={looks} onSet={setValue} />
      {els.length > 0 && (
        <>
          <span className="field-label">Свой материал элемента</span>
          <div className="segmented wrap" role="radiogroup" aria-label="Элемент">
            {els.map((e) => (
              <button key={e.key} role="radio" aria-checked={el === e.key} className={el === e.key ? 'active' : ''} onClick={() => setEl(el === e.key ? null : e.key)}>
                {e.name}
                {c.spec.parts?.[e.key] ? ' •' : ''}
              </button>
            ))}
          </div>
          {cur && <Fields c={c} fields={cur.fields.filter((x) => x.kind === 'look')} onSet={setValue} el={cur.key} />}
        </>
      )}
    </div>
  );
}

/** Виды одной формы: «Крепление» (если разное) и «Типовой размер»; выбор — та же смена конфигурации (материалы сохраняются). */
function SizeVariants({ cur, list, onPick }: { cur: string; list: ConfigDef[]; onPick: (x: ConfigDef) => void }) {
  const me = list.find((x) => x.id === cur) ?? list[0];
  const sitOf = (x: ConfigDef) => String(x.v.sit ?? '');
  const sits = [...new Set(list.map(sitOf))].filter(Boolean);
  const mine = list.filter((x) => sitOf(x) === sitOf(me));
  const closest = (sit: string) =>
    list.filter((x) => sitOf(x) === sit).sort((a, b) => Math.abs((a.size?.width ?? 0) - (me.size?.width ?? 0)) - Math.abs((b.size?.width ?? 0) - (me.size?.width ?? 0)))[0];
  return (
    <>
      {sits.length > 1 && (
        <div className="field">
          <span className="field-label">Крепление</span>
          <div className="segmented">
            {sits.map((s) => (
              <button key={s} aria-pressed={sitOf(me) === s} className={sitOf(me) === s ? 'active' : ''} onClick={() => sitOf(me) !== s && onPick(closest(s))}>
                {MOUNT_NAMES[s] ?? s}
              </button>
            ))}
          </div>
        </div>
      )}
      {mine.length > 1 && (
        <label className="field">
          <span className="field-label">Типовой размер</span>
          <select
            value={me.id}
            onChange={(e) => {
              const x = mine.find((y) => y.id === e.target.value);
              if (x) onPick(x);
            }}
          >
            {mine.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
                {x.size?.width ? ` — ${x.size.width}×${x.size.depth}×${x.size.height}` : ''}
              </option>
            ))}
          </select>
        </label>
      )}
      <p className="muted small">Свой размер — в полях ниже (Ш × Г × В).</p>
    </>
  );
}
