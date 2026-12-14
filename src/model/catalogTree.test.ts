import { describe, expect, it } from 'vitest';
import { CATALOG, catalogEntry } from './catalog';
import { presetsFor } from './cabinetPresets';
import { catalogTree, filterTree, LEGACY_TYPES, pathTo, walk } from './catalogTree';

const both = () => [...walk(catalogTree('rooms')), ...walk(catalogTree('types'))];

describe('дерево каталога (ТЗ v2 §4)', () => {
  it('каждая видимая запись каталога — хотя бы в одном пути каждого представления, где ей место', () => {
    const inRooms = new Set(walk(catalogTree('rooms')).flatMap((n) => (n.type ? [n.type] : [])));
    const inTypes = new Set(walk(catalogTree('types')).flatMap((n) => (n.type ? [n.type] : [])));
    const visible = CATALOG.filter((c) => !c.hidden).map((c) => c.type);
    expect(visible.filter((t) => !inTypes.has(t))).toEqual([]);
    // «По помещениям» — всё, кроме чисто типовых (тех, что не относятся к помещению)
    const notInRooms = visible.filter((t) => !inRooms.has(t));
    expect(notInRooms).toEqual(['picture', 'clock', 'plant'].filter((t) => notInRooms.includes(t)));
  });

  it('узлы ссылаются только на существующие записи, скрытых в дереве нет', () => {
    for (const n of both()) if (n.type) expect(catalogEntry(n.type)?.hidden, n.type).toBeFalsy();
    for (const n of both()) if (n.type) expect(catalogEntry(n.type), n.id).toBeTruthy();
  });

  it('id узлов уникальны в каждом представлении; пути не склеены в строку названий', () => {
    for (const v of ['rooms', 'types'] as const) {
      const ids = walk(catalogTree(v)).map((n) => n.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids.every((id) => /^[a-z]+(\/[A-Za-z0-9._-]+)*$/.test(id))).toBe(true);
    }
  });

  it('у каждой старой скрытой записи есть новая позиция (таблица старых и новых id)', () => {
    const hidden = CATALOG.filter((c) => c.hidden).map((c) => c.type);
    expect(hidden.filter((t) => !LEGACY_TYPES[t])).toEqual([]);
    for (const [old, to] of Object.entries(LEGACY_TYPES)) {
      expect(catalogEntry(to.type), old).toBeTruthy();
      const c = catalogEntry(to.type)!;
      if (to.preset) {
        const ids = [...presetsFor(to.type).map((p) => p.id), c.param?.config];
        expect(ids, `${old} → ${to.type}/${to.preset}`).toContain(to.preset);
      }
    }
  });

  it('кухня по помещениям: все разделы ТЗ §4 и инструменты отдельно от объектов', () => {
    const k = catalogTree('rooms').children!.find((n) => n.id === 'rooms/kitchen')!;
    expect(k.children!.map((n) => n.label)).toEqual([
      'Собрать кухню',
      'Нижние шкафы',
      'Верхние шкафы',
      'Высокие шкафы и пеналы',
      'Комбинированные модули',
      'Монтажные элементы',
      'Техника',
      'Мойки и смесители',
      'Столешницы',
      'Острова и полуострова',
      'Обеденная зона',
    ]);
    expect(catalogTree('rooms').children!.map((n) => n.label)).toEqual(['Кухня', 'Гостиная', 'Спальня', 'Детская', 'Прихожая', 'Ванная', 'Кабинет', 'Балкон', 'Техника для дома', 'Мои модули']);
    expect(catalogTree('types').children!.length).toBe(13); // 12 разделов ТЗ + «Мои модули»
  });

  it('поиск раскрывает ветки с совпадениями; крошки — путь до узла', () => {
    const r = filterTree(catalogTree('rooms'), (c) => c.name.toLowerCase().includes('остров'));
    expect(r.node).toBeTruthy();
    expect(r.open).toContain('rooms/kitchen');
    expect(r.open).toContain('rooms/kitchen/islands');
    expect(pathTo(catalogTree('rooms'), 'rooms/kitchen/base/corner').map((n) => n.label)).toEqual(['По помещениям', 'Кухня', 'Нижние шкафы', 'Угловые']);
  });
});
