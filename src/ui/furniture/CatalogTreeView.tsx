// Дерево каталога мебели (ТЗ v2 §4): «По помещениям / По типу», ветки раскрываются независимо по стабильным id (помнит браузер),
// поиск раскрывает подходящие ветки, глубокая ветка — «Открыть отдельно» с крошками и возвратом. Семейства — плитками в сетке
// (миниатюра, название, габариты) + «Готовые: N» (пресеты шкафа или конфигурации семейства) — список во всю ширину под плиткой.
// В разделе кухни «Собрать кухню» — кнопка, а не ветка; под ней одна строка профиля (kitchenBar).
import { sourceText } from '../../i18n/runtime';
import { Fragment, useState, type ReactNode } from 'react';
import { familyOf, applyConfig, paramOf } from '../../geometry/families';
import { applyPreset, presetsFor } from '../../model/cabinetPresets';
import { catalogEntry, type CatalogItem } from '../../model/catalog';
import { catalogTree, filterTree, pathTo, type CatalogNode, type CatalogTool, type CatalogView } from '../../model/catalogTree';
import { loadPrefs, savePrefs } from '../../store/uiPrefs';
import { patchDraft } from '../../commands/draftActions';
import { useEditor } from '../../store/editor';
import { formConfigs } from './pageModel';
import { Icon } from '../icons';

/** Готовые варианты семейства: пресеты шкафа или конфигурации параметрической мебели. */
export function familyPresets(c: CatalogItem): { id: string; name: string; apply: () => void }[] {
  const cab = presetsFor(c.type);
  if (cab.length)
    return cab.map((p) => ({
      id: p.id,
      name: p.name,
      apply: () => {
        const d = useEditor.getState().furnitureDraft;
        if (d) patchDraft(applyPreset(d, d.cabinet ?? null, p));
      },
    }));
  const fam = c.param ? familyOf(c.param.family) : undefined;
  // по одной на форму: размеры и крепление — в панели после установки (14.12.2026)
  const forms = formConfigs(c, c.param?.config);
  if (!fam || forms.length < 2) return [];
  const only = new Set(forms);
  return fam.configs
    .filter((cfg) => only.has(cfg.id))
    .map((cfg) => ({
      id: cfg.id,
      name: cfg.name,
      apply: () => {
        const d = useEditor.getState().furnitureDraft;
        const spec = d ? paramOf(d) : null;
        if (d && spec) patchDraft(applyConfig(spec, cfg));
      },
    }));
}

const prefs = loadPrefs();
let openIds = new Set<string>(prefs.catalogOpen ?? []);
let curView: CatalogView = prefs.catalogView ?? 'rooms';
let focusId: string | null = null;

interface Props {
  query: string;
  /** Плитка семейства (из LibraryPanel: миниатюра по профилю, выбор шаблона). */
  card: (c: CatalogItem) => ReactNode;
  /** Выбрать семейство: новый предмет (черновик) по записи каталога. */
  pick: (c: CatalogItem) => void;
  /** Содержимое узла-инструмента (собрать кухню, столешницы, мои модули). */
  toolBody: (t: CatalogTool) => ReactNode;
  /** Строка «Профиль · Ставить · ⚙» — одна в разделе кухни, под кнопкой «Собрать кухню». */
  kitchenBar: ReactNode;
}

export function CatalogTreeView({ query, card, pick, toolBody, kitchenBar }: Props) {
  const [view, setViewState] = useState<CatalogView>(curView);
  const [open, setOpenState] = useState<Set<string>>(openIds);
  const [focus, setFocusState] = useState<string | null>(focusId);
  const [presetOpen, setPresetOpen] = useState<string | null>(null);
  const setView = (v: CatalogView) => {
    setViewState((curView = v));
    setFocus(null);
    savePrefs({ catalogView: v });
  };
  const setFocus = (id: string | null) => setFocusState((focusId = id));
  const toggle = (id: string) => {
    const next = new Set(open);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    openIds = next;
    setOpenState(next);
    savePrefs({ catalogOpen: [...next] });
  };

  const root = catalogTree(view);
  const needle = query.trim().toLowerCase();
  const words = needle.split(/\s+/).filter(Boolean);
  const matches = (c: CatalogItem) => {
    const own = [c.name, c.category, c.sub, ...(c.synonyms ?? [])];
    const hay = [...own, ...own.map(sourceText), String(c.width)].join(' ').toLowerCase().replace(/ё/g, 'е');
    return words.every((w) => hay.includes(w.replace(/ё/g, 'е')));
  };
  const filtered = needle ? filterTree(root, matches) : null;
  const shown = filtered ? filtered.node : root;
  const forced = new Set(filtered?.open ?? []);
  const isOpen = (id: string) => forced.has(id) || open.has(id);
  const focusNode = !needle && focus ? pathTo(root, focus) : [];
  const start = focusNode.length ? focusNode[focusNode.length - 1] : shown;

  const familyNode = (n: CatalogNode): ReactNode => {
    const c = n.type ? catalogEntry(n.type) : undefined;
    if (!c) return null;
    const presets = familyPresets(c);
    const pOpen = presetOpen === n.id;
    // плитка + «Готовые: N»; открытый список вариантов — во всю ширину сетки под плиткой
    return (
      <Fragment key={n.id}>
        <div className={`tree-family ${pOpen ? 'open' : ''}`}>
          {card(c)}
          {presets.length > 0 && (
            <button className="link-btn tree-presets-toggle" aria-expanded={pOpen} onClick={() => setPresetOpen(pOpen ? null : n.id)} title="Готовые конфигурации этого предмета">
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
                  // выбор семейства создаёт черновик (синхронно); пресет — сразу поверх него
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
  };

  /** Дети ветки: подряд идущие предметы — сеткой плиток, разделы и инструменты — как есть. */
  const kidsOf = (kids: CatalogNode[]): ReactNode[] => {
    const out: ReactNode[] = [];
    let run: CatalogNode[] = [];
    const flush = () => {
      if (run.length)
        out.push(
          <div key={'grid:' + run[0].id} className="tree-grid">
            {run.map(familyNode)}
          </div>,
        );
      run = [];
    };
    for (const k of kids) {
      if (k.kind === 'family') run.push(k);
      else {
        flush();
        out.push(branch(k));
      }
    }
    flush();
    return out;
  };
  /** Раздел кухни: сначала «Собрать кухню…» (кнопка), под ней строка профиля, затем остальное. */
  const isKitchenRoot = (id: string) => id === 'rooms/kitchen' || id === 'types/kitchen';
  const kitchenKids = (kids: CatalogNode[]): ReactNode[] => {
    const build = kids.filter((k) => k.tool === 'kitchen.build');
    const rest = kids.filter((k) => k.tool !== 'kitchen.build');
    return [...build.map(branch), <Fragment key="kitchen-bar">{kitchenBar}</Fragment>, ...kidsOf(rest)];
  };

  const depthOf = (id: string) => id.split('/').length - 1;
  const branch = (n: CatalogNode): ReactNode => {
    if (n.kind === 'family') return familyNode(n);
    if (n.kind === 'tool' && n.tool === 'kitchen.build') return <Fragment key={n.id}>{toolBody(n.tool)}</Fragment>;
    if (n.kind === 'tool') {
      const o = isOpen(n.id);
      return (
        <div key={n.id} className="tree-node tree-tool">
          <button className="tree-head" aria-expanded={o} onClick={() => toggle(n.id)} title={n.hint}>
            <span className="tree-caret" aria-hidden="true">
              {o ? '▾' : '▸'}
            </span>
            <span className="tree-label">{n.label}</span>
          </button>
          {o && <div className="tree-body">{toolBody(n.tool!)}</div>}
        </div>
      );
    }
    const o = isOpen(n.id);
    const kids = n.children ?? [];
    const families = kids.filter((k) => k.kind === 'family').length;
    // глубокая ветка — можно открыть отдельно (крошки и «Назад»)
    const deep = !needle && depthOf(n.id) >= 2 && kids.some((k) => k.kind !== 'family');
    return (
      <div key={n.id} className={`tree-node tree-${n.kind}`}>
        <div className="tree-head-row">
          <button className="tree-head" aria-expanded={o} onClick={() => toggle(n.id)} title={n.hint}>
            <span className="tree-caret" aria-hidden="true">
              {o ? '▾' : '▸'}
            </span>
            <span className="tree-label">{n.label}</span>
            {families > 0 && <span className="cat-count">{families}</span>}
          </button>
          {deep && (
            <button className="icon-btn ui-icon-button" onClick={() => setFocus(n.id)} title="Открыть раздел отдельно" aria-label={`Открыть раздел «${n.label}» отдельно`}>
              <Icon name="next" size={16} />
            </button>
          )}
        </div>
        {o && <div className="tree-body">{isKitchenRoot(n.id) ? kitchenKids(kids) : kidsOf(kids)}</div>}
      </div>
    );
  };

  return (
    <div className="catalog-tree">
      {!needle && (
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
      )}
      {focusNode.length > 0 && (
        <nav className="tree-crumbs" aria-label="Путь в каталоге">
          <button className="link-btn" onClick={() => setFocus(focusNode.length > 2 ? focusNode[focusNode.length - 2].id : null)}>
            <Icon name="back" size={16} /> Назад
          </button>
          <span className="muted small">{focusNode.map((x) => x.label).join(' › ')}</span>
        </nav>
      )}
      {!shown ? (
        <p className="muted small">Ничего не найдено.</p>
      ) : focusNode.length ? (
        <div className="tree-root">
          {/* раздел кухни открыт отдельно — строка профиля всё равно над модулями */}
          {!isKitchenRoot(start!.id) && focusNode.some((x) => isKitchenRoot(x.id)) && kitchenBar}
          {isKitchenRoot(start!.id) ? kitchenKids(start!.children ?? []) : kidsOf(start!.children ?? [])}
        </div>
      ) : (
        <div className="tree-root">{kidsOf(shown.children ?? [])}</div>
      )}
    </div>
  );
}
