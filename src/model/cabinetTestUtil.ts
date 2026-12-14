// Помощники для тестов: правка секции шкафа в варианте.
import { cabinetOf, type SectionSpec } from './cabinet';
import { updateFurniture } from './items';
import type { Id, Variant } from './types';

export { cabinetOf };

export function setSectionFor(v: Variant, id: Id, fn: (s: SectionSpec) => Partial<SectionSpec>, index = 0): Variant {
  const c = cabinetOf(v.furniture[id])!;
  return updateFurniture(v, [id], { cabinet: { ...c, sections: c.sections.map((s, i) => (i === index ? { ...s, ...fn(s) } : s)) } });
}
