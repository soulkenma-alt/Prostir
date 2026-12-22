// Панели столешницы: инструмент (по модулям), свойства (стороны, углы, вырезы, закрепления).
import { useMemo, useState } from 'react';
import { Icon } from '../icons';
import { LayerAssign } from '../LayersPanel';
import { GoodsShopSection } from '../PriceLinkFields';
import { SlabsBlock } from '../EstimateParts';
import {
  CUTOUT_NAMES,
  addCutout,
  addSeam,
  applyCtRebuild,
  deleteSeam,
  detachCountertop,
  previewCtRebuild,
  updateSeam,
  removeCtVertex,
  setCtEdgeLength,
  toggleCtCornerLock,
  toggleCtEdgeLock,
  updateCountertopAction,
  updateCutout,
  centerCutoutOnCabinet,
} from '../../commands/countertopActions';
import { CT_DEFAULT, ctAngle, ctArea, ctCornerLocked, ctEdge } from '../../geometry/kitchen/countertop';
import { CT_STATE_NAMES, concaveVertices, ctState, rebuildCountertop } from '../../geometry/kitchen/countertopBuild';
import { CT_LINK_HINT, CT_LINK_NAMES, ctLinkOf } from '../../geometry/kitchen/countertopLink';
import { getActiveVariant } from '../../model/factory';
import { formatArea } from '../../model/units';
import type { Countertop, CountertopCutout, CountertopSeam, Id } from '../../model/types';
import { setSelection, useEditor } from '../../store/editor';
import { LengthField, Section, SectionGroup, TextField } from '../fields';
import { materialDef } from '../../model/materials';
import { MaterialPicker } from '../MaterialPicker';

/** Параметры инструмента «Столешница». */
export function CountertopToolPanel() {
  return (
    <div className="props">
      <p className="muted small">Обведите контур кликами (прямая, Г, П или любая форма). Длину участка можно ввести с клавиатуры. Точки прилипают к стенам, шкафам и коробам.</p>
      <p className="muted small">Контур «по нижним модулям» — в каталоге: Мебель → Кухня → Столешницы.</p>
    </div>
  );
}

export function CountertopProps({ id }: { id: Id }) {
  const project = useEditor((s) => s.project);
  const selection = useEditor((s) => s.selection);
  const [from, setFrom] = useState<'auto' | 'start' | 'end'>('auto');
  const c = getActiveVariant(project).countertops?.[id];
  if (!c) return null;
  const unit = project.settings.unit;
  const lock90 = project.settings.lock90;
  const part = selection.kind === 'countertop' ? selection.part : undefined;
  const set = (p: Parameters<typeof updateCountertopAction>[1], label: string) => updateCountertopAction(id, p, label);
  const selEdge = part?.kind === 'edge' ? part.index : -1;
  const selVertex = part?.kind === 'vertex' ? part.index : -1;
  const selCut = part?.kind === 'cutout' ? c.cutouts.find((x) => x.id === part.id) : undefined;
  return (
    <div className="props">
      <TextField label="Название" value={c.name} onCommit={(name) => set({ name }, 'Название столешницы')} />
      <div className="dim-fields">
        <LengthField label="Толщина" value={c.thickness} unit={unit} min={4} onCommit={(thickness) => set({ thickness }, 'Толщина столешницы')} />
        <LengthField label="Низ от пола" value={c.elevation} unit={unit} min={0} onCommit={(elevation) => set({ elevation }, 'Высота столешницы')} />
      </div>
      <p className="muted small">
        Площадь {formatArea(ctArea(c))} · сторон {c.points.length} · вырезов {c.cutouts.length}.
      </p>
      <CtSourceBlock c={c} />
      {/* ТЗ «Регрессии» §13.9: выбрали на плане сторону / угол / вырез — открыт его раздел */}
      <SectionGroup key={`${id}:${part?.kind ?? ''}`} initial={part?.kind === 'edge' ? 'Стороны' : part?.kind === 'vertex' ? 'Углы' : part?.kind === 'cutout' ? 'Вырезы' : null}>
        <Section title="Материал и цвет" summary={materialDef(c.material)?.name ?? (c.color ? 'свой цвет' : 'по умолчанию')}>
          <MaterialPicker
            label="Материал"
            material={c.material}
            color={c.color}
            inherit={{
              color: CT_DEFAULT,
              source: 'default',
              label: 'по умолчанию',
            }}
            onMaterial={(material) => set({ material }, 'Материал столешницы')}
            onColor={(color) => set({ color, material: undefined }, 'Цвет столешницы')}
            onReset={() => set({ color: undefined, material: undefined }, 'Столешница: цвет по умолчанию')}
          />
        </Section>
        <Section title="Стороны" summary="длины и закрепления">
          <div className="field">
            <span className="field-label">Стороны: булавка — на месте (длина может меняться), замок — длина</span>
            <div className="segmented">
              {(['auto', 'start', 'end'] as const).map((f) => (
                <button aria-pressed={!!(from === f)} key={f} className={from === f ? 'active' : ''} onClick={() => setFrom(f)} title="Какой конец двигается при вводе длины">
                  {f === 'auto' ? 'длина: авто' : f === 'start' ? 'тянуть начало' : 'тянуть конец'}
                </button>
              ))}
            </div>
          </div>
          {c.points.map((_, k) => {
            const e = ctEdge(c, k);
            const lk = c.edgeLocks[k] ?? {};
            return (
              <div key={k} className={`ct-row ${selEdge === k ? 'active' : ''}`}>
                <button
                  className="ct-num"
                  onClick={() =>
                    setSelection({
                      kind: 'countertop',
                      id,
                      part: { kind: 'edge', index: k },
                    })
                  }
                  title="Выбрать сторону"
                >
                  {k + 1}
                </button>
                <LengthField label="" value={e.length} unit={unit} min={10} onCommit={(L) => setCtEdgeLength(id, k, L, from)} />
                <button aria-pressed={!!lk.pos} className={`ct-lock ${lk.pos ? 'active' : ''}`} onClick={() => toggleCtEdgeLock(id, k, 'pos')} title="Закрепить положение стороны">
                  📌
                </button>
                <button aria-pressed={!!lk.len} className={`ct-lock ${lk.len ? 'active' : ''}`} onClick={() => toggleCtEdgeLock(id, k, 'len')} title="Закрепить длину стороны">
                  <Icon name="lock" size={16} />
                </button>
              </div>
            );
          })}
        </Section>
        <Section title="Углы">
          <div className="field">
            <span className="field-label">∟ — угол держится при правке</span>
          </div>
          {c.points.map((_, i) => {
            const lockedNow = ctCornerLocked(c, i, lock90);
            const a = ctAngle(c, i);
            return (
              <div key={i} className={`ct-row ${selVertex === i ? 'active' : ''}`}>
                <button
                  className="ct-num"
                  onClick={() =>
                    setSelection({
                      kind: 'countertop',
                      id,
                      part: { kind: 'vertex', index: i },
                    })
                  }
                >
                  {i + 1}
                </button>
                <span className="ct-angle">{(Math.round(a * 10) / 10).toString().replace('.', ',')}°</span>
                <button aria-pressed={!!lockedNow} className={`ct-lock ${lockedNow ? 'active' : ''}`} onClick={() => toggleCtCornerLock(id, i, lockedNow)} title="Закрепить / открепить угол">
                  ∟
                </button>
                <button aria-label="Удалить точку" className="ct-lock" onClick={() => removeCtVertex(id, i)} title="Удалить точку" disabled={c.points.length <= 3}>
                  <Icon name="close" size={16} />
                </button>
              </div>
            );
          })}
        </Section>
        <Section title="Вырезы" summary={c.cutouts.length ? c.cutouts.map((x) => CUTOUT_NAMES[x.kind]).join(', ') : 'нет'}>
          <div className="field">
            <div className="segmented wrap">
              <button onClick={() => addCutout(id, 'sink')}>+ Мойка</button>
              <button onClick={() => addCutout(id, 'hob')}>+ Варочная</button>
              <button onClick={() => addCutout(id, 'other')}>+ Другой</button>
            </div>
          </div>
          {c.cutouts.map((x) => (
            <button
              key={x.id}
              className={`ct-cut ${selCut?.id === x.id ? 'active' : ''}`}
              onClick={() =>
                setSelection({
                  kind: 'countertop',
                  id,
                  part: { kind: 'cutout', id: x.id },
                })
              }
            >
              {CUTOUT_NAMES[x.kind]} {Math.round(x.width)}×{Math.round(x.shape === 'round' ? x.width : x.depth)} — сторона {x.edge + 1}
            </button>
          ))}
          {selCut && <CutoutEditor id={id} cut={selCut} sides={c.points.length} />}
        </Section>
        <Section title="Швы и слой">
          <SeamsBlock c={c} />
          <LayerAssign kind="countertops" ids={[id]} />
        </Section>
        <Section title="Смета: плиты и швы">
          <SlabsBlock ctIds={[id]} apronIds={[]} compact />
        </Section>
        <GoodsShopSection target="countertop" id={id} />
      </SectionGroup>
    </div>
  );
}

function CutoutEditor({ id, cut, sides }: { id: Id; cut: CountertopCutout; sides: number }) {
  const unit = useEditor((s) => s.project.settings.unit);
  const up = (p: Partial<CountertopCutout>) => updateCutout(id, cut.id, p);
  return (
    <div className="ct-cut-editor">
      <div className="segmented">
        {(['sink', 'hob', 'other'] as const).map((k) => (
          <button aria-pressed={!!(cut.kind === k)} key={k} className={cut.kind === k ? 'active' : ''} onClick={() => up({ kind: k })}>
            {CUTOUT_NAMES[k]}
          </button>
        ))}
      </div>
      <div className="segmented">
        <button aria-pressed={!!(cut.shape === 'rect')} className={cut.shape === 'rect' ? 'active' : ''} onClick={() => up({ shape: 'rect' })}>
          прямоугольный
        </button>
        <button aria-pressed={!!(cut.shape === 'round')} className={cut.shape === 'round' ? 'active' : ''} onClick={() => up({ shape: 'round' })}>
          круглый
        </button>
      </div>
      {cut.kind === 'sink' && (
        <div className="segmented wrap">
          {(
            [
              [undefined, 'не решено'],
              ['inset', 'врезная'],
              ['overlay', 'накладная'],
              ['undermount', 'подстольная'],
            ] as const
          ).map(([m, label]) => (
            <button aria-pressed={!!(cut.mount === m)} key={label} className={cut.mount === m ? 'active' : ''} onClick={() => up({ mount: m })}>
              {label}
            </button>
          ))}
        </div>
      )}
      <div className="grid2">
        <LengthField label={cut.shape === 'round' ? 'Диаметр' : 'Ширина'} value={cut.width} unit={unit} min={50} onCommit={(width) => up({ width })} />
        {cut.shape === 'rect' && <LengthField label="Глубина" value={cut.depth} unit={unit} min={50} onCommit={(depth) => up({ depth })} />}
        <LengthField label="От начала стороны" value={cut.along - cut.width / 2} unit={unit} min={0} onCommit={(d) => up({ along: d + cut.width / 2 })} />
        <LengthField label="От края стороны" value={cut.inset} unit={unit} min={0} onCommit={(inset) => up({ inset })} />
      </div>
      <div className="floor-actions">
        <button onClick={() => centerCutoutOnCabinet(id, cut.id)} title="Сдвинуть вырез вдоль стороны так, чтобы его центр совпал с центром шкафа под ним">
          По центру шкафа под ним
        </button>
      </div>
      <label className="field">
        <span className="field-label">Сторона (от неё меряется)</span>
        <select value={cut.edge} onChange={(e) => up({ edge: Number(e.target.value) })}>
          {Array.from({ length: sides }, (_, k) => (
            <option key={k} value={k}>
              {k + 1}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

/** Состояние «по модулям / правлена / ручная», пересчёт с предпросмотром (изменения и что не перенесётся). */
function CtSourceBlock({ c }: { c: Countertop }) {
  const project = useEditor((s) => s.project);
  const pending = useEditor((s) => s.ctRebuild === c.id);
  const v = getActiveVariant(project);
  const st = ctState(c);
  const r = useMemo(() => (pending ? rebuildCountertop(v, c, () => 'p') : null), [pending, v, c]);
  if (st === 'manual') return <p className="muted small">Состояние: {CT_STATE_NAMES.manual}. Тяните сторону — удлинить/укоротить, вершину — изменить форму. Двойной клик по стороне — новая точка.</p>;
  return (
    <div className="field ct-source">
      <span className="field-label">
        Состояние: {CT_STATE_NAMES[st]} · модулей {c.source!.items.filter((x) => v.furniture[x]).length}, свес {Math.round(c.source!.overhang)} мм
      </span>
      <span className="field-label">Связь столешницы со шкафами</span>
      <div className="segmented wrap" role="radiogroup" aria-label="Связь столешницы со шкафами">
        {(['auto', 'edits', 'independent'] as const).map((m) => (
          <button
            key={m}
            role="radio"
            aria-checked={ctLinkOf(c) === m}
            className={ctLinkOf(c) === m ? 'active' : ''}
            onClick={() => updateCountertopAction(c.id, { link: m }, 'Связь столешницы со шкафами')}
          >
            {CT_LINK_NAMES[m]}
          </button>
        ))}
      </div>
      <p className="muted small">{CT_LINK_HINT[ctLinkOf(c)]}</p>
      {!r && (
        <div className="segmented wrap">
          <button onClick={() => previewCtRebuild(c.id)} title="Показать, что изменится, — применяется только по кнопке">
            Пересчитать по модулям…
          </button>
          <button onClick={() => detachCountertop(c.id)} title="Контур остаётся, модули больше её не касаются">
            Сделать ручной
          </button>
        </div>
      )}
      {r && (
        <div className="kb-seg">
          {r.error && <p className="warn-text small">{r.error}</p>}
          {r.changes.map((t) => (
            <p key={t} className="small">
              • {t}
            </p>
          ))}
          {r.losses.map((t) => (
            <p key={t} className="warn-text small">
              ⚠ {t}
            </p>
          ))}
          <p className="muted small">На плане — новый контур (синим). Материал, толщина, вырезы, закрепления и стыки переносятся.</p>
          <div className="btn-row">
            <button className="primary" disabled={!!r.error} onClick={applyCtRebuild}>
              {r.losses.length ? 'Применить, ручное не сохранится' : 'Применить'}
            </button>
            <button onClick={() => previewCtRebuild(null)}>Отмена</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Стыки плит и декоративные швы. */
function SeamsBlock({ c }: { c: Countertop }) {
  const selection = useEditor((s) => s.selection);
  const unit = useEditor((s) => s.project.settings.unit);
  const part = selection.kind === 'countertop' ? selection.part : undefined;
  const concave = concaveVertices(c);
  const edge = part?.kind === 'edge' ? part.index : -1;
  const free = concave.filter((i) => !(c.seams ?? []).some((s) => 'vertex' in s.at && s.at.vertex === i));
  return (
    <div className="field">
      <span className="field-label">Стыки плит и швы</span>
      <p className="muted small">Стык — две плиты (конструктивно), шов — линия на одной плите. Длину листа уточните у изготовителя: монолит любой длины не получится.</p>
      <div className="segmented wrap">
        {free.length > 0 && <button onClick={() => addSeam(c.id, { vertex: free[0], dir: 0 })}>＋ Стык у угла {free[0] + 1}</button>}
        {edge >= 0 && (
          <button
            onClick={() =>
              addSeam(c.id, {
                edge,
                along: Math.round(ctEdge(c, edge).length / 2),
              })
            }
          >
            ＋ Стык на стороне {edge + 1}
          </button>
        )}
        {free.length === 0 && edge < 0 && <span className="muted small">Выберите сторону (номер в списке) — стык поперёк неё</span>}
      </div>
      {(c.seams ?? []).map((s) => (
        <div key={s.id} className="kb-slot">
          <select
            value={s.kind}
            onChange={(e) =>
              updateSeam(c.id, s.id, {
                kind: e.target.value as CountertopSeam['kind'],
              })
            }
          >
            <option value="joint">стык плит</option>
            <option value="visual">шов (одна плита)</option>
          </select>
          {'vertex' in s.at ? (
            <button
              className="small-btn"
              title="Продолжение другой стороны угла"
              onClick={() =>
                updateSeam(c.id, s.id, {
                  at: {
                    vertex: (s.at as { vertex: number }).vertex,
                    dir: (s.at as { dir: 0 | 1 }).dir === 0 ? 1 : 0,
                  },
                })
              }
            >
              угол {s.at.vertex + 1} ↻
            </button>
          ) : (
            <LengthField
              label={`от начала стороны ${s.at.edge + 1}`}
              value={s.at.along}
              unit={unit}
              min={1}
              onCommit={(along) =>
                updateSeam(c.id, s.id, {
                  at: { edge: (s.at as { edge: number }).edge, along },
                })
              }
            />
          )}
          <button aria-label="Убрать" className="ct-lock" title="Убрать" onClick={() => deleteSeam(c.id, s.id)}>
            <Icon name="close" size={16} />
          </button>
        </div>
      ))}
    </div>
  );
}
