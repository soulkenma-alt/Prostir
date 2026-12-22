// Окно «Обмер комнаты» (20.12.2026): стороны и диагонали рулеткой → точная форма неровной комнаты.
// Пустое поле — размер не измерен (берётся с плана). Введённое помнится до перезагрузки — окно можно закрыть и вернуться.
import { useDeferredValue, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { getDerived, type NamedRoom } from '../geometry/derived';
import {
  allDiagonals,
  ANGLE_TOL,
  anchorsChained,
  cornerAngles,
  cornerName,
  measureKey,
  measureName,
  MEASURE_TOL,
  solveMeasures,
  suggestDiagonals,
  type AngleMeasure,
  type Measure,
} from '../geometry/walls/measureSolve';
import { signedArea } from '../geometry/polygon';
import { roomAt } from '../geometry/walls/rooms';
import { dist } from '../geometry/vec';
import { getActiveVariant } from '../model/factory';
import { reshapeRoom, roomCorners, sharedSides } from '../model/roomMeasure';
import type { Point } from '../model/types';
import { formatArea, formatLength, parseLength, UNIT_LABEL } from '../model/units';
import { commitVariant, flash, setSelection, useEditor } from '../store/editor';
import { Icon } from './icons';
import { useDismiss } from './popup';

interface Draft {
  /** Диагонали, которые не измерить (мебель, выступ). */
  blocked: string[];
  text: Record<string, string>;
  extra: string[];
  anchors: number[];
}
const drafts = new Map<string, Draft>();

/** Углы хранятся вместе с размерами: ключ «a<номер угла>». */
const angleKey = (i: number) => `a${i}`;
const parseDeg = (s: string | undefined): number | null => {
  const x = Number((s ?? '').replace(',', '.').replace('°', '').trim() || NaN);
  return x >= 10 && x <= 350 ? x : null;
};

const pairOf = (key: string): [number, number] => key.split('-').map(Number) as [number, number];
const nameOf = (key: string) => measureName({ i: pairOf(key)[0], j: pairOf(key)[1] });

export function RoomMeasureHost() {
  const at = useEditor((s) => s.measureRoom);
  const project = useEditor((s) => s.project);
  if (!at) return null;
  const room = roomAt(getDerived(getActiveVariant(project), project.settings.roomSort).rooms, at) as NamedRoom | null;
  return room ? createPortal(<RoomMeasureDialog room={room} onClose={() => useEditor.setState({ measureRoom: null })} />, document.body) : null;
}

function RoomMeasureDialog({ room, onClose }: { room: NamedRoom; onClose: () => void }) {
  const project = useEditor((s) => s.project);
  const v = getActiveVariant(project);
  const unit = project.settings.unit;
  const corners = useMemo(() => roomCorners(room), [room]);
  const n = corners.length;
  const shared = useMemo(() => sharedSides(v, room, corners), [v, room, corners]);
  const all = useMemo(() => allDiagonals(corners).map(([i, j]) => measureKey(i, j)), [corners]);
  const id = `${v.id}:${room.labelId ?? room.key}:${corners.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).join(';')}`;
  const [draft, setDraft] = useState<Draft>(() => {
    // по умолчанию на месте стоит самая длинная стена, общая с соседями (нет общих — самая длинная)
    const sideLen = (i: number) => dist(corners[i], corners[(i + 1) % n]);
    const order = corners.map((_, i) => i).sort((a, b) => Number(shared[b]) - Number(shared[a]) || sideLen(b) - sideLen(a));
    return drafts.get(id) ?? { text: {}, extra: [], anchors: [order[0]], blocked: [] };
  });
  const suggested = useMemo(() => suggestDiagonals(corners, new Set(draft.blocked)), [corners, draft.blocked]);
  /** «Усреднить»: принять расхождение больше допуска при этих размерах. */
  const [averaged, setAveraged] = useState<Draft | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  useDismiss(true, onClose);
  const save = (d: Draft) => {
    drafts.set(id, d);
    setDraft(d);
  };

  const sideKeys = corners.map((_, i) => `${i}-${(i + 1) % n}`);
  const suggestedKeys = [...suggested.need, ...suggested.check].map(([i, j]) => measureKey(i, j));
  // предложенные, добавленные и все уже вписанные (замена предложенных не прячет введённое)
  const diagKeys = [...new Set([...suggestedKeys, ...draft.extra, ...all.filter((k) => draft.text[k]?.trim())])].filter((k) => !draft.blocked.includes(k));
  const checkFrom = suggested.need.length;
  const more = all.filter((k) => !diagKeys.includes(k) && !draft.blocked.includes(k));
  const planLen = (key: string) => dist(corners[pairOf(key)[0]], corners[pairOf(key)[1]]);

  const keys = [...sideKeys, ...diagKeys];
  const bad = keys.filter((k) => draft.text[k]?.trim() && !(Number(parseLength(draft.text[k], unit)) > 0));
  const input = useDeferredValue(draft);
  const solved = useMemo(() => {
    const ks = [...sideKeys, ...all].filter((k) => Number(parseLength(input.text[k] ?? '', unit)) > 0);
    const angles: AngleMeasure[] = corners.flatMap((_, i) => {
      const a = parseDeg(input.text[angleKey(i)]);
      return a === null ? [] : [{ i, deg: a }];
    });
    if (!ks.length && !angles.length) return null;
    const ms: Measure[] = ks.map((k) => ({ i: pairOf(k)[0], j: pairOf(k)[1], mm: parseLength(input.text[k], unit)! }));
    const res = solveMeasures(corners, ms, input.anchors, angles);
    const worst = Math.max(0, ...res.residuals.map(Math.abs));
    const got = cornerAngles(res.points);
    // угол не вышел: его уже держат размеры или две стены «на месте»
    const off = angles.filter((a) => Math.abs(got[a.i] - a.deg) > ANGLE_TOL).map((a) => ({ ...a, got: got[a.i], held: input.anchors.includes(a.i) && input.anchors.includes((a.i + n - 1) % n) }));
    const accepted = (res.gap <= MEASURE_TOL || (averaged === input && worst <= MEASURE_TOL)) && !off.length;
    const edit = accepted ? reshapeRoom(v, room, res.points) : null;
    return { ks, ms, res, edit, worst, accepted, off };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input, averaged, corners, unit, v, room]);

  const badAngles = corners.flatMap((_, i) => (draft.text[angleKey(i)]?.trim() && parseDeg(draft.text[angleKey(i)]) === null ? [i] : []));
  const poly = solved?.res.points ?? corners;
  const planAngles = cornerAngles(corners);
  const others = useMemo(() => {
    if (!solved?.edit || solved.edit.error) return [];
    const after = getDerived(solved.edit.variant).rooms;
    return getDerived(v)
      .rooms.filter((r) => r.labelId && r.labelId !== room.labelId)
      .flatMap((r) => {
        const b = after.find((x) => x.labelId === r.labelId);
        return b && Math.abs(b.area - r.area) > 5000 ? [`${r.name}: ${formatArea(r.area)} → ${formatArea(b.area)}`] : [];
      });
  }, [solved, v, room]);
  const ready = input === draft && !!solved && !bad.length && !badAngles.length && !!solved.edit && !solved.edit.error;

  const apply = () => {
    if (!ready || !solved?.edit) return;
    commitVariant('Обмер комнаты', solved.edit.variant);
    const now = getActiveVariant(useEditor.getState().project);
    const after = getDerived(now).rooms.find((r) => r.labelId && r.labelId === room.labelId);
    if (after) setSelection({ kind: 'room', point: after.labelPoint });
    onClose();
    if (now !== v) flash(`${room.name}: форма по обмеру, углы закреплены`);
  };

  const withAnchor = (i: number) => (draft.anchors.includes(i) ? draft.anchors.filter((x) => x !== i) : [...draft.anchors, i]);
  const anchorOk = (i: number) => withAnchor(i).length <= Math.min(3, n - 1) && anchorsChained(n, withAnchor(i));

  const field = (key: string, kind: 'Сторона' | 'Диагональ', note?: string) => {
    const [i, j] = pairOf(key);
    const k = solved?.ks.indexOf(key) ?? -1;
    const fit = solved && k >= 0 && solved.accepted && solved.res.gap > 0 && Math.abs(solved.res.residuals[k]) >= 0.5 ? dist(poly[i], poly[j]) : null;
    const suspect = k >= 0 && !solved?.accepted && !!solved?.res.suspects.some((x) => x.index === k);
    return (
      <label className={`measure-field ${suspect || bad.includes(key) ? 'bad' : ''}`}>
        <b>{nameOf(key)}</b>
        <span className="input-with-unit">
          <input
            inputMode="decimal"
            aria-label={`${kind} ${nameOf(key)}`}
            value={draft.text[key] ?? ''}
            placeholder={formatLength(planLen(key), unit)}
            onFocus={() => setFocus(key)}
            onBlur={() => setFocus((f) => (f === key ? null : f))}
            onChange={(e) => save({ ...draft, text: { ...draft.text, [key]: e.target.value } })}
          />
          <em>{UNIT_LABEL[unit]}</em>
        </span>
        <small className="muted">{fit !== null ? `станет ${formatLength(fit, unit)}` : note}</small>
      </label>
    );
  };

  return (
    <div className="dialog-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog measure-dialog" role="dialog" aria-modal="true" aria-label="Обмер комнаты">
        <div className="flyout-head">
          <h3>Обмер: {room.name}</h3>
          <button className="icon-btn" onClick={onClose} title="Закрыть (Esc)" aria-label="Закрыть">
            <Icon name="close" size={16} />
          </button>
        </div>
        <div className="measure-body">
          <div className="measure-left">
            <MeasureScheme from={corners} to={poly} anchors={draft.anchors} diagonals={diagKeys.map(pairOf)} focus={focus ? pairOf(focus) : null} />
            <p className="muted small">Меряйте от угла до угла по чистовым стенам, все размеры на одной высоте. Серым в полях — как сейчас на плане. Уголок на схеме — ровно 90°.</p>
          </div>
          <div className="measure-right">
            <div className="measure-group">
              <div className="block-title">Стороны</div>
              {sideKeys.map((key, i) => (
                <div key={key} className="measure-row">
                  {field(key, 'Сторона')}
                  <label className="check measure-anchor" title={anchorOk(i) ? 'Эта стена не сдвинется с места' : 'На месте можно оставить до трёх стен подряд, которые стыкуются между собой'}>
                    <input type="checkbox" checked={draft.anchors.includes(i)} disabled={!anchorOk(i)} onChange={() => save({ ...draft, anchors: withAnchor(i) })} />
                    <span>на месте{shared[i] ? ' (общая)' : ''}</span>
                  </label>
                </div>
              ))}
              <button
                className="link-btn"
                onClick={() => save({ ...draft, text: { ...draft.text, ...Object.fromEntries(sideKeys.filter((k) => !draft.text[k]?.trim()).map((k) => [k, formatLength(planLen(k), unit)])) } })}
              >
                Пустые стороны — взять с плана
              </button>
            </div>
            {(diagKeys.length > 0 || draft.blocked.length > 0) && (
              <div className="measure-group">
                <div className="block-title">Диагонали</div>
                {diagKeys.map((key, i) => (
                  <div key={key} className="measure-row">
                    {field(key, 'Диагональ', i >= checkFrom ? 'для проверки' : undefined)}
                    <button
                      className="link-btn"
                      title="Эту диагональ не протянуть — программа предложит другую, если без неё не обойтись"
                      onClick={() => save({ ...draft, text: { ...draft.text, [key]: '' }, extra: draft.extra.filter((k) => k !== key), blocked: [...draft.blocked, key] })}
                    >
                      не измерить
                    </button>
                  </div>
                ))}
                {draft.blocked.length > 0 && (
                  <p className="muted small">
                    Не измерить: {draft.blocked.map(nameOf).join(', ')}.{' '}
                    <button className="link-btn" onClick={() => save({ ...draft, blocked: [] })}>
                      Вернуть
                    </button>
                  </p>
                )}
                {more.length > 0 && (
                  <select aria-label="Добавить диагональ" value="" onChange={(e) => e.target.value && save({ ...draft, extra: [...draft.extra, e.target.value] })}>
                    <option value="">＋ Другая диагональ…</option>
                    {more.map((k) => (
                      <option key={k} value={k}>
                        {nameOf(k)}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}
            <div className="measure-group">
              <div className="block-title">Углы</div>
              <div className="measure-angles">
                {cornerAngles(poly).map((a, i) => {
                  const was = planAngles[i];
                  const key = angleKey(i);
                  const typed = parseDeg(draft.text[key]);
                  const wrong = badAngles.includes(i) || !!solved?.off.some((x) => x.i === i);
                  return (
                    <label key={i} className={`measure-angle ${wrong ? 'bad' : ''}`}>
                      <b>{cornerName(i)}</b>
                      <span className="input-with-unit">
                        <input
                          inputMode="decimal"
                          aria-label={`Угол ${cornerName(i)}, градусы`}
                          value={draft.text[key] ?? ''}
                          placeholder={deg(a).slice(0, -1)}
                          onChange={(e) => save({ ...draft, text: { ...draft.text, [key]: e.target.value } })}
                        />
                        <em>°</em>
                      </span>
                      <small className="muted">
                        {typed !== null && Math.abs(a - typed) >= 0.05 ? `${wrong ? 'выходит' : 'станет'} ${deg(a)}` : Math.abs(a - was) >= 0.05 ? `было ${deg(was)}` : ''}
                      </small>
                    </label>
                  );
                })}
              </div>
              <p className="muted small">Можно вписать измеренный угол — вместо диагонали. Пустые углы считаются сами по остальным размерам.</p>
            </div>
          </div>
        </div>
        <div className="measure-status" role="status">
          {bad.length > 0 && <p className="warn-text">Не число: {bad.map(nameOf).join(', ')}.</p>}
          {badAngles.length > 0 && <p className="warn-text">Угол — число от 10 до 350°: {badAngles.map(cornerName).join(', ')}.</p>}
          {!solved && !bad.length && !badAngles.length && <p className="muted">Впишите измеренные стороны, диагонали или углы — форма пересчитается сразу.</p>}
          {solved?.off.map((x) => (
            <div key={x.i} className="measure-suspect">
              <span>
                <b>Угол {cornerName(x.i)}</b>: введено {deg(x.deg)}, а выходит {deg(x.got)} — {x.held ? 'обе его стены отмечены «на месте».' : 'его уже задают остальные размеры и углы.'}
              </span>
              {x.held && (
                <button className="primary" onClick={() => save({ ...draft, anchors: draft.anchors.filter((k) => k !== x.i) })}>
                  Отпустить стену {measureName({ i: x.i, j: (x.i + 1) % n })}
                </button>
              )}
              <button onClick={() => save({ ...draft, text: { ...draft.text, [angleKey(x.i)]: '' } })}>Не учитывать угол</button>
            </div>
          ))}
          {solved && !solved.accepted && !(solved.off.length && solved.res.gap <= MEASURE_TOL) && (
            <>
              <p className="warn-text">Размеры не сходятся на {Math.round(solved.res.gap)} мм.</p>
              {solved.res.anchorClash && (
                <div className="measure-suspect">
                  <span>
                    <b>Скорее всего, дело в стенах «на месте»</b>: между ними на плане угол {cornerName(solved.res.anchorClash.corner)} {deg(solved.res.anchorClash.plan)}, а по вашим размерам —{' '}
                    {deg(solved.res.anchorClash.measured)}.
                    {solved.res.anchorClash.gap <= MEASURE_TOL ? ' С одной стеной на месте всё сойдётся.' : ` С одной стеной на месте останется ${Math.round(solved.res.anchorClash.gap)} мм.`}
                  </span>
                  <button className="primary" onClick={() => save({ ...draft, anchors: [draft.anchors[0]] })}>
                    Оставить одну: {measureName({ i: draft.anchors[0], j: (draft.anchors[0] + 1) % n })}
                  </button>
                </div>
              )}
              {solved.res.suspects.length > 0 && (
                <p>
                  {solved.res.anchorClash ? 'Если угол на плане верный, перемерьте' : 'Перемерьте'}
                  {solved.res.together ? ' все эти размеры — одной ошибкой расхождение не объяснить:' : solved.res.suspects.length > 1 ? ' один из этих размеров:' : ':'}
                </p>
              )}
              {solved.res.suspects.map((s) => (
                <div key={s.index} className="measure-suspect">
                  <span>
                    <b>{measureName(solved.ms[s.index])}</b>: введено {formatLength(solved.ms[s.index].mm, unit)}, по остальным должно быть {formatLength(s.expected, unit)} {UNIT_LABEL[unit]}
                  </span>
                  <button onClick={() => save({ ...draft, text: { ...draft.text, [solved.ks[s.index]]: '' } })}>Не учитывать</button>
                </div>
              ))}
              {solved.worst <= MEASURE_TOL && (
                <div className="measure-suspect">
                  <span>Если мерили с округлением до сантиметра, можно усреднить: каждый размер изменится не больше чем на {Math.max(1, Math.ceil(solved.worst))} мм.</span>
                  <button onClick={() => setAveraged(draft)}>Усреднить</button>
                </div>
              )}
            </>
          )}
          {solved && solved.accepted && (
            <>
              {solved.edit?.error && <p className="warn-text">{solved.edit.error}</p>}
              <p>
                {solved.res.missing > 0
                  ? `Для точной формы не хватает размеров: ${solved.res.missing}. Недостающее взято с плана.`
                  : solved.res.gap > MEASURE_TOL
                    ? `Усреднено: размеры отличаются от введённых не больше чем на ${Math.max(1, Math.ceil(solved.worst))} мм.`
                    : solved.res.gap >= 0.5
                      ? `Размеры сошлись с разницей ${Math.max(1, Math.round(solved.res.gap))} мм — она распределена между ними.`
                      : 'Форма определена точно.'}{' '}
                Площадь {formatArea(Math.max(0, Math.abs(signedArea(poly)) - room.boxesArea))}.
              </p>
              {others.length > 0 && <p className="muted small">Соседи изменятся — {others.join('; ')}.</p>}
            </>
          )}
        </div>
        <div className="dialog-actions">
          <button onClick={onClose}>Отмена</button>
          <button className="primary" disabled={!ready} onClick={apply}>
            Применить
          </button>
        </div>
      </div>
    </div>
  );
}

const PAD = 30;
const deg = (a: number) => `${a.toFixed(1).replace('.', ',')}°`;

/** Отрезок проходит через подпись угла (прямоугольник 42×14 вокруг её середины). */
function crossesLabel(c: Point, a: Point, b: Point): boolean {
  let [t0, t1] = [0, 1];
  for (const [o, d, h] of [
    [a.x - c.x, b.x - a.x, 21],
    [a.y - c.y, b.y - a.y, 7],
  ]) {
    if (Math.abs(d) < 1e-9) {
      if (Math.abs(o) > h) return false;
      continue;
    }
    const [p, q] = [(-h - o) / d, (h - o) / d];
    t0 = Math.max(t0, Math.min(p, q));
    t1 = Math.min(t1, Math.max(p, q));
  }
  return t0 <= t1;
}

/** Схема комнаты: прежний контур — серым пунктиром, новый — сплошной; буквы углов, диагонали, стены «на месте» — толстые. */
function MeasureScheme({ from, to, anchors, diagonals, focus }: { from: Point[]; to: Point[]; anchors: number[]; diagonals: [number, number][]; focus: [number, number] | null }) {
  const angles = cornerAngles(to);
  const xs = [...from, ...to].map((p) => p.x);
  const ys = [...from, ...to].map((p) => p.y);
  const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
  const W = Math.max(1, Math.max(...xs) - x0);
  const H = Math.max(1, Math.max(...ys) - y0);
  const k = Math.min(400 / W, 380 / H);
  const at = (p: Point) => ({ x: PAD + (p.x - x0) * k, y: PAD + (p.y - y0) * k });
  const pts = (ps: Point[]) => ps.map((p) => `${at(p).x},${at(p).y}`).join(' ');
  const m = to.length;
  const marks = to.map((p, i) => {
    // наружу от угла: против биссектрисы (у вогнутого угла — в другую сторону)
    const dir = (r: Point) => {
      const d = { x: r.x - p.x, y: r.y - p.y };
      const l = Math.hypot(d.x, d.y) || 1;
      return { x: d.x / l, y: d.y / l };
    };
    const [a, b] = [dir(to[(i + 1) % m]), dir(to[(i - 1 + m) % m])];
    const s = angles[i] > 180 ? -1 : 1;
    const l = Math.hypot(a.x + b.x, a.y + b.y) || 1;
    return { q: at(p), u: { x: (s * (a.x + b.x)) / l, y: (s * (a.y + b.y)) / l } };
  });
  // буквы у узкого выступа расходятся, чтобы не налезали друг на друга
  const letters = marks.map(({ q, u }) => ({ x: q.x - u.x * 15, y: q.y - u.y * 15 }));
  for (let step = 0; step < 8; step++)
    for (let i = 0; i < m; i++)
      for (let j = i + 1; j < m; j++) {
        const d = { x: letters[j].x - letters[i].x, y: letters[j].y - letters[i].y };
        // в ту же сторону, что и сами углы: иначе буквы соседних углов поменялись бы местами
        const g = { x: marks[j].q.x - marks[i].q.x, y: marks[j].q.y - marks[i].q.y };
        const gl = Math.hypot(g.x, g.y) || 1;
        const e = { x: g.x / gl, y: g.y / gl };
        const along = d.x * e.x + d.y * e.y;
        const l = Math.hypot(d.x, d.y);
        if (l >= 18 && (along > 0 || l > 36)) continue;
        const by = (18 - along) / 2;
        letters[i] = { x: letters[i].x - e.x * by, y: letters[i].y - e.y * by };
        letters[j] = { x: letters[j].x + e.x * by, y: letters[j].y + e.y * by };
      }
  // величина угла — внутри, на свободном месте: не на стенах, диагоналях, буквах и других подписях; прямой угол — уголком
  const isRight = (a: number) => Math.abs(a - 90) < 0.05 || Math.abs(a - 270) < 0.05;
  const segs = [...to.map((p, i) => [at(p), at(to[(i + 1) % m])]), ...diagonals.map(([i, j]) => [at(to[i]), at(to[j])])];
  const placed: Point[] = [];
  const labels = marks.map(({ q, u }) => {
    let best = q;
    let cost = Infinity;
    for (const r of [26, 32, 40, 50, 62])
      for (const t of [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05]) {
        const c = { x: q.x + (u.x * Math.cos(t) - u.y * Math.sin(t)) * r, y: q.y + (u.x * Math.sin(t) + u.y * Math.cos(t)) * r };
        const hits = segs.filter(([a, b]) => crossesLabel(c, a, b)).length;
        const near = placed.filter((p) => Math.abs(p.x - c.x) < 46 && Math.abs(p.y - c.y) < 16).length + letters.filter((p) => Math.abs(p.x - c.x) < 30 && Math.abs(p.y - c.y) < 17).length;
        const k2 = hits * 20 + near * 60 + r * 0.3 + Math.abs(t) * 4;
        if (k2 < cost) [best, cost] = [c, k2];
      }
    placed.push(best);
    return best;
  });
  const line = (i: number, j: number, cls: string) => <line key={`${cls}${i}-${j}`} className={cls} x1={at(to[i]).x} y1={at(to[i]).y} x2={at(to[j]).x} y2={at(to[j]).y} />;
  return (
    <svg className="measure-scheme" viewBox={`0 0 ${W * k + PAD * 2} ${H * k + PAD * 2}`} role="img" aria-label="Схема комнаты с буквами углов">
      <polygon className="old" points={pts(from)} />
      <polygon className="new" points={pts(to)} />
      {diagonals.map(([i, j]) => line(i, j, 'diag'))}
      {anchors.map((i) => line(i, (i + 1) % m, 'anchor'))}
      {focus && line(focus[0], focus[1], 'focus')}
      {to.map((_, i) => {
        const { q } = marks[i];
        const c = labels[i];
        const side = (j: number) => {
          const p = at(to[j]);
          const l = Math.hypot(p.x - q.x, p.y - q.y) || 1;
          // у вогнутого угла уголок — внутри комнаты, а не у буквы
          const s = angles[i] > 180 ? -9 : 9;
          return { x: ((p.x - q.x) / l) * s, y: ((p.y - q.y) / l) * s };
        };
        const [e, f] = [side((i + 1) % m), side((i - 1 + m) % m)];
        return (
          <g key={i}>
            <text className="corner" x={letters[i].x} y={letters[i].y} textAnchor="middle" dominantBaseline="middle">
              {cornerName(i)}
            </text>
            {isRight(angles[i]) && <path className="right" d={`M${q.x + e.x},${q.y + e.y} l${f.x},${f.y} L${q.x + f.x},${q.y + f.y}`} />}
            <text className="angle" x={c.x} y={c.y} textAnchor="middle" dominantBaseline="middle">
              {deg(angles[i])}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
