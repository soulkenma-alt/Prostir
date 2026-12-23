import { FORMAT_VERSION } from '../model/factory';
import { migrateCornerLeg, type CabinetSpec } from '../model/cabinet';

type Raw = Record<string, unknown>;

/**
 * Миграции формата: MIGRATIONS[n] переводит файл версии n в версию n + 1.
 * При изменении формата: увеличить FORMAT_VERSION и добавить сюда шаг.
 */
const MIGRATIONS: Record<number, (raw: Raw) => Raw> = {
  // 1 → 2: этап 2 — проёмы и мебель в вариантах (слой «Мебель» и настройки дополнятся по умолчанию)
  1: (raw) => ({
    ...raw,
    variants: Array.isArray(raw.variants) ? raw.variants.map((v) => (typeof v === 'object' && v !== null ? { openings: {}, furniture: {}, ...v } : v)) : raw.variants,
  }),
};

// 2 → 3: короба и ручной порядок комнат
MIGRATIONS[2] = (raw) => ({
  ...raw,
  variants: Array.isArray(raw.variants) ? raw.variants.map((v) => (typeof v === 'object' && v !== null ? { boxes: {}, roomOrder: [], ...v } : v)) : raw.variants,
});

// 3 → 4: столешницы
MIGRATIONS[3] = (raw) => ({
  ...raw,
  variants: Array.isArray(raw.variants) ? raw.variants.map((v) => (typeof v === 'object' && v !== null ? { countertops: {}, ...v } : v)) : raw.variants,
});

// 4 → 5: инженерия — точки, трассы, группы
MIGRATIONS[4] = (raw) => ({
  ...raw,
  variants: Array.isArray(raw.variants) ? raw.variants.map((v) => (typeof v === 'object' && v !== null ? { points: {}, routes: {}, groups: {}, groupOrder: [], ...v } : v)) : raw.variants,
});

// 5 → 6: отделка — материалы проекта и отделка поверхностей в вариантах
MIGRATIONS[5] = (raw) => ({
  materials: {},
  ...raw,
  variants: Array.isArray(raw.variants) ? raw.variants.map((v) => (typeof v === 'object' && v !== null ? { finishes: { floors: {}, walls: {}, ceilings: {} }, ...v } : v)) : raw.variants,
});

// 6 → 7: угловой Г-образный модуль — независимые глубины плеч вместо одного corner.leg (тот же контур)
MIGRATIONS[6] = (raw) => ({
  ...raw,
  variants: Array.isArray(raw.variants)
    ? raw.variants.map((v) => {
        if (typeof v !== 'object' || v === null) return v;
        const furniture = (v as Raw).furniture;
        if (typeof furniture !== 'object' || furniture === null) return v;
        const next: Raw = {};
        for (const [id, f] of Object.entries(furniture as Raw)) {
          const item = f as { width?: number; depth?: number; cabinet?: CabinetSpec };
          next[id] =
            item && item.cabinet?.corner && typeof item.width === 'number' && typeof item.depth === 'number'
              ? { ...item, cabinet: migrateCornerLeg({ width: item.width, depth: item.depth }, item.cabinet) }
              : f;
        }
        return { ...v, furniture: next };
      })
    : raw.variants,
});

// 7 → 8: приборы инженерии по нынешним правилам — нужна геометрия плана, поэтому в normalizeProject (geometry/eng/refreshEng.ts)
MIGRATIONS[7] = (raw) => raw;
// 8 → 9: розетка плиты — не за плитой (там же, refreshCookers)
MIGRATIONS[8] = (raw) => raw;
// 9 → 10: светильники и приборы, стоявшие поверх окна или двери, — рядом (там же, offOpenings)
MIGRATIONS[9] = (raw) => raw;
// 10 → 11: вода и слив стиральной машины — не за ней, вплотную к стене (там же, refreshWashers)
MIGRATIONS[10] = (raw) => raw;

export class ProjectFormatError extends Error {}

export function migrate(raw: Raw): Raw {
  let version = typeof raw.formatVersion === 'number' ? raw.formatVersion : NaN;
  if (!Number.isInteger(version) || version < 1) throw new ProjectFormatError('Это не файл проекта планировки');
  if (version > FORMAT_VERSION) {
    throw new ProjectFormatError('Файл создан более новой версией редактора');
  }
  let cur = raw;
  while (version < FORMAT_VERSION) {
    const step = MIGRATIONS[version];
    if (!step) throw new ProjectFormatError(`Нет миграции с версии ${version}`);
    cur = step(cur);
    version++;
  }
  return { ...cur, formatVersion: FORMAT_VERSION };
}
