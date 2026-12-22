// Переключатель вариантов расстановки в верхней полосе и окно сравнения.
import { useState } from 'react';
import { addVariant, addVariantChoose, deleteVariant, fixBaseline, renameVariant, switchVariant, toggleBaselineEdit, unfixBaseline } from '../commands/variantActions';
import { ctArea } from '../geometry/kitchen/countertop';
import { getWarnings, passageRule } from '../geometry/derived';
import { routeLength } from '../geometry/eng/eng';
import { finishStats } from '../geometry/variantStats';
import { cabinetOf } from '../model/cabinet';
import { getActiveVariant } from '../model/factory';
import { useEditor } from '../store/editor';
import { DropMenu } from './Toolbar';
import { useDismiss } from './popup';
import { Icon } from './icons';

export function VariantMenu() {
  const project = useEditor((s) => s.project);
  const baselineEdit = useEditor((s) => s.baselineEdit);
  const rebuildView = useEditor((s) => s.rebuildView);
  const [compare, setCompare] = useState(false);
  const cur = getActiveVariant(project);
  const isBase = project.baselineVariantId === cur.id;
  return (
    <>
      <DropMenu
        btnClass="variant-btn"
        title={`Выбрать вариант (сейчас: ${cur.name}${isBase ? ', исходная планировка' : ''}). Несущие стены и короба общие; перегородки, границы, проёмы, мебель и инженерия — свои`}
        button={
          <>
            <Icon name="project-variants" size={18} />
            <span className="variant-name">
              {isBase && <span title={baselineEdit ? 'Исходная планировка — корректировка' : 'Исходная планировка (защищена)'}>{baselineEdit ? '✎ ' : <Icon name="lock" size={16} />}</span>}
              {cur.name}
            </span>
            <span className="variant-caret" aria-hidden="true">
              ▾
            </span>
          </>
        }
      >
        {project.variants.map((v) => (
          <button aria-pressed={!!(v.id === cur.id)} key={v.id} className={v.id === cur.id ? 'active' : ''} onClick={() => switchVariant(v.id)}>
            {v.id === cur.id ? '● ' : '○ '}
            {v.name}
            {v.id === project.baselineVariantId && <span className="menu-note"> · исходная</span>}
          </button>
        ))}
        <hr />
        <button className="menu-two" onClick={addVariantChoose} title="Выбрать, что взять из текущего варианта: мебель и столешницы, инженерия, тёплый пол, отделка. Текущий вариант не изменится">
          Новый вариант…
          <span className="menu-note">выбрать, что оставить из текущего</span>
        </button>
        <button
          className="menu-two"
          onClick={() => addVariant(false)}
          title="Копия планировки текущего варианта (стены, перегородки, проёмы, комнаты) — дальше её перегородки и проёмы меняются независимо. Мебель, столешницы, инженерия, тёплый пол и отделка не копируются"
        >
          Новый пустой вариант
          <span className="menu-note">без мебели, инженерии, тёплого пола и отделки; план тот же</span>
        </button>
        <button onClick={() => addVariant(true)} title="Всё, что есть в текущем варианте: мебель, столешницы, инженерия, тёплый пол, отделка">
          Копия текущего
        </button>
        <button onClick={renameVariant}>Переименовать</button>
        <hr />
        {isBase ? (
          <>
            <button
              className={baselineEdit ? 'active' : ''}
              aria-pressed={baselineEdit}
              onClick={toggleBaselineEdit}
              title="Разрешить правку перегородок, границ и проёмов исходной планировки (исправить обмер). Другие варианты не меняются"
            >
              {baselineEdit ? 'Закончить корректировку' : 'Скорректировать исходную'}
            </button>
            <button onClick={unfixBaseline}>Снять отметку «исходная»</button>
          </>
        ) : (
          <button className="menu-two" onClick={fixBaseline} title="Этот вариант — фактический обмерный план; с ним сравниваются остальные">
            Зафиксировать как исходную
            <span className="menu-note">{project.baselineVariantId ? 'отметка перейдёт с другого варианта' : 'перегородки, границы и проёмы — под защитой'}</span>
          </button>
        )}
        {project.baselineVariantId && !isBase && (
          <button
            className={`menu-two ${rebuildView ? 'active' : ''}`}
            aria-pressed={rebuildView}
            onClick={() => useEditor.setState({ rebuildView: !rebuildView })}
            title="Что снести и что построить по сравнению с исходной планировкой: стены, перегородки, проёмы"
          >
            {rebuildView ? '✓ ' : ''}Демонтаж / монтаж на плане
            <span className="menu-note">относительно исходной планировки</span>
          </button>
        )}
        <button onClick={deleteVariant} disabled={project.variants.length < 2}>
          Удалить текущий
        </button>
        <button onClick={() => setCompare(true)} disabled={project.variants.length < 2}>
          Сравнить варианты
        </button>
      </DropMenu>
      {compare && <CompareDialog close={() => setCompare(false)} />}
    </>
  );
}

/** Значок вариантов: два плана квартиры со сдвигом (не путать со «☰ Слои»). */

function CompareDialog({ close }: { close: () => void }) {
  const project = useEditor((s) => s.project);
  useDismiss(true, close);
  const m = (mm: number) => (Math.round(mm / 100) / 10).toString().replace('.', ',');
  const sq = (mm2: number) => (mm2 / 1e6).toFixed(1).replace('.', ',');
  const rows = project.variants.map((v) => {
    const items = Object.values(v.furniture);
    const warn = getWarnings(v, passageRule(project.settings), project.materials);
    return {
      v,
      furniture: items.length,
      cabinets: items.filter((f) => cabinetOf(f)).length,
      ct: Object.values(v.countertops ?? {}).reduce((s, c) => s + ctArea(c), 0) / 1e6,
      points: Object.keys(v.points ?? {}).length,
      routes: Object.values(v.routes ?? {}).reduce((s, r) => s + (r.zone ? 0 : routeLength(v, r, project.settings).total), 0),
      ...finishStats(project, v),
      warns: warn.filter((w) => w.level === 'critical').length,
      infos: warn.filter((w) => w.level === 'note').length,
    };
  });
  const row = (label: string, cell: (r: (typeof rows)[number]) => string, warn?: (r: (typeof rows)[number]) => boolean) => (
    <tr>
      <td>{label}</td>
      {rows.map((r) => (
        <td key={r.v.id} className={warn?.(r) ? 'warn-text' : ''}>
          {cell(r)}
        </td>
      ))}
    </tr>
  );
  const section = (label: string) => (
    <tr className="compare-section">
      <td colSpan={rows.length + 1}>{label}</td>
    </tr>
  );
  return (
    <div className="dialog-backdrop" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div className="dialog compare-dialog" role="dialog" aria-modal="true" aria-label="Сравнение вариантов">
        <div className="flyout-head">
          <h3>Сравнение вариантов</h3>
          <button className="icon-btn" onClick={close} title="Закрыть (Esc)" aria-label="Закрыть">
            <Icon name="close" size={16} />
          </button>
        </div>
        <div className="compare-wrap">
          <table className="compare">
            <thead>
              <tr>
                <th />
                {rows.map((r) => (
                  <th key={r.v.id}>
                    <button className="link-btn" onClick={() => switchVariant(r.v.id)}>
                      {r.v.name}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {section('Расстановка и инженерия (свои у варианта)')}
              {row('Предметов мебели', (r) => String(r.furniture))}
              {row('из них шкафов и модулей', (r) => String(r.cabinets))}
              {row('Столешницы, м²', (r) => r.ct.toFixed(2).replace('.', ','))}
              {row('Инженерных точек', (r) => String(r.points))}
              {row('Трассы с запасом, м', (r) => m(r.routes))}
              {section('Отделка (своя у варианта)')}
              {row('Помещений с отделкой пола', (r) => String(r.floorRooms))}
              {row('Пол по покрытиям, м²', (r) => (r.floorCats.length ? r.floorCats.map(([n, a]) => `${n} ${sq(a)}`).join(' · ') : '—'))}
              {row('Пол всего, м²', (r) => (r.floorArea ? sq(r.floorArea) : '—'))}
              {row('Стен с отделкой (сторон)', (r) => String(r.wallSides))}
              {row('Потолков с отделкой', (r) => String(r.ceilings))}
              {section('Тёплый пол (свой у варианта)')}
              {row('Зон тёплого пола', (r) => String(r.heatZones))}
              {row('Обогреваемая площадь, м²', (r) => (r.heatZones ? sq(r.heatArea) : '—'))}
              {section('Проверки')}
              {row(
                'Критичные / замечания',
                (r) => `${r.warns} / ${r.infos}`,
                (r) => r.warns > 0,
              )}
            </tbody>
          </table>
        </div>
        <p className="muted small">
          Общее во всех вариантах: стены, окна, двери, короба, комнаты. Своё у каждого: условные границы (зоны, пунктир), мебель, столешницы, инженерия, тёплый пол и отделка. Клик по названию —
          перейти к варианту.
        </p>
        <p className="muted small">
          Площади — по плану: пол — чистовая площадь участков покрытия (без коробов, без подрезки и запаса), тёплый пол — обогреваемая площадь без отступов от стен и мебели. Это не количество
          материала; цен в сравнении нет — они будут в смете.
        </p>
      </div>
    </div>
  );
}
