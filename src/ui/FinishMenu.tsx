// Боковое меню «Отделки» (30.11.2026): разделы с иконками Lucide — Выбор, Цвет, Шаблоны, Стили (15.12.2026), Материалы, Пол, Стены, Потолок,
// Зоны отделки, Раскладка, Смета. Разделы — каталоги рядом с полосой (как в «Проектировании»); «Смета» открывает окно сметы.
// Здесь только интерфейс: данные и правки — те же команды (brushActions, wallCeilingActions, floorActions), что и в панели справа.
import { useEffect, useMemo, useState, type ComponentType, type ReactNode } from 'react';
import {
  BrickWall,
  Calculator,
  FileDown,
  FileUp,
  Grid2X2,
  Hand,
  Layers,
  LayoutGrid,
  MousePointer2,
  PaintRoller,
  Paintbrush,
  Palette,
  Pipette,
  Plus,
  Ruler,
  Scan,
  Sofa,
  SquareDashed,
  SquareMousePointer,
  SwatchBook,
  X,
  type LucideProps,
} from 'lucide-react';
import { applyLookAt, askDeleteRollerTemplate, exportRoller, importRoller, lookTarget, rememberColor, saveCabinetTemplate, saveLookTemplate, startPipette, startRoller, startWithLook, stopBrush, templateInfo } from '../commands/brushActions';
import { roomWallFinishes } from '../commands/wallCeilingActions';
import { swatchStyle } from './MatTiles';
import { MarkedRoomsBlock, setMarked, toggleMarked } from './FinishMulti';
import { setFloorLayout } from '../commands/floorActions';
import { getDerived, type NamedRoom } from '../geometry/derived';
import { areaRoom } from '../geometry/finish/floorFinish';
import { floorLayoutOf, LAYOUT_PATTERNS } from '../geometry/finish/floorLayout';
import { regionName } from '../geometry/finish/wallFinish';
import type { RollerTemplate } from '../io/rollerTemplates';
import { cabinetOf } from '../model/cabinet';
import { getActiveVariant } from '../model/factory';
import { getMaterial } from '../model/finishCatalog';
import { MATERIAL_GROUPS, MATERIALS, materialDef } from '../model/materials';
import type { Id, Variant } from '../model/types';
import { materialSwatch } from '../render/textures';
import { flash, setSelection, useEditor, type CatalogId, type ToolId } from '../store/editor';
import { loadPrefs, savePrefs } from '../store/uiPrefs';
import { StarButton, useFavs } from './favs';
import { switchTool } from '../tools';
import { FinishCatalog } from './FinishPanels';
import { matches } from './help';
import { finishZoneRows, SURFACE_NAMES, type FinishZoneRow, type ZoneSurface } from './finishZones';
import { ObjectTree } from './ObjectTree';
import { StylesCatalog } from './StylesCatalog';
import { openElevation, setViewMode } from './workspace';
import { catalogCovers, isPhone } from './sheet';

type Icon = ComponentType<LucideProps>;

export interface FinishMenuItem {
  id: string;
  icon: Icon;
  label: string;
  description: string;
  /** Каталог раздела; нет — у раздела действие (смета). */
  catalog?: CatalogId;
  action?: () => void;
  /** Подпись в узкой полосе слева, если полная не помещается в одну строку. */
  short?: string;
}

export const FINISH_MENU: FinishMenuItem[] = [
  { id: 'select', icon: MousePointer2, label: 'Выбор', description: 'Выбор объекта, поверхности, множественный выбор, рука, рулетка', catalog: 'select' },
  { id: 'color', icon: Palette, label: 'Цвет', description: 'Палитра, пользовательские цвета, пипетка', catalog: 'fcolor' },
  { id: 'templates', icon: PaintRoller, label: 'Шаблоны', description: 'Валик, шаблоны поверхностей и объектов', catalog: 'froller' },
  { id: 'styles', icon: Sofa, label: 'Стили', description: 'Стили интерьера: пол, стены, потолок и мебель одним набором', catalog: 'fstyle' },
  { id: 'materials', icon: SwatchBook, label: 'Материалы', description: 'Библиотека материалов, текстуры, избранное', catalog: 'finish' },
  { id: 'floor', icon: Grid2X2, label: 'Пол', description: 'Покрытия, раскладка, плинтусы, пороги', catalog: 'ffloor' },
  { id: 'walls', icon: BrickWall, label: 'Стены', description: 'Краска, обои, плитка, панели, фартук', catalog: 'fwalls' },
  { id: 'ceiling', icon: Layers, label: 'Потолок', description: 'Покрытия, уровни, декоративные элементы', catalog: 'fceiling' },
  { id: 'zones', icon: Scan, label: 'Зоны отделки', short: 'Зоны', description: 'Создание и редактирование зон', catalog: 'fzones' },
  { id: 'layout', icon: LayoutGrid, label: 'Раскладка', description: 'Направление, смещение, швы, подрезка', catalog: 'flayout' },
  { id: 'estimate', icon: Calculator, label: 'Смета', description: 'Количество материалов, цены, стоимость', action: () => useEditor.setState({ estimateOpen: true }) },
];

/** Иконка Lucide в полосе и каталоге: один размер и толщина линии. */
export const LIcon = ({ icon: I, size = 20 }: { icon: Icon; size?: number }) => <I size={size} strokeWidth={1.75} aria-hidden focusable={false} />;

/** Каталог раздела «Отделки» по id (select — свой список инструментов). */
export function FinishMenuCatalog({ id, pinned, close }: { id: CatalogId; pinned: boolean; close: () => void }): ReactNode {
  switch (id) {
    case 'select':
      return <SelectCatalog pinned={pinned} close={close} />;
    case 'fcolor':
      return <ColorCatalog />;
    case 'froller':
      return <TemplatesCatalog />;
    case 'fstyle':
      return <StylesCatalog />;
    case 'finish':
      return <MaterialsCatalog />;
    case 'ffloor':
      return <SurfaceCatalog kind="floor" />;
    case 'fwalls':
      return <SurfaceCatalog kind="walls" />;
    case 'fceiling':
      return <SurfaceCatalog kind="ceiling" />;
    case 'fzones':
      return <ZonesCatalog />;
    case 'flayout':
      return <LayoutCatalog />;
    default:
      return null;
  }
}

// ───────────── общее ─────────────

function ToolRow({ id, icon, label, hint, hotkey, onDone }: { id: ToolId; icon: Icon; label: string; hint: string; hotkey?: string; onDone?: () => void }) {
  const cur = useEditor((s) => s.tool);
  return (
    <button
      data-item={id}
      aria-pressed={cur === id}
      className={`cat-tool ${cur === id ? 'active' : ''}`}
      onClick={() => {
        switchTool(id);
        onDone?.();
      }}
    >
      <span className="tp-icon">
        <LIcon icon={icon} size={18} />
      </span>
      <span className="cat-tool-text">
        <b>
          {label}
          {hotkey && <kbd>{hotkey}</kbd>}
        </b>
        <small>{hint}</small>
      </span>
    </button>
  );
}

function ActionRow({ icon, label, hint, onClick, active, disabled }: { icon: Icon; label: string; hint: string; onClick: () => void; active?: boolean; disabled?: boolean }) {
  return (
    <button aria-pressed={!!active} className={`cat-tool ${active ? 'active' : ''}`} onClick={onClick} disabled={disabled}>
      <span className="tp-icon">
        <LIcon icon={icon} size={18} />
      </span>
      <span className="cat-tool-text">
        <b>{label}</b>
        <small>{hint}</small>
      </span>
    </button>
  );
}

const Title = ({ children }: { children: ReactNode }) => <div className="block-title">{children}</div>;

/** Каталог поверх плана (планшет, телефон) — после выбора в нём свернуть, чтобы была видна панель свойств. */
function revealPanel() {
  if (catalogCovers()) useEditor.setState({ catalog: null, ...(isPhone() ? { sheet: 'half' as const, panelOpen: true } : {}) });
}

/** Выбрать стену (и сторону) — отделка в панели справа. */
function openWall(wallId: Id, side: 'min' | 'max') {
  useEditor.setState({ wallSide: { wallId, side }, panelCollapsed: false });
  setSelection({ kind: 'walls', ids: [wallId] });
  revealPanel();
}

/** Выбрать комнату и раскрыть её раздел (Пол / Стены / Потолок). */
function openRoom(room: NamedRoom, section: 'floor' | 'walls' | 'ceiling', floorFocus?: Id, floorOpen: string | null = null) {
  if (useEditor.getState().viewMode === 'elevation') setViewMode('2d');
  useEditor.setState({ selection: { kind: 'room', point: room.labelPoint }, finishSection: section, panelCollapsed: false, floorOpen, ...(floorFocus ? { floorFocus } : {}) });
  revealPanel();
}

const useVariant = () => getActiveVariant(useEditor((s) => s.project));
const m2 = (mm2: number) => `${(mm2 / 1e6).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} м²`;

// ───────────── Выбор ─────────────

function SelectCatalog({ pinned, close }: { pinned: boolean; close: () => void }) {
  const done = () => !pinned && close();
  return (
    <div className="cat-tools">
      <ToolRow id="select" icon={MousePointer2} label="Выбор объекта" hint="Клик — выбрать объект; Shift — добавить. Форма и положение — в «Проектировании»" hotkey="V" onDone={done} />
      <ToolRow id="surface" icon={SquareMousePointer} label="Выбор поверхности" hint="Сторона стены, пол комнаты; Shift — потолок" onDone={done} />
      <ToolRow id="marquee" icon={SquareDashed} label="Множественный выбор" hint="Рамкой: мебель или стены; Shift — добавить" onDone={done} />
      <ToolRow id="pan" icon={Hand} label="Рука" hint="Двигать план; также пробел или правая кнопка мыши" hotkey="H" onDone={done} />
      <ToolRow id="measure" icon={Ruler} label="Рулетка" hint="Два клика — расстояние между точками" hotkey="M" onDone={done} />
      <ObjectTree />
    </div>
  );
}

// ───────────── Цвет ─────────────

/** Палитра: нейтральные, тёплые, холодные, природные, насыщенные. */
export const PALETTE: { name: string; colors: string[] }[] = [
  { name: 'Белые и серые', colors: ['#ffffff', '#f4f3ef', '#e9e7e1', '#d6d5d1', '#b8b9b8', '#8f9295', '#5f6367', '#3a3d41'] },
  { name: 'Тёплые', colors: ['#f3ead9', '#e8d8bd', '#d9c09a', '#c4a27a', '#a77f5a', '#87603f', '#e7c9b5', '#c98f72'] },
  { name: 'Холодные', colors: ['#e3ecf2', '#c6d7e3', '#9fb9cf', '#6d8fae', '#3f5f80', '#26384d', '#dfe9e6', '#a9c4bd'] },
  { name: 'Природные', colors: ['#e5ead8', '#c8d2b0', '#a0ae95', '#7d8f6a', '#56664a', '#d7c7a2', '#b99a6b', '#7a5c3e'] },
  { name: 'Акценты', colors: ['#f2d16b', '#e9a23b', '#d9663f', '#b8423c', '#8e3b5c', '#5c4a8a', '#2f6f8f', '#2f7d5b'] },
];

function useColors() {
  const rev = useEditor((s) => s.myColorsRev ?? 0);
  const [, force] = useState(0);
  const mine = useMemo(() => loadPrefs().myColors ?? [], [rev]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = (next: string[]) => {
    savePrefs({ myColors: next });
    useEditor.setState({ myColorsRev: rev + 1 });
    force((x) => x + 1);
  };
  return { mine, add: (c: string) => rememberColor(c), remove: (c: string) => save(mine.filter((x) => x !== c)) };
}

/** «Цвет» (разбор «Отделки», этап 3): щелчок по образцу только выбирает цвет; дальше — «Нанести на …» (цель названа) или «Включить кисть».
 *  Пипетка показывает, откуда взят цвет, и кладёт его в «Мои цвета». Во время нанесения над планом — строка BrushStrip. */
function ColorCatalog() {
  const brush = useEditor((s) => s.brush);
  const sel = useEditor((s) => s.selection);
  const wallSide = useEditor((s) => s.wallSide);
  useEditor((s) => s.project);
  const taken = brush?.kind === 'pipette' ? brush.look?.color : undefined;
  const [cur, setCur] = useState<string>(() => taken || '#e9e7e1');
  const [source, setSource] = useState<string | null>(null);
  useEffect(() => {
    if (taken) {
      setCur(taken);
      if (brush?.kind === 'pipette' && brush.source) setSource(brush.source);
    }
  }, [taken, brush]);
  const { mine, add, remove } = useColors();
  const painting = brush?.kind === 'pipette' && !!brush.look;
  const side = sel.kind === 'walls' && wallSide?.wallId === sel.ids[0] ? wallSide.side : undefined;
  const target = lookTarget(sel, side);
  const pick = (c: string, from: string | null) => {
    setCur(c);
    setSource(from);
    // кисть уже включена — дальше кладёт новый цвет
    if (painting) startWithLook({ color: c }, c, from ?? undefined);
  };
  const onSelected = () => {
    const r = applyLookAt(sel, { color: cur }, side);
    flash(r.ok ? `✓ ${r.text}` : r.text);
  };
  const swatch = (c: string, own?: boolean) => (
    <span key={c} className="color-cell">
      <button
        className={`color-swatch ${cur.toLowerCase() === c.toLowerCase() ? 'active' : ''}`}
        style={{ background: c }}
        onClick={() => pick(c, own ? 'из «Моих цветов»' : null)}
        title={`${c} — выбрать`}
        aria-label={`Цвет ${c}`}
        aria-pressed={cur.toLowerCase() === c.toLowerCase()}
      />
      {own && (
        <button className="color-del" onClick={() => remove(c)} title="Убрать из «Моих цветов»" aria-label={`Убрать ${c}`}>
          <X size={10} strokeWidth={2.5} aria-hidden />
        </button>
      )}
    </span>
  );
  return (
    <div className="fin-menu">
      <div className="color-current">
        <span className="color-big" style={{ background: cur }} aria-hidden />
        <div className="color-current-text">
          <label className="color-hex">
            <input type="color" value={cur} onChange={(e) => pick(e.target.value, 'свой цвет')} aria-label="Свой цвет" title="Свой цвет" />
            <code>{cur.toUpperCase()}</code>
          </label>
          <span className="muted small">{source ? `Взят ${source}` : 'Выберите цвет ниже или пипеткой'}</span>
        </div>
      </div>
      <button className="primary wide" disabled={!target} onClick={onSelected} title={target ? undefined : 'Выберите на плане стену, шкаф, деталь, столешницу или дверь'}>
        {target ? `Нанести на ${target}` : 'Нанести на выбранное — выберите объект'}
      </button>
      <div className="pair-buttons">
        <button className={painting ? 'active' : ''} aria-pressed={painting} onClick={() => (painting ? stopBrush() : startWithLook({ color: cur }, cur, source ?? undefined))} title="Класть цвет щелчками по объектам подряд (Esc / правая кнопка мыши — закончить)">
          <LIcon icon={Paintbrush} size={16} /> {painting ? 'Остановить кисть' : 'Включить кисть'}
        </button>
        <button
          className={brush?.kind === 'pipette' && !brush.look ? 'active' : ''}
          aria-pressed={brush?.kind === 'pipette' && !brush.look}
          onClick={() => (brush?.kind === 'pipette' && !brush.look ? stopBrush() : startPipette())}
          title="Щёлкните стену, шкаф, столешницу — цвет станет текущим и попадёт в «Мои цвета»"
        >
          <LIcon icon={Pipette} size={16} /> Пипетка
        </button>
      </div>
      <p className="muted small">Стене цвет ложится на основную отделку стороны (нет отделки — краска этого цвета). Пол и потолок — материалом в их разделах.</p>
      <Title>Мои цвета</Title>
      <div className="color-grid">
        {mine.map((c) => swatch(c, true))}
        <button className="color-swatch color-add" onClick={() => add(cur)} title={`Сохранить ${cur} в «Мои цвета»`} aria-label="Добавить текущий цвет в «Мои цвета»">
          <Plus size={14} aria-hidden />
        </button>
      </div>
      {!mine.length && <p className="muted small">Пусто. «＋» сохраняет текущий цвет, пипетка — взятый (помнится в этом браузере).</p>}
      <Title>Палитра</Title>
      {PALETTE.map((g) => (
        <div key={g.name} className="color-grid" aria-label={g.name}>
          {g.colors.map((c) => swatch(c))}
        </div>
      ))}
    </div>
  );
}

// ───────────── Шаблоны ─────────────

const tplLook = (t: RollerTemplate) => (t.kind === 'look' ? t.look : { material: t.cabinet.facadeMaterial, color: t.cabinet.facadeColor });

function TplSwatch({ color, material }: { color?: string; material?: string }) {
  const sw = material ? materialSwatch(material) : undefined;
  return <span className="mat-swatch mini" style={{ backgroundColor: color ?? materialDef(material)?.color ?? '#ccc', backgroundImage: sw ? `url(${sw})` : undefined }} aria-hidden />;
}

/** «Шаблоны» (разбор «Отделки», этап 3): два вида — отделка поверхности и отделка шкафа; щелчок по карточке показывает состав и цели,
 *  «Начать нанесение» включает валик; удаление — с вопросом по имени. */
function TemplatesCatalog() {
  const list = useEditor((s) => s.rollerTemplates);
  const brush = useEditor((s) => s.brush);
  const sel = useEditor((s) => s.selection);
  const v = useVariant();
  const [picked, setPicked] = useState<string | null>(null);
  const looks = list.filter((t) => t.kind === 'look');
  const cabs = list.filter((t) => t.kind === 'cabinet');
  const cab = sel.kind === 'furniture' && sel.ids.length === 1 && v.furniture[sel.ids[0]] && cabinetOf(v.furniture[sel.ids[0]]) ? sel.ids[0] : null;
  const on = (t: RollerTemplate) => brush?.kind === 'roller' && brush.template.id === t.id;
  const row = (t: RollerTemplate) => {
    const open = picked === t.id;
    const info = templateInfo(t);
    return (
      <div key={t.id} className={`tpl-card ${open ? 'open' : ''} ${on(t) ? 'active' : ''}`}>
        <button className="tpl-head" onClick={() => setPicked(open ? null : t.id)} aria-expanded={open}>
          <TplSwatch {...tplLook(t)} />
          <span className="tpl-name">{t.name}</span>
          {on(t) && <span className="badge">наносится</span>}
        </button>
        {open && (
          <div className="tpl-body">
            <ul className="tpl-parts">
              {info.parts.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
            <p className="muted small">Куда: {info.targets}</p>
            <div className="pair-buttons">
              <button className={on(t) ? 'active' : 'primary'} aria-pressed={on(t)} onClick={() => (on(t) ? stopBrush() : startRoller(t))}>
                {on(t) ? 'Остановить' : 'Начать нанесение'}
              </button>
              <button className="danger" onClick={() => askDeleteRollerTemplate(t.id)}>
                Удалить…
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };
  return (
    <div className="fin-menu">
      <p className="muted small">Щёлкните шаблон — увидите состав; «Начать нанесение» — и щёлкайте по объектам (Esc / правая кнопка мыши — закончить).</p>
      <Title>Отделка поверхности</Title>
      {looks.length ? looks.map(row) : <p className="muted small">Нет. Возьмите цвет в «Цвете» или пипеткой и нажмите «В шаблон» в строке нанесения.</p>}
      <Title>Отделка шкафа</Title>
      {cabs.length ? cabs.map(row) : <p className="muted small">Нет. Выберите шкаф и сохраните его отделку кнопкой ниже.</p>}
      <Title>Сохранить</Title>
      <div className="cat-tools">
        <ActionRow
          icon={Plus}
          label="Отделку шкафа — в шаблон"
          hint={cab ? `Из «${v.furniture[cab].name}»: корпус, фасады, ручки, детали` : 'Выберите один шкаф на плане'}
          disabled={!cab}
          onClick={() => cab && saveCabinetTemplate(cab)}
        />
        <ActionRow
          icon={Plus}
          label="Текущий цвет — в шаблон"
          hint={brush?.kind === 'pipette' && brush.look ? `Сохранить «${brush.label ?? 'цвет'}»` : 'Сначала возьмите цвет: «Цвет» или пипетка'}
          disabled={!(brush?.kind === 'pipette' && brush.look)}
          onClick={() => brush?.kind === 'pipette' && brush.look && saveLookTemplate(brush.look, brush.look.color ?? 'Цвет')}
        />
        <ActionRow icon={FileDown} label="Сохранить в файл…" hint={`Все шаблоны (${list.length}) — перенести в другой браузер`} disabled={!list.length} onClick={() => void exportRoller()} />
        <ActionRow icon={FileUp} label="Загрузить из файла…" hint="Покажу добавленные и пропущенные" onClick={() => void importRoller()} />
      </div>
    </div>
  );
}

// ───────────── Материалы ─────────────

type MatTab = 'library' | 'textures';
type MatSource = 'all' | 'std' | 'project' | 'mine' | 'fav';
const LIB_CATS: { id: 'floor' | 'wall' | 'ceiling' | 'layer'; label: string }[] = [
  { id: 'floor', label: 'Пол' },
  { id: 'wall', label: 'Стены' },
  { id: 'ceiling', label: 'Потолок' },
  { id: 'layer', label: 'Слои, погонаж' },
];
const LIB_SOURCES: { id: MatSource; label: string }[] = [
  { id: 'all', label: 'Все' },
  { id: 'std', label: 'Стандартные' },
  { id: 'project', label: 'Свои в проекте' },
  { id: 'mine', label: 'Мои материалы' },
  { id: 'fav', label: '★ Избранное' },
];

/** «Материалы» (разбор «Отделки», этап 2): вкладки «Библиотека / Текстуры», сразу под ними поиск, затем «Категория ▾» и «Источник ▾». */
export function MaterialsCatalog() {
  const [tab, setTab] = useState<MatTab>('library');
  const [q, setQ] = useState('');
  const [src, setSrc] = useState<MatSource>('all');
  const [tex, setTex] = useState('all');
  const cat = useEditor((s) => s.finishTab);
  const sources = tab === 'library' ? LIB_SOURCES : LIB_SOURCES.filter((x) => x.id === 'all' || x.id === 'fav');
  return (
    <div className="fin-menu">
      <div className="segmented eng-tabs" role="tablist">
        {(['library', 'textures'] as const).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            className={tab === t ? 'active' : ''}
            onClick={() => {
              setTab(t);
              if (t === 'textures' && src !== 'all' && src !== 'fav') setSrc('all');
            }}
          >
            {t === 'library' ? 'Библиотека' : 'Текстуры'}
          </button>
        ))}
      </div>
      <input className="help-search" type="search" placeholder="Найти материал…" aria-label="Найти материал" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="filter-row">
        <label className="field">
          <span className="field-label">Категория</span>
          {tab === 'library' ? (
            <select value={cat} onChange={(e) => useEditor.setState({ finishTab: e.target.value as typeof cat })} disabled={!!q || src === 'mine'}>
              {LIB_CATS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          ) : (
            <select value={tex} onChange={(e) => setTex(e.target.value)}>
              {TEX_FILTERS.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.label}
                </option>
              ))}
            </select>
          )}
        </label>
        <label className="field">
          <span className="field-label">Источник</span>
          <select value={src} onChange={(e) => setSrc(e.target.value as MatSource)}>
            {sources.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {tab === 'library' ? <FinishCatalog q={q} source={src} /> : <Textures q={q} flt={tex} fav={src === 'fav'} />}
    </div>
  );
}

/** Декоры с рисунком (дерево, камень, бетон…) и однотонные — для мебели, столешниц, дверей: клик — наносить кликами. */
/** Фильтр декоров (ТЗ v2 §12): категория → группы материалов. */
const TEX_FILTERS: { id: string; label: string; groups: string[] | null }[] = [
  { id: 'all', label: 'Все', groups: null },
  { id: 'wood', label: 'Дерево', groups: ['Дерево'] },
  { id: 'stone', label: 'Камень', groups: ['Камень', 'Керамика'] },
  { id: 'concrete', label: 'Бетон', groups: ['Бетон'] },
  { id: 'plain', label: 'Однотонные', groups: ['Однотонные', 'Пластик'] },
  { id: 'metal', label: 'Металл', groups: ['Металл'] },
  { id: 'glass', label: 'Стекло и зеркало', groups: ['Стекло', 'Зеркало'] },
  { id: 'textile', label: 'Текстиль', groups: ['Ткань', 'Кожа'] },
];

function Textures({ q, flt, fav: onlyFav }: { q: string; flt: string; fav: boolean }) {
  const { fav, toggle } = useFavs();
  const brush = useEditor((s) => s.brush);
  const groups = TEX_FILTERS.find((x) => x.id === flt)?.groups;
  const shown = (g: string) => MATERIALS.filter((m) => m.group === g && (!onlyFav || fav.includes(m.id)) && (!q || matches(q, m.name, m.group)));
  const list = MATERIAL_GROUPS.filter((g) => (!groups || groups.includes(g)) && shown(g).length > 0);
  return (
    <div>
      <p className="muted small">Декоры мебели, столешниц и дверей. Щелчок по образцу — наносить кликами по объектам (Esc / правая кнопка мыши — закончить).</p>
      {!list.length && <p className="muted small">{onlyFav ? 'В избранном пусто — отмечайте ★ у образцов.' : 'Ничего не нашлось.'}</p>}
      {list.map((g) => (
        <div key={g}>
          <Title>{g}</Title>
          <div className="tex-grid">
            {shown(g).map((m) => {
              const on = brush?.kind === 'pipette' && brush.look?.material === m.id;
              return (
                <span key={m.id} className="tex-cell">
                  <button
                    className={`tex-swatch ${on ? 'active' : ''}`}
                    style={{ backgroundColor: m.color, backgroundImage: `url(${materialSwatch(m.id)})` }}
                    onClick={() => startWithLook({ material: m.id }, m.name)}
                    aria-pressed={on}
                    title={`${m.name}${m.finish === 'gloss' ? ' (глянец)' : ''} — наносить кликами`}
                  />
                  <small>{m.name}</small>
                  <StarButton on={fav.includes(m.id)} onClick={() => toggle(m.id)} name={m.name} />
                </span>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

// ───────────── Пол, стены, потолок ─────────────

const SURF = {
  floor: { section: 'floor', empty: 'покрытие не задано', hint: 'Слои, раскладка, участки, плинтус и пороги — справа, в свойствах комнаты.' },
  walls: { section: 'walls', empty: 'отделки нет', hint: 'Одну сторону — «Выбор поверхности»; фартук и участки — справа или в развёртке.' },
  ceiling: { section: 'ceiling', empty: 'не задан', hint: 'Высота, зоны и уровни, карниз и молдинг — справа, в свойствах комнаты.' },
} as const;

function roomSummary(v: Variant, project: Parameters<typeof getMaterial>[0], room: NamedRoom, kind: 'floor' | 'walls' | 'ceiling'): string | null {
  if (kind === 'floor') {
    const f = Object.values(v.finishes.floors).find((x) => x.target.kind === 'room' && x.target.labelId === room.labelId);
    return f ? (getMaterial(project, f.materialId)?.name ?? 'покрытие без материала') : null;
  }
  if (kind === 'walls') {
    const list = roomWallFinishes(room);
    if (!list.length) return null;
    const names = [...new Set(list.map((w) => getMaterial(project, w.materialId)?.name ?? '—'))];
    return names.slice(0, 2).join(', ') + (names.length > 2 ? ` и ещё ${names.length - 2}` : '');
  }
  const c = Object.values(v.finishes.ceilings).find((x) => x.labelId === room.labelId);
  if (!c) return null;
  const z = c.zones?.length ? ` · уровней ${c.zones.length + 1}` : '';
  return (getMaterial(project, c.materialId)?.name ?? 'потолок') + z;
}

function SurfaceCatalog({ kind }: { kind: 'floor' | 'walls' | 'ceiling' }) {
  const project = useEditor((s) => s.project);
  const sel = useEditor((s) => s.selection);
  const v = getActiveVariant(project);
  const rooms = getDerived(v).rooms.filter((r) => r.labelId);
  const info = SURF[kind];
  const selPoint = sel.kind === 'room' ? sel.point : null;
  // отмеченные комнаты — одна отделка на несколько комнат (11.12.2026)
  const checked = useEditor((s) => s.finishMarked);
  const toggle = toggleMarked;
  const setChecked = setMarked;
  const swatchOf = (r: NamedRoom) => {
    if (kind === 'floor') {
      const fl = Object.values(v.finishes.floors).find((x) => x.target.kind === 'room' && x.target.labelId === r.labelId);
      const m = getMaterial(project, fl?.materialId);
      if (m) return swatchStyle(m);
    } else if (kind === 'ceiling') {
      const c = Object.values(v.finishes.ceilings).find((x) => x.labelId === r.labelId);
      const m = getMaterial(project, c?.materialId);
      if (m) return swatchStyle(m, c?.color);
    } else {
      const w = roomWallFinishes(r).find((x) => x.region.kind === 'full');
      const m = getMaterial(project, w?.materialId);
      if (m) return swatchStyle(m, w?.color);
    }
    return { background: r.color };
  };
  return (
    <div className="fin-menu">
      <div className="cat-tools">
        {kind === 'floor' && <ToolRow id="floorArea" icon={Scan} label="Участок пола" hint="Обвести часть комнаты — своё покрытие" />}
        {kind === 'ceiling' && <ToolRow id="ceilingArea" icon={Scan} label="Зона потолка" hint="Обвести уровень или зону другой отделки" />}
        {kind === 'walls' && <ToolRow id="surface" icon={SquareMousePointer} label="Выбор поверхности" hint="Клик у грани стены — отделка этой стороны" />}
        {kind === 'walls' && (
          <ActionRow
            icon={BrickWall}
            label="Развёртка стен"
            hint="Стены комнаты в плоскости: области отделки мышью"
            onClick={() => {
              const s = useEditor.getState();
              if (s.selection.kind === 'walls') openElevation(s.selection.ids[0], s.wallSide?.wallId === s.selection.ids[0] ? s.wallSide.side : undefined);
              else setViewMode('elevation');
            }}
          />
        )}
      </div>
      <div className="title-row">
        <Title>Комнаты</Title>
        {rooms.length > 1 && (
          <button className="link-btn" onClick={() => setChecked(checked.length === rooms.length ? [] : rooms.map((r) => r.labelId!))}>
            {checked.length === rooms.length ? 'снять отметки' : 'отметить все'}
          </button>
        )}
      </div>
      {!rooms.length && <p className="muted small">Комнат пока нет — нарисуйте их в «Проектировании».</p>}
      {rooms.map((r) => {
        const sm = roomSummary(v, project, r, kind);
        const on = !!selPoint && selPoint.x === r.labelPoint.x && selPoint.y === r.labelPoint.y;
        const isChecked = checked.includes(r.labelId!);
        return (
          <div key={r.key} className={`mat-item room-row ${on ? 'active' : ''}`}>
            <input
              type="checkbox"
              className="room-check"
              checked={isChecked}
              onChange={() => toggle(r.labelId!)}
              aria-label={`Отметить «${r.displayName}» — одна отделка на несколько комнат`}
              title="Отметить — одна отделка на несколько комнат"
            />
            <button
              aria-pressed={on}
              className="room-row-btn"
              onClick={(e) => (e.ctrlKey || e.metaKey || e.shiftKey ? toggle(r.labelId!) : openRoom(r, info.section))}
              title="Клик — свойства комнаты; Ctrl+клик — отметить"
            >
              <span className="mat-swatch" style={swatchOf(r)} />
              <span className="mat-text">
                <b>{r.displayName}</b>
                <small className={sm ? '' : 'muted'}>
                  {sm ?? info.empty} · {m2(r.area)}
                </small>
              </span>
            </button>
          </div>
        );
      })}
      {checked.length > 0 || selPoint ? (
        <MarkedRoomsBlock kind={kind} />
      ) : (
        <p className="muted small">Щёлкните комнату — ниже появятся материалы: щелчок по образцу — сразу на комнату. Несколько комнат сразу — отметьте галочками (или Ctrl+клик). {info.hint}</p>
      )}
    </div>
  );
}

// ───────────── Зоны отделки ─────────────

/** «Зоны отделки» (разбор «Отделки», этап 3): один список с фильтрами по комнате и поверхности; строка «Кухня · Фартук · 2,4 м²»
 *  открывает именно эту карточку справа (пол — покрытие участка, стена — область на стороне, потолок — зона) и подсвечивает её. */
function ZonesCatalog() {
  const project = useEditor((s) => s.project);
  const focus = useEditor((s) => s.finishFocus);
  const v = getActiveVariant(project);
  const d = getDerived(v);
  const rows = finishZoneRows(v);
  const [room, setRoom] = useState<string>('');
  const [surf, setSurf] = useState<'' | ZoneSurface>('');
  const shown = rows.filter((r) => (!room || r.roomKey === room) && (!surf || r.surface === surf));
  const regionTool = () => {
    const s = useEditor.getState();
    if (s.selection.kind === 'walls') openElevation(s.selection.ids[0], s.wallSide?.wallId === s.selection.ids[0] ? s.wallSide.side : undefined);
    else setViewMode('elevation');
    useEditor.setState({ elevDraw: { mode: 'region' } });
  };
  const open = (r: FinishZoneRow) => {
    useEditor.setState({ finishFocus: r.id });
    if (r.wall) return openWall(r.wall.wallId, r.wall.side);
    const nr = d.rooms.find((x) => x.key === r.roomKey);
    if (nr) openRoom(nr, r.surface, r.surface === 'floor' ? r.id : undefined);
  };
  return (
    <div className="fin-menu">
      <div className="cat-tools">
        <ToolRow id="floorArea" icon={Grid2X2} label="Участок пола" hint="Обвести часть комнаты — своё покрытие (плитка у входа, ковролин у кровати)" />
        <ToolRow id="ceilingArea" icon={Layers} label="Зона потолка" hint="Уровень ниже или другая отделка части потолка" />
        <ActionRow icon={BrickWall} label="Область стены" hint="На развёртке рамкой: фартук, акцент, панно" onClick={regionTool} />
      </div>
      <div className="filter-row">
        <label className="field">
          <span className="field-label">Комната</span>
          <select value={room} onChange={(e) => setRoom(e.target.value)}>
            <option value="">Все комнаты</option>
            {d.rooms
              .filter((r) => r.labelId)
              .map((r) => (
                <option key={r.key} value={r.key}>
                  {r.displayName}
                </option>
              ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Поверхность</span>
          <select value={surf} onChange={(e) => setSurf(e.target.value as '' | ZoneSurface)}>
            <option value="">Все</option>
            {(Object.keys(SURFACE_NAMES) as ZoneSurface[]).map((k) => (
              <option key={k} value={k}>
                {SURFACE_NAMES[k]}
              </option>
            ))}
          </select>
        </label>
      </div>
      {!rows.length && <p className="muted small">Зон пока нет. Участок пола, зона потолка или область стены — кнопками выше.</p>}
      {rows.length > 0 && !shown.length && <p className="muted small">Под этот фильтр ничего не подходит.</p>}
      {shown.map((r) => (
        <button key={r.id} className={`mat-item zone-row ${focus === r.id ? 'active' : ''}`} aria-pressed={focus === r.id} onClick={() => open(r)} title="Открыть карточку справа">
          <span className="mat-swatch" style={swatchStyle(getMaterial(project, r.materialId), r.color)} />
          <span className="mat-text">
            <b>
              {r.roomName} · {r.label}
            </b>
            <small>
              {SURFACE_NAMES[r.surface]} · {m2(r.area)} · {getMaterial(project, r.materialId)?.name ?? 'без материала'}
            </small>
          </span>
        </button>
      ))}
    </div>
  );
}

// ───────────── Раскладка ─────────────

function LayoutCatalog() {
  const project = useEditor((s) => s.project);
  const v = getActiveVariant(project);
  const d = getDerived(v);
  const floors = Object.values(v.finishes.floors)
    .map((f) => ({ f, info: floorLayoutOf(v, project, f.id) }))
    .filter((x) => x.info);
  const walls = Object.values(v.finishes.walls).filter((w) => w.layout);
  // покрытия без раскладки: причина и ближайшее действие
  const without = Object.values(v.finishes.floors).filter((f) => !floors.some((x) => x.f.id === f.id));
  const patName = (id: string) => LAYOUT_PATTERNS.find((p) => p.id === id)?.name ?? id;
  const roomFor = (f: (typeof floors)[number]['f']) => {
    const t = f.target;
    if (t.kind === 'room') return d.rooms.find((r) => r.labelId === t.labelId);
    if (t.kind === 'zone') return d.rooms.find((r) => r.zones.some((z) => z.labelId === t.labelId));
    return areaRoom(v, t.contour);
  };
  return (
    <div className="fin-menu">
      <p className="muted small">Направление рядов, смещение, швы и подрезка — у покрытия (клик по строке открывает его). Полотно через несколько комнат — там же, «Единое полотно».</p>
      <Title>Пол</Title>
      {!floors.length && <p className="muted small">Нет покрытий с раскладкой (ламинат, плитка, паркет…). Задайте покрытие в разделе «Пол».</p>}
      {floors.map(({ f, info }) => {
        const room = roomFor(f);
        const L = info!.spec;
        return (
          <button key={f.id} className="mat-item" disabled={!room} onClick={() => room && openRoom(room, 'floor', f.id, 'layout')}>
            <span className="mat-swatch" style={swatchStyle(getMaterial(project, f.materialId))} />
            <span className="mat-text">
              <b>
                {room?.displayName ?? 'Участок'} · {getMaterial(project, f.materialId)?.name ?? ''}
              </b>
              <small>
                {patName(L.pattern)}, {Math.round(L.angle)}° · целых {info!.result.full}, подрезка {info!.result.cuts}
                {info!.result.narrow ? `, узких ${info!.result.narrow}` : ''}
              </small>
            </span>
          </button>
        );
      })}
      {without.length > 0 && (
        <>
          <Title>Без раскладки</Title>
          {without.map((f) => {
            const room = roomFor({ ...f } as (typeof floors)[number]['f']);
            const m = getMaterial(project, f.materialId);
            const solid = m && (m.category === 'selfLevel' || m.category === 'paint' || m.category === 'carpet' || m.category === 'linoleum');
            const why = !m ? 'покрытие не выбрано' : !m.length || !m.width ? (solid ? (m.category === 'selfLevel' || m.category === 'paint' ? 'сплошное покрытие — раскладка не нужна' : 'рулон — считается по площади, без раскладки') : 'у материала нет длины и ширины элемента') : 'раскладка не включена';
            const act = !m ? null : !m.length || !m.width ? (solid ? null : 'Задать размеры →') : 'Включить →';
            return (
              <div key={f.id} className="mat-item static">
                <span className="mat-swatch" style={swatchStyle(m)} />
                <span className="mat-text">
                  <b>
                    {room?.displayName ?? 'Участок'} · {m?.name ?? '—'}
                  </b>
                  <small>
                    {why}
                    {act && (
                      <>
                        {' · '}
                        <button
                          className="link-btn"
                          onClick={() => (act === 'Включить →' ? (setFloorLayout(f.id, {}), room && openRoom(room, 'floor', f.id, 'layout')) : m && setSelection({ kind: 'material', id: m.id }))}
                        >
                          {act}
                        </button>
                      </>
                    )}
                  </small>
                </span>
              </div>
            );
          })}
        </>
      )}
      <Title>Стены</Title>
      {!walls.length && <p className="muted small">Плитки и панелей на стенах пока нет. Задайте их в разделе «Стены».</p>}
      {walls.map((w) => (
        <button key={w.id} className="mat-item" onClick={() => openWall(w.wallId, w.side)}>
          <span className="mat-swatch" style={swatchStyle(getMaterial(project, w.materialId), w.color)} />
          <span className="mat-text">
            <b>{getMaterial(project, w.materialId)?.name ?? 'Отделка стены'}</b>
            <small>
              {patName(w.layout!.pattern)} · {regionName(w.region)}
            </small>
          </span>
        </button>
      ))}
    </div>
  );
}
