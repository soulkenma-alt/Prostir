// Пол в свойствах комнаты (разбор «Отделки», этап 2): сверху действующее покрытие и «Выбрать покрытие» (материал комнаты — в левой панели),
// высота чистого пола, полотно, перепады; ниже — участки и зоны; слои, раскладка, плинтус, пороги, тёплый пол — раскрываются по необходимости.
import { Fragment, useState } from 'react';
import { FloorLayoutBlock, SkirtingBlock } from './FloorLayoutPanel';
import { Icon } from './icons';
import {
  addFloorLayer,
  alignFloorLevel,
  canvasMembers,
  deleteFloorFinish,
  moveFloorLayer,
  removeFloorLayer,
  restoreStandardLayers,
  screedFor,
  setFloorMaterial,
  addFloorWithMaterial,
  updateFloorFinish,
  updateFloorLayer,
} from '../commands/floorActions';
import type { NamedRoom } from '../geometry/derived';
import { setRoomFloorBase } from '../commands/levelActions';
import { withFloorBase, doorSteps, finishRoom, floorPieces, R_LIMIT, resistanceAbove, STEP_CRITICAL, STEP_NOTE } from '../geometry/finish/floorFinish';
import { pointInPolygon } from '../geometry/polygon';
import { getActiveVariant } from '../model/factory';
import { floorBuild, type FinishMaterial, type FloorFinish, type FloorLayer, type FloorLayerKind, type FloorTarget } from '../model/finish';
import { allMaterials, CATEGORY_INFO, getMaterial, HEAT_EXAMPLE_NOTE, LAYER_KIND_NAMES } from '../model/finishCatalog';
import { formatArea } from '../model/units';
import { switchTool } from '../tools';
import { setSelection, useEditor } from '../store/editor';
import { CategoryTips } from './FinishPanels';
import { NumberField, OptNumberField, Section, SectionGroup, TextField } from './fields';
import { floorLayoutOf } from '../geometry/finish/floorLayout';
import { MatTiles, swatchStyle } from './MatTiles';
import { chooseOnLeft } from './FinishMulti';

const mm = (x: number) => `${Number(x.toFixed(1)).toString().replace('.', ',')}\u00a0мм`;

/** Что можно покрыть в комнате: вся комната, зоны, свои участки. */
interface FloorSlot {
  key: string;
  title: string;
  target: FloorTarget | null;
  finish?: FloorFinish;
  area?: number;
}

function slotsOf(room: NamedRoom): FloorSlot[] {
  const v = getActiveVariant(useEditor.getState().project);
  const floors = Object.values(v.finishes.floors);
  const pieces = floorPieces(v);
  const areaOf = (f?: FloorFinish) => (f ? pieces.filter((p) => p.finishId === f.id).reduce((s, p) => s + p.area, 0) : undefined);
  const out: FloorSlot[] = [];
  const whole = floors.find((f) => f.target.kind === 'room' && f.target.labelId === room.labelId);
  out.push({ key: 'room', title: 'Основное покрытие', target: room.labelId ? { kind: 'room', labelId: room.labelId } : null, finish: whole, area: areaOf(whole) ?? room.area });
  for (const z of room.zones) {
    const f = floors.find((x) => x.target.kind === 'zone' && x.target.labelId === z.labelId);
    out.push({ key: z.key, title: `Зона «${z.name}»`, target: z.labelId ? { kind: 'zone', labelId: z.labelId } : null, finish: f, area: areaOf(f) ?? z.area });
  }
  floors
    .filter((f) => f.target.kind === 'area' && finishRoom(v, f)?.key === room.key)
    .forEach((f, i) => out.push({ key: f.id, title: f.name ?? `Участок ${i + 1}`, target: f.target, finish: f, area: areaOf(f) }));
  return out;
}

/** Блок «Пол» в свойствах комнаты. */
export function RoomFloorBlock({ room }: { room: NamedRoom }) {
  const project = useEditor((s) => s.project);
  const focus = useEditor((s) => s.floorFocus);
  const locked = project.layers.finish?.locked;
  const slots = slotsOf(room);
  const floorMats = allMaterials(project).filter((m) => CATEGORY_INFO[m.category].surface === 'floor');
  const main = slots[0];
  const others = slots.slice(1);
  // открыт один: выбранный участок / зона (floorFocus) или основное покрытие
  const active = others.find((s) => s.finish && s.finish.id === focus) ?? (focus ? others.find((s) => s.key === focus) : undefined) ?? main;
  const mf = main.finish;
  const mm0 = getMaterial(project, mf?.materialId);
  return (
    <div className="floor-block">
      <div className={`floor-main ${active === main ? 'open' : ''}`}>
        <button className="floor-main-head" onClick={() => useEditor.setState({ floorFocus: mf?.id ?? 'room' })} title="Основное покрытие комнаты">
          <span className="mat-swatch big" style={mm0 ? swatchStyle(mm0) : { background: 'transparent', borderStyle: 'dashed' }} />
          <span className="mat-text">
            <b>{mf ? (mm0?.name ?? 'материал не выбран') : 'Покрытие не задано'}</b>
            <small>
              {main.title} · {formatArea(main.area ?? 0)}
            </small>
          </span>
        </button>
        <div className="pair-buttons">
          <button className="primary" disabled={locked || !main.target} onClick={() => chooseOnLeft('floor')} title="Материалы — в левой панели, щелчок по образцу — сразу на комнату">
            {mf ? 'Сменить покрытие' : 'Выбрать покрытие'}
          </button>
          {mm0 && <button onClick={() => setSelection({ kind: 'material', id: mm0.id })}>Свойства материала</button>}
        </div>
      </div>

      {active === main && mf && <FloorFinishEditor key={mf.id} f={mf} room={room} />}

      <div className="block-title">Участки и зоны</div>
      {!others.length && <p className="muted small">Нет — весь пол одним покрытием.</p>}
      {others.map((s) => {
        const f = s.finish;
        const m = f ? getMaterial(project, f.materialId) : undefined;
        const open = s === active;
        return (
          <div key={s.key} className={`floor-slot ${open ? 'open' : ''}`}>
            <button className="floor-slot-head" onClick={() => useEditor.setState({ floorFocus: open ? (mf?.id ?? 'room') : (f?.id ?? s.key) })} title={open ? 'Свернуть' : 'Открыть этот участок'}>
              <span className="mat-swatch" style={m ? swatchStyle(m) : { background: 'transparent', borderStyle: 'dashed' }} />
              <span className="mat-text">
                <b>{s.title}</b>
                <small>
                  {f ? (m?.name ?? 'покрытие не выбрано') : 'покрытие не задано'}
                  {s.area !== undefined ? ` · ${formatArea(s.area)}` : ''}
                </small>
              </span>
              <span className="floor-caret">{open ? '▾' : '▸'}</span>
            </button>
            {open && !f && s.target && !locked && (
              <MatTiles list={floorMats} value={undefined} label="Покрытие участка" onPick={(id) => id && useEditor.setState({ floorFocus: addFloorWithMaterial(s.target!, id, room.type) })} />
            )}
            {open && !s.target && <p className="muted small">Сначала назовите зону — покрытие привязывается к её метке.</p>}
            {open && f && <FloorFinishEditor key={f.id} f={f} room={room} />}
          </div>
        );
      })}
      <div className="floor-actions">
        <button onClick={() => switchTool('floorArea')} disabled={locked} title="Обвести часть комнаты со своим покрытием (на плане — «Обведите участок»)">
          + Добавить участок пола
        </button>
      </div>
      {locked && <p className="muted small">Слой «Отделка» заблокирован — правка покрытий недоступна.</p>}
    </div>
  );
}

const ADD_KINDS: FloorLayerKind[] = ['screed', 'waterproof', 'insulation', 'underlay', 'adhesive', 'other'];

/** Конструкция пола: высота, полотно, перепады; разделы — покрытие участка, раскладка, слои, плинтус и пороги, тёплый пол. */
function FloorFinishEditor({ f, room }: { f: FloorFinish; room: NamedRoom }) {
  const floorOpen = useEditor((s) => (s.floorFocus === f.id || (!s.floorFocus && f.target.kind === 'room') ? s.floorOpen : null));
  const project = useEditor((s) => s.project);
  const v = getActiveVariant(project);
  const floorMats = allMaterials(project).filter((m) => CATEGORY_INFO[m.category].surface === 'floor');
  const fin = getMaterial(project, f.materialId);
  const b = floorBuild(withFloorBase(v, f));
  const isRoom = f.target.kind === 'room';
  const steps = doorSteps(v).filter((s) => s.a.finishId === f.id || s.b.finishId === f.id);
  const heated = Object.values(v.heating ?? {}).some((z) => floorPieces(v).some((p) => p.finishId === f.id && p.polys.some((poly) => pointInPolygon(z.at, poly[0]))));
  const R = resistanceAbove(f, (id) => getMaterial(project, id));
  const lay = f.layout ? floorLayoutOf(v, project, f.id) : null;
  const members = f.layout ? canvasMembers(v, f.id) : [];
  const roomOf = (id: string) => floorPieces(v).find((p) => p.finishId === id)?.room.displayName ?? 'участок';
  const heatOk = !fin?.heat ? null : fin.heat.ok && R.r <= R_LIMIT;
  return (
    <div className="floor-editor">
      {f.target.kind === 'area' && <TextField label="Название участка" value={f.name ?? ''} onCommit={(name) => updateFloorFinish(f.id, { name: name.trim() || undefined }, 'Название участка')} />}
      {fin && (
        <div className="floor-mat-info">
          <p className="small floor-mat-facts">{matFacts(fin)}</p>
          <CategoryTips category={fin.category} open={false} />
        </div>
      )}
      <div className="floor-facts">
        <div className="kv">
          <span>Чистый пол от плиты</span>
          <b>{mm(b.level)}</b>
        </div>
        {members.length > 1 && (
          <div className="kv kv-list">
            <span>Полотно</span>
            {/* комната целиком на строке: «5. Ванна» не рвётся между номером и названием (14.12.2026) */}
            <b>
              {members.map((x, i) => (
                <Fragment key={x.id}>
                  {i > 0 ? ' ' : ''}
                  <span className="nowrap">
                    {i > 0 ? '+\u00a0' : ''}
                    {roomOf(x.id)}
                  </span>
                </Fragment>
              ))}
            </b>
          </div>
        )}
        {steps.map((s) => {
          const mine = s.a.finishId === f.id ? s.a : s.b;
          const other = mine === s.a ? s.b : s.a;
          const d = other.level - mine.level;
          if (Math.abs(d) < 0.5) return null;
          return (
            <div key={s.openingId} className={`kv ${Math.abs(d) >= STEP_CRITICAL ? 'warn-text' : ''}`}>
              <span>
                «{other.room.displayName}» {d > 0 ? 'выше' : 'ниже'} на {mm(Math.abs(d))}
              </span>
              <button className="link-btn nowrap no-shrink" onClick={() => setSelection({ kind: 'opening', id: s.openingId })}>
                Показать дверь
              </button>
            </div>
          );
        })}
      </div>
      <SectionGroup key={f.id + (floorOpen ?? '')} initial={floorOpen ?? (isRoom ? null : 'cover')}>
        {!isRoom && (
          <Section id="cover" title="Покрытие" summary={fin?.name ?? 'не выбрано'}>
            <MatTiles value={f.materialId} list={floorMats} label="Покрытие пола" onPick={(id) => id && setFloorMaterial(f.id, id)} />
            {fin && (
              <button className="link-btn" onClick={() => setSelection({ kind: 'material', id: fin.id })}>
                Свойства материала →
              </button>
            )}
          </Section>
        )}
        <Section id="layout" title="Раскладка" summary={lay ? `${Math.round(lay.spec.angle)}° · целых ${lay.result.full}, подрезок ${lay.result.cuts}` : f.layout ? 'не считается' : 'нет'}>
          <FloorLayoutBlock f={f} />
          {lay && <p className="muted small">На плане: выберите комнату и тяните пол мышью — полотно сдвигается; ручка ⟳ — направление рядов (Shift — шаг 15°).</p>}
        </Section>
        <Section id="layers" title="Слои и отметки" summary={`${f.layers.length} · пирог ${mm(b.thickness)}`}>
          <LayerList f={f} roomType={room.type} />
        </Section>
        {steps.length > 0 && (
          <Section id="steps" title="Перепады у дверей" summary={`${steps.length}`}>
            <StepsBlock f={f} />
          </Section>
        )}
        <Section id="skirting" title="Плинтус и пороги">
          <SkirtingBlock f={f} />
        </Section>
        {heated && (
          <Section id="heat" title="♨ Тёплый пол" summary={heatOk === null ? 'нет данных' : heatOk ? 'подходит' : 'проверьте'}>
            <p className={`small ${heatOk === false ? 'warn-text' : ''}`}>
              {!fin
                ? 'Покрытие не выбрано.'
                : !fin.heat
                  ? `Совместимость «${fin.name}» с тёплым полом не указана.`
                  : !fin.heat.ok
                    ? `«${fin.name}» отмечен как не подходящий для тёплого пола.`
                    : R.r > R_LIMIT
                      ? `Покрытие подходит, но слои над нагревом слишком «тёплые» (R больше ${R_LIMIT}).`
                      : `«${fin.name}» подходит для тёплого пола.`}
              {fin && (!fin.heat || fin.heat.maxTemp === undefined) && (
                <>
                  {' '}
                  <button className="link-btn" onClick={() => setSelection({ kind: 'material', id: fin.id })}>
                    Заполнить в материале →
                  </button>
                </>
              )}
            </p>
            {fin?.heat?.maxTemp !== undefined && (
              <p className="small">
                Температура поверхности — не выше {fin.heat.maxTemp} °C. {HEAT_EXAMPLE_NOTE}
              </p>
            )}
            <details className="mat-tips">
              <summary>Расчёт сопротивления</summary>
              <div className="kv">
                <span>R слоёв над нагревом</span>
                <b className={R.r > R_LIMIT ? 'warn-text' : ''}>{R.r.toFixed(3).replace('.', ',')} м²·К/Вт</b>
              </div>
              <p className="muted small">
                Предел {R_LIMIT}. {R.unknown.length > 0 ? `Нет R у: ${R.unknown.join(', ')} — заполните в свойствах материала.` : ''}
              </p>
            </details>
          </Section>
        )}
      </SectionGroup>
      <div className="floor-actions">
        <button className="danger" onClick={() => deleteFloorFinish(f.id)}>
          {isRoom ? 'Удалить покрытие комнаты' : 'Удалить покрытие участка'}
        </button>
      </div>
    </div>
  );
}

/** Слои сверху вниз строками «Стяжка · 50 мм»; правка строки — по щелчку; выше / ниже / удалить — в меню строки. */
function LayerList({ f, roomType }: { f: FloorFinish; roomType?: string }) {
  const project = useEditor((s) => s.project);
  const [edit, setEdit] = useState<string | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const mats = allMaterials(project);
  const floorMats = mats.filter((m) => CATEGORY_INFO[m.category].surface === 'floor');
  const layerMats = mats.filter((m) => CATEGORY_INFO[m.category].surface === 'layer' || CATEGORY_INFO[m.category].surface === 'floor');
  const v = getActiveVariant(project);
  const based = withFloorBase(v, f);
  const b = floorBuild(based);
  const shown = [...f.layers].map((l, i) => ({ l, i })).reverse();
  let top = b.level;
  const name = (l: FloorLayer) => l.name ?? LAYER_KIND_NAMES[l.kind];
  return (
    <div className="layer-list">
      <OptNumberField
        label="Отметка основания от плиты"
        value={f.target.kind === 'room' ? based.base : f.base}
        suffix="мм"
        decimals={1}
        placeholder={based.base ? `${based.base} — уровень комнаты` : '0 — на плите'}
        onCommit={(x) => (f.target.kind === 'room' ? setRoomFloorBase(f.target.labelId, x) : updateFloorFinish(f.id, { base: x }, 'Отметка основания'))}
      />
      <div className="block-title">Слои сверху вниз</div>
      <ol className="layer-lines">
        {shown.map(({ l, i }) => {
          const lvl = top;
          top -= l.thickness;
          const m = getMaterial(project, l.materialId);
          const open = edit === l.id;
          return (
            <li key={l.id} className={`layer-line ${l.kind === 'finish' ? 'finish' : ''} ${open ? 'open' : ''}`}>
              <div className="layer-line-row">
                <button className="layer-line-main" onClick={() => setEdit(open ? null : l.id)} title={open ? 'Свернуть' : 'Изменить слой'}>
                  <span className="mat-swatch" style={m ? swatchStyle(m) : { background: 'transparent', borderStyle: 'dashed' }} />
                  <span className="mat-text">
                    <b>
                      {name(l)} · {mm(l.thickness)}
                    </b>
                    <small>
                      {m?.name ?? 'материал не указан'} · верх {mm(lvl)}
                    </small>
                  </span>
                </button>
                <button className="floor-btn" aria-label={`Действия: ${name(l)}`} aria-expanded={menu === l.id} onClick={() => setMenu(menu === l.id ? null : l.id)} title="Выше, ниже, удалить">
                  ⋯
                </button>
              </div>
              {menu === l.id && (
                <div className="layer-menu" role="menu">
                  <button role="menuitem" disabled={i === f.layers.length - 1} onClick={() => (moveFloorLayer(f.id, l.id, 1), setMenu(null))}>
                    ↑ Выше
                  </button>
                  <button role="menuitem" disabled={i === 0} onClick={() => (moveFloorLayer(f.id, l.id, -1), setMenu(null))}>
                    ↓ Ниже
                  </button>
                  <button role="menuitem" className="danger" onClick={() => (removeFloorLayer(f.id, l.id), setMenu(null))}>
                    <Icon name="close" size={16} /> Удалить
                  </button>
                </div>
              )}
              {open && (
                <div className="layer-edit">
                  <label className="field">
                    <span className="field-label">Вид слоя</span>
                    <select value={l.kind} onChange={(e) => updateFloorLayer(f.id, l.id, { kind: e.target.value as FloorLayerKind })}>
                      {(Object.keys(LAYER_KIND_NAMES) as FloorLayerKind[]).map((k) => (
                        <option key={k} value={k}>
                          {LAYER_KIND_NAMES[k]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span className="field-label">Материал</span>
                    <select
                      value={l.materialId ?? ''}
                      onChange={(e) => (l.kind === 'finish' && e.target.value ? setFloorMaterial(f.id, e.target.value) : updateFloorLayer(f.id, l.id, { materialId: e.target.value || undefined }))}
                    >
                      <option value="">— не указан</option>
                      {(l.kind === 'finish' ? floorMats : layerMats).map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <NumberField label="Толщина" value={l.thickness} suffix="мм" decimals={1} onCommit={(t) => updateFloorLayer(f.id, l.id, { thickness: Math.max(0, t) })} />
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <div className="floor-slab muted small">Основание {mm(based.base ?? 0)} от плиты перекрытия</div>
      <label className="field">
        <span className="field-label">Добавить слой (встанет под покрытием)</span>
        <select value="" onChange={(e) => e.target.value && addFloorLayer(f.id, e.target.value as FloorLayerKind)}>
          <option value="">— выберите</option>
          {ADD_KINDS.map((k) => (
            <option key={k} value={k}>
              {LAYER_KIND_NAMES[k]}
            </option>
          ))}
        </select>
      </label>
      <div className="kv">
        <span>Толщина пирога</span>
        <b>{mm(b.thickness)}</b>
      </div>
      <div className="kv">
        <span>Чистый пол от плиты</span>
        <b>{mm(b.level)}</b>
      </div>
      {f.materialId && (
        <button onClick={() => restoreStandardLayers(f.id, roomType)} title="Стяжка, гидроизоляция (в мокрых), клей или подложка — по покрытию; перед заменой — «было / станет»">
          Восстановить стандартные слои
        </button>
      )}
    </div>
  );
}

/** Перепады у дверей: «Коридор выше на 8 мм», будущая стяжка — до нажатия. */
function StepsBlock({ f }: { f: FloorFinish }) {
  const v = getActiveVariant(useEditor((s) => s.project));
  const steps = doorSteps(v).filter((s) => s.a.finishId === f.id || s.b.finishId === f.id);
  return (
    <>
      {steps.map((s) => {
        const mine = s.a.finishId === f.id ? s.a : s.b;
        const other = mine === s.a ? s.b : s.a;
        const d = other.level - mine.level;
        const ad = Math.abs(d);
        const can = v.finishes.floors[other.finishId] ? screedFor(f, other.level) : null;
        return (
          <div key={s.openingId} className={`floor-step ${ad >= STEP_CRITICAL ? 'critical' : ad >= STEP_NOTE ? 'note' : ''}`}>
            <div>{ad < 0.5 ? `«${other.room.displayName}» — вровень` : `«${other.room.displayName}» ${d > 0 ? 'выше' : 'ниже'} на ${mm(ad)}`}</div>
            {ad >= 0.5 && (
              <div className="floor-step-actions">
                <button disabled={!can || 'error' in can} onClick={() => alignFloorLevel(f.id, other.level)} title="Меняется только стяжка, покрытие то же">
                  {can && !('error' in can) ? `Выровнять: стяжка ${mm(can.layer.thickness)} → ${mm(can.thickness)}` : 'Выровнять стяжкой'}
                </button>
                <button className="link-btn" onClick={() => setSelection({ kind: 'opening', id: s.openingId })}>
                  Показать дверь
                </button>
              </div>
            )}
            {can && 'error' in can && ad >= 0.5 && <p className="muted small">{can.error}</p>}
          </div>
        );
      })}
      <p className="muted small">Перепад задуман (ванная ниже коридора) — просто оставьте: порог или профиль попадут в предупреждения.</p>
    </>
  );
}

/** Главное о материале одной строкой: элемент, толщина, шов, тёплый пол. */
function matFacts(m: FinishMaterial): string {
  const out: string[] = [];
  if (m.length && m.width) out.push(`элемент ${m.length}×${m.width} мм`);
  if (m.thickness) out.push(`толщина ${m.thickness} мм`);
  if (m.joint) out.push(`шов ${m.joint} мм`);
  if (m.heat) out.push(m.heat.ok ? `тёплый пол — можно${m.heat.maxTemp ? `, до ${m.heat.maxTemp} °C` : ''}` : 'тёплый пол — нельзя');
  return `${CATEGORY_INFO[m.category].name}: ${out.join(' · ') || 'размеры не заданы'}`;
}
