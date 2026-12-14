// Итоги демонтажа / монтажа относительно исходной планировки (ТЗ п. 16) — рядом с планом, пока включён показ.
import { diffTotals, rebuildDiff } from '../geometry/rebuildDiff';
import { Icon } from './icons';
import { getActiveVariant } from '../model/factory';
import { COLORS } from '../render/style';
import { useEditor } from '../store/editor';
import { furnitureDiff, FURN_STATUS_NAMES, FURN_STATUSES, type FurnStatus } from '../model/furnitureStatus';
import { restoreRemoved } from '../commands/furnitureStatusActions';

const num = (x: number, d = 2) => x.toFixed(d).replace('.', ',');

export function RebuildLegend() {
  const on = useEditor((s) => s.rebuildView);
  const project = useEditor((s) => s.project);
  if (!on) return null;
  const plan = getActiveVariant(project);
  const base = project.variants.find((v) => v.id === project.baselineVariantId);
  const close = () => useEditor.setState({ rebuildView: false });
  const head = (
    <div className="rebuild-head">
      <b>Демонтаж / монтаж</b>
      <button aria-label="Скрыть" className="icon-btn" onClick={close} title="Скрыть">
        <Icon name="close" size={16} />
      </button>
    </div>
  );
  if (!base || base.id === plan.id)
    return (
      <div className="rebuild-legend">
        {head}
        <p className="muted small">
          {base
            ? 'Это исходная планировка — выберите другой вариант, чтобы увидеть, что в нём снести и что построить.'
            : 'Исходная планировка не отмечена (меню варианта → «Зафиксировать как исходную»).'}
        </p>
      </div>
    );
  const d = rebuildDiff(base, plan);
  const t = diffTotals(d);
  const sw = (c: string, fill: string, dashed?: boolean) => <span className="rebuild-sw" style={{ borderColor: c, background: fill, borderStyle: dashed ? 'dashed' : 'solid' }} />;
  return (
    <div className="rebuild-legend">
      {head}
      <p className="muted small">
        «{plan.name}» по сравнению с «{base.name}»
      </p>
      {d.empty ? (
        <p className="small">Стены и проёмы не отличаются от исходной.</p>
      ) : (
        <table className="rebuild-table">
          <tbody>
            <tr>
              <td>{sw(COLORS.warn, COLORS.warnFill, true)} Снести стен</td>
              <td>{d.demolish.length ? `${num(t.demolishLength)} м · ${num(d.demolish.reduce((s, p) => s + p.volume, 0) / 1e9)} м³` : '—'}</td>
            </tr>
            <tr>
              <td>{sw(COLORS.warn, COLORS.warnFill)} Пробить проёмов</td>
              <td>{d.cuts.length ? `${d.cuts.length} · ${num(d.cuts.reduce((s, c) => s + c.area, 0) / 1e6)} м²` : '—'}</td>
            </tr>
            <tr>
              <td>{sw(COLORS.mount, COLORS.mountFill)} Построить стен</td>
              <td>{d.mount.length ? `${num(t.mountLength)} м · ${num(d.mount.reduce((s, p) => s + p.length * p.height, 0) / 1e6)} м² стены` : '—'}</td>
            </tr>
            <tr>
              <td>{sw(COLORS.mount, COLORS.mountFill)} Заделать проёмов</td>
              <td>{d.fills.length ? `${d.fills.length} · ${num(d.fills.reduce((s, c) => s + c.area, 0) / 1e6)} м²` : '—'}</td>
            </tr>
          </tbody>
        </table>
      )}
      {d.bearingTouched && <p className="warn-text small">⚠ Затронуты несущие стены — нужен проект и согласование с конструктором.</p>}
      <FurnitureStatusBlock base={base} plan={plan} />
      <p className="muted small">
        Длина — площадь участка в плане / толщину, объём сноса — с вычетом проёмов; площадь новой стены — без вычета проёмов. В строках выше — только стены и проёмы; мебель — отдельно, отделка и
        инженерия не входят.
      </p>
    </div>
  );
}

/** Мебель относительно исходной (п. 17) — отдельно от стен: фильтры статусов, число предметов, удаляемые — «Вернуть». */
function FurnitureStatusBlock({ base, plan }: { base: Parameters<typeof furnitureDiff>[0]; plan: Parameters<typeof furnitureDiff>[1] }) {
  const show = useEditor((s) => s.rebuildFurn);
  const d = furnitureDiff(base, plan);
  const toggle = (k: FurnStatus) => useEditor.setState({ rebuildFurn: { ...show, [k]: !show[k] } });
  const sw: Record<FurnStatus, { c: string; fill: string; dashed?: boolean }> = {
    keep: { c: '#9aa3b2', fill: 'transparent' },
    move: { c: '#7d8798', fill: 'transparent', dashed: true },
    remove: { c: COLORS.warn, fill: COLORS.warnFill, dashed: true },
    new: { c: COLORS.mount, fill: 'transparent' },
  };
  return (
    <div className="rebuild-furn">
      <b className="small">Мебель</b>
      {FURN_STATUSES.map((k) => (
        <label key={k} className="check small">
          <input type="checkbox" checked={show[k]} onChange={() => toggle(k)} />
          <span className="rebuild-sw" style={{ borderColor: sw[k].c, background: sw[k].fill, borderStyle: sw[k].dashed ? 'dashed' : 'solid' }} /> {FURN_STATUS_NAMES[k]}: {d.counts[k]}
        </label>
      ))}
      {show.remove && d.removed.length > 0 && (
        <ul className="rebuild-removed small">
          {d.removed.map((f) => (
            <li key={f.id}>
              {f.name}{' '}
              <button className="link-btn" onClick={() => restoreRemoved(f.id)} title="Вернуть предмет в этот вариант на исходное место">
                Вернуть
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
