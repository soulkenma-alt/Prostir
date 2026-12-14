// Зоны секции по высоте (снизу вверх): у каждой свой фасад/механизм, высота и замок.
// Раскладка, перевод старой секции (ящики снизу + ниши + двери в остатке) в зоны без потерь, зеркало полей для остального кода.
// Только данные — без React, Konva, three.
import { cornerLegSections, drawerHeights, frontZoneH, type CabinetSpec, type DrawerSpec, type FacadeOverride, type NicheSpec, type SectionSpec, type ZoneKind, type ZoneSpec } from './cabinet';
import { uid } from './factory';
import { pruneSpans } from './frontSpans';
import { sectionFrontW, treeError } from './sectionTree';
import type { FurnitureItem, Id } from './types';

type Size = Pick<FurnitureItem, 'width' | 'depth' | 'height'>;

/** Наименьшая высота фасада/проёма зоны, мм (меньше — нельзя построить). */
export const ZONE_MIN: Record<ZoneKind, number> = { drawer: 60, door: 100, flap: 100, open: 20, niche: 100, blind: 50, split: 60 };

export const ZONE_NAMES: Record<ZoneKind, string> = {
  drawer: 'Ящик',
  door: 'Распашная дверь',
  flap: 'Откидной фасад',
  open: 'Открытая часть',
  niche: 'Ниша под технику',
  blind: 'Глухая панель',
  split: 'Колонки',
};

/** Зона с фасадом (между такими зонами — зазор фасадов). */
export const hasFront = (k: ZoneKind) => k === 'drawer' || k === 'door' || k === 'flap' || k === 'blind';

/** Зона в раскладке: низ и верх фасада/проёма от низа фасадной части секции, мм. */
export interface ZoneBox {
  zone: ZoneSpec;
  z0: number;
  z1: number;
}

export interface StackLayout {
  boxes: ZoneBox[];
  /** Высота фасадной части секции, мм. */
  F: number;
  /** Что осталось незанятым сверху (нет зон «авто»); меньше нуля — зоны не помещаются. */
  free: number;
}

/** Высоты зон: заданные — как есть, «авто» делят остаток поровну. Между соседними зонами — зазор gap. */
export function stackLayout(zones: ZoneSpec[], F: number, gap: number): StackLayout {
  const n = zones.length;
  const fixed = zones.reduce((s, z) => s + (z.height ?? 0), 0);
  const autos = zones.filter((z) => z.height === null).length;
  const rest = F - fixed - gap * Math.max(0, n - 1);
  const autoH = autos ? rest / autos : 0;
  const boxes: ZoneBox[] = [];
  let z = 0;
  for (const zone of zones) {
    const h = zone.height ?? autoH;
    boxes.push({ zone, z0: z, z1: z + h });
    z += h + gap;
  }
  return { boxes, F, free: autos ? Math.min(0, rest) : rest };
}

/** Раскладка зон секции шкафа. */
export function sectionStack(f: Size, c: CabinetSpec, sec: SectionSpec): StackLayout | null {
  return sec.zones ? stackLayout(sec.zones, frontZoneH(f, c), c.gap) : null;
}

/** Ошибка раскладки зон (не помещаются, дыра без зоны «авто», зона ниже минимума). */
export function stackError(L: StackLayout): string | null {
  if (L.free < -0.5) return `Зоны не помещаются: не хватает ${Math.round(-L.free)} мм`;
  if (L.free > 0.5) return `Не занято ${Math.round(L.free)} мм`;
  const low = L.boxes.find((b) => b.z1 - b.z0 < ZONE_MIN[b.zone.kind] - 0.5);
  if (low) return `${ZONE_NAMES[low.zone.kind]}: ${Math.round(low.z1 - low.z0)} мм — меньше ${ZONE_MIN[low.zone.kind]} мм`;
  return null;
}

// ───────────── Ключи фасадов зон ─────────────

/** Ключ фасада зоны в sec.facades (и суффикс ключа детали «sec:<id>:<суффикс>»). */
export const zoneFacadeKey = (z: ZoneSpec, k = 0): string =>
  z.kind === 'drawer' ? `drawer:${z.id}` : z.kind === 'door' ? `door@${z.id}:${k}` : z.kind === 'flap' ? `flap@${z.id}` : z.kind === 'blind' ? `blind@${z.id}` : `zone@${z.id}`;

/** Какой зоне секции принадлежит деталь (по ключу «sec:<id>:…»). */
export function zoneOfPart(sec: SectionSpec, partKey: string | undefined): ZoneSpec | undefined {
  if (!partKey || !sec.zones) return undefined;
  const rest = partKey.split(':').slice(2);
  const head = rest[0] ?? '';
  const at = head.indexOf('@');
  const top = (id: string) => sec.zones!.find((z) => z.id === id || (z.cols && zoneInTree(z.cols.flatMap((cl) => cl.zones), id)));
  if (at > 0) return top(head.slice(at + 1));
  if (head === 'drawer') return top(rest[1]);
  if (head === 'niche') return sec.zones.find((z) => z.nicheId === rest[1]);
  return undefined;
}

/** Есть ли зона с этим id в дереве зон. */
export function zoneInTree(zones: ZoneSpec[], id: string): boolean {
  return zones.some((z) => z.id === id || (!!z.cols && z.cols.some((cl) => zoneInTree(cl.zones, id))));
}

// ───────────── Перевод старой секции в зоны ─────────────

export type ToZones = { ok: true; zones: ZoneSpec[]; facades?: Record<string, FacadeOverride>; shift: number } | { ok: false; reason: string };

const drawerZone = (d: DrawerSpec, height: number | null): ZoneSpec => ({ id: d.id, kind: 'drawer', height, fill: d.fill, ...(d.depth !== undefined ? { depth: d.depth } : {}) });

/**
 * Старая раскладка секции → зоны с теми же положениями (ящики и ниши — точно; двери между ними — на 1 мм короче у ниш,
 * т. к. в зонах между соседями полный зазор). Неоднозначные случаи не переводятся — секция остаётся по-старому.
 * id ящиков и ниш сохраняются, у дверей/открытых частей — детерминированные (секция + номер).
 */
export function legacyToZones(f: Size, c: CabinetSpec, sec: SectionSpec): ToZones {
  if (c.shape) return { ok: false, reason: 'У нестандартного корпуса (трапеция, диагональ, радиус) зоны по высоте пока не поддерживаются' };
  if (c.corner) {
    // Г-образный: у каждого плеча своя секция; прежняя дверь плеча на всю высоту — одна зона «дверь», петли у торца
    if (c.sections.length !== 2) return { ok: false, reason: 'Сначала разделите фасады углового модуля по плечам' };
    const id = `${sec.id}-z0`;
    if (sec.front === 'open') return { ok: true, zones: [{ id, kind: 'open', height: null }], shift: 0 };
    const look = sec.facades?.['door:0'];
    const facades = look ? { ...Object.fromEntries(Object.entries(sec.facades ?? {}).filter(([k]) => k !== 'door:0')), [`door@${id}:0`]: look } : undefined;
    return { ok: true, zones: [{ id, kind: 'door', height: null, doors: 1, opening: 'right' }], ...(facades ? { facades } : {}), shift: 0 };
  }
  const inner = !!sec.drawersInside && sec.front !== 'drawers';
  if (inner && sec.drawers.length) return { ok: false, reason: 'В секции внутренние ящики за дверью — их настраивают в «Наполнении»' };
  const F = frontZoneH(f, c);
  const g = c.gap;
  let n = 0;
  const zid = () => `${sec.id}-z${n++}`;
  const niches = sec.niches ?? [];
  const dh = inner ? [] : drawerHeights(sec, F, g);

  if (sec.front === 'drawers') {
    const equal = sec.drawerMode === 'equal';
    const zones = sec.drawers.map((d, i) => drawerZone(d, equal ? null : dh[i]));
    const used = dh.reduce((a, b) => a + b, 0) + g * Math.max(0, dh.length - 1);
    if (!equal && F - used - g >= 1) zones.push({ id: zid(), kind: 'open', height: F - used - g });
    return { ok: true, zones: zones.length ? zones : [{ id: zid(), kind: 'open', height: null }], shift: 0 };
  }
  // откидной фасад на двери прибора за ним (модуль под посудомойку): одна зона «откидной» во всю высоту, ниша — за ней
  if (sec.front === 'flap' && niches.length === 1 && !dh.length && niches[0].kind === 'dishwasher') {
    const id = zid();
    const look = sec.facades?.flap;
    const facades = look ? { ...Object.fromEntries(Object.entries(sec.facades ?? {}).filter(([k]) => k !== 'flap')), [`flap@${id}`]: look } : undefined;
    return { ok: true, zones: [{ id, kind: 'flap', height: null, opening: sec.opening, nicheId: niches[0].id }], ...(facades ? { facades } : {}), shift: 0 };
  }
  if ((sec.front === 'flap' || sec.front === 'blind') && niches.length) return { ok: false, reason: 'Ниши в секции с откидным фасадом или глухой панелью' };

  // жёсткие элементы: ящики и открытые ниши — на своих местах
  const onTop = !!sec.drawersOnTop && sec.front === 'doors' && dh.length > 0;
  const drawersH = dh.reduce((a, b) => a + b, 0) + g * Math.max(0, dh.length - 1);
  type Rigid = { a: number; b: number; zone: ZoneSpec };
  const rigid: Rigid[] = [];
  let z = onTop ? F - drawersH : 0;
  sec.drawers.forEach((d, i) => {
    rigid.push({ a: z, b: z + dh[i], zone: drawerZone(d, dh[i]) });
    z += dh[i] + g;
  });
  const doorStart = onTop ? 0 : dh.length ? z : 0;
  const doorTop = onTop ? F - drawersH - g : F;
  const covered: NicheSpec[] = [];
  for (const nn of niches) {
    if (nn.kind === 'dishwasher' || nn.kind === 'fridge') covered.push(nn);
    else rigid.push({ a: nn.bottom, b: nn.bottom + nn.height, zone: { id: nn.id, kind: 'niche', height: nn.height, nicheId: nn.id } });
  }
  rigid.sort((p, q) => p.a - q.a);

  const zones: ZoneSpec[] = [];
  let shift = 0;
  let end = -g; // конец предыдущей зоны (−g — перед первой зоной зазора нет)
  const front: ZoneKind = sec.front === 'open' ? 'open' : sec.front === 'flap' ? 'flap' : sec.front === 'blind' ? 'blind' : 'door';
  const filler = (a: number, b: number): ZoneSpec => {
    // внутри дверной части и выше 80 мм — фасад секции (как в старой раскладке), иначе — открытая часть
    const isFront = a >= doorStart - 1 && b <= doorTop + 1 && b - a > 80 - 2 * g;
    return { id: zid(), kind: isFront ? front : 'open', height: b - a, ...(isFront && front === 'door' ? { doors: sec.doors, opening: sec.opening, ...(sec.doorSplit !== undefined ? { doorSplit: sec.doorSplit } : {}) } : {}), ...(isFront && front === 'flap' ? { opening: sec.opening } : {}) };
  };
  // элемент [a, b] за предыдущим: промежуток больше зазора — заполняющая зона, меньше — элемент встаёт вплотную (сдвиг ≤ зазор + 1 мм)
  const place = (a: number, b: number, zone: ZoneSpec) => {
    const start = end + g;
    if (a < start - g - 1) return false; // перекрытие
    let s = start;
    if (a - start >= 1 + g) {
      zones.push(filler(start, a - g));
      s = a;
    } else shift = Math.max(shift, Math.abs(a - start));
    zones.push({ ...zone, height: b - a });
    end = s + (b - a);
    return true;
  };
  for (const r of rigid) if (!place(r.a, r.b, r.zone)) return { ok: false, reason: 'Ниши и ящики секции пересекаются' };
  if (F - (end + g) >= 1) zones.push(filler(end + g, F));

  // ряды дверей (антресоль) — только без открытых ниш, как в старой раскладке
  const rows = sec.rows ?? [];
  const doorZones = zones.filter((x) => x.kind === 'door');
  if (rows.length && front === 'door' && doorZones.length === 1 && !rigid.some((r) => r.zone.kind === 'niche')) {
    const dz = doorZones[0];
    const i = zones.indexOf(dz);
    const tops: ZoneSpec[] = rows.map((h) => ({ ...dz, id: zid(), height: h }));
    const sum = rows.reduce((a, h) => a + h + g, 0);
    zones.splice(i, 1, { ...dz, height: (dz.height ?? 0) - sum }, ...tops);
  }

  // ниши за дверью — у двери, которая начинается там же
  for (const nn of covered) {
    let zz = -g;
    let host: ZoneSpec | undefined;
    for (const x of zones) {
      if (x.kind === 'door' && Math.abs(zz + g - nn.bottom) <= 1 && !x.nicheId) host = x;
      zz += (x.height ?? 0) + g;
    }
    if (!host) return { ok: false, reason: 'Ниша за дверью не совпадает с низом двери' };
    host.nicheId = nn.id;
  }

  // одна дверь (самая высокая) — «авто», чтобы при смене высоты шкафа она брала разницу
  const doors = zones.filter((x) => x.kind === front && x.kind !== 'open');
  const big = doors.reduce<ZoneSpec | undefined>((m, x) => (!m || (x.height ?? 0) > (m.height ?? 0) ? x : m), undefined);
  if (big) big.height = null;
  else if (zones.length && !zones.some((x) => x.height === null)) {
    // нет дверей — последняя открытая часть берёт остаток
    const lastOpen = [...zones].reverse().find((x) => x.kind === 'open');
    if (lastOpen) lastOpen.height = null;
  }
  if (!zones.length) zones.push({ id: zid(), kind: front, height: null });

  // свои настройки фасадов: «door:0», «door:r1:0», «flap», «blind» → ключи зон
  let facades = sec.facades;
  if (facades) {
    const out: Record<string, FacadeOverride> = {};
    const dz = zones.filter((x) => x.kind === 'door');
    for (const [k, ov] of Object.entries(facades)) {
      const m = /^door:(?:r(\d+):)?(\d)$/.exec(k);
      if (m) {
        const zr = dz[Number(m[1] ?? 0)];
        if (zr) out[zoneFacadeKey(zr, Number(m[2]))] = ov;
      } else if (k === 'flap' || k === 'blind') {
        const zr = zones.find((x) => x.kind === k);
        if (zr) out[zoneFacadeKey(zr)] = ov;
      } else out[k] = ov;
    }
    facades = out;
  }
  return { ok: true, zones, ...(facades ? { facades } : {}), shift };
}

/** Зоны секции: свои или переведённые из старой раскладки (null — перевести нельзя). */
export function zonesOf(f: Size, c: CabinetSpec, sec: SectionSpec): ZoneSpec[] | null {
  if (sec.zones) return sec.zones;
  const r = legacyToZones(f, c, sec);
  return r.ok ? r.zones : null;
}

/** Секция в зонах (переведённая, если ещё не была) с актуальным зеркалом полей; перевести нельзя — { error }. */
export function ensureZones(f: Size, c: CabinetSpec, sec: SectionSpec): SectionSpec | { error: string } {
  if (sec.zones) return sec;
  const r = legacyToZones(f, c, sec);
  if (!r.ok) return { error: r.reason };
  return syncZones(f, c, { ...sec, zones: r.zones, ...(r.facades ? { facades: r.facades } : {}), rows: undefined, drawersOnTop: undefined, drawersInside: undefined });
}

/** Тип секции для остального кода по её зонам. */
function frontOfZones(zones: ZoneSpec[]): SectionSpec['front'] {
  const kinds = new Set(zones.map((z) => z.kind));
  if ([...kinds].every((k) => k === 'open')) return 'open';
  if ([...kinds].every((k) => k === 'drawer' || k === 'open')) return 'drawers';
  if (kinds.has('door') || kinds.has('niche') || kinds.has('split')) return 'doors';
  if (kinds.has('flap')) return 'flap';
  return 'blind';
}

/**
 * Зеркало полей секции из зон (ящики, ниши, тип, двери) — для проверок, ниш техники, зон открывания и старого кода.
 * Положения ниш (bottom/height) — из раскладки: техника в нише едет вместе с зоной.
 */
export function syncZones(f: Size, c: CabinetSpec, sec: SectionSpec): SectionSpec {
  if (!sec.zones) return sec;
  const L = stackLayout(sec.zones, frontZoneH(f, c), c.gap);
  const drawers: DrawerSpec[] = [];
  const nicheAt = new Map<Id, { bottom: number; height?: number }>();
  for (const b of L.boxes) {
    const z = b.zone;
    if (z.kind === 'drawer') drawers.push({ id: z.id, height: Math.round((b.z1 - b.z0) * 10) / 10, fill: z.fill ?? 'none', ...(z.depth !== undefined ? { depth: z.depth } : {}) });
    if (z.nicheId) nicheAt.set(z.nicheId, z.kind === 'niche' ? { bottom: b.z0, height: b.z1 - b.z0 } : { bottom: b.z0 });
  }
  const niches = (sec.niches ?? []).map((nn) => {
    const at = nicheAt.get(nn.id);
    if (!at) return nn;
    const bottom = Math.round(at.bottom * 10) / 10;
    const height = at.height !== undefined ? Math.round(at.height * 10) / 10 : nn.height;
    return bottom === nn.bottom && height === nn.height ? nn : { ...nn, bottom, height };
  });
  const door = sec.zones.find((z) => z.kind === 'door' || z.kind === 'flap');
  return {
    ...sec,
    front: frontOfZones(sec.zones),
    drawers,
    drawerMode: 'manual',
    ...(sec.niches ? { niches } : {}),
    ...(door ? { doors: door.doors ?? 1, opening: door.opening ?? (door.kind === 'flap' ? 'up' : 'left') } : {}),
  };
}

/** Зеркало всех секций шкафа (после любой правки зон или размеров корпуса). */
export function syncCabinet(f: Size, c0: CabinetSpec): CabinetSpec {
  // Г-образный: фасады плеч — в своих секциях (при первой правке; геометрия та же); общие фасады — без удалённых секций
  const c = pruneSpans(cornerLegSections(c0));
  if (!c.sections.some((s) => s.zones)) return c;
  return { ...c, sections: c.sections.map((s) => syncZones(f, c, s)) };
}

// ───────────── Новые id для копии ─────────────

/**
 * Копия секции с новыми id (зоны, ящики, ниши, полки, корзины, перегородки, ключи своих фасадов).
 * Возвращает и таблицу «старый → новый» для ниш — чтобы перепривязать технику копии.
 */
export function cloneSection(sec: SectionSpec, newId: () => Id = uid): { sec: SectionSpec; ids: Map<Id, Id> } {
  const ids = new Map<Id, Id>();
  const map = (id: Id) => {
    if (!ids.has(id)) ids.set(id, newId());
    return ids.get(id)!;
  };
  const cloneZones = (zs: ZoneSpec[]): ZoneSpec[] =>
    zs.map((z) => ({ ...z, id: map(z.id), ...(z.nicheId ? { nicheId: map(z.nicheId) } : {}), ...(z.cols ? { cols: z.cols.map((cl) => ({ ...cl, id: newId(), zones: cloneZones(cl.zones) })) } : {}) }));
  const facades = sec.facades
    ? Object.fromEntries(
        Object.entries(sec.facades).map(([k, v]) => {
          const m = /^(drawer:|door@|flap@|blind@)([^:]+)(.*)$/.exec(k);
          return [m ? `${m[1]}${map(m[2])}${m[3]}` : k, v];
        }),
      )
    : undefined;
  return {
    sec: {
      ...sec,
      id: newId(),
      shelves: sec.shelves.map((x) => ({ ...x, id: newId() })),
      drawers: sec.drawers.map((x) => ({ ...x, id: map(x.id) })),
      ...(sec.niches ? { niches: sec.niches.map((x) => ({ ...x, id: map(x.id) })) } : {}),
      ...(sec.baskets ? { baskets: sec.baskets.map((x) => ({ ...x, id: newId() })) } : {}),
      ...(sec.dividers ? { dividers: sec.dividers.map((x) => ({ ...x, id: newId() })) } : {}),
      ...(sec.zones ? { zones: cloneZones(sec.zones) } : {}),
      ...(facades ? { facades } : {}),
    },
    ids,
  };
}

/**
 * Подгонка зон после смены размеров шкафа (корпуса, основания, Gola). «Авто» берут разницу сами.
 * Без «авто»: лишнее место — свободной части (или верхней незакреплённой зоне), нехватка — у незакреплённых зон
 * (сначала свободная часть). Закреплённые и ниши не меняются; не получилось — как есть (ошибка видна в панели).
 */
export function fitZones(f: Size, c: CabinetSpec, sec: SectionSpec, where = ''): { sec: SectionSpec; note?: string } {
  if (!sec.zones) return { sec };
  const L = stackLayout(sec.zones, frontZoneH(f, c), c.gap);
  if (Math.abs(L.free) < 0.5) return { sec: syncZones(f, c, sec) };
  const cur = new Map(L.boxes.map((b) => [b.zone.id, b.z1 - b.z0]));
  const free = (z: ZoneSpec) => !z.lock && z.kind !== 'niche' && z.height !== null;
  let zones = sec.zones;
  let left = L.free;
  const order = [...zones].filter(free).sort((a, b) => (a.kind === 'open' ? 0 : 1) - (b.kind === 'open' ? 0 : 1) || zones.indexOf(b) - zones.indexOf(a));
  const changed: string[] = [];
  for (const z of order) {
    if (Math.abs(left) < 0.5) break;
    const h = cur.get(z.id)!;
    const nh = left > 0 ? h + left : Math.max(ZONE_MIN[z.kind], h + left);
    left -= nh - h;
    zones = zones.map((x) => (x.id === z.id ? { ...x, height: Math.round(nh * 10) / 10 } : x));
    changed.push(`${ZONE_NAMES[z.kind].toLowerCase()} ${Math.round(h)} → ${Math.round(nh)}`);
  }
  if (Math.abs(left) >= 0.5) return { sec: syncZones(f, c, sec) };
  return { sec: syncZones(f, c, { ...sec, zones }), note: `зоны${where}: ${changed.join(', ')}` };
}

/** Первая ошибка раскладки зон шкафа (с номером секции) или null. */
export function zonesError(f: Size, c: CabinetSpec): string | null {
  for (const [i, s] of c.sections.entries()) {
    if (!s.zones) continue;
    const e = stackError(stackLayout(s.zones, frontZoneH(f, c), c.gap)) ?? treeError(s.zones, frontZoneH(f, c), sectionFrontW(f, c, i), c.gap);
    if (e) return c.sections.length > 1 ? `секция ${i + 1}: ${e}` : e;
  }
  return null;
}
