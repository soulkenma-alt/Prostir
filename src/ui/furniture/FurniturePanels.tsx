// Свойства мебели в правой панели: поставленный предмет, новый (ещё не поставленный), ряд кухни, поворот у косых стен.
import { furnitureWallGaps, GAP_SIDE_NAMES } from '../../geometry/furniture/furnitureRotate';
import { groupSelection, setWindowLink, startParallelPick } from '../../commands/actions';
import { linksToWindow } from '../../geometry/walls/windowLink';
import { heatObstacle } from '../../geometry/eng/heating';
import { excludeFromKitchen, updateKitchenLayout } from '../../commands/kitchenBuildActions';
import { kitchenOfItem } from '../../model/kitchenLayout';
import { LOCK_NAMES, purchases, type KitchenLock } from '../../model/ownership';
import { LayerAssign } from '../LayersPanel';
import { updateFurnitureAction } from '../../commands/actions';
import { getDerived } from '../../geometry/derived';
import { KITCHEN_WIDTHS, catalogEntry } from '../../model/catalog';
import { FURNITURE_WIDTHS } from '../../model/standardSizes';
import { WidthPicks } from '../WidthPicks';
import { getActiveVariant } from '../../model/factory';
import type { FurnitureItem, Id } from '../../model/types';
import { ctOverhangNow, useEditor } from '../../store/editor';
import { addKitchenModule } from '../../tools/kitchenTool';
import { Check, LengthField, NumberField, Section, SectionGroup, TextField } from '../fields';
import { FurnitureGroupAlign, FurniturePosition } from './FurniturePosition';
import { CabinetEditor } from './CabinetEditor';
import { ParamEditor } from './ParamEditor';
import { fitVanityToBasin, vanityFor } from '../../commands/bathActions';
import { paramOf } from '../../geometry/families';
import { ProfileApplyGroup, ProfileLine } from './ProfileUI';
import { ApplianceHost } from './NichePanels';
import { AppliancePanel } from './AppliancePanel';
import { KitchenAppliancePanel } from './KitchenAppliancePanel';
import { FixturePanel } from './FixturePanel';
import { FridgeFitPanel, FridgeHinge, FridgeSurroundTools } from './FridgeFitPanel';
import { DishwasherModulePanel } from './DishwasherModulePanel';
import { cabinetOf, type CabinetSpec } from '../../model/cabinet';
import { editCabinet } from '../../commands/cabinetActions';
import { countertopFromKitchen } from '../../commands/countertopActions';
import { patchDraft, setKitchenPlace } from '../../commands/draftActions';
import { PurchaseFields } from './PurchasePanel';
import { FurnitureStatusLine } from './FurnitureStatusLine';
import { openKitchenWizard } from '../../commands/kitchenWizardActions';
import { GoodsShopSection } from '../PriceLinkFields';
import { FurniturePartsBlock } from '../EstimateParts';

export function FurnitureProps({ ids }: { ids: Id[] }) {
  const project = useEditor((s) => s.project);
  const v = getActiveVariant(project);
  const unit = project.settings.unit;
  const items = ids.map((id) => v.furniture[id]).filter(Boolean);
  if (items.length === 0) return null;
  const f = items[0];
  const single = items.length === 1;
  const set = (patch: Parameters<typeof updateFurnitureAction>[1], label: string) => updateFurnitureAction(ids, patch, label);
  if (!single) {
    return (
      <div className="props">
        <GroupLine items={items} />
        <LayerAssign kind="furniture" ids={ids} />
        <RotateTools ids={ids} />
        <FurnitureGroupAlign ids={ids} />
        <ProfileApplyGroup items={items} />
      </div>
    );
  }
  // где стоит предмет: высота от пола, поворот, тёплый пол, профиль и отступ от стены, расстояния, слой
  const elevation = <LengthField label="Уровень от пола" value={f.elevation} unit={unit} min={0} onCommit={(elevation) => set({ elevation }, 'Уровень предмета')} />;
  const placementRest = (
    <>
      <NumberField label="Поворот" value={f.rotation} suffix="°" onCommit={(rotation) => set({ rotation }, 'Поворот мебели')} />
      <RotateTools ids={ids} />
      {Object.keys(v.heating ?? {}).length > 0 && f.elevation < 100 && (
        <Check label="Можно над тёплым полом (на ножках)" checked={!heatObstacle(f)} onChange={(on) => set({ overHeat: on }, on ? 'Над тёплым полом' : 'Не над тёплым полом')} />
      )}
      <ProfileLine f={f} />
      {linksToWindow(f) && <WindowLinkLine f={f} />}
      {f.groupId && <p className="muted small">Входит в комплект: клик по нему выбирает весь комплект, двойной клик — один предмет.</p>}
      <FurniturePosition id={f.id} />
      <LayerAssign kind="furniture" ids={ids} />
    </>
  );
  const placement = (
    <>
      {elevation}
      {placementRest}
    </>
  );
  // ТЗ «Регрессии» §13.7–13.9: основное техники — видно всегда, монтаж, вырезы, данные модели — разделами (открыт один)
  const kitchenMain = (
    <>
      <KitchenGroupInfo id={f.id} />
      <ApplianceHost f={f} />
      <FridgeHinge f={f} />
      <KitchenAppliancePanel f={f} part="main" />
      <DishwasherModulePanel f={f} />
    </>
  );
  const kitchenMore = (
    <>
      <KitchenAppliancePanel f={f} part="more" />
      <FridgeFitPanel f={f} />
      <FridgeSurroundTools f={f} />
      <AppliancePanel f={f} />
      <GoodsShopSection target="furniture" id={f.id} />
      {purchases.on && (
        <Section title="Покупка" summary={f.bought ? 'уже куплен' : undefined}>
          <PurchaseFields f={f} set={set} placed />
        </Section>
      )}
    </>
  );
  // корпусная мебель: схема — главное, размеры свёрнуты в строку, положение — в группе «Расположение»
  if (cabinetOf(f)) {
    return (
      <div className="props">
        <FurnitureStatusLine f={f} />
        <ShapeSideRow f={f} c={cabinetOf(f)!} />
        <CabinetEditor f={f} sizes={<SizeFields f={f} set={set} />} placement={placement} />
        {kitchenMain}
        <FixturePanel id={f.id} />
        <SectionGroup key={f.id}>
          {kitchenMore}
          <Section title="Смета: на заказ по деталям">
            <FurniturePartsBlock ids={[f.id]} defaultOpen />
          </Section>
        </SectionGroup>
      </div>
    );
  }
  // параметрическая мебель (диваны, кровати, столы…): конфигурации и разделы параметров
  if (paramOf(f))
    return (
      <div className="props">
        <FurnitureStatusLine f={f} />
        <ParamEditor f={f} sizes={<SizeFields f={f} set={set} />} placement={placement} />
        {vanityFor(f) && (
          <div className="floor-actions">
            <button onClick={() => fitVanityToBasin(f.id)} title="Тумба по раковине: мебельная — во всю ширину, накладная — шире; верх раковины на 850 мм. Есть тумба под ней — меняется её размер">
              {f.mountOn ? 'Подогнать тумбу под раковину' : 'Подобрать тумбу под раковину'}
            </button>
          </div>
        )}
        <FixturePanel id={f.id} />
        <PurchaseFields f={f} set={set} placed />
        <SectionGroup key={f.id}>
          <GoodsShopSection target="furniture" id={f.id} />
        </SectionGroup>
      </div>
    );
  return (
    <div className="props">
      <FurnitureStatusLine f={f} />
      <SizeFields f={f} set={set} />
      {elevation}
      {kitchenMain}
      <FixturePanel id={f.id} />
      <SectionGroup key={f.id}>
        {kitchenMore}
        <Section title="Размещение" summary={`поворот ${Math.round(f.rotation)}°`}>
          <LengthField label="Зона открывания перед фасадом (0 — нет)" value={f.clearance} unit={unit} min={0} onCommit={(clearance) => set({ clearance }, 'Зона открывания')} />
          {placementRest}
        </Section>
      </SectionGroup>
    </div>
  );
}

/** Название и размеры предмета — общие для поставленного и нового (ещё не поставленного). */
function SizeFields({ f, set }: { f: FurnitureItem; set: (patch: Partial<FurnitureItem>, label: string) => void }) {
  // у ванны стороны называют длиной и шириной (замечание 23.12.2026)
  const tub = paramOf(f)?.family === 'bath';
  const [w, d] = !tub ? ['Ширина', 'Глубина'] : f.width >= f.depth ? ['Длина', 'Ширина'] : ['Ширина', 'Длина'];
  const unit = useEditor((s) => s.project.settings.unit);
  return (
    <>
      <TextField label="Название" value={f.name} onCommit={(name) => set({ name }, 'Название предмета')} />
      {catalogEntry(f.type)?.category.startsWith('Кухня') ? (
        <WidthPicks label="Стандартная ширина модуля" value={f.width} widths={KITCHEN_WIDTHS} onPick={(width) => set({ width }, 'Ширина модуля')} />
      ) : (
        FURNITURE_WIDTHS[f.type] && <WidthPicks value={f.width} widths={FURNITURE_WIDTHS[f.type]} onPick={(width) => set({ width }, 'Ширина предмета')} />
      )}
      <div className="grid3">
        <LengthField label={w} value={f.width} unit={unit} min={50} onCommit={(width) => set({ width }, 'Размер предмета')} />
        <LengthField label={d} value={f.depth} unit={unit} min={50} onCommit={(depth) => set({ depth }, 'Размер предмета')} />
        <LengthField label="Высота" value={f.height} unit={unit} min={10} onCommit={(height) => set({ height }, 'Размер предмета')} />
      </div>
      {tub && <p className="muted small">Наружные размеры: длина — по длинной стороне, ширина — по короткой, высота — от пола до борта.</p>}
    </>
  );
}

/**
 * Режим добавления: настройки нового, ещё не поставленного предмета. Выделение на плане снято,
 * поэтому правка не попадает в ранее поставленный шкаф; призрак под курсором обновляется сразу.
 */
export function FurnitureDraftPanel() {
  const d = useEditor((s) => s.furnitureDraft);
  const unit = useEditor((s) => s.project.settings.unit);
  if (!d) return <p className="muted small">Выберите предмет в библиотеке.</p>;
  const set = (patch: Partial<FurnitureItem>) => patchDraft(patch);
  const placement = (
    <>
      <LengthField label="Уровень от пола" value={d.elevation} unit={unit} min={0} onCommit={(elevation) => set({ elevation })} />
      <ProfileLine f={d} />
      <PurchaseFields f={d} set={set} placed={false} />
    </>
  );
  return (
    <div className="props">
      <p className="draft-note" title="Уже поставленные предметы не меняются. Esc / правая кнопка мыши — отменить.">
        Ещё не на плане — настройте и кликните на плане.
      </p>
      {cabinetOf(d) ? (
        <CabinetEditor f={d} sizes={<SizeFields f={d} set={set} />} placement={placement} />
      ) : paramOf(d) ? (
        <ParamEditor f={d} sizes={<SizeFields f={d} set={set} />} placement={placement} />
      ) : (
        <>
          <SizeFields f={d} set={set} />
          {placement}
        </>
      )}
    </div>
  );
}

/** Предмет из «Собрать кухню»: группа, пересборка, выход из группы. Сам предмет правится как обычно. */
function KitchenGroupInfo({ id }: { id: Id }) {
  const v = useEditor((s) => getActiveVariant(s.project));
  const k = kitchenOfItem(v, id);
  if (!k) return null;
  const lk = v.furniture[id]?.kitchenLock ?? {};
  const setLock = (key: keyof KitchenLock, on: boolean) => {
    const next = { ...lk, [key]: on };
    updateFurnitureAction([id], { kitchenLock: next.position || next.dimensions || next.configuration ? next : undefined }, on ? 'Закрепить модуль кухни' : 'Открепить модуль кухни');
  };
  return (
    <div className="field">
      <p className="muted small">
        Входит в «{k.name}» ({k.corners.length + k.furniture.length} предм.). Правки этого шкафа — только его; сдвинули — назад не вернётся.
      </p>
      <div className="kw-lock-row" title="При «Подобрать заново» / «Обновить компоновку»: положение — модуль стоит на месте, новые вокруг; размеры и конструкция — сборщик их не меняет">
        <span className="small">При пересборке закрепить:</span>
        {(['position', 'dimensions', 'configuration'] as const).map((key) => (
          <Check key={key} label={LOCK_NAMES[key]} checked={!!lk[key]} onChange={(on) => setLock(key, on)} />
        ))}
      </div>
      <div className="action-grid">
        <button onClick={() => updateKitchenLayout(k.id)} title="Пересобрать кухню по тем же стенам и параметрам — предпросмотр, затем замена модулей группы">
          Обновить компоновку
        </button>
        <button onClick={() => openKitchenWizard(k.id)} title="Ответить на вопросы и выбрать из нескольких вариантов; ваши шкафы не пропадут">
          Подобрать заново…
        </button>
        <button onClick={() => excludeFromKitchen(id)} title="Предмет остаётся на месте, но больше не входит в кухню">
          Исключить из группы
        </button>
        <button onClick={() => countertopFromKitchen(k.id, ctOverhangNow())} title="Одна столешница по всем нижним модулям кухни (Г/П — единым контуром, разрывы и разные уровни — отдельно)">
          {k.countertops.length ? 'Столешница кухни' : 'Столешница по кухне'}
        </button>
      </div>
    </div>
  );
}

/** Режим «В ряд от угла»: модуль — тот, что выбран в «Мебель → Кухня» и настроен ниже. */
export function KitchenPanel() {
  const run = useEditor((s) => s.kitchenRun);
  const d = useEditor((s) => s.furnitureDraft);
  return (
    <div className="props">
      <p className="muted small">{run ? 'Ряд выбран — каждый модуль встаёт вплотную к предыдущему.' : 'Кликните по стене у угла, от которого начинается ряд.'}</p>
      {d ? (
        <div className="btn-row">
          <button className="primary" disabled={!run} onClick={addKitchenModule}>
            + Добавить в ряд: {d.name}
          </button>
        </div>
      ) : (
        <p className="muted small">Выберите модуль: Мебель → Кухня.</p>
      )}
      <div className="btn-row">
        {run && <button onClick={() => useEditor.setState({ kitchenRun: null }, false)}>Другая стена</button>}
        <button onClick={() => setKitchenPlace('single')}>Ставить по одному</button>
      </div>
    </div>
  );
}

/**
 * Поворот при стенах не под 90°: «∥ Параллельно стене» (клик по стене), подсказка про ручку ⟳ и клин-зазоры
 * у выбранных предметов (грань у стены, стена косая — закрыть добором вручную).
 */
/** Привязка к окну (стол-подоконник, шторы). */
function WindowLinkLine({ f }: { f: FurnitureItem }) {
  return (
    <div className="field">
      {f.opening ? (
        <>
          <p className="muted small">Привязан к окну: стоит по центру окна у стены, ширина — проём + заходы; едет вместе с окном. Передвинуть вручную — привязка снимется.</p>
          <button onClick={() => setWindowLink(f.id, false)}>Отвязать от окна</button>
        </>
      ) : (
        <button onClick={() => setWindowLink(f.id, true)} title="Встать по ближайшему окну: место, поворот, ширина">
          Привязать к окну
        </button>
      )}
    </div>
  );
}

/** Постоянная группа (комплект): «Разгруппировать» или «Сгруппировать». */
function GroupLine({ items }: { items: FurnitureItem[] }) {
  const g = items[0].groupId;
  const whole = !!g && items.every((x) => x.groupId === g);
  return (
    <div className="field">
      {whole ? (
        <>
          <p className="muted small">Комплект из {items.length} предметов: двигается и поворачивается вместе. Один предмет — двойной клик или Alt + клик.</p>
          <button onClick={() => groupSelection(false)}>Разгруппировать</button>
        </>
      ) : (
        <button onClick={() => groupSelection(true)} title="Постоянная группа: клик выбирает все предметы, двигаются и поворачиваются вместе">
          Сгруппировать
        </button>
      )}
    </div>
  );
}

function RotateTools({ ids }: { ids: Id[] }) {
  const project = useEditor((s) => s.project);
  const picking = useEditor((s) => s.pickWall === 'parallel');
  const v = getActiveVariant(project);
  const geom = getDerived(v).geom;
  const gaps = ids.flatMap((id) =>
    v.furniture[id]
      ? furnitureWallGaps(geom, v.furniture[id]).map((g) => ({
          g,
          name: v.furniture[id].name,
        }))
      : [],
  );
  return (
    <div className="field">
      <div className="segmented wrap">
        <button
          className={picking ? 'active' : ''}
          onClick={() => (picking ? useEditor.setState({ pickWall: null }) : startParallelPick())}
          title="Затем кликните по стене — мебель повернётся вдоль неё, на месте"
        >
          ∥ Параллельно стене{picking ? ' — кликните по стене' : ''}
        </button>
      </div>
      <p className="muted small">Повернуть мышью — ручка ⟳ над {ids.length > 1 ? 'группой (вокруг общего центра)' : 'предметом'}: по 1°, у направления стены прилипает, Shift — шаг 15°.</p>
      {gaps.map(({ g, name }, i) => (
        <p key={i} className="warn-text small">
          {ids.length > 1 ? `«${name}»: ` : ''}зазор до стены {GAP_SIDE_NAMES[g.side]} — {Math.round(g.min)}–{Math.round(g.max)} мм (стена под углом {Math.round(g.angle * 10) / 10}° к грани). Закрыть
          добором вручную или повернуть.
        </p>
      ))}
    </div>
  );
}

/**
 * Сторона скоса / узкого торца — сверху панели (12.12.2026: «нельзя никак повернуть скошенный шкаф»: поворот ставит его
 * спинкой от стены, а скос на другую сторону — это зеркальная форма; раньше переключатель был в «Корпус → Скос…», в простом режиме скрыт).
 */
function ShapeSideRow({ f, c }: { f: FurnitureItem; c: CabinetSpec }) {
  const sh = c.shape;
  if (!sh || sh.kind === 'radius') return null;
  const label = sh.kind === 'diagonal' ? 'Скос' : 'Узкий торец';
  const flip = (side: 'left' | 'right') => sh.side !== side && editCabinet(f.id, (x) => ({ ...x, shape: { ...x.shape!, side } }), `${label}: ${side === 'left' ? 'слева' : 'справа'}`);
  return (
    <div className="field shape-side">
      <span className="field-label">{label} — с какой стороны (если смотреть на фасад)</span>
      <div className="segmented" role="radiogroup" aria-label={label}>
        {(
          [
            ['left', '◣ слева'],
            ['right', 'справа ◢'],
          ] as const
        ).map(([k, l]) => (
          <button key={k} role="radio" aria-checked={sh.side === k} className={sh.side === k ? 'active' : ''} onClick={() => flip(k)}>
            {l}
          </button>
        ))}
      </div>
      <p className="muted small">Поворот (⟳, R) разворачивает шкаф целиком; чтобы скос оказался с другой стороны, а спинка осталась у стены — переключите здесь.</p>
    </div>
  );
}
