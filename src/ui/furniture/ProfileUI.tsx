// Профиль размеров кухни (ТЗ «Мебель → Кухня» §2, §12.4): выбор строго из трёх в «Мебель → Кухня» (для новых модулей),
// готовые — только просмотр, «Мой стандарт» — поля (основные и дополнительные) с вычисляемыми величинами;
// строка профиля у нового модуля и «Размеры по профилю…» у поставленного.
import { applyProfileToSelected, copyToCustomProfile, resetCustomProfile, setCustomProfileValue, setKitchenProfile } from '../../commands/profileActions';
import { setWallGapAction } from '../../commands/actions';
import { patchDraft } from '../../commands/draftActions';
import { catalogEntry } from '../../model/catalog';
import { cabinetOf } from '../../model/cabinet';
import {
  PROFILE_FIELDS,
  PROFILE_IDS,
  PROFILE_NAMES,
  PROFILE_NOTES,
  editProfile,
  profileComputed,
  profileKind,
  profileProblems,
  resolveProfile,
  type KitchenProfile,
  type ProfileId,
  type ProfileKey,
} from '../../model/sizeProfiles';
import type { FurnitureItem } from '../../model/types';
import { DRAFT_ID, askConfirm, flash, useEditor } from '../../store/editor';
import { NumberField } from '../fields';

const ZERO_OK = new Set<ProfileKey>(['baseRearServiceGap', 'legsHeight', 'toeKickInset', 'facadeGap']);

/** Правка поля «Моего стандарта» с проверкой: размер > 0 (у отступов — ≥ 0); утопленная столешница — с подтверждением. */
function commitField(cur: KitchenProfile, k: ProfileKey | 'countertopFrontOverhang', v: number): void {
  if (!Number.isFinite(v) || v < 0 || (v === 0 && k !== 'countertopFrontOverhang' && !ZERO_OK.has(k as ProfileKey))) {
    flash('Введите положительный размер');
    return;
  }
  const next = editProfile(cur, k, v);
  if (k === 'countertopFrontOverhang' && cur.countertopDepth - cur.baseOuterDepth - v < 0) {
    flash('Свес больше, чем позволяет глубина столешницы: отступ от стены не может быть меньше 0 — поставлен 0');
  }
  const ov = profileComputed(next).countertopFrontOverhang;
  if (ov < 0 && profileComputed(cur).countertopFrontOverhang >= 0) {
    askConfirm('Утопленная столешница', `Шкаф будет выступать за столешницу на ${-ov} мм. Оставить так?`, () => setCustomProfileValue(k, v), 'Оставить');
    return;
  }
  setCustomProfileValue(k, v);
}

/** Выбор профиля для новых модулей и его значения; `bare` — только значения (окно «⚙» строки кухни в каталоге). */
export function ProfilePicker({ bare = false }: { bare?: boolean } = {}) {
  const st = useEditor((s) => s.project.settings);
  const prof = resolveProfile(st.kitchenProfile, st.customProfile);
  const v = prof.values;
  const c = profileComputed(v);
  const pr = profileProblems(v);
  const main = PROFILE_FIELDS.filter((f) => !f.extra);
  const extra = PROFILE_FIELDS.filter((f) => f.extra);
  const field = (f: (typeof PROFILE_FIELDS)[number]) => <NumberField key={f.key} label={f.label} value={v[f.key]} suffix="мм" decimals={0} onCommit={(x) => commitField(v, f.key, x)} />;
  const gapHint = v.baseRearServiceGap > 0 && (
    <p className="hint small profile-gap">
      Нижние шкафы встают в <b>{v.baseRearServiceGap} мм</b> от стены — место под трубы и розетки. Вплотную — «Отступ от стены» 0 в свойствах шкафа
      {prof.editable ? ' или «Отступ шкафа от стены» в значениях ниже' : ' или профиль «Мой стандарт»'}.
    </p>
  );
  const values = (
    <>
      <p className="muted">
        Нижний <b>{c.baseTotalHeight}</b> ({v.baseBodyHeight} + ножки {v.legsHeight}) × глубина {v.baseOuterDepth} с фасадом · от стены {v.baseRearServiceGap} · столешница {v.countertopDepth}×
        {v.countertopThickness}, свес {c.countertopFrontOverhang} → рабочая поверхность <b>{c.worktopZ}</b>. Верхний {v.wallOuterDepth}×{v.wallHeight} на {v.wallBottomZ} (над столешницей{' '}
        {c.wallGapAboveWorktop}). Пенал {v.tallOuterDepth}×{v.tallHeight}.
      </p>
      <p className="muted">Уже размещённые модули не изменятся. Для них — «Размеры по профилю…» в панели шкафа.</p>
      <p className="muted">{PROFILE_NOTES[prof.id]}</p>
      {prof.editable ? (
        <>
          {main.map(field)}
          <NumberField label="Свес столешницы спереди" value={c.countertopFrontOverhang} suffix="мм" decimals={0} onCommit={(x) => commitField(v, 'countertopFrontOverhang', x)} />
          <p className="muted">
            Считается само: высота нижнего {c.baseTotalHeight}, глубина корпуса без фасада {c.baseBodyDepth}, рабочая поверхность {c.worktopZ}, от столешницы до верхних {c.wallGapAboveWorktop}. Правка
            свеса меняет отступ от стены (и наоборот).
          </p>
          {pr.errors.map((e) => (
            <p key={e} className="warn-text">
              ✕ {e}
            </p>
          ))}
          {pr.warnings.map((w) => (
            <p key={w} className="muted">
              ⚠ {w}
            </p>
          ))}
          <details>
            <summary>Дополнительно</summary>
            <p className="muted">Настройки модели для новых шкафов, не гарантия технологичности изготовления.</p>
            {extra.map(field)}
          </details>
          <button onClick={resetCustomProfile} title="Значения «Моего стандарта» = «Стандарт Украины»">
            Сбросить к Стандарту Украины
          </button>
        </>
      ) : (
        <>
          <table className="mech-values">
            <tbody>
              {PROFILE_FIELDS.map((f) => (
                <tr key={f.key}>
                  <td>{f.label}</td>
                  <td>{v[f.key]} мм</td>
                </tr>
              ))}
            </tbody>
          </table>
          <button onClick={() => copyToCustomProfile(prof.id)} title="«Мой стандарт» с этими значениями — дальше его можно править">
            Сделать «Мой стандарт» на основе этого
          </button>
        </>
      )}
    </>
  );
  if (bare)
    return (
      <div className="profile-pick profile-bare">
        <p className="muted small">
          <b>{prof.name}</b> — размеры новых модулей
        </p>
        {gapHint}
        {values}
      </div>
    );
  return (
    <div className="field profile-pick" data-tour="profile">
      <label className="profile-line" title="Размеры новых модулей. Уже размещённые не изменятся — для них «Размеры по профилю…» в панели шкафа.">
        <span>Профиль размеров</span>
        <select value={prof.id} aria-label="Профиль размеров новых модулей" onChange={(e) => setKitchenProfile(e.target.value as ProfileId)}>
          {PROFILE_IDS.map((id) => (
            <option key={id} value={id}>
              {PROFILE_NAMES[id]}
            </option>
          ))}
        </select>
      </label>
      {gapHint}
      <details className="small">
        <summary>{prof.editable ? 'Мой стандарт — значения' : 'Параметры профиля'}</summary>
        {values}
      </details>
    </div>
  );
}

/** Строка профиля у кухонного модуля: у нового — профиль, основание, столешница; у поставленного — «Размеры по профилю…». */
export function ProfileLine({ f }: { f: FurnitureItem }) {
  const st = useEditor((s) => s.project.settings);
  const e = catalogEntry(f.type);
  const kind = e ? profileKind(e) : null;
  if (!e || !kind || kind === 'hob') return null;
  const prof = resolveProfile(st.kitchenProfile, st.customProfile);
  const c = cabinetOf(f);
  const base = c && c.base.kind !== 'none' ? `${c.base.kind === 'legs' ? 'ножки' : 'цоколь'} ${Math.round(c.base.height)} (входит в В)` : 'без основания';
  const draft = f.id === DRAFT_ID;
  const src = f.createdFromProfileId && f.createdFromProfileId !== 'legacy' ? PROFILE_NAMES[f.createdFromProfileId] : null;
  return (
    <div className="field">
      <p className="muted small">
        {draft ? `Профиль: ${prof.name}. ` : src ? `Создан по профилю «${src}»${f.dimensionOverrides?.length ? ', размеры изменены' : ''}. ` : ''}
        {Math.round(f.width)}×{Math.round(f.depth)}×{Math.round(f.height)} · {base}
        {f.wallGap ? ` · от стены ${Math.round(f.wallGap)}` : ''} · без столешницы
        {kind === 'lower' ? ` (со столешницей ${prof.values.countertopThickness} — рабочая поверхность ${Math.round(f.height + prof.values.countertopThickness)})` : ''}
      </p>
      {(kind === 'lower' || f.wallGap) && (
        <NumberField
          label="Отступ от стены"
          value={f.wallGap ?? 0}
          suffix="мм"
          decimals={0}
          onCommit={(x) => (x < 0 ? flash('Отступ от стены — 0 или больше') : draft ? patchDraft({ wallGap: x > 0 ? x : undefined }) : setWallGapAction([f.id], x))}
        />
      )}
      {!draft && (
        <button onClick={() => applyProfileToSelected()} title="Глубина, высота, основание и отступ от стены по выбранному профилю — сначала список изменений">
          Размеры по профилю…
        </button>
      )}
    </div>
  );
}

/** Несколько выбранных: «Размеры по профилю…», если среди них есть кухонные модули. */
export function ProfileApplyGroup({ items }: { items: FurnitureItem[] }) {
  const n = items.filter((f) => {
    const e = catalogEntry(f.type);
    return e && profileKind(e) && profileKind(e) !== 'hob';
  }).length;
  if (!n) return null;
  return (
    <div className="field">
      <button onClick={() => applyProfileToSelected()} title="Глубина, высота, основание и отступ от стены выбранных кухонных модулей по выбранному профилю — сначала список изменений">
        Размеры по профилю… ({n})
      </button>
    </div>
  );
}
