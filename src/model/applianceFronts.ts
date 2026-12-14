// Мебельные фасады перед прибором за фасадом (встроенный холодильник, посудомойка): совпадают ли двери шкафа с дверями
// прибора и сторона открывания; «Фасады по дверям прибора» — раскладка зон секции под двери прибора (одна правка).
// Только данные — без React, Konva, three.
import { installSpecOf, type ApplianceInstallSpec } from './appliance';
import type { CabinetSpec, OpenKind, ZoneSpec } from './cabinet';
import { ensureZones, stackLayout } from './cabinetStack';
import { frontZoneH } from './cabinet';
import { uid } from './factory';
import type { NicheGeom } from './niches';
import type { FurnitureItem } from './types';

type Appliance = Pick<FurnitureItem, 'type' | 'width' | 'height' | 'depth' | 'name'> & { install?: ApplianceInstallSpec };
type Size = Pick<FurnitureItem, 'width' | 'depth' | 'height'>;

/** Граница дверей прибора от низа фасадной части секции, мм (null — у прибора одна дверь или граница не задана). */
export function applianceDoorBoundary(g: NicheGeom, a: Appliance): number | null {
  const s = installSpecOf(a);
  if (s?.door?.layout !== 'top-bottom' || s.door.split === undefined) return null;
  const bottom = g.niche.bottom + Math.max(0, (g.niche.height - a.height) / 2);
  return bottom + s.door.split;
}

/** Двери шкафа перед нишей (по зонам секции): низ/верх фасада от низа фасадной части и открывание. */
function doorsOverNiche(f: Size, c: CabinetSpec, g: NicheGeom): { z0: number; z1: number; zone: ZoneSpec }[] | null {
  const sec = g.section;
  if (!sec.zones) return null;
  const L = stackLayout(sec.zones, frontZoneH(f, c), c.gap);
  const n0 = g.niche.bottom;
  const n1 = n0 + g.niche.height;
  return L.boxes.filter((b) => b.zone.kind === 'door' && b.z1 > n0 + 1 && b.z0 < n1 - 1).map((b) => ({ z0: b.z0, z1: b.z1, zone: b.zone }));
}

/** Несогласованность фасадов шкафа и дверей прибора за ними (только для ниш за фасадом). */
export function fridgeFrontIssues(f: Size, c: CabinetSpec, g: NicheGeom, a: Appliance): { key: string; text: string; level: 'critical' | 'note' }[] {
  const s = installSpecOf(a);
  if (!s || s.installation === 'freestanding' || !(g.niche.kind === 'fridge' || g.niche.kind === 'dishwasher')) return [];
  const out: { key: string; text: string; level: 'critical' | 'note' }[] = [];
  const doors = doorsOverNiche(f, c, g);
  const hinge = s.door?.hinge;
  if (hinge === 'left' || hinge === 'right') {
    const openings: OpenKind[] = doors ? doors.map((d) => d.zone.opening ?? 'left') : [g.section.opening];
    if (openings.some((o) => o !== hinge)) out.push({ key: 'hinge', text: `дверь шкафа открывается не в ту сторону, что дверь «${a.name}» (петли ${hinge === 'left' ? 'слева' : 'справа'}) — фасад крепится к двери прибора`, level: 'critical' });
  }
  const B = applianceDoorBoundary(g, a);
  if (B !== null) {
    const ok = doors && doors.some((d) => Math.abs(d.z1 + c.gap / 2 - B) <= 15);
    if (!ok) out.push({ key: 'split', text: `двери шкафа не совпадают с дверями «${a.name}» (граница на ${Math.round(B)} мм от низа фасадов) — «Фасады по дверям прибора»`, level: 'note' });
  }
  return out;
}

/**
 * Зоны секции под двери прибора «одна над другой»: нижняя дверь до границы, верхняя — до верха ниши (обе закреплены),
 * выше — то, что было (антресоль), или новая дверь «авто». Ниже ниши — без изменений. Ошибка — строка.
 */
export function fridgeFrontsPlan(f: Size, c: CabinetSpec, g: NicheGeom, a: Appliance, newId: () => string = uid): CabinetSpec | string {
  const B = applianceDoorBoundary(g, a);
  if (B === null) return 'У прибора не заданы две двери одна над другой и их граница';
  const sec0 = c.sections.find((s) => s.id === g.section.id);
  if (!sec0) return 'Нет секции';
  const sec = ensureZones(f, c, sec0);
  if ('error' in sec) return sec.error;
  const F = frontZoneH(f, c);
  const L = stackLayout(sec.zones!, F, c.gap);
  const n0 = g.niche.bottom;
  const n1 = n0 + g.niche.height;
  const h1 = B - c.gap / 2 - n0;
  const h2 = n1 - (B + c.gap / 2);
  if (h1 < 100 || h2 < 100) return 'Граница дверей прибора слишком близко к краю ниши';
  const hinge = installSpecOf(a)?.door?.hinge;
  const host = sec.zones!.find((z) => z.nicheId === g.niche.id);
  const opening: OpenKind = hinge === 'left' || hinge === 'right' ? hinge : (host?.opening ?? 'left');
  const below = L.boxes.filter((b) => b.zone !== host && b.z1 <= n0 + 1).map((b) => ({ ...b.zone, height: Math.round((b.z1 - b.z0) * 10) / 10 }));
  const above = L.boxes.filter((b) => b.zone !== host && b.z0 >= n1 - 1).map((b) => b.zone);
  const d1: ZoneSpec = { id: newId(), kind: 'door', height: Math.round(h1 * 10) / 10, lock: true, doors: 1, opening, nicheId: g.niche.id };
  const d2: ZoneSpec = { id: newId(), kind: 'door', height: Math.round(h2 * 10) / 10, lock: true, doors: 1, opening };
  const rest = F - n1 - c.gap;
  let top: ZoneSpec[] = above;
  if (!top.length) {
    if (rest >= 100) top = [{ id: newId(), kind: 'door', height: null, doors: 1, opening: 'up' === opening ? 'left' : opening }];
    else d2.height = null; // места над нишей нет — верхняя дверь до верха
  } else if (!top.some((z) => z.height === null)) top = top.map((z, i) => (i === top.length - 1 ? { ...z, height: null, lock: false } : z));
  const zones = [...below, d1, d2, ...top];
  return { ...c, sections: c.sections.map((s) => (s.id === sec.id ? { ...sec, zones } : s)) };
}
