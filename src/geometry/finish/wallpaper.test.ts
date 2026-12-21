// Раскрой обоев по раппорту: полосы по ширине рулона, куски над/под проёмами, длина до целого раппорта, смещённая стыковка,
// раскладка кусков по рулонам; смета — общий раскрой по всем стенам помещения.
import { describe, expect, it } from 'vitest';
import type { FinishMaterial } from '../../model/finish';
import type { Point } from '../../model/types';
import { packRolls, quantityFor, wallpaperCut } from './wallFinish';

const rect = (x0: number, y0: number, x1: number, y1: number): Point[] => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];
const roll = (p: Partial<FinishMaterial> = {}): FinishMaterial => ({ id: 'wp', name: 'Обои', category: 'wallpaper', unit: 'roll', width: 1060, length: 10050, waste: 0, ...p }) as FinishMaterial;

describe('раскрой обоев', () => {
  it('без рисунка: стена 3000 × 2700 — 3 куска по 2750, один рулон', () => {
    const r = wallpaperCut(roll(), [[rect(0, 0, 3000, 2700)]]);
    expect(r.strips).toBe(3);
    expect(r.pieces).toEqual([2750, 2750, 2750]);
    expect(quantityFor(roll(), [[rect(0, 0, 3000, 2700)]], 3000 * 2700).qty).toBe(1);
  });

  it('раппорт 640, прямая стыковка: кусок до целого раппорта — 3200; со смещением — каждая вторая полоса +320', () => {
    expect(wallpaperCut(roll({ repeat: 640, match: 'straight' }), [[rect(0, 0, 3000, 2700)]]).pieces).toEqual([3200, 3200, 3200]);
    expect(wallpaperCut(roll({ repeat: 640, match: 'offset' }), [[rect(0, 0, 3000, 2700)]]).pieces).toEqual([3200, 3520, 3200]);
    // свободная стыковка раппорт не учитывает
    expect(wallpaperCut(roll({ repeat: 640, match: 'free' }), [[rect(0, 0, 3000, 2700)]]).pieces).toEqual([2750, 2750, 2750]);
    // большой раппорт: 3 куска по 3200 + 3520 > 10 050 нет, но 4 полосы уже не влезут в рулон
    expect(packRolls([3200, 3520, 3200, 3520], 10050)).toBe(2);
  });

  it('окно во всю ширину полосы: под окном и над ним — отдельные короткие куски', () => {
    const wall = [rect(0, 0, 3000, 2700), rect(1000, 850, 2200, 2250)];
    const r = wallpaperCut(roll(), [wall]);
    // полоса 1060–2120 целиком в ширине окна: куски 850 + 50 и 450 + 50
    expect(r.pieces).toContain(900);
    expect(r.pieces).toContain(500);
    expect(r.pieces.filter((p) => p === 2750).length).toBe(2);
  });

  it('куски по рулонам: короткие — в обрезки', () => {
    expect(packRolls([2750, 2750, 2750, 900, 500], 10050)).toBe(1); // 8250 + 900 = 9150, 500 — уже во второй? 9650 ≤ 10 050 — нет, всё в один
    expect(packRolls([2750, 2750, 2750, 2750], 10050)).toBe(2);
    expect(packRolls([], 10050)).toBe(0);
  });

  it('смета: обои четырёх стен комнаты 1×1 м — общий раскрой (4 куска → 2 рулона, а не по рулону на стену)', async () => {
    const { loadProject, commitVariant, useEditor } = await import('../../store/editor');
    const { createProject, getActiveVariant } = await import('../../model/factory');
    const { addPolyline, rectangleCorners } = await import('../../model/ops');
    const { applyToRoomWalls } = await import('../../commands/wallCeilingActions');
    const { getDerived } = await import('../derived');
    const { buildEstimate } = await import('./estimate');
    loadProject(createProject());
    const V = () => getActiveVariant(useEditor.getState().project);
    commitVariant(
      'комната',
      addPolyline(
        V(),
        rectangleCorners({ x: 0, y: 0 }, { x: 1000, y: 1000 }).map((point) => ({ point })),
        true,
        { thickness: 100, kind: 'partition', alignment: 'right', height: 2700 },
      ),
    );
    applyToRoomWalls(getDerived(V()).rooms[0], 'std-wallpaper');
    const P = useEditor.getState().project;
    const row = buildEstimate(V(), P, null).rows.find((r) => r.section === 'wall' && r.unit === 'roll')!;
    expect(row.pieces?.length).toBe(4);
    // 4 × 2750 = 11 000 > 10 050 → 2 рулона, запас 5% → 3 (по рулону на стену было бы 4 × 2 = 8)
    expect(row.qty).toBe(3);
  });
});
