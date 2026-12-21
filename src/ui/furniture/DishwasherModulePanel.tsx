// Свойства модуля под посудомойку (п. 41): машина в нише и её совместимость, ширина машины, хранение рядом, механизм фасада,
// петли общей двери, размеры по реальной конструкции, подводка. Готовые конфигурации — в «Конструкции» (галерея пресетов).
import { addDishwasherMachine, setDishwasherModule } from '../../commands/dishwasherActions';
import { DW_UNVERIFIED_TEXT, dwServices } from '../../geometry/kitchen/dishwasherChecks';
import { cabinetOf } from '../../model/cabinet';
import { DW_FRONT_NAMES, dwHinge, dwHingeAngle, dwMetrics, isCommonFront, type DishwasherModuleSpec, type DwFront } from '../../model/dishwasherModule';
import { getActiveVariant } from '../../model/factory';
import { cabinetNiches, nicheFit } from '../../model/niches';
import type { FurnitureItem } from '../../model/types';
import { DRAFT_ID, useEditor } from '../../store/editor';
import { NumberField, Section } from '../fields';
import { Seg } from './KitchenAppliancePanel';
import { isBought } from '../../model/ownership';

const mm = (x: number) => `${Math.round(x)} мм`;

export function DishwasherModulePanel({ f }: { f: FurnitureItem }) {
  const v = useEditor((s) => getActiveVariant(s.project));
  const c = cabinetOf(f);
  const d = c?.dishwasher;
  if (!c || !d) return null;
  const set = (patch: Partial<DishwasherModuleSpec>, label: string) => setDishwasherModule(f.id, patch, label);
  const m = dwMetrics(f, c)!;
  const g = cabinetNiches(f, c).find((n) => n.niche.kind === 'dishwasher');
  const a = g ? Object.values(v.furniture).find((x) => x.host?.cabinetId === f.id && x.host.nicheId === g.niche.id) : undefined;
  const fit = a && g ? nicheFit(a, g) : null;
  const common = isCommonFront(d);
  const fronts: { id: DwFront; name: string }[] = [
    { id: 'separate', name: 'Отдельно: на двери машины + дверца хранения' },
    { id: 'common-flap', name: 'Общий откидной (на двери машины)' },
    { id: 'common-door', name: 'Общая распашная дверь' },
  ];
  const services = f.id === DRAFT_ID ? [] : dwServices(v, a ?? f);
  return (
    <Section title="Модуль под посудомойку" summary={`${d.applianceWidth}${d.storage === 'none' ? '' : ` + хранение ${d.storage === 'left' ? 'слева' : 'справа'}`}`}>
      {f.id !== DRAFT_ID &&
        (a ? (
          <div className={`fit-status ${fit?.status === 'invalid' ? 'fit-bad' : fit?.status === 'valid' ? 'fit-ok' : 'fit-warn'}`} role="status">
            В нише: «{a.name}» {Math.round(a.width)} × {Math.round(a.depth)} × {Math.round(a.height)} мм{isBought(a) ? ' (куплена)' : ''}.{' '}
            {fit?.status === 'invalid'
              ? `Не помещается: ${fit.problems.map((p) => p.text).join('; ')}`
              : fit?.status === 'valid'
                ? 'Помещается по данным модели.'
                : `По габаритам помещается. ${DW_UNVERIFIED_TEXT}`}
          </div>
        ) : (
          <p className="small">
            В нише нет посудомойки.{' '}
            <button className="link-btn" onClick={() => addDishwasherMachine(f.id)}>
              Поставить встраиваемую {d.applianceWidth}
            </button>
          </p>
        ))}
      <Seg
        label="Ширина машины (номинал)"
        items={[
          { id: '450', name: '450' },
          { id: '600', name: '600' },
        ]}
        value={String(d.applianceWidth) as '450' | '600'}
        onPick={(x) => set({ applianceWidth: x === '450' ? 450 : 600 }, `Посудомойка ${x}`)}
      />
      <p className="muted small">Номинал — не монтажный размер: подходит ли машина, проверяется по её данным (ширина, высота, глубина ниши из инструкции).</p>
      <Seg
        label="Хранение рядом"
        items={[
          { id: 'none', name: 'Нет' },
          { id: 'left', name: 'Слева' },
          { id: 'right', name: 'Справа' },
        ]}
        value={d.storage}
        onPick={(x) => set({ storage: x }, x === 'none' ? 'Без хранения' : `Хранение ${x === 'left' ? 'слева' : 'справа'}`)}
      />
      {d.storage !== 'none' && (
        <>
          <Seg
            label="В хранении"
            items={[
              { id: 'shelves', name: 'Полки за дверцей' },
              { id: 'cargo', name: 'Выдвижная секция' },
            ]}
            value={d.storageKind}
            onPick={(x) => set({ storageKind: x }, x === 'cargo' ? 'Хранение: выдвижная секция' : 'Хранение: полки')}
          />
          {d.storageKind === 'shelves' && (
            <NumberField label="Полок" value={d.shelves ?? 2} suffix="шт" decimals={0} min={0} max={6} onCommit={(n) => set({ shelves: Math.max(0, Math.min(6, Math.round(n))) }, 'Полки хранения')} />
          )}
          <Seg label="Фасад" items={fronts} value={d.front} onPick={(x) => set({ front: x }, DW_FRONT_NAMES[x])} />
          {d.front === 'common-flap' && (
            <p className="fit-status fit-warn small">
              Общий фасад {mm(f.width - c.gap)} крепится к двери машины {d.applianceWidth}: её пружины рассчитаны на фасад своей ширины и веса. {DW_UNVERIFIED_TEXT}
            </p>
          )}
          {d.front === 'common-door' && (
            <>
              <Seg
                label="Петли общей двери"
                items={[
                  { id: 'left', name: 'Слева' },
                  { id: 'right', name: 'Справа' },
                ]}
                value={dwHinge(d)}
                onPick={(x) => set({ hinge: x }, `Петли ${x === 'left' ? 'слева' : 'справа'}`)}
              />
              <Seg
                label="Угол открывания петель"
                items={[
                  { id: '90', name: '90°' },
                  { id: '110', name: '110°' },
                  { id: '170', name: '170°' },
                ]}
                value={String(dwHingeAngle(d)) as '90' | '110' | '170'}
                onPick={(x) => set({ hingeAngle: Number(x) }, `Петли на ${x}°`)}
              />
              <p className="muted small">Сначала открывается общая дверь, потом дверь машины: на 90° полотно у петли остаётся перед соседней частью.</p>
              <p className="fit-status fit-warn small">
                Общая дверь {mm(f.width - c.gap)}: крепление, петли, масса и траектория — по данным модели. {DW_UNVERIFIED_TEXT}
              </p>
            </>
          )}
        </>
      )}
      {d.storage === 'none' && <p className="muted small">Фасад — на откидной двери машины. Хранение рядом — в модуле 600 с машиной 450.</p>}
      <NumberField
        label="Монтажный запас к ширине ниши"
        value={d.clearance ?? 0}
        suffix="мм"
        decimals={0}
        min={0}
        max={50}
        onCommit={(n) => set({ clearance: Math.max(0, Math.min(50, Math.round(n))) }, 'Запас ниши посудомойки')}
      />
      <p className="small">
        Модуль {mm(m.moduleWidth)} · ниша {mm(m.nicheWidth)} × {mm(m.nicheHeight)} × {mm(m.nicheDepth)}
        {d.storage !== 'none' && (
          <>
            {' '}
            · хранение <b>{mm(m.storageWidth)}</b> внутри (номинально {mm(m.storageNominal)}; минус перегородка {mm(m.partition)}, боковина {mm(m.sidePanels)}
            {d.storageKind === 'cargo' ? ', направляющие' : ''})
          </>
        )}{' '}
        · {c.base.kind === 'legs' ? 'ножки' : 'цоколь'} {mm(m.plinthHeight)}, отступ {mm(m.plinthSetback)}
        {common ? ` · ${DW_FRONT_NAMES[d.front].toLowerCase()}` : ''}
      </p>
      {services.length > 0 && (
        <p className="small">
          {services.map((s, i) => (
            <span key={s.key}>
              {i > 0 && ' · '}
              {s.name}: {s.dist === null ? <span className="muted">нет точек в проекте</span> : s.dist <= s.reach ? `${mm(s.dist)} — хватает` : <b>{mm(s.dist)} — далеко</b>}
            </span>
          ))}
        </p>
      )}
    </Section>
  );
}
