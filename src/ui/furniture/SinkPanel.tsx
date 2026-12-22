// «Под мойку» в «Конструкции» шкафа: назначение, мойка (чаши, глубина чаши, положение — своё или по вырезу),
// защищённые объёмы (пример редактора / свои), трубы из точек плана, «сверено с паспортами», проверки.
import { centerCutoutOnCabinet } from '../../commands/countertopActions';
import { linkSink, patchSink, setSinkAssigned, setSinkVolume } from '../../commands/sinkActions';
import { getActiveVariant } from '../../model/factory';
import { type CabinetSpec } from '../../model/cabinet';
import { canHostSink, type SinkBox, type SinkVolumeKind } from '../../model/sink';
import type { FurnitureItem } from '../../model/types';
import { sinkCutoutsOver, sinkIssues, sinkPlace, sinkVolumes, type SinkVolume } from '../../geometry/kitchen/sink';
import { useEditor } from '../../store/editor';
import { Check, LengthField } from '../fields';

const SOURCE: Record<SinkVolume['source'], string> = { example: 'пример редактора', manual: 'свой размер', points: 'по точке на плане', sink: 'мойка' };
const mm = (x: number) => Math.round(x);

export function SinkPanel({ f, c }: { f: FurnitureItem; c: CabinetSpec }) {
  const unit = useEditor((s) => s.project.settings.unit);
  const v = useEditor((s) => getActiveVariant(s.project));
  if (!canHostSink(c, f.tier)) return null;
  const sink = c.sink;
  return (
    <div className="field sink-panel">
      <Check label="Шкаф под мойку" checked={!!sink} onChange={(on) => setSinkAssigned(f.id, on)} />
      {!sink && <p className="muted small">Назначение обычного нижнего шкафа: мойка над ним, сифон и шланги внутри — их место проверяется у полок и ящиков.</p>}
      {sink && <SinkBody f={f} c={c} unit={unit} v={v} />}
    </div>
  );
}

function SinkBody({ f, c, unit, v }: { f: FurnitureItem; c: CabinetSpec; unit: ReturnType<typeof useEditor.getState>['project']['settings']['unit']; v: ReturnType<typeof getActiveVariant> }) {
  const sink = c.sink!;
  const pl = sinkPlace(v, f, sink);
  const over = sinkCutoutsOver(v, f);
  const vols = sinkVolumes(v, f, c);
  const issues = sinkIssues(v, { ...f, cabinet: c });
  const crit = issues.filter((x) => x.level === 'critical');
  const notes = issues.filter((x) => x.level === 'note');
  const editable = vols.filter((x) => x.kind !== 'bowl' && x.kind !== 'pipe');
  const pipes = vols.filter((x) => x.kind === 'pipe');
  const removed = (['siphon', 'hoses', 'filter', 'disposer'] as SinkVolumeKind[]).filter(
    (k) => sink.volumes?.[k] === null && (k === 'siphon' || k === 'hoses' || (k === 'filter' && sink.filter) || (k === 'disposer' && sink.disposer)),
  );
  const setBox = (vol: SinkVolume, patch: Partial<SinkBox>) => setSinkVolume(f.id, vol.kind as SinkVolumeKind, { ...vol.box, ...patch }, `${vol.name}: размер`);
  return (
    <>
      <div className="field">
        <span className="field-label">Чаш</span>
        <div className="segmented">
          {([1, 2] as const).map((n) => (
            <button aria-pressed={!!(sink.bowls === n)} key={n} className={sink.bowls === n ? 'active' : ''} onClick={() => patchSink(f.id, { bowls: n }, 'Чаш мойки')}>
              {n}
            </button>
          ))}
        </div>
      </div>
      <LengthField label="Глубина чаши (от верха столешницы)" value={sink.bowlDepth} unit={unit} min={60} onCommit={(bowlDepth) => patchSink(f.id, { bowlDepth }, 'Глубина чаши')} />
      {pl.link === 'ok' ? (
        <div className="field">
          <p className="small">
            По вырезу «мойка» столешницы «{pl.countertop?.name}»: {mm(pl.width)} × {mm(pl.depth)} мм, {mm(pl.x) === 0 ? 'по центру шкафа' : `от левого края шкафа ${mm(f.width / 2 + pl.x - pl.width / 2)} мм`}. Сдвинули вырез — мойка и объёмы под ней пересчитаются.
          </p>
          {mm(pl.x) !== 0 && sink.link && (
            <button className="small-btn" onClick={() => centerCutoutOnCabinet(sink.link!.countertopId, sink.link!.cutoutId)}>
              По центру шкафа
            </button>
          )}
          <button className="small-btn" onClick={() => linkSink(f.id, null)}>
            Отвязать от выреза
          </button>
        </div>
      ) : (
        <>
          {pl.link === 'missing' && <p className="warn-text small">Связанный вырез мойки больше не найден — мойка по своим размерам.</p>}
          <div className="grid2">
            <LengthField label="От левого края шкафа" value={f.width / 2 + sink.x - sink.width / 2} unit={unit} min={-5000} onCommit={(d) => patchSink(f.id, { x: d - f.width / 2 + sink.width / 2 }, 'Положение мойки')} />
            <LengthField label="Ширина мойки" value={sink.width} unit={unit} min={200} onCommit={(width) => patchSink(f.id, { width }, 'Размер мойки')} />
            <LengthField label="Глубина мойки (в плане)" value={sink.depth} unit={unit} min={200} onCommit={(depth) => patchSink(f.id, { depth }, 'Размер мойки')} />
          </div>
          {sink.x !== 0 && (
            <button className="small-btn" onClick={() => patchSink(f.id, { x: 0 }, 'Мойка по центру шкафа')}>
              По центру шкафа
            </button>
          )}
          {over.length > 0 && (
            <button className="small-btn" onClick={() => linkSink(f.id, over[0])}>
              Связать с вырезом мойки над шкафом
            </button>
          )}
          {!over.length && <p className="muted small">Вырез «мойка» в столешнице над этим шкафом не найден — положение задано здесь.</p>}
        </>
      )}
      <div className="grid2">
        <Check label="Фильтр" checked={!!sink.filter} onChange={(filter) => patchSink(f.id, { filter: filter || undefined }, 'Фильтр под мойкой')} />
        <Check label="Измельчитель" checked={!!sink.disposer} onChange={(disposer) => patchSink(f.id, { disposer: disposer || undefined }, 'Измельчитель')} />
      </div>

      <span className="field-label">Защищённые объёмы под мойкой</span>
      {editable.map((vol) => (
        <details key={vol.key} className="cab-more sink-vol">
          <summary>
            {vol.name}: {mm(vol.box.x1 - vol.box.x0)} × {mm(vol.box.y1 - vol.box.y0)} × {mm(vol.box.z1 - vol.box.z0)} <span className="muted small">— {SOURCE[vol.source]}</span>
          </summary>
          <div className="props">
            <div className="grid2">
              <LengthField
                label="Ширина"
                value={vol.box.x1 - vol.box.x0}
                unit={unit}
                min={20}
                onCommit={(w) => setBox(vol, { x0: (vol.box.x0 + vol.box.x1) / 2 - w / 2, x1: (vol.box.x0 + vol.box.x1) / 2 + w / 2 })}
              />
              <LengthField
                label="От левого края шкафа"
                value={f.width / 2 + vol.box.x0}
                unit={unit}
                min={-5000}
                onCommit={(d) => setBox(vol, { x0: d - f.width / 2, x1: d - f.width / 2 + vol.box.x1 - vol.box.x0 })}
              />
              <LengthField label="Глубина от задней стенки" value={vol.box.y1 - vol.box.y0} unit={unit} min={20} onCommit={(d) => setBox(vol, { y1: vol.box.y0 + d })} />
              <LengthField label="Низ от пола" value={vol.box.z0} unit={unit} min={0} onCommit={(z0) => setBox(vol, { z0, z1: Math.max(z0 + 20, vol.box.z1) })} />
              <LengthField label="Верх от пола" value={vol.box.z1} unit={unit} min={20} onCommit={(z1) => setBox(vol, { z1: Math.max(vol.box.z0 + 20, z1) })} />
            </div>
            <div className="segmented wrap">
              {vol.source === 'manual' && <button onClick={() => setSinkVolume(f.id, vol.kind as SinkVolumeKind, undefined, `${vol.name}: пример`)}>Вернуть пример</button>}
              <button onClick={() => setSinkVolume(f.id, vol.kind as SinkVolumeKind, null, `${vol.name}: убрать`)}>Убрать</button>
            </div>
          </div>
        </details>
      ))}
      {removed.map((k) => (
        <button key={k} className="small-btn" onClick={() => setSinkVolume(f.id, k, undefined, 'Вернуть объём')}>
          ＋ {k === 'siphon' ? 'Сифон' : k === 'hoses' ? 'Шланги' : k === 'filter' ? 'Фильтр' : 'Измельчитель'} (пример)
        </button>
      ))}
      {pipes.length ? (
        <p className="muted small">Трубы по точкам плана: {pipes.map((p) => `${p.name.replace(/^Выход трубы: /, '')} на ${mm((p.box.z0 + p.box.z1) / 2)}`).join(', ')}.</p>
      ) : (
        <p className="warn-text small">Коммуникации не указаны: точек воды и канализации у шкафа на плане нет — пересечения с трубами не проверены.</p>
      )}
      <Check label="Размеры сверены с паспортами (мойка, сифон, фильтр)" checked={!!sink.verified} onChange={(verified) => patchSink(f.id, { verified: verified || undefined }, 'Монтаж мойки')} />
      {!sink.verified && <p className="muted small">Пока не отмечено — «монтаж не проверен»: размеры объёмов — пример редактора, не паспорт.</p>}
      {crit.map((x) => (
        <p key={x.key} className="warn-text small">
          ⚠ {x.text}
        </p>
      ))}
      {!crit.length && <p className="muted small">Пересечений с полками, ящиками и корпусом нет (ящики проверены на всём ходе).</p>}
      {notes.length > 0 && <p className="muted small">Замечаний: {notes.length} — в списке ⚠.</p>}
      <p className="muted small">Ящик под мойкой: вставьте зону «Ящик» и включите у неё «П-образная выемка» — карман вокруг сифона.</p>
    </>
  );
}
