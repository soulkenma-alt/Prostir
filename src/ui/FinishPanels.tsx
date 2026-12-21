// Отделка: библиотека материалов (каталог слева: пол / стены / потолок / слои и погонаж) и свойства материала справа.
import { UrlField } from './PriceLinkFields';
import { Icon } from './icons';
import { addToMyMaterials, askCopyFor, goToUse, materialUseList, newMaterial, removeFromMyMaterials, resetOrDeleteMaterial, updateMaterial, useMyMaterial } from '../commands/finishActions';
import type { FinishCategory, FinishMaterial, LayoutPattern, MaterialUnit, WallpaperMatch } from '../model/finish';
import { CATEGORY_INFO, HEAT_EXAMPLE_NOTE, allMaterials, getMaterial, isStdMaterial, STD_MATERIALS, UNIT_NAMES } from '../model/finishCatalog';
import type { Id } from '../model/types';
import { askConfirm, setSelection, useEditor } from '../store/editor';
import { Check, LengthField, OptNumberField, TextField } from './fields';
import { matches } from './help';
import { StarButton, useFavs } from './favs';
import { swatchStyle } from './MatTiles';

type Tab = 'floor' | 'wall' | 'ceiling' | 'layer';
const TABS: { id: Tab; label: string; surfaces: string[] }[] = [
  { id: 'floor', label: 'Пол', surfaces: ['floor'] },
  { id: 'wall', label: 'Стены', surfaces: ['wall'] },
  { id: 'ceiling', label: 'Потолок', surfaces: ['ceiling'] },
  { id: 'layer', label: 'Слои, погонаж', surfaces: ['layer', 'trim'] },
];

const PATTERN_NAMES: Record<LayoutPattern, string> = {
  straight: 'прямая',
  offset: 'со смещением',
  diagonal: 'диагональ',
  herringbone: 'ёлочка',
  chevron: 'французская ёлочка',
  deck: 'палубная',
  checker: 'шахматная',
  modular: 'модульная',
  custom: 'своя',
};
const MATCH_NAMES: Record<WallpaperMatch, string> = { straight: 'прямая', free: 'свободная', offset: 'со смещением' };

const num = (x: number) => Number(x.toFixed(2)).toString().replace('.', ',');

/** Коротко о материале в списке: размеры, цена. */
function brief(m: FinishMaterial): string {
  const parts: string[] = [];
  if (m.length && m.width) parts.push(`${m.length}×${m.width}`);
  else if (m.width) parts.push(`шир. ${m.width}`);
  if (m.thickness) parts.push(`${num(m.thickness)} мм`);
  parts.push(m.price === undefined ? 'цена не задана' : `${num(m.price)} ₴/${m.priceFor === 'pack' ? 'уп.' : UNIT_NAMES[m.unit]}`);
  return parts.join(' · ');
}

/** Библиотека материалов отделки: категория (store.finishTab), источник, поиск — в шапке «Материалов» (FinishMenu). Щелчок — карточка материала. */
export function FinishCatalog({ q = '', source = 'all' }: { q?: string; source?: 'all' | 'std' | 'project' | 'mine' | 'fav' }) {
  const project = useEditor((s) => s.project);
  const selection = useEditor((s) => s.selection);
  const tab = useEditor((s) => s.finishTab);
  const mine = useEditor((s) => s.myMaterials);
  const { fav, toggle } = useFavs();
  const t = TABS.find((x) => x.id === tab)!;
  const bySource = (m: FinishMaterial) => source === 'all' || (source === 'std' && isStdMaterial(m.id)) || (source === 'project' && !isStdMaterial(m.id)) || (source === 'fav' && fav.includes(m.id));
  const list =
    source === 'mine'
      ? []
      : allMaterials(project).filter(
          (m) =>
            bySource(m) &&
            (q ? true : t.surfaces.includes(CATEGORY_INFO[m.category].surface)) &&
            (!q || matches(q, m.name, CATEGORY_INFO[m.category].name, m.maker ?? '', m.collection ?? '', m.sku ?? '')),
        );
  const cats = [...new Set(list.map((m) => m.category))];
  const firstCat = (Object.keys(CATEGORY_INFO) as FinishCategory[]).find((c) => t.surfaces.includes(CATEGORY_INFO[c].surface) && c !== 'custom') ?? 'custom';
  const selId = selection.kind === 'material' ? selection.id : null;
  const myList = mine.filter((m) => !q || matches(q, m.name));
  return (
    <div>
      {source !== 'mine' && <p className="muted small">Щелчок — карточка материала: размеры, цена, где используется. Назначить на комнату — в «Пол», «Стены», «Потолок».</p>}
      {cats.map((c) => (
        <div key={c}>
          <div className="block-title">{CATEGORY_INFO[c].name}</div>
          {list
            .filter((m) => m.category === c)
            .map((m) => (
              <div key={m.id} className="mat-mine">
                <button
                  aria-pressed={!!(selId === m.id)}
                  className={`mat-item ${selId === m.id ? 'active' : ''}`}
                  onClick={() => setSelection({ kind: 'material', id: m.id })}
                  title="Открыть карточку материала"
                >
                  <span className="mat-swatch" style={swatchStyle(m)} />
                  <span className="mat-text">
                    <b>
                      {m.name}
                      {project.materials[m.id] && isStdMaterial(m.id) ? ' *' : ''}
                    </b>
                    <small>{brief(m)}</small>
                  </span>
                </button>
                <StarButton on={fav.includes(m.id)} onClick={() => toggle(m.id)} name={m.name} />
              </div>
            ))}
        </div>
      ))}
      {source !== 'mine' && !list.length && <p className="muted small">{source === 'fav' ? 'В избранном пусто — отмечайте ★ у материалов.' : 'Ничего не нашлось.'}</p>}
      {(source === 'all' || source === 'project') && (
        <button className="wide" onClick={() => newMaterial(firstCat)}>
          + Свой материал
        </button>
      )}
      {(source === 'mine' || (source === 'all' && q)) && (
        <>
          <div className="block-title">Мои материалы (во всех проектах этого браузера)</div>
          {!myList.length && <p className="muted small">Пусто. Свой материал — «+ Свой материал», затем в его карточке «В «Мои материалы»».</p>}
          {myList.map((m) => (
            <div key={m.id} className="mat-mine">
              <span className="mat-item static">
                <span className="mat-swatch" style={swatchStyle(m)} />
                <span className="mat-text">
                  <b>{m.name}</b>
                  <small>{brief(m)}</small>
                </span>
              </span>
              <button className="mine-add" onClick={() => useMyMaterial(m)} title="Добавить копию в этот проект и открыть её карточку">
                В проект
              </button>
              <button aria-label="Убрать из «Моих материалов»" className="ct-lock" onClick={() => void removeFromMyMaterials(m.id)} title="Убрать из «Моих материалов»">
                <Icon name="close" size={16} />
              </button>
            </div>
          ))}
        </>
      )}
      <p className="muted small">* — стандартный материал изменён в этом проекте. Размеры и запасы — примеры, не нормативы; цены заполняете вы.</p>
    </div>
  );
}

/** Подсказка по категории: плюсы, минусы, уход, тёплый пол. */
export function CategoryTips({ category, open = true }: { category: FinishCategory; open?: boolean }) {
  const info = CATEGORY_INFO[category];
  if (!info.pros.length && !info.cons.length && !info.care && !info.heat) return null;
  return (
    <details className="mat-tips" open={open}>
      <summary>О материале: {info.name.toLowerCase()}</summary>
      {info.pros.length > 0 && (
        <ul className="tips-pros">
          {info.pros.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      )}
      {info.cons.length > 0 && (
        <ul className="tips-cons">
          {info.cons.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      )}
      {info.care && <p className="small">{info.care}</p>}
      {info.heat && <p className="small">♨ {info.heat}</p>}
    </details>
  );
}

const SIZE_CATS = new Set<FinishCategory>([
  'laminate',
  'parquetBoard',
  'parquet',
  'engineered',
  'vinyl',
  'ceramic',
  'porcelain',
  'wallPanels',
  'slats',
  'stone',
  'drywall',
  'rackCeiling',
  'skirting',
  'threshold',
  'profile',
  'molding',
  'cornice',
]);
const ROLL_CATS = new Set<FinishCategory>(['wallpaper', 'carpet', 'linoleum']);
const PATTERN_CATS = new Set<FinishCategory>(['laminate', 'parquetBoard', 'parquet', 'engineered', 'vinyl', 'ceramic', 'porcelain', 'wallPanels', 'stone', 'custom']);
const FLOORISH = new Set(['floor', 'layer']);

/** Свойства материала: всё редактируется; стандартный правится поверх (можно вернуть). */
export function MaterialProps({ id }: { id: Id }) {
  const project = useEditor((s) => s.project);
  const unit = project.settings.unit;
  const m = getMaterial(project, id);
  if (!m) return <p className="muted">Материал не найден.</p>;
  const up = (p: Partial<FinishMaterial>, label?: string) => updateMaterial(id, p, label);
  const surface = CATEGORY_INFO[m.category].surface;
  const std = isStdMaterial(id);
  const edited = std && !!project.materials[id];
  const uses = materialUseList(project, id);
  const diff = edited
    ? stdDiff(
        project.materials[id],
        STD_MATERIALS.find((x) => x.id === id),
      )
    : [];
  return (
    <div className="props">
      <EstimateBackLink />
      <div className="mat-head">
        <span className="mat-swatch huge" style={swatchStyle(m)} />
        <span className="mat-text">
          <b>{m.name}</b>
          <small>
            {CATEGORY_INFO[m.category].name} · {brief(m)}
          </small>
          <small className="muted">{std ? (edited ? 'стандартный, изменён в этом проекте' : 'стандартный') : 'свой материал проекта'}</small>
        </span>
      </div>
      <UsesBlock id={id} />
      {uses.length > 1 && (
        <div className="mat-scope">
          <span className="field-label">Правка ниже меняет</span>
          <div className="segmented" role="radiogroup" aria-label="Где менять материал">
            <button role="radio" aria-checked className="active">
              Во всех местах ({uses.length})
            </button>
            <button role="radio" aria-checked={false} onClick={() => askCopyFor(id)} title="Отметить места — они получат копию материала, её и правьте">
              Только в выбранных…
            </button>
          </div>
        </div>
      )}
      {std && uses.length <= 1 && <p className="muted small">Стандартный материал: правка действует во всём проекте{uses.length ? ' (1 место)' : ''}; вернуть — «Вернуть стандартные значения».</p>}
      <TextField label="Название" value={m.name} onCommit={(name) => name && up({ name }, 'Название материала')} />
      <label className="field">
        <span className="field-label">Категория</span>
        <select value={m.category} onChange={(e) => up({ category: e.target.value as FinishCategory }, 'Категория материала')}>
          {TABS.map((t) => (
            <optgroup key={t.id} label={t.label}>
              {(Object.keys(CATEGORY_INFO) as FinishCategory[])
                .filter((c) => t.surfaces.includes(CATEGORY_INFO[c].surface) && c !== 'custom')
                .map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_INFO[c].name}
                  </option>
                ))}
            </optgroup>
          ))}
          <option value="custom">Свой материал</option>
        </select>
      </label>
      <details className="section" open>
        <summary>Размеры</summary>
        <div className="grid2">
          {(SIZE_CATS.has(m.category) || m.category === 'custom' || m.length !== undefined) && (
            <LengthField
              label={ROLL_CATS.has(m.category) ? 'Длина рулона' : 'Длина'}
              value={m.length ?? 0}
              unit={unit}
              min={0}
              onCommit={(length) => up({ length: length || undefined }, 'Размер материала')}
            />
          )}
          {(SIZE_CATS.has(m.category) || ROLL_CATS.has(m.category) || m.category === 'custom' || m.width !== undefined) && (
            <LengthField
              label={ROLL_CATS.has(m.category) ? 'Ширина рулона' : 'Ширина'}
              value={m.width ?? 0}
              unit={unit}
              min={0}
              onCommit={(width) => up({ width: width || undefined }, 'Размер материала')}
            />
          )}
          <OptNumberField label="Толщина" value={m.thickness} suffix="мм" onCommit={(thickness) => up({ thickness }, 'Толщина материала')} />
          {(PATTERN_CATS.has(m.category) || m.joint !== undefined) && <OptNumberField label="Шов" value={m.joint} suffix="мм" onCommit={(joint) => up({ joint }, 'Шов')} />}
          {(surface === 'floor' || m.maxRun !== undefined) && (
            <OptNumberField
              label="Макс. длина без компенсационного шва"
              value={m.maxRun}
              suffix="мм"
              placeholder="по инструкции; пусто — не проверять"
              onCommit={(maxRun) => up({ maxRun }, 'Длина без шва')}
            />
          )}
        </div>
        {PATTERN_CATS.has(m.category) && (
          <label className="field">
            <span className="field-label">Укладка по умолчанию</span>
            <select value={m.pattern ?? 'straight'} onChange={(e) => up({ pattern: e.target.value as LayoutPattern }, 'Способ укладки')}>
              {(Object.keys(PATTERN_NAMES) as LayoutPattern[]).map((p) => (
                <option key={p} value={p}>
                  {PATTERN_NAMES[p]}
                </option>
              ))}
            </select>
          </label>
        )}
        {(m.category === 'wallpaper' || m.repeat !== undefined) && (
          <div className="grid2">
            <OptNumberField label="Раппорт" value={m.repeat} suffix="мм" decimals={0} onCommit={(repeat) => up({ repeat }, 'Раппорт')} />
            <label className="field">
              <span className="field-label">Стыковка</span>
              <select value={m.match ?? 'straight'} onChange={(e) => up({ match: e.target.value as WallpaperMatch }, 'Стыковка обоев')}>
                {(Object.keys(MATCH_NAMES) as WallpaperMatch[]).map((x) => (
                  <option key={x} value={x}>
                    {MATCH_NAMES[x]}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
        <Check label="Рисунок с направлением (доска, рисунок обоев)" checked={!!m.directional} onChange={(directional) => up({ directional: directional || undefined }, 'Направление рисунка')} />
        <label className="field">
          <span className="field-label">Цвет (план и 3D)</span>
          <input type="color" value={m.color ?? '#dddddd'} onChange={(e) => up({ color: e.target.value }, 'Цвет материала')} />
        </label>
      </details>
      <details className="section" open>
        <summary>Покупка и расчёт</summary>
        <div className="grid2">
          <label className="field">
            <span className="field-label">Единица</span>
            <select value={m.unit} onChange={(e) => up({ unit: e.target.value as MaterialUnit }, 'Единица материала')}>
              {(Object.keys(UNIT_NAMES) as MaterialUnit[]).map((u) => (
                <option key={u} value={u}>
                  {UNIT_NAMES[u]}
                </option>
              ))}
            </select>
          </label>
          <OptNumberField label="В упаковке" value={m.pack} suffix={UNIT_NAMES[m.unit]} decimals={3} onCommit={(pack) => up({ pack }, 'Упаковка')} />
          <OptNumberField label="Цена" value={m.price} suffix={`₴/${m.priceFor === 'pack' ? 'уп.' : UNIT_NAMES[m.unit]}`} onCommit={(price) => up({ price }, 'Цена материала')} />
          <label className="field">
            <span className="field-label">Цена за</span>
            <select value={m.priceFor ?? 'unit'} onChange={(e) => up({ priceFor: e.target.value === 'pack' ? 'pack' : undefined }, 'Цена за')}>
              <option value="unit">{UNIT_NAMES[m.unit]}</option>
              <option value="pack">упаковку</option>
            </select>
          </label>
          <OptNumberField label="Запас" value={m.waste} suffix="%" decimals={1} onCommit={(waste) => up({ waste }, 'Запас')} />
          {(surface === 'layer' || m.usage !== undefined || ['paint', 'ceilingPaint', 'decorPlaster'].includes(m.category)) && (
            <OptNumberField label="Расход на 1 м²" value={m.usage} suffix={UNIT_NAMES[m.unit]} decimals={3} onCommit={(usage) => up({ usage }, 'Расход')} />
          )}
        </div>
        {m.price === undefined && <p className="muted small">Цена не задана — в смете позиция будет без стоимости (это не «бесплатно»).</p>}
        <UrlField url={m.url} onCommit={(url) => up({ url }, 'Ссылка на материал')} />
      </details>
      {FLOORISH.has(surface) && (
        <details className="section" open={m.heat !== undefined}>
          <summary>Тёплый пол</summary>
          <Check label="Можно над тёплым полом" checked={!!m.heat?.ok} onChange={(ok) => up({ heat: { ...m.heat, ok } }, 'Тёплый пол: совместимость')} />
          <div className="grid2">
            <OptNumberField
              label="Макс. температура поверхности пола"
              value={m.heat?.maxTemp}
              suffix="°C"
              decimals={0}
              placeholder="нет данных"
              onCommit={(maxTemp) => up({ heat: { ok: !!m.heat?.ok, ...(maxTemp !== undefined ? { maxTemp } : {}) } }, 'Макс. температура')}
            />
            <OptNumberField
              label="Тепловое сопротивление R"
              value={m.thermalR}
              suffix="м²·К/Вт"
              decimals={3}
              placeholder="нет данных"
              onCommit={(thermalR) => up({ thermalR }, 'Тепловое сопротивление')}
            />
          </div>
          <p className="muted small">{HEAT_EXAMPLE_NOTE}</p>
        </details>
      )}
      <details className="section">
        <summary>Производитель, артикул, заметки</summary>
        <TextField label="Производитель" value={m.maker ?? ''} onCommit={(maker) => up({ maker: maker || undefined }, 'Производитель')} />
        <TextField label="Коллекция" value={m.collection ?? ''} onCommit={(collection) => up({ collection: collection || undefined }, 'Коллекция')} />
        <TextField label="Артикул" value={m.sku ?? ''} onCommit={(sku) => up({ sku: sku || undefined }, 'Артикул')} />
        <TextField label="Заметки" value={m.notes ?? ''} onCommit={(notes) => up({ notes: notes || undefined }, 'Заметки')} />
      </details>
      <CategoryTips category={m.category} open={false} />
      <div className="btn-row">
        <button onClick={() => newMaterial(m.category, m)}>⧉ Копия</button>
        <button onClick={() => void addToMyMaterials(id)} title="Сохранить в браузере — будет доступен во всех проектах">
          ☆ В «Мои материалы»
        </button>
        {edited && (
          <button
            onClick={() =>
              askConfirm(
                'Вернуть стандартные значения',
                `Будут восстановлены: ${diff.length ? diff.join('; ') : 'все поля'}.${uses.length ? `\nИзменится в ${uses.length} ${uses.length === 1 ? 'месте' : 'местах'} проекта.` : ''}`,
                () => resetOrDeleteMaterial(id),
                'Вернуть',
              )
            }
          >
            Вернуть стандартные значения
          </button>
        )}
        {!std && (
          <button className="danger" onClick={() => resetOrDeleteMaterial(id)}>
            Удалить материал
          </button>
        )}
      </div>
    </div>
  );
}

const FIELD_NAMES: Partial<Record<keyof FinishMaterial, string>> = {
  name: 'название',
  category: 'категория',
  length: 'длина',
  width: 'ширина',
  thickness: 'толщина',
  joint: 'шов',
  color: 'цвет',
  unit: 'единица',
  pack: 'упаковка',
  price: 'цена',
  priceFor: 'цена за',
  waste: 'запас',
  usage: 'расход',
  maker: 'производитель',
  collection: 'коллекция',
  sku: 'артикул',
  notes: 'заметки',
  heat: 'тёплый пол',
  thermalR: 'сопротивление R',
  maxRun: 'длина без шва',
  pattern: 'укладка',
  repeat: 'раппорт',
  match: 'стыковка',
  directional: 'направление рисунка',
};

/** Что вернёт «Вернуть стандартные значения»: «цена: 450 → пусто». */
export function stdDiff(own: FinishMaterial | undefined, std: FinishMaterial | undefined): string[] {
  if (!own || !std) return [];
  const show = (x: unknown) => (x === undefined || x === '' ? 'пусто' : typeof x === 'object' ? 'как было' : String(x));
  const keys = new Set([...Object.keys(own), ...Object.keys(std)] as (keyof FinishMaterial)[]);
  const out: string[] = [];
  for (const k of keys) {
    if (k === 'id' || JSON.stringify(own[k]) === JSON.stringify(std[k])) continue;
    const name = FIELD_NAMES[k] ?? String(k);
    out.push(typeof own[k] === 'object' || typeof std[k] === 'object' ? name : `${name}: ${show(own[k])} → ${show(std[k])}`);
  }
  return out;
}

/** Где используется материал (п. 49): правка меняет везде; «Копия только для выбранных мест» — отдельный материал для части мест. */
function UsesBlock({ id }: { id: Id }) {
  const project = useEditor((s) => s.project);
  const list = materialUseList(project, id);
  if (!list.length) return <p className="muted small">Пока нигде не используется.</p>;
  return (
    <details className="section mat-uses" open={list.length <= 4}>
      <summary>
        Используется в {list.length} {list.length === 1 ? 'месте' : 'местах'}
        {list.length > 1 ? ' — правка меняет везде' : ''}
      </summary>
      <ul className="small mat-use-list">
        {list.map((u) => (
          <li key={u.key}>
            <span>{u.label}</span>
            <button className="link-btn" onClick={() => goToUse(u)} title="Открыть это место">
              Показать
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** «← К смете»: карточка открыта из сметы — вернуться с тем же фильтром, группировкой и прокруткой. */
function EstimateBackLink() {
  const back = useEditor((s) => s.estimateBack);
  if (!back) return null;
  return (
    <button className="link-btn back-link" onClick={() => useEditor.setState({ estimateOpen: true, estimateBack: false })}>
      ← К смете
    </button>
  );
}
