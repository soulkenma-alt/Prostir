// Панель кухонной техники (ТЗ «Мебель → Кухня» v1.1, §7–9): источник нагрева плиты/панели, вырез панели,
// конструкция вытяжки (6 видов) и шкаф под неё, расстояние до варочной по инструкции, мойка-объект (чаши, монтаж,
// вырез). Значения по умолчанию пустые — «не задано», никаких придуманных норм.
import {
  alignHoodToCooktop,
  createHoodHousing,
  cutSinkInCountertop,
  setHeatSource,
  setHoodClearance,
  setHoodKind,
  setHousingMode,
  setInstallField,
  setSinkObj,
  setSinkShape,
  centerSinkOnCabinets,
  unlinkPair,
} from '../../commands/kitchenApplianceActions';
import { updateFurnitureAction } from '../../commands/actions';
import { getActiveVariant } from '../../model/factory';
import {
  defaultSinkObject,
  HEAT_NAMES,
  HEAT_SOURCES,
  HOOD_HOUSING,
  HOOD_KINDS,
  HOOD_NAMES,
  HOUSING_NAMES,
  heatSourceOf,
  hobZonesOf,
  hoodKindOf,
  isCooker,
  isCooktop,
  isHob,
  isHood,
  isHoodHousing,
  isSinkObject,
  recommendedSinkCabinet,
  SINK_INSTALL_NAMES,
  SINK_PRESETS,
  SINK_SHAPE_NAMES,
  SINK_WING_NAMES,
  sinkIncompatible,
  type HousingMode,
  type SinkInstall,
  type SinkObjectSpec,
  type SinkPreset,
  type SinkShape,
  type SinkWing,
} from '../../model/kitchenAppliance';
import type { FurnitureItem } from '../../model/types';
import { useEditor } from '../../store/editor';
import { OptNumberField, Section } from '../fields';

export function Seg<T extends string>({ label, items, value, onPick }: { label: string; items: { id: T; name: string; disabled?: boolean }[]; value: T | undefined; onPick: (v: T) => void }) {
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      <div className="segmented wrap" role="radiogroup" aria-label={label}>
        {items.map((x) => (
          <button key={x.id} role="radio" aria-checked={value === x.id} className={value === x.id ? 'active' : ''} disabled={x.disabled} onClick={() => value !== x.id && onPick(x.id)}>
            {x.name}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Требования «вытяжка — варочная» по источникам нагрева (из инструкции модели). */
function ClearanceFields({ f }: { f: FurnitureItem }) {
  const req = f.install?.hoodMinClearance ?? {};
  return (
    <div className="field">
      <span className="field-label">Мин. расстояние вытяжка — варочная по инструкции, мм</span>
      <div className="row-fields">
        {HEAT_SOURCES.map((h) => (
          <OptNumberField key={h} label={HEAT_NAMES[h]} value={req[h]} suffix="мм" decimals={0} onCommit={(val) => setHoodClearance(f.id, h, val)} />
        ))}
      </div>
      <p className="muted small">Пусто — не задано: проверка покажет «не проверено». Типовых «безопасных» чисел программа не подставляет.</p>
    </div>
  );
}

/**
 * Кухонная техника в панели (ТЗ «Регрессии» §13.7–13.8): `part="main"` — основные параметры (видны всегда),
 * `part="more"` — разделы (`Section`) для общей группы свойств предмета.
 */
export function KitchenAppliancePanel({ f, part }: { f: FurnitureItem; part: 'main' | 'more' }) {
  const v = useEditor((s) => getActiveVariant(s.project));
  if (!isCooktop(f) && !isHood(f) && !isHoodHousing(f) && !isSinkObject(f)) return null;
  const linked = f.linkedId ? v.furniture[f.linkedId] : undefined;
  const main = part === 'main';

  if (isCooktop(f)) {
    const cut = f.install?.cutout;
    if (main)
      return (
        <>
          <Seg label="Источник нагрева" items={HEAT_SOURCES.map((h) => ({ id: h, name: HEAT_NAMES[h] }))} value={heatSourceOf(f)} onPick={(h) => setHeatSource(f.id, h)} />
          <Seg
            label={heatSourceOf(f) === 'gas' ? 'Конфорки' : 'Зоны нагрева'}
            items={['1', '2', '3', '4', '5'].map((n) => ({ id: n, name: n }))}
            value={String(hobZonesOf(f))}
            onPick={(n) => updateFurnitureAction([f.id], { hobZones: Number(n) }, 'Зоны нагрева')}
          />
          {isHob(f) && (
            <div className="floor-actions">
              <button onClick={() => centerSinkOnCabinets(f.id)} title="Сдвинуть варочную вдоль её ширины к середине шкафов под ней">
                По центру шкафов под ней
              </button>
            </div>
          )}
          {isCooker(f) && <p className="muted small">Отдельностоящая плита: корпус вокруг не создаётся, столешница над ней обрывается. Разница высоты плиты и столешницы показывается в ⚠.</p>}
        </>
      );
    return (
      <>
        {isHob(f) && (
          <Section title="Монтаж: вырез в столешнице" summary={cut ? `${Math.round(cut.width)} × ${Math.round(cut.depth)} мм` : 'не задан'}>
            <div className="row-fields">
              <OptNumberField
                label="Ширина"
                value={cut?.width}
                suffix="мм"
                decimals={0}
                onCommit={(w) =>
                  setInstallField(
                    f.id,
                    {
                      cutout: w === undefined ? undefined : { width: w, depth: cut?.depth ?? w },
                    },
                    'Вырез варочной',
                  )
                }
              />
              <OptNumberField
                label="Глубина"
                value={cut?.depth}
                suffix="мм"
                decimals={0}
                onCommit={(d) =>
                  cut &&
                  setInstallField(
                    f.id,
                    {
                      cutout: d === undefined ? undefined : { width: cut.width, depth: d },
                    },
                    'Вырез варочной',
                  )
                }
              />
            </div>
            <p className="muted small">По инструкции модели. Из габарита панели вырез не выводится. Не задан — вырез «неизвестен».</p>
          </Section>
        )}
        <Section title="Расстояние до вытяжки">
          <ClearanceFields f={f} />
        </Section>
      </>
    );
  }

  if (isHood(f)) {
    const kind = hoodKindOf(f);
    const need = HOOD_HOUSING[kind];
    const duct = f.install?.duct;
    if (main)
      return (
        <>
          <Seg label="Тип вытяжки" items={HOOD_KINDS.map((k) => ({ id: k, name: HOOD_NAMES[k] }))} value={kind} onPick={(k) => setHoodKind(f.id, k)} />
          <p className="muted small">
            {need === 'required' ? 'Ставится в шкаф под вытяжку.' : need === 'optional' ? 'Может висеть под шкафом или сама по себе.' : 'Шкаф не нужен — самостоятельный прибор.'}
          </p>
        </>
      );
    return (
      <>
        <Section title="Связанный шкаф и варочная" summary={linked ? `шкаф «${linked.name}»` : need === 'none' ? undefined : 'шкафа нет'}>
          {linked ? (
            <div className="segmented wrap">
              <span className="muted small">Шкаф: «{linked.name}»</span>
              <button onClick={() => unlinkPair(f.id)}>Отвязать</button>
            </div>
          ) : (
            need !== 'none' && (
              <button className="small-btn" onClick={() => createHoodHousing(f.id)} title="Шкаф на месте вытяжки, по её ширине, связанный с ней">
                ＋ Шкаф под вытяжку
              </button>
            )
          )}
          <button className="small-btn" onClick={() => alignHoodToCooktop(f.id)} title="Центр вытяжки — над центром плиты/варочной (шкаф — вместе)">
            ⇔ Выровнять по варочной
          </button>
          <p className="muted small">Источник нагрева задаётся у плиты: он меняет только проверку расстояния, не шкаф.</p>
        </Section>
        <Section title="Монтаж: расстояние до варочной">
          <ClearanceFields f={f} />
        </Section>
        <Section title="Воздуховод" summary={duct ? `${Math.round(duct.width)} × ${Math.round(duct.depth)} мм` : 'не задан'}>
          <span className="field-label">Сечение по данным, мм</span>
          <div className="row-fields">
            <OptNumberField
              label="Ширина"
              value={duct?.width}
              suffix="мм"
              decimals={0}
              onCommit={(w) =>
                setInstallField(
                  f.id,
                  {
                    duct: w === undefined ? undefined : { width: w, depth: duct?.depth ?? w, x: duct?.x },
                  },
                  'Воздуховод',
                )
              }
            />
            <OptNumberField
              label="Глубина"
              value={duct?.depth}
              suffix="мм"
              decimals={0}
              onCommit={(d) => duct && setInstallField(f.id, { duct: d === undefined ? undefined : { ...duct, depth: d } }, 'Воздуховод')}
            />
          </div>
        </Section>
      </>
    );
  }

  if (isHoodHousing(f)) {
    if (!main) return null;
    return (
      <>
        <Seg<HousingMode>
          label="Режим"
          items={(['telescopic', 'fully_integrated', 'under_cabinet'] as HousingMode[]).map((m) => ({ id: m, name: HOUSING_NAMES[m] }))}
          value={f.housingMode}
          onPick={(m) => setHousingMode(f.id, m)}
        />
        {linked ? (
          <div className="segmented wrap">
            <span className="muted small">Вытяжка: «{linked.name}»</span>
            <button onClick={() => unlinkPair(f.id)}>Отвязать</button>
          </div>
        ) : (
          <p className="muted small">Вытяжка не связана: выберите вытяжку и нажмите «＋ Шкаф под вытяжку» или поставьте её сюда.</p>
        )}
      </>
    );
  }

  // мойка-объект
  const s = f.sinkObj ?? defaultSinkObject();
  if (main)
    return (
      <>
        <SinkForm f={f} s={s} />
        <div className="floor-actions">
          <button onClick={() => centerSinkOnCabinets(f.id)} title="Сдвинуть мойку вдоль её длины так, чтобы её центр совпал с серединой шкафов под ней (например, двух тумб по 450)">
            По центру шкафов под ней
          </button>
        </div>
        <p className="muted small">Рекомендуемая тумба — {recommendedSinkCabinet(s.preset)} мм; точнее — по размерам чаши и креплений изделия.</p>
      </>
    );
  return (
    <>
      <Section title="Монтаж и вырез" summary={`${s.installationType ? SINK_INSTALL_NAMES[s.installationType] : 'монтаж не выбран'}${s.cutout ? '' : ' · вырез не задан'}`}>
        <Seg<SinkInstall>
          label="Монтаж"
          items={(['overmount', 'inset', 'undermount', 'flush'] as SinkInstall[]).map((m) => ({ id: m, name: SINK_INSTALL_NAMES[m] }))}
          value={s.installationType}
          onPick={(installationType) => setSinkObj(f.id, { installationType }, 'Монтаж мойки')}
        />
        <div className="field">
          <span className="field-label">Вырез в столешнице по данным мойки</span>
          <div className="row-fields">
            <OptNumberField
              label="Ширина"
              value={s.cutout?.width}
              suffix="мм"
              decimals={0}
              onCommit={(w) =>
                setSinkObj(
                  f.id,
                  {
                    cutout: w === undefined ? undefined : { width: w, depth: s.cutout?.depth ?? w },
                  },
                  'Вырез мойки',
                )
              }
            />
            <OptNumberField
              label="Глубина"
              value={s.cutout?.depth}
              suffix="мм"
              decimals={0}
              onCommit={(d) =>
                s.cutout &&
                setSinkObj(
                  f.id,
                  {
                    cutout: d === undefined ? undefined : { width: s.cutout.width, depth: d },
                  },
                  'Вырез мойки',
                )
              }
            />
          </div>
          <p className="muted small">Вырез — не габарит мойки. Не задан — мойка видна, вырез «неизвестен».</p>
        </div>
        <button
          className="small-btn"
          disabled={!s.cutout}
          onClick={() => cutSinkInCountertop(f.id)}
          title={s.cutout ? 'Вырез в столешнице под мойкой по введённым размерам' : 'Сначала введите размеры выреза'}
        >
          ✂ Вырезать в столешнице
        </button>
      </Section>
      <Section title="Чаши и слив" summary={s.bowlDepth ? `глубина ${Math.round(s.bowlDepth)} мм` : undefined}>
        <OptNumberField label="Глубина чаши" value={s.bowlDepth} suffix="мм" decimals={0} onCommit={(bowlDepth) => bowlDepth !== undefined && setSinkObj(f.id, { bowlDepth }, 'Глубина чаши')} />
      </Section>
    </>
  );
}

/**
 * Форма, чаши и крыло мойки — отдельными вопросами (ТЗ UX-кухни §13); несовместимое сочетание не выбрать — подсказка, почему.
 */
function SinkForm({ f, s }: { f: FurnitureItem; s: SinkObjectSpec }) {
  const shape = s.shape ?? 'rect';
  const wing = s.wing ?? 'none';
  const opt = <T extends string>(id: T, name: string, why: string | null) => ({
    id,
    name,
    disabled: !!why,
    title: why ?? undefined,
  });
  return (
    <>
      <SegTip<SinkShape> label="Форма" items={(Object.keys(SINK_SHAPE_NAMES) as SinkShape[]).map((x) => opt(x, SINK_SHAPE_NAMES[x], null))} value={shape} onPick={(x) => setSinkShape(f.id, x)} />
      <SegTip<SinkPreset>
        label="Чаши"
        items={SINK_PRESETS.map((x) => opt(x.id, x.name, sinkIncompatible(shape, x.id, wing)))}
        value={s.preset}
        onPick={(preset) => setSinkObj(f.id, { preset }, 'Чаши мойки')}
      />
      <SegTip<SinkWing>
        label="Крыло"
        items={(Object.keys(SINK_WING_NAMES) as SinkWing[]).map((x) => opt(x, SINK_WING_NAMES[x], sinkIncompatible(shape, s.preset, x)))}
        value={wing}
        onPick={(x) => setSinkObj(f.id, { wing: x }, 'Крыло мойки')}
      />
    </>
  );
}

/** Сегменты с недоступными вариантами (подсказка — почему нельзя). */
function SegTip<T extends string>({
  label,
  items,
  value,
  onPick,
}: {
  label: string;
  items: { id: T; name: string; disabled?: boolean; title?: string }[];
  value: T | undefined;
  onPick: (v: T) => void;
}) {
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      <div className="segmented wrap">
        {items.map((x) => (
          <button aria-pressed={!!(value === x.id)} key={x.id} className={value === x.id ? 'active' : ''} disabled={x.disabled} title={x.title} onClick={() => onPick(x.id)}>
            {x.name}
          </button>
        ))}
      </div>
    </div>
  );
}
