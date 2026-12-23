// Подсказки «что включает клавиша» по месту выключателя (22.12.2026): свет своей комнаты, затем смежных (через дверь, проём,
// границу, потом через стену), приборы этих комнат и «Не подключена». Без React и Konva.
import { pointPos } from '../../model/eng';
import type { RoomTypeId } from '../../model/roomTypes';
import type { EngPoint, Point, Variant } from '../../model/types';
import { getDerived, type NamedRoom } from '../derived';
import { allOpenings, wallPoint } from '../walls/openings';
import { roomAt } from '../walls/rooms';

/** Клавиша есть, но ничего не включает (запас, проводка не сделана). */
import { KEY_OFF } from '../../model/lightSwitch';
export { KEY_OFF };

const PLACE: Partial<Record<RoomTypeId, string>> = {
  kitchen: 'на кухне',
  living: 'в гостиной',
  kitchenLiving: 'в кухне-гостиной',
  bedroom: 'в спальне',
  kids: 'в детской',
  office: 'в кабинете',
  toilet: 'в туалете',
  hallway: 'в прихожей',
  corridor: 'в коридоре',
  storage: 'в гардеробной',
  balcony: 'на балконе',
};

const KITCHEN = ['Вытяжка', 'Подсветка столешницы'];
const BATH = ['Вентилятор', 'Подсветка зеркала', 'Полотенцесушитель', 'Тёплый пол'];
/** Что ещё включают с выключателя в комнате этого типа. */
const DEVICES: Partial<Record<RoomTypeId, string[]>> = {
  kitchen: KITCHEN,
  kitchenLiving: KITCHEN,
  bathroom: BATH,
  toilet: ['Вентилятор'],
  bedroom: ['Бра'],
  kids: ['Ночник'],
  living: ['Подсветка потолка'],
  hallway: ['Подсветка зеркала'],
  corridor: ['Подсветка зеркала'],
  storage: ['Подсветка шкафа'],
};

/** «в коридоре»; ванная и санузел — по названию; комнат одного типа несколько — с номером, тип не задан — «(Название)». */
function placeOf(r: NamedRoom, rooms: NamedRoom[]): string {
  const place = r.type === 'bathroom' ? (/ванн/i.test(r.name) ? 'в ванной' : 'в санузле') : PLACE[r.type];
  if (place) return rooms.filter((x) => x.type === r.type).length === 1 ? place : `${place} (${r.number})`;
  return `(${r.displayName})`;
}

const side = (p: Point, d: Point, k: number): Point => ({ x: p.x + d.x * k, y: p.y + d.y * k });

/** Комната точки: настенная стоит на грани — смотрим на 50 мм внутрь комнаты. */
export function roomOfPoint(v: Variant, p: EngPoint): NamedRoom | null {
  const pp = pointPos(v, p);
  const a = (pp.rotation * Math.PI) / 180;
  return roomAt(getDerived(v).rooms, p.host ? side(pp, { x: -Math.sin(a), y: Math.cos(a) }, 50) : pp) as NamedRoom | null;
}

/** Смежные комнаты: сначала — куда ведёт дверь или проём, потом остальные за общей стеной или границей. */
export function roomsNextTo(v: Variant, room: NamedRoom): NamedRoom[] {
  const d = getDerived(v);
  const out: NamedRoom[] = [];
  const add = (r: NamedRoom | null) => {
    if (r && r.key !== room.key && !out.some((x) => x.key === r.key)) out.push(r);
  };
  /** Первая комната по лучу: общая стена — до двух стен по 460 мм. */
  const look = (p: Point, dir: Point): NamedRoom | null => {
    for (let k = 20; k <= 1000; k += 40) {
      const r = roomAt(d.rooms, side(p, dir, k)) as NamedRoom | null;
      if (r) return r;
    }
    return null;
  };
  for (const og of allOpenings(v, d.geom)) {
    if (!og.parts.some((p) => p.kind === 'door' || p.kind === 'passage')) continue;
    const s = (og.s0 + og.s1) / 2;
    const a = look(wallPoint(og, s, og.oMax), og.n);
    const b = look(wallPoint(og, s, og.oMin), { x: -og.n.x, y: -og.n.y });
    if (a?.key === room.key) add(b);
    if (b?.key === room.key) add(a);
  }
  const c = room.contour;
  c.forEach((p, i) => {
    const q = c[(i + 1) % c.length];
    const len = Math.hypot(q.x - p.x, q.y - p.y);
    if (len < 100) return;
    const u = { x: (q.x - p.x) / len, y: (q.y - p.y) / len };
    // наружу — та сторона, где не сама комната
    const mid = side(p, u, len / 2);
    const n = { x: -u.y, y: u.x };
    const inside = (roomAt(d.rooms, side(mid, n, 5)) as NamedRoom | null)?.key === room.key;
    const outward = inside ? { x: -n.x, y: -n.y } : n;
    const steps = Math.max(1, Math.ceil(len / 500));
    for (let k = 0; k < steps; k++) add(look(side(p, u, (len * (k + 0.5)) / steps), outward));
  });
  return out;
}

export interface KeySuggestion {
  text: string;
  /** Свет этой комнаты: при выборе её свободные светильники привязываются к клавише. */
  room?: NamedRoom;
}

/** Что предложить для клавиш этого выключателя, по порядку. */
export function keySuggestions(v: Variant, sw: EngPoint): KeySuggestion[] {
  const rooms = getDerived(v).rooms;
  const own = roomOfPoint(v, sw);
  const out: KeySuggestion[] = [];
  const add = (x: KeySuggestion) => {
    if (!out.some((y) => y.text === x.text)) out.push(x);
  };
  if (own) {
    const near = roomsNextTo(v, own);
    for (const r of [own, ...near]) add({ text: `Свет ${placeOf(r, rooms)}`, room: r });
    for (const t of DEVICES[own.type] ?? []) add({ text: t });
    for (const r of near) for (const t of DEVICES[r.type] ?? []) add({ text: `${t} ${placeOf(r, rooms)}` });
  } else for (const t of ['Свет', ...KITCHEN, ...BATH]) add({ text: t });
  add({ text: KEY_OFF });
  return out;
}
