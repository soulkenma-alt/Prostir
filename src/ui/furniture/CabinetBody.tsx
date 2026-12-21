// Группа «Корпус и материалы»: толщина и материал корпуса, детали, верх, основание, нестандартная форма.
import { useState } from 'react';
import { cabinetToCeiling, editCabinet } from '../../commands/cabinetActions';
import { BACK_PANEL, PANEL_NAMES, type CabinetSpec, type PanelKey, type PanelSpec } from '../../model/cabinet';
import { materialColor, resolveAppearance } from '../../model/materials';
import type { FurnitureItem } from '../../model/types';
import { useEditor } from '../../store/editor';
import { Check, LengthField } from '../fields';
import { MaterialPicker } from '../MaterialPicker';
import { More } from './cabinetUi';

// ───────────── Корпус ─────────────

const PANEL_ORDER: PanelKey[] = ['left', 'right', 'back', 'top', 'bottom'];

export function BodyGroup({ f, c }: { f: FurnitureItem; c: CabinetSpec }) {
  const unit = useEditor((s) => s.project.settings.unit);
  const [editing, setEditing] = useState<PanelKey | null>(null);
  const edit = (fn: (x: CabinetSpec) => CabinetSpec, label: string) => editCabinet(f.id, fn, label);
  const special = !!(c.corner || c.shape);
  return (
    <>
      <span className="sub-head">Конструкция корпуса</span>
      <LengthField label="Толщина корпуса (ЛДСП)" value={c.body} unit={unit} min={8} onCommit={(body) => edit((x) => ({ ...x, body }), 'Толщина корпуса')} />
      {special ? (
        <p className="muted small">У нестандартного и углового корпуса детали настраиваются вместе.</p>
      ) : (
        <div className="field">
          <span className="field-label">Детали корпуса</span>
          {PANEL_ORDER.map((k) => (
            <PanelRow key={k} f={f} c={c} k={k} active={editing === k} onSwatch={() => setEditing(editing === k ? null : k)} />
          ))}
          {c.backKind !== 'none' && (
            <div className="segmented">
              <button aria-pressed={!!(c.backKind === 'groove')} className={c.backKind === 'groove' ? 'active' : ''} onClick={() => edit((x) => ({ ...x, backKind: 'groove' }), 'Задняя стенка')}>
                задняя в паз
              </button>
              <button aria-pressed={!!(c.backKind === 'overlay')} className={c.backKind === 'overlay' ? 'active' : ''} onClick={() => edit((x) => ({ ...x, backKind: 'overlay' }), 'Задняя стенка')}>
                накладная
              </button>
            </div>
          )}
          {c.backKind !== 'none' && (
            <div className="segmented" title="Из чего задняя стенка">
              <button aria-pressed={!c.backBoard} className={!c.backBoard ? 'active' : ''} onClick={() => edit((x) => ({ ...x, back: 3, backBoard: undefined }), 'Задняя стенка: ХДФ')}>
                ХДФ 3
              </button>
              <button aria-pressed={!!c.backBoard} className={c.backBoard ? 'active' : ''} onClick={() => edit((x) => ({ ...x, back: x.body, backKind: 'overlay', backBoard: true }), 'Задняя стенка: ДСП')}>
                ДСП как корпус
              </button>
            </div>
          )}
        </div>
      )}
      {!special && (
        <Check
          label={`Задняя декоративная панель в цвет фасада${c.backPanel ? ` (${c.backPanel} мм)` : ''} — спина на виду: остров, у «Границы»`}
          checked={!!c.backPanel}
          onChange={(on) => edit((x) => ({ ...x, backPanel: on ? BACK_PANEL : undefined }), on ? 'Задняя декоративная панель' : 'Без задней декоративной панели')}
        />
      )}
      <div className="field">
        <span className="field-label">Верх</span>
        <div className="segmented">
          <button aria-pressed={!!(c.topKind === 'full')} className={c.topKind === 'full' ? 'active' : ''} onClick={() => edit((x) => ({ ...x, topKind: 'full' }), 'Крышка')}>
            крышка
          </button>
          <button aria-pressed={!!(c.topKind === 'rails')} className={c.topKind === 'rails' ? 'active' : ''} onClick={() => edit((x) => ({ ...x, topKind: 'rails' }), 'Царги')}>
            царги (под столешницу)
          </button>
        </div>
      </div>
      <div className="field">
        <span className="field-label">Основание</span>
        <div className="segmented">
          {(
            [
              ['none', 'нет'],
              ['plinth', 'цоколь'],
              ['legs', 'ножки'],
            ] as const
          ).map(([k, l]) => (
            <button
              aria-pressed={!!(c.base.kind === k)}
              key={k}
              className={c.base.kind === k ? 'active' : ''}
              onClick={() => edit((x) => ({ ...x, base: { ...x.base, kind: k, height: k === 'none' ? 0 : x.base.height || 100 } }), 'Основание')}
            >
              {l}
            </button>
          ))}
        </div>
      </div>
      {c.base.kind !== 'none' && (
        <div className="grid2">
          <LengthField label="Высота основания" value={c.base.height} unit={unit} min={10} onCommit={(height) => edit((x) => ({ ...x, base: { ...x.base, height } }), 'Высота цоколя')} />
          <LengthField label="Отступ от фасада" value={c.base.setback} unit={unit} min={0} onCommit={(setback) => edit((x) => ({ ...x, base: { ...x.base, setback } }), 'Отступ цоколя')} />
        </div>
      )}
      <More title="Нестандартная форма, угловой модуль">
        <ShapeControls f={f} c={c} />
      </More>
      <More title="Скос, подсветка, до потолка">
        <ExtrasControls f={f} c={c} />
      </More>
      <span className="sub-head">Материалы корпуса</span>
      <BodyMaterials f={f} c={c} />
    </>
  );
}

function ShapeControls({ f, c }: { f: FurnitureItem; c: CabinetSpec }) {
  const unit = useEditor((s) => s.project.settings.unit);
  const edit = (fn: (x: CabinetSpec) => CabinetSpec, label: string) => editCabinet(f.id, fn, label);
  return (
    <>
      <div className="field">
        <span className="field-label">Форма корпуса</span>
        <div className="segmented wrap">
          {(
            [
              [null, 'обычная'],
              ['trapezoid', 'трапеция (торцевой)'],
              ['diagonal', 'скошенный угол'],
              ['radius', 'радиусный торец'],
            ] as const
          ).map(([k, l]) => (
            <button
              key={l}
              className={(c.shape?.kind ?? null) === k ? 'active' : ''}
              onClick={() =>
                edit(
                  (x) => ({
                    ...x,
                    corner: k ? undefined : x.corner,
                    shape: k
                      ? {
                          kind: k,
                          side: x.shape?.side ?? 'right',
                          size: k === 'diagonal' ? Math.round(Math.min(f.width, f.depth) * 0.6) : k === 'radius' ? Math.min(f.width, f.depth) : Math.round(f.depth / 2),
                        }
                      : undefined,
                    sections: k === 'radius' ? x.sections.slice(0, 1).map((s) => ({ ...s, front: 'open' as const })) : k ? x.sections.slice(0, 1) : x.sections,
                  }),
                  'Форма корпуса',
                )
              }
            >
              {l}
            </button>
          ))}
        </div>
      </div>
      {c.shape && (
        <>
          <div className="field">
            <span className="field-label">{c.shape.kind === 'diagonal' ? 'Скос' : 'Узкая сторона'}</span>
            <div className="segmented">
              {(
                [
                  ['left', 'слева'],
                  ['right', 'справа'],
                ] as const
              ).map(([k, l]) => (
                <button
                  key={k}
                  aria-pressed={c.shape?.side === k}
                  className={c.shape?.side === k ? 'active' : ''}
                  onClick={() => edit((x) => ({ ...x, shape: { ...x.shape!, side: k } }), 'Сторона формы')}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>
          <LengthField
            label={c.shape.kind === 'trapezoid' ? 'Глубина узкого торца' : c.shape.kind === 'diagonal' ? 'Глубина плеча у задней стены (до скоса)' : 'Радиус торца'}
            value={c.shape.size}
            unit={unit}
            min={50}
            onCommit={(size) =>
              edit((x) => ({ ...x, shape: { ...x.shape!, size, ...(x.shape!.kind === 'diagonal' && x.shape!.size2 === undefined ? { size2: x.shape!.size } : {}) } }), 'Размер формы')
            }
          />
          {c.shape.kind === 'diagonal' && (
            <LengthField
              label="Глубина бокового плеча (до скоса)"
              value={c.shape.size2 ?? c.shape.size}
              unit={unit}
              min={150}
              onCommit={(size2) => edit((x) => ({ ...x, shape: { ...x.shape!, size2 } }), 'Размер формы')}
            />
          )}
          <p className="muted small">Нестандартный корпус — одна секция; полки повторяют форму, двери — на скошенной грани{c.shape.kind === 'radius' ? ' (у радиусного — открытые полки)' : ''}.</p>
        </>
      )}
      <Check
        label="Угловой Г-образный модуль"
        checked={!!c.corner}
        onChange={(on) => {
          const leg = Math.min(600, Math.round(Math.min(f.width, f.depth) * 0.66));
          edit(
            (x) => ({
              ...x,
              shape: on ? undefined : x.shape,
              sections: on ? x.sections.slice(0, 1) : x.sections,
              corner: on ? { kind: 'L', side: 'left', leg, depthBack: leg, depthSide: leg } : undefined,
            }),
            'Угловой модуль',
          );
        }}
      />
      {c.corner && (
        <>
          <div className="field">
            <span className="field-label">Стена сбоку</span>
            <div className="segmented">
              {(
                [
                  ['left', 'слева'],
                  ['right', 'справа'],
                ] as const
              ).map(([k, l]) => (
                <button
                  key={k}
                  aria-pressed={c.corner?.side === k}
                  className={c.corner?.side === k ? 'active' : ''}
                  onClick={() => edit((x) => ({ ...x, corner: { ...x.corner!, side: k } }), 'Сторона углового')}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>
          <p className="muted small">Длины и глубины плеч — в «Конструкции». Полки Г-образные (общие для плеч, в «Наполнении»), двери — на внутренних гранях плеч.</p>
        </>
      )}
    </>
  );
}

/** Скос верха (мансарда, под лестницей), подсветка, высота до потолка. */
function ExtrasControls({ f, c }: { f: FurnitureItem; c: CabinetSpec }) {
  const unit = useEditor((s) => s.project.settings.unit);
  const edit = (fn: (x: CabinetSpec) => CabinetSpec, label: string) => editCabinet(f.id, fn, label);
  const slope = c.slope?.side ?? null;
  const light = c.light?.kind ?? null;
  return (
    <>
      <div className="field">
        <span className="field-label">Скос верха (мансарда, под лестницей)</span>
        <div className="segmented">
          {(
            [
              [null, 'нет'],
              ['left', 'низ слева'],
              ['right', 'низ справа'],
            ] as const
          ).map(([k, l]) => (
            <button
              aria-pressed={!!(slope === k)}
              key={l}
              className={slope === k ? 'active' : ''}
              onClick={() => edit((x) => ({ ...x, slope: k ? { side: k, low: x.slope?.low ?? Math.round(f.height * 0.55) } : undefined }), 'Скос верха')}
            >
              {l}
            </button>
          ))}
        </div>
      </div>
      {c.slope && (
        <LengthField
          label="Высота у низкой стороны"
          value={c.slope.low}
          unit={unit}
          min={300}
          onCommit={(low) => edit((x) => ({ ...x, slope: { ...x.slope!, low: Math.min(low, f.height) } }), 'Высота скоса')}
        />
      )}
      {c.slope && <p className="muted small">Детали выше линии скоса срезаются; фасады — ступеньками по 40 мм (в смете — по линии).</p>}
      <div className="field">
        <span className="field-label">Подсветка</span>
        <div className="segmented">
          {(
            [
              [null, 'нет'],
              ['top', 'под верхом'],
              ['shelves', 'и под полками'],
            ] as const
          ).map(([k, l]) => (
            <button
              aria-pressed={!!(light === k)}
              key={l}
              className={light === k ? 'active' : ''}
              onClick={() => edit((x) => ({ ...x, light: k ? { ...(x.light ?? {}), kind: k } : undefined }), 'Подсветка')}
            >
              {l}
            </button>
          ))}
        </div>
      </div>
      <button onClick={() => cabinetToCeiling(f.id)} title="Высота — до потолка (по высоте стен рядом) с зазором 10 мм; встроенный шкаф в нише — без боковин и верха (Детали корпуса)">
        ⤒ До потолка
      </button>
    </>
  );
}

/** Правка одной детали корпуса (есть/нет, толщина, свой материал); null — как у корпуса. */
function setPanel(f: FurnitureItem, k: PanelKey, p: Partial<PanelSpec> | null, label: string): void {
  editCabinet(
    f.id,
    (x) => {
      const panels = { ...(x.panels ?? {}) };
      if (p === null) delete panels[k];
      else panels[k] = { ...(panels[k] ?? {}), ...p };
      return { ...x, panels };
    },
    label,
  );
}

/** Строка детали корпуса: есть/нет, толщина, образец своего материала (при «по деталям»). */
export function PanelRow({ f, c, k, active, onSwatch }: { f: FurnitureItem; c: CabinetSpec; k: PanelKey; active: boolean; onSwatch?: () => void }) {
  const unit = useEditor((s) => s.project.settings.unit);
  const edit = (fn: (x: CabinetSpec) => CabinetSpec, label: string) => editCabinet(f.id, fn, label);
  const p = c.panels?.[k];
  const back = k === 'back';
  const on = back ? c.backKind !== 'none' : !p?.off;
  const th = back ? c.back : (p?.thickness ?? c.body);
  const bodyColor = materialColor(c.bodyMaterial, c.bodyColor);
  const own = c.bodyPerPart && (p?.material || p?.color);
  const swatch = own ? materialColor(p?.material, p?.color ?? bodyColor) : back ? '#d9d3c8' : bodyColor;
  return (
    <div className={`panel-row ${active ? 'active' : ''}`}>
      <Check
        label={PANEL_NAMES[k]}
        checked={on}
        onChange={(v) => (back ? edit((x) => ({ ...x, backKind: v ? 'groove' : 'none' }), 'Задняя стенка') : setPanel(f, k, { off: !v }, v ? `${PANEL_NAMES[k]}: есть` : `${PANEL_NAMES[k]}: нет`))}
      />
      {on && (
        <LengthField
          label=""
          value={th}
          unit={unit}
          min={2}
          onCommit={(t) => (back ? edit((x) => ({ ...x, back: t }), 'Толщина задней стенки') : setPanel(f, k, { thickness: t }, `Толщина: ${PANEL_NAMES[k]}`))}
        />
      )}
      {on && c.bodyPerPart && onSwatch && <button className="swatch-btn" style={{ background: swatch }} title={own ? 'Свой материал — изменить' : 'Как корпус — задать свой'} onClick={onSwatch} />}
    </div>
  );
}

/** Материалы корпуса: один на весь корпус или по деталям (в «Проектировании» — одной строкой, меняются в «Отделке»). */
export function BodyMaterials({ f, c }: { f: FurnitureItem; c: CabinetSpec }) {
  const [editing, setEditing] = useState<PanelKey | null>(null);
  const edit = (fn: (x: CabinetSpec) => CabinetSpec, label: string) => editCabinet(f.id, fn, label);
  const special = !!(c.corner || c.shape);
  const design = useEditor((s) => s.workspace === 'design');
  if (design) return <MaterialPicker label="Корпус" material={c.bodyMaterial} color={c.bodyColor} onMaterial={() => {}} onColor={() => {}} />;
  return (
    <>
      <div className="field">
        <span className="field-label">Материал корпуса</span>
        <div className="segmented">
          <button aria-pressed={!!!c.bodyPerPart} className={!c.bodyPerPart ? 'active' : ''} onClick={() => edit((x) => ({ ...x, bodyPerPart: false }), 'Один материал корпуса')}>
            один на весь корпус
          </button>
          <button aria-pressed={!!c.bodyPerPart} className={c.bodyPerPart ? 'active' : ''} onClick={() => edit((x) => ({ ...x, bodyPerPart: true }), 'Материал по деталям')} disabled={special}>
            по деталям
          </button>
        </div>
      </div>
      <MaterialPicker
        label={c.bodyPerPart ? 'Корпус (остальные детали)' : 'Корпус'}
        material={c.bodyMaterial}
        color={c.bodyColor}
        onMaterial={(bodyMaterial) => edit((x) => ({ ...x, bodyMaterial }), 'Материал корпуса')}
        onColor={(bodyColor) => edit((x) => ({ ...x, bodyColor, bodyMaterial: undefined }), 'Цвет корпуса')}
      />
      {c.bodyPerPart && !special && (
        <div className="field">
          <span className="field-label">Своя деталь (остальные — как «Корпус»)</span>
          <div className="segmented wrap">
            {PANEL_ORDER.map((k) => (
              <button aria-pressed={!!(editing === k)} key={k} className={editing === k ? 'active' : ''} onClick={() => setEditing(editing === k ? null : k)}>
                {PANEL_NAMES[k].toLowerCase()}
              </button>
            ))}
          </div>
          {editing && <PanelMaterial f={f} c={c} k={editing} />}
          <p className="muted small">Материал одной детали не меняет остальные детали и фасады.</p>
        </div>
      )}
    </>
  );
}

/** Свой материал детали корпуса (при «материал по деталям»). */
export function PanelMaterial({ f, c, k }: { f: FurnitureItem; c: CabinetSpec; k: PanelKey }) {
  const p = c.panels?.[k];
  return (
    <div className="facade-own">
      <div className="cab-head">
        <b>{PANEL_NAMES[k]}</b>
        {(p?.material || p?.color) && (
          <button className="small-btn" onClick={() => setPanel(f, k, { material: undefined, color: undefined }, 'Как корпус')}>
            Как корпус
          </button>
        )}
      </div>
      <MaterialPicker
        label="Материал"
        material={p?.material}
        color={p?.color}
        inherit={resolveAppearance(c.bodyMaterial, c.bodyColor, c.bodyColor)}
        onMaterial={(material) => setPanel(f, k, { material, color: undefined }, `Материал: ${PANEL_NAMES[k]}`)}
        onColor={(color) => setPanel(f, k, { color, material: undefined }, `Цвет: ${PANEL_NAMES[k]}`)}
        onReset={() => setPanel(f, k, { material: undefined, color: undefined }, 'Как корпус')}
        resetLabel="Как корпус"
      />
    </div>
  );
}
