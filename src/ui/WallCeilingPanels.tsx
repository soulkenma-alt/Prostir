// Отделка стен и потолка в «Отделке» (п. 53–54): сторона выбранной стены (области, порядок, расход),
// стены комнаты одним материалом, потолок комнаты (материал, цвет, высота, зоны и уровни, декор, площади).
import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons';
import { SlabsBlock } from './EstimateParts';
import {
  addCeilingDecor,
  addFrameZone,
  addWallFinish,
  applyToWall,
  defaultWallMaterial,
  deleteCeiling,
  clearCeilingMain,
  deleteCeilingDecor,
  deleteCeilingZone,
  deleteWallFinish,
  moveWallFinish,
  roomWallFinishes,
  setCeiling,
  updateCeilingDecor,
  updateCeilingZone,
  updateWallFinish,
} from '../commands/wallCeilingActions';
import { setRoomCeiling } from '../commands/levelActions';
import { ownCeiling, roomSlab } from '../geometry/walls/levels';
import { ceilingInfo, ceilingLines, ceilingOfRoom, decorAmount, DECOR_NAMES } from '../geometry/finish/ceiling';
import type { NamedRoom } from '../geometry/derived';
import { roomSurfaces, wallSideRooms } from '../geometry/walls/surfaces';
import { chooseOnLeft } from './FinishMulti';
import { coatsOf, regionName, sideFrame, sideNetArea, wallPieces, wallQuantity, type Quantity } from '../geometry/finish/wallFinish';
import { getActiveVariant } from '../model/factory';
import { isWallTile } from '../geometry/finish/wallLayout';
import { WallLayoutPanel } from './WallLayoutPanel';
import type { CeilingDecorKind, FinishCategory, FinishSurfaceKind, WallFinish, WallRegion } from '../model/finish';
import { allMaterials, CATEGORY_INFO, getMaterial, UNIT_NAMES } from '../model/finishCatalog';
import { formatArea } from '../model/units';
import type { Id } from '../model/types';
import { setSelection, useEditor } from '../store/editor';
import { switchTool } from '../tools';
import { Check, NumberField, OptNumberField, Section, SectionGroup, TextField } from './fields';
import { openElevation } from './workspace';
import { MatTiles, swatchStyle } from './MatTiles';

const WALL_EXTRA: FinishCategory[] = ['ceramic', 'porcelain', 'custom'];
const num = (x: number) => Number(x.toFixed(2)).toString().replace('.', ',');
const qtyText = (q: Quantity) => `${formatArea(q.area)} → ${num(q.qty)} ${UNIT_NAMES[q.unit]}${q.note ? ` (${q.note})` : ''}`;

/** Выбор материала отделки по поверхности. */
export function MatSelect({
  value,
  surface,
  extra = [],
  empty,
  color,
  onChange,
}: {
  value?: Id;
  surface: FinishSurfaceKind;
  extra?: FinishCategory[];
  empty?: string;
  /** Свой цвет выбранного (для образца). */
  color?: string;
  onChange: (id: Id | undefined) => void;
}) {
  const project = useEditor((s) => s.project);
  const list = allMaterials(project).filter((m) => CATEGORY_INFO[m.category].surface === surface || extra.includes(m.category));
  // стены и потолок — плитками с образцом; плинтусы и молдинги — списком (рисунка нет)
  if (surface !== 'trim') return <MatTiles value={value} list={list} empty={empty} onPick={onChange} colorOf={() => color} />;
  return (
    <select value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)}>
      <option value="">{empty ?? '— материал не выбран'}</option>
      {list.map((m) => (
        <option key={m.id} value={m.id}>
          {m.name}
        </option>
      ))}
    </select>
  );
}

/** Свой цвет поверх цвета материала. */
function ColorRow({ value, base, onChange }: { value?: string; base?: string; onChange: (c: string | undefined) => void }) {
  return (
    <div className="mat-own-row">
      <span className="field-label">Цвет</span>
      <input type="color" value={value ?? base ?? '#ffffff'} onChange={(e) => onChange(e.target.value)} />
      {value && (
        <button className="link-btn" onClick={() => onChange(undefined)} title="Цвет материала">
          как у материала
        </button>
      )}
    </div>
  );
}

// ───────────── Стены ─────────────

const REGION_KINDS: { id: WallRegion['kind']; name: string }[] = [
  { id: 'full', name: 'Вся сторона' },
  { id: 'band', name: 'Полоса по высоте' },
  { id: 'column', name: 'Участок по длине' },
  { id: 'rect', name: 'Прямоугольник' },
];

/** Отделка выбранной стены: сторона, слои отделки, расход. */
export function WallSideFinish({ wallId }: { wallId: Id }) {
  const project = useEditor((s) => s.project);
  const v = getActiveVariant(project);
  const rooms = wallSideRooms(v);
  const sideName = (s: 'min' | 'max') => {
    const r = rooms.get(`${wallId}:${s}`) ?? [];
    return r.length ? r.map((x) => x.displayName).join(', ') : 'снаружи';
  };
  const picked = useEditor.getState().wallSide;
  const initial: 'min' | 'max' = picked?.wallId === wallId ? picked.side : rooms.get(`${wallId}:min`)?.length || !rooms.get(`${wallId}:max`)?.length ? 'min' : 'max';
  const [side, setSide] = useState<'min' | 'max'>(initial);
  const back0 = useEditor((s) => s.finishBack);
  const back = back0?.wallId === wallId ? back0 : null;
  const frame = sideFrame(v, wallId, side);
  if (!frame) return <p className="muted small">Стена не найдена.</p>;
  const list = Object.values(v.finishes.walls)
    .filter((w) => w.wallId === wallId && w.side === side)
    .sort((a, b) => b.order - a.order);
  const pcs = wallPieces(v);
  const net = sideNetArea(v, wallId, side);
  const roomType = (rooms.get(`${wallId}:${side}`) ?? [])[0]?.type;
  const def = defaultWallMaterial(roomType);
  return (
    <div className="wall-finish">
      {back && (
        <button className="link-btn back-link" onClick={() => (useEditor.setState({ finishBack: null, finishSection: 'walls' }), setSelection({ kind: 'room', point: back.point }))}>
          ← К комнате «{back.name}»
        </button>
      )}
      {rooms.get(`${wallId}:min`)?.length && rooms.get(`${wallId}:max`)?.length ? (
        <p className="block-title">
          Стена между «{sideName('min')}» и «{sideName('max')}» · отделка со стороны «{sideName(side)}»
        </p>
      ) : null}
      <div className="segmented">
        {(['min', 'max'] as const).map((s) => (
          <button aria-pressed={!!(side === s)} key={s} className={side === s ? 'active' : ''} onClick={() => setSide(s)} title="Сторона стены">
            {sideName(s)}
          </button>
        ))}
      </div>
      <p className="muted small">
        Сторона {Math.round(frame.to - frame.from)} × {Math.round(frame.height)} мм · чистая площадь {formatArea(net)} (без проёмов)
      </p>
      {!list.length && <p className="muted small">На этой стороне отделки нет.</p>}
      {list.length > 1 && <p className="muted small">Верхние в списке перекрывают нижние: фартук и акцент — поверх основного покрытия.</p>}
      {list.map((w, i) => (
        <WallFinishCard key={w.id} w={w} area={pcs.get(w.id)?.area ?? 0} first={i === 0} last={i === list.length - 1} fromX={frame.from} />
      ))}
      <span className="field-label">Добавить отделку</span>
      <div className="floor-actions cols3">
        <button onClick={() => applyToWall(wallId, [side], list.find((w) => w.region.kind === 'full')?.materialId ?? def)} title="Основная отделка всей стороны (прежняя основная заменяется)">
          Вся сторона
        </button>
        <button
          onClick={() => addWallFinish(wallId, side, { kind: 'band', from: 850, to: 1450 }, 'std-wallTile', { apron: roomType === 'kitchen' || roomType === 'kitchenLiving' })}
          title="Полоса по высоте: фартук, панели низа"
        >
          Полоса
        </button>
        <button onClick={() => addWallFinish(wallId, side, { kind: 'rect', x0: frame.from + 200, x1: frame.from + 1200, y0: 900, y1: 1900 }, def)} title="Прямоугольный участок (акцент, панно)">
          Участок
        </button>
      </div>
      <div className="floor-actions">
        <button onClick={() => applyToWall(wallId, ['min', 'max'], list.find((w) => w.region.kind === 'full')?.materialId ?? def)} title="Основная отделка с обеих сторон стены">
          Обе стороны стены
        </button>
        <button onClick={() => openElevation(wallId)}>Развёртка</button>
      </div>
    </div>
  );
}

function WallFinishCard({ w, area, first, last, fromX }: { w: WallFinish; area: number; first: boolean; last: boolean; fromX: number }) {
  const project = useEditor((s) => s.project);
  const v = getActiveVariant(project);
  const m = getMaterial(project, w.materialId);
  const q = wallQuantity(v, project, w.id);
  const r = w.region;
  const setRegion = (region: WallRegion) => updateWallFinish(w.id, { region }, 'Область отделки');
  const f = sideFrame(v, w.wallId, w.side)!;
  const focused = useEditor((s) => s.finishFocus === w.id);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focused) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [focused]);
  const changeKind = (k: WallRegion['kind']) => {
    if (k === r.kind) return;
    if (k === 'full') setRegion({ kind: 'full' });
    if (k === 'band') setRegion({ kind: 'band', from: 0, to: 1200 });
    if (k === 'column') setRegion({ kind: 'column', from: f.from, to: Math.min(f.to, f.from + 1000) });
    if (k === 'rect') setRegion({ kind: 'rect', x0: f.from + 200, x1: Math.min(f.to, f.from + 1200), y0: 900, y1: 1900 });
  };
  return (
    <div ref={ref} className={`floor-slot open ${focused ? 'focused' : ''}`}>
      <div className="floor-slot-head">
        <span className="mat-swatch" style={m ? swatchStyle(m, w.color) : { background: w.color ?? '#ddd' }} />
        <span className="mat-text">
          <b>{r.kind === 'full' ? 'Основное покрытие' : w.apron ? 'Фартук' : 'Акцентный участок'}</b>
          <small>
            {m?.name ?? 'материал не выбран'} · {regionName(r)} · {formatArea(area)}
          </small>
        </span>
        <button className="floor-btn" disabled={first} onClick={() => moveWallFinish(w.id, 1)} title="Выше (закрывает нижние)">
          ↑
        </button>
        <button className="floor-btn" disabled={last} onClick={() => moveWallFinish(w.id, -1)} title="Ниже">
          ↓
        </button>
        <button aria-label="Убрать" className="floor-btn" onClick={() => deleteWallFinish(w.id)} title="Убрать">
          <Icon name="close" size={16} />
        </button>
      </div>
      <div className="floor-editor">
        {w.review && (
          <p className="warn small">
            ⚠ {w.review}{' '}
            <button className="link-btn" onClick={() => updateWallFinish(w.id, { review: undefined }, 'Отделка проверена')}>
              Проверено
            </button>
          </p>
        )}
        <div className="field">
          <span className="field-label">Материал</span>
          <MatSelect value={w.materialId} color={w.color} surface="wall" extra={WALL_EXTRA} onChange={(materialId) => updateWallFinish(w.id, { materialId }, 'Материал стены')} />
        </div>
        {m && (
          <button className="link-btn" onClick={() => setSelection({ kind: 'material', id: m.id })}>
            Свойства материала →
          </button>
        )}
        <ColorRow value={w.color} base={m?.color} onChange={(color) => updateWallFinish(w.id, { color }, 'Цвет стены')} />
        {(m?.category === 'paint' || m?.usage) && (
          <NumberField label="Слоёв" value={coatsOf(m, w.coats)} suffix="" decimals={0} min={1} max={5} onCommit={(coats) => updateWallFinish(w.id, { coats: Math.round(coats) })} />
        )}
        <label className="field">
          <span className="field-label">Где</span>
          <select value={r.kind} onChange={(e) => changeKind(e.target.value as WallRegion['kind'])}>
            {REGION_KINDS.map((k) => (
              <option key={k.id} value={k.id}>
                {k.name}
              </option>
            ))}
            {r.kind === 'poly' && <option value="poly">Свой контур</option>}
          </select>
        </label>
        {r.kind === 'band' && (
          <div className="dim-fields">
            <NumberField label="От пола" value={r.from} suffix="мм" decimals={0} min={0} onCommit={(x) => setRegion({ ...r, from: x })} />
            <NumberField label="До" value={r.to} suffix="мм" decimals={0} min={0} onCommit={(x) => setRegion({ ...r, to: x })} />
          </div>
        )}
        {r.kind === 'column' && (
          <div className="dim-fields">
            <NumberField label="От края" value={r.from - fromX} suffix="мм" decimals={0} min={0} onCommit={(x) => setRegion({ ...r, from: fromX + x })} />
            <NumberField label="До" value={r.to - fromX} suffix="мм" decimals={0} min={0} onCommit={(x) => setRegion({ ...r, to: fromX + x })} />
          </div>
        )}
        {r.kind === 'rect' && <RectFields r={r} fromX={fromX} width={f.to - f.from} height={f.height} onChange={setRegion} />}
        <Check label="Фартук кухни" checked={!!w.apron} onChange={(apron) => updateWallFinish(w.id, { apron: apron || undefined })} />
        {isWallTile(m) ? <WallLayoutPanel w={w} /> : q && <p className="muted small">Расход: {qtyText(q)}</p>}
        {w.apron && <SlabsBlock ctIds={[]} apronIds={[w.id]} compact />}
      </div>
    </div>
  );
}

/** Прямоугольник области (фартук, акцент): от левого края, от пола, ширина, высота; выход за сторону — ошибка у поля. */
function RectFields({ r, fromX, width, height, onChange }: { r: Extract<WallRegion, { kind: 'rect' }>; fromX: number; width: number; height: number; onChange: (r: WallRegion) => void }) {
  const left = r.x0 - fromX;
  const w = r.x1 - r.x0;
  const bottom = r.y0;
  const h = r.y1 - r.y0;
  const errX = left < 0 || left + w > width + 0.5 ? `Выходит за сторону: ширина стороны ${Math.round(width)} мм` : null;
  const errY = bottom < 0 || bottom + h > height + 0.5 ? `Выходит за высоту стены ${Math.round(height)} мм` : null;
  return (
    <>
      <div className="dim-fields">
        <NumberField label="От левого края" value={left} suffix="мм" decimals={0} min={0} onCommit={(x) => onChange({ ...r, x0: fromX + x, x1: fromX + x + w })} />
        <NumberField label="Ширина" value={w} suffix="мм" decimals={0} min={1} onCommit={(x) => onChange({ ...r, x1: r.x0 + Math.max(1, x) })} />
      </div>
      {errX && <p className="field-error small">{errX}</p>}
      <div className="dim-fields">
        <NumberField label="От пола" value={bottom} suffix="мм" decimals={0} min={0} onCommit={(y) => onChange({ ...r, y0: y, y1: y + h })} />
        <NumberField label="Высота" value={h} suffix="мм" decimals={0} min={1} onCommit={(y) => onChange({ ...r, y1: r.y0 + Math.max(1, y) })} />
      </div>
      {errY && <p className="field-error small">{errY}</p>}
    </>
  );
}

/** Блок «Стены» в свойствах комнаты: три входа сразу (все стены — материал слева, одна сторона, участок или фартук), стороны комнаты списком. */
export function RoomWallsBlock({ room }: { room: NamedRoom }) {
  const project = useEditor((s) => s.project);
  const tool = useEditor((s) => s.tool);
  const v = getActiveVariant(project);
  const list = roomWallFinishes(room);
  const pcs = wallPieces(v);
  const sides = roomSurfaces(v, room).walls.filter((s) => s.wallId);
  const openSide = (wallId: Id, side: 'min' | 'max') => {
    useEditor.setState({ wallSide: { wallId, side }, finishBack: { point: room.labelPoint, name: room.displayName, wallId } });
    setSelection({ kind: 'walls', ids: [wallId] });
  };
  const first = sides[0];
  const main = list.find((w) => w.region.kind === 'full');
  const mm0 = getMaterial(project, main?.materialId);
  return (
    <div className="floor-block">
      <div className="floor-main open">
        <div className="floor-main-head static">
          <span className="mat-swatch big" style={mm0 ? swatchStyle(mm0, main?.color) : { background: 'transparent', borderStyle: 'dashed' }} />
          <span className="mat-text">
            <b>{main ? (mm0?.name ?? 'материал не выбран') : 'Стены не отделаны'}</b>
            <small>
              {list.length ? `Основное покрытие · ${formatArea(list.reduce((a, w) => a + (pcs.get(w.id)?.area ?? 0), 0))}` : 'Выберите материал — «Все стены комнаты»'}
            </small>
          </span>
        </div>
      </div>
      <div className="entry-grid">
        <button className="primary" onClick={() => chooseOnLeft('walls')} title="Материал — в левой панели, щелчок по образцу — сразу на все стены комнаты (полосы и фартуки остаются)">
          Все стены комнаты
        </button>
        <button aria-pressed={tool === 'surface'} className={tool === 'surface' ? 'active' : ''} onClick={() => switchTool(tool === 'surface' ? 'select' : 'surface')} title="Щёлкните у грани стены на плане — откроется эта сторона">
          Одна сторона
        </button>
        <button disabled={!first} onClick={() => first && openElevation(first.wallId!, first.side)} title="Развёртка стен комнаты: фартук, полоса, участок — мышью или числами">
          Участок или фартук
        </button>
      </div>
      <div className="block-title">Стороны стен</div>
      {sides.map((sd, i) => {
        const here = list.filter((w) => w.wallId === sd.wallId && w.side === sd.side);
        const names = [...new Set(here.map((w) => getMaterial(project, w.materialId)?.name ?? '—'))];
        const fm = getMaterial(project, here.find((w) => w.region.kind === 'full')?.materialId ?? here[0]?.materialId);
        return (
          <button key={`${sd.wallId}:${sd.side}:${i}`} className="floor-slot-head side-row" onClick={() => openSide(sd.wallId!, sd.side)} title="Открыть эту сторону стены">
            <span className="mat-swatch" style={fm ? swatchStyle(fm) : { background: 'transparent', borderStyle: 'dashed' }} />
            <span className="mat-text">
              <b>
                Стена {i + 1} · {num(sd.length / 1000)} м
              </b>
              <small>{names.length ? names.join(', ') : 'без отделки'}</small>
            </span>
            <span className="floor-caret">▸</span>
          </button>
        );
      })}
    </div>
  );
}

// ───────────── Потолок ─────────────

const DECOR_DEFAULTS: Record<CeilingDecorKind, Parameters<typeof addCeilingDecor>[1]> = {
  cornice: { kind: 'cornice', along: 'perimeter', materialId: 'std-cornice' },
  molding: { kind: 'molding', along: 'perimeter' },
  lightLine: { kind: 'lightLine', along: 'zones', materialId: 'std-lightProfile' },
  rosette: { kind: 'rosette', along: 'custom', count: 1 },
} as Record<CeilingDecorKind, Parameters<typeof addCeilingDecor>[1]>;

/** Блок «Потолок» в свойствах комнаты: основное покрытие, зоны и уровни (одна открыта), декор, расход. */
export function RoomCeilingBlock({ room }: { room: NamedRoom }) {
  const project = useEditor((s) => s.project);
  const v = getActiveVariant(project);
  const [frame, setFrame] = useState<{ w: number; drop: number } | null>(null);
  const focus = useEditor((s) => s.finishFocus);
  const [zoneOpen, setZoneOpen] = useState<Id | null>(focus);
  const [decorOpen, setDecorOpen] = useState<Id | null>(null);
  const labelId = room.labelId;
  if (!labelId) return <p className="muted small">Назовите комнату — потолок привязывается к её метке.</p>;
  const c = ceilingOfRoom(v, labelId);
  const locked = project.layers.finish?.locked;
  const m = getMaterial(project, c?.materialId);
  const wallH = roomSlab(v, room);
  const ownH = ownCeiling(v, labelId);
  const head = (
    <div className="floor-main open">
      <div className="floor-main-head static">
        <span className="mat-swatch big" style={m ? swatchStyle(m, c?.color) : { background: 'transparent', borderStyle: 'dashed' }} />
        <span className="mat-text">
          <b>{c ? (m?.name ?? 'основное покрытие снято') : 'Потолок не задан'}</b>
          <small>Основное покрытие{c ? ` · высота ${Math.round(ownH ?? wallH)} мм` : ''}</small>
        </span>
      </div>
      <div className="pair-buttons">
        <button className="primary" disabled={locked} onClick={() => chooseOnLeft('ceiling')} title="Материал и цвет — в левой панели, щелчок по образцу — сразу на комнату">
          {c?.materialId ? 'Сменить покрытие' : 'Выбрать покрытие'}
        </button>
        {m && <button onClick={() => setSelection({ kind: 'material', id: m.id })}>Свойства материала</button>}
      </div>
    </div>
  );
  if (!c) return <div className="floor-block">{head}</div>;
  const info = ceilingInfo(v, c);
  const lines = ceilingLines(v, project, c);
  const decorKinds = Object.keys(DECOR_NAMES) as CeilingDecorKind[];
  return (
    <div className="floor-block">
      {head}
      <SectionGroup key={labelId + (focus ?? '')} initial={focus && c?.zones?.some((z) => z.id === focus) ? 'zones' : null}>
        <Section id="main" title="Основное покрытие" summary={info ? formatArea(info.zones.length ? info.main.area : info.roomArea) : undefined}>
          <ColorRow value={c.color} base={m?.color} onChange={(color) => setCeiling(labelId, { color }, 'Цвет потолка')} />
          {m?.usage && <NumberField label="Слоёв" value={coatsOf(m, c.coats)} suffix="" decimals={0} min={1} max={5} onCommit={(coats) => setCeiling(labelId, { coats: Math.round(coats) })} />}
          <OptNumberField label="Высота потолка" value={ownH} suffix="мм" decimals={0} placeholder={`${wallH}`} onCommit={(height) => setRoomCeiling(labelId, height)} />
          <p className="muted small">
            {ownH === undefined ? `По высоте стен (${wallH} мм).` : 'Задана вручную — очистите поле, чтобы снова считать по стенам.'}
            {info ? ` Площадь ${formatArea(info.roomArea)}${info.zones.length ? `, основной уровень ${formatArea(info.main.area)}` : ''} · периметр ${num(info.perimeter / 1000)} м` : ''}
          </p>
        </Section>
        <Section id="zones" title="Зоны и уровни" summary={`${info?.zones.length ?? 0}`}>
          {info?.zones.map((z, i) => {
            if (z.fromLevel)
              return (
                <p key={z.zone.id} className="muted small">
                  {z.zone.name} −{Math.round(z.zone.drop)} мм · {formatArea(z.area)} — уровень задан в «Проектировании» (комната → «Уровни»).
                </p>
              );
            const open = zoneOpen === z.zone.id;
            const zm = getMaterial(project, z.zone.materialId ?? c.materialId);
            return (
              <div key={z.zone.id} className={`floor-slot ${open ? 'open' : ''}`}>
                <button className="floor-slot-head" onClick={() => setZoneOpen(open ? null : z.zone.id)}>
                  <span className="mat-swatch" style={zm ? swatchStyle(zm, z.zone.color) : { background: '#ddd' }} />
                  <span className="mat-text">
                    <b>
                      {z.zone.name ?? `Зона ${i + 1}`}
                      {z.zone.drop > 0 ? ` · −${Math.round(z.zone.drop)} мм` : ''}
                    </b>
                    <small>
                      {zm?.name ?? 'как основной'} · {formatArea(z.area)}
                    </small>
                  </span>
                  <span className="floor-caret">{open ? '▾' : '▸'}</span>
                </button>
                {open && (
                  <div className="floor-editor">
                    <TextField label="Название" value={z.zone.name ?? `Зона ${i + 1}`} onCommit={(name) => updateCeilingZone(labelId, z.zone.id, { name: name || undefined })} />
                    <div className="field">
                      <span className="field-label">Материал</span>
                      <MatSelect value={z.zone.materialId} surface="ceiling" extra={['custom']} empty="как основной" onChange={(materialId) => updateCeilingZone(labelId, z.zone.id, { materialId })} />
                    </div>
                    <ColorRow value={z.zone.color} base={zm?.color} onChange={(color) => updateCeilingZone(labelId, z.zone.id, { color })} />
                    <NumberField label="Ниже основного на" value={z.zone.drop} suffix="мм" decimals={0} min={0} onCommit={(drop) => updateCeilingZone(labelId, z.zone.id, { drop: Math.max(0, drop) })} />
                    <p className="muted small">
                      {formatArea(z.area)}
                      {z.zone.drop > 0 ? ` · высота ${Math.round(z.height)} мм · боковая грань ${num(z.edge / 1000)} м × ${Math.round(z.zone.drop)} = ${formatArea(z.sideArea)}` : ''}
                    </p>
                    <button className="link-btn" onClick={() => deleteCeilingZone(labelId, z.zone.id)}>
                      Убрать зону
                    </button>
                  </div>
                )}
              </div>
            );
          })}
          {frame ? (
            <div className="floor-slot open">
              <div className="floor-editor">
                <div className="dim-fields">
                  <NumberField label="Ширина короба" value={frame.w} suffix="мм" decimals={0} min={50} onCommit={(w) => setFrame({ ...frame, w })} />
                  <NumberField label="Ниже на" value={frame.drop} suffix="мм" decimals={0} min={0} onCommit={(drop) => setFrame({ ...frame, drop })} />
                </div>
                <p className="muted small">
                  Короб по периметру: полоса {frame.w} мм у стен, на {frame.drop} мм ниже основного уровня{info ? `; периметр ${num(info.perimeter / 1000)} м` : ''}.
                </p>
                <div className="pair-buttons">
                  <button className="primary" onClick={() => (addFrameZone(room, frame.w, frame.drop), setFrame(null))}>
                    Добавить короб
                  </button>
                  <button onClick={() => setFrame(null)}>Отмена</button>
                </div>
              </div>
            </div>
          ) : (
            <div className="pair-buttons">
              <button onClick={() => setFrame({ w: 300, drop: 100 })} title="Полоса у стен ниже основного уровня">
                + Короб по периметру
              </button>
              <button onClick={() => switchTool('ceilingArea')} title="Обвести часть потолка: свой материал, цвет или уровень">
                + Зона мышью
              </button>
            </div>
          )}
        </Section>
        <Section id="decor" title="Декор" summary={`${c.decor?.length ?? 0}`}>
          {(c.decor ?? []).map((d) => {
            const a = info ? decorAmount(info, d) : { length: 0, count: 0 };
            const open = decorOpen === d.id;
            const dm = getMaterial(project, d.materialId);
            return (
              <div key={d.id} className={`floor-slot ${open ? 'open' : ''}`}>
                <button className="floor-slot-head" onClick={() => setDecorOpen(open ? null : d.id)}>
                  <span className="mat-swatch" style={dm ? swatchStyle(dm) : { background: '#eee' }} />
                  <span className="mat-text">
                    <b>{DECOR_NAMES[d.kind]}</b>
                    <small>
                      {dm?.name ?? 'материал не выбран'} · {d.kind === 'rosette' ? `${d.count ?? 1} шт.` : `${num(a.length / 1000)} м`}
                    </small>
                  </span>
                  <span className="floor-caret">{open ? '▾' : '▸'}</span>
                </button>
                {open && (
                  <div className="floor-editor">
                    <div className="field">
                      <span className="field-label">Материал</span>
                      <MatSelect value={d.materialId} surface="trim" onChange={(materialId) => updateCeilingDecor(labelId, d.id, { materialId })} />
                    </div>
                    {d.kind === 'rosette' ? (
                      <NumberField label="Штук" value={d.count ?? 1} suffix="шт." decimals={0} min={1} onCommit={(count) => updateCeilingDecor(labelId, d.id, { count: Math.round(count) })} />
                    ) : (
                      <label className="field">
                        <span className="field-label">Где</span>
                        <select value={d.along} onChange={(e) => updateCeilingDecor(labelId, d.id, { along: e.target.value as 'perimeter' | 'zones' | 'custom' })}>
                          <option value="perimeter">по периметру комнаты</option>
                          <option value="zones">по краям зон</option>
                          <option value="custom">своя длина</option>
                        </select>
                      </label>
                    )}
                    {d.kind !== 'rosette' && d.along === 'custom' && <NumberField label="Длина" value={d.length ?? 0} suffix="мм" decimals={0} min={0} onCommit={(length) => updateCeilingDecor(labelId, d.id, { length })} />}
                    <button className="link-btn" onClick={() => deleteCeilingDecor(labelId, d.id)}>
                      Убрать
                    </button>
                  </div>
                )}
              </div>
            );
          })}
          <label className="field">
            <span className="field-label">Добавить декор</span>
            <select value="" onChange={(e) => e.target.value && addCeilingDecor(labelId, DECOR_DEFAULTS[e.target.value as CeilingDecorKind] ?? { kind: e.target.value as CeilingDecorKind, along: 'perimeter' })}>
              <option value="">— выберите</option>
              {decorKinds.map((k) => (
                <option key={k} value={k}>
                  {DECOR_NAMES[k]}
                </option>
              ))}
            </select>
          </label>
        </Section>
        <Section id="use" title="Расход" summary={`${lines.length}`}>
          {lines.map((l) => (
            <p key={l.key} className="muted small">
              {l.name}: {getMaterial(project, l.materialId)?.name ?? 'материал не выбран'} — {l.q.area ? qtyText(l.q) : `${num(l.q.qty)} ${UNIT_NAMES[l.q.unit]}${l.q.note ? ` (${l.q.note})` : ''}`}
            </p>
          ))}
        </Section>
      </SectionGroup>
      <div className="floor-actions">
        {(c.zones?.length || c.decor?.length) && c.materialId ? (
          <button onClick={() => clearCeilingMain(labelId)} title="Зоны и декор останутся">
            Снять основное покрытие
          </button>
        ) : null}
        <button className="danger" onClick={() => deleteCeiling(labelId)}>
          {c.zones?.length || c.decor?.length ? 'Удалить отделку потолка вместе с зонами и декором' : 'Удалить отделку потолка'}
        </button>
      </div>
    </div>
  );
}
