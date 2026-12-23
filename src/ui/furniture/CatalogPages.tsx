// Каталог мебели страницами (12.12.2026, вместо аккордеона): первый экран — плитки помещений (или типов), щелчок — в окне
// только это помещение: «← Назад», сверху переключатели разделов (до двух рядов), ниже — плитки выбранного раздела; глубже —
// заголовки групп без сворачивания. Каталог открыли заново — всегда первый экран (23.12.2026). Поиск — сразу по всему каталогу, плитками с разделом.
// У шкафов — «Готовые: N» под плиткой (пресеты), у остальной мебели виды — отдельными плитками (catalogPages.ts).
import { sourceText } from '../../i18n/runtime';
import { familyOf } from '../../geometry/families';
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { softHyphens } from '../softHyphen';
import { RoomArt } from './RoomArt';
import { familyPresets } from './CatalogTreeView';
import { catalogEntry, type CatalogItem } from '../../model/catalog';
import { catalogTree, walk, type CatalogNode, type CatalogTool, type CatalogView } from '../../model/catalogTree';
import { loadPrefs, savePrefs } from '../../store/uiPrefs';
import { useEditor } from '../../store/editor';
import { Icon, type IconName } from '../icons';
import { gridTiles, isKitchenId, pageOf, tileKey } from './pageModel';

const prefs = loadPrefs();
let curView: CatalogView = prefs.catalogView ?? 'rooms';
let curSel: Record<string, string> = { ...(prefs.catalogSel ?? {}) };

interface Props {
  query: string;
  /** Плитка (из LibraryPanel: миниатюра по профилю, выбор шаблона). */
  card: (c: CatalogItem, where?: string) => ReactNode;
  pick: (c: CatalogItem) => void;
  /** Содержимое узла-инструмента (собрать кухню, столешницы, мои модули). */
  toolBody: (t: CatalogTool) => ReactNode;
  /** Строка «Профиль · Ставить · ⚙» — в кухне над шкафами. */
  kitchenBar: ReactNode;
  /** Маленькая схема предмета — значок раздела. */
  thumb: (c: CatalogItem) => ReactNode;
}

const ROOM_ICONS: Record<string, IconName> = { kitchen: 'kitchen', bath: 'bath', plumbing: 'bath', appliances: 'plug', my: 'copy' };
const familiesIn = (n: CatalogNode): string[] => walk(n).flatMap((x) => (x.kind === 'family' && x.type ? [x.type] : []));
const countIn = (n: CatalogNode) => gridTiles(familiesIn(n)).length;

export function CatalogPages({ query, card, pick, toolBody, kitchenBar, thumb }: Props) {
  const [view, setViewState] = useState<CatalogView>(curView);
  const [pageId, setPage] = useState<string | null>(null);
  const [sel, setSelState] = useState<Record<string, string>>(curSel);
  const [presetOpen, setPresetOpen] = useState<string | null>(null);
  const setView = (v: CatalogView) => {
    setViewState((curView = v));
    setPage(null);
    savePrefs({ catalogView: v });
  };
  const choose = (parent: string, child: string) => {
    const next = { ...sel, [parent]: child };
    setSelState((curSel = next));
    savePrefs({ catalogSel: next });
  };

  const root = catalogTree(view);
  const pageRef = useStickyOffset();
  const needle = query.trim().toLowerCase().replace(/ё/g, 'е');

  /** Плитки семейств с «Готовыми» у шкафов (список вариантов — во всю ширину сетки под плиткой). */
  const grid = (types: string[], key: string, where?: (t: string) => string | undefined): ReactNode => {
    const tiles = gridTiles(types);
    if (!tiles.length) return <p className="muted small">Пусто.</p>;
    return (
      <div className="tree-grid" key={key}>
        {tiles.map((c) => {
          const k = tileKey(c);
          const presets = familyPresets(c);
          const pOpen = presetOpen === key + k;
          return (
            <Fragment key={k}>
              <div className={`tree-family ${pOpen ? 'open' : ''}`}>
                {card(c, where?.(c.type))}
                {presets.length > 0 && (
                  <button
                    className="link-btn tree-presets-toggle"
                    aria-expanded={pOpen}
                    onClick={() => setPresetOpen(pOpen ? null : key + k)}
                    title="Готовые виды: форма и устройство (потом — в «Конфигурации»)"
                  >
                    Готовые: {presets.length} {pOpen ? '▾' : '▸'}
                  </button>
                )}
              </div>
              {pOpen && (
                <div className="tree-preset-list tree-span" role="list" aria-label={`Готовые варианты: ${c.name}`}>
                  {presets.map((p) => (
                    <button
                      key={p.id}
                      role="listitem"
                      className="tree-preset"
                      onClick={() => {
                        if (useEditor.getState().furnitureDraft?.type !== c.type) pick(c);
                        p.apply();
                      }}
                    >
                      {p.name}
                    </button>
                  ))}
                </div>
              )}
            </Fragment>
          );
        })}
      </div>
    );
  };

  /** Содержимое узла без переключателей: инструмент, плитки, группы с заголовками (без сворачивания). */
  const flatBody = (n: CatalogNode): ReactNode => {
    if (n.kind === 'tool') return <Fragment key={n.id}>{toolBody(n.tool!)}</Fragment>;
    const kids = n.children ?? [];
    if (kids.every((k) => k.kind === 'family')) return grid(familiesIn(n), n.id);
    const fams = kids.filter((k) => k.kind === 'family').flatMap((k) => (k.type ? [k.type] : []));
    return (
      <div className="cat-groups" key={n.id}>
        {fams.length > 0 && grid(fams, n.id + ':own')}
        {kids
          .filter((k) => k.kind !== 'family')
          .map((k) => (
            <section key={k.id} className="cat-group">
              <h4 className="cat-group-title">
                {k.label}
                {k.kind !== 'tool' && <span className="cat-count">{countIn(k)}</span>}
              </h4>
              {flatBody(k)}
            </section>
          ))}
      </div>
    );
  };

  /** Ряд переключателей разделов узла; «Все» — только в первом ряду обычных помещений. */
  const chipsBody = (n: CatalogNode, depth: number): ReactNode => {
    const kids = (n.children ?? []).filter((k) => !(k.kind === 'tool' && k.tool === 'kitchen.build'));
    const sections = kids.filter((k) => k.kind !== 'family');
    if (depth > 1 || sections.length < 2 || kids.some((k) => k.kind === 'family')) return flatBody({ ...n, children: kids });
    const withAll = depth === 0 && !isKitchenId(n.id);
    const ids = [...(withAll ? ['*'] : []), ...sections.map((k) => k.id)];
    const cur = ids.includes(sel[n.id]) ? sel[n.id] : ids[0];
    const shown = cur === '*' ? null : sections.find((k) => k.id === cur)!;
    return (
      <>
        {depth === 0 ? (
          <div className="sec-grid" role="radiogroup" aria-label={`Разделы: ${n.label}`}>
            {ids.map((id) => {
              const k = sections.find((x) => x.id === id);
              const on = id === cur;
              const first = k && k.kind !== 'tool' ? gridTiles(familiesIn(k))[0] : undefined;
              return (
                <button key={id} role="radio" aria-checked={on} className={`sec-cell ${on ? 'active' : ''}`} onClick={() => choose(n.id, id)} title={k ? (k.hint ?? k.label) : 'Все разделы'}>
                  <span className="sec-ico">{first ? thumb(first) : <Icon name={!k ? 'tiles' : 'rect'} size={20} />}</span>
                  <span className="sec-name">{k ? softHyphens(chipLabel(k.label)) : 'Все'}</span>
                  {k && k.kind !== 'tool' && <span className="sec-count">{countIn(k)}</span>}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="cat-chips depth-1 sec-tabs" role="radiogroup" aria-label={`Разделы: ${n.label}`}>
            {ids.map((id) => {
              const k = sections.find((x) => x.id === id)!;
              const on = id === cur;
              return (
                <button
                  key={id}
                  role="radio"
                  aria-checked={on}
                  className={on ? 'active' : ''}
                  onClick={() => choose(n.id, id)}
                  title={k.hint ?? (chipLabel(k.label) !== k.label ? k.label : undefined)}
                >
                  {chipLabel(k.label)}
                  {k.kind !== 'tool' && <span className="chip-count">{countIn(k)}</span>}
                </button>
              );
            })}
          </div>
        )}
        {/* строка кухни — над шкафами (в «Шкафах» и «Под технику») */}
        {depth === 0 && isKitchenId(n.id) && shown && /\/(cabinets|forTech)$/.test(shown.id) && kitchenBar}
        {shown ? <Fragment key={shown.id}>{chipsBody(shown, depth + 1)}</Fragment> : flatBody({ ...n, children: kids })}
      </>
    );
  };

  // ── поиск: по всему представлению, плитками с подписью раздела
  if (needle) {
    const words = needle.split(/\s+/).filter(Boolean);
    const where = new Map<string, string>();
    for (const top of root.children ?? []) for (const t of familiesIn(top)) if (!where.has(t)) where.set(t, top.label);
    const found = [...where.keys()].filter((t) => {
      const c = catalogEntry(t);
      if (!c) return false;
      // виды семейства (круглый, овальный…) — тоже для поиска
      const fam = c.param ? familyOf(c.param.family) : undefined;
      const extra = (fam?.configs ?? []).map((x) => x.name).join(' ');
      const own = [c.name, c.category, c.sub, ...(c.synonyms ?? [])];
      const hay = [...own, ...own.map(sourceText), String(c.width), extra].join(' ').toLowerCase().replace(/ё/g, 'е');
      return words.every((w) => hay.includes(w));
    });
    return <div className="catalog-tree">{found.length ? grid(found, 'search', (t) => where.get(t)) : <p className="muted small">Ничего не найдено.</p>}</div>;
  }

  const page = pageId ? (root.children ?? []).find((n) => n.id === pageId) : undefined;
  if (!page)
    return (
      <div className="catalog-tree">
        <div className="segmented tree-views" role="radiogroup" aria-label="Представление каталога">
          {(
            [
              ['rooms', 'По комнатам'],
              ['types', 'По типу'],
            ] as const
          ).map(([id, label]) => (
            <button key={id} role="radio" aria-checked={view === id} className={view === id ? 'active' : ''} onClick={() => setView(id)}>
              {label}
            </button>
          ))}
        </div>
        <div className="room-tiles">
          {(root.children ?? []).map((n) => {
            const short = n.id.split('/').pop()!;
            const icon = ROOM_ICONS[short] ?? 'furniture';
            return (
              <button key={n.id} className="room-tile" onClick={() => setPage(n.id)} title={n.hint}>
                <span className="room-tile-art">{RoomArt({ id: short, office: view === 'types' && short === 'office' ? 'chair' : undefined }) ?? <Icon name={icon} size={24} />}</span>
                <span className="room-tile-label">{n.label}</span>
                {n.kind !== 'tool' && <span className="cat-count">{countIn(n)}</span>}
              </button>
            );
          })}
        </div>
      </div>
    );

  const p = pageOf(page);
  const build = (p.children ?? []).find((k) => k.tool === 'kitchen.build');
  return (
    <div className="catalog-tree catalog-page" ref={pageRef}>
      <div className="page-head">
        <button className="link-btn page-back" onClick={() => setPage(null)} title="К списку помещений">
          <Icon name="back" size={16} /> {view === 'rooms' ? 'Помещения' : 'Типы'}
        </button>
        <h3 className="page-title">{p.label}</h3>
      </div>
      {build && toolBody('kitchen.build')}
      {p.kind === 'tool' ? toolBody(p.tool!) : chipsBody(p, 0)}
    </div>
  );
}

/** Короткие подписи чипов (полное название — во всплывающей подсказке): ряд разделов не занимает полпанели. */
const CHIP_SHORT: Record<string, string> = {
  'Стиральные и сушильные машины': 'Стирка и сушка',
  'Монтажные элементы': 'Монтажные',
  Комбинированные: 'Комби',
  'Обеденная зона': 'Обеденная',
  'Хранение и системы': 'Хранение',
  'Острова и полуострова': 'Острова',
  'Прикроватные тумбы': 'Тумбы',
  'Шкафы и гардеробные': 'Шкафы',
  'Туалетные столики': 'Туалетные',
};
function chipLabel(label: string): string {
  return CHIP_SHORT[label] ?? label;
}

/** Высота липкой строки кухни → CSS-переменная --kb-h: заголовки групп прилипают под ней, а не прячутся за неё. */
function useStickyOffset() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    let ro: ResizeObserver | null = null;
    const bind = () => {
      ro?.disconnect();
      const bar = root.querySelector<HTMLElement>('.kitchen-bar');
      root.style.setProperty('--kb-h', bar ? `${bar.offsetHeight}px` : '0px');
      if (bar) {
        ro = new ResizeObserver(() => root.style.setProperty('--kb-h', `${bar.offsetHeight}px`));
        ro.observe(bar);
      }
    };
    bind();
    const mo = new MutationObserver(bind);
    mo.observe(root, { childList: true, subtree: false });
    return () => {
      ro?.disconnect();
      mo.disconnect();
    };
  });
  return ref;
}
