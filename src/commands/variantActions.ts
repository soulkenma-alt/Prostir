// Варианты планировки: создать, скопировать, переименовать, удалить, переключить; исходная планировка (29.11.2026).
import { getActiveVariant } from '../model/factory';
import type { Project } from '../model/types';
import { newVariant, nextVariantName, type VariantKeep } from '../model/variants';
import { lookKeys } from './finishOptionActions';
import { askChoice, commitProject, flash, switchVariant, useEditor } from '../store/editor';

const project = () => useEditor.getState().project;

/** Пункты окна «Новый вариант…» (порядок — как в окне). Планировка берётся всегда. */
const KEEP_ITEMS: { id: keyof VariantKeep; label: string; short: string; hint: string }[] = [
  { id: 'furniture', label: 'Мебель и столешницы', short: 'мебель и столешницы', hint: 'вместе с собранными кухнями' },
  { id: 'eng', label: 'Инженерные точки и трассы', short: 'инженерия', hint: 'точки, трассы, группы щитка' },
  { id: 'heating', label: 'Тёплый пол', short: 'тёплый пол', hint: 'зоны тёплого пола; без инженерии — без связи с терморегулятором и щитком' },
  { id: 'finish', label: 'Отделка', short: 'отделка', hint: 'пол, стены, потолки, варианты отделки и цвета мебели; без неё мебель — в стандартных цветах' },
];

const keepOf = (ids: string[]): VariantKeep => ({ furniture: ids.includes('furniture'), eng: ids.includes('eng'), heating: ids.includes('heating'), finish: ids.includes('finish') });

/** «Новый пустой» (false) — только планировка, «Копия текущего» (true) — всё, «Новый вариант…» — по выбору. */
type AddMode = boolean | { keep: VariantKeep; name: string };

/** «Новый вариант…»: окно — что оставить из текущего варианта. Исходный вариант не меняется. */
export function addVariantChoose(): void {
  const p = project();
  const cur = getActiveVariant(p);
  useEditor.setState({
    dialog: {
      kind: 'checklist',
      title: 'Новый вариант',
      message: `Что оставить из «${cur.name}». Несущие стены и короба общие для всех вариантов; «${cur.name}» не изменится.`,
      name: { label: 'Название', initial: nextVariantName(p) },
      items: [
        { id: 'plan', label: 'Планировка', checked: true, disabled: true, hint: 'перегородки, границы, проёмы, комнаты — берутся всегда' },
        ...KEEP_ITEMS.map((i) => ({ id: i.id, label: i.label, checked: false, hint: i.hint })),
      ],
      confirmText: 'Создать',
      onConfirm: (ids, name) => addVariant({ keep: keepOf(ids), name: name ?? '' }),
    },
  });
}

export function addVariant(copy: AddMode): void {
  const p = project();
  // первый вариант перепланировки — предложить зафиксировать текущий план как исходный (одной записью в истории)
  if (!p.baselineVariantId && p.variants.length === 1) {
    const cur = getActiveVariant(p);
    askChoice(
      'Зафиксировать исходную планировку?',
      `«${cur.name}» станет исходной (обмерной) планировкой: её перегородки, границы и проёмы будут защищены от случайной правки, ` +
        'с ней будут сравниваться новые варианты. Несущие стены и короба остаются общими для всех вариантов.',
      [
        { label: 'Не фиксировать', run: () => createVariant(project(), copy) },
        { label: 'Зафиксировать и создать', primary: true, run: () => createVariant({ ...project(), baselineVariantId: cur.id }, copy) },
      ],
    );
    return;
  }
  createVariant(p, copy);
}

function createVariant(p: Project, copy: AddMode): void {
  if (typeof copy === 'object') {
    const src = getActiveVariant(p);
    const k = copy.keep;
    const v = newVariant(p, copy.name.trim() || nextVariantName(p), src, k, lookKeys);
    commitProject('Новый вариант', { ...p, variants: [...p.variants, v], activeVariantId: v.id });
    const taken = KEEP_ITEMS.filter((i) => k[i.id]).map((i) => i.short);
    const notes = [
      k.heating && !k.eng && Object.values(src.heating ?? {}).some((z) => z.thermostatId || z.groupId) ? 'терморегулятор и группу тёплого пола назначьте заново' : '',
      k.furniture && !k.finish && Object.keys(src.furniture).length ? 'мебель — в стандартных цветах' : '',
    ].filter(Boolean);
    flash(`${v.name}: из «${src.name}» — планировка${taken.length ? ', ' + taken.join(', ') : ''}${notes.length ? '. ' + notes.join('; ') : ''}`);
    return;
  }
  const v = newVariant(p, copy ? `${getActiveVariant(p).name} — копия` : nextVariantName(p), copy ? getActiveVariant(p) : undefined);
  commitProject(copy ? 'Копия варианта' : 'Новый вариант', { ...p, variants: [...p.variants, v], activeVariantId: v.id });
  flash(copy ? `Создана копия: ${v.name}` : `${v.name}: та же квартира, пустая расстановка`);
}

/** Отметить текущий вариант исходной планировкой (прежняя отметка снимается). */
export function fixBaseline(): void {
  const p = project();
  const v = getActiveVariant(p);
  commitProject('Исходная планировка', { ...p, baselineVariantId: v.id });
  useEditor.setState({ baselineEdit: false });
  flash(`«${v.name}» — исходная планировка: перегородки, границы и проёмы защищены`);
}

/** Снять отметку исходной планировки. */
export function unfixBaseline(): void {
  const p = project();
  if (!p.baselineVariantId) return;
  commitProject('Снять исходную планировку', { ...p, baselineVariantId: undefined });
  useEditor.setState({ baselineEdit: false });
  flash('Отметка исходной планировки снята');
}

/** Режим «Скорректировать исходную»: правка защищённой геометрии исходного варианта (другие варианты не меняются). */
export function toggleBaselineEdit(): void {
  const on = !useEditor.getState().baselineEdit;
  useEditor.setState({ baselineEdit: on });
  flash(on ? 'Корректировка исходной планировки: перегородки и проёмы можно править, другие варианты не меняются' : 'Исходная планировка снова защищена');
}

export function renameVariant(): void {
  const v = getActiveVariant(project());
  useEditor.setState({
    dialog: {
      kind: 'text',
      title: 'Название варианта',
      initial: v.name,
      onSubmit: (name) => {
        const cur = project();
        commitProject('Название варианта', { ...cur, variants: cur.variants.map((x) => (x.id === v.id ? { ...x, name: name.trim() || x.name } : x)) });
      },
    },
  });
}

export function deleteVariant(): void {
  const p = project();
  if (p.variants.length < 2) {
    flash('Это единственный вариант');
    return;
  }
  const v = getActiveVariant(p);
  useEditor.setState({
    dialog: {
      kind: 'confirm',
      title: 'Удалить вариант',
      message: `Удалить «${v.name}» вместе с его перегородками, проёмами и расстановкой? Несущие стены останутся в других вариантах.${p.baselineVariantId === v.id ? ' Это исходная планировка — отметка будет снята.' : ''} Отменить — Ctrl+Z.`,
      onConfirm: () => {
        const cur = project();
        const rest = cur.variants.filter((x) => x.id !== v.id);
        commitProject('Удалить вариант', { ...cur, variants: rest, activeVariantId: rest[0].id, baselineVariantId: cur.baselineVariantId === v.id ? undefined : cur.baselineVariantId });
      },
    },
  });
}

export { switchVariant };
