import { WarningIndicator } from './kit';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { getWarnings, passageRule } from '../geometry/derived';
import { getActiveVariant } from '../model/factory';
import type { LengthUnit } from '../model/types';
import { redo, setSettings, undo, useEditor } from '../store/editor';
import { loadUnderlay, newProject, openProject, saveProject } from './fileActions';
import { isSampleProject } from '../model/sampleProject';
import { setViewMode, setWorkspace, VIEW_NAMES, WORKSPACE_NAMES } from './workspace';
import type { ViewMode, Workspace } from '../store/editor';
import { VariantMenu } from './VariantMenu';
import { FinishVariantMenu, FinishViewSwitch } from './FinishVariantMenu';
import { EstimateButton } from './EstimateDialog';
import { useDismiss } from './popup';
import { openHelp } from './HelpUI';
import { Icon } from './icons';

/**
 * Верхняя полоса в одну строку: слева файл и история, в центре вариант, единицы и привязки, справа ⚠, ⚙ и 2D/3D.
 * Чем уже окно, тем короче подписи; на узком привязки и единицы уходят в меню «Привязки ⌄», на телефоне — в «⋯».
 */
export function Toolbar() {
  const canUndo = useEditor((s) => s.past.length > 0);
  const canRedo = useEditor((s) => s.future.length > 0);
  const warnings = useEditor((s) => getWarnings(getActiveVariant(s.project), passageRule(s.project.settings), s.project.materials));
  const warnCount = warnings.filter((w) => w.level === 'critical').length;
  const infoCount = warnings.length - warnCount;
  const panelOpen = useEditor((s) => s.panelOpen);
  const warningsOpen = useEditor((s) => s.warningsOpen);

  return (
    <header className="toolbar">
      <div className="tb-left">
        <DropMenu
          button={
            <>
              <Icon name="file" size={18} /> <span className="tb-long">Файл</span>
            </>
          }
          title="Файл"
          tour="file"
        >
          <button onClick={newProject}>Новый проект</button>
          <button onClick={() => void openProject()}>Открыть файл…</button>
          <button onClick={() => void saveProject()}>
            Сохранить <kbd>Ctrl+S</kbd>
          </button>
          <button onClick={() => void saveProject(true)}>
            Сохранить как… <kbd>Ctrl+Shift+S</kbd>
          </button>
          <button onClick={() => useEditor.setState({ exportOpen: true })}>Экспорт плана в PNG…</button>
          <button onClick={() => useEditor.setState({ backupsOpen: true })}>Резервные версии…</button>
          <hr />
          <button onClick={() => void loadUnderlay()}>Загрузить подложку…</button>
        </DropMenu>
        <button className="tb-btn ui-icon-button" onClick={undo} disabled={!canUndo} title="Отменить последнее изменение (Ctrl+Z)" aria-label="Отменить правку">
          <Icon name="undo" />
        </button>
        <button className="tb-btn ui-icon-button" onClick={redo} disabled={!canRedo} title="Повторить (Ctrl+Y)" aria-label="Повторить">
          <Icon name="redo" />
        </button>
      </div>

      <div className="tb-center">
        <SampleBadge />
        <VariantMenu />
        <div className="tb-snaps-inline">
          <UnitSelect />
          <PrecisionSelect />
          <span className="tb-caption tb-long">Привязки</span>
          <SnapToggles />
        </div>
        <div className="tb-snaps-menu">
          <DropMenu button={<>Привязки ▾</>} title="Единицы и привязки" className="snap-menu" keepOpen>
            <SnapMenuBody />
          </DropMenu>
        </div>
      </div>

      <div className="tb-right">
        <WarningIndicator critical={warnCount} notes={infoCount} open={warningsOpen} onClick={() => useEditor.setState((s) => ({ warningsOpen: !s.warningsOpen }))} />
        <button className="tb-btn help-btn ui-icon-button" onClick={() => openHelp('lessons')} title="Как пользоваться: уроки, инструменты, клавиши" aria-label="Справка">
          <Icon name="help" />
        </button>
        <button className="tb-btn hide-sm ui-icon-button" onClick={() => useEditor.setState({ settingsOpen: true })} title="Настройки, слои, подложка" aria-label="Настройки">
          <Icon name="settings" />
        </button>
        <div className="tb-more show-sm">
          <DropMenu button={<Icon name="more" />} title="Единицы, привязки, настройки" className="snap-menu" alignRight keepOpen>
            <SnapMenuBody />
            <hr />
            <button onClick={() => useEditor.setState({ settingsOpen: true })}>
              <Icon name="settings" size={16} /> Настройки…
            </button>
          </DropMenu>
        </div>
        <button
          aria-pressed={!!panelOpen}
          className={`tb-btn show-sm ui-icon-button ${panelOpen ? 'active' : ''}`}
          onClick={() => useEditor.setState({ panelOpen: !panelOpen })}
          title="Свойства"
          aria-label="Свойства"
        >
          <Icon name="expandPanel" />
        </button>
      </div>
    </header>
  );
}

/** Выпадающее меню у кнопки полосы: меню фиксированное (полоса обрезает вылезающее), ставится под кнопкой. */
export function DropMenu({
  button,
  title,
  children,
  className = '',
  alignRight = false,
  btnClass = '',
  keepOpen = false,
  tour,
}: {
  button: ReactNode;
  title: string;
  children: ReactNode;
  className?: string;
  alignRight?: boolean;
  btnClass?: string;
  /** Не закрывать по клику внутри (переключатели). */
  keepOpen?: boolean;
  /** Метка для подсветки в уроке (data-tour). */
  tour?: string;
}) {
  const [pos, setPos] = useState<{ top: number; left?: number | 'auto'; right?: number } | null>(null);
  const ref = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useDismiss(!!pos, () => setPos(null), { refs: [ref, menuRef] });
  // меню не выходит за край экрана (ширина известна только после отрисовки)
  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!pos || !el) return;
    const r = el.getBoundingClientRect();
    if (r.right > window.innerWidth - 8) el.style.left = Math.max(8, window.innerWidth - 8 - r.width) + 'px';
  }, [pos]);
  const toggle = () => {
    if (pos) return setPos(null);
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    // ширина — по содержимому: у прижатого вправо левый край не задаём (иначе меню тянется от левого края экрана)
    setPos({ top: r.bottom + 4, ...(alignRight ? { right: Math.max(8, window.innerWidth - r.right), left: 'auto' } : { left: Math.max(8, Math.min(r.left, window.innerWidth - 240)) }) });
  };
  return (
    <div className="menu-wrap">
      <button aria-pressed={!!pos} ref={ref} data-tour={tour} className={`${btnClass.includes('corner-btn') ? '' : 'tb-btn'} ${btnClass} ${pos ? 'active' : ''}`} onClick={toggle} title={title}>
        {button}
      </button>
      {pos && (
        <>
          <div ref={menuRef} className={`menu ${className}`} style={pos} onClick={(e) => !keepOpen && (e.target as HTMLElement).closest('button') && setPos(null)}>
            {children}
          </div>
        </>
      )}
    </div>
  );
}

function UnitSelect() {
  const unit = useEditor((s) => s.project.settings.unit);
  return (
    <select className="tb-select" value={unit} onChange={(e) => setSettings({ unit: e.target.value as LengthUnit })} title="Единицы">
      <option value="mm">мм</option>
      <option value="cm">см</option>
      <option value="m">м</option>
    </select>
  );
}

/** Точность (ТЗ v2 §2): шаг сетки и округления при рисовании, мм. */
const PRECISION_STEPS = [1, 5, 10, 50, 100, 250, 500];
function PrecisionSelect() {
  const step = useEditor((s) => s.project.settings.gridStep);
  const steps = PRECISION_STEPS.includes(step) ? PRECISION_STEPS : [...PRECISION_STEPS, step].sort((a, b) => a - b);
  return (
    <select className="tb-select" value={step} onChange={(e) => setSettings({ gridStep: Number(e.target.value) })} title="Точность: шаг сетки и округления при рисовании" aria-label="Точность, мм">
      {steps.map((s) => (
        <option key={s} value={s}>
          {s} мм
        </option>
      ))}
    </select>
  );
}

function SnapToggles() {
  const st = useEditor((s) => s.project.settings);
  return (
    <>
      <Toggle label="Сетка" on={st.snapGrid} onClick={() => setSettings({ snapGrid: !st.snapGrid })} title="Привязка к сетке" />
      <Toggle label="45°" on={st.snapAngle} onClick={() => setSettings({ snapAngle: !st.snapAngle })} title="Привязка к углам 45°/90°" />
      <Toggle label="Объекты" on={st.snapObjects} onClick={() => setSettings({ snapObjects: !st.snapObjects })} title="Привязка к концам и серединам стен" />
      <Toggle label="∟ 90°" on={st.lock90} onClick={() => setSettings({ lock90: !st.lock90 })} title="Жёсткая фиксация прямых углов 90°" />
      <Toggle
        label={
          <>
            <span className="tb-long">Ограничения</span>
            <span className="tb-short">Огранич.</span>
          </>
        }
        on={st.furnitureLimits}
        onClick={() => setSettings({ furnitureLimits: !st.furnitureLimits })}
        title="Ограничения мебели: не заходит в другую мебель, короба и стены. Alt при перетаскивании — временно без них"
      />
    </>
  );
}

/** Те же единицы и привязки списком — для узкого окна и телефона. */
function SnapMenuBody() {
  const st = useEditor((s) => s.project.settings);
  const row = (label: string, on: boolean, patch: () => void) => (
    <label className="menu-check">
      <input type="checkbox" checked={on} onChange={patch} />
      {label}
    </label>
  );
  return (
    <div className="snap-menu-body">
      <label className="menu-check">
        Точность <PrecisionSelect />
      </label>
      <div className="segmented">
        {(['mm', 'cm', 'm'] as LengthUnit[]).map((u) => (
          <button aria-pressed={!!(st.unit === u)} key={u} className={st.unit === u ? 'active' : ''} onClick={() => setSettings({ unit: u })}>
            {u === 'mm' ? 'мм' : u === 'cm' ? 'см' : 'м'}
          </button>
        ))}
      </div>
      {row('Привязка к сетке', st.snapGrid, () => setSettings({ snapGrid: !st.snapGrid }))}
      {row('Привязка к углам 45°/90°', st.snapAngle, () => setSettings({ snapAngle: !st.snapAngle }))}
      {row('Привязка к объектам', st.snapObjects, () => setSettings({ snapObjects: !st.snapObjects }))}
      {row('Фиксация углов 90°', st.lock90, () => setSettings({ lock90: !st.lock90 }))}
      {row('Ограничения мебели', st.furnitureLimits, () => setSettings({ furnitureLimits: !st.furnitureLimits }))}
    </div>
  );
}

function Toggle({ label, on, onClick, title }: { label: ReactNode; on: boolean; onClick: () => void; title: string }) {
  return (
    <button aria-pressed={!!on} className={`tb-btn toggle ${on ? 'active' : ''}`} onClick={onClick} title={title}>
      {label}
    </button>
  );
}

const VIEW_TITLES: Record<ViewMode, string> = {
  '2d': 'План',
  '3d': 'Объёмный вид',
  elevation: 'Развёртка стены: вид на стену изнутри помещения (выберите стену или комнату)',
};
const WS_TITLES: Record<Workspace, string> = {
  design: 'Проектирование: стены, проёмы, мебель, инженерия',
  finish: 'Отделка: пол, стены, потолок, материалы мебели. Объекты только выбираются — форма и расстановка не меняются',
};

/** Второй ряд верхней полосы (ТЗ п. 7–8): рабочее пространство и вид — независимые переключатели; на телефоне — ещё состояние сохранения. */
export function ModeBar() {
  const ws = useEditor((s) => s.workspace);
  const view = useEditor((s) => s.viewMode);
  const savedAt = useEditor((s) => s.autosavedAt);
  const blocked = useEditor((s) => !!s.autosaveBlocked);
  return (
    <div className={`mode-bar${ws === 'finish' ? ' ws-finish' : ''}`}>
      <div className="segmented ws-switch" role="radiogroup" aria-label="Рабочее пространство">
        {(['design', 'finish'] as Workspace[]).map((w) => (
          <button key={w} role="radio" aria-checked={ws === w} data-tour={'ws-' + w} className={ws === w ? 'active' : ''} onClick={() => setWorkspace(w)} title={WS_TITLES[w]}>
            {WORKSPACE_NAMES[w]}
          </button>
        ))}
      </div>
      {ws === 'finish' && <FinishVariantMenu />}
      <EstimateButton />
      {ws === 'finish' && <FinishViewSwitch />}
      <span className="mode-save show-sm" title="Автосохранение в браузере">
        {blocked ? 'не сохраняется' : savedAt ? 'сохранено' : ''}
      </span>
      <div className="segmented view-switch" role="radiogroup" aria-label="Вид">
        {(['2d', '3d', 'elevation'] as ViewMode[]).map((m) => (
          <button key={m} role="radio" aria-checked={view === m} data-tour={m} className={`ui-control ${view === m ? 'active' : ''}`} onClick={() => setViewMode(m)} title={VIEW_TITLES[m]}>
            <Icon name={m === '2d' ? 'plan2d' : m === '3d' ? 'view3d' : 'elevation'} size={16} />
            <span>{VIEW_NAMES[m]}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Пометка «Учебный проект» в шапке (проект открыт с первого экрана кнопкой «Открыть пример»). */
function SampleBadge() {
  const sample = useEditor((s) => isSampleProject(s.project));
  return sample ? (
    <span className="sample-badge" title="Пример «Кухня + коридор»: пробуйте что угодно. Свой план — «Файл → Новый проект»">
      Учебный проект
    </span>
  ) : null;
}
