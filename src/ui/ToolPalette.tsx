import { startWindowFill } from './WindowFill';
// Слева: узкая полоса значков-категорий и раскрывающийся рядом каталог (инструменты, библиотека мебели, инженерия).
// На телефоне полоса — внизу, каталог выезжает над ней.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { WORKSPACE_CATALOGS, WORKSPACE_NAMES } from './workspace';
import { defaultNiche, defaultOpening } from '../model/factory';
import type { OpeningKind } from '../model/types';
import { CATALOG_MAX_W, CATALOG_MIN_W } from '../store/uiPrefs';
import { closeCatalog, setCatalogPinned, setCatalogWidth, toggleCatalog, useEditor, type CatalogId, type ToolId } from '../store/editor';
import { switchTool } from '../tools';
import { EngTree } from './EngTree';
import { LibraryPanel } from './furniture/LibraryPanel';
import { sheetGrab } from './sheet';
import { ObjectTree } from './ObjectTree';
import { layoutFit, panelWidth, useWindowWidth } from './layoutFit';
import { FINISH_MENU, FinishMenuCatalog, LIcon, MaterialsCatalog, type FinishMenuItem } from './FinishMenu';
import { Ellipsis } from 'lucide-react';
import { Icon, type IconName } from './icons';

type EditorState = ReturnType<typeof useEditor.getState>;

import { boxTemplateFor } from '../geometry/walls/boxes';

interface Item {
  key: string;
  icon: IconName;
  label: string;
  hint: string;
  hotkey?: string;
  /** Заголовок группы в списке категории. */
  group?: string;
  active: (s: EditorState) => boolean;
  run: () => void;
}

const tool = (id: ToolId, icon: IconName, label: string, hint: string, hotkey?: string): Item => ({
  key: id,
  icon,
  label,
  hint,
  hotkey,
  active: (s) => s.tool === id,
  run: () => switchTool(id),
});

const opening = (kind: OpeningKind, icon: IconName, label: string, hint: string): Item => ({
  key: `opening-${kind}`,
  icon,
  label,
  hint,
  active: (s) => s.tool === 'opening' && s.openingTemplate.kind === kind,
  run: () => {
    if (useEditor.getState().openingTemplate.kind !== kind) useEditor.setState({ openingTemplate: defaultOpening(kind), openingAuto: true });
    switchTool('opening');
  },
});

/** Отверстие (сквозное) или ниша (несквозная): форма, размеры, высота — в панели и на развёртке. */
const hole = (niche: boolean): Item => ({
  key: niche ? 'opening-niche' : 'opening-hole',
  icon: niche ? 'niche' : 'hole',
  label: niche ? 'Ниша' : 'Отверстие',
  hint: niche ? 'Несквозная, с одной стороны стены: глубина, форма' : 'Сквозное: прямоугольное, круглое, арочное, произвольное',
  active: (s) => s.tool === 'opening' && s.openingTemplate.kind === 'hole' && (s.openingTemplate.cut?.kind === 'recess') === niche,
  run: () => {
    const t = useEditor.getState().openingTemplate;
    if (t.kind !== 'hole' || (t.cut?.kind === 'recess') !== niche) useEditor.setState({ openingTemplate: niche ? defaultNiche() : defaultOpening('hole'), openingAuto: true });
    switchTool('opening');
  },
});

/** Короб, колонна или балка — один инструмент с разными заготовками. */
const boxKind = (role: 'column' | 'beam' | undefined, icon: IconName, label: string, hint: string): Item => ({
  key: role ?? 'box',
  icon,
  label,
  hint,
  active: (s) => s.tool === 'box' && s.boxTemplate.role === role,
  run: () => {
    if (useEditor.getState().boxTemplate.role !== role) useEditor.setState({ boxTemplate: boxTemplateFor(role) });
    switchTool('box');
  },
});

/** Комната произвольной формы: стены кликами по углам, замкнуть — клик по первой точке (тот же инструмент «Стена»). */
const roomPoly: Item = {
  key: 'roomPoly',
  icon: 'roomPoly',
  label: 'Комната по контуру',
  hint: 'Клик в каждом углу, замкнуть — по первой точке',
  active: () => false,
  run: () => {
    const s = useEditor.getState();
    if (s.newWall.kind === 'virtual') useEditor.setState({ newWall: { kind: 'bearing', thickness: s.project.settings.defaultThickness.bearing } });
    switchTool('wall');
  },
};

/** Те же инструменты под общим заголовком группы. */
const inGroup = (group: string, items: Item[]): Item[] => items.map((it) => ({ ...it, group }));

/** Стена нужного вида: обычная или условная граница. */
const wallKind = (virtual: boolean): Item => ({
  key: virtual ? 'boundary' : 'wall',
  icon: virtual ? 'boundary' : 'wall',
  label: virtual ? 'Граница' : 'Стена',
  hint: virtual ? 'Пунктир без толщины: делит на комнаты или зоны' : 'Кликами по точкам, длину — цифрами',
  hotkey: virtual ? undefined : 'W',
  active: (s) => s.tool === 'wall' && (s.newWall.kind === 'virtual') === virtual,
  run: () => {
    const s = useEditor.getState();
    if (virtual) useEditor.setState({ newWall: { kind: 'virtual', thickness: 0, zone: s.newWall.kind === 'virtual' && !!s.newWall.zone } });
    else if (s.newWall.kind === 'virtual') useEditor.setState({ newWall: { kind: 'bearing', thickness: s.project.settings.defaultThickness.bearing } });
    switchTool('wall');
  },
});

interface Category {
  id: CatalogId;
  icon: IconName;
  label: string;
  title: string;
  /** Инструменты категории; у мебели и инженерии вместо списка — своя библиотека. */
  items?: Item[];
  /** Какие инструменты относятся к категории (подсветка значка). */
  tools: ToolId[];
}

export const CATEGORIES: Category[] = [
  {
    id: 'select',
    icon: 'select',
    label: 'Выбор',
    title: 'Выбор',
    tools: ['select', 'marquee', 'pan', 'calibrate', 'measure'],
    items: [
      tool('select', 'select', 'Выбор', 'Клик — выбрать, перетащить — сдвинуть', 'V'),
      tool('marquee', 'marquee', 'Рамкой', 'Выбрать несколько: мебель, иначе стены; Shift — добавить к выбранным'),
      tool('pan', 'pan', 'Рука', 'Двигать план; также пробел или правая кнопка мыши', 'H'),
      tool('measure', 'measure', 'Рулетка', 'Два клика — расстояние между точками', 'M'),
    ],
  },
  {
    id: 'plan',
    icon: 'wall',
    label: 'Планировка',
    title: 'Планировка',
    tools: ['wall', 'rect', 'split', 'splitRoom', 'parallel', 'box', 'floorLevel', 'ceilingLevel'],
    items: [
      ...inGroup('Стены и комнаты', [
        wallKind(false),
        tool('rect', 'rect', 'Комната прямоугольником', 'Два клика или «ширина × длина»'),
        roomPoly,
        tool('parallel', 'parallel-wall', 'Параллельная стена', 'На заданном расстоянии через всю комнату'),
        wallKind(true),
      ]),
      ...inGroup('Разделить', [
        tool('splitRoom', 'split-room', 'Разделить комнату', 'Перегородка от стены до противоположной'),
        tool('split', 'split', 'Разделить стену', 'Клик по стене — разрез в этой точке'),
      ]),
      ...inGroup('Короба, колонны, балки', [
        boxKind(undefined, 'shaft', 'Короб', 'Шахта, стояк: прямоугольник или контур'),
        boxKind('column', 'column', 'Колонна', 'Прямоугольная, круглая или контур'),
        boxKind('beam', 'beam', 'Балка', 'Под потолком: начало и конец'),
      ]),
      ...inGroup('Перепады', [
        tool('floorLevel', 'floorLevel', 'Перепад пола', 'Подиум, ступенька, приямок'),
        tool('ceilingLevel', 'ceilingLevel', 'Перепад потолка', 'Часть комнаты с потолком ниже'),
      ]),
    ],
  },
  {
    id: 'openings',
    icon: 'door',
    label: 'Двери, окна',
    title: 'Двери, окна и проёмы',
    tools: ['opening'],
    items: [
      opening('door', 'door', 'Дверь', 'Межкомнатная или входная; клик по стене'),
      opening('window', 'window', 'Окно', 'Створки, подоконник, балконный блок'),
      {
        key: 'window-fill',
        icon: 'window',
        label: 'Несколько окон сразу',
        hint: 'Ряд окон на выбранные стены или сплошное остекление балкона',
        active: () => false,
        run: () => {
          switchTool('select');
          startWindowFill();
        },
      },
      opening('passage', 'passage', 'Проём', 'Без двери: прямоугольный, арка, скруглённый'),
      hole(false),
      hole(true),
    ],
  },
  { id: 'furniture', icon: 'furniture', label: 'Мебель', title: 'Мебель', tools: ['furniture', 'kitchen', 'countertop'] },
  { id: 'eng', icon: 'eng', label: 'Инженерия', title: 'Инженерия', tools: ['point', 'route', 'heat'] },
  { id: 'finish', icon: 'finish', label: 'Материалы', title: 'Отделка: пол, стены, потолок, материалы, участок пола, зона потолка', tools: ['floorArea', 'ceilingArea'] },
];

/** Каталоги-библиотеки не закрываются после каждого добавления. */
const LIBRARY: CatalogId[] = ['furniture', 'eng', 'finish', 'fcolor', 'froller', 'fstyle', 'ffloor', 'fwalls', 'fceiling', 'fzones', 'flayout'];

/** Полоса значков-категорий. */
export function ToolPalette() {
  const curTool = useEditor((s) => s.tool);
  const catalog = useEditor((s) => s.catalog);
  const ws = useEditor((s) => s.workspace);
  // «Отделка» — своё меню из 10 разделов с иконками Lucide (FinishMenu.tsx)
  if (ws === 'finish') return <FinishPalette curTool={curTool} catalog={catalog} />;
  return (
    <nav className="tool-palette" aria-label={WORKSPACE_NAMES[ws]}>
      {CATEGORIES.filter((c) => WORKSPACE_CATALOGS[ws].includes(c.id)).map((c) => (
        <button
          key={c.id}
          data-cat={c.id}
          className={`tp-btn ${catalog === c.id ? 'open' : ''} ${c.tools.includes(curTool) ? 'active' : ''}`}
          onClick={() => {
            // «Выбор» — сразу инструмент выбора; категория раскрывается как у остальных
            if (c.id === 'select' && catalog !== 'select') switchTool('select');
            toggleCatalog(c.id);
          }}
          title={c.title}
        >
          <span className="tp-icon">
            <Icon name={c.icon} />
          </span>
          <span className="tp-label">{c.label}</span>
        </button>
      ))}
    </nav>
  );
}

/** Положение прокрутки каждой категории — пока приложение открыто. */
const scrollPos = new Map<CatalogId, number>();

/** Раскрытый каталог выбранной категории. Закрыть — инструмент остаётся. */
export function CatalogDrawer() {
  const catalog = useEditor((s) => s.catalog);
  const pinned = useEditor((s) => s.catalogPinned);
  const width = useEditor((s) => s.catalogWidth);
  const sheet = useEditor((s) => s.sheet);
  const panelCollapsed = useEditor((s) => s.panelCollapsed);
  const panelWide = useEditor((s) => s.panelWide);
  const win = useWindowWidth();
  // закреплённый, но плану не хватает места (планшет) — поверх плана, как незакреплённый
  const docked = pinned && layoutFit(win, width, panelCollapsed ? 34 : panelWidth(win, panelWide, useEditor.getState().panelUserWidth)).catalogDocked;
  const state = useEditor();
  const body = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (catalog && body.current) body.current.scrollTop = scrollPos.get(catalog) ?? 0;
  }, [catalog]);

  // незакреплённый каталог инструментов закрывается кликом по плану (у библиотек — нет: ставим подряд)
  useEffect(() => {
    if (!catalog || docked || LIBRARY.includes(catalog)) return;
    const onDown = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest?.('.canvas-area')) closeCatalog();
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, [catalog, docked]);

  const fin = state.workspace === 'finish' ? FINISH_MENU.find((m) => m.catalog === catalog) : undefined;
  const cat = fin ? { id: fin.catalog!, title: fin.label, items: undefined } : CATEGORIES.find((c) => c.id === catalog);
  if (!cat) return null;

  const startResize = (e: React.PointerEvent) => {
    e.preventDefault();
    const x0 = e.clientX;
    const w0 = width;
    let last = w0;
    const move = (ev: PointerEvent) => {
      last = Math.min(CATALOG_MAX_W, Math.max(CATALOG_MIN_W, w0 + ev.clientX - x0));
      setCatalogWidth(last, false);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      setCatalogWidth(last);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    // палец ушёл в жест браузера / окно потеряло указатель — завершить так же, иначе край «залипает» за указателем
    window.addEventListener('pointercancel', up);
  };

  let content: ReactNode;
  if (fin) {
    content = (
      <>
        <p className="muted small catalog-sub">{fin.description}</p>
        <FinishMenuCatalog id={fin.catalog!} pinned={pinned} close={closeCatalog} />
      </>
    );
  } else if (cat.items) {
    content = (
      <div className="cat-tools">
        {cat.items.map((it, i) => [
          it.group && it.group !== cat.items![i - 1]?.group && (
            <div key={`g-${it.group}`} className="cat-group-head">
              {it.group}
            </div>
          ),
          <button
            key={it.key}
            data-item={it.key}
            className={`cat-tool ${it.active(state) ? 'active' : ''}`}
            onClick={() => {
              it.run();
              if (!pinned) closeCatalog();
            }}
          >
            <span className="tp-icon">
              <Icon name={it.icon} size={18} />
            </span>
            <span className="cat-tool-text">
              <b>
                {it.label}
                {it.hotkey && <kbd>{it.hotkey}</kbd>}
              </b>
              <small>{it.key === 'select' && state.workspace === 'finish' ? 'Клик — выбрать объект; форма и положение меняются в «Проектировании»' : it.hint}</small>
            </span>
          </button>,
        ])}
        {cat.id === 'select' && <ObjectTree />}
      </div>
    );
  } else if (cat.id === 'furniture') {
    content = <LibraryPanel />;
  } else if (cat.id === 'finish') {
    content = <MaterialsCatalog />;
  } else {
    content = <EngCatalog />;
  }

  return (
    <div className={`catalog ${docked ? 'pinned' : 'floating'} sheet-${sheet}`} style={{ width }}>
      <div className="sheet-handle" {...sheetGrab()} title="Провести вверх — больше, вниз — закрыть">
        <span />
      </div>
      <div className="flyout-head catalog-head">
        <b>{cat.title}</b>
        <span className="catalog-actions">
          <button
            className={`icon-btn ${pinned ? 'on' : ''}`}
            onClick={() => setCatalogPinned(!pinned)}
            title={pinned ? 'Открепить: каталог поверх плана' : 'Закрепить открытым рядом с планом'}
            aria-label={pinned ? 'Открепить каталог' : 'Закрепить каталог'}
            aria-pressed={pinned}
          >
            <Icon name={pinned ? 'unpin' : 'pin'} size={16} />
          </button>
          <button className="icon-btn" onClick={closeCatalog} title="Закрыть (инструмент остаётся)" aria-label="Закрыть каталог">
            <Icon name="close" size={16} />
          </button>
        </span>
      </div>
      <div
        className="catalog-body"
        ref={body}
        onScroll={(e) => {
          scrollPos.set(cat.id, e.currentTarget.scrollTop);
        }}
      >
        {content}
      </div>
      <div className="catalog-resize" onPointerDown={startResize} title="Ширина каталога" />
    </div>
  );
}

/** Инженерия: 14 групп ТЗ v2 §11 (точки, трассы, тёплый пол, группы и цепи) и легенда. */
function EngCatalog() {
  return <EngTree />;
}

/** На телефоне в «Отделке» — главный ряд «Выбор · Пол · Стены · Потолок · Ещё» (разбор «Отделки», этап 4). */
const PHONE_MAIN = ['select', 'floor', 'walls', 'ceiling'];

function usePhone(): boolean {
  const q = '(max-width: 760px)';
  const [on, setOn] = useState(() => typeof matchMedia === 'function' && matchMedia(q).matches);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const m = matchMedia(q);
    const f = () => setOn(m.matches);
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, []);
  return on;
}

function FinishPalette({ curTool, catalog }: { curTool: string; catalog: CatalogId | null }) {
  const phone = usePhone();
  const [more, setMore] = useState(false);
  const pick = (m: FinishMenuItem) => {
    setMore(false);
    const cat = m.catalog;
    if (m.action) return m.action();
    if (cat === 'select' && catalog !== 'select') switchTool('select');
    if (cat) toggleCatalog(cat);
  };
  const btn = (m: FinishMenuItem) => {
    const cat = m.catalog;
    const isOpen = !!cat && catalog === cat;
    const active = cat === 'select' ? ['select', 'surface', 'marquee', 'pan', 'measure'].includes(curTool) : cat === 'fzones' ? curTool === 'floorArea' || curTool === 'ceilingArea' : false;
    return (
      <button
        key={m.id}
        data-cat={cat ?? m.id}
        aria-expanded={cat ? isOpen : undefined}
        className={`tp-btn ${isOpen ? 'open' : ''} ${active ? 'active' : ''}`}
        onClick={() => pick(m)}
        title={`${m.label}: ${m.description}`}
      >
        <span className="tp-icon">
          <LIcon icon={m.icon} />
        </span>
        <span className="tp-label">{m.short ?? m.label}</span>
      </button>
    );
  };
  if (!phone)
    return (
      <nav className="tool-palette finish-palette" aria-label={WORKSPACE_NAMES.finish}>
        {FINISH_MENU.map(btn)}
      </nav>
    );
  const rest = FINISH_MENU.filter((m) => !PHONE_MAIN.includes(m.id));
  const restOpen = rest.some((m) => m.catalog && m.catalog === catalog);
  return (
    <nav className="tool-palette finish-palette phone-main" aria-label={WORKSPACE_NAMES.finish}>
      {FINISH_MENU.filter((m) => PHONE_MAIN.includes(m.id)).map(btn)}
      <button className={`tp-btn ${more || restOpen ? 'open' : ''}`} aria-expanded={more} onClick={() => setMore(!more)} title="Цвет, шаблоны, материалы, зоны, раскладка, смета">
        <span className="tp-icon">
          <LIcon icon={Ellipsis} />
        </span>
        <span className="tp-label">Ещё</span>
      </button>
      {more && (
        <div className="phone-more" role="menu">
          {rest.map((m) => (
            <button key={m.id} role="menuitem" aria-pressed={!!m.catalog && m.catalog === catalog} className={m.catalog && m.catalog === catalog ? 'active' : ''} onClick={() => pick(m)}>
              <LIcon icon={m.icon} /> {m.label}
            </button>
          ))}
        </div>
      )}
    </nav>
  );
}
