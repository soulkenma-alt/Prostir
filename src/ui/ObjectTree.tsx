// Дерево объектов (каталог «Выбор»): всё на плане по группам — комнаты, стены, проёмы, короба, мебель, столешницы,
// точки, трассы, тёплый пол. Клик — выбрать и показать на плане; у группы — видимость и блокировка её слоя; поиск.
import { Icon } from './icons';
import { SYSTEM_NAMES, systemLayer } from '../model/engCatalog';
import { pointName } from '../model/socketBlock';
import { openingName } from '../model/items';
import { useState } from 'react';
import { getDerived } from '../geometry/derived';
import { heatLayout } from '../geometry/eng/heating';
import { pointLayer, pointPos, routePoints } from '../model/eng';
import { getActiveVariant } from '../model/factory';
import { formatArea, formatLength } from '../model/units';
import type { Id, LayerId, Point, Variant } from '../model/types';
import { centerOn, setLayer, setSelection, useEditor, type Selection } from '../store/editor';
import { matches } from './help';
import { zoneTitle } from './HeatPanels';

interface Row {
  key: string;
  text: string;
  note?: string;
  sel: Selection;
  at: Point;
  layer?: LayerId;
}

interface Group {
  id: string;
  title: string;
  layer: LayerId;
  rows: Row[];
}

const center = (pts: Point[]): Point => {
  const n = Math.max(1, pts.length);
  return { x: pts.reduce((a, p) => a + p.x, 0) / n, y: pts.reduce((a, p) => a + p.y, 0) / n };
};

function groups(v: Variant, unit: Parameters<typeof formatLength>[1]): Group[] {
  const d = getDerived(v);
  const L = (mm: number) => formatLength(mm, unit);
  const node = (id: Id) => v.nodes[id];
  const out: Group[] = [];
  out.push({
    id: 'rooms',
    title: 'Комнаты',
    layer: 'rooms',
    rows: d.rooms.map((r) => ({ key: r.key, text: r.displayName, note: formatArea(r.area), sel: { kind: 'room', point: r.labelPoint }, at: r.labelPoint })),
  });
  out.push({
    id: 'walls',
    title: 'Стены',
    layer: 'walls',
    rows: Object.values(v.walls).map((w, i) => {
      const a = node(w.startNodeId);
      const b = node(w.endNodeId);
      const kind = w.demolish ? 'демонтаж' : w.kind === 'virtual' ? (w.zone ? 'граница зоны' : 'граница') : w.kind === 'bearing' ? 'несущая' : 'перегородка';
      return {
        key: w.id,
        text: `Стена ${i + 1}`,
        note: `${L(Math.hypot(b.x - a.x, b.y - a.y))}, ${kind}${w.kind !== 'virtual' ? `, ${w.thickness}` : ''}`,
        sel: { kind: 'walls', ids: [w.id] },
        at: center([a, b]),
      };
    }),
  });
  out.push({
    id: 'openings',
    title: 'Двери и окна',
    layer: 'walls',
    rows: Object.values(v.openings).map((o) => {
      const w = v.walls[o.wallId];
      const a = w && node(w.startNodeId);
      const b = w && node(w.endNodeId);
      const len = a && b ? Math.hypot(b.x - a.x, b.y - a.y) : 1;
      const at = a && b ? { x: a.x + ((b.x - a.x) * o.offset) / len, y: a.y + ((b.y - a.y) * o.offset) / len } : { x: 0, y: 0 };
      return { key: o.id, text: openingName(o), note: `${L(o.width)} × ${L(o.height)}`, sel: { kind: 'opening', id: o.id }, at };
    }),
  });
  out.push({
    id: 'boxes',
    title: 'Короба, колонны, балки',
    layer: 'walls',
    rows: Object.values(v.boxes).map((b) => ({
      key: b.id,
      text: b.name || 'Короб',
      note: b.round ? `⌀ ${L(b.width)}` : b.shape === 'rect' ? `${L(b.width)} × ${L(b.depth)}` : 'по контуру',
      sel: { kind: 'box', ids: [b.id] },
      at: b.shape === 'rect' ? { x: b.x, y: b.y } : center(b.points),
    })),
  });
  out.push({
    id: 'furniture',
    title: 'Мебель',
    layer: 'furniture',
    rows: Object.values(v.furniture)
      .map((f) => ({ key: f.id, text: f.name, note: `${L(f.width)} × ${L(f.depth)}`, sel: { kind: 'furniture', ids: [f.id] } as Selection, at: { x: f.x, y: f.y } }))
      .sort((a, b) => a.text.localeCompare(b.text, 'ru')),
  });
  out.push({
    id: 'countertops',
    title: 'Столешницы',
    layer: 'furniture',
    rows: Object.values(v.countertops ?? {}).map((c) => ({ key: c.id, text: c.name || 'Столешница', sel: { kind: 'countertop', id: c.id }, at: center(c.points) })),
  });
  out.push({
    id: 'points',
    title: 'Точки',
    layer: 'electric',
    rows: Object.values(v.points)
      .map((p) => ({
        key: p.id,
        text: p.label || pointName(p),
        note: p.groupId ? v.groups[p.groupId]?.name : undefined,
        sel: { kind: 'points', ids: [p.id] } as Selection,
        at: pointPos(v, p),
        layer: pointLayer(p),
      }))
      .sort((a, b) => a.text.localeCompare(b.text, 'ru')),
  });
  out.push({
    id: 'routes',
    title: 'Трассы',
    layer: 'electric',
    rows: Object.values(v.routes).map((r) => ({
      key: r.id,
      text: r.label || (r.groupId ? v.groups[r.groupId]?.name : '') || SYSTEM_NAMES[r.system],
      note: SYSTEM_NAMES[r.system],
      sel: { kind: 'route', id: r.id },
      at: center(routePoints(v, r)),
      layer: systemLayer(r.system),
    })),
  });
  out.push({
    id: 'heat',
    title: 'Тёплый пол',
    layer: 'heating',
    rows: Object.values(v.heating ?? {}).map((z) => {
      const H = heatLayout(v, z);
      return {
        key: z.id,
        text: zoneTitle(z, H.area.room?.displayName),
        note: `${formatArea(H.area.area)}, ${Math.round(H.power)} Вт`,
        sel: { kind: 'heat', id: z.id },
        at: H.area.room?.labelPoint ?? z.at,
      };
    }),
  });
  return out;
}

const same = (a: Selection, b: Selection): boolean => {
  if (a.kind !== b.kind) return false;
  if ('ids' in a && 'ids' in b) return a.ids.length === 1 && a.ids[0] === b.ids[0];
  if ('id' in a && 'id' in b) return a.id === b.id;
  if (a.kind === 'room' && b.kind === 'room') return a.point.x === b.point.x && a.point.y === b.point.y;
  return false;
};

/** Какие группы раскрыты — пока приложение открыто. */
const openGroups = new Set<string>(['rooms', 'furniture']);

export function ObjectTree() {
  const project = useEditor((s) => s.project);
  const selection = useEditor((s) => s.selection);
  const [q, setQ] = useState('');
  const [, rerender] = useState(0);
  const v = getActiveVariant(project);
  const all = groups(v, project.settings.unit);
  const toggle = (id: string) => {
    if (openGroups.has(id)) openGroups.delete(id);
    else openGroups.add(id);
    rerender((x) => x + 1);
  };
  const pick = (r: Row) => {
    const layer = project.layers[r.layer ?? 'walls'];
    if (layer && !layer.visible) setLayer(r.layer ?? 'walls', { visible: true });
    setSelection(r.sel);
    centerOn(r.at);
  };
  return (
    <div className="object-tree">
      <div className="block-title">Объекты на плане</div>
      <input className="help-search" placeholder="Найти: «шкаф», «дверь», «розетка»…" value={q} onChange={(e) => setQ(e.target.value)} />
      {all.map((g) => {
        const rows = q ? g.rows.filter((r) => matches(q, g.title, r.text, r.note ?? '')) : g.rows;
        if (!rows.length && (q || !g.rows.length)) return null;
        const open = !!q || openGroups.has(g.id);
        const l = project.layers[g.layer];
        return (
          <div key={g.id} className="tree-group">
            <div className="tree-head">
              <button className="tree-toggle" onClick={() => toggle(g.id)}>
                {open ? '▾' : '▸'} {g.title} <span className="muted">({rows.length})</span>
              </button>
              <button
                className={`eye ${l.visible ? 'on' : ''}`}
                onClick={() => setLayer(g.layer, { visible: !l.visible })}
                title={`Слой «${g.layer === 'walls' ? 'Стены, двери, окна' : g.title}»: ${l.visible ? 'скрыть' : 'показать'}`}
              >
                <Icon name={l.visible ? 'show' : 'hide'} size={16} />
              </button>
              <button className={`lock ${l.locked ? 'on' : ''}`} onClick={() => setLayer(g.layer, { locked: !l.locked })} title={l.locked ? 'Разблокировать слой' : 'Заблокировать слой от правки'}>
                <Icon name={l.locked ? 'lock' : 'unlock'} size={16} />
              </button>
            </div>
            {open &&
              rows.map((r) => (
                <button aria-pressed={!!same(selection, r.sel)} key={r.key} className={`tree-row ${same(selection, r.sel) ? 'active' : ''}`} onClick={() => pick(r)}>
                  <span className="tree-text">{r.text}</span>
                  {r.note && <span className="tree-note">{r.note}</span>}
                </button>
              ))}
          </div>
        );
      })}
    </div>
  );
}
