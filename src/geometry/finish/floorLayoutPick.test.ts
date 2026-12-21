// 12.12.2026: у каждого покрытия своя раскладка — новый материал получает лучший рисунок, выбранный вручную помнится.
import { expect, it } from 'vitest';
import { STD_MATERIALS } from '../../model/finishCatalog';
import type { FloorLayout } from '../../model/finish';
import { layoutForMaterial } from './floorLayout';

const mat = (id: string) => STD_MATERIALS.find((m) => m.id === id)!;

it('паркет → плитка → ламинат → снова паркет', () => {
  const parquet = mat('std-parquet');
  const tile = mat('std-floorTile');
  const lam = mat('std-laminate');
  // на паркете выбрали «плетёнку»
  let lay: FloorLayout = { pattern: 'modular', modular: 'basket', angle: 30 };
  lay = layoutForMaterial(lay, parquet.id, tile.id, tile)!;
  expect(lay.pattern).toBe('straight'); // лучший для плитки
  expect(lay.modular).toBeUndefined();
  expect(lay.joint).toBe(tile.joint);
  expect(lay.angle).toBe(30); // направление осталось
  lay = layoutForMaterial(lay, tile.id, lam.id, lam)!;
  expect(lay.pattern).toBe('offset');
  lay = layoutForMaterial(lay, lam.id, parquet.id, parquet)!;
  expect(lay.pattern).toBe('modular'); // свой выбор для паркета вернулся
  expect(lay.modular).toBe('basket');
});

it('новый для покрытия паркет — ёлочка', () => {
  const lay = layoutForMaterial({ pattern: 'straight', angle: 0 }, 'std-floorTile', 'std-parquet', mat('std-parquet'))!;
  expect(lay.pattern).toBe('herringbone');
});
