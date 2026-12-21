// Каталог мебели: поиск, дерево «По помещениям / По типу», в «Кухне» — кнопка «Собрать кухню…» и одна строка
// «Профиль · Ставить · ⚙» над модулями; предметы — плитками со схемой (в 2 колонки на обычной ширине).
import { softHyphens } from '../softHyphen';
import { openKitchenBuild } from '../../commands/kitchenBuildActions';
import { Icon } from '../icons';
import { MyKitchenFurniture } from './PurchasePanel';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CATALOG, type CatalogItem } from '../../model/catalog';
import type { MyModule } from '../../io/myModules';
import { ctOverhangNow, useEditor } from '../../store/editor';
import { switchTool } from '../../tools';
import { LengthField } from '../fields';
import { ProfilePicker } from './ProfileUI';
import { PROFILE_IDS, PROFILE_NAMES, profiledSize, resolveProfile, type ProfileId, type ResolvedProfile } from '../../model/sizeProfiles';
import { setKitchenProfile } from '../../commands/profileActions';
import { furnitureFromCatalog } from '../../model/items';
import type { FurnitureItem } from '../../model/types';
import { catalogCovers } from '../sheet';
import { isPhone } from '../sheet';
import { CatalogThumb } from './CabinetSketch';
import { applianceNote } from './ApplianceThumb';
import { countertopFromModules } from '../../commands/countertopActions';
import { applyMyModule, deleteMyModule, exportMyModules, importMyModules, placeMyModule } from '../../commands/myModuleActions';
import { MODULE_KIND_NAMES, moduleKind } from '../../model/moduleParts';
import { isCabinet } from '../../model/cabinet';
import { getActiveVariant } from '../../model/factory';
import { pickFurnitureTemplate, setKitchenPlace } from '../../commands/draftActions';
import { presetsFor } from '../../model/cabinetPresets';
import { CatalogPages } from './CatalogPages';
import { tileKey } from './pageModel';
import type { CatalogTool } from '../../model/catalogTree';
import { KITCHEN_TABS, groupOf, matchesQuery, moduleTypeOf } from '../../model/moduleRegistry';

/** Строка поиска — помнится, пока приложение открыто (каталог закрывают и открывают). */
const variantsWord = (n: number) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'вариант' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'варианта' : 'вариантов'}`;
let libQuery = '';
let myQuery = '';

/** Подпись под названием карточки: техника — вид и ширина, мебель — Ш × Г × В и число готовых конфигураций; в поиске — раздел. */
function cardNote(c: CatalogItem, size: { depth: number; height: number }, withCat: boolean, tree = false): string {
  const mt = moduleTypeOf(c);
  const tab = mt ? KITCHEN_TABS.find((t) => t.id === groupOf(mt))?.title : undefined;
  const where = withCat ? (tab ? `Кухня, ${tab.toLowerCase()}` : c.category) : '';
  const app = applianceNote(c);
  if (app) return [where, app].filter(Boolean).join(' · ');
  const n = tree ? 0 : presetsFor(c.type).length; // в дереве варианты — ссылкой под карточкой
  // плитка узкая: размер без пробелов и «мм» (полностью — во всплывающей подсказке)
  const dims = tree ? `${c.width}×${size.depth}×${size.height}` : `${c.width} × ${size.depth} × ${size.height} мм`;
  return [where, dims, n ? variantsWord(n) : ''].filter(Boolean).join(' · ');
}

/**
 * Каталог мебели: поиск, разделы кухни плитками, профиль размеров одной строкой, сразу под ними — как ставить
 * (по одному / в ряд от угла / собрать кухню), затем карточки со схемой. Остальная мебель — разделами.
 */
export function LibraryPanel() {
  const [q, setQState] = useState(libQuery);
  const [mq, setMqState] = useState(myQuery);
  const setMq = (v: string) => setMqState((myQuery = v));
  const setQ = (v: string) => setQState((libQuery = v));
  const tool = useEditor((s) => s.tool);
  const tmpl = useEditor((s) => s.furnitureTemplate);
  // выбран один шкаф — свой модуль можно применить к нему по частям (п. 28)
  const applyTo = useEditor((s) =>
    s.selection.kind === 'furniture' && s.selection.ids.length === 1 && isCabinet(getActiveVariant(s.project).furniture[s.selection.ids[0]] ?? { type: '' }) ? s.selection.ids[0] : null,
  );
  const myModules = useEditor((s) => s.myModules);
  const unit = useEditor((s) => s.project.settings.unit);
  useEditor((s) => s.ctOverhang);
  const overhang = ctOverhangNow();
  const placing = tool === 'furniture' || tool === 'kitchen';
  const profSt = useEditor((s) => s.project.settings);
  const profile = resolveProfile(profSt.kitchenProfile, profSt.customProfile);
  // выбрали предмет: панель — его настройки; где каталог закрывает план (телефон, планшет) — каталог сворачивается
  const pick = (c: CatalogItem) => pickFurnitureTemplate(c, catalogCovers() ? { panelOpen: !isPhone(), catalog: null } : { panelOpen: true });
  const peek = usePeek();
  const card = (c: CatalogItem, withCat = false, tree = false, where?: string) => {
    const size = profiledSize(c, profile.values);
    const active = placing && !!tmpl && tileKey(tmpl) === tileKey(c) && tmpl.category !== 'Мои модули';
    return (
      <button
        key={tileKey(c)}
        className={`lib-card ${tree ? 'lib-tile' : ''} ${active ? 'active' : ''}`}
        aria-pressed={active}
        onClick={() => {
          peek.stop();
          pick(c);
        }}
        {...(tree ? peek.handlers(c, where) : { title: `${c.name}: ${c.width}×${size.depth}×${size.height} мм` })}
      >
        <CatalogThumb f={thumbItem(c, profile)} cacheKey={tileKey(c)} />
        <span className="lib-card-text">
          <span className="lib-card-name">{softHyphens(c.name)}</span>
          <small className="muted">{[where, cardNote(c, size, withCat, tree)].filter(Boolean).join(' · ')}</small>
        </span>
        {active && (
          <span className="lib-tile-check" aria-hidden="true">
            ✓
          </span>
        )}
      </button>
    );
  };
  const myBtn = (m: MyModule) => {
    const active = placing && tmpl?.name === m.name && tmpl?.category === 'Мои модули';
    return (
      <div key={m.id} className="my-mod">
        <button className={`lib-card ${active ? 'active' : ''}`} aria-pressed={active} onClick={() => placeMyModule(m)}>
          <CatalogThumb f={myThumbItem(m, profile)} cacheKey={`my:${m.id}`} />
          <span className="lib-card-text">
            <span className="lib-card-name">{m.name}</span>
            <small className="muted">
              {Math.round(m.width)} × {Math.round(m.depth)} × {Math.round(m.height)} мм · {MODULE_KIND_NAMES[moduleKind(m.parts, m.group?.length)].toLowerCase()}
              {m.group ? `, ${m.group.length} предм.` : ''}
            </small>
          </span>
        </button>
        {applyTo && m.cabinet && !m.group && (
          <button className="ct-lock" title={`Применить к выбранному шкафу — выбор частей`} aria-label={`Применить «${m.name}» к выбранному`} onClick={() => applyMyModule(m, applyTo)}>
            ⇢
          </button>
        )}
        <button className="ct-lock" title="Удалить из «Моих модулей»" aria-label={`Удалить «${m.name}» из «Моих модулей»`} onClick={() => deleteMyModule(m.id)}>
          <Icon name="close" size={16} />
        </button>
      </div>
    );
  };
  const myList = (list: MyModule[]) => (
    <div className="lib-items">
      {list.length === 0 && <p className="muted small">Пусто. Выберите шкаф на плане → «☆ В Мои модули» внизу панели. Здесь — все свои модули, не только кухонные.</p>}
      {list.map(myBtn)}
      <div className="segmented">
        <button onClick={() => void exportMyModules()} disabled={!myModules.length} title="Сохранить все свои модули в файл — перенести в другой браузер или на другой компьютер">
          Сохранить в файл…
        </button>
        <button onClick={() => void importMyModules()} title="Добавить модули из файла (с проверкой; одинаковые названия — спросит)">
          Загрузить из файла…
        </button>
      </div>
    </div>
  );
  const kitchenBody = (id: 'build' | 'ct') => {
    if (id === 'build')
      return (
        <div className="lib-build-cta">
          <button className="wide primary" onClick={startKitchenBuild} title="Мастер с вопросами: прямая, Г- или П-образная кухня по выбранным стенам — несколько проверенных вариантов на выбор">
            <Icon name="kitchen" size={18} /> Собрать кухню…
          </button>
          <MyKitchenFurniture />
        </div>
      );
    if (id === 'ct')
      return (
        <div className="lib-items ct-make">
          <LengthField label="Свес спереди" value={overhang} unit={unit} min={0} onCommit={(ctOverhang) => useEditor.setState({ ctOverhang })} />
          <button onClick={() => countertopFromModules(overhang)} title="Контур по нижним модулям (выбранным или всем) со свесом; у шкафов с отступом от стены — до стены; дальше не зависит от шкафов">
            ▭ По нижним модулям
          </button>
          <button
            aria-pressed={!!(tool === 'countertop')}
            className={tool === 'countertop' ? 'active' : ''}
            onClick={() => switchTool('countertop')}
            title="Обвести контур кликами: прямая, Г, П или любая форма"
          >
            ✎ Нарисовать контур
          </button>
        </div>
      );
    return null;
  };
  const needle = q.trim().toLowerCase();
  const foundMy = needle ? myModules.filter((m) => matchesQuery(needle, [m.name, 'мои модули'])) : [];
  // узлы-инструменты дерева (ТЗ v2 §6: инструменты отдельно от объектов)
  const toolBody = (t: CatalogTool): ReactNode =>
    t === 'kitchen.build' ? (
      kitchenBody('build')
    ) : t === 'kitchen.countertop' ? (
      kitchenBody('ct')
    ) : (
      <div className="lib-sub">
        {myModules.length > 4 && <input className="lib-search" type="search" placeholder="Найти в моих модулях" aria-label="Поиск в моих модулях" value={mq} onChange={(e) => setMq(e.target.value)} />}
        {myList([...myModules].filter((m) => !mq.trim() || matchesQuery(mq.trim(), [m.name, String(Math.round(m.width))])).sort((x, y) => x.name.localeCompare(y.name, 'ru')))}
      </div>
    );
  return (
    <div className="library">
      <input
        className="lib-search"
        type="search"
        placeholder="Поиск: пенал, мойка, 600"
        title="Название, синоним или ширина в мм"
        aria-label="Поиск мебели"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      {foundMy.length > 0 && <div className="lib-items">{foundMy.map(myBtn)}</div>}
      <CatalogPages
        query={q}
        card={(c, where) => card(c, false, true, where)}
        pick={pick}
        toolBody={toolBody}
        kitchenBar={<KitchenBar />}
        thumb={(c) => <CatalogThumb f={thumbItem(c, profile)} cacheKey={tileKey(c)} className="sec-thumb" />}
      />
      {peek.state && <LibPeek {...peek.state} profile={profile} />}
    </div>
  );
}

/** Мастер кухни; где каталог закрывает план (телефон, планшет) — каталог убирается. */
function startKitchenBuild(): void {
  openKitchenBuild();
  if (catalogCovers()) useEditor.setState({ catalog: null, ...(isPhone() ? { sheet: 'half' as const } : {}) });
}

/**
 * Строка кухни над модулями (одна на раздел «Кухня», липнет к верху при прокрутке): профиль размеров новых модулей,
 * как ставить (по одному / в ряд от угла), «⚙» — значения профиля.
 */
function KitchenBar() {
  const st = useEditor((s) => s.project.settings);
  const prof = resolveProfile(st.kitchenProfile, st.customProfile);
  const place = useEditor((s) => s.kitchenPlace);
  const [open, setOpen] = useState(false);
  return (
    <div className="kitchen-bar" data-tour="profile">
      <div className="kitchen-bar-row">
        <label className="kb-field" title="Профиль размеров новых модулей. Уже размещённые не изменятся — для них «Размеры по профилю…» в панели шкафа">
          <span>Профиль</span>
          <select value={prof.id} aria-label="Профиль размеров новых модулей" onChange={(e) => setKitchenProfile(e.target.value as ProfileId)}>
            {PROFILE_IDS.map((id) => (
              <option key={id} value={id}>
                {PROFILE_NAMES[id]}
              </option>
            ))}
          </select>
        </label>
        <label className="kb-field" title="По одному — клик в любое место. В ряд от угла — клик по стене у угла, дальше каждый клик добавляет модуль вплотную">
          <span>Ставить</span>
          <select value={place === 'run' ? 'run' : 'single'} aria-label="Как ставить кухонные модули" onChange={(e) => setKitchenPlace(e.target.value as 'single' | 'run')}>
            <option value="single">По одному</option>
            <option value="run">В ряд от угла</option>
          </select>
        </label>
        <button
          className={`icon-btn ui-icon-button kb-gear ${open ? 'active' : ''}`}
          aria-expanded={open}
          aria-label="Значения профиля размеров"
          title="Значения профиля: высоты, глубины, столешница, отступ от стены"
          onClick={() => setOpen(!open)}
        >
          <Icon name="settings" size={16} />
        </button>
      </div>
      {open && <ProfilePicker bare />}
    </div>
  );
}

/** Предмет для маленькой схемы карточки (размеры — по активному профилю), кэш по типу и профилю. */
const thumbItems = new Map<string, FurnitureItem>();
function thumbItem(c: CatalogItem, profile: ResolvedProfile): FurnitureItem {
  const key = `${tileKey(c)}:${c.width}x${c.depth}x${c.height}:${profile.id}:${JSON.stringify(profile.values)}`;
  let f = thumbItems.get(key);
  if (!f) {
    f = furnitureFromCatalog(c, { x: 0, y: 0 }, 0, profile);
    thumbItems.set(key, f);
  }
  return f;
}

/** Предмет для схемы своего модуля: сохранённые размеры и конструкция (нет такого типа в каталоге — без схемы). */
function myThumbItem(m: MyModule, profile: ResolvedProfile): FurnitureItem | null {
  const c = CATALOG.find((x) => x.type === m.type);
  if (!c) return null;
  return { ...thumbItem(c, profile), width: m.width, depth: m.depth, height: m.height, ...(m.cabinet ? { cabinet: m.cabinet } : {}) };
}

interface PeekState {
  c: CatalogItem;
  where?: string;
  x: number;
  y: number;
}

/**
 * Подсказка при наведении на плитку (12.12.2026): через 350 мс рядом с каталогом — крупная схема, полное название, размеры.
 * Только мышь (на телефоне и планшете нет наведения); уходит при уходе с плитки, щелчке и прокрутке.
 */
function usePeek() {
  const [state, setState] = useState<PeekState | null>(null);
  const timer = useRef<number | null>(null);
  const stop = () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
    setState(null);
  };
  useEffect(() => {
    const off = () => stop();
    window.addEventListener('scroll', off, true);
    return () => {
      window.removeEventListener('scroll', off, true);
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, []);
  const canHover = () => typeof window !== 'undefined' && !!window.matchMedia?.('(hover: hover) and (pointer: fine)').matches;
  const handlers = (c: CatalogItem, where?: string) => ({
    onMouseEnter: (e: React.MouseEvent<HTMLElement>) => {
      if (!canHover()) return;
      const el = e.currentTarget;
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        const r = el.getBoundingClientRect();
        const cat = (el.closest('.catalog') ?? el).getBoundingClientRect();
        const W = 240;
        const x = cat.right + 8 + W <= window.innerWidth ? cat.right + 8 : Math.max(8, cat.left - W - 8);
        const y = Math.max(8, Math.min(r.top - 20, window.innerHeight - 300));
        setState({ c, where, x, y });
      }, 350);
    },
    onMouseLeave: stop,
  });
  return { state, stop, handlers };
}

function LibPeek({ c, where, x, y, profile }: PeekState & { profile: ResolvedProfile }) {
  const size = profiledSize(c, profile.values);
  const presets = presetsFor(c.type).length;
  return createPortal(
    <div className="lib-peek" style={{ left: x, top: y }} role="tooltip">
      <CatalogThumb f={thumbItem(c, profile)} cacheKey={tileKey(c)} />
      <div className="lib-peek-name">{c.name}</div>
      <div className="small lib-peek-size">
        Ш × Г × В: {c.width} × {size.depth} × {size.height} мм{c.elevation ? ` · от пола ${c.elevation} мм` : ''}
      </div>
      {where && <div className="small muted">{where}</div>}
      <div className="lib-peek-hint">Щёлкните плитку — поставить на план{presets > 1 ? ' · «Готовые» — под плиткой' : ''}</div>
    </div>,
    document.body,
  );
}
