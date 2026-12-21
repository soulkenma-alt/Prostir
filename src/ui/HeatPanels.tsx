// Тёплый пол: вкладка в каталоге «Инженерия», параметры инструмента, свойства выбранной зоны.
import { deleteHeatZone, newHeatGroup, updateHeatZone } from '../commands/heatActions';
import { heatAngle, heatLayout, heatObstacle } from '../geometry/eng/heating';
import { getActiveVariant } from '../model/factory';
import type { HeatZone, Id } from '../model/types';
import { setSelection, useEditor } from '../store/editor';
import { switchTool } from '../tools';
import { LengthField, NumberField, TextField } from './fields';

const num = (x: number, d = 1) => (Math.round(x * 10 ** d) / 10 ** d).toString().replace('.', ',');
const m2 = (mm2: number) => num(mm2 / 1e6, 2);

/** Пометка: это не проект электрика. */
export function HeatDisclaimer() {
  return <p className="muted small heat-note">⚠ Проектная визуализация: раскладку, мощность и подключение проверяет специалист (электрик).</p>;
}

function TemplatePicker() {
  const t = useEditor((s) => s.heatTemplate);
  const tool = useEditor((s) => s.tool);
  const set = (p: Partial<typeof t>) => useEditor.setState({ heatTemplate: { ...t, ...p } });
  return (
    <>
      <div className="field">
        <span className="field-label">Нагрев</span>
        <div className="segmented">
          <button aria-pressed={!!(t.kind === 'cable')} className={t.kind === 'cable' ? 'active' : ''} onClick={() => set({ kind: 'cable' })} title="Кабель змейкой с шагом укладки">
            кабель
          </button>
          <button aria-pressed={!!(t.kind === 'mat')} className={t.kind === 'mat' ? 'active' : ''} onClick={() => set({ kind: 'mat' })} title="Маты полосами 500 мм">
            маты
          </button>
        </div>
      </div>
      <div className="field">
        <span className="field-label">Где</span>
        <div className="segmented">
          <button aria-pressed={!!(t.mode === 'room')} className={t.mode === 'room' ? 'active' : ''} onClick={() => set({ mode: 'room' })} title="Клик в комнате — вся свободная площадь">
            вся комната
          </button>
          <button aria-pressed={!!(t.mode === 'contour')} className={t.mode === 'contour' ? 'active' : ''} onClick={() => set({ mode: 'contour' })} title="Обвести контур кликами">
            свой контур
          </button>
        </div>
      </div>
      {tool !== 'heat' && (
        <button className="wide primary" onClick={() => switchTool('heat')}>
          ♨ Положить тёплый пол
        </button>
      )}
    </>
  );
}

/** Каталог «Инженерия» → «Тёплый пол»: как положить и список зон. */
export function HeatCatalog() {
  const project = useEditor((s) => s.project);
  const selection = useEditor((s) => s.selection);
  const v = getActiveVariant(project);
  const zones = Object.values(v.heating ?? {});
  return (
    <div>
      <p className="muted small">Мебель на полу и короба вычитаются с отступом; передвинете шкаф — площадь пересчитается сама.</p>
      <TemplatePicker />
      <div className="block-title">Зоны</div>
      {zones.length === 0 ? (
        <p className="muted small">Пока нет.</p>
      ) : (
        zones.map((z) => {
          const L = heatLayout(v, z);
          return (
            <button
              aria-pressed={!!(selection.kind === 'heat' && selection.id === z.id)}
              key={z.id}
              className={`heat-item ${selection.kind === 'heat' && selection.id === z.id ? 'active' : ''}`}
              onClick={() => setSelection({ kind: 'heat', id: z.id })}
            >
              ♨ {zoneTitle(z, L.area.room?.displayName)} — {m2(L.area.area)} м², {Math.round(L.power)} Вт
            </button>
          );
        })
      )}
      <HeatDisclaimer />
    </div>
  );
}

export const zoneTitle = (z: HeatZone, room?: string) => z.name || (room ? `Тёплый пол: ${room}` : 'Тёплый пол');

/** Параметры инструмента «Тёплый пол». */
export function HeatToolPanel() {
  return (
    <div className="props">
      <TemplatePicker />
      <p className="muted small">Удельная мощность — по комнате (ванная 150 Вт/м², остальные 120), отступы 100 мм от стен и 50 от мебели; всё меняется в свойствах зоны.</p>
      <HeatDisclaimer />
    </div>
  );
}

/** Свойства зоны тёплого пола. */
export function HeatProps({ id }: { id: Id }) {
  const project = useEditor((s) => s.project);
  const v = getActiveVariant(project);
  const unit = project.settings.unit;
  const z = v.heating?.[id];
  if (!z) return null;
  const L = heatLayout(v, z);
  const up = (p: Partial<HeatZone>, label?: string) => updateHeatZone(id, p, label);
  const thermostats = Object.values(v.points).filter((p) => p.type === 'thermostat');
  const blockers = Object.values(v.furniture).filter((f) => heatObstacle(f) && L.area.room);
  const auto = Math.round((heatAngle({ ...z, angle: undefined }, L.area.room) * 180) / Math.PI);
  return (
    <div className="props">
      <TextField label="Название" value={z.name ?? ''} onCommit={(name) => up({ name: name || undefined }, 'Название тёплого пола')} />
      <div className="heat-sum">
        <div>
          Комната <b>{L.area.room?.displayName ?? '— (вне комнат)'}</b>, {m2(L.area.roomArea)} м²
        </div>
        <div>
          Обогрев <b>{m2(L.area.area)} м²</b> ({L.area.roomArea ? Math.round((L.area.area / L.area.roomArea) * 100) : 0}% комнаты)
        </div>
        {z.kind === 'cable' ? (
          <div>
            Кабель <b>{num(L.cableLength)} м</b>, шаг {L.step} мм
          </div>
        ) : (
          <div>
            Маты <b>{m2(L.matArea * 1e6)} м²</b> ({L.mats.length} полос)
          </div>
        )}
        <div>
          Мощность <b>{Math.round(L.power)} Вт</b> ≈ {num(L.power / 230)} А{L.area.area > 0 ? `, ${Math.round(L.power / (L.area.area / 1e6))} Вт/м²` : ''}
        </div>
      </div>
      <div className="field">
        <span className="field-label">Нагрев</span>
        <div className="segmented">
          <button aria-pressed={!!(z.kind === 'cable')} className={z.kind === 'cable' ? 'active' : ''} onClick={() => up({ kind: 'cable' }, 'Тёплый пол: кабель')}>
            кабель
          </button>
          <button aria-pressed={!!(z.kind === 'mat')} className={z.kind === 'mat' ? 'active' : ''} onClick={() => up({ kind: 'mat' }, 'Тёплый пол: маты')}>
            маты
          </button>
        </div>
      </div>
      <div className="grid2">
        <NumberField label="Удельная мощность" value={z.power} suffix="Вт/м²" onCommit={(power) => power > 0 && up({ power }, 'Мощность тёплого пола')} />
        {z.kind === 'cable' ? (
          <NumberField label="Кабель" value={z.cablePower} suffix="Вт/м" onCommit={(cablePower) => cablePower > 0 && up({ cablePower }, 'Кабель тёплого пола')} />
        ) : (
          <LengthField label="Ширина мата" value={z.matWidth} unit={unit} min={100} onCommit={(matWidth) => up({ matWidth }, 'Ширина мата')} />
        )}
        {z.kind === 'cable' && <LengthField label={`Шаг укладки${z.step ? '' : ' (по мощности)'}`} value={L.step} unit={unit} min={30} onCommit={(step) => up({ step }, 'Шаг укладки')} />}
        <NumberField label={`Направление${z.angle === undefined ? ' (вдоль длинной стены)' : ''}`} value={z.angle ?? auto} suffix="°" onCommit={(angle) => up({ angle }, 'Направление укладки')} />
        <LengthField label="Отступ от стен" value={z.wallGap} unit={unit} min={0} onCommit={(wallGap) => up({ wallGap }, 'Отступ от стен')} />
        <LengthField label="Отступ от мебели" value={z.objGap} unit={unit} min={0} onCommit={(objGap) => up({ objGap }, 'Отступ от мебели')} />
      </div>
      <div className="btn-row">
        {z.step !== undefined && <button onClick={() => up({ step: undefined }, 'Шаг по мощности')}>Шаг по мощности</button>}
        {z.angle !== undefined && <button onClick={() => up({ angle: undefined }, 'Направление вдоль стены')}>Вдоль длинной стены</button>}
        {z.contour && <button onClick={() => up({ contour: undefined }, 'Тёплый пол на всю комнату')}>На всю комнату</button>}
      </div>
      <label className="field">
        <span className="field-label">Терморегулятор</span>
        <select value={z.thermostatId ?? ''} onChange={(e) => up({ thermostatId: e.target.value || undefined }, 'Терморегулятор')}>
          <option value="">не выбран</option>
          {thermostats.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label || 'Терморегулятор'}
              {(() => {
                const r = heatLayout(v, { ...z, thermostatId: p.id }).area.room;
                return r ? ` (${r.displayName})` : '';
              })()}
            </option>
          ))}
        </select>
      </label>
      {!thermostats.length && <p className="muted small">Поставьте «Терморегулятор тёплого пола» (Инженерия → Точки → Климат и тёплый пол) — от него идёт линия подключения и датчик.</p>}
      <div className="btn-row">{z.sensor && <button onClick={() => up({ sensor: undefined }, 'Датчик на место')}>Датчик — между витками у начала</button>}</div>
      <label className="field">
        <span className="field-label">Группа щитка (мощность входит в неё)</span>
        <select
          value={z.groupId ?? ''}
          onChange={(e) => {
            if (e.target.value === '__new') newHeatGroup(id);
            else up({ groupId: e.target.value || undefined }, 'Группа тёплого пола');
          }}
        >
          <option value="">без группы</option>
          {v.groupOrder.map((g) => (
            <option key={g} value={g}>
              {v.groups[g]?.name}
            </option>
          ))}
          <option value="__new">+ новая группа «Тёплый пол»</option>
        </select>
      </label>
      {blockers.length > 0 && <p className="muted small">Под мебелью не греем. Предмет на ножках (кровать, диван) — у предмета галочка «Можно над тёплым полом».</p>}
      <HeatDisclaimer />
      <div className="btn-row">
        <button className="danger" onClick={() => deleteHeatZone(id)}>
          Удалить тёплый пол
        </button>
      </div>
    </div>
  );
}
