// Сводка варианта для сравнения: отделка и тёплый пол. Площади — по плану (чистовые, без подрезки и запаса),
// это не количество материала и не деньги. Только данные — без React.
import { CATEGORY_INFO, getMaterial } from '../model/finishCatalog';
import type { Project, Variant } from '../model/types';
import { floorPieces } from './finish/floorFinish';
import { heatArea } from './eng/heating';

export interface FinishStats {
  /** Помещений (комнат) с покрытием пола. */
  floorRooms: number;
  /** Площадь пола по видам покрытия, мм², по убыванию. */
  floorCats: [string, number][];
  floorArea: number;
  /** Сторон стен с отделкой (записей отделки стен). */
  wallSides: number;
  ceilings: number;
  heatZones: number;
  /** Обогреваемая площадь, мм². */
  heatArea: number;
}

export const NO_COVER = 'покрытие не выбрано';

export function finishStats(p: Pick<Project, 'materials'>, v: Variant): FinishStats {
  const pieces = floorPieces(v);
  const byCat = new Map<string, number>();
  for (const pc of pieces) {
    const mat = getMaterial(p, v.finishes.floors[pc.finishId]?.materialId);
    const name = mat ? CATEGORY_INFO[mat.category].name : NO_COVER;
    byCat.set(name, (byCat.get(name) ?? 0) + pc.area);
  }
  const heat = Object.values(v.heating ?? {});
  return {
    floorRooms: new Set(pieces.map((pc) => pc.room.key)).size,
    floorCats: [...byCat].sort((a, b) => b[1] - a[1]),
    floorArea: pieces.reduce((s, pc) => s + pc.area, 0),
    wallSides: Object.keys(v.finishes.walls).length,
    ceilings: Object.keys(v.finishes.ceilings).length,
    heatZones: heat.length,
    heatArea: heat.reduce((s, z) => s + heatArea(v, z).area, 0),
  };
}
