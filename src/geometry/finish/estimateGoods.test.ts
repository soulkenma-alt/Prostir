// Смета предметов (12.12.2026): разделы, одинаковые — одной строкой, цена и ссылка — поле предмета (смета и свойства — одно значение).
import { beforeEach, describe, expect, it } from 'vitest';
import { catalogEntry } from '../../model/catalog';
import { createProject, getActiveVariant } from '../../model/factory';
import { furnitureFromCatalog } from '../../model/items';
import { addPolyline, rectangleCorners, type WallProps } from '../../model/ops';
import type { FurnitureItem } from '../../model/types';
import { commitVariant, loadProject, undo, useEditor } from '../../store/editor';
import { sameIds, setGoodsPrice } from '../../commands/goodsActions';
import { buildEstimate, estimateTable } from './estimate';
import { buildGoods, goodsSectionOf, mergeGoods } from './estimateGoods';

const bearing: WallProps = { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 };
const item = (type: string, x: number, y: number, id: string): FurnitureItem => ({ ...furnitureFromCatalog(catalogEntry(type)!, { x, y }), id });
const v = () => getActiveVariant(useEditor.getState().project);
const settings = () => useEditor.getState().project.settings;

beforeEach(() => {
  loadProject(createProject());
  let w = addPolyline(
    v(),
    rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })),
    true,
    bearing,
  );
  w = { ...w, furniture: { n1: item('nightstand', 500, 500, 'n1'), n2: item('nightstand', 1500, 500, 'n2'), b: item('bath', 2000, 2000, 'b'), h: item('hobInduction', 3000, 500, 'h') } };
  commitVariant('тест', w);
});

describe('смета: мебель, техника, сантехника', () => {
  it('разделы по категории; одинаковые тумбы — одна строка × 2', () => {
    expect(goodsSectionOf({ type: 'bath' })).toBe('plumbing');
    expect(goodsSectionOf({ type: 'hobInduction' })).toBe('appliance');
    expect(goodsSectionOf({ type: 'nightstand' })).toBe('furniture');
    const g = buildGoods(v(), settings());
    const ns = g.rows.find((r) => r.name === 'Тумба прикроватная')!;
    expect(ns.qty).toBe(2);
    expect(ns.ids.sort()).toEqual(['n1', 'n2']);
    expect(g.missing).toBe(3);
    expect(g.total).toBe(0);
  });

  it('цена строки пишется в предметы; разная цена — разные строки; отмена возвращает', () => {
    const ns = buildGoods(v(), settings()).rows.find((r) => r.name === 'Тумба прикроватная')!;
    setGoodsPrice('furniture', ns.ids, { price: 2500, url: 'https://shop.ua/t' });
    expect(v().furniture.n1.price).toBe(2500);
    expect(v().furniture.n2.url).toBe('https://shop.ua/t');
    let g = buildGoods(v(), settings());
    expect(g.rows.find((r) => r.name === 'Тумба прикроватная')!.cost).toBe(5000);
    expect(g.total).toBe(5000);
    setGoodsPrice('furniture', ['n2'], { price: 3000 });
    g = buildGoods(v(), settings());
    expect(g.rows.filter((r) => r.name === 'Тумба прикроватная').length).toBe(2);
    // сводно цены не смешиваются
    expect(mergeGoods(g.rows).filter((r) => r.name === 'Тумба прикроватная').length).toBe(2);
    // пусто — не задано (поле удаляется)
    setGoodsPrice('furniture', ['n2'], { price: undefined });
    expect('price' in v().furniture.n2).toBe(false);
    undo();
    expect(v().furniture.n2.price).toBe(3000);
  });

  it('«для всех таких» — тот же тип, название и размер', () => {
    expect(sameIds('furniture', 'n1').sort()).toEqual(['n1', 'n2']);
    expect(sameIds('furniture', 'b')).toEqual(['b']);
  });

  it('CSV: строки предметов со ссылкой, итог включает предметы', () => {
    setGoodsPrice('furniture', ['b'], { price: 18500, url: 'https://shop.ua/bath' });
    const g = buildGoods(v(), settings());
    const csv = estimateTable(buildEstimate(v(), useEditor.getState().project), ';', g);
    expect(csv.split('\n')[0]).toContain('Ссылка');
    expect(csv).toContain('Прямая ванна');
    expect(csv).toContain('https://shop.ua/bath');
    expect(csv.split('\n').pop()).toContain('18500');
  });
});
