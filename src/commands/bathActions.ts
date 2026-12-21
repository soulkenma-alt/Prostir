// Ванная (13.12.2026): «Подобрать тумбу» под раковину — тумба по монтажу раковины (мебельная — во всю ширину, накладная — шире на 200…),
// верх раковины на высоте BASIN_RIM. Есть тумба под раковиной — меняется её размер (задняя кромка на месте), нет — ставится новая.
// Раковина садится на тумбу при записи (`syncMounted`). Один шаг отмены.
import { ctxOf, paramOf } from '../geometry/families';
import { basinAbove } from '../geometry/families/bath';
import { toWorld } from '../geometry/furniture/furniture';
import { fitResize } from '../model/cabinet';
import { catalogEntry } from '../model/catalog';
import { getActiveVariant } from '../model/factory';
import { addFurniture, furnitureFromCatalog } from '../model/items';
import type { FurnitureItem, Id } from '../model/types';
import { activeProfile, commitVariant, flash, setSelection, useEditor } from '../store/editor';
import { furnitureLocked } from './actions';

/** Высота верха раковины от пола, мм (типовая для ванной). */
export const BASIN_RIM = 850;

const up = (x: number, step = 50) => Math.ceil(x / step) * step;

/** Размер тумбы под раковину по её монтажу; null — раковина не для тумбы (подвесная, на пьедестале). */
export function vanityFor(basin: Pick<FurnitureItem, 'width' | 'depth' | 'height' | 'type' | 'param'>): { width: number; depth: number; height: number } | null {
  if (paramOf(basin)?.family !== 'basin') return null;
  const m = ctxOf(basin as FurnitureItem)?.s('mount') ?? 'overlay';
  const W = basin.width;
  const D = basin.depth;
  const above = basinAbove(m, basin.height);
  const height = Math.max(400, BASIN_RIM - above);
  if (m === 'vanity') return { width: W, depth: D, height };
  if (m === 'semi') return { width: W, depth: Math.max(300, D - 150), height };
  if (m === 'inset' || m === 'under') return { width: up(W + 100), depth: Math.max(D + 60, 460), height };
  if (m === 'overlay') return { width: up(W + 200), depth: Math.max(D + 60, 460), height };
  return null;
}

/** «Подобрать тумбу»: размер тумбы под раковиной по раковине или новая тумба под ней. */
export function fitVanityToBasin(basinId: Id): void {
  if (furnitureLocked()) return;
  const cur = getActiveVariant(useEditor.getState().project);
  const b = cur.furniture[basinId];
  if (!b) return;
  const size = vanityFor(b);
  if (!size) return flash('Подвесной раковине и раковине на пьедестале тумба не нужна');
  const host = b.mountOn ? cur.furniture[b.mountOn] : undefined;
  if (host && host.type === 'vanity') {
    // задняя кромка тумбы на месте, середина по ширине — тоже
    const back = toWorld(host, { x: 0, y: -host.depth / 2 });
    const c = toWorld({ ...host, x: back.x, y: back.y }, { x: 0, y: size.depth / 2 });
    const { patch } = fitResize(host, { ...size, x: c.x, y: c.y });
    commitVariant('Подобрать тумбу', { ...cur, furniture: { ...cur.furniture, [host.id]: { ...host, ...patch } } });
    flash(`Тумба: ${size.width} × ${size.depth} × ${size.height} мм`);
    return;
  }
  const cat = catalogEntry('vanity');
  if (!cat) return;
  // новая тумба: задняя кромка — по задней кромке раковины
  const back = toWorld(b, { x: 0, y: -b.depth / 2 });
  const at = toWorld({ ...b, x: back.x, y: back.y }, { x: 0, y: size.depth / 2 });
  const s = furnitureFromCatalog(cat, at, b.rotation, activeProfile());
  const vanity: FurnitureItem = { ...s, ...fitResize(s, size).patch, elevation: 0 };
  const next = addFurniture(cur, [vanity]);
  next.furniture[b.id] = { ...b, mountOn: vanity.id };
  commitVariant('Тумба под раковину', next);
  setSelection({ kind: 'furniture', ids: [b.id] });
  flash(`Тумба: ${size.width} × ${size.depth} × ${size.height} мм — раковина на ней`);
}
