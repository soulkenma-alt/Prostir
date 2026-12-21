// «Отделка» (11.12.2026): отмеченные комнаты — слева под списком (щелчок по образцу — сразу на цель, 12.12.2026);
// справа, когда ничего не выбрано, — сводка отделки по комнатам и итог по материалам.
import { useRef, useState } from 'react';
import { floorForRooms, floorSwapCompares, swapOptions } from '../commands/floorActions';
import { ceilingForRooms, roomWallFinishes, wallsForRooms } from '../commands/wallCeilingActions';
import { ceilingLines } from '../geometry/finish/ceiling';
import { getDerived, type NamedRoom } from '../geometry/derived';
import { floorPieces } from '../geometry/finish/floorFinish';
import { wallPieces } from '../geometry/finish/wallFinish';
import { getActiveVariant } from '../model/factory';
import type { FinishMaterial } from '../model/finish';
import { allMaterials, CATEGORY_INFO, getMaterial } from '../model/finishCatalog';
import type { Id } from '../model/types';
import { formatArea } from '../model/units';
import { askChoice, flash, setLayer, useEditor } from '../store/editor';
import { MatTiles, swatchStyle } from './MatTiles';
import { catalogCovers, isPhone } from './sheet';

export type SurfaceKind = 'floor' | 'walls' | 'ceiling';
const KIND_NAMES: Record<SurfaceKind, string> = { floor: 'Пол', walls: 'Стены', ceiling: 'Потолок' };

/** Выбрать комнату и показать её раздел (Пол / Стены / Потолок) в свойствах. */
export function openRoom(room: NamedRoom, section: SurfaceKind, floorFocus?: Id) {
  useEditor.setState({ selection: { kind: 'room', point: room.labelPoint }, finishSection: section, panelCollapsed: false, ...(floorFocus ? { floorFocus } : {}) });
  if (catalogCovers()) useEditor.setState({ catalog: null, ...(isPhone() ? { sheet: 'half' as const, panelOpen: true } : {}) });
}

/** Отметить / снять комнату (слева); справа — панель отмеченных. */
export function toggleMarked(labelId: Id) {
  const s = useEditor.getState();
  const marked = s.finishMarked.includes(labelId) ? s.finishMarked.filter((x) => x !== labelId) : [...s.finishMarked, labelId];
  useEditor.setState({ finishMarked: marked, selection: { kind: 'none' }, panelCollapsed: false });
}

export const setMarked = (ids: Id[]) => useEditor.setState({ finishMarked: ids, selection: { kind: 'none' }, panelCollapsed: false });

/** Отделка поверхности комнаты: материал и свой цвет (нет — null). */
export function surfaceOf(
  v: ReturnType<typeof getActiveVariant>,
  project: Parameters<typeof getMaterial>[0],
  room: NamedRoom,
  kind: SurfaceKind,
): { m?: FinishMaterial; color?: string; more?: number } | null {
  if (kind === 'floor') {
    const f = Object.values(v.finishes.floors).find((x) => x.target.kind === 'room' && x.target.labelId === room.labelId);
    return f ? { m: getMaterial(project, f.materialId) } : null;
  }
  if (kind === 'ceiling') {
    const c = Object.values(v.finishes.ceilings).find((x) => x.labelId === room.labelId);
    return c ? { m: getMaterial(project, c.materialId), color: c.color } : null;
  }
  const list = roomWallFinishes(room);
  if (!list.length) return null;
  const main = list.find((w) => w.region.kind === 'full') ?? list[0];
  const kinds = new Set(list.map((w) => `${w.materialId}|${w.color ?? ''}`));
  return { m: getMaterial(project, main.materialId), color: main.color, more: kinds.size - 1 };
}

// ───────────── Отмеченные комнаты ─────────────

const SURFACE = { floor: 'floor', walls: 'wall', ceiling: 'ceiling' } as const;
const EXTRA = { floor: [], walls: ['ceramic', 'porcelain', 'custom'], ceiling: ['custom'] } as const;

/** Комнаты, к которым применится материал слева: выбранная комната («только она») или отмеченные. */
export function assignTargets(): { rooms: NamedRoom[]; only: boolean; marked: number } {
  const s = useEditor.getState();
  const rooms = getDerived(getActiveVariant(s.project)).rooms.filter((r) => r.labelId);
  const sel = s.selection;
  const one = sel.kind === 'room' ? rooms.find((r) => r.labelPoint.x === sel.point.x && r.labelPoint.y === sel.point.y) : undefined;
  const marked = rooms.filter((r) => s.finishMarked.includes(r.labelId!));
  return one ? { rooms: [one], only: true, marked: marked.length } : { rooms: marked, only: false, marked: marked.length };
}

const CATALOG_OF = { floor: 'ffloor', walls: 'fwalls', ceiling: 'fceiling' } as const;

/** «Выбрать покрытие» из свойств комнаты: материал — в левой панели (раздел Пол / Стены / Потолок), цель — выбранная комната. */
export function chooseOnLeft(kind: SurfaceKind) {
  useEditor.setState({ catalog: CATALOG_OF[kind], finishSection: kind });
  requestAnimationFrame(() => document.querySelector('.marked-block')?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }));
}

/** Слева под списком комнат: материал плитками, щелчок — сразу — к выбранной комнате или к отмеченным (11.12.2026). */
export function MarkedRoomsBlock({ kind }: { kind: SurfaceKind }) {
  useEditor((s) => s.selection);
  useEditor((s) => s.finishMarked);
  useEditor((s) => s.project);
  const t = assignTargets();
  if (!t.rooms.length) return null;
  return <AssignBlock key={`${kind}:${t.rooms.map((r) => r.key).join(',')}`} kind={kind} rooms={t.rooms} only={t.only} marked={t.marked} />;
}

function AssignBlock({ kind, rooms, only, marked }: { kind: SurfaceKind; rooms: NamedRoom[]; only: boolean; marked: number }) {
  const project = useEditor((s) => s.project);
  const v = getActiveVariant(project);
  const current = rooms.map((r) => ({ r, s: surfaceOf(v, project, r, kind) }));
  const [color, setColor] = useState<string | undefined>(current.length === 1 ? current[0].s?.color : undefined);
  const [canvas, setCanvas] = useState(true);
  const mat = current[0]?.s?.m?.id;
  const m = getMaterial(project, mat);
  const list = allMaterials(project).filter((x) => CATEGORY_INFO[x.category].surface === SURFACE[kind] || (EXTRA[kind] as readonly string[]).includes(x.category));
  const layer = project.layers.finish;
  const who = rooms.length === 1 ? `«${rooms[0].displayName}»` : `${rooms.length} ${rooms.length < 5 ? 'комнаты' : 'комнат'}`;
  const colorTimer = useRef<number | undefined>(undefined);
  // щелчок по образцу — сразу на цель (одна запись истории, Ctrl+Z — отменить)
  const apply = (matId: Id, col: string | undefined = color) => {
    if (layer?.locked) return flash('Слой «Отделка» заблокирован — правка невозможна');
    const nm = getMaterial(project, matId);
    const before = getActiveVariant(useEditor.getState().project);
    const done = (text: string) => {
      if (useEditor.getState().project.layers.finish?.locked) return;
      if (getActiveVariant(useEditor.getState().project) === before)
        return flash(rooms.length === 1 ? 'Ничего не изменилось — у комнаты уже этот материал' : 'Ничего не изменилось — у отмеченных комнат уже этот материал');
      flash(`✓ ${text} · отменить — Ctrl+Z`);
    };
    if (kind === 'floor') {
      const one = canvas && !!(nm?.length && nm?.width) && rooms.length > 1;
      const run = (swap: boolean) => {
        floorForRooms(
          rooms.map((r) => ({ labelId: r.labelId!, type: r.type })),
          matId,
          one,
          swap,
        );
        done(`Пол «${nm?.name ?? ''}» → ${who}${one ? ' — единое полотно' : ''}`);
      };
      const cmp = floorSwapCompares(
        rooms.map((r) => r.labelId!),
        matId,
      );
      if (!cmp.length) return run(true);
      return askChoice(
        `Сменить покрытие на «${nm?.name ?? ''}»`,
        cmp.length > 1 ? `Под это покрытие обычно кладут другие слои — в ${cmp.length} комнатах. Заменить их?` : 'Под это покрытие обычно кладут другие слои. Заменить их?',
        swapOptions(
          nm?.name ?? '',
          () => run(true),
          () => run(false),
        ),
        false,
        cmp,
      );
    } else if (kind === 'walls') {
      wallsForRooms(rooms, matId, col);
      done(`Стены «${nm?.name ?? ''}» → ${who}`);
    } else {
      ceilingForRooms(
        rooms.map((r) => r.labelId!),
        matId,
        col,
      );
      done(`Потолок «${nm?.name ?? ''}» → ${who}`);
    }
  };
  const pickColor = (c: string | undefined) => {
    setColor(c);
    window.clearTimeout(colorTimer.current);
    if (mat) colorTimer.current = window.setTimeout(() => apply(mat, c), 350);
  };
  return (
    <div className="marked-block">
      <div className="block-title">
        {KIND_NAMES[kind]} · {only ? `только «${rooms[0].displayName}»` : who} · {formatArea(rooms.reduce((a, r) => a + r.area, 0))}
      </div>
      {only && marked > 0 && (
        <p className="hint small">
          Только «{rooms[0].displayName}».{' '}
          <button className="link-btn" onClick={() => useEditor.setState({ selection: { kind: 'none' } })}>
            К отмеченным ({marked})
          </button>
        </p>
      )}
      <ul className="assign-now small">
        {current.map(({ r, s: c }) => (
          <li key={r.key}>
            <span className="mat-swatch" style={c?.m ? swatchStyle(c.m, c.color) : { background: 'transparent', borderStyle: 'dashed' }} />
            <span>
              {rooms.length > 1 ? `${r.displayName}: ` : 'Сейчас: '}
              {c ? `${c.m?.name ?? 'без материала'}${c.more ? ` и ещё ${c.more}` : ''}` : 'не задано'}
            </span>
          </li>
        ))}
      </ul>
      {kind === 'floor' && rooms.length > 1 && (
        <label className="check" title="Общая сетка раскладки: ряды досок и швы плитки продолжаются из комнаты в комнату через проёмы (рулон и наливной — без полотна)">
          <input type="checkbox" checked={canvas} onChange={(e) => setCanvas(e.target.checked)} /> Единое полотно через проёмы
        </label>
      )}
      {kind !== 'floor' && (
        <div className="mat-own-row">
          <span className="field-label">Цвет</span>
          <input type="color" value={color ?? m?.color ?? '#ffffff'} onChange={(e) => pickColor(e.target.value)} />
          {color && (
            <button className="link-btn" onClick={() => pickColor(undefined)}>
              как у материала
            </button>
          )}
        </div>
      )}
      <p className="muted small">Щелчок по образцу — сразу на {who}. Отменить — Ctrl+Z.</p>
      <MatTiles value={mat} list={list} onPick={(id) => id && apply(id)} colorOf={() => color} label={`Материал: ${KIND_NAMES[kind]}`} />
      {!only && (
        <div className="pair-buttons">
          <button onClick={() => setMarked([])}>Снять отметки</button>
        </div>
      )}
      {(layer?.locked || layer?.visible === false) && (
        <p className="hint small">
          {layer.locked ? 'Слой «Отделка» заблокирован — отметки сохранены. ' : 'Слой «Отделка» скрыт — изменения не будут видны на плане. '}
          <button className="link-btn" onClick={() => setLayer('finish', layer.locked ? { locked: false } : { visible: true })}>
            {layer.locked ? 'Разрешить правку' : 'Показать слой'}
          </button>
        </p>
      )}
    </div>
  );
}

// ───────────── Сводка ─────────────

export function FinishSummary() {
  const project = useEditor((s) => s.project);
  const v = getActiveVariant(project);
  const rooms = getDerived(v).rooms.filter((r) => r.labelId);
  // итог по материалам: пол — площадь покрытий, стены — площадь отделки, потолок — основной уровень и зоны
  const totals = new Map<string, { kind: SurfaceKind; m?: FinishMaterial; area: number }>();
  const add = (kind: SurfaceKind, m: FinishMaterial | undefined, area: number) => {
    const k = `${kind}|${m?.id ?? ''}`;
    const t = totals.get(k) ?? { kind, m, area: 0 };
    t.area += area;
    totals.set(k, t);
  };
  for (const pc of floorPieces(v)) add('floor', getMaterial(project, v.finishes.floors[pc.finishId]?.materialId), pc.area);
  for (const [id, pc] of wallPieces(v)) add('walls', getMaterial(project, v.finishes.walls[id]?.materialId), pc.area);
  // потолок — по тем же строкам, что смета: основной уровень и зоны (с бортами) — каждые своим материалом
  for (const c of Object.values(v.finishes.ceilings)) for (const l of ceilingLines(v, project, c)) if (l.q.area) add('ceiling', getMaterial(project, l.materialId), l.q.area);
  return (
    <div className="props finish-summary">
      {!rooms.length && <p className="muted small">Комнат пока нет — нарисуйте их в «Проектировании».</p>}
      {rooms.map((r) => (
        <div key={r.key} className="sum-room">
          <button className="sum-room-head" onClick={() => openRoom(r, 'floor')} title="Свойства комнаты">
            <b>{r.displayName}</b>
            <span>{formatArea(r.area)}</span>
          </button>
          {(Object.keys(KIND_NAMES) as SurfaceKind[]).map((k) => {
            const s = surfaceOf(v, project, r, k);
            return (
              <button key={k} className="sum-row" onClick={() => openRoom(r, k)} title={`${KIND_NAMES[k]}: открыть`}>
                <span className="sum-kind">{KIND_NAMES[k]}</span>
                <span className="mat-swatch" style={s?.m ? swatchStyle(s.m, s.color) : { background: 'transparent', borderStyle: 'dashed' }} />
                <span className={s ? 'sum-mat' : 'sum-mat muted'}>{s ? `${s.m?.name ?? 'без материала'}${s.more ? ` и ещё ${s.more}` : ''}` : 'не задано'}</span>
              </button>
            );
          })}
        </div>
      ))}
      {totals.size > 0 && (
        <>
          <div className="block-title">Итого по материалам</div>
          {[...totals.values()].map((t) => (
            <div key={`${t.kind}|${t.m?.id}`} className="sum-row static">
              <span className="sum-kind">{KIND_NAMES[t.kind]}</span>
              <span className="mat-swatch" style={swatchStyle(t.m)} />
              <span className="sum-mat">{t.m?.name ?? 'без материала'}</span>
              <span className="sum-area">{formatArea(t.area)}</span>
            </div>
          ))}
        </>
      )}
      <p className="muted small">Несколько комнат сразу — отметьте их галочками слева в «Пол», «Стены» или «Потолок»; там же щелчок по образцу кладёт материал сразу на все отмеченные.</p>
    </div>
  );
}
