// Всплывающие окна: проверки (⚠), настройки (⚙).
import { EngLegend } from './EngLegend';
import { LangSwitch } from './LangSwitch';
import { SegmentedControl } from './kit';
import { useRef, useState } from 'react';
import { useDismiss } from './popup';
import type { DimMode } from '../model/types';
import { DropMenu } from './Toolbar';
import { fitScale, fitView, setSettings, useEditor, zoomStep } from '../store/editor';
import { Icon } from './icons';
import { openSelectionMenu } from './ContextMenu';
import { LengthField } from './fields';
import { DisplaySettings, DrawSettings, LayersList, PlanSettings, UnderlaySettings } from './SidePanel';
import { WarningsList } from './Stage2Panels';

export function WarningsPopover() {
  const open = useEditor((s) => s.warningsOpen);
  const ref = useRef<HTMLDivElement>(null);
  const close = () => useEditor.setState({ warningsOpen: false });
  useDismiss(open, close, { refs: [ref], trigger: '.warn-toggle' });
  if (!open) return null;
  return (
    <>
      <div ref={ref} className="popover warnings-pop">
        <div className="flyout-head">
          <b>Проверки</b>
          <button aria-label="Закрыть" className="icon-btn" onClick={close} title="Закрыть (Esc)">
            <Icon name="close" size={16} />
          </button>
        </div>
        <WarningsList />
      </div>
    </>
  );
}

/** Разделы настроек; последний открытый помнится, пока приложение открыто. */
const SECTIONS = [
  { id: 'plan', label: 'План и размеры' },
  { id: 'draw', label: 'Рисование и привязки' },
  { id: 'checks', label: 'Проверки' },
  { id: 'display', label: 'Отображение' },
  { id: 'layers', label: 'Видимость слоёв' },
  { id: 'underlay', label: 'Подложка' },
  { id: 'lang', label: 'Язык' },
] as const;
type SectionId = (typeof SECTIONS)[number]['id'];
let lastSection: SectionId = 'plan';

/** Открыть настройки на нужном разделе (например, из списка проверок). */
export function openSettings(section?: SectionId): void {
  if (section) lastSection = section;
  useEditor.setState({ settingsOpen: true });
}

export function SettingsModal() {
  const open = useEditor((s) => s.settingsOpen);
  const [sec, setSecState] = useState<SectionId>(lastSection);
  useDismiss(open, () => useEditor.setState({ settingsOpen: false }));
  // открыли снаружи с другим разделом
  if (open && sec !== lastSection) setSecState(lastSection);
  if (!open) return null;
  const setSec = (v: SectionId) => setSecState((lastSection = v));
  const close = () => useEditor.setState({ settingsOpen: false });
  return (
    <div className="dialog-backdrop" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div className="dialog settings-dialog" role="dialog" aria-modal="true" aria-label="Настройки">
        <div className="flyout-head">
          <h3>Настройки</h3>
          <button className="icon-btn" onClick={close} title="Закрыть (Esc)" aria-label="Закрыть">
            <Icon name="close" size={16} />
          </button>
        </div>
        <div className="settings-body">
          <nav className="settings-nav">
            {SECTIONS.map((x) => (
              <button aria-pressed={!!(sec === x.id)} key={x.id} className={sec === x.id ? 'active' : ''} onClick={() => setSec(x.id)}>
                {x.id === 'lang' && <Icon name="globe" size={16} />}
                {x.label}
              </button>
            ))}
          </nav>
          <section className="settings-page">
            {sec === 'plan' && <PlanSettings />}
            {sec === 'draw' && <DrawSettings />}
            {sec === 'checks' && <CheckSettings />}
            {sec === 'display' && <DisplaySettings />}
            {sec === 'layers' && (
              <>
                <p className="muted small">То же, что панель «Слои» у угла чертежа.</p>
                <LayersList />
              </>
            )}
            {sec === 'underlay' && <UnderlaySettings />}
            {sec === 'lang' && <LangSettings />}
          </section>
        </div>
      </div>
    </div>
  );
}

function LangSettings() {
  return (
    <div className="props">
      <LangSwitch />
      <p className="muted small">План сохранится, и программа откроется на выбранном языке. Названия, которые вы ввели сами, не меняются.</p>
    </div>
  );
}

/** Проверки: ширина прохода, рост жильцов и запас над головой. */
function CheckSettings() {
  const st = useEditor((s) => s.project.settings);
  const [h, setH] = useState(1750);
  const heights = st.userHeights ?? [];
  return (
    <div className="props">
      <div className="grid2">
        <LengthField label="Удобный проход (без замечаний) от" value={st.passageComfort} unit={st.unit} min={100} onCommit={(passageComfort) => setSettings({ passageComfort })} />
        <LengthField label="Тесно, если меньше" value={st.passageMin} unit={st.unit} min={100} onCommit={(passageMin) => setSettings({ passageMin })} />
      </div>
      <p className="muted small">Жёлтым — «узковато», красным — «тесно».</p>
      <div className="field">
        <span className="field-label">Рост жильцов</span>
        <div className="chips">
          {heights.length === 0 && <span className="muted small">не задан</span>}
          {heights.map((x, i) => (
            <span key={i} className="chip">
              {x / 10} см
              <button aria-label="Убрать" className="chip-x" title="Убрать" onClick={() => setSettings({ userHeights: heights.filter((_, j) => j !== i) })}>
                <Icon name="close" size={16} />
              </button>
            </span>
          ))}
        </div>
      </div>
      <div className="field">
        <span className="field-label">Быстро добавить</span>
        <div className="segmented wrap even">
          {[1500, 1600, 1700, 1750, 1800].map((x) => (
            <button
              key={x}
              disabled={heights.includes(x)}
              onClick={() => setSettings({ userHeights: [...heights, x].sort((a, b) => b - a) })}
              title={x === 1750 ? 'Пресет по умолчанию (170–180 см)' : undefined}
            >
              {x / 10} см
            </button>
          ))}
        </div>
        {heights.length === 0 && <p className="muted small">Пока рост не задан, проверки считают по 175 см.</p>}
      </div>
      <div className="grid2 align-end">
        <LengthField label="Свой рост" value={h} unit="cm" min={500} onCommit={setH} />
        <button onClick={() => setSettings({ userHeights: [...heights, h].sort((a, b) => b - a) })}>+ Добавить</button>
      </div>
      <LengthField label="Запас над головой" value={st.headMargin ?? 10} unit={st.unit} min={0} onCommit={(headMargin) => setSettings({ headMargin })} />
      <p className="muted small">
        Открытый фасад в проходе ниже «рост + запас» при узком проходе — критично; выше не более чем на 300 мм — замечание. Ширина прохода задаётся отдельно и не зависит от роста. Это проектная
        подсказка, а не проверка норм.
      </p>
    </div>
  );
}

const DIM_MODES: { id: DimMode; label: string; hint: string }[] = [
  { id: 'all', label: 'Все размеры', hint: 'Привязки проёмов, коробов, столешниц и точек — у всех' },
  { id: 'selected', label: 'Только выбранного', hint: 'Размеры только у выбранного объекта' },
  { id: 'none', label: 'Скрыть размеры', hint: 'Остаются длины стен и рабочие размеры при рисовании' },
];

/** Режим размеров: длины стен видны всегда; при рисовании и переносе рабочие размеры видны в любом режиме. */
export function DimModeButtons() {
  const mode = useEditor((s) => s.project.settings.dimMode ?? 'selected');
  return <SegmentedControl label="Размеры на плане" value={mode} options={DIM_MODES.map((m) => ({ value: m.id, label: m.label, title: m.hint }))} onChange={(dimMode) => setSettings({ dimMode })} />;
}

/**
 * Кнопки у угла чертежа: «…» (телефон, меню выбранного), весь план, размеры, слои, полный экран.
 * В полном экране панели спрятаны — остаётся чертёж или 3D и заметная кнопка «Выйти».
 */
/** Масштаб плана в процентах от «весь план» (ТЗ v2 §13): − / % / +; клик по проценту — вписать. */
function ZoomControls() {
  const scale = useEditor((s) => s.view.scale);
  useEditor((s) => s.viewSize);
  const fit = fitScale();
  const pct = fit ? Math.round((scale / fit.scale) * 100) : 100;
  return (
    <span className="zoom-controls" role="group" aria-label="Масштаб плана">
      <button className="corner-btn ui-icon-button" onClick={() => zoomStep(-1)} title="Уменьшить" aria-label="Уменьшить">
        <Icon name="zoomOut" size={16} />
      </button>
      <button className="corner-btn zoom-pct" onClick={fitView} title="Масштаб от «весь план»; клик — показать весь план" aria-label={`Масштаб ${pct} %, показать весь план`}>
        {pct} %
      </button>
      <button className="corner-btn ui-icon-button" onClick={() => zoomStep(1)} title="Увеличить" aria-label="Увеличить">
        <Icon name="zoomIn" size={16} />
      </button>
    </span>
  );
}

export function CanvasCorner() {
  const viewMode = useEditor((s) => s.viewMode);
  const layersOpen = useEditor((s) => s.layersOpen);
  const fullscreen = useEditor((s) => s.fullscreen);
  const selected = useEditor((s) => s.selection.kind !== 'none');
  const toggleFull = () => useEditor.setState({ fullscreen: !fullscreen, layersOpen: false, contextMenu: null });
  if (fullscreen) {
    return (
      <div className="canvas-corner">
        {viewMode === '2d' && <ZoomControls />}
        {viewMode === '2d' && (
          <button className="corner-btn ui-icon-button" onClick={fitView} title="Показать весь план" aria-label="Показать весь план">
            <Icon name="fit-plan" size={16} />
          </button>
        )}
        <button className="corner-btn exit-full" onClick={toggleFull} title="Вернуть панели (Esc)">
          <Icon name="exitFullscreen" size={16} /> <span>Выйти из полного экрана</span>
        </button>
      </div>
    );
  }
  return (
    <div className="canvas-corner">
      {viewMode === '2d' && selected && (
        <button
          className="corner-btn show-sm"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            openSelectionMenu(r.right - 240, r.bottom + 6);
          }}
          title="Действия с выбранным"
          aria-label="Действия с выбранным"
        >
          <Icon name="more" size={16} />
        </button>
      )}
      {viewMode === '2d' && <ZoomControls />}
      {viewMode === '2d' && (
        <button className="corner-btn ui-icon-button" onClick={fitView} title="Показать весь план" aria-label="Показать весь план">
          <Icon name="fit-plan" size={16} />
        </button>
      )}
      {viewMode === '2d' && <DimModeMenu />}
      {viewMode === '2d' && <EngLegend />}
      <button
        aria-pressed={!!layersOpen}
        className={`corner-btn layers-toggle ${layersOpen ? 'active' : ''}`}
        onClick={() => useEditor.setState((s) => ({ layersOpen: !s.layersOpen }))}
        title="Слои: показать, скрыть, заблокировать; свои слои"
        aria-label="Слои"
      >
        <Icon name="layers" size={16} /> <span className="hide-sm">Слои</span>
      </button>
      <button className="corner-btn ui-icon-button" onClick={toggleFull} title="Полный экран: только чертёж или 3D, панели спрятаны" aria-label="Полный экран">
        <Icon name="fullscreen" size={16} />
      </button>
    </div>
  );
}

function DimModeMenu() {
  const mode = useEditor((s) => s.project.settings.dimMode ?? 'selected');
  return (
    <DropMenu
      btnClass="corner-btn"
      alignRight
      title="Размеры: все / только выбранного / скрыть"
      button={
        <>
          <Icon name="numeric-dimension" size={16} /> <span className="hide-sm">Размеры</span>
        </>
      }
    >
      {DIM_MODES.map((m) => (
        <button aria-pressed={!!(mode === m.id)} key={m.id} className={mode === m.id ? 'active' : ''} title={m.hint} onClick={() => setSettings({ dimMode: m.id })}>
          {m.label}
        </button>
      ))}
      <p className="muted small menu-note">Длины стен видны всегда.</p>
    </DropMenu>
  );
}
