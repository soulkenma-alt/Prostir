import { describe, expect, it } from 'vitest';
import { snapFurniture, type SnapLine } from './furnitureSnap';
import { turnsBackToWall } from '../../model/backToWall';
import { CATALOG } from '../../model/catalog';
import { furnitureFromCatalog } from '../../model/items';

// Комната 3000×3000, грани стен изнутри: низ y=0, лево x=0 (нормали — внутрь комнаты).
const lines: SnapLine[] = [
  { a: { x: 0, y: 0 }, b: { x: 3000, y: 0 }, out: { x: 0, y: 1 }, wall: true },
  { a: { x: 0, y: 3000 }, b: { x: 0, y: 0 }, out: { x: 1, y: 0 }, wall: true },
];
const frame = (x: number, y: number, rotation: number) => ({ x, y, rotation, width: 600, depth: 600 });
const norm = (r: number) => ((Math.round(r) % 360) + 360) % 360;
const cat = (type: string) => furnitureFromCatalog(CATALOG.find((c) => c.type === type)!, { x: 0, y: 0 });

describe('спинкой к стене', () => {
  it('боком у стены — разворачивается спинкой к ней и встаёт вплотную', () => {
    const r = snapFurniture(frame(1500, 330, 90), lines, 40, { backTurn: true });
    expect(norm(r.rotation)).toBe(0);
    expect(r.y).toBeCloseTo(300);
    expect(r.x).toBeCloseTo(1500);
    expect(r.backWall).toBeTruthy();
    expect(r.backWall!.a.y).toBeCloseTo(0);
    expect(Math.abs(r.backWall!.b.x - r.backWall!.a.x)).toBeCloseTo(600);
  });

  it('фасадом к стене — тоже разворачивается', () => {
    const r = snapFurniture(frame(1500, 340, 180), lines, 40, { backTurn: true });
    expect(norm(r.rotation)).toBe(0);
    expect(r.y).toBeCloseTo(300);
  });

  it('без backTurn (Alt) — поворот прежний', () => {
    const r = snapFurniture(frame(1500, 330, 90), lines, 40);
    expect(norm(r.rotation)).not.toBe(0);
    expect(r.backWall).toBeUndefined();
  });

  it('далеко от стен — не трогается', () => {
    const r = snapFurniture(frame(1500, 1500, 90), lines, 40, { backTurn: true });
    expect(norm(r.rotation)).toBe(90);
    expect(r.backWall).toBeUndefined();
  });

  it('в углу — ближняя стена, текущая в выигрыше (не мечется)', () => {
    // до низа 20, до левой 30: боком — выигрывает ближняя (низ)
    const a = snapFurniture(frame(330, 320, 90), lines, 40, { backTurn: true });
    expect(norm(a.rotation)).toBe(0);
    // уже спинкой к левой стене — остаётся у неё, хотя низ на 10 мм ближе
    const left = snapFurniture(frame(330, 320, 270), lines, 40, { backTurn: true });
    expect(norm(left.rotation)).toBe(270);
    expect(left.x).toBeCloseTo(300);
    // уже спинкой к низу — остаётся
    const bottom = snapFurniture(frame(330, 320, 0), lines, 40, { backTurn: true });
    expect(norm(bottom.rotation)).toBe(0);
  });

  it('какая мебель разворачивается', () => {
    expect(turnsBackToWall(cat('kitchen-cabinet'))).toBe(true);
    expect(turnsBackToWall(cat('kitchenUpper'))).toBe(true);
    expect(turnsBackToWall(cat('fridge'))).toBe(true);
    expect(turnsBackToWall(cat('washer'))).toBe(true);
    expect(turnsBackToWall(cat('table'))).toBe(false);
    expect(turnsBackToWall(cat('hobInduction'))).toBe(false);
    // обрамление холодильника — без задней стенки, но сторона к стене однозначна
    expect(turnsBackToWall(cat('tall.fridge.freestanding'))).toBe(true);
  });
});
