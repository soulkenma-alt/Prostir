// Купленная мебель: отметка «Уже куплен» с состоянием и намерением (в свойствах предмета, и у нового — до установки),
// список «Моя кухонная мебель» в каталоге (на плане и не размещённые: показать, поставить, удалить).
import { unplaceAction, deleteUnplacedAction, placeUnplacedAction } from '../../commands/ownershipActions';
import { Icon } from '../icons';
import { getActiveVariant } from '../../model/factory';
import { ASSEMBLY_NAMES, INTENT_NAMES, boughtItems, purchases, withWidth, type Assembly, type Intent } from '../../model/ownership';
import type { FurnitureItem } from '../../model/types';
import { setSelection, useEditor } from '../../store/editor';
import { Check } from '../fields';

/** «Уже куплен»: состояние сборки и намерение — независимые признаки; размещение — «Убрать с плана». */
export function PurchaseFields({ f, set, placed }: { f: FurnitureItem; set: (patch: Partial<FurnitureItem>, label: string) => void; placed: boolean }) {
  // купленная мебель скрыта (решение 11.12.2026; purchases.on — постоянная, порядок хуков не меняется)
  if (!purchases.on) return null;
  return (
    <div className="field purchase">
      <Check
        label="Уже куплен"
        checked={!!f.bought}
        onChange={(on) => set(on ? { bought: true, assembly: f.assembly ?? 'packed' } : { bought: undefined, assembly: undefined, intent: undefined }, on ? 'Отметить: куплен' : 'Отметить: не куплен')}
      />
      {f.bought && (
        <>
          <span className="field-label">Состояние</span>
          <div className="segmented wrap" role="radiogroup" aria-label="Состояние сборки">
            {(Object.keys(ASSEMBLY_NAMES) as Assembly[]).map((a) => (
              <button
                key={a}
                role="radio"
                aria-checked={(f.assembly ?? 'packed') === a}
                className={(f.assembly ?? 'packed') === a ? 'active' : ''}
                onClick={() => set({ assembly: a }, `Состояние: ${ASSEMBLY_NAMES[a].toLowerCase()}`)}
              >
                {ASSEMBLY_NAMES[a]}
              </button>
            ))}
          </div>
          <span className="field-label">В компоновке</span>
          <div className="segmented wrap" role="radiogroup" aria-label="Намерение">
            {(Object.keys(INTENT_NAMES) as Intent[]).map((i) => (
              <button
                key={i}
                role="radio"
                aria-checked={(f.intent ?? 'use') === i}
                className={(f.intent ?? 'use') === i ? 'active' : ''}
                onClick={() => set({ intent: i === 'use' ? undefined : i }, `В компоновке: ${INTENT_NAMES[i].toLowerCase()}`)}
              >
                {INTENT_NAMES[i]}
              </button>
            ))}
          </div>
          <p className="muted small">Купленное пересборка кухни не удаляет и не меняет без вашего решения{f.assembly === 'installed' ? '; установленное не сдвигает' : ''}.</p>
          {placed && (
            <button className="small-btn" onClick={() => unplaceAction([f.id])} title="Убрать с плана — останется в «Мебель → Кухня → Мои модули → Моя кухонная мебель»">
              Убрать с плана
            </button>
          )}
        </>
      )}
    </div>
  );
}

/** «Моя кухонная мебель»: всё купленное в этом варианте — на плане и не размещённое. */
export function MyKitchenFurniture() {
  if (!purchases.on) return null;
  const v = useEditor((s) => getActiveVariant(s.project));
  const list = boughtItems(v);
  const placed = list.filter((x) => x.placed).length;
  return (
    <div className="lib-items my-bought">
      <p className="field-label">Моя кухонная мебель (куплено)</p>
      {list.length === 0 ? (
        <p className="muted small">Пусто. Отметьте «Уже куплен» в свойствах шкафа — при добавлении или у поставленного.</p>
      ) : (
        <p className="muted small">
          На плане: {placed} из {list.length}
        </p>
      )}
      {list.map(({ item, placed }) => (
        <div key={item.id} className="my-mod">
          <span className="lib-card-text">
            <span className="lib-card-name">
              {placed ? '✓' : '○'} {withWidth(item)}
            </span>
            <small className="muted">
              {ASSEMBLY_NAMES[item.assembly ?? 'packed'].toLowerCase()}
              {item.intent === 'undecided' ? ' · пока не решено' : ''}
              {placed ? '' : ' · не размещён'}
            </small>
          </span>
          {placed ? (
            <button className="small-btn" onClick={() => setSelection({ kind: 'furniture', ids: [item.id] })} title="Выбрать на плане">
              Показать
            </button>
          ) : (
            <>
              <button className="small-btn" onClick={() => placeUnplacedAction(item.id)} title="Вернуть на план на прежнее место">
                Поставить
              </button>
              <button className="ct-lock" title="Удалить из проекта (спросит)" aria-label={`Удалить «${item.name}»`} onClick={() => deleteUnplacedAction(item.id)}>
                <Icon name="close" size={16} />
              </button>
            </>
          )}
        </div>
      ))}
    </div>
  );
}
