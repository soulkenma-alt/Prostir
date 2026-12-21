// Отделка по деталям (ТЗ 29.11.2026, п. 46–50): свой материал / цвет у любой детали корпусной мебели — одной (по устойчивому
// ключу детали) или у всех деталей вида («все полки», «все перегородки», цоколь, опоры, ручки…). Хранится в CabinetSpec.looks:
// ключ детали «sec:<id>:shelf:<id>» / «body:left» … или «role:<группа>». Ключи, которых больше нет (конструкцию поменяли),
// просто не действуют и не теряются — вернётся деталь, вернётся и её цвет; группы по виду переживают любую перестройку.
// Применяется последним шагом cabinetParts (одна семантика в 2D, 3D и на развёртке). Без React, Konva и стора.
import type { CabinetPart, PartRole } from '../geometry/furniture/cabinetParts';
import { materialColor, materialDef } from './materials';

export interface PartLook {
  /** Материал (декор, model/materials.ts) — главнее цвета. */
  material?: string;
  color?: string;
}

/** Группы деталей «по виду» — для «все полки», «весь цоколь»… Фасады — свои настройки фасадов (sec.facades), не здесь. */
export type LookGroup = 'shelf' | 'partition' | 'side' | 'topBottom' | 'back' | 'plinth' | 'leg' | 'handle' | 'drawerBox' | 'rod' | 'basket' | 'rail';
export const LOOK_GROUPS: { id: LookGroup; name: string; roles: PartRole[] }[] = [
  { id: 'shelf', name: 'Полки', roles: ['shelf'] },
  { id: 'partition', name: 'Перегородки и стойки', roles: ['partition'] },
  { id: 'side', name: 'Боковины', roles: ['side'] },
  { id: 'topBottom', name: 'Крышка и дно', roles: ['top', 'bottom'] },
  { id: 'rail', name: 'Царги', roles: ['rail'] },
  { id: 'back', name: 'Задняя стенка', roles: ['back'] },
  { id: 'plinth', name: 'Цоколь', roles: ['plinth'] },
  { id: 'leg', name: 'Опоры', roles: ['leg'] },
  { id: 'handle', name: 'Ручки и профиль', roles: ['handle', 'gola'] },
  { id: 'drawerBox', name: 'Короба ящиков', roles: ['drawerBox'] },
  { id: 'rod', name: 'Штанга', roles: ['rod'] },
  { id: 'basket', name: 'Корзины', roles: ['basket'] },
];
const GROUP_OF = new Map<PartRole, LookGroup>(LOOK_GROUPS.flatMap((g) => g.roles.map((r) => [r, g.id] as [PartRole, LookGroup])));
export const lookGroupOf = (role: PartRole): LookGroup | null => GROUP_OF.get(role) ?? null;
export const groupKey = (g: LookGroup) => `role:${g}`;
export const groupName = (g: LookGroup) => LOOK_GROUPS.find((x) => x.id === g)?.name ?? g;

/** Фасадные детали (двери, откидные, ящики, стекло, рамки) — их вид задаётся настройками фасадов, не отделкой деталей. */
const FRONT_ROLES = new Set<PartRole>(['door', 'flap', 'drawerFront', 'glass']);
export const isFrontPart = (p: Pick<CabinetPart, 'role' | 'name'>) => FRONT_ROLES.has(p.role) && !(p.role === 'drawerFront' && p.name.startsWith('Внутренний'));

/** Ключ детали без хвоста рамки («…:door:0:frameL» → «…:door:0»): рамка — часть той же детали. */
export const baseKey = (key: string) => key.replace(/:frame[^:]*$/, '');

/** Своя отделка детали: точный ключ → основной ключ → группа по виду. null — нет своей. */
export function lookFor(looks: Record<string, PartLook> | undefined, p: Pick<CabinetPart, 'key' | 'role'>): { look: PartLook; via: 'part' | 'group' } | null {
  if (!looks) return null;
  const own = looks[p.key] ?? looks[baseKey(p.key)];
  if (own && (own.material || own.color)) return { look: own, via: 'part' };
  const g = lookGroupOf(p.role);
  const gl = g ? looks[groupKey(g)] : undefined;
  return gl && (gl.material || gl.color) ? { look: gl, via: 'group' } : null;
}

/** Цвет и материал детали из отделки: материал (есть в каталоге) — его цвет и рисунок; иначе свой цвет без рисунка. */
export function lookColor(l: PartLook, fallback: string): { color: string; material?: string } {
  if (l.material && materialDef(l.material)) return { color: materialColor(l.material, fallback), material: l.material };
  return { color: l.color ?? fallback };
}

/** Применить отделку деталей (последний шаг cabinetParts). Стекло и фасады не трогает. */
export function applyLooks(parts: CabinetPart[], looks: Record<string, PartLook> | undefined): CabinetPart[] {
  if (!looks || !Object.keys(looks).length) return parts;
  return parts.map((p) => {
    if (p.role === 'glass' || p.role === 'niche' || isFrontPart(p)) return p;
    const hit = lookFor(looks, p);
    if (!hit) return p;
    const { color, material } = lookColor(hit.look, p.color);
    const { material: _old, ...rest } = p;
    return { ...rest, color, ...(material ? { material } : {}) };
  });
}

/** Записать отделку детали / группы (null или пустая — убрать). Возвращает новые looks (или undefined, если пусто). */
export function withLook(looks: Record<string, PartLook> | undefined, key: string, look: PartLook | null): Record<string, PartLook> | undefined {
  const next = { ...looks };
  const clean: PartLook | null = look ? { ...(look.material ? { material: look.material } : {}), ...(look.color && !look.material ? { color: look.color } : {}) } : null;
  if (clean && (clean.material || clean.color)) next[key] = clean;
  else delete next[key];
  return Object.keys(next).length ? next : undefined;
}

/** Группы, которые есть у этих деталей (для списка «Детали» в панели), по порядку LOOK_GROUPS. */
export function presentGroups(parts: Pick<CabinetPart, 'role'>[]): LookGroup[] {
  const have = new Set(parts.map((p) => lookGroupOf(p.role)).filter((g): g is LookGroup => !!g));
  return LOOK_GROUPS.map((g) => g.id).filter((g) => have.has(g));
}

/** Ключ своих настроек фасада по ключу детали («sec:<id>:door:0» → «door:0»); не фасад — null. */
export function facadeSuffix(part: string | undefined): string | null {
  if (!part?.startsWith('sec:')) return null;
  const rest = part.split(':').slice(2);
  // фасады зон: «door@<зона>:<k>», «flap@<зона>», «blind@<зона>»
  if (rest[0]?.startsWith('door@')) return `${rest[0]}:${rest[1] ?? 0}`;
  if (rest[0]?.startsWith('flap@') || rest[0]?.startsWith('blind@')) return rest[0];
  if (rest[0] === 'door') return rest[1]?.startsWith('r') ? `door:${rest[1]}:${rest[2]}` : `door:${rest[1]}`;
  if (rest[0] === 'flap' || rest[0] === 'blind') return rest[0];
  if (rest[0] === 'drawer' && !rest[2]?.startsWith('box') && !rest[2]?.startsWith('div')) return `drawer:${rest[1]}`;
  return null;
}
