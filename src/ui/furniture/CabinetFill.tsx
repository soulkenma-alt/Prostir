// Группа «Наполнение»: полки, штанга, корзины, перегородки, внутренние ящики.
import { type ReactNode } from 'react';
import { Icon } from '../icons';
import { addShelf, copyShelvesToAll, editCabinet, removeShelf, setSection, setShelfCount, setShelfLevel } from '../../commands/cabinetActions';
import { drawerTravel } from '../../geometry/furniture/cabinetZones';
import { setCornerShelves, frameOf, newBasket, newDivider, rodLevel, sectionSpans, resizeDrawerList, shelfLevels, type CabinetSpec, type SectionSpec } from '../../model/cabinet';
import { uid } from '../../model/factory';
import type { FurnitureItem, Id } from '../../model/types';
import { pickCabinetPart, useEditor } from '../../store/editor';
import { Check, LengthField, NumberField } from '../fields';
import { type Cfg, More, PartRow } from './cabinetUi';
import { DrawerList } from './CabinetStructure';

// ───────────── Наполнение ─────────────

export function FillGroup({ f, c, sec, part, picker }: { f: FurnitureItem; c: CabinetSpec; sec: SectionSpec; part?: string; picker: ReactNode }) {
  const unit = useEditor((s) => s.project.settings.unit);
  const fr = frameOf(f, c);
  const innerH = fr.z1 - fr.z0;
  const sp = sectionSpans(c, fr)[c.sections.indexOf(sec)];
  const secW = sp ? sp.x1 - sp.x0 : 0;
  const edit = (fn: (x: CabinetSpec) => CabinetSpec, label: string) => editCabinet(f.id, fn, label);
  const editSec = (patch: Partial<SectionSpec>, label: string) => edit((x) => setSection(x, sec.id, patch), label);
  const secCfg: Cfg = (patch, label) => edit((x) => setSection(x, sec.id, typeof patch === 'function' ? patch(x.sections.find((s) => s.id === sec.id)!) : patch), label);
  const canInner = (sec.front === 'doors' || sec.front === 'flap' || sec.front === 'blind') && (sec.drawersInside || sec.drawers.length === 0);
  const baskets = sec.baskets ?? [];
  const dividers = sec.dividers ?? [];
  const travel = drawerTravel(f, c, sec.drawers[0]?.depth);
  if (c.corner) {
    // угловой Г: строятся только полки (общие Г или свои в каждом плече); прочее наполнение угла — механизмами
    const legs = c.corner.shelves === 'legs' && c.sections.length > 1;
    return (
      <>
        <div className="field">
          <span className="field-label">Полки углового шкафа</span>
          <div className="segmented wrap" role="radiogroup" aria-label="Полки углового шкафа">
            <button role="radio" aria-checked={!legs} className={!legs ? 'active' : ''} onClick={() => legs && edit((x) => setCornerShelves(x, 'L', uid), 'Полки: общие Г')}>
              общие Г-образные
            </button>
            <button role="radio" aria-checked={legs} className={legs ? 'active' : ''} onClick={() => !legs && edit((x) => setCornerShelves(x, 'legs', uid), 'Полки: свои в каждом плече')}>
              свои в каждом плече
            </button>
          </div>
          <p className="muted small">
            {legs
              ? 'У каждого плеча свои полки: плечо вдоль стены — вместе с углом, боковое — до угла. Правка одного плеча другое не меняет.'
              : 'Одна полка на оба плеча (Г-образная). «Свои в каждом плече» — полки копируются в оба плеча с теми же высотами, дальше правятся раздельно; при возврате полки бокового плеча убираются.'}
          </p>
        </div>
        {picker}
        <ShelvesBlock f={f} c={c} sec={sec} part={part} />
        <p className="muted small">Ящики плеча — в «Конструкции» (зона «Ящик»). Перегородки, корзины и штанга в угловом шкафу не строятся.</p>
      </>
    );
  }
  return (
    <>
      {picker}
      <Sub title="Полки" count={sec.shelves.length} open={!part || part.includes(':shelf:')}>
        <ShelvesBlock f={f} c={c} sec={sec} part={part} />
        <More title="Отступ полок от фасада">
          <LengthField label="Отступ" value={c.shelfInset} unit={unit} min={0} onCommit={(shelfInset) => edit((x) => ({ ...x, shelfInset }), 'Отступ полок')} />
        </More>
      </Sub>
      {canInner && (
        <Sub title="Внутренние ящики (за дверью)" count={sec.drawersInside ? sec.drawers.length : 0} open={!!part?.includes(':drawer:') && !!sec.drawersInside}>
          <NumberField
            label="Сколько"
            value={sec.drawersInside ? sec.drawers.length : 0}
            suffix="шт"
            onCommit={(n) =>
              editSec({ drawers: resizeDrawerList({ drawers: sec.drawersInside ? sec.drawers : [] }, n, 150, c.gap), drawersInside: n > 0, drawerMode: 'manual' }, `Внутренних ящиков: ${n}`)
            }
          />
          {sec.drawersInside && sec.drawers.length > 0 && <DrawerList f={f} c={c} sec={sec} cfg={secCfg} inner />}
          <p className="muted small">Ящики за дверью; наружные выдвижные фасады — в «Конструкции».</p>
        </Sub>
      )}
      <Sub title="Корзины" count={baskets.length} open={!!part?.includes(':basket:')}>
        {baskets.map((b) => (
          <BasketRow key={b.id} f={f} sec={sec} id={b.id} active={!!part?.includes(`:basket:${b.id}`)} />
        ))}
        <button
          className="small-btn"
          onClick={() => {
            const top = baskets.reduce((a, b) => Math.max(a, b.z + b.height + 60), 40);
            editSec({ baskets: [...baskets, newBasket(Math.min(top, innerH - 200))] }, 'Корзина');
          }}
        >
          + Корзина
        </button>
      </Sub>
      <Sub title="Штанга" count={sec.rod ? 1 : 0} open={!!part?.endsWith(':rod')}>
        <Check label="Штанга для одежды" checked={sec.rod} onChange={(rod) => editSec({ rod }, 'Штанга')} />
        {sec.rod && <LengthField label="Высота штанги от дна секции" value={rodLevel(sec, innerH, c.body)} unit={unit} min={100} onCommit={(rodZ) => editSec({ rodZ }, 'Высота штанги')} />}
      </Sub>
      <Sub title="Перегородки" count={dividers.length} open={!!part?.includes(':divider:')}>
        {dividers.map((d) => (
          <DividerRow key={d.id} f={f} sec={sec} id={d.id} active={!!part?.includes(`:divider:${d.id}`)} />
        ))}
        <button
          className="small-btn"
          onClick={() => {
            // по умолчанию — посередине секции, от дна до первой полки
            const lv = shelfLevels(sec, innerH, c.body);
            const top = lv.length ? lv[0] - (sec.shelves[0].thickness ?? c.body) : innerH;
            editSec({ dividers: [...dividers, newDivider(Math.round(secW / 2), 0, Math.round(top))] }, 'Перегородка');
          }}
        >
          + Перегородка
        </button>
      </Sub>
      {sec.drawers.length > 0 && (
        <Sub title={sec.drawersInside ? 'Внутри ящиков' : 'Внутри наружных ящиков'} count={sec.drawers.length}>
          {!canInner && <p className="muted small">Ящики этой секции — снаружи; их количество и высоты — в «Конструкции».</p>}
          <div className="field">
            {sec.drawers.map((d, i) => (
              <label key={d.id} className="field inline-field">
                <span className="field-label">Ящик {i + 1}</span>
                <select
                  value={d.fill}
                  onChange={(e) => {
                    const fill = e.target.value as typeof d.fill;
                    // у секции с зонами ящики — зеркало зон: правим и зону, иначе выбор потеряется
                    editSec(
                      { drawers: sec.drawers.map((x) => (x.id === d.id ? { ...x, fill } : x)), ...(sec.zones ? { zones: sec.zones.map((z) => (z.id === d.id ? { ...z, fill } : z)) } : {}) },
                      'Наполнение ящика',
                    );
                  }}
                >
                  <option value="none">пустой</option>
                  <option value="organizer">органайзер</option>
                  <option value="waste">сортировка мусора</option>
                  <option value="dividers">разделители</option>
                  <option value="basket">корзина</option>
                </select>
              </label>
            ))}
          </div>
          <LengthField
            label="Глубина короба ящиков"
            value={travel}
            unit={unit}
            min={150}
            onCommit={(depth) =>
              editSec({ drawers: sec.drawers.map((x) => ({ ...x, depth })), ...(sec.zones ? { zones: sec.zones.map((z) => (z.kind === 'drawer' ? { ...z, depth } : z)) } : {}) }, 'Глубина ящиков')
            }
          />
          <p className="muted small">Ящик выдвигается на {Math.round(travel)} мм — эта зона проверяется на плане (⚠). В 3D — «Открыть дверцы».</p>
        </Sub>
      )}
    </>
  );
}

/** Подгруппа наполнения: «Полки (4)» — раскрывается по клику; открыта, если выбрана её деталь. */
function Sub({ title, count, open, children }: { title: string; count: number; open?: boolean; children: ReactNode }) {
  return (
    <details className="fill-sub" open={open || undefined}>
      <summary>
        {title} <span className="muted">({count})</span>
      </summary>
      <div className="fill-sub-body">{children}</div>
    </details>
  );
}

export function ShelvesBlock({ f, c, sec, part }: { f: FurnitureItem; c: CabinetSpec; sec: SectionSpec; part?: string }) {
  const unit = useEditor((s) => s.project.settings.unit);
  const fr = frameOf(f, c);
  const innerH = fr.z1 - fr.z0;
  const edit = (patch: Partial<SectionSpec>, label: string) => editCabinet(f.id, (x) => setSection(x, sec.id, patch), label);
  return (
    <>
      <div className="count-row">
        <NumberField label="Полок" value={sec.shelves.length} suffix="шт" onCommit={(n) => setShelfCount(f.id, sec.id, n)} />
        <button className="small-btn" onClick={() => setShelfCount(f.id, sec.id, sec.shelves.length)} title="Расставить равномерно">
          Поровну
        </button>
      </div>
      {sec.shelves.length > 0 && (
        <>
          <p className="muted small">
            «Верх от дна» — где верх полки, считая от дна секции (внутри {Math.round(innerH)} мм), {sec.shelfMode === 'equal' ? 'сейчас поровну — пересчитывается сама' : 'расставлены вручную'}. Полку
            можно тянуть мышью на схеме («Без фасадов»).
          </p>
          {sec.shelves.map((sh) => (
            <ShelfRow key={sh.id} f={f} c={c} sec={sec} id={sh.id} active={!!part?.endsWith(`:shelf:${sh.id}`)} />
          ))}
        </>
      )}
      {sec.shelves.length > 0 && (
        <More title="Глубина и толщина полок">
          <div className="grid2">
            <LengthField
              label="Глубина полок (0 — во всю)"
              value={sec.shelves[0].depth ?? 0}
              unit={unit}
              min={0}
              onCommit={(d) => edit({ shelves: sec.shelves.map((s) => ({ ...s, depth: d > 0 ? d : null })) }, 'Глубина полок')}
            />
            <LengthField
              label="Толщина полок"
              value={sec.shelves[0].thickness ?? c.body}
              unit={unit}
              min={4}
              onCommit={(t) => edit({ shelves: sec.shelves.map((s) => ({ ...s, thickness: t })) }, 'Толщина полок')}
            />
          </div>
        </More>
      )}
      <div className="btn-row">
        <button onClick={() => addShelf(f.id, sec.id)}>+ Полка</button>
        {c.sections.length > 1 && !c.corner && <button onClick={() => copyShelvesToAll(f.id, sec.id)}>Как здесь — во всех секциях</button>}
      </div>
    </>
  );
}

/** Полка: высота (верх от дна секции), просвет под ней, удалить. Общая для списка и блока «Выбрано». */
export function ShelfRow({ f, c, sec, id, active }: { f: FurnitureItem; c: CabinetSpec; sec: SectionSpec; id: Id; active: boolean }) {
  const unit = useEditor((s) => s.project.settings.unit);
  const fr = frameOf(f, c);
  const lv = shelfLevels(sec, fr.z1 - fr.z0, c.body);
  const i = sec.shelves.findIndex((s) => s.id === id);
  if (i < 0) return null;
  const sh = sec.shelves[i];
  const below = i === 0 ? 0 : lv[i - 1];
  return (
    <PartRow active={active} className="ct-row shelf-row">
      <button className="ct-num" onClick={() => pickCabinetPart(f.id, `sec:${sec.id}:shelf:${sh.id}`)} title="Выбрать полку">
        {i + 1}
      </button>
      <LengthField label="Верх от дна" value={lv[i]} unit={unit} min={c.body} onCommit={(z) => setShelfLevel(f.id, sec.id, sh.id, z)} />
      <span className="muted small nowrap" title="Просвет под полкой — от полки (или дна) ниже до низа этой полки">
        просвет {Math.round(lv[i] - (sh.thickness ?? c.body) - below)} мм
      </span>
      <button aria-label="Удалить полку" className="ct-lock" onClick={() => removeShelf(f.id, sec.id, sh.id)} title="Удалить полку">
        <Icon name="close" size={16} />
      </button>
    </PartRow>
  );
}

/** Корзина: низ от дна, бортик, убрать. */
export function BasketRow({ f, sec, id, active }: { f: FurnitureItem; sec: SectionSpec; id: Id; active: boolean }) {
  const unit = useEditor((s) => s.project.settings.unit);
  const baskets = sec.baskets ?? [];
  const i = baskets.findIndex((b) => b.id === id);
  if (i < 0) return null;
  const b = baskets[i];
  const editSec = (patch: Partial<SectionSpec>, label: string) => editCabinet(f.id, (x) => setSection(x, sec.id, patch), label);
  return (
    <PartRow active={active} className="ct-row shelf-row">
      <button className="ct-num" onClick={() => pickCabinetPart(f.id, `sec:${sec.id}:basket:${b.id}`)} title="Выбрать корзину">
        {i + 1}
      </button>
      <LengthField label="Низ от дна" value={b.z} unit={unit} min={0} onCommit={(z) => editSec({ baskets: baskets.map((x) => (x.id === b.id ? { ...x, z } : x)) }, 'Корзина')} />
      <LengthField label="Бортик" value={b.height} unit={unit} min={30} onCommit={(height) => editSec({ baskets: baskets.map((x) => (x.id === b.id ? { ...x, height } : x)) }, 'Корзина')} />
      <button aria-label="Убрать корзину" className="ct-lock" title="Убрать корзину" onClick={() => editSec({ baskets: baskets.filter((x) => x.id !== b.id) }, 'Убрать корзину')}>
        <Icon name="close" size={16} />
      </button>
    </PartRow>
  );
}

/** Перегородка внутри секции: от левого края, низ, верх, убрать. */
export function DividerRow({ f, sec, id, active }: { f: FurnitureItem; sec: SectionSpec; id: Id; active: boolean }) {
  const unit = useEditor((s) => s.project.settings.unit);
  const dividers = sec.dividers ?? [];
  const i = dividers.findIndex((d) => d.id === id);
  if (i < 0) return null;
  const d = dividers[i];
  const editSec = (patch: Partial<SectionSpec>, label: string) => editCabinet(f.id, (x) => setSection(x, sec.id, patch), label);
  return (
    <PartRow active={active} className="divider-row">
      <button className="ct-num" onClick={() => pickCabinetPart(f.id, `sec:${sec.id}:divider:${d.id}`)} title="Выбрать перегородку">
        {i + 1}
      </button>
      <LengthField label="От левого края" value={d.x} unit={unit} min={0} onCommit={(x) => editSec({ dividers: dividers.map((q) => (q.id === d.id ? { ...q, x } : q)) }, 'Перегородка')} />
      <LengthField label="Низ" value={d.z0} unit={unit} min={0} onCommit={(z0) => editSec({ dividers: dividers.map((q) => (q.id === d.id ? { ...q, z0 } : q)) }, 'Перегородка')} />
      <LengthField label="Верх" value={d.z1} unit={unit} min={0} onCommit={(z1) => editSec({ dividers: dividers.map((q) => (q.id === d.id ? { ...q, z1 } : q)) }, 'Перегородка')} />
      <button aria-label="Убрать перегородку" className="ct-lock" title="Убрать перегородку" onClick={() => editSec({ dividers: dividers.filter((q) => q.id !== d.id) }, 'Убрать перегородку')}>
        <Icon name="close" size={16} />
      </button>
    </PartRow>
  );
}
