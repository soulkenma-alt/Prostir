// Группа «Фасады»: материал и вид фасадов, открывание, ширины дверей, ряды (антресоль), ручки; настройки одного фасада.
import { useEffect, useState, type ReactNode } from 'react';
import { Icon } from '../icons';
import { editCabinet, setSection } from '../../commands/cabinetActions';
import { facadeSuffixes } from '../../geometry/furniture/cabinetParts';
import {
  applyFacadeLook,
  frameOf,
  patchSections,
  sectionSpans,
  type CabinetSpec,
  type FacadeLook,
  type FacadeOverride,
  type LookScope,
  type HandleKind,
  type HandleSpec,
  type SectionSpec,
} from '../../model/cabinet';
import { FACADE_GROUPS, resolveAppearance } from '../../model/materials';
import type { FurnitureItem } from '../../model/types';
import { useEditor } from '../../store/editor';
import { Check, LengthField, NumberField } from '../fields';
import { MaterialPicker } from '../MaterialPicker';
import { More, facadeSuffix } from './cabinetUi';

export const HANDLES: { id: HandleKind; label: string }[] = [
  { id: 'bar', label: 'Скоба' },
  { id: 'knob', label: 'Кнопка' },
  { id: 'edge', label: 'Торцевая' },
  { id: 'integrated', label: 'Интегрированная' },
  { id: 'gola', label: 'Gola' },
  { id: 'profileV', label: 'Профиль верт.' },
  { id: 'profileH', label: 'Профиль гориз.' },
  { id: 'inset', label: 'Врезная' },
  { id: 'none', label: 'Без ручек' },
];

// ───────────── Фасады ─────────────

type FrontScope = 'part' | 'section' | 'cabinet';

export function FrontsGroup({ f, c, sec, picker, part }: { f: FurnitureItem; c: CabinetSpec; sec: SectionSpec; picker: ReactNode; part?: string }) {
  const unit = useEditor((s) => s.project.settings.unit);
  const edit = (fn: (x: CabinetSpec) => CabinetSpec, label: string) => editCabinet(f.id, fn, label);
  const editSec = (patch: Partial<SectionSpec>, label: string) => edit((x) => setSection(x, sec.id, patch), label);
  // где менять вид, цвет и ручку: по умолчанию самое узкое — выбранный фасад, без него — секция (у шкафа из одной — весь шкаф)
  const suffix = part?.startsWith(`sec:${sec.id}:`) ? facadeSuffix(part.replace(/:handle$/, '')) : null;
  const narrow = (): FrontScope => (suffix ? 'part' : c.sections.length > 1 ? 'section' : 'cabinet');
  const [scope, setScope] = useState<FrontScope>(narrow);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setScope(narrow()), [suffix, sec.id]);
  const scopeBar = (
    <div className="field">
      <span className="field-label">Применить к</span>
      <div className="segmented front-scope" role="radiogroup" aria-label="Где менять фасады">
        {(
          [
            ['part', 'выбранному фасаду'],
            ['section', c.sections.length > 1 ? 'секции' : 'секции (вся)'],
            ['cabinet', 'всему шкафу'],
          ] as const
        ).map(([k, l]) => (
          <button
            key={k}
            role="radio"
            aria-checked={scope === k}
            className={scope === k ? 'active' : ''}
            disabled={k === 'part' && !suffix}
            title={k === 'part' && !suffix ? 'Кликните фасад на схеме' : undefined}
            onClick={() => setScope(k)}
          >
            {l}
          </button>
        ))}
      </div>
    </div>
  );
  if (scope === 'part' && suffix)
    return (
      <>
        {scopeBar}
        <FacadeOwn f={f} c={c} sec={sec} suffix={suffix} onlyThis onEdit={(p, label) => editSec(p, label)} />
        <div className="field">
          <span className="field-label">Ручка</span>
          <FacadeHandle f={f} c={c} sec={sec} suffix={suffix} />
        </div>
      </>
    );
  const keys = facadeSuffixes(f, c, sec.id);
  return (
    <>
      {scopeBar}
      {picker}
      {scope === 'section' ? (
        sec.front === 'open' ? null : (
          <MaterialPicker
            groups={FACADE_GROUPS}
            label="Фасады секции"
            material={c.facadeMaterial}
            color={c.facadeColor}
            onMaterial={(material) => edit((x) => applyFacadeLook(x, sec.id, keys[0] ?? '', facadeSuffixes(f, x, sec.id), { material }, 'section'), 'Материал фасадов секции')}
            onColor={(color) => edit((x) => applyFacadeLook(x, sec.id, keys[0] ?? '', facadeSuffixes(f, x, sec.id), { color }, 'section'), 'Цвет фасадов секции')}
          />
        )
      ) : (
        <MaterialPicker
          groups={FACADE_GROUPS}
          label="Фасады всего шкафа"
          material={c.facadeMaterial}
          color={c.facadeColor}
          onMaterial={(facadeMaterial) => edit((x) => ({ ...x, facadeMaterial }), 'Материал фасадов')}
          onColor={(facadeColor) => edit((x) => ({ ...x, facadeColor, facadeMaterial: undefined }), 'Цвет фасадов')}
        />
      )}
      {/* выбранный на схеме (или в 3D) фасад — его настройки первыми */}
      {sec.front === 'open' ? (
        <p className="muted small">Открытая секция — без фасада.</p>
      ) : (
        <>
          {sec.zones && <p className="muted small">Открывание каждой двери и откидного фасада — в «Конструкции» (кликните фасад на схеме).</p>}
          {sec.front === 'doors' && !c.corner && !sec.zones && (
            <div className="field">
              <span className="field-label">Открывание</span>
              <div className="segmented">
                {([['left', sec.doors === 2 ? 'распашные' : 'петли слева'], ...(sec.doors === 1 ? ([['right', 'петли справа']] as const) : []), ['sliding', 'раздвижные (купе)']] as const).map(
                  ([k, l]) => (
                    <button aria-pressed={!!(sec.opening === k)} key={k} className={sec.opening === k ? 'active' : ''} onClick={() => editSec({ opening: k }, 'Открывание')}>
                      {l}
                    </button>
                  ),
                )}
              </div>
            </div>
          )}
          {sec.front === 'flap' && !sec.zones && (
            <div className="field">
              <span className="field-label">Открывание</span>
              <div className="segmented">
                {(
                  [
                    ['up', 'вверх'],
                    ['down', 'вниз'],
                    ['lift', 'подъёмник'],
                  ] as const
                ).map(([k, l]) => (
                  <button aria-pressed={!!(sec.opening === k)} key={k} className={sec.opening === k ? 'active' : ''} onClick={() => editSec({ opening: k }, 'Открывание')}>
                    {l}
                  </button>
                ))}
              </div>
            </div>
          )}
          {sec.front === 'drawers' && <p className="muted small">Фасады ящиков — их передние панели; ящики выдвигаются вперёд.</p>}
          <div className="field">
            <span className="field-label">Вид фасада</span>
            <div className="segmented wrap">
              {(
                [
                  ['flat', 'гладкий'],
                  ['frame', 'рамочный'],
                  ['panel', 'филёнчатый'],
                  ['glass', 'стекло'],
                  ['combo', 'стекло + глухая'],
                ] as const
              ).map(([k, l]) => (
                <button
                  key={k}
                  className={sec.style === k ? 'active' : ''}
                  onClick={() =>
                    edit(
                      (x) =>
                        scope === 'cabinet'
                          ? {
                              ...x,
                              sections: x.sections.map((q) => ({
                                ...q,
                                style: k,
                              })),
                            }
                          : patchSections(x, sec.id, { style: k }),
                      scope === 'cabinet' ? 'Вид фасадов шкафа' : 'Вид фасада',
                    )
                  }
                >
                  {l}
                </button>
              ))}
            </div>
          </div>
        </>
      )}
      {sec.front !== 'open' && !suffix && (
        <p className="muted small" title="Треугольник на схеме — вершина у петель">
          Свой цвет, вид, ручка и ширина одного фасада — кликните его на схеме.
        </p>
      )}
      <More title="Толщина и зазоры">
        <div className="grid2">
          <LengthField label="Толщина фасада" value={c.facade} unit={unit} min={4} onCommit={(facade) => edit((x) => ({ ...x, facade }), 'Толщина фасада')} />
          <LengthField label="Зазор между фасадами" value={c.gap} unit={unit} min={0} onCommit={(gap) => edit((x) => ({ ...x, gap }), 'Зазор фасадов')} />
        </div>
      </More>
    </>
  );
}

/** «Ручки и механизмы» (ТЗ v2 §10): ручка шкафа или секции; механизмы — угловой механизм (MechanismPanel рядом). */
export function HandlesGroup({ f, c, sec, picker }: { f: FurnitureItem; c: CabinetSpec; sec: SectionSpec; picker: ReactNode }) {
  const edit = (fn: (x: CabinetSpec) => CabinetSpec, label: string) => editCabinet(f.id, fn, label);
  const editSec = (patch: Partial<SectionSpec>, label: string) => edit((x) => setSection(x, sec.id, patch), label);
  const many = c.sections.length > 1;
  return (
    <>
      {many && picker}
      {many && (
        <Check
          label={`Своя ручка у секции ${c.sections.indexOf(sec) + 1}`}
          checked={!!sec.handle}
          onChange={(own) => editSec({ handle: own ? { ...c.handle } : undefined }, own ? 'Своя ручка секции' : 'Общая ручка')}
        />
      )}
      {sec.handle && many ? (
        <HandleControls h={{ ...c.handle, ...sec.handle }} onChange={(p, label) => editSec({ handle: { ...c.handle, ...sec.handle, ...p } }, label)} />
      ) : (
        <HandleControls h={c.handle} onChange={(p, label) => edit((x) => ({ ...x, handle: { ...x.handle, ...p } }), label)} />
      )}
      <p className="muted small">Ручку можно перетащить мышью на чертеже. Ручка одного фасада — кликните фасад на схеме.</p>
    </>
  );
}

/** Ручка одного фасада: «только этот фасад» (своя ручка фасада), «секция» или «весь шкаф» — явно, по умолчанию самое узкое. */
export function FacadeHandle({ f, c, sec, suffix }: { f: FurnitureItem; c: CabinetSpec; sec: SectionSpec; suffix: string }) {
  const [scope, setScope] = useState<'part' | 'section' | 'cabinet'>('part');
  const own = sec.facades?.[suffix]?.handle;
  const h: HandleSpec = { ...c.handle, ...(sec.handle ?? {}), ...(own ?? {}) };
  const setOwn = (next: Partial<HandleSpec> | undefined, label: string) =>
    editCabinet(
      f.id,
      (x) => {
        const s = x.sections.find((q) => q.id === sec.id);
        if (!s) return x;
        const facades = { ...(s.facades ?? {}) };
        const cur = { ...(facades[suffix] ?? {}) };
        if (next) cur.handle = next;
        else delete cur.handle;
        if (Object.keys(cur).length) facades[suffix] = cur;
        else delete facades[suffix];
        return setSection(x, sec.id, { facades });
      },
      label,
    );
  const onChange = (p: Partial<HandleSpec>, label: string) => {
    if (scope === 'part') setOwn({ ...(own ?? {}), ...p }, `${label} (этот фасад)`);
    else if (scope === 'section')
      editCabinet(
        f.id,
        (x) =>
          setSection(x, sec.id, {
            handle: { ...x.handle, ...(sec.handle ?? {}), ...p },
          }),
        `${label} (секция)`,
      );
    else editCabinet(f.id, (x) => ({ ...x, handle: { ...x.handle, ...p } }), `${label} (весь шкаф)`);
  };
  return (
    <div className="facade-handle">
      <div className="field">
        <span className="field-label">Ручку менять у</span>
        <div className="segmented wrap" role="radiogroup" aria-label="Где менять ручку">
          {(
            [
              ['part', 'этого фасада'],
              ['section', 'всей секции'],
              ['cabinet', 'всего шкафа'],
            ] as const
          ).map(([k, l]) => (
            <button key={k} role="radio" aria-checked={scope === k} className={scope === k ? 'active' : ''} onClick={() => setScope(k)}>
              {l}
            </button>
          ))}
        </div>
      </div>
      <HandleControls h={h} onChange={onChange} />
      {own && (
        <button className="small-btn" onClick={() => setOwn(undefined, 'Ручка как у остальных')}>
          Ручка как у остальных
        </button>
      )}
    </div>
  );
}

export function HandleControls({ h, onChange }: { h: HandleSpec; onChange: (p: Partial<HandleSpec>, label: string) => void }) {
  // цвет ручки — внешний вид: в «Проектировании» не показывается (ТЗ 29.11 п. 44)
  const finish = useEditor((s) => s.workspace === 'finish');
  const unit = useEditor((s) => s.project.settings.unit);
  return (
    <>
      <div className="segmented wrap">
        {HANDLES.map((x) => (
          <button aria-pressed={!!(h.kind === x.id)} key={x.id} className={h.kind === x.id ? 'active' : ''} onClick={() => onChange({ kind: x.id }, 'Тип ручки')}>
            {x.label}
          </button>
        ))}
      </div>
      {!['none', 'gola', 'integrated', 'profileH', 'profileV'].includes(h.kind) && (
        <>
          <div className="grid2">
            <LengthField label="Длина" value={h.length} unit={unit} min={10} onCommit={(length) => onChange({ length }, 'Длина ручки')} />
            <LengthField label="От края двери" value={h.offsetEdge} unit={unit} min={0} onCommit={(offsetEdge) => onChange({ offsetEdge }, 'Отступ ручки')} />
            <LengthField label="От верха / низа" value={h.offsetY} unit={unit} min={0} onCommit={(offsetY) => onChange({ offsetY }, 'Отступ ручки')} />
            {finish && (
              <label className="field">
                <span className="field-label">Цвет</span>
                <input type="color" value={h.color} onChange={(e) => onChange({ color: e.target.value }, 'Цвет ручки')} />
              </label>
            )}
          </div>
          <div className="field">
            <span className="field-label">На дверях</span>
            <div className="segmented wrap">
              {(
                [
                  ['vertical', 'вертикально'],
                  ['horizontal', 'горизонтально'],
                ] as const
              ).map(([k, l]) => (
                <button aria-pressed={!!(h.orientation === k)} key={k} className={h.orientation === k ? 'active' : ''} onClick={() => onChange({ orientation: k }, 'Ориентация ручки')}>
                  {l}
                </button>
              ))}
              {(
                [
                  ['top', 'вверху'],
                  ['middle', 'посередине'],
                  ['bottom', 'внизу'],
                ] as const
              ).map(([k, l]) => (
                <button aria-pressed={!!(h.place === k)} key={k} className={h.place === k ? 'active' : ''} onClick={() => onChange({ place: k }, 'Положение ручки')}>
                  {l}
                </button>
              ))}
            </div>
          </div>
        </>
      )}
      {h.kind === 'gola' && <p className="muted small">Профиль Gola — алюминиевый профиль под крышкой по всей ширине; фасады стали ниже на 30 мм, чтобы за них можно было взяться.</p>}
    </>
  );
}

/** Ширина обеих дверей секции (сумма — фасад секции без зазора). */
function doorsTotal(f: FurnitureItem, c: CabinetSpec, sec: SectionSpec): number {
  const fr = frameOf(f, c);
  const si = c.sections.indexOf(sec);
  const sp = sectionSpans(c, fr)[si];
  const fx0 = (si === 0 ? -fr.W / 2 : sp.x0 - c.body / 2) + c.gap / 2;
  const fx1 = (si === c.sections.length - 1 ? fr.W / 2 : sp.x1 + c.body / 2) - c.gap / 2;
  return fx1 - fx0 - c.gap;
}

/** Ширина левой и правой двери (две двери в секции): одна задаётся — вторая пересчитывается; при смене ширины шкафа доля сохраняется. */
export function DoorWidths({ f, c, sec, only }: { f: FurnitureItem; c: CabinetSpec; sec: SectionSpec; only?: 0 | 1 }) {
  const unit = useEditor((s) => s.project.settings.unit);
  const edit = (patch: Partial<SectionSpec>, label: string) => editCabinet(f.id, (x) => patchSections(x, sec.id, patch), label);
  const total = doorsTotal(f, c, sec);
  const split = Math.min(0.85, Math.max(0.15, sec.doorSplit ?? 0.5));
  const set = (k: 0 | 1, w: number) => {
    const left = k === 0 ? w : total - w;
    edit({ doorSplit: Math.min(0.85, Math.max(0.15, left / total)) }, 'Ширина дверей');
  };
  return (
    <div className="count-row">
      {only !== 1 && <LengthField label={only === 0 ? 'Ширина этой двери' : 'Левая дверь'} value={total * split} unit={unit} min={100} onCommit={(w) => set(0, w)} />}
      {only !== 0 && <LengthField label={only === 1 ? 'Ширина этой двери' : 'Правая дверь'} value={total * (1 - split)} unit={unit} min={100} onCommit={(w) => set(1, w)} />}
      <button className="small-btn" onClick={() => edit({ doorSplit: 0.5 }, 'Двери поровну')} disabled={Math.abs(split - 0.5) < 1e-6}>
        Поровну
      </button>
    </div>
  );
}

/** Деление секции по высоте на ряды (антресоль). */
export function DoorLayout({ f, sec }: { f: FurnitureItem; sec: SectionSpec }) {
  const unit = useEditor((s) => s.project.settings.unit);
  const edit = (patch: Partial<SectionSpec>, label: string) => editCabinet(f.id, (x) => setSection(x, sec.id, patch), label);
  const rows = sec.rows ?? [];
  return (
    <>
      <div className="field">
        <span className="field-label">Деление по высоте (ряды дверей сверху вниз)</span>
        {rows.map((h, i) => (
          <div key={i} className="count-row">
            <LengthField label={`Ряд ${i + 1} сверху`} value={h} unit={unit} min={100} onCommit={(v) => edit({ rows: rows.map((x, j) => (j === i ? v : x)) }, 'Высота ряда дверей')} />
            <button aria-label="Убрать ряд" className="ct-lock" onClick={() => edit({ rows: rows.filter((_, j) => j !== i) }, 'Убрать ряд')} title="Убрать ряд">
              <Icon name="close" size={16} />
            </button>
          </div>
        ))}
        <button className="small-btn" onClick={() => edit({ rows: [...rows, 450] }, 'Ряд дверей')}>
          + Ряд дверей сверху (антресоль)
        </button>
      </div>
    </>
  );
}

/** Свои цвет, материал и вид у выбранного фасада. */
export function FacadeOwn({
  f,
  c,
  sec,
  suffix,
  onEdit,
  onlyThis,
}: {
  f: FurnitureItem;
  c: CabinetSpec;
  sec: SectionSpec;
  suffix: string;
  onEdit: (p: Partial<SectionSpec>, label: string) => void;
  /** область уже выбрана снаружи («Применить к» в «Фасадах») — только этот фасад */ onlyThis?: boolean;
}) {
  const ov = sec.facades?.[suffix];
  const set = (p: Partial<FacadeOverride> | null, label: string) => {
    const facades = { ...(sec.facades ?? {}) };
    if (p === null) delete facades[suffix];
    else facades[suffix] = { ...(facades[suffix] ?? {}), ...p };
    onEdit({ facades }, label);
  };
  const style = ov?.style ?? sec.style;
  // область применения цвета: по умолчанию — самая узкая (только выбранный фасад)
  const [scope, setScope] = useState<LookScope>('part');
  const look = (l: FacadeLook) => {
    const names = {
      part: 'фасада',
      section: 'фасадов секции',
      cabinet: 'фасадов шкафа',
    } as const;
    editCabinet(
      f.id,
      (x) => applyFacadeLook(x, sec.id, suffix, facadeSuffixes(f, x, sec.id), l, scope),
      l ? (l.material ? `Материал ${names[scope]}` : `Цвет ${names[scope]}`) : `Цвет ${names[scope]}: как у шкафа`,
    );
  };
  // дверь в нижнем ряду секции с двумя дверями — её ширина (вторая пересчитывается)
  const door = /^door:(\d)$/.exec(suffix);
  const doorK = door && sec.front === 'doors' && sec.doors === 2 && !c.corner && !c.shape ? (Number(door[1]) as 0 | 1) : null;
  const title = suffix.startsWith('door') ? (sec.doors === 2 && door ? (door[1] === '0' ? 'Левая дверь' : 'Правая дверь') : 'Эта дверь') : suffix.startsWith('drawer') ? 'Фасад ящика' : 'Этот фасад';
  return (
    <div className="facade-own">
      <div className="cab-head">
        <b>{title}</b>
        {ov && (
          <button className="small-btn" onClick={() => set(null, 'Фасад как у всех')}>
            Как у всех
          </button>
        )}
      </div>
      {doorK !== null && <DoorWidths f={f} c={c} sec={sec} only={doorK} />}
      <div className="segmented wrap">
        {(
          [
            ['flat', 'гладкий'],
            ['frame', 'рамочный'],
            ['panel', 'филёнчатый'],
            ['glass', 'стекло'],
            ['combo', 'комби'],
          ] as const
        ).map(([k, l]) => (
          <button aria-pressed={!!(style === k)} key={k} className={style === k ? 'active' : ''} onClick={() => set({ style: k }, 'Вид фасада')}>
            {l}
          </button>
        ))}
      </div>
      {style === 'combo' && (
        <NumberField label="Стекло сверху" value={Math.round((ov?.glassShare ?? 0.6) * 100)} suffix="%" onCommit={(v) => set({ glassShare: Math.min(90, Math.max(20, v)) / 100 }, 'Доля стекла')} />
      )}
      {!onlyThis && (
        <div className="field">
          <span className="field-label">Материал и цвет применить к</span>
          <div className="segmented wrap" role="radiogroup" aria-label="Область применения материала">
            {(
              [
                ['part', 'только этот фасад'],
                ['section', 'все фасады секции'],
                ['cabinet', 'весь шкаф'],
              ] as const
            ).map(([k, l]) => (
              <button key={k} role="radio" aria-checked={scope === k} className={scope === k ? 'active' : ''} onClick={() => setScope(k)}>
                {l}
              </button>
            ))}
          </div>
        </div>
      )}
      <MaterialPicker
        groups={FACADE_GROUPS}
        label="Материал"
        material={ov?.material}
        color={ov?.color}
        inherit={resolveAppearance(c.facadeMaterial, c.facadeColor, c.facadeColor)}
        onMaterial={(material) => look(material ? { material } : null)}
        onColor={(color) => look({ color })}
        onReset={scope === 'cabinet' ? undefined : () => look(null)}
        resetLabel="Как у шкафа"
      />
    </div>
  );
}
