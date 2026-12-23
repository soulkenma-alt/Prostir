// Типы помещений: название (укр.), цвет заливки на плане, распознавание по названию.

export type RoomTypeId = 'kitchen' | 'living' | 'kitchenLiving' | 'bedroom' | 'kids' | 'office' | 'bathroom' | 'toilet' | 'hallway' | 'corridor' | 'storage' | 'balcony' | 'other';

export interface RoomType {
  id: RoomTypeId;
  name: string;
  color: string;
}

export const ROOM_TYPES: RoomType[] = [
  { id: 'kitchen', name: 'Кухня', color: '#fbefc9' },
  { id: 'living', name: 'Вітальня', color: '#dff0d6' },
  { id: 'kitchenLiving', name: 'Кухня-вітальня', color: '#ecf2cc' },
  { id: 'bedroom', name: 'Спальня', color: '#dceaf8' },
  { id: 'kids', name: 'Дитяча', color: '#f9e0e8' },
  { id: 'office', name: 'Кабінет', color: '#e9e2f5' },
  { id: 'bathroom', name: 'Ванна кімната / Санвузол', color: '#d5f0ee' },
  { id: 'toilet', name: 'Туалет', color: '#c6e6e3' },
  { id: 'hallway', name: 'Передпокій', color: '#f1e6d6' },
  { id: 'corridor', name: 'Коридор', color: '#f6eee2' },
  { id: 'storage', name: 'Гардеробна / Комора', color: '#e8e8e6' },
  { id: 'balcony', name: 'Балкон / Лоджія', color: '#e1e8ee' },
  { id: 'other', name: 'Інше', color: '#f5f3ef' },
];

const BY_ID = new Map(ROOM_TYPES.map((t) => [t.id, t]));

export function roomType(id: RoomTypeId | undefined): RoomType {
  return BY_ID.get(id ?? 'other') ?? BY_ID.get('other')!;
}

/** Название комнаты по типу: «Ванна кімната / Санвузол» → «Ванна кімната», «Інше» → «Кімната». */
export function typeRoomName(id: RoomTypeId): string {
  if (id === 'other') return DEFAULT_ROOM_NAME;
  return roomType(id).name.split(' / ')[0];
}

/** Название новой комнаты по умолчанию. */
export const DEFAULT_ROOM_NAME = 'Кімната';

// Порядок важен: составные типы проверяются раньше простых.
const RULES: [RegExp, RoomTypeId][] = [
  [/кухн.*(віталь|вiталь|гостин|зал)|(віталь|гостин).*кухн|студі|студи|kitchen.*living|living.*kitchen|studio/, 'kitchenLiving'],
  [/кухн|kitchen/, 'kitchen'],
  [/віталь|вiталь|гостин|зал\b|зала|living|lounge/, 'living'],
  [/спальн|bedroom/, 'bedroom'],
  [/дитяч|детск|дит\.|дет\.|kids|child|nursery/, 'kids'],
  [/кабінет|кабинет|робоч|рабоч|office|study/, 'office'],
  [/туалет|вбиральн|уборн|\bwc\b|toilet/, 'toilet'],
  [/ванн|санвуз|санузел|душов|с\/в|bath|shower/, 'bathroom'],
  [/передпок|прихож|тамбур|хол\b|холл|hallway|entrance/, 'hallway'],
  [/коридор|corridor/, 'corridor'],
  [/гардероб|комор|кладов|шаф|ніш|wardrobe|closet|storage|pantry/, 'storage'],
  [/балкон|лоджі|лоджи|тераса|террас|balcony|loggia|terrace/, 'balcony'],
];

/** Тип по названию (укр. и рус.); null — не распознан. */
export function detectRoomType(name: string): RoomTypeId | null {
  const s = name.toLowerCase().replace(/ё/g, 'е');
  for (const [re, id] of RULES) if (re.test(s)) return id;
  return null;
}
