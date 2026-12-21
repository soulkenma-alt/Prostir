// Профиль размеров (ТЗ «Мебель → Кухня» §2): выбор для новых модулей (уже стоящая мебель не меняется), «Мой стандарт»,
// «Применить профиль к выбранным» — предпросмотр списком (что изменится, что подгоняется, что не применится и почему), затем одна команда истории.
import { fitCabinet, isCabinet, cabinetOf, sectionWidthError } from '../model/cabinet';
import { syncCabinet, zonesError } from '../model/cabinetStack';
import { catalogEntry } from '../model/catalog';
import { getActiveVariant } from '../model/factory';
import { axes } from '../geometry/furniture/furniture';
import {
  PROFILE_NAMES,
  UKRAINE,
  editProfile,
  profileKind,
  profiledCabinet,
  profiledSize,
  profiledWallGap,
  resolveProfile,
  type KitchenProfile,
  type ProfileId,
  type ProfileKey,
  type ResolvedProfile,
} from '../model/sizeProfiles';
import type { FurnitureItem, Id, Variant } from '../model/types';
import { askChoice, commitVariant, flash, useEditor } from '../store/editor';

const setSettings = (patch: Partial<ReturnType<typeof useEditor.getState>['project']['settings']>) => {
  const s = useEditor.getState();
  useEditor.setState({ project: { ...s.project, settings: { ...s.project.settings, ...patch } } });
};

/** Выбрать профиль для новых модулей. Настройка проекта, не в истории; мебель не меняется. */
export function setKitchenProfile(id: ProfileId): void {
  setSettings({ kitchenProfile: id });
  const gap = resolveProfile(id, useEditor.getState().project.settings.customProfile).values.baseRearServiceGap;
  flash(`Профиль размеров: ${PROFILE_NAMES[id]}.${gap > 0 ? ` Нижние шкафы встают в ${gap} мм от стены (место под трубы и розетки).` : ''} Уже размещённые модули не изменятся`);
}

/** «Мой стандарт»: правка поля (свес пересчитывает отступ от стены, §2.4). Сам переключает на «Мой стандарт». */
export function setCustomProfileValue(k: ProfileKey | 'countertopFrontOverhang', v: number): void {
  const st = useEditor.getState().project.settings;
  const cur = resolveProfile('custom', st.customProfile).values;
  setSettings({ customProfile: editProfile(cur, k, v), kitchenProfile: 'custom' });
}

/** «Сделать Мой стандарт на основе этого» / «Скопировать текущий». */
export function copyToCustomProfile(id: ProfileId): void {
  const st = useEditor.getState().project.settings;
  setSettings({ customProfile: { ...resolveProfile(id, st.customProfile).values }, kitchenProfile: 'custom' });
  flash(`«Мой стандарт» — копия «${PROFILE_NAMES[id]}». Уже размещённые модули не изменятся`);
}

/** «Сбросить к Стандарту Украины». */
export function resetCustomProfile(): void {
  setSettings({ customProfile: { ...UKRAINE }, kitchenProfile: 'custom' });
}

export interface ProfileChange {
  id: Id;
  name: string;
  /** Что меняется («Г 600 → 518», …). */
  changes: string[];
  /** Что подгоняется в конструкции (ящики, секции, полки). */
  fitted: string[];
  /** Почему не применится (пусто — применится). */
  conflict?: string;
  next?: FurnitureItem;
}

/** Что даст профиль предмету: новые размеры, подгонка конструкции, конфликт. null — профиль предмет не касается. */
export function profileChange(f: FurnitureItem, prof: ResolvedProfile): ProfileChange | null {
  const p: KitchenProfile = prof.values;
  const e = catalogEntry(f.type);
  if (!e || !profileKind(e) || f.host) return null;
  const s = profiledSize({ ...e, width: f.width, depth: f.depth, height: f.height, elevation: f.elevation }, p);
  const fr = (a: number, b: number, label: string) => (Math.abs(a - b) > 0.5 ? [`${label} ${Math.round(a)} → ${Math.round(b)}`] : []);
  const gap0 = f.wallGap ?? 0;
  const gap1 = profiledWallGap(e, p);
  const changes = [...fr(f.depth, s.depth, 'Г'), ...fr(f.height, s.height, 'В'), ...fr(f.elevation, s.elevation, 'от пола'), ...fr(gap0, gap1, 'отступ от стены')];
  // стена на месте: задняя грань сдвигается на разницу отступов, центр — ещё на половину разницы глубин вдоль оси фасада
  const { uy } = axes(f);
  const dd = (s.depth - f.depth) / 2 + (gap1 - gap0);
  const { wallGap: _g, dimensionOverrides: _o, ...rest } = f;
  const sized: FurnitureItem = {
    ...rest,
    x: f.x + uy.x * dd,
    y: f.y + uy.y * dd,
    depth: s.depth,
    height: s.height,
    elevation: s.elevation,
    createdFromProfileId: prof.id,
    ...(gap1 > 0 ? { wallGap: gap1 } : {}),
  };
  const out: ProfileChange = { id: f.id, name: f.name, changes, fitted: [] };
  if (!isCabinet(f)) {
    out.next = sized;
    return out;
  }
  const c0 = cabinetOf(f)!;
  const c1 = profiledCabinet(sized, c0, e, p);
  if (c1.base.height !== c0.base.height) changes.push(`основание ${Math.round(c0.base.height)} → ${Math.round(c1.base.height)}`);
  if (c1.corner && c0.corner && (c1.corner.depthBack !== c0.corner.depthBack || c1.corner.depthSide !== c0.corner.depthSide)) changes.push(`глубина плеч → ${Math.round(c1.corner.depthBack ?? 0)}`);
  const fit = fitCabinet(sized, c1, { f, c: c0 });
  const next = syncCabinet(sized, fit.cabinet);
  out.fitted = fit.notes;
  const err = zonesError(sized, next) ?? sectionWidthError(sized, next);
  if (err && !(zonesError(f, c0) ?? sectionWidthError(f, c0))) out.conflict = err;
  // закреплённые зоны не подгоняются молча: если их высоты пришлось бы менять — конфликт
  const lockedChanged = c0.sections.some((s0) =>
    (s0.zones ?? []).some((z) => {
      if (!z.lock) return false;
      const z1 = next.sections.find((x) => x.id === s0.id)?.zones?.find((x) => x.id === z.id);
      return !z1 || (z.height ?? 0) !== (z1.height ?? 0);
    }),
  );
  if (!out.conflict && lockedChanged) out.conflict = 'закреплённая высота зоны не помещается в новую высоту — снимите замок или измените зону';
  if (!out.conflict) out.next = { ...sized, cabinet: next };
  return out;
}

/** Предпросмотр для выбранных: список изменений по предметам. */
export function profilePreview(v: Variant, ids: Id[], p: ResolvedProfile): ProfileChange[] {
  return ids.map((id) => v.furniture[id]).filter((f): f is FurnitureItem => !!f).flatMap((f) => profileChange(f, p) ?? []);
}

/** «Применить профиль к выбранным»: окно с предпросмотром, затем одна команда. Конфликтные не меняются. */
export function applyProfileToSelected(profileId?: ProfileId): void {
  const s = useEditor.getState();
  if (s.selection.kind !== 'furniture') return;
  const prof = resolveProfile(profileId ?? s.project.settings.kitchenProfile, s.project.settings.customProfile);
  const v = getActiveVariant(s.project);
  const list = profilePreview(v, s.selection.ids, prof);
  const todo = list.filter((x) => x.next && (x.changes.length || x.fitted.length));
  const lines = [
    ...list.map((x) =>
      x.conflict
        ? `✕ ${x.name}: не применится — ${x.conflict}`
        : !x.changes.length && !x.fitted.length
          ? `= ${x.name}: уже по профилю`
          : `• ${x.name}: ${x.changes.join(', ')}${x.fitted.length ? `; подгонка: ${x.fitted.join('; ')}` : ''}`,
    ),
  ];
  const skipped = s.selection.ids.length - list.length;
  if (skipped > 0) lines.push(`Не касается профиля (техника, мебель комнат, встроенное в нишу): ${skipped}`);
  if (!todo.length) {
    askChoice(`Профиль «${prof.name}»`, `${lines.join('\n')}\n\nМенять нечего.`, [{ label: 'Закрыть', primary: true, run: () => {} }]);
    return;
  }
  askChoice(`Применить профиль «${prof.name}»`, `${lines.join('\n')}\n\nШирина не меняется, положение у стены сохраняется (с отступом профиля). Новая глубина может задеть соседей — проверьте ⚠ после применения. Одна команда — Ctrl+Z вернёт всё.`, [
    { label: 'Отмена', run: () => {} },
    {
      label: `Применить (${todo.length})`,
      primary: true,
      run: () => {
        const cur = getActiveVariant(useEditor.getState().project);
        const furniture = { ...cur.furniture };
        for (const x of todo) furniture[x.id] = x.next!;
        commitVariant(`Профиль: ${prof.name}`, { ...cur, furniture });
      },
    },
  ]);
}
