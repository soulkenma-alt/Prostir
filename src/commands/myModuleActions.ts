// Сохранение шкафа в «Мои модули» и расстановка из них.
import { loadMyModules, mergeModules, modulesToJson, parseModules, saveMyModules, type MyModule } from '../io/myModules';
import { pickFile, saveGenerated } from '../io/projectFile';
import { cabinetParts } from '../geometry/furniture/cabinetParts';
import { zonesError } from '../model/cabinetStack';
import { catalogEntry, type CatalogItem } from '../model/catalog';
import { cabinetOf } from '../model/cabinet';
import { getActiveVariant, uid } from '../model/factory';
import type { FurnitureItem, Id } from '../model/types';
import { askChoice, flash, useEditor } from '../store/editor';
import { pickFurnitureTemplate } from './draftActions';
import { updateFurnitureAction } from './actions';
import { footprint } from '../geometry/furniture/furniture';
import { ALL_PARTS, applyModuleParts, MODULE_KIND_NAMES, MODULE_PARTS, moduleKind, moduleParts, placeable, type ModulePart } from '../model/moduleParts';
import { GROUP_TYPE, type MyGroupItem } from '../io/myModules';

/** Тип призрака группы при расстановке: GROUP_PREFIX + id модуля. */
export const GROUP_PREFIX = 'mygroup:';

export async function initMyModules(): Promise<void> {
  useEditor.setState({ myModules: await loadMyModules() });
}

async function store(list: MyModule[]): Promise<void> {
  useEditor.setState({ myModules: list });
  try {
    await saveMyModules(list);
  } catch {
    flash('Не удалось сохранить «Мои модули» в браузере');
  }
}

/** Сохранить в «Мои модули» (п. 28): один предмет — с выбором частей; несколько — «Группа мебели» с расположением. */
export function saveAsMyModule(idOrIds: Id | Id[]): void {
  const v = getActiveVariant(useEditor.getState().project);
  const ids = (Array.isArray(idOrIds) ? idOrIds : [idOrIds]).filter((id) => v.furniture[id]);
  if (!ids.length) return;
  if (ids.length > 1) return saveGroup(ids);
  const f = v.furniture[ids[0]];
  const cab = cabinetOf(f);
  useEditor.setState({
    dialog: {
      kind: 'checklist',
      title: 'Сохранить мой модуль',
      message: cab ? 'Что сохранить. Только «Отделка» — шаблон отделки: его применяют к выбранному шкафу.' : 'Это не корпусная мебель — сохраняются размеры.',
      name: { label: 'Название', initial: `${f.name} ${Math.round(f.width)}` },
      items: MODULE_PARTS.map((x) => ({ id: x.id, label: x.name, hint: x.hint, checked: !!cab || x.id === 'sizes', disabled: !cab })),
      needOne: true,
      confirmText: 'Сохранить',
      onConfirm: (checked, name) => {
        const parts = ALL_PARTS.filter((x) => checked.includes(x));
        const m: MyModule = {
          id: uid(),
          name: name?.trim() || f.name,
          type: f.type,
          width: f.width,
          depth: f.depth,
          height: f.height,
          elevation: f.elevation,
          clearance: f.clearance,
          ...(f.tier ? { tier: f.tier } : {}),
          ...(cab ? { cabinet: structuredClone(cab) } : {}),
          ...(cab && parts.length < ALL_PARTS.length ? { parts } : {}),
        };
        void store([...useEditor.getState().myModules, m]);
        flash(`Сохранено в «Мои модули»: ${m.name} — ${MODULE_KIND_NAMES[moduleKind(m.parts)].toLowerCase()}`);
      },
    },
  });
}

/** Группа мебели: предметы (и техника в их нишах) с положением относительно центра габарита в осях первого предмета. */
function saveGroup(ids0: Id[]): void {
  const v = getActiveVariant(useEditor.getState().project);
  const sel = new Set(ids0);
  const items = Object.values(v.furniture).filter((f) => sel.has(f.id) || (f.host && sel.has(f.host.cabinetId)));
  const rot = items[0].rotation;
  const a = (rot * Math.PI) / 180;
  const ux = { x: Math.cos(a), y: Math.sin(a) };
  const uy = { x: -Math.sin(a), y: Math.cos(a) };
  const loc = (p: { x: number; y: number }) => ({ x: p.x * ux.x + p.y * ux.y, y: p.x * uy.x + p.y * uy.y });
  const pts = items.flatMap((f) => footprint(f).map(loc));
  const x0 = Math.min(...pts.map((q) => q.x));
  const x1 = Math.max(...pts.map((q) => q.x));
  const y0 = Math.min(...pts.map((q) => q.y));
  const y1 = Math.max(...pts.map((q) => q.y));
  const c = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
  useEditor.setState({
    dialog: {
      kind: 'checklist',
      title: 'Сохранить группу мебели',
      message: `Предметов: ${items.length}. Сохраняются целиком — с конструкцией, отделкой и расположением; ставятся одной группой.`,
      name: { label: 'Название', initial: 'Моя группа' },
      items: [],
      confirmText: 'Сохранить',
      onConfirm: (_checked, name) => {
        const group: MyGroupItem[] = items.map((f) => {
          const { id, groupId: _g, layer: _l, ...rest } = structuredClone(f);
          const q = loc(f);
          return { ...rest, ref: id, x: q.x - c.x, y: q.y - c.y, rotation: (((f.rotation - rot) % 360) + 360) % 360 };
        });
        const m: MyModule = {
          id: uid(),
          name: name?.trim() || 'Моя группа',
          type: GROUP_TYPE,
          width: x1 - x0,
          depth: y1 - y0,
          height: Math.max(...items.map((f) => f.elevation + f.height)),
          elevation: 0,
          clearance: 0,
          group,
        };
        void store([...useEditor.getState().myModules, m]);
        flash(`Сохранено в «Мои модули»: ${m.name} — группа мебели, ${items.length} предм.`);
      },
    },
  });
}

/** Призрак группы → предметы группы на его месте (новые id, одна groupId, техника — в нишах своих шкафов). null — не группа. */
export function expandMyGroup(g: FurnitureItem): FurnitureItem[] | null {
  if (!g.type.startsWith(GROUP_PREFIX)) return null;
  const m = useEditor.getState().myModules.find((x) => x.id === g.type.slice(GROUP_PREFIX.length));
  if (!m?.group) return [];
  const a = (g.rotation * Math.PI) / 180;
  const ux = { x: Math.cos(a), y: Math.sin(a) };
  const uy = { x: -Math.sin(a), y: Math.cos(a) };
  const groupId = uid();
  const idOf = new Map(m.group.map((it) => [it.ref, uid()]));
  return m.group.map(({ ref, ...it }) => ({
    ...structuredClone(it),
    id: idOf.get(ref)!,
    x: g.x + ux.x * it.x + uy.x * it.y,
    y: g.y + ux.y * it.x + uy.y * it.y,
    rotation: (((it.rotation + g.rotation) % 360) + 360) % 360,
    ...(it.host ? (idOf.has(it.host.cabinetId) ? { host: { ...it.host, cabinetId: idOf.get(it.host.cabinetId)! } } : { host: undefined }) : { groupId }),
  }));
}

/** Применить части модуля к выбранному шкафу (п. 28): выбор частей — в окне, результат — внизу. */
export function applyMyModule(m: MyModule, targetId: Id): void {
  const v = getActiveVariant(useEditor.getState().project);
  const f = v.furniture[targetId];
  const c = f ? cabinetOf(f) : null;
  if (!f || !c) return flash('Выберите на плане один корпусный шкаф');
  const avail = moduleParts(m);
  if (!m.cabinet) return flash('В этом модуле нет конструкции шкафа — его можно только поставить');
  useEditor.setState({
    dialog: {
      kind: 'checklist',
      title: `Применить «${m.name}» к «${f.name}»`,
      message:
        m.type === f.type ? 'Что перенести с модуля на выбранный шкаф. Остальное у шкафа не меняется.' : 'Это другой вид мебели: конструкция не переносится, остальное — если секции устроены так же.',
      items: MODULE_PARTS.filter((x) => avail.includes(x.id)).map((x) => ({ id: x.id, label: x.name, hint: x.hint, checked: x.id !== 'sizes' })),
      needOne: true,
      confirmText: 'Применить',
      onConfirm: (checked) => {
        const r = applyModuleParts(
          f,
          c,
          m,
          ALL_PARTS.filter((x) => checked.includes(x)),
        );
        if (r.done.length) updateFurnitureAction([f.id], r.patch, `Мой модуль: ${m.name}`);
        const names = (ps: ModulePart[]) => ps.map((p) => MODULE_PARTS.find((x) => x.id === p)!.name.toLowerCase()).join(', ');
        const msg = [r.done.length ? `Перенесено: ${names(r.done)}` : 'Ничего не перенесено', ...r.skipped.map((x) => `${MODULE_PARTS.find((q) => q.id === x.part)!.name}: ${x.why}`), ...r.notes];
        flash(msg.join('. '));
      },
    },
  });
}

export function deleteMyModule(id: string): void {
  void store(useEditor.getState().myModules.filter((m) => m.id !== id));
}

/** Шаблон для расстановки: как предмет каталога, но со своими размерами и конструкцией. */
export function myModuleTemplate(m: MyModule): CatalogItem {
  const base = catalogEntry(m.type);
  return {
    type: m.group ? GROUP_PREFIX + m.id : m.type,
    name: m.name,
    category: 'Мои модули',
    symbol: base?.symbol ?? 'box',
    width: m.width,
    depth: m.depth,
    height: m.height,
    elevation: m.elevation,
    clearance: m.clearance,
    passage: base?.passage ?? true,
    ...(m.tier ? { tier: m.tier } : {}),
    ...(m.cabinet ? { cabinet: m.cabinet } : {}),
  };
}

/** Клик по своему модулю: поставить; шаблон отделки (без конструкции или размеров) — применить к выбранному шкафу. */
export function placeMyModule(m: MyModule): void {
  if (!m.group && !placeable(m.parts)) {
    const sel = useEditor.getState().selection;
    if (sel.kind === 'furniture' && sel.ids.length === 1) return applyMyModule(m, sel.ids[0]);
    return flash(`«${m.name}» — ${MODULE_KIND_NAMES[moduleKind(m.parts)].toLowerCase()}: выберите шкаф на плане и нажмите модуль ещё раз`);
  }
  pickFurnitureTemplate(myModuleTemplate(m), window.innerWidth <= 760 ? { catalog: null } : {});
}

/** Сохранить «Мои модули» в файл (перенести в другой браузер или на другой компьютер). */
export async function exportMyModules(): Promise<void> {
  const list = useEditor.getState().myModules;
  if (!list.length) {
    flash('«Мои модули» пусты — сохранять нечего');
    return;
  }
  const name = await saveGenerated('Мои модули.modules.json', 'application/json', '.json', 'Мои модули', async () => new Blob([modulesToJson(list)], { type: 'application/json' }));
  if (name) flash(`Сохранено модулей: ${list.length} — ${name}`);
}

/** Проверка конструкции модуля из файла: детали строятся, зоны сходятся. */
function checkCabinet(m: MyModule): string | null {
  try {
    cabinetParts(m, m.cabinet!);
    return zonesError(m, m.cabinet!);
  } catch {
    return 'конструкция повреждена';
  }
}

/** Загрузить модули из файла: проверка, совпадающие названия — спросить «заменить или добавить копией». */
export async function importMyModules(): Promise<void> {
  const file = await pickFile('.json,application/json');
  if (!file) return;
  const existing = useEditor.getState().myModules;
  let imp;
  try {
    imp = parseModules(await file.text(), existing, (t) => !!catalogEntry(t), checkCabinet, uid);
  } catch (e) {
    flash(`Не открылось: ${e instanceof Error ? e.message : 'ошибка файла'}`);
    return;
  }
  if (!imp.modules.length) {
    flash(imp.errors.length ? `Модули не загружены: ${imp.errors.slice(0, 2).join('; ')}` : 'В файле нет модулей');
    return;
  }
  const got = imp;
  const finish = async (replace: boolean) => {
    await store(mergeModules(existing, got, replace));
    flash(`Загружено модулей: ${got.modules.length}${got.errors.length ? `, пропущено ${got.errors.length}: ${got.errors.slice(0, 2).join('; ')}` : ''}`);
  };
  if (!got.sameName.length) return finish(false);
  const names = got.sameName.map((i) => `«${got.modules[i].name}»`).join(', ');
  askChoice('Модули с такими названиями уже есть', `В «Моих модулях» уже есть: ${names}.`, [
    { label: 'Не загружать', run: () => {} },
    { label: 'Добавить копиями с номером', run: () => void finish(false) },
    { label: 'Заменить из файла', primary: true, run: () => void finish(true) },
  ]);
}
