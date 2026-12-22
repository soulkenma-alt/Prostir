// Столешница по модулям (12.12.2026): мостик только напротив соседа, почти ровный поворот шкафа не даёт косую кромку.
import { describe, expect, it } from 'vitest';
import { catalogEntry } from '../../model/catalog';
import { furnitureFromCatalog } from '../../model/items';
import type { FurnitureItem } from '../../model/types';
import { counterContours } from './countertopBuild';

const mk = (type: string, x: number, y: number, extra: Partial<FurnitureItem> = {}): FurnitureItem => ({ ...furnitureFromCatalog(catalogEntry(type)!, { x, y }), rotation: 0, ...extra });

describe('столешница по модулям у короба', () => {
  it('угловой неглубокий перед коробом и мойка рядом — без «язычка» у короба', () => {
    // короб 0…1170 × 0…320; угловой 1200×280 перед ним (y 320…600), мойка 800×600 у стены справа
    const cb = mk('kitchen-corner-blind', 600, 460, { id: 'cb', width: 1200, depth: 280 });
    const sk = mk('kitchen-sink', 1600, 300, { id: 'sk' });
    const r = counterContours([cb, sk], 20);
    expect(r.pieces).toHaveLength(1);
    const xs = r.pieces[0].points.map((p) => Math.round(p.x));
    // выступ у короба — ровно по краю мойки (1200), без полоски 1180
    expect(xs).not.toContain(1180);
    expect(xs).toContain(1200);
  });

  it('шкаф повёрнут на 0,4° — контур ровный и есть пояснение', () => {
    const a = mk('kitchen-cabinet', 300, 300, { id: 'a', rotation: 0.4 });
    const b = mk('kitchen-cabinet', 900, 300, { id: 'b' });
    const r = counterContours([a, b], 20);
    expect(r.pieces).toHaveLength(1);
    const pts = r.pieces[0].points;
    expect(pts).toHaveLength(4);
    for (const p of pts) {
      expect(Math.abs(p.x - Math.round(p.x))).toBeLessThan(0.01);
      expect(Math.abs(p.y - Math.round(p.y))).toBeLessThan(0.01);
    }
    expect(r.notes.join(' ')).toMatch(/повёрнут на 0,4°/);
  });
});
