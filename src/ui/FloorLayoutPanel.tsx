// Раскладка пола, плинтус и пороги в свойствах покрытия (ТЗ 29.11.2026, п. 51). Расчёт — geometry/floorLayout.ts, skirting.ts.
import { useState } from 'react';
import { autoGroup, floorNeighbours } from '../geometry/finish/floorSeams';
import { doorJoinSeams, joinAtDoor, setOwnGrid, canvasMembers, detachFromCanvas, joinFloorCanvas, optimizeFloorLayout, setFloorLayout, setSkirting, splitCanvas, updateFloorFinish } from '../commands/floorActions';
import { defaultLayout, floorLayoutOf, isSupported, LAYOUT_PATTERNS, layoutMaster, MODULAR_NAMES, patternName, patternsFor, type ModularKind, type SupportedPattern } from '../geometry/finish/floorLayout';
import { floorPieces } from '../geometry/finish/floorFinish';
import { skirtingOf, thresholdsOf } from '../geometry/finish/skirting';
import { getActiveVariant } from '../model/factory';
import type { FloorFinish } from '../model/finish';
import { allMaterials, getMaterial } from '../model/finishCatalog';
import { flash, setSelection, useEditor } from '../store/editor';
import { Check, NumberField, OptNumberField } from './fields';
import { swatchStyle } from './MatTiles';

/** В названии уже есть размер («Ламинат 1380×193») — второй раз не пишем. */
const sizeInName = (name: string, l: number, w: number) => name.replace(/\s/g, '').includes(`${Math.round(l)}×${Math.round(w)}`);

const OFFSETS: { id: string; name: string; value: number | undefined }[] = [
  { id: 'rest', name: 'Остаток ряда — в следующий (≥ 300 мм)', value: undefined },
  { id: '0.5', name: 'На ½ элемента', value: 0.5 },
  { id: '0.333', name: 'На ⅓ элемента', value: 1 / 3 },
  { id: '0.25', name: 'На ¼ элемента', value: 0.25 },
  { id: '0', name: 'Без смещения', value: 0 },
];
const num = (x: number, d = 1) => x.toFixed(d).replace('.', ',');

export function FloorLayoutBlock({ f }: { f: FloorFinish }) {
  const project = useEditor((s) => s.project);
  const v = getActiveVariant(project);
  const m = getMaterial(project, f.materialId);
  const L = f.layout;
  const info = L ? floorLayoutOf(v, project, f.id) : null;
  const master = layoutMaster(v, f);
  const inCanvas = !!L?.canvasId && master.id !== f.id;
  const members = L ? canvasMembers(v, f.id) : [];
  // единое полотно — с покрытиями того же материала в других помещениях
  const mates = Object.values(v.finishes.floors).filter((x) => x.id !== f.id && x.materialId === f.materialId && floorPieces(v).some((p) => p.finishId === x.id));
  const roomOf = (id: string) => floorPieces(v).find((p) => p.finishId === id)?.room.displayName ?? 'участок';
  if (!m) return null;
  if (!m.length || !m.width)
    return (
      <p className="muted small">
        Раскладка считается по размеру элемента — у «{m.name}» не заданы длина и ширина.{' '}
        <button className="link-btn" onClick={() => setSelection({ kind: 'material', id: m.id })}>
          Задать в материале →
        </button>
      </p>
    );
  if (!L)
    return (
      <button onClick={() => setFloorLayout(f.id, {})} title="Элементы на плане: целые, подрезки, узкие подрезки; количество с запасом">
        ▦ Раскладка: показать и посчитать
      </button>
    );
  const offId = L.offset === undefined ? 'rest' : (OFFSETS.find((o) => o.value !== undefined && Math.abs(o.value - L.offset!) < 0.01)?.id ?? 'rest');
  const pattern = isSupported(L.pattern) ? L.pattern : 'straight';
  const fit = patternsFor(m);
  const best = defaultLayout(m).pattern;
  return (
    <div className="floor-layout">
      <p className="small layout-elem">
        <span className="mat-swatch" style={swatchStyle(m)} />
        <span>
          {m.name}
          {sizeInName(m.name, m.length, m.width) ? '' : ` · ${Math.round(m.length)}×${Math.round(m.width)} мм`}
        </span>
      </p>
      {members.length > 1 && (
        <div className="canvas-members">
          <p className="small">
            <b>Единое полотно</b>
          </p>
          <ul className="canvas-list small">
            {members.map((x) => (
              <li key={x.id} className={x.id === f.id ? 'me' : ''}>
                {roomOf(x.id)}
                {x.id === master.id ? <span className="muted"> · ведущая</span> : null}
              </li>
            ))}
          </ul>
          <p className="muted small">Сдвиг и поворот сетки меняют пол во всех этих комнатах (на плане они обведены).</p>
          <div className="pair-buttons">
            <button onClick={() => detachFromCanvas(f.id)} title={`«${roomOf(f.id)}» — своё полотно; сетка остаётся на месте`}>
              Отсоединить эту комнату
            </button>
            <button onClick={() => splitCanvas(f.id)} title="У каждой комнаты своё полотно; сетка остаётся на месте">
              Разделить полотно
            </button>
          </div>
        </div>
      )}
      {mates.length > 0 && members.length < 2 && (
        <label className="field">
          <span className="field-label">Единое полотно</span>
          <select value={inCanvas ? master.id : ''} onChange={(e) => joinFloorCanvas(f.id, e.target.value || null)}>
            <option value="">— своё полотно</option>
            {mates.map((x) => (
              <option key={x.id} value={x.id}>
                как в «{roomOf(x.id)}» (общая сетка)
              </option>
            ))}
          </select>
        </label>
      )}
      {inCanvas ? (
        <p className="muted small">Рисунок, направление и начальная точка — у ведущей «{roomOf(master.id)}»: ряды продолжаются через проём.</p>
      ) : (
        <>
          <label className="field">
            <span className="field-label">Рисунок</span>
            <select value={pattern} onChange={(e) => setFloorLayout(f.id, { pattern: e.target.value as SupportedPattern })}>
              {/* лучший для покрытия — первым и с пометкой */}
              {LAYOUT_PATTERNS.filter((p) => fit.patterns.includes(p.id) || p.id === pattern)
                .sort((a, b) => Number(b.id === best) - Number(a.id === best))
                .map((p) => (
                  <option key={p.id} value={p.id} title={p.hint}>
                    {patternName(p.id, m)}
                    {p.id === best ? ' — лучший для покрытия' : fit.patterns.includes(p.id) ? '' : ' — не для этого покрытия'}
                  </option>
                ))}
            </select>
          </label>
          {fit.patterns.includes(pattern) ? (
            <p className="muted small">{LAYOUT_PATTERNS.find((p) => p.id === pattern)?.hint}</p>
          ) : (
            <p className="small warn-text">
              «{patternName(pattern, m)}» не подходит для «{m.name}» — выберите другой рисунок.
            </p>
          )}
          {pattern === 'modular' && (
            <div className="segmented wrap" role="radiogroup" aria-label="Модульный рисунок">
              {(fit.modular.length ? fit.modular : (Object.keys(MODULAR_NAMES) as ModularKind[])).map((k) => (
                <button
                  key={k}
                  role="radio"
                  aria-checked={(L.modular ?? fit.modular[0] ?? 'squareHalf') === k}
                  className={(L.modular ?? fit.modular[0] ?? 'squareHalf') === k ? 'active' : ''}
                  onClick={() => setFloorLayout(f.id, { modular: k })}
                >
                  {MODULAR_NAMES[k]}
                </button>
              ))}
            </div>
          )}
          <div className="dir-row">
            <NumberField
              label="Направление рядов"
              value={L.angle}
              suffix="°"
              decimals={1}
              onCommit={(angle) => setFloorLayout(f.id, { angle: ((angle % 180) + 180) % 180 }, 'Направление раскладки')}
            />
            <div className="width-buttons">
              {[0, 90, 45].map((a) => (
                <button
                  aria-pressed={!!(Math.abs(L.angle - a) < 0.01)}
                  key={a}
                  className={Math.abs(L.angle - a) < 0.01 ? 'active' : ''}
                  onClick={() => setFloorLayout(f.id, { angle: a }, 'Направление раскладки')}
                >
                  {a}°
                </button>
              ))}
            </div>
          </div>
          <p className="field-label layout-sub">Начало и смещение</p>
          <div className="grid2">
            <OptNumberField
              label="Начало X"
              value={L.origin?.x}
              suffix="мм"
              placeholder="от угла"
              onCommit={(x) => setFloorLayout(f.id, { origin: x === undefined ? undefined : { x, y: L.origin?.y ?? info?.spec.origin.y ?? 0 } }, 'Начальная точка')}
            />
            <OptNumberField
              label="Начало Y"
              value={L.origin?.y}
              suffix="мм"
              placeholder="от угла"
              onCommit={(y) => setFloorLayout(f.id, { origin: y === undefined ? undefined : { x: L.origin?.x ?? info?.spec.origin.x ?? 0, y } }, 'Начальная точка')}
            />
          </div>
          <p className="muted small">На плане — синий кружок и стрелка рядов. Сдвинуть сетку мышью: выберите комнату и тяните пол; ручка ⟳ — направление.</p>
          {pattern === 'offset' && (
            <label className="field">
              <span className="field-label">Смещение рядов</span>
              <select value={offId} onChange={(e) => setFloorLayout(f.id, { offset: OFFSETS.find((o) => o.id === e.target.value)?.value }, 'Смещение рядов')}>
                {OFFSETS.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          <div className="btn-row">
            <button onClick={() => optimizeFloorLayout(f.id)} title="Перебрать сдвиги сетки: меньше узких подрезок, потом меньше подрезок">
              ⌖ Подобрать сдвиг
            </button>
            {L.origin && <button onClick={() => setFloorLayout(f.id, { origin: undefined }, 'Раскладка от угла')}>От угла</button>}
          </div>
        </>
      )}
      <SeamTools f={f} roomOf={roomOf} />
      <div className="dim-fields three">
        <OptNumberField label="Шов" value={L.joint} suffix="мм" decimals={1} placeholder={m.joint !== undefined ? `${m.joint}` : '0'} onCommit={(joint) => setFloorLayout(f.id, { joint }, 'Шов')} />
        <OptNumberField label="Узкая, до" value={L.narrow} suffix="мм" placeholder="авто" onCommit={(narrow) => setFloorLayout(f.id, { narrow }, 'Порог узкой подрезки')} />
        <OptNumberField label="Запас" value={L.reserve} suffix="%" placeholder={info ? `${info.reserve}` : ''} onCommit={(reserve) => setFloorLayout(f.id, { reserve }, 'Запас')} />
      </div>
      {info ? (
        <div className="floor-layout-res">
          <div className="kv">
            <span>Целых</span>
            <b>{info.result.full}</b>
          </div>
          <div className="kv">
            <span>Подрезок</span>
            <b>{info.result.cuts}</b>
          </div>
          {info.result.narrow > 0 && (
            <div className="kv">
              <span className="warn-text">из них узких (красные на плане)</span>
              <b className="warn-text">{info.result.narrow}</b>
            </div>
          )}
          <div className="kv">
            <span>С запасом {num(info.reserve, 0)}%</span>
            <b>
              {info.withReserve} шт. · {num(info.withReserve * info.elementM2, 2)} м²
            </b>
          </div>
          {info.packs !== undefined && (
            <div className="kv">
              <span>Упаковок</span>
              <b>{info.packs}</b>
            </div>
          )}
          {info.runTooLong && (
            <p className="small warn-text">
              Длина полотна {num(info.runTooLong.run / 1000, 2)} м больше допустимой без компенсационного шва ({num(info.runTooLong.max / 1000, 2)} м по материалу) — нужен шов или порог.
            </p>
          )}
          <p className="muted small">Каждая подрезка считается отдельным элементом; остатки в начало других рядов — в смете.</p>
        </div>
      ) : (
        <p className="muted small">Этот рисунок пока не считается.</p>
      )}
      <button className="link-btn" onClick={() => setFloorLayout(f.id, null)}>
        Убрать раскладку
      </button>
    </div>
  );
}

export function SkirtingBlock({ f }: { f: FloorFinish }) {
  const project = useEditor((s) => s.project);
  const v = getActiveVariant(project);
  const mats = allMaterials(project);
  const sk = skirtingOf(v, project, f);
  const skMats = mats.filter((m) => m.category === 'skirting');
  const thMats = mats.filter((m) => m.category === 'threshold');
  const pieceIds = new Set(
    floorPieces(v)
      .filter((p) => p.finishId === f.id)
      .map((p) => p.room.key),
  );
  const th = thresholdsOf(v).filter((t) => {
    const s = v.openings[t.openingId];
    return s && floorPieces(v).some((p) => pieceIds.has(p.room.key) && (p.room.displayName === t.rooms[0] || p.room.displayName === t.rooms[1]));
  });
  return (
    <div className="floor-skirting">
      <div className="block-title">Плинтус</div>
      <Check label="Есть плинтус" checked={!f.skirting?.off} onChange={(on) => setSkirting(f.id, { off: !on })} />
      {sk && (
        <>
          <label className="field">
            <span className="field-label">Материал</span>
            <select value={f.skirting?.materialId ?? ''} onChange={(e) => setSkirting(f.id, { materialId: e.target.value || undefined })}>
              <option value="">— не выбран</option>
              {skMats.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
          <div className="kv">
            <span>Длина</span>
            <b>
              {num(sk.length / 1000, 2)} м{sk.pieces !== undefined ? ` · ${sk.pieces} шт.` : ''}
            </b>
          </div>
          <p className="muted small">
            Контур {num(sk.perimeter / 1000, 2)} м − проёмы {num(sk.openings / 1000, 2)} м ({sk.openingCount}). На плане — тёмная полоса вдоль стен, в 3D — планка у пола; в проёмах разрыв.
          </p>
        </>
      )}
      <div className="block-title">Пороги</div>
      {th.length ? (
        <>
          {th.map((t) => (
            <div key={t.openingId} className="kv">
              <span>
                «{t.rooms[0]}» ↔ «{t.rooms[1]}»
              </span>
              <b>
                {Math.round(t.width)} мм · {t.why}
              </b>
            </div>
          ))}
          <label className="field">
            <span className="field-label">Материал порогов</span>
            <select value={f.thresholdMaterialId ?? ''} onChange={(e) => updateFloorFinish(f.id, { thresholdMaterialId: e.target.value || undefined }, 'Материал порогов')}>
              <option value="">— не выбран</option>
              {thMats.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
        </>
      ) : (
        <p className="muted small">Порогов нет: в проёмах этого помещения покрытие то же и перепада нет.</p>
      )}
    </div>
  );
}

const JOIN_MODES = [
  { id: 'center', name: 'По центру', hint: 'Середина доски — на середине плитки у порога' },
  { id: 'both', name: 'По двум швам', hint: 'Доска у порога подрезана по обоим швам плитки; дальше раскладка как обычно' },
  { id: 'one', name: 'По шву', hint: 'Стык досок — на выбранном шве плитки' },
] as const;

/** Схема способа: сверху — плитка (за порогом), снизу — ряд досок у порога (по рисункам пользователя). */
function JoinSketch({ mode }: { mode: 'center' | 'both' | 'one' }) {
  const boards = mode === 'center' ? [-6, 10, 30, 50] : mode === 'both' ? [-12, 4, 16, 32, 48] : [-4, 16, 36];
  return (
    <svg viewBox="0 0 48 34" width="48" height="34" aria-hidden="true">
      <defs>
        <clipPath id={`jc-${mode}`}>
          <rect x="0" y="0" width="48" height="34" />
        </clipPath>
      </defs>
      <g clipPath={`url(#jc-${mode})`} fill="none" stroke="currentColor" strokeWidth="1">
        {[-8, 4, 16, 28, 40].map((x) => (
          <rect key={x} x={x + 0.5} y="0.5" width="12" height="16" opacity="0.8" />
        ))}
        {boards.slice(0, -1).map((x, i) => (
          <rect key={x} x={x + 0.5} y="17.5" width={boards[i + 1] - x} height="6" fill={mode === 'both' && x === 16 ? 'currentColor' : 'none'} fillOpacity="0.25" />
        ))}
        <rect x="-6" y="23.5" width="22" height="6" opacity="0.5" />
        <rect x="16" y="23.5" width="22" height="6" opacity="0.5" />
        <rect x="38" y="23.5" width="22" height="6" opacity="0.5" />
      </g>
      <line x1="0" y1="17" x2="48" y2="17" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

/** Стык у порога с соседом другого покрытия: что подгоняется и каким способом (14.12.2026). */
function DoorJoinRow({ f, x, me, other, matName, moves }: { f: FloorFinish; x: FloorFinish; me: string; other: string; matName: string; moves: string }) {
  const [side, setSide] = useState<'me' | 'other'>('me');
  const adj = side === 'me' ? f : x;
  const fixed = side === 'me' ? x : f;
  const row = adj.layout?.doorRow?.with === fixed.id ? adj.layout.doorRow : undefined;
  const seams = doorJoinSeams(adj.id, fixed.id);
  const [seam, setSeam] = useState<number | undefined>(undefined);
  const pickSeam = seam ?? seams[0];
  return (
    <div className="seam-row">
      <p className="small">
        <b>«{other}»</b> <span className="muted">— {matName}</span>
      </p>
      <div className="segmented even">
        <button className={side === 'me' ? 'active' : ''} aria-pressed={side === 'me'} onClick={() => setSide('me')} title={`Сдвинется раскладка «${me}»${moves}`}>
          Подгонять «{me}»
        </button>
        <button className={side === 'other' ? 'active' : ''} aria-pressed={side === 'other'} onClick={() => setSide('other')} title={`Сдвинется раскладка «${other}»`}>
          Подгонять «{other}»
        </button>
      </div>
      <div className="join-modes">
        {JOIN_MODES.map((m) => (
          <button key={m.id} className={row?.mode === m.id ? 'active' : ''} aria-pressed={row?.mode === m.id} title={m.hint} onClick={() => joinAtDoor(adj.id, fixed.id, m.id, m.id === 'one' ? pickSeam : undefined)}>
            <JoinSketch mode={m.id} />
            <span>{m.name}</span>
          </button>
        ))}
      </div>
      {seams.length > 1 && (
        <div className="join-seams">
          <span className="muted small">Шов «По шву»:</span>
          {seams.map((σ, i) => (
            <button
              key={i}
              className={pickSeam === σ ? 'active' : ''}
              aria-pressed={pickSeam === σ}
              onClick={() => {
                setSeam(σ);
                if (row?.mode === 'one') joinAtDoor(adj.id, fixed.id, 'one', σ);
              }}
            >
              {Math.round(σ)} мм
            </button>
          ))}
        </div>
      )}
      <p className="muted small">Порог — под закрытой дверью. Швы считаются от края проёма. Отменить — Ctrl+Z.</p>
    </div>
  );
}

/**
 * Стык швов с соседними комнатами (14.12.2026, переделано после проверки): есть и у комнат в едином полотне (сдвигается всё полотно).
 * Одинаковое покрытие — сетка продолжается сама; разное — «Совместить швы на пороге» (какая комната сдвигается — видно на кнопке);
 * «Шов по линии» — щелчок по порогу, краю проёма или стене, с отступом.
 */
function SeamTools({ f, roomOf }: { f: FloorFinish; roomOf: (id: string) => string }) {
  const project = useEditor((s) => s.project);
  const picking = useEditor((s) => s.seamPick?.id === f.id);
  const [offset, setOffset] = useState<number | undefined>(undefined);
  const v = getActiveVariant(project);
  if (!f.layout) return null;
  const me = roomOf(f.id);
  const master = layoutMaster(v, f);
  const canvas = canvasMembers(v, f.id).filter((x) => x.id !== f.id);
  const moves = canvas.length ? ` и вместе с ней: ${canvas.map((x) => `«${roomOf(x.id)}»`).join(', ')} (единое полотно)` : '';
  const nb = [...(floorNeighbours(v).get(f.id) ?? [])].map((id) => v.finishes.floors[id]).filter((x): x is FloorFinish => !!x);
  const others = nb.filter((x) => x.layout && x.materialId !== f.materialId);
  const sameNb = !master.layout?.canvasId && nb.some((x) => x.materialId === f.materialId);
  const group = autoGroup(v, f.id).filter((x) => x.id !== f.id);
  const matName = (x: FloorFinish) => getMaterial(project, x.materialId)?.name ?? 'покрытие';
  const startPick = () => {
    useEditor.setState({ seamPick: picking ? null : { id: f.id, offset: offset ?? 0 } });
    if (!picking) flash('Щёлкните по порогу, краю проёма или стене — шов пройдёт по этой линии. Esc — отмена');
  };
  return (
    <div className="seam-tools">
      <p className="field-label layout-sub">Стык швов с соседними комнатами</p>
      {sameNb && (
        <>
          <Check label="Продолжать сетку в соседних комнатах с тем же покрытием" checked={!f.layout.ownGrid} onChange={(on) => setOwnGrid(f.id, !on)} />
          {group.length > 0 && <p className="muted small">Сетка общая с {group.map((x) => `«${roomOf(x.id)}»`).join(', ')}: швы идут через порог без разрыва.</p>}
        </>
      )}
      {others.length > 0 ? (
        others.map((x) => <DoorJoinRow key={x.id} f={f} x={x} me={me} other={roomOf(x.id)} matName={matName(x)} moves={moves} />)
      ) : !sameNb ? (
        <p className="muted small">Через двери с этой комнатой нет соседей с другим покрытием и раскладкой.</p>
      ) : null}
      <p className="field-label layout-sub">Шов по линии</p>
      <div className="grid2">
        <OptNumberField label="Отступ от линии" value={offset} suffix="мм" placeholder="0" onCommit={setOffset} />
        <div className="field">
          <button aria-pressed={picking} className={picking ? 'active' : ''} onClick={startPick} title="Шов пройдёт по выбранной линии (с отступом)">
            {picking ? 'Отменить выбор' : 'Указать линию на плане'}
          </button>
        </div>
      </div>
      <p className="muted small">{picking ? 'Щёлкните по порогу, краю проёма или стене. Esc — отмена.' : `Линия — порог, край проёма или стена. Сдвинется сетка «${me}»${moves}.`}</p>
    </div>
  );
}
