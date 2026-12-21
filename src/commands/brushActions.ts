// Пипетка и валик в «Отделке» (ТЗ 29.11.2026, п. 47–48). Пипетка: первый клик берёт ЦВЕТ объекта (только цвет — решение
// пользователя), дальше каждый клик кладёт его, пока не Esc / ПКМ. Валик: шаблон (вид поверхности или отделка шкафа) кладётся
// кликом подряд. Клик по объекту приходит выбором (Selection) из плана, 3D и развёртки — brushPick; выбор при этом не меняется.
// Каждый мазок — одна запись в истории (обычные команды правки).
import { updateFurnitureAction, updateOpeningAction } from './actions';
import { editCabinet } from './cabinetActions';
import { updateCountertopAction } from './countertopActions';
import { cabinetParts, facadeSuffixes } from '../geometry/furniture/cabinetParts';
import { ctAppearance } from '../geometry/kitchen/countertop';
import { ctxOf, withValue } from '../geometry/families';
import { loadRollerTemplates, parseRoller, rollerToJson, saveRollerTemplates, type RollerTemplate } from '../io/rollerTemplates';
import { pickFile, saveGenerated } from '../io/projectFile';
import { applyFacadeLook, cabinetOf } from '../model/cabinet';
import { getActiveVariant, uid } from '../model/factory';
import { materialColor, materialDef, resolveAppearance } from '../model/materials';
import { applyModuleParts, sameStructure } from '../model/moduleParts';
import { baseKey, facadeSuffix, groupKey, groupName, isFrontPart, lookGroupOf, withLook, type PartLook } from '../model/partLooks';
import type { FurnitureItem, Id } from '../model/types';
import { wallSideRooms } from '../geometry/walls/surfaces';
import { getMaterial } from '../model/finishCatalog';
import { addWallFinish, updateWallFinish } from './wallCeilingActions';
import { askChoice, askConfirm, flash, useEditor, type Selection } from '../store/editor';
import { loadPrefs, savePrefs } from '../store/uiPrefs';

const v = () => getActiveVariant(useEditor.getState().project);

export interface Taken {
  color: string;
  material?: string;
  /** Что это (для подписи): «Полка», «Фасад», «Столешница». */
  what: string;
}

const lookText = (l: PartLook) => (l.material ? (materialDef(l.material)?.name ?? l.material) : (l.color ?? ''));

/** Первый вид-материал у не-корпусной мебели (ткань, дерево) — поле параметра kind 'look'. */
function paramLookField(f: FurnitureItem) {
  const c = ctxOf(f);
  const x = c?.fam.fields.find((fd) => fd.kind === 'look' && (!fd.when || fd.when(c)));
  return c && x ? { c, x } : null;
}

/** Стороны стены для кисти: заданная (клик у грани, развёртка) или те, что смотрят в комнаты (обе — если комнаты с обеих сторон). */
function wallSides(wallId: Id, side?: 'min' | 'max'): ('min' | 'max')[] {
  if (side) return [side];
  const rooms = wallSideRooms(v());
  const s = (['min', 'max'] as const).filter((x) => rooms.get(`${wallId}:${x}`)?.length);
  return s.length ? s : ['min', 'max'];
}

/** Основная отделка стороны (вся сторона, верхняя по порядку). */
function fullFinish(wallId: Id, side: 'min' | 'max') {
  return Object.values(v().finishes.walls)
    .filter((w) => w.wallId === wallId && w.side === side && w.region.kind === 'full')
    .sort((a, b) => b.order - a.order)[0];
}

/** Деталь шкафа по ключу выбора (точный ключ или основной, без рамки). */
function partOf(f: FurnitureItem, key: string) {
  const c = cabinetOf(f);
  if (!c) return null;
  const parts = cabinetParts(f, c);
  return parts.find((p) => p.key === key) ?? parts.find((p) => p.key === baseKey(key)) ?? null;
}

/** Внешний вид того, что выбрано кликом (для пипетки). null — у этого нет цвета. */
export function appearanceAt(sel: Selection, wallSide?: 'min' | 'max'): Taken | null {
  const vv = v();
  if (sel.kind === 'walls') {
    const wf = fullFinish(sel.ids[0], wallSides(sel.ids[0], wallSide)[0]);
    const m = getMaterial(useEditor.getState().project, wf?.materialId);
    const color = wf?.color ?? m?.color;
    return color ? { color, what: `Стена · ${m?.name ?? 'отделка'}` } : null;
  }
  if (sel.kind === 'furniture') {
    const f = vv.furniture[sel.ids[0]];
    if (!f) return null;
    const c = cabinetOf(f);
    if (c && sel.part) {
      const p = partOf(f, sel.part);
      if (p) return { color: p.color, material: p.material, what: p.name };
    }
    if (c) {
      const a = resolveAppearance(c.facadeMaterial, c.facadeColor, c.facadeColor);
      return { color: a.color, material: a.material, what: 'Фасады' };
    }
    const pl = paramLookField(f);
    if (pl) {
      const l = pl.c.look(pl.x.key, pl.x.fallback ?? '#cccccc');
      return { color: l.color, material: l.material, what: pl.x.label };
    }
    return null;
  }
  if (sel.kind === 'countertop') {
    const ct = vv.countertops[sel.id];
    if (!ct) return null;
    const a = ctAppearance(ct);
    return { color: a.color, material: a.material, what: 'Столешница' };
  }
  if (sel.kind === 'opening') {
    const o = vv.openings[sel.id];
    if (o?.kind === 'door' && o.leafMaterial) return { color: materialColor(o.leafMaterial, '#d8d2c6'), material: o.leafMaterial, what: 'Полотно двери' };
  }
  return null;
}

/** Чья это сторона стены: «со стороны «Кухня»» (общая стена — комната выбранной стороны). */
function sideRoomName(wallId: Id, side: 'min' | 'max'): string | null {
  const r = wallSideRooms(v()).get(`${wallId}:${side}`)?.[0];
  return r ? r.displayName : null;
}

/** Цель для подписи кнопки «Нанести на …» (разбор «Отделки», этап 3): «левый фасад», «стену со стороны «Кухня»», «столешницу». null — красить нечего. */
export function lookTarget(sel: Selection, wallSide?: 'min' | 'max'): string | null {
  const vv = v();
  if (sel.kind === 'walls') {
    if (sel.ids.length > 1) return `${sel.ids.length} стены`;
    const side = wallSides(sel.ids[0], wallSide)[0];
    const room = side ? sideRoomName(sel.ids[0], side) : null;
    return room ? `стену со стороны «${room}»` : 'стену';
  }
  if (sel.kind === 'furniture') {
    const f = vv.furniture[sel.ids[0]];
    if (!f) return null;
    if (sel.ids.length > 1) return `${sel.ids.length} предмета`;
    const p = sel.part ? partOf(f, sel.part) : null;
    if (p) return `«${p.name.toLowerCase()}» у «${f.name}»`;
    return cabinetOf(f) ? `фасады «${f.name}»` : `«${f.name}»`;
  }
  if (sel.kind === 'countertop') return vv.countertops[sel.id] ? 'столешницу' : null;
  if (sel.kind === 'opening') return vv.openings[sel.id]?.kind === 'door' ? 'полотно двери' : null;
  return null;
}

/** Откуда взят цвет — для строки нанесения: «со стены «Кухня»», «с фасада «Тумба 600»». */
export function takenSource(sel: Selection, t: Taken, wallSide?: 'min' | 'max'): string {
  if (sel.kind === 'walls') {
    const side = wallSides(sel.ids[0], wallSide)[0];
    const room = side ? sideRoomName(sel.ids[0], side) : null;
    return room ? `со стены «${room}»` : 'со стены';
  }
  if (sel.kind === 'furniture') {
    const f = v().furniture[sel.ids[0]];
    return f ? `${t.what.toLowerCase()} · «${f.name}»` : t.what;
  }
  return t.what.toLowerCase();
}

/** Положить вид (цвет или материал) на то, что выбрано кликом. Возвращает подпись сделанного или причину отказа. */
export function applyLookAt(sel: Selection, look: PartLook, wallSide?: 'min' | 'max'): { ok: boolean; text: string } {
  const vv = v();
  const what = lookText(look);
  if (sel.kind === 'walls') {
    // стена — цвет основной отделки стороны (краска); нет отделки — краска этого цвета
    const id = sel.ids[0];
    if (!vv.walls[id]) return { ok: false, text: 'Стена не найдена' };
    const color = look.color ?? materialDef(look.material)?.color;
    if (!color) return { ok: false, text: 'Стене — цвет (палитра, пипетка); материал стены — в библиотеке «Отделка»' };
    for (const s of wallSides(id, wallSide)) {
      const wf = fullFinish(id, s);
      if (wf) updateWallFinish(wf.id, { color }, `Цвет стены: ${color}`);
      else addWallFinish(id, s, { kind: 'full' }, 'std-paint', { color });
    }
    return { ok: true, text: `Стена: ${color}` };
  }
  if (sel.kind === 'furniture') {
    const f = vv.furniture[sel.ids[0]];
    if (!f) return { ok: false, text: 'Предмет не найден' };
    const c = cabinetOf(f);
    if (c && sel.part) {
      const p = partOf(f, sel.part);
      const sfx = facadeSuffix(sel.part.replace(/:handle$/, ''));
      const sid = /^sec:([^:]+):/.exec(sel.part)?.[1];
      if (p && isFrontPart(p) && sfx && sid) {
        editCabinet(f.id, (x) => applyFacadeLook(x, sid, sfx, facadeSuffixes(f, x, sid), look, 'part'), `Фасад: ${what}`);
        return { ok: true, text: `${p.name}: ${what}` };
      }
      if (p && p.role !== 'glass' && p.role !== 'niche') {
        const key = baseKey(p.key);
        editCabinet(f.id, (x) => ({ ...x, looks: withLook(x.looks, key, look) }), `${p.name}: ${what}`);
        return { ok: true, text: `${p.name}: ${what}` };
      }
      return { ok: false, text: 'Эту деталь не покрасить (стекло, ниша)' };
    }
    if (c) {
      editCabinet(f.id, (x) => applyFacadeLook(x, '', '', [], look, 'cabinet'), `Фасады шкафа: ${what}`);
      return { ok: true, text: `Фасады «${f.name}»: ${what}` };
    }
    const pl = paramLookField(f);
    if (pl) {
      const value = look.material ?? look.color;
      updateFurnitureAction([f.id], { param: withValue(pl.c.spec, pl.x.key, value) }, `${pl.x.label}: ${what}`);
      return { ok: true, text: `${f.name} — ${pl.x.label.toLowerCase()}: ${what}` };
    }
    return { ok: false, text: `У «${f.name}» нет настроек цвета` };
  }
  if (sel.kind === 'countertop') {
    if (!vv.countertops[sel.id]) return { ok: false, text: 'Столешница не найдена' };
    updateCountertopAction(sel.id, look.material ? { material: look.material } : { color: look.color, material: undefined }, `Столешница: ${what}`);
    return { ok: true, text: `Столешница: ${what}` };
  }
  if (sel.kind === 'opening' && vv.openings[sel.id]?.kind === 'door') {
    if (!look.material) return { ok: false, text: 'У полотна двери — только материал из каталога, не свой цвет' };
    updateOpeningAction(sel.id, { leafMaterial: look.material }, `Полотно двери: ${what}`);
    return { ok: true, text: `Полотно двери: ${what}` };
  }
  if (sel.kind === 'room') return { ok: false, text: 'Пол, стены и потолок — материалом из библиотеки «Отделка» (пипетка и валик — для мебели, столешниц, дверей)' };
  return { ok: false, text: 'Здесь нечего красить' };
}

/** Отделка шкафа из шаблона на выбранный шкаф (как «Мои модули» с частью «Отделка»). */
function applyCabinetTemplate(sel: Selection, t: Extract<RollerTemplate, { kind: 'cabinet' }>): { ok: boolean; text: string } {
  if (sel.kind !== 'furniture') return { ok: false, text: `«${t.name}» — отделка шкафа: кликните шкаф` };
  const f = v().furniture[sel.ids[0]];
  const c = f ? cabinetOf(f) : null;
  if (!f || !c) return { ok: false, text: `«${t.name}» — отделка шкафа: кликните корпусную мебель` };
  const r = applyModuleParts(f, c, { ...t, elevation: f.elevation }, ['finish']);
  updateFurnitureAction([f.id], { cabinet: r.patch.cabinet }, `Отделка «${t.name}»`);
  const own = Object.keys(t.cabinet.looks ?? {}).length;
  const check = own && !sameStructure(t.cabinet, c) ? ` · проверьте ${own} детал${own === 1 ? 'ь' : own < 5 ? 'и' : 'ей'} со своим видом: у этого шкафа другое устройство` : '';
  return { ok: true, text: `«${f.name}» — отделка «${t.name}» (корпус, фасады, ручки)${check}` };
}

// ───── режимы ─────

/** «Мои цвета» (в браузере): взятый пипеткой — первым; тот же цвет не дублируется. */
export function rememberColor(c: string): void {
  const mine = loadPrefs().myColors ?? [];
  const k = c.toLowerCase();
  savePrefs({ myColors: [k, ...mine.filter((x) => x.toLowerCase() !== k)].slice(0, 24) });
  useEditor.setState({ myColorsRev: (useEditor.getState().myColorsRev ?? 0) + 1 });
}

export function startPipette(): void {
  useEditor.setState({ brush: { kind: 'pipette' } });
  flash('Пипетка: кликните объект, чей цвет взять');
}

export function startRoller(t: RollerTemplate): void {
  useEditor.setState({ brush: { kind: 'roller', template: t } });
  flash(`Валик «${t.name}»: кликайте по объектам · Esc / ПКМ — закончить`);
}

/** Пипетка с уже взятым видом (из панели: «Класть этот цвет»). */
export function startWithLook(look: PartLook, label: string, source?: string): void {
  useEditor.setState({ brush: { kind: 'pipette', look, label, ...(source ? { source } : {}) } });
  flash(`Кладу «${label}»: кликайте по объектам · Esc / ПКМ — закончить`);
}

export function stopBrush(): boolean {
  if (!useEditor.getState().brush) return false;
  useEditor.setState({ brush: null });
  flash('Пипетка / валик выключены');
  return true;
}

/** Клик по объекту при включённой пипетке / валике. true — клик обработан (выбор не менять). */
export function brushPick(sel: Selection, wallSide?: 'min' | 'max'): boolean {
  const b = useEditor.getState().brush;
  if (!b) return false;
  if (b.kind === 'pipette' && !b.look) {
    const t = appearanceAt(sel, wallSide);
    if (!t) {
      flash('Здесь нет цвета — кликните стену, мебель, деталь шкафа, столешницу или дверь');
      return true;
    }
    useEditor.setState({ brush: { kind: 'pipette', look: { color: t.color }, label: `${t.what} · ${t.color}`, source: takenSource(sel, t, wallSide) } });
    rememberColor(t.color);
    flash(`Взят цвет ${t.color} (${t.what}) — кликайте по объектам · Esc / ПКМ — закончить`);
    return true;
  }
  const r = b.kind === 'roller' && b.template.kind === 'cabinet' ? applyCabinetTemplate(sel, b.template) : applyLookAt(sel, b.kind === 'roller' ? (b.template as Extract<RollerTemplate, { kind: 'look' }>).look : b.look!, wallSide);
  flash(r.ok ? `✓ ${r.text}` : r.text);
  return true;
}

// ───── шаблоны валика ─────

export async function loadRoller(): Promise<void> {
  useEditor.setState({ rollerTemplates: await loadRollerTemplates() });
}

async function storeRoller(list: RollerTemplate[]): Promise<void> {
  useEditor.setState({ rollerTemplates: list });
  try {
    await saveRollerTemplates(list);
  } catch {
    flash('Шаблоны не сохранились в браузере (нет места или запрещено) — сохраните их в файл');
  }
}

function askName(title: string, initial: string, then: (name: string) => void, message?: string): void {
  useEditor.setState({ dialog: { kind: 'text', title, initial, message, label: 'Название шаблона', confirmText: 'Сохранить шаблон', onSubmit: (n) => n.trim() && then(n.trim()) } });
}

/** Шаблон «вид поверхности» из вида (материал или цвет). */
export function saveLookTemplate(look: PartLook, initial: string): void {
  askName('Новый шаблон отделки поверхности', initial, (name) => {
    void storeRoller([...useEditor.getState().rollerTemplates, { id: uid(), name, kind: 'look', look }]);
    flash(`Шаблон «${name}» сохранён — «Шаблоны» слева`);
  }, `Источник: ${look.material ? (materialDef(look.material)?.name ?? look.material) : (look.color ?? '').toUpperCase()}. Ложится на сторону стены, фасад, деталь, столешницу, дверь.`);
}

/** Шаблон «отделка шкафа» из выбранного шкафа. */
export function saveCabinetTemplate(id: string): void {
  const f = v().furniture[id];
  const c = f ? cabinetOf(f) : null;
  if (!f || !c) return;
  askName('Новый шаблон отделки шкафа', `Отделка: ${f.name}`, (name) => {
    void storeRoller([...useEditor.getState().rollerTemplates, { id: uid(), name, kind: 'cabinet', type: f.type, width: f.width, depth: f.depth, height: f.height, cabinet: structuredClone(c) }]);
    flash(`Шаблон «${name}» сохранён — «Шаблоны» слева`);
  }, `Источник: «${f.name}». Состав: корпус, фасады, ручки, детали со своим видом. Ложится на любой корпусный шкаф.`);
}

/** Состав и цели шаблона — для карточки (разбор «Отделки», этап 3). */
export function templateInfo(t: RollerTemplate): { kind: string; parts: string[]; targets: string } {
  if (t.kind === 'look')
    return {
      kind: 'Отделка поверхности',
      parts: [t.look.material ? `Материал: ${materialDef(t.look.material)?.name ?? t.look.material}` : '', t.look.color ? `Цвет: ${t.look.color.toUpperCase()}` : ''].filter(Boolean),
      targets: 'Сторона стены, фасад, деталь шкафа, столешница, дверь',
    };
  const c = t.cabinet;
  const nm = (m: string | undefined, col: string) => (m ? (materialDef(m)?.name ?? m) : col.toUpperCase());
  const own = Object.keys(c.looks ?? {}).length;
  return {
    kind: 'Отделка шкафа',
    parts: [`Корпус: ${nm(c.bodyMaterial, c.bodyColor)}`, `Фасады: ${nm(c.facadeMaterial, c.facadeColor)}`, `Ручки: ${HANDLE_KIND_NAMES[c.handle.kind] ?? c.handle.kind}`, own ? `Детали со своим видом: ${own}` : 'Детали — как корпус'],
    targets: 'Любой корпусный шкаф (конструкция не меняется)',
  };
}

const HANDLE_KIND_NAMES: Record<string, string> = { bar: 'скоба', knob: 'кнопка', edge: 'торцевая', integrated: 'встроенная', gola: 'Gola', profileV: 'профиль вертикальный', profileH: 'профиль горизонтальный', inset: 'врезная', none: 'без ручек' };

/** Удалить шаблон — с вопросом, названным по шаблону. */
export function askDeleteRollerTemplate(id: string): void {
  const t = useEditor.getState().rollerTemplates.find((x) => x.id === id);
  if (!t) return;
  askConfirm(`Удалить шаблон «${t.name}»?`, `${templateInfo(t).kind}. Шаблон хранится в этом браузере; уже нанесённая отделка не изменится.`, () => deleteRollerTemplate(id), 'Удалить');
}

export function deleteRollerTemplate(id: string): void {
  void storeRoller(useEditor.getState().rollerTemplates.filter((t) => t.id !== id));
  if (useEditor.getState().brush?.kind === 'roller') useEditor.setState({ brush: null });
}

export async function exportRoller(): Promise<void> {
  const list = useEditor.getState().rollerTemplates;
  if (!list.length) return flash('Шаблонов валика нет — сохранять нечего');
  const name = await saveGenerated('Шаблоны валика.roller.json', 'application/json', '.json', 'Шаблоны валика', async () => new Blob([rollerToJson(list)], { type: 'application/json' }));
  if (name) flash(`Сохранено шаблонов: ${list.length} — ${name}`);
}

export async function importRoller(): Promise<void> {
  const file = await pickFile('.json,application/json');
  if (!file) return;
  const existing = useEditor.getState().rollerTemplates;
  try {
    const r = parseRoller(await file.text(), existing, uid);
    if (!r.templates.length) return flash(r.errors.length ? `Не загружено: ${r.errors.slice(0, 2).join('; ')}` : 'В файле нет шаблонов');
    await storeRoller([...existing, ...r.templates]);
    askChoice(
      'Шаблоны загружены',
      [`Добавлено (${r.templates.length}): ${r.templates.map((t) => `«${t.name}»`).join(', ')}`, r.errors.length ? `Пропущено (${r.errors.length}): ${r.errors.join('; ')}` : 'Пропущенных нет'].join('\n'),
      [{ label: 'Готово', primary: true, run: () => {} }],
    );
  } catch (e) {
    flash(`Не открылось: ${e instanceof Error ? e.message : 'ошибка файла'}`);
  }
}

/** Подпись группы деталей для панели («Все полки»). */
export const groupLabel = (role: Parameters<typeof lookGroupOf>[0]) => {
  const g = lookGroupOf(role);
  return g ? { key: groupKey(g), name: groupName(g) } : null;
};
