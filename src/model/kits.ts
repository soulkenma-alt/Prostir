// Комплекты: карточка каталога, которая ставит несколько предметов сразу постоянной группой (groupId).
// Предметы комплекта — обычные (каждый правится сам), вместе выбираются, двигаются и поворачиваются; «Разгруппировать» — врозь.
import { catalogEntry } from './catalog';
import { furnitureFromCatalog } from './items';
import { uid } from './factory';
import type { FurnitureItem } from './types';
import { cabinetOf } from './cabinet';
import { cabinetNiches, nicheFit, placeInNiche } from './niches';
import { DW_TYPE } from './dishwasherModule';
import { applyPreset, dwRebuild, presetsFor } from './cabinetPresets';

interface KitPart {
  type: string;
  /** Центр по ширине комплекта от его левого края, мм; спинкой к задней грани комплекта. */
  x: number;
  size?: Partial<Pick<FurnitureItem, 'width' | 'depth' | 'height' | 'elevation'>>;
}

/** Состав комплектов по типу карточки (ширина комплекта — по умолчанию 2200). */
const KITS: Record<string, KitPart[]> = {
  'hall.set': [
    { type: 'hallWardrobe', x: 500, size: { width: 1000 } },
    { type: 'shoeCabinet', x: 1400, size: { width: 800, depth: 300, height: 900 } },
    { type: 'mirror', x: 1400, size: { width: 600, height: 800, elevation: 1100 } },
    { type: 'hanger', x: 2000, size: { width: 400, elevation: 1550 } },
    { type: 'bench', x: 2000, size: { width: 400, depth: 350 } },
  ],
};

/**
 * Гардеробные системы комплектом (13.12.2026): стороны — обычные «Гардеробные системы» (каждая правится сама), стоят спинкой к стенам
 * комнаты-гардеробной. Части считаются по размеру призрака W × D (глубина стороны — 500, не масштабируется).
 * cx, cy — центр части от задне-левого угла комплекта; rot — поворот относительно комплекта (270 — спинкой к левой стене, 90 — к правой, 180 — к передней).
 */
interface PlacedPart {
  type: string;
  cx: number;
  cy: number;
  rot: number;
  size: Partial<Pick<FurnitureItem, 'width' | 'depth' | 'height' | 'elevation'>>;
  preset?: string;
}
const SIDE = 500;
const WALK_KITS: Record<string, (W: number, D: number) => PlacedPart[]> = {
  // Г: угол со стеллажом (полки), вдоль задней стены и вдоль левой
  'walkIn.L': (W, D) => [
    { type: 'wardrobe.walkIn', cx: SIDE / 2, cy: SIDE / 2, rot: 0, size: { width: SIDE, depth: SIDE }, preset: 'gw-shelves' },
    { type: 'wardrobe.walkIn', cx: SIDE + (W - SIDE) / 2, cy: SIDE / 2, rot: 0, size: { width: W - SIDE, depth: SIDE }, preset: 'gw-full' },
    { type: 'wardrobe.walkIn', cx: SIDE / 2, cy: SIDE + (D - SIDE) / 2, rot: 270, size: { width: D - SIDE, depth: SIDE }, preset: 'gw-rod-shelves' },
  ],
  // Г: угол со штангой — задняя сторона во всю ширину (штанга заходит в угол)
  'walkIn.Lrod': (W, D) => [
    { type: 'wardrobe.walkIn', cx: W / 2, cy: SIDE / 2, rot: 0, size: { width: W, depth: SIDE }, preset: 'gw-full' },
    { type: 'wardrobe.walkIn', cx: SIDE / 2, cy: SIDE + (D - SIDE) / 2, rot: 270, size: { width: D - SIDE, depth: SIDE }, preset: 'gw-shoes' },
  ],
  // П: две боковые во всю глубину и задняя между ними
  'walkIn.U': (W, D) => [
    { type: 'wardrobe.walkIn', cx: SIDE / 2, cy: D / 2, rot: 270, size: { width: D, depth: SIDE }, preset: 'gw-rod-shelves' },
    { type: 'wardrobe.walkIn', cx: W / 2, cy: SIDE / 2, rot: 0, size: { width: W - 2 * SIDE, depth: SIDE }, preset: 'gw-full' },
    { type: 'wardrobe.walkIn', cx: W - SIDE / 2, cy: D / 2, rot: 90, size: { width: D, depth: SIDE }, preset: 'gw-double' },
  ],
  // две параллельные стороны лицом друг к другу, проход между ними
  'walkIn.parallel': (W, D) => [
    { type: 'wardrobe.walkIn', cx: W / 2, cy: SIDE / 2, rot: 0, size: { width: W, depth: SIDE }, preset: 'gw-full' },
    { type: 'wardrobe.walkIn', cx: W / 2, cy: D - SIDE / 2, rot: 180, size: { width: W, depth: SIDE }, preset: 'gw-double' },
  ],
};

export const isKit = (type: string): boolean => !!KITS[type] || !!WALK_KITS[type];

/** Комплект гардеробной: части на месте призрака g. */
function expandWalk(g: FurnitureItem, make: (W: number, D: number) => PlacedPart[]): FurnitureItem[] {
  const group = uid();
  const a = (g.rotation * Math.PI) / 180;
  const ux = { x: Math.cos(a), y: Math.sin(a) };
  const uy = { x: -Math.sin(a), y: Math.cos(a) };
  const out: FurnitureItem[] = [];
  for (const p of make(g.width, g.depth)) {
    const e = catalogEntry(p.type);
    if (!e || (p.size.width ?? 1) < 200) continue;
    let f: FurnitureItem = { ...furnitureFromCatalog(e, { x: 0, y: 0 }, g.rotation + p.rot), ...p.size, height: g.height, groupId: group };
    const pr = p.preset ? presetsFor(p.type).find((x) => x.id === p.preset) : undefined;
    if (pr) f = { ...f, ...applyPreset(f, null, pr), width: f.width, depth: f.depth, height: f.height };
    const lx = p.cx - g.width / 2;
    const ly = p.cy - g.depth / 2;
    out.push({ ...f, rotation: (((g.rotation + p.rot) % 360) + 360) % 360, x: g.x + ux.x * lx + uy.x * ly, y: g.y + ux.y * lx + uy.y * ly });
  }
  return out;
}

/**
 * Предметы комплекта на месте призрака g (его центр, поворот, задняя грань): ширина комплекта — g.width,
 * положения частей масштабируются по ширине. null — не комплект.
 */
export function expandKit(g: FurnitureItem): FurnitureItem[] | null {
  const walk = WALK_KITS[g.type];
  if (walk) return expandWalk(g, walk);
  const parts = KITS[g.type];
  if (!parts) return null;
  const group = uid();
  const a = (g.rotation * Math.PI) / 180;
  const ux = { x: Math.cos(a), y: Math.sin(a) };
  const uy = { x: -Math.sin(a), y: Math.cos(a) };
  const k = g.width / 2200;
  const out: FurnitureItem[] = [];
  for (const p of parts) {
    const e = catalogEntry(p.type);
    if (!e) continue;
    const base = furnitureFromCatalog(e, { x: 0, y: 0 }, g.rotation);
    const f: FurnitureItem = { ...base, ...p.size, groupId: group };
    if (p.size?.width) f.width = Math.round(p.size.width * k);
    const lx = -g.width / 2 + p.x * k;
    const ly = -g.depth / 2 + f.depth / 2;
    out.push({ ...f, x: g.x + ux.x * lx + uy.x * ly, y: g.y + ux.y * lx + uy.y * ly });
  }
  return out;
}

/**
 * Модуль под посудомойку из каталога — сразу с машиной в нише (встраиваемая, по номинальной ширине модуля − 2 мм, «планируется»):
 * обычная техника с привязкой к нише (host), правится и меняется отдельно. null — не такой модуль.
 */
export function withHostedAppliance(g: FurnitureItem): FurnitureItem[] | null {
  if (g.type !== DW_TYPE) return null;
  const c0 = g.cabinet ?? cabinetOf(g);
  const e = catalogEntry('dishwasherBuiltIn');
  if (!c0?.dishwasher || !e) return null;
  // модуль без хранения, поставленный другой ширины (ряд кухни, мастер), — машина по его ширине
  const aw = g.width < 525 ? 450 : 600;
  const c = c0.dishwasher.storage === 'none' && c0.dishwasher.applianceWidth !== aw ? dwRebuild(g, c0, { ...c0.dishwasher, applianceWidth: aw }, g.width).cabinet : c0;
  if (!c.dishwasher) return null;
  const cab: FurnitureItem = { ...g, cabinet: c };
  const n = cabinetNiches(cab, c).find((x) => x.niche.kind === 'dishwasher');
  if (!n) return [cab];
  const m0 = furnitureFromCatalog(e, { x: g.x, y: g.y }, g.rotation);
  let m = { ...m0, width: c.dishwasher.applianceWidth - 2, name: `Посудомойка встраиваемая ${c.dishwasher.applianceWidth}` };
  // ниша мельче примера (шкафы 500 с отступом 60 от стены) — модель под глубину ниши, как у духовки: встраиваемые бывают 550–570
  // корпус машины не глубже ниши до стены (иначе «заходит в стену»): пример требует ниши на 10 мм мельче машины, но ставится машина от фасада
  if (nicheFit(m, n)?.problems.some((p) => /глубине/.test(p.text)) || m.depth > n.bodyDepth) m = { ...m, depth: Math.min(m.depth, Math.floor(n.bodyDepth)) };
  return [cab, { ...m, ...placeInNiche(cab, n, m), host: { cabinetId: cab.id, sectionId: n.section.id, nicheId: n.niche.id } }];
}
