// «Собрать кухню»: форма (прямая / Г / П), стены по порядку, ряды, угловой, направление; препятствия с выбором;
// по каждому плечу — участки, места (вид, ширина, 🔒, порядок, убрать), остаток; «Создать» — одна команда.
import { useMemo } from 'react';
import { Icon } from '../icons';
import {
  cancelKitchenBuild,
  createKitchen,
  editSlots,
  flipBuildSides,
  moveBuildWall,
  removeBuildWall,
  setBuildOption,
  setCornerFlip,
  setObstacleChoice,
  setKeepChoice,
  type SlotOp,
} from '../../commands/kitchenBuildActions';
import { isGuideBoundary, planKitchen, type PlanObstacle, type PlanSegment } from '../../geometry/kitchen/kitchenPlan';
import { getDerived } from '../../geometry/derived';
import { getActiveVariant } from '../../model/factory';
import { CORNER_HINT, CORNER_NAMES, isBlindCorner, SHAPE_ARMS, SHAPE_NAMES, SLOT_NAMES, kitchenProtected, type KitchenShape, type ObstacleChoice, type SlotKind } from '../../model/kitchenLayout';
import { KEEP_NAMES, PROTECT_NAMES, keepChoicesFor, withWidth } from '../../model/ownership';
import { useEditor, activeProfile } from '../../store/editor';
import { Check, LengthField } from '../fields';

const mm = (x: number) => Math.round(x);
const TIER = { lower: 'нижний', upper: 'верхний' } as const;
const CHOICES: { id: ObstacleChoice; label: string; title: string }[] = [
  { id: 'stop', label: 'Остановить', title: 'Ряд кончается перед препятствием' },
  { id: 'gap', label: 'Промежуток', title: 'Место до препятствия остаётся свободным, ряд продолжается за ним' },
  { id: 'continue', label: 'Продолжить', title: 'Модули и до препятствия, и за ним' },
];
const LOWER_KINDS: SlotKind[] = ['door', 'drawers', 'sink', 'hob', 'appliance', 'cargo', 'tall', 'free'];
const UPPER_KINDS: SlotKind[] = ['door', 'free'];

export function KitchenBuildPanel() {
  const b = useEditor((s) => s.kitchenBuild);
  const project = useEditor((s) => s.project);
  const unit = project.settings.unit;
  const v = getActiveVariant(project);
  const plan = useMemo(() => (b ? planKitchen(v, b, activeProfile()) : null), [v, b]);
  if (!b || !plan) return null;
  const need = SHAPE_ARMS[b.shape];
  const geom = getDerived(v).geom;
  const wallLen = (id: string) => mm(geom.walls.get(id)?.length ?? 0);
  const guideName = (id: string) => {
    const w = geom.walls.get(id)?.wall;
    return w && isGuideBoundary(w) ? '«Граница»' : 'Стена';
  };
  return (
    <div className="props kitchen-build">
      <p className="muted small">
        {b.replace ? 'Пересборка кухни: обычные модули заменятся новыми при «Обновить компоновку»; ваши (купленные, установленные, изменённые вручную) — как решите ниже. ' : ''}Кликните по стенам или
        линиям «Границы» по порядку обхода — со стороны, где встанут шкафы. «Граница» — только направляющая: стеной она не становится, навесные по ней не ставятся. Шкафы появятся одной командой; потом
        каждый правится отдельно.
      </p>
      {b.replace && <KeptItems layoutId={b.replace} />}
      <div className="segmented">
        {(['straight', 'L', 'U'] as KitchenShape[]).map((sh) => (
          <button aria-pressed={!!(b.shape === sh)} key={sh} className={b.shape === sh ? 'active' : ''} onClick={() => setBuildOption({ shape: sh })}>
            {SHAPE_NAMES[sh]}
          </button>
        ))}
      </div>
      <div className="field">
        <span className="field-label">
          Направляющие по порядку: {b.walls.length} {plan.arms.length && plan.arms.length !== b.walls.length ? `(плеч ${plan.arms.length})` : ''} — нужно{' '}
          {need === 1 ? '1 (или несколько на одной прямой)' : need}
        </span>
        {b.walls.map((w, i) => (
          <div key={w.wallId} className="kb-wall">
            <span>
              {i + 1}. {guideName(w.wallId)} {wallLen(w.wallId)} мм
            </span>
            <button className="ct-lock" title="Раньше по обходу" disabled={i === 0} onClick={() => moveBuildWall(i, -1)}>
              ↑
            </button>
            <button className="ct-lock" title="Позже по обходу" disabled={i === b.walls.length - 1} onClick={() => moveBuildWall(i, 1)}>
              ↓
            </button>
            <button aria-label="Убрать стену" className="ct-lock" title="Убрать стену" onClick={() => removeBuildWall(i)}>
              <Icon name="close" size={16} />
            </button>
          </div>
        ))}
      </div>
      <div className="grid2">
        <Check label="Нижний ряд" checked={b.lower} onChange={(lower) => setBuildOption({ lower })} />
        <Check label="Верхний ряд" checked={b.upper} onChange={(upper) => setBuildOption({ upper })} />
        <Check label="Антресоли до потолка" checked={!!b.mezzanine} onChange={(mezzanine) => setBuildOption({ mezzanine })} />
      </div>
      {b.shape !== 'straight' && (
        <div className="field">
          <span className="field-label">Нижний угловой</span>
          <div className="segmented wrap">
            {(['L', 'diagonal', 'blind', 'sink', 'diagonalSink', 'blindSink'] as const).map((k) => (
              <button aria-pressed={!!(b.corner === k)} key={k} className={b.corner === k ? 'active' : ''} onClick={() => setBuildOption({ corner: k })} title={CORNER_HINT[k]}>
                {CORNER_NAMES[k]} {k === 'blind' ? '1000×600' : k === 'blindSink' ? '1150×600' : '900×900'}
              </button>
            ))}
          </div>
          <p className="muted small">{CORNER_HINT[b.corner]}</p>
          {isBlindCorner(b.corner) &&
            plan.corners
              .filter((c) => c.right)
              .map((c) => {
                const A = plan.arms[c.index];
                const B = plan.arms[c.index + 1];
                const locked = !!b.cornerLock?.[c.index];
                const cur = !!plan.cornerFlips[c.index];
                const opt = (flip: boolean, arm: typeof A) => (
                  <button
                    aria-pressed={!!(locked && cur === flip)}
                    key={String(flip)}
                    className={locked && cur === flip ? 'active' : ''}
                    onClick={() => setCornerFlip(c.index, flip)}
                    title="Закрепить: автосборка эту ориентацию не меняет"
                  >
                    вдоль стены {mm(arm.length)}
                  </button>
                );
                return (
                  <div key={c.index} className="field">
                    <span className="field-label">
                      Угол {c.index + 1}: глухая часть{!locked && <span className="muted"> — сейчас вдоль стены {mm((cur ? B : A).length)}</span>}
                    </span>
                    <div className="segmented wrap" role="radiogroup" aria-label={`Угол ${c.index + 1}: глухая часть`}>
                      <button
                        aria-pressed={!!!locked}
                        className={!locked ? 'active' : ''}
                        onClick={() => setCornerFlip(c.index, null)}
                        title="Пробуются обе ориентации — берётся та, где больше помещается"
                      >
                        Авто
                      </button>
                      {opt(false, A)}
                      {opt(true, B)}
                    </div>
                  </div>
                );
              })}
          {plan.cornerNotes.map((t) => (
            <p key={t} className="small">
              ✓ {t}
            </p>
          ))}
        </div>
      )}
      <button
        className="small-btn"
        onClick={() => setBuildOption({ reverse: !b.reverse })}
        title={b.shape === 'straight' ? 'Модули — от другого конца стены' : 'Обход стен в обратном порядке: угловой встанет спинкой к другой стене'}
      >
        ⇄ {b.shape === 'straight' ? 'От другого конца' : 'Обратный обход'}
        {b.reverse ? ' (вкл.)' : ''}
      </button>

      {b.walls.length > 0 && (
        <button className="small-btn" onClick={flipBuildSides} title="Шкафы — по другую сторону выбранных линий (меняется только предпросмотр)">
          ⇄ Сторона размещения
        </button>
      )}

      {plan.error && <p className="warn-text small">{plan.error}</p>}
      {!plan.error && (
        <>
          {plan.obstacles.length > 0 && (
            <div className="field">
              <span className="field-label">Препятствия на пути рядов</span>
              {plan.obstacles.map((o) => (
                <ObstacleRow key={o.key} o={o} />
              ))}
            </div>
          )}
          {plan.arms.map((arm) =>
            plan.rows
              .filter((r) => r.arm === arm.index)
              .map((r) => (
                <details key={`${r.tier}:${arm.index}`} className="cab-more kb-arm" open>
                  <summary>
                    Плечо {arm.index + 1} · {TIER[r.tier]}: {mm(arm.length)} мм{r.startNote ? ` · у начала: ${r.startNote}` : ''}
                    {r.endNote ? ` · у конца: ${r.endNote}` : ''}
                    {r.stoppedAt ? ` · ${r.stoppedAt}` : ''}
                  </summary>
                  {plan.segments
                    .filter((s) => s.arm === arm.index && s.tier === r.tier)
                    .map((s, i) => (
                      <Segment key={s.key} s={s} n={i + 1} unit={unit} />
                    ))}
                </details>
              )),
          )}
          {plan.problems.map((p) => (
            <p key={p} className="warn-text small">
              ⚠ {p}
            </p>
          ))}
        </>
      )}
      <div className="btn-row">
        <button className="primary" disabled={!plan.ok || !!plan.error} onClick={createKitchen} title={plan.ok ? 'Создать все шкафы одной командой' : 'Сначала ответьте на вопросы выше'}>
          {b.replace ? 'Обновить компоновку' : 'Создать'} ({plan.items.length})
        </button>
        <button onClick={cancelKitchenBuild}>Отмена</button>
      </div>
    </div>
  );
}

/** Пересборка: ваши предметы кухни — по умолчанию остаются на месте, новые модули встают вокруг них. */
function KeptItems({ layoutId }: { layoutId: string }) {
  const b = useEditor((s) => s.kitchenBuild);
  const v = getActiveVariant(useEditor((s) => s.project));
  const list = kitchenProtected(v, layoutId);
  if (!b || !list.length) return null;
  return (
    <div className="field">
      <span className="field-label">Ваша мебель в этой кухне ({list.length}) — без вашего решения не меняется</span>
      {list.map(({ item, reasons }) => {
        const choice = b.keep?.[item.id] ?? 'keep';
        return (
          <div key={item.id} className="kb-obstacle">
            <span className="small">
              {withWidth(item)} — {reasons.map((r) => PROTECT_NAMES[r]).join(', ')}
            </span>
            <div className="segmented wrap">
              {keepChoicesFor(item).map((c) => (
                <button
                  key={c}
                  className={choice === c ? 'active' : ''}
                  title={
                    c === 'keep'
                      ? 'Остаётся на месте как есть (размеры, конструкция, фасады); новые модули — вокруг'
                      : c === 'unplace'
                        ? 'Убрать с плана в «Мою кухонную мебель» — не удаляется, можно поставить позже'
                        : 'Удалить и поставить на его место новый модуль (ваши правки пропадут; Ctrl+Z вернёт)'
                  }
                  onClick={() => setKeepChoice(item.id, c)}
                >
                  {KEEP_NAMES[c]}
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function ObstacleRow({ o }: { o: PlanObstacle }) {
  const opts = o.window ? [...CHOICES, { id: 'through' as const, label: 'Не мешает', title: 'Ставить и под окном (подоконник ниже верха столешницы — проверьте)' }] : CHOICES;
  return (
    <div className={`kb-obstacle${o.choice ? '' : ' pending'}`}>
      <span className="small">
        {!o.choice && '❓ '}«{o.name}» — {TIER[o.tier]} ряд, плечо {o.arm + 1}, {mm(o.t0)}–{mm(o.t1)} мм
      </span>
      <div className="segmented wrap">
        {opts.map((c) => (
          <button aria-pressed={!!(o.choice === c.id)} key={c.id} className={o.choice === c.id ? 'active' : ''} title={c.title} onClick={() => setObstacleChoice(o.key, o.arm, c.id)}>
            {c.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function Segment({ s, n, unit }: { s: PlanSegment; n: number; unit: ReturnType<typeof useEditor.getState>['project']['settings']['unit'] }) {
  const len = s.t1 - s.t0;
  if (s.kind === 'gap')
    return (
      <p className="muted small">
        Участок {n}: промежуток {mm(len)} мм — свободно (по вашему выбору).
      </p>
    );
  const cur = s.slots.map((p) => p.slot);
  const run = (op: SlotOp) => editSlots(s.key, cur, len, op);
  const kinds = s.tier === 'upper' ? UPPER_KINDS : LOWER_KINDS;
  const sum = cur.reduce((q, x) => q + x.width, 0);
  const rest =
    s.restKind === 'none'
      ? 'без остатка'
      : s.restKind === 'gap'
        ? `зазор ${mm(s.rest)} мм (добор не нужен)`
        : s.restKind === 'filler'
          ? `добор ${mm(s.rest)} мм`
          : `свободно ${mm(s.rest)} мм — можно добавить модуль`;
  return (
    <div className="kb-seg">
      <p className="small">
        Участок {n}: {mm(len)} мм = {cur.map((x) => mm(x.width)).join(' + ') || '0'} {sum ? `(${mm(sum)})` : ''} · {rest}
        {s.edited ? '' : ' · авто'}
      </p>
      {s.slots.map((p, i) => (
        <div key={p.slot.id} className="kb-slot">
          <select value={p.slot.kind} onChange={(e) => run({ op: 'kind', id: p.slot.id, kind: e.target.value as SlotKind })}>
            {kinds.map((k) => (
              <option key={k} value={k}>
                {SLOT_NAMES[k]}
              </option>
            ))}
          </select>
          <LengthField label="" value={p.slot.width} unit={unit} min={20} onCommit={(width) => run({ op: 'width', id: p.slot.id, width })} />
          <button
            className="ct-lock"
            title={p.slot.locked ? 'Ширина закреплена — открепить (будет подгоняться)' : 'Закрепить ширину'}
            onClick={() => run({ op: 'lock', id: p.slot.id, locked: !p.slot.locked })}
          >
            <Icon name={p.slot.locked ? 'lock' : 'unlock'} size={16} />
          </button>
          <button className="ct-lock" title="Раньше в ряду" disabled={i === 0} onClick={() => run({ op: 'move', id: p.slot.id, dir: -1 })}>
            ←
          </button>
          <button className="ct-lock" title="Позже в ряду" disabled={i === s.slots.length - 1} onClick={() => run({ op: 'move', id: p.slot.id, dir: 1 })}>
            →
          </button>
          <button aria-label="Убрать из ряда" className="ct-lock" title="Убрать из ряда" onClick={() => run({ op: 'remove', id: p.slot.id })}>
            <Icon name="close" size={16} />
          </button>
        </div>
      ))}
      {s.dropped.length > 0 && <p className="warn-text small">Не поместились: {s.dropped.map((d) => `${SLOT_NAMES[d.kind]} ${mm(d.width)}`).join(', ')}</p>}
      <div className="segmented wrap">
        <button onClick={() => run({ op: 'add', kind: 'door' })}>＋ модуль</button>
        {s.tier === 'lower' && <button onClick={() => run({ op: 'add', kind: 'cargo' })}>＋ карго 150</button>}
        {s.tier === 'lower' && <button onClick={() => run({ op: 'add', kind: 'tall' })}>＋ пенал</button>}
        <button onClick={() => run({ op: 'add', kind: 'free' })}>＋ свободно</button>
        {s.edited && <button onClick={() => run({ op: 'reset' })}>Заполнить заново</button>}
      </div>
    </div>
  );
}

/** Полоска над планом при ручной сборке: форма, сколько стен выбрать, что делать дальше — крупно, для первого раза. */
export function KitchenPickBanner() {
  const b = useEditor((s) => s.kitchenBuild);
  const viewing = useEditor((s) => s.kitchenWizard?.viewing ?? null);
  const project = useEditor((s) => s.project);
  const v = getActiveVariant(project);
  const plan = useMemo(() => (b ? planKitchen(v, b, activeProfile()) : null), [v, b]);
  if (!b || !plan || viewing !== null) return null;
  const need = SHAPE_ARMS[b.shape];
  const got = b.walls.length;
  const enough = plan.arms.length >= need && !plan.error;
  return (
    <div className="kb-banner" role="region" aria-label="Собрать кухню: выбор стен">
      <div className="kb-banner-row">
        <strong>Собрать кухню</strong>
        <div className="segmented" role="radiogroup" aria-label="Форма кухни">
          {(['straight', 'L', 'U'] as KitchenShape[]).map((sh) => (
            <button key={sh} role="radio" aria-checked={b.shape === sh} className={b.shape === sh ? 'active' : ''} onClick={() => setBuildOption({ shape: sh })}>
              {SHAPE_NAMES[sh]} · {SHAPE_ARMS[sh]}
            </button>
          ))}
        </div>
      </div>
      <p className={enough && plan.ok ? 'kb-banner-step done' : 'kb-banner-step'}>
        {enough && !plan.ok ? (
          <span className="warn-text">Стены выбраны, но нужно решение — в панели справа: {plan.problems[0] ?? 'проверьте план'}</span>
        ) : enough ? (
          <>✓ Стены выбраны. Проверьте шкафы на плане и нажмите «Создать».</>
        ) : (
          <>
            <span className="kb-banner-num">{Math.min(got + 1, need)}</span>
            Нажмите на {need > 1 ? `${got + 1}-ю стену из ${need}` : 'стену'}, вдоль которой встанут шкафы{got > 0 ? ' (по порядку обхода)' : ''}. Подходящие стены подсвечены синим.
          </>
        )}
        {plan.error && got >= need && <span className="warn-text"> {plan.error}</span>}
      </p>
      <div className="kb-banner-row">
        <button onClick={cancelKitchenBuild}>Отмена</button>
        {got > 0 && <button onClick={() => removeBuildWall(got - 1)}>Убрать последнюю</button>}
        <button className="primary" disabled={!enough || !plan.ok} onClick={createKitchen} title={!plan.ok && enough ? plan.problems[0] : 'Шкафы появятся одной командой (Ctrl+Z — как было)'}>
          Создать
        </button>
      </div>
    </div>
  );
}
