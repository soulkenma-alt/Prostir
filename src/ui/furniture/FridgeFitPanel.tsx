// «Подгонка под холодильник» в свойствах обрамления (и шкафа встроенного холодильника), а у самого холодильника —
// «Создать обрамление» и итог проверки двери. Подгонка выполняется в commit, здесь только настройки.
import { createSurround, setFridgeFit } from '../../commands/fridgeFitActions';
import { fridgeDoorCheck, type DoorCheck } from '../../geometry/kitchen/fridgeDoor';
import { updateFurnitureAction } from '../../commands/actions';
import { cabinetOf, frameOf } from '../../model/cabinet';
import { getActiveVariant } from '../../model/factory';
import { builtInNeed, fitAuto, fitLocked, fridgeGaps, fridgeHinge, fridgeSpec, isBuiltInFridgeCabinet, isFreestandingFridge, type FitDim, type GapKey } from '../../model/fridgeFit';
import { isFridgeSurround } from '../../model/kitchenAppliance';
import type { FurnitureItem, Variant } from '../../model/types';
import { useEditor } from '../../store/editor';
import { Check, NumberField, Section } from '../fields';
import { Seg } from './KitchenAppliancePanel';

const DIM_NAMES: Record<FitDim, string> = { width: 'ширину', height: 'высоту', depth: 'глубину' };
const GAP_LABELS: Record<GapKey, string> = { side: 'Сбоку (каждый)', top: 'Сверху', rear: 'Сзади' };
const SOURCE_NAMES = { appliance: 'по данным холодильника', preliminary: 'предварительно', manual: 'свои' } as const;
const mm = (x: number) => `${Math.round(x)}`;

const hostedIn = (v: Variant, id: string) => Object.values(v.furniture).find((x) => x.host?.cabinetId === id && !!fridgeSpec(x));

/** Итог проверки двери одной строкой (цвет — по статусу). */
function DoorLine({ dc }: { dc: DoorCheck }) {
  const cls = dc.status === 'ok' ? 'fit-ok' : dc.status === 'drawers' ? 'fit-warn' : 'fit-bad';
  const text =
    dc.status === 'ok'
      ? `Дверь открывается ${dc.max >= 180 ? 'полностью' : `до ${dc.max}°`} — ящики выдвигаются (нужно ${dc.need.drawers}°)`
      : dc.status === 'drawers'
        ? `Дверь открывается до ${dc.max}°: хватает для двери (${dc.need.door}°), но не для ящиков (${dc.need.drawers}°) — мешает ${dc.blocker}`
        : `Дверь открывается только до ${dc.max}° (нужно ${dc.need.door}°) — мешает ${dc.blocker}`;
  return (
    <div className={`fit-status ${cls}`} role="status">
      {text}
    </div>
  );
}

/** Свойства обрамления / шкафа встроенного холодильника. */
export function FridgeFitPanel({ f }: { f: FurnitureItem }) {
  const v = useEditor((s) => getActiveVariant(s.project));
  const surround = isFridgeSurround(f);
  if (!surround && !isBuiltInFridgeCabinet(f)) return null;
  const c = cabinetOf(f);
  const fr = hostedIn(v, f.id);
  const auto = fitAuto(f);
  const fit = f.fridgeFit;
  const set = (patch: Parameters<typeof setFridgeFit>[1], label: string) => setFridgeFit(f.id, patch, label);
  const frame = c ? frameOf(f, c) : null;
  const gaps = fridgeGaps(fit, fr ?? null);
  const manualGaps = fit?.gapsMode === 'manual';
  const toggleLock = (d: FitDim, on: boolean) =>
    set({ locks: on ? [...new Set([...(fit?.locks ?? []), d])] : (fit?.locks ?? []).filter((x) => x !== d) }, on ? 'Закрепить размер' : 'Открепить размер');
  return (
    <Section title="Подгонка под холодильник">
      <Seg
        label="Размеры"
        items={[
          { id: 'auto', name: 'Автоматически' },
          { id: 'manual', name: 'Ручные размеры' },
        ]}
        value={auto ? 'auto' : 'manual'}
        onPick={(m) => set({ auto: m === 'auto' }, m === 'auto' ? 'Подгонка под холодильник' : 'Ручные размеры')}
      />
      {fr ? (
        <p className="small">
          Холодильник: «{fr.name}» {mm(fr.width)} × {mm(fr.depth)} × {mm(fr.height)} мм
          {frame && (
            <>
              {' '}
              · ниша {mm(frame.x1 - frame.x0)} × {mm(frame.z1 - frame.z0)} мм
            </>
          )}
        </p>
      ) : (
        <p className="muted small">Холодильника внутри нет — перетащите его в обрамление (встанет в нишу) или выберите стоящий холодильник → «Создать обрамление».</p>
      )}
      {surround ? (
        <>
          <Seg
            label="Зазоры"
            items={[
              { id: 'auto', name: 'Автоматически' },
              { id: 'manual', name: 'Вручную' },
            ]}
            value={manualGaps ? 'manual' : 'auto'}
            onPick={(m) =>
              set(m === 'manual' ? { gapsMode: 'manual', gaps: { side: gaps.side, top: gaps.top, rear: gaps.rear } } : { gapsMode: 'auto' }, m === 'manual' ? 'Свои зазоры' : 'Зазоры автоматически')
            }
          />
          {manualGaps ? (
            <div className="grid3">
              {(['side', 'top', 'rear'] as const).map((k) => (
                <NumberField key={k} label={GAP_LABELS[k]} value={gaps[k]} suffix="мм" decimals={0} onCommit={(x) => x >= 0 && set({ gaps: { ...fit?.gaps, [k]: x } }, 'Зазор холодильника')} />
              ))}
            </div>
          ) : (
            <p className="small">
              {(['side', 'top', 'rear'] as const).map((k, i) => (
                <span key={k}>
                  {i > 0 && ' · '}
                  {GAP_LABELS[k].replace(' (каждый)', '').toLowerCase()} {gaps[k]} мм <span className="muted">({SOURCE_NAMES[gaps.source[k]]})</span>
                </span>
              ))}
            </p>
          )}
          {(['side', 'top', 'rear'] as const).some((k) => gaps.source[k] === 'preliminary') && (
            <p className="muted small">
              Предварительные ориентиры (сбоку 20–30, сверху 30–50, сзади 30–50 мм), не норма: точные зазоры — в инструкции модели. Введите их у холодильника или здесь вручную.
            </p>
          )}
          <Seg
            label="Петли двери холодильника"
            items={[
              { id: 'left', name: 'Слева' },
              { id: 'right', name: 'Справа' },
            ]}
            value={fridgeHinge(fit, fr ?? null)}
            onPick={(h) => set({ hinge: h }, 'Петли холодильника')}
          />
        </>
      ) : (
        fr && <BuiltInNote fr={fr} />
      )}
      {auto && (
        <div className="field">
          <span className="field-label">Не менять при подгонке</span>
          <div className="row-fields">
            {(['width', 'height', 'depth'] as const).map((d) => (
              <Check key={d} label={DIM_NAMES[d]} checked={fitLocked(f, d)} onChange={(on) => toggleLock(d, on)} />
            ))}
          </div>
          <p className="muted small">Размер, введённый вручную, закрепляется сам.</p>
        </div>
      )}
      {surround && fr && (
        <div className="field">
          <span className="field-label">Проверка открывания дверцы</span>
          <DoorLine dc={fridgeDoorCheck(v, fr, f)} />
          <p className="muted small">Учтены петли, ручка, боковины, стены, короба и соседняя мебель; толщина двери 60 мм — предварительно.</p>
        </div>
      )}
    </Section>
  );
}

/** Встроенный холодильник: монтажная ниша и вентиляция — отдельная логика. */
function BuiltInNote({ fr }: { fr: FurnitureItem }) {
  const need = builtInNeed(fr);
  const vent = fridgeSpec(fr)?.ventilation;
  return (
    <p className="small">
      Встроенный: ниша {mm(need.width)} × {mm(need.height)} × {mm(need.depth)} мм {need.example ? <span className="muted">(пример редактора — сверьте с монтажной схемой)</span> : '(по данным модели)'}
      . Воздушные зазоры не добавляются — вентиляция через цоколь и верх шкафа {vent?.route ? `: ${vent.route}` : '— по монтажной схеме модели (не задана)'}.
    </p>
  );
}

/** У отдельностоящего холодильника: «Создать обрамление» или итог проверки двери в обрамлении. */
/** Петли двери у самого холодильника (23.12.2026): в обрамлении — настройка обрамления, отдельно стоящий — своя. */
export function FridgeHinge({ f }: { f: FurnitureItem }) {
  const v = useEditor((s) => getActiveVariant(s.project));
  if (!isFreestandingFridge(f)) return null;
  const cab = f.host ? v.furniture[f.host.cabinetId] : undefined;
  const host = cab && isFridgeSurround(cab) ? cab : undefined;
  return (
    <>
      <Seg
        label="Петли двери"
        items={[
          { id: 'left', name: 'Слева' },
          { id: 'right', name: 'Справа' },
        ]}
        value={fridgeHinge(host?.fridgeFit, f)}
        onPick={(h) => (host ? setFridgeFit(host.id, { hinge: h }, 'Петли холодильника') : updateFurnitureAction([f.id], { doorHinge: h }, 'Петли холодильника'))}
      />
      {!host && <DoorLine dc={fridgeDoorCheck(v, f, null)} />}
    </>
  );
}

export function FridgeSurroundTools({ f }: { f: FurnitureItem }) {
  const v = useEditor((s) => getActiveVariant(s.project));
  if (!fridgeSpec(f)) return null;
  const host = f.host ? v.furniture[f.host.cabinetId] : undefined;
  if (host && isFridgeSurround(host)) {
    return (
      <Section title="Обрамление">
        <p className="small">
          Стоит в «{host.name}»{fitAuto(host) ? ' — размеры обрамления подстраиваются под холодильник' : ' (ручные размеры)'}.
        </p>
        <DoorLine dc={fridgeDoorCheck(v, f, host)} />
      </Section>
    );
  }
  if (f.host || !isFreestandingFridge(f)) return null;
  return (
    <Section title="Обрамление">
      <button className="small-btn" onClick={() => createSurround(f.id)} title="Боковины и верх вокруг холодильника — по его размерам и зазорам; холодильник встанет в нишу">
        ＋ Создать обрамление
      </button>
    </Section>
  );
}
