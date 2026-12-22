// Зоны секции (снизу вверх: ящики, двери, откидные, ниши, открытые части) в «Конструкции» шкафа.
// Пользователь говорит намерение (вставить, удалить, высота фасада, закрепить, сменить тип) — решатель
// (`model/cabinetSolver.ts`) считает варианты. Ожидаемое решение применяется сразу (одна отмена), иначе — предпросмотр
// с тем, что изменится, и кнопками «Применить» / «Отмена». Предпросмотр не трогает проект и историю.
import { FrontIcon, KIND_ICON } from './FrontIcons';
import { Icon } from '../icons';
import { Fragment, useEffect, useRef, useState } from 'react';
import { applyZoneCandidate, editCabinet, planZoneEdit } from '../../commands/cabinetActions';
import { cornerUnfold } from '../../geometry/furniture/cabinetParts';
import { setDrawerNotch } from '../../commands/sinkActions';
import { frameOf, frontZoneH, sectionSpans, type CabinetSpec, type NicheKind, type OpenKind, type SectionSpec, type ZoneKind, type ZoneSpec } from '../../model/cabinet';
import { ensureZones, stackLayout, ZONE_MIN, ZONE_NAMES, zoneFacadeKey, zoneOfPart, zonesOf } from '../../model/cabinetStack';
import { isBlindSection, zoneName, type LayoutCandidate, type LayoutResult, type ZoneRequest } from '../../model/cabinetSolver';
import type { FurnitureItem, Id } from '../../model/types';
import { flash, pickCabinetPart, useEditor } from '../../store/editor';
import { Check, LengthField } from '../fields';
import { OpeningButtons, SplitEditor, openingPatch, sectionW, splitZoneVertical, type OpeningChoice } from './ZoneTreeUI';

/** Предпросмотр правки зон: варианты решателя и выбранный. */
export interface ZonePreview {
  label: string;
  result: Extract<LayoutResult, { ok: true }>;
  pick: number;
  sectionId: Id;
}

/** Куда вставить новую зону: секция и место (индекс снизу вверх). */
export interface ZoneInsert {
  sectionId: Id;
  at: number;
}

const TYPE_KINDS: ZoneKind[] = ['drawer', 'door', 'flap', 'open', 'blind'];
const INSERT_KINDS: ZoneKind[] = [...TYPE_KINDS, 'niche'];
/** У плеча углового модуля: без ниш; ящик плеча — с проверкой прямого хода (полки, фасады и ручки другого плеча). */
const CORNER_KINDS: ZoneKind[] = ['drawer', 'door', 'flap', 'open', 'blind'];
const NICHE_KINDS: [NicheKind, string][] = [
  ['oven', 'духовка'],
  ['microwave', 'СВЧ'],
  ['dishwasher', 'посудомойка'],
  ['any', 'другая техника'],
];
const DEF_H: Record<ZoneKind, number> = {
  drawer: 150,
  door: 400,
  flap: 350,
  open: 300,
  blind: 150,
  niche: 600,
  split: 300,
};
const KIND_SHORT: Record<ZoneKind, string> = {
  drawer: 'ящик',
  door: 'дверь',
  flap: 'откидной',
  open: 'открытая полка',
  blind: 'глухая панель',
  niche: 'ниша',
  split: 'колонки',
};

/** Ключ детали, по которой зона выбирается на схеме. */
export function zonePartKey(sec: SectionSpec, z: ZoneSpec): string {
  if (z.kind === 'niche' && z.nicheId) return `sec:${sec.id}:niche:${z.nicheId}`;
  return `sec:${sec.id}:${zoneFacadeKey(z)}`;
}

/** Рассчитать правку; ожидаемое — сразу, иначе — в предпросмотр. Возвращает текст отказа (или null). */
export function runZoneEdit(f: FurnitureItem, req: ZoneRequest, label: string, onPreview: (p: ZonePreview | null) => void): string | null {
  const r = planZoneEdit(f.id, req);
  if (!r) return null;
  if (!r.ok) {
    flash(r.reason);
    return r.reason;
  }
  if (r.direct) {
    const cd = r.candidates[0];
    applyZoneCandidate(f.id, cd, label);
    if (cd.warnings.length) flash(`${label}. ${cd.warnings[0]}`);
    onPreview(null);
    return null;
  }
  onPreview({ label, result: r, pick: 0, sectionId: req.sectionId });
  return null;
}

/** Ключи деталей, которые вариант меняет (для подсветки на схеме): изменённые и новые зоны. */
export function changedParts(f: FurnitureItem, c: CabinetSpec, p: ZonePreview): Set<string> {
  const cd = p.result.candidates[p.pick];
  const sec = cd.cabinet.sections.find((s) => s.id === p.sectionId);
  const out = new Set<string>();
  if (!sec?.zones) return out;
  const was = c.sections.find((s) => s.id === p.sectionId);
  const old = new Set((was ? (zonesOf(f, c, was) ?? []) : []).map((z) => z.id));
  const ids = new Set(cd.changes.filter((ch) => !ch.removed).map((ch) => ch.zoneId));
  for (const z of sec.zones) if (ids.has(z.id) || !old.has(z.id)) out.add(zonePartKey(sec, z));
  return out;
}

export function ZonePanel({
  f,
  c,
  sec,
  part,
  insert,
  onInsert,
  preview,
  onPreview,
  only,
  detail = true,
}: {
  f: FurnitureItem;
  c: CabinetSpec;
  sec: SectionSpec;
  part?: string;
  insert: ZoneInsert | null;
  onInsert: (i: ZoneInsert | null) => void;
  preview: ZonePreview | null;
  onPreview: (p: ZonePreview | null) => void;
  /** Только эта зона (с подробностями) — блок «Выбрано» под схемой. */
  only?: Id;
  /** Подробности выбранной зоны в списке; false — они в блоке «Выбрано». */
  detail?: boolean;
}) {
  const unit = useEditor((s) => s.project.settings.unit);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => setErr(null), [sec.id, c]);
  const zones = zonesOf(f, c, sec);
  if (!zones) {
    const r = ensureZones(f, c, sec);
    return <p className="muted small">{'error' in r ? `Зоны по высоте для этой секции недоступны: ${r.error.replace(/^Нельзя:\s*/, '')}` : ''}</p>;
  }
  const L = stackLayout(zones, frontZoneH(f, c), c.gap);
  // секция ещё не в зонах — зоны те же, что получатся при первой правке (id детерминированные)
  const selZone = zoneOfPart({ ...sec, zones }, part);
  // выбранная зона показана в блоке «Выбрано» — там же её предпросмотр и форма вставки
  const inCard = !detail && !only && !!selZone;
  const run = (req: ZoneRequest, label: string) => setErr(runZoneEdit(f, req, label, onPreview));
  const editZone = (zid: Id, patch: Partial<ZoneSpec>, label: string) =>
    editCabinet(
      f.id,
      (x) => {
        const s0 = x.sections.find((s) => s.id === sec.id);
        const s = s0 && ensureZones(f, x, s0);
        if (!s || 'error' in s) return x;
        return {
          ...x,
          sections: x.sections.map((q) =>
            q.id === s.id
              ? {
                  ...s,
                  zones: s.zones!.map((z) => (z.id === zid ? { ...z, ...patch } : z)),
                }
              : q,
          ),
        };
      },
      label,
    );
  // кнопка открывания: тот же тип — правка зоны; другой — смена типа решателем (высоты прежние) и поля фасада, одна отмена
  const pickOpening = (z: ZoneSpec, ch: OpeningChoice) => {
    const p = openingPatch(ch);
    if (p.kind === z.kind) {
      editZone(z.id, p.patch, 'Открывание');
      return;
    }
    const r = planZoneEdit(f.id, { kind: 'changeType', sectionId: sec.id, zoneId: z.id, next: p.kind });
    if (!r) return;
    if (!r.ok) {
      setErr(r.reason);
      flash(r.reason);
      return;
    }
    const cd = r.candidates[0];
    const cab = {
      ...cd.cabinet,
      sections: cd.cabinet.sections.map((s) => (s.id === sec.id && s.zones ? { ...s, zones: s.zones.map((q) => (q.id === z.id ? { ...q, ...p.patch } : q)) } : s)),
    };
    if (r.direct) applyZoneCandidate(f.id, { ...cd, cabinet: cab }, 'Открывание');
    else onPreview({ label: 'Открывание', result: { ...r, candidates: r.candidates.map((x, i) => (i === 0 ? { ...x, cabinet: cab } : x)) }, pick: 0, sectionId: sec.id });
  };
  const rows = [...L.boxes].reverse(); // сверху вниз — как на схеме
  // слепая часть углового модуля: закрыта соседним рядом — ни фасадов, ни вставки
  const blind = isBlindSection(c, sec.id);
  const form = (at: number) =>
    !inCard && insert && insert.sectionId === sec.id && insert.at === at ? <InsertForm f={f} corner={!!c.corner} sec={sec} zones={zones} at={at} onDone={() => onInsert(null)} run={run} /> : null;
  const n = zones.length;
  return (
    <div className={only ? 'zone-list zone-only' : 'zone-list'}>
      {!only && <span className="field-label">Зоны секции по высоте (как на схеме, сверху вниз)</span>}
      {!inCard && preview && preview.sectionId === sec.id && <ZonePreviewPanel f={f} c={c} p={preview} onChange={onPreview} onClose={() => onPreview(null)} />}
      {rows
        .filter((b) => !only || b.zone.id === only)
        .map((b) => {
          const z = b.zone;
          const i = zones.indexOf(z);
          const h = Math.round(b.z1 - b.z0);
          const active = selZone?.id === z.id || only === z.id;
          const name = zoneName(zones, z, sec.niches);
          return (
            <Fragment key={z.id}>
              {/* форма вставки — по месту: над зоной i, если вставляем на место i + 1 */}
              {form(i + 1)}
              <div className={`zone-row ${active ? 'active' : ''}`}>
                <div className="zone-main">
                  <button className="zone-name" onClick={() => pickCabinetPart(f.id, zonePartKey(sec, z))} title={`Выбрать: ${name}`} aria-label={`Выбрать: ${name}`}>
                    {name}
                  </button>
                  <LengthField
                    label={only ? 'Высота фасада' : ''}
                    value={h}
                    unit={unit}
                    min={ZONE_MIN[z.kind]}
                    onCommit={(v) =>
                      run(
                        {
                          kind: 'resize',
                          sectionId: sec.id,
                          zoneId: z.id,
                          height: v,
                        },
                        `Высота: ${name}`,
                      )
                    }
                  />
                  <button
                    className={`ct-lock ${z.lock ? 'active' : ''}`}
                    onClick={() =>
                      run(
                        {
                          kind: 'lock',
                          sectionId: sec.id,
                          zoneId: z.id,
                          lock: !z.lock,
                        },
                        z.lock ? 'Открепить высоту' : 'Закрепить высоту',
                      )
                    }
                    title={z.lock ? 'Высота фасада закреплена — нажмите, чтобы открепить' : 'Закрепить высоту фасада: другие правки её не изменят'}
                    aria-label={`${z.lock ? 'Открепить' : 'Закрепить'} высоту фасада: ${name}`}
                    aria-pressed={!!z.lock}
                  >
                    <Icon name={z.lock ? 'lock' : 'unlock'} size={16} />
                  </button>
                  <button
                    className="ct-lock"
                    onClick={() => run({ kind: 'remove', sectionId: sec.id, zoneId: z.id }, `Удалить: ${name}`)}
                    disabled={n < 2}
                    title={n < 2 ? 'Последнюю зону удалить нельзя' : `Удалить: ${name}`}
                    aria-label={`Удалить: ${name}`}
                  >
                    <Icon name="close" size={16} />
                  </button>
                </div>
                <div className="zone-sub muted small">
                  {z.height === null ? 'авто — делит остаток' : 'высота фасада задана'}
                  {z.height !== null && !z.lock && (
                    <button className="link-btn" onClick={() => run({ kind: 'auto', sectionId: sec.id, zoneId: z.id }, `Авто: ${name}`)} title="Высоту считать по остатку секции">
                      сделать авто
                    </button>
                  )}
                </div>
                {active && (detail || only) && (
                  <div className="zone-detail props">
                    {blind && (
                      <p className="muted small">
                        Слепая часть углового шкафа закрыта соседним рядом — ящик или дверь здесь не откроются. Доступ в угол — через открытую секцию (полки или угловой механизм).
                      </p>
                    )}
                    {z.kind !== 'niche' && z.kind !== 'split' && !blind && (
                      <div className="field">
                        <span className="field-label">Тип</span>
                        <div className="front-choice" role="radiogroup" aria-label="Тип фасада">
                          {(c.corner ? CORNER_KINDS : TYPE_KINDS).map((k) => (
                            <button
                              key={k}
                              role="radio"
                              aria-checked={z.kind === k}
                              title={ZONE_NAMES[k]}
                              className={`front-btn ${z.kind === k ? 'active' : ''}`}
                              onClick={() =>
                                z.kind !== k &&
                                run(
                                  {
                                    kind: 'changeType',
                                    sectionId: sec.id,
                                    zoneId: z.id,
                                    next: k,
                                  },
                                  `Тип: ${ZONE_NAMES[k]}`,
                                )
                              }
                            >
                              <FrontIcon name={KIND_ICON[k]} />
                              <span>{KIND_SHORT[k]}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    {!c.corner && !blind && (z.kind === 'door' || z.kind === 'flap' || z.kind === 'open') && (
                      <OpeningButtons z={z} w={sectionW(f, c, sec.id)} h={h} onPick={(ch) => pickOpening(z, ch)} />
                    )}
                    {z.kind === 'split' && <SplitEditor f={f} c={c} sec={sec} z={z} H={h} W={sectionW(f, c, sec.id)} part={part} />}
                    {z.kind === 'door' && c.corner && (
                      <>
                        <div className="field">
                          <span className="field-label">Створок</span>
                          <div className="segmented">
                            {([1, 2] as const).map((k) => (
                              <button
                                key={k}
                                className={(z.doors ?? 1) === k ? 'active' : ''}
                                onClick={() =>
                                  editZone(
                                    z.id,
                                    {
                                      doors: k,
                                      ...(k === 2 && z.opening === 'right' ? { opening: 'left' as OpenKind } : {}),
                                    },
                                    'Створок',
                                  )
                                }
                              >
                                {k}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="field">
                          <span className="field-label">Открывание</span>
                          <div className="segmented wrap">
                            {(
                              [
                                ['left', (z.doors ?? 1) === 2 ? 'распашные' : c.corner ? 'петли у угла' : 'петли слева'],
                                ...((z.doors ?? 1) === 1 ? ([['right', c.corner ? 'петли у торца' : 'петли справа']] as const) : []),
                                ...(c.corner ? [] : ([['sliding', 'раздвижные (купе)']] as const)),
                              ] as const
                            ).map(([k, l]) => (
                              <button
                                key={k}
                                aria-pressed={(z.opening ?? (c.corner ? 'right' : 'left')) === k}
                                className={(z.opening ?? (c.corner ? 'right' : 'left')) === k ? 'active' : ''}
                                onClick={() => editZone(z.id, { opening: k }, 'Открывание')}
                              >
                                {l}
                              </button>
                            ))}
                          </div>
                        </div>
                      </>
                    )}
                    {z.kind === 'flap' && c.corner && (
                      <div className="field">
                        <span className="field-label">Открывание</span>
                        <div className="segmented">
                          {(
                            [
                              ['up', 'вверх'],
                              ['down', 'вниз'],
                              ['lift', 'подъёмник'],
                            ] as const
                          ).map(([k, l]) => (
                            <button key={k} aria-pressed={(z.opening ?? 'up') === k} className={(z.opening ?? 'up') === k ? 'active' : ''} onClick={() => editZone(z.id, { opening: k }, 'Открывание')}>
                              {l}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    {z.kind === 'drawer' && c.sink && <NotchFields f={f} sec={sec} z={z} unit={unit} />}
                    {z.kind === 'niche' && (
                      <p className="muted small">
                        Ниша — место под встроенную технику; прибор следует за ней. Делить нишу и менять её тип нельзя — её размер задаёт прибор (тип и размеры — в «Нишах под технику»). Выше и ниже
                        можно добавить ящик, дверь или полку.
                      </p>
                    )}
                    {!blind && (
                      <div className="zone-actions">
                        {!c.corner && !c.shape && z.kind !== 'niche' && z.kind !== 'split' && (
                          <>
                            <span className="field-label">Разделить</span>
                            <div className="btn-grid">
                              <button onClick={() => splitZoneVertical(f, sec.id, z.id)} title="Зона делится на две колонки: эта остаётся слева, справа — такая же новая">
                                ⫴ по вертикали
                              </button>
                              <button onClick={() => onInsert({ sectionId: sec.id, at: i + 1 })} title="По высоте: над этой зоной — новая (ящик, дверь, полка…), высоты считает решатель">
                                ☰ по горизонтали
                              </button>
                            </div>
                          </>
                        )}
                        <span className="field-label">Добавить</span>
                        <div className="btn-grid">
                          <button onClick={() => onInsert({ sectionId: sec.id, at: i + 1 })} title="Новая зона над этой">
                            ＋ выше
                          </button>
                          <button onClick={() => onInsert({ sectionId: sec.id, at: i })} title="Новая зона под этой">
                            ＋ ниже
                          </button>
                        </div>
                        {n > 1 && (
                          <>
                            <span className="field-label">Переставить</span>
                            <div className="btn-grid">
                              <button
                                disabled={i === n - 1}
                                onClick={() => run({ kind: 'move', sectionId: sec.id, zoneId: z.id, dir: 1 }, `Переставить выше: ${name}`)}
                                title="Поменять местами с зоной выше (высоты прежние)"
                              >
                                ▲ выше
                              </button>
                              <button
                                disabled={i === 0}
                                onClick={() => run({ kind: 'move', sectionId: sec.id, zoneId: z.id, dir: -1 }, `Переставить ниже: ${name}`)}
                                title="Поменять местами с зоной ниже (высоты прежние)"
                              >
                                ▼ ниже
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
              {only && form(i)}
            </Fragment>
          );
        })}
      {!only && form(0)}
      {!only && !insert && !blind && <p className="muted small">Кликните зону на схеме или в списке — появятся её тип, «вставить выше/ниже» и «переставить»; «＋» на схеме — вставить на границе.</p>}
      {!only && L.free > 0.5 && <p className="muted small">Не занято сверху: {Math.round(L.free)} мм</p>}
      {err && <p className="warn-text small">{err}</p>}
    </div>
  );
}

/** П-образная выемка ящика под мойкой: включить (по сифону), размеры, убрать. */
function NotchFields({ f, sec, z, unit }: { f: FurnitureItem; sec: SectionSpec; z: ZoneSpec; unit: ReturnType<typeof useEditor.getState>['project']['settings']['unit'] }) {
  const n = z.notch;
  const set = (patch: Partial<NonNullable<ZoneSpec['notch']>>) => n && setDrawerNotch(f.id, sec.id, z.id, { ...n, ...patch });
  return (
    <div className="field">
      <Check label="П-образная выемка (вокруг сифона)" checked={!!n} onChange={(on) => setDrawerNotch(f.id, sec.id, z.id, on ? 'auto' : undefined)} />
      {n && (
        <>
          <div className="grid2">
            <LengthField label="Ширина выемки" value={n.width} unit={unit} min={40} onCommit={(width) => set({ width })} />
            <LengthField label="Глубина от задней стенки" value={n.depth} unit={unit} min={20} onCommit={(depth) => set({ depth })} />
            <LengthField label="Высота (сверху)" value={n.height} unit={unit} min={20} onCommit={(height) => set({ height })} />
            <LengthField label="От левого края шкафа" value={f.width / 2 + n.x - n.width / 2} unit={unit} min={0} onCommit={(d) => set({ x: d - f.width / 2 + n.width / 2 })} />
          </div>
          <button className="small-btn" onClick={() => setDrawerNotch(f.id, sec.id, z.id, 'auto')} title="Выемка вокруг сифона и измельчителя с запасом 30 мм">
            По сифону
          </button>
          <p className="muted small">Выше короба — выемка на всю высоту (в плане буква П, дно тоже с вырезом). Ход ящика проверяется на всём выдвижении (⚠).</p>
        </>
      )}
    </div>
  );
}

function InsertForm({
  f,
  corner,
  sec,
  zones,
  at,
  onDone,
  run,
}: {
  f: FurnitureItem;
  corner: boolean;
  sec: SectionSpec;
  zones: ZoneSpec[];
  at: number;
  onDone: () => void;
  run: (req: ZoneRequest, label: string) => void;
}) {
  const unit = useEditor((s) => s.project.settings.unit);
  const [kind, setKind] = useState<ZoneKind>(corner ? 'door' : 'drawer');
  const [h, setH] = useState(corner ? DEF_H.door : DEF_H.drawer);
  const [nk, setNk] = useState<NicheKind>('oven');
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    requestAnimationFrame(() => ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  }, [at]);
  void f;
  const below = at > 0 ? zoneName(zones, zones[at - 1], sec.niches) : 'низом секции';
  const above = at < zones.length ? zoneName(zones, zones[at], sec.niches) : 'верхом секции';
  return (
    <div ref={ref} className="zone-insert props" role="group" aria-label="Вставить зону">
      <b className="small">
        Вставить между: {below} и {above}
      </b>
      <div className="segmented wrap">
        {(corner ? CORNER_KINDS : INSERT_KINDS).map((k) => (
          <button
            key={k}
            className={kind === k ? 'active' : ''}
            onClick={() => {
              setKind(k);
              setH(DEF_H[k]);
            }}
          >
            {KIND_SHORT[k]}
          </button>
        ))}
      </div>
      {kind === 'niche' && (
        <div className="segmented wrap" aria-label="Под какую технику">
          {NICHE_KINDS.map(([k, l]) => (
            <button key={k} aria-pressed={nk === k} className={nk === k ? 'active' : ''} onClick={() => setNk(k)}>
              {l}
            </button>
          ))}
        </div>
      )}
      <LengthField label={kind === 'niche' || kind === 'open' ? 'Высота проёма' : 'Высота фасада'} value={h} unit={unit} min={ZONE_MIN[kind]} onCommit={setH} />
      <div className="segmented">
        <button
          className="active"
          onClick={() => {
            run(
              {
                kind: 'insert',
                sectionId: sec.id,
                at,
                zone: {
                  kind,
                  height: h,
                  ...(kind === 'niche' ? { niche: nk } : {}),
                },
              },
              `Вставить: ${ZONE_NAMES[kind].toLowerCase()}`,
            );
            onDone();
          }}
        >
          Вставить
        </button>
        <button onClick={onDone}>Отмена</button>
      </div>
    </div>
  );
}

/** Предпросмотр: варианты (1–3), что изменится (было → стало), замечания, «Применить» / «Отмена». */
export function ZonePreviewPanel({ f, c, p, onChange, onClose }: { f: FurnitureItem; c: CabinetSpec; p: ZonePreview; onChange: (p: ZonePreview) => void; onClose: () => void }) {
  const cd: LayoutCandidate = p.result.candidates[p.pick];
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [onClose]);
  const sec = c.sections.find((s) => s.id === p.sectionId);
  const changed = new Set(cd.changes.map((ch) => ch.zoneId));
  const before = sec ? (zonesOf(f, c, sec) ?? []) : [];
  // без изменений — зоны, что остались на месте с той же высотой и настройками (не сама правка)
  const ns = cd.cabinet.sections.find((x) => x.id === p.sectionId);
  const box = (zs: ZoneSpec[] | undefined, F: number) => new Map((zs ? stackLayout(zs, F, c.gap).boxes : []).map((b) => [b.zone.id, b]));
  const b0 = box(before, frontZoneH(f, c));
  const b1 = box(ns?.zones, frontZoneH({ ...f, height: f.height + (cd.heightDelta ?? 0) }, c));
  const same = before.filter((z) => {
    const a = b0.get(z.id);
    const b = b1.get(z.id);
    return !changed.has(z.id) && a && b && Math.abs(a.z0 - b.z0) < 0.5 && Math.abs(a.z1 - b.z1) < 0.5 && JSON.stringify(a.zone) === JSON.stringify(b.zone);
  });
  const opts = p.result.candidates.slice(0, 3);
  const short = (t: string) => (t.includes(' — ') ? t.split(' — ').slice(1).join(' — ') : t);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    requestAnimationFrame(() => ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  }, []);
  return (
    <div ref={ref} className="zone-preview" role="dialog" aria-label={`Предпросмотр: ${p.label}`}>
      <b>{p.label}</b>
      {p.result.shortage ? (
        <p className="warn-text small">
          Места не хватает: {Math.round(p.result.shortage)} мм ({p.result.code ?? 'SECTION_OVERFLOW'}).
        </p>
      ) : null}
      {opts.length > 1 && (
        <div className="zone-options" role="radiogroup" aria-label="Варианты">
          {opts.map((o, i) => (
            <button key={o.id} role="radio" aria-checked={i === p.pick} className={i === p.pick ? 'active' : ''} onClick={() => onChange({ ...p, pick: i })} title={o.reason}>
              {short(o.title)}
            </button>
          ))}
        </div>
      )}
      {opts.length === 1 && <p className="small">{short(cd.title)}</p>}
      <p className="muted small">{cd.reason}</p>
      {cd.heightDelta ? (
        <p className="small">
          Высота шкафа: {Math.round(f.height)} → {Math.round(f.height + cd.heightDelta)} мм
        </p>
      ) : null}
      {cd.changes.length > 0 && (
        <ul className="zone-changes small">
          {cd.changes.map((ch) => (
            <li key={ch.zoneId}>
              {ch.name}:{' '}
              {ch.removed
                ? 'удаляется'
                : [
                    ch.from !== undefined && ch.to !== undefined ? `${Math.round(ch.from)} → ${Math.round(ch.to)} мм` : '',
                    ch.moved ? `сдвиг ${ch.moved > 0 ? 'вверх' : 'вниз'} на ${Math.abs(Math.round(ch.moved))} мм` : '',
                  ]
                    .filter(Boolean)
                    .join(', ')}
            </li>
          ))}
        </ul>
      )}
      {same.length > 0 && <p className="muted small">Без изменений: {same.map((z) => zoneName(before, z, sec?.niches)).join(', ')}</p>}
      {cd.warnings.map((w) => (
        <p key={w} className="warn-text small">
          {w}
        </p>
      ))}
      <div className="segmented">
        <button
          className="active"
          onClick={() => {
            applyZoneCandidate(f.id, cd, p.label);
            onClose();
          }}
        >
          Применить
        </button>
        <button onClick={onClose}>Отмена</button>
      </div>
    </div>
  );
}

/** Места «＋» на схеме: границы зон секции (низ, между зонами, верх) в координатах предмета (z от пола). */
export function insertSpots(f: FurnitureItem, c: CabinetSpec): { sectionId: Id; at: number; x: number; z: number }[] {
  if (c.shape || (c.corner && c.sections.length < 2)) return [];
  const fr = frameOf(f, c);
  const spans = sectionSpans(c, fr);
  const fz0 = fr.b0 + c.gap / 2;
  const out: { sectionId: Id; at: number; x: number; z: number }[] = [];
  // угловой: «＋» у торца каждого плеча на развёртке схемы
  const uf = c.corner ? cornerUnfold(f, c) : null;
  c.sections.forEach((sec, si) => {
    const zones = zonesOf(f, c, sec);
    if (!zones || (uf && si > 1) || isBlindSection(c, sec.id)) return;
    const L = stackLayout(zones, frontZoneH(f, c), c.gap);
    const end = uf ? (si === 0 ? uf.legAEnd : uf.legBEnd) : 0;
    const x = uf ? end + (end > uf.xB ? -40 : 40) : spans[si].x1 - 40;
    L.boxes.forEach((b, i) => {
      out.push({
        sectionId: sec.id,
        at: i,
        z: fz0 + (i === 0 ? b.z0 : b.z0 - c.gap / 2),
        x,
      });
    });
    const last = L.boxes[L.boxes.length - 1];
    if (last) out.push({ sectionId: sec.id, at: L.boxes.length, z: fz0 + last.z1, x });
  });
  return out;
}
