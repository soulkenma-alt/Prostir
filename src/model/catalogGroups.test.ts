// ТЗ UX-кухни §5–6: каталог — «По помещениям» / «По типу объекта», разделы кухни; ни одна модель не пропала.
import { describe, expect, it } from 'vitest';
import { CATALOG, CATEGORIES, isKitchenEntry, STORAGE_CATEGORY, STORAGE_GROUPS, storageGroups } from './catalog';
import { CATALOG_GROUPS, KITCHEN_SECTIONS, kitchenSectionsOf, moduleTypeOf } from './moduleRegistry';

const visibleKitchen = CATALOG.filter((c) => !c.hidden && isKitchenEntry(c));

describe('каталог по двум группам', () => {
  it('группы и разделы по ТЗ', () => {
    expect(CATALOG_GROUPS.map((g) => g.title)).toEqual(['По помещениям', 'По типу объекта']);
    expect(CATALOG_GROUPS[0].sections.map((s) => s.title)).toEqual(['Кухня', 'Гостиная', 'Спальня', 'Детская', 'Прихожая', 'Ванная и санузел', 'Балкон и лоджия']);
    expect(CATALOG_GROUPS[1].sections.map((s) => s.title)).toEqual(['Шкафы и хранение', 'Столы и стулья', 'Бытовая техника', 'Декор и аксессуары']);
    expect(KITCHEN_SECTIONS.map((s) => s.title)).toEqual([
      'Собрать кухню', 'Нижние', 'Верхние', 'Высокие и пеналы', 'Угловые', 'Столешницы', 'Мойки и смесители', 'Кухонная техника', 'Доборы и комплектующие',
    ]);
  });

  it('каждая некухонная категория попала в раздел', () => {
    const grouped = new Set(CATALOG_GROUPS.flatMap((g) => g.sections.flatMap((s) => s.categories)));
    expect(CATEGORIES.filter((c) => !c.startsWith('Кухня') && !grouped.has(c))).toEqual([]);
  });

  it('каждая кухонная карточка — хотя бы в одном разделе кухни', () => {
    const lost = visibleKitchen.filter((c) => {
      const mt = moduleTypeOf(c);
      return !mt || kitchenSectionsOf(mt).length === 0;
    });
    expect(lost.map((c) => c.type)).toEqual([]);
  });

  it('доборы — в «Доборах и комплектующих», угловые под мойку — и в «Угловых», и в «Мойках»', () => {
    expect(visibleKitchen.some((c) => c.type === 'kitchen-filler')).toBe(true);
    expect(kitchenSectionsOf('filler.base')).toEqual(['extra']);
    expect(kitchenSectionsOf('base.corner.sink')).toEqual(['corner', 'base', 'sink']);
    expect(kitchenSectionsOf('base.sink')).toEqual(['base', 'sink']);
    expect(kitchenSectionsOf('base.end.radius')).toEqual(['extra']);
    expect(kitchenSectionsOf('appliance.hood')).toEqual(['tech']);
  });

  it('угловые модули доступны и по высоте (29.11.2026)', () => {
    expect(kitchenSectionsOf('base.corner.l')).toEqual(['corner', 'base']);
    expect(kitchenSectionsOf('wall.corner.l')).toEqual(['corner', 'wall']);
    expect(kitchenSectionsOf('tall.corner.l')).toEqual(['corner', 'tall']);
    expect(kitchenSectionsOf('base.corner.blind')).toEqual(['corner', 'base']);
    // каждый видимый угловой модуль каталога — в «Угловых» и в разделе своей высоты, без копий записей
    for (const c of visibleKitchen) {
      const mt = moduleTypeOf(c);
      if (!mt || !mt.includes('.corner.')) continue;
      const s = kitchenSectionsOf(mt);
      expect(s[0], c.type).toBe('corner');
      expect(['base', 'wall', 'tall']).toContain(s[1]);
    }
  });
});

describe("«Шкафы и хранение» (п. 24)", () => {
  const all = storageGroups().flatMap((g) => g.items);
  it("подразделы — в порядке ТЗ, кухонных записей нет, копий в CATALOG нет", () => {
    const order = STORAGE_GROUPS.map((g) => g.id);
    const ids = storageGroups().map((g) => g.group.id);
    expect(ids).toEqual(order.filter((id) => ids.includes(id)));
    expect(all.some((c) => isKitchenEntry(c))).toBe(false);
    expect(new Set(CATALOG.map((c) => c.type)).size).toBe(CATALOG.length);
    expect(new Set(all.map((c) => c.type)).size).toBe(all.length);
  });
  it("тумбы, обувницы, комоды, шкафы ванной, прихожей и балкона — здесь и в своих помещениях", () => {
    const where = (t: string) => all.find((c) => c.type === t)?.storage;
    expect(where("nightstand")).toBe("stand");
    expect(where("shoeCabinet")).toBe("shoe");
    expect(where("chest")).toBe("chest");
    expect(where("bath.overWasher")).toBe("overWasher");
    expect(where("hallWardrobe")).toBe("straight");
    expect(where("balcony.cabinet")).toBe("balcony");
    for (const c of all) if (c.category !== STORAGE_CATEGORY) expect(c.alsoIn, c.type).toContain(STORAGE_CATEGORY);
    expect(CATALOG.find((c) => c.type === "hallWardrobe")!.category).toBe("Прихожая");
  });
  it("все видимые шкафы своей категории разложены по подразделам", () => {
    const own = CATALOG.filter((c) => !c.hidden && c.category === STORAGE_CATEGORY);
    expect(own.filter((c) => !c.storage).map((c) => c.type)).toEqual([]);
  });
});
