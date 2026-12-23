// Отдельностоящий холодильник в 3D: корпус, двери с ручками против петель; открыт — полки, ящики и лотки на дверях.
// Двери поворачиваются той же геометрией, что в проверке открывания (`doorPolys`). Оси предмета: x — ширина, y — к фасаду.
import { doorPolys } from '../../model/fridgeFit';
import type { FurnitureItem, Point } from '../../model/types';

export interface FridgePart {
  key: 'fridge:body' | 'fridge:door' | 'fridge:handle' | 'fridge:inside';
  poly: Point[];
  z0: number;
  z1: number;
  color: string;
  opacity?: number;
}

const DOOR_T = 50;
const WALL = 35;
const BODY = '#dfe2e5';
const DOOR = '#eef0f1';
const INNER = '#fbfcfc';
const STEEL = '#8d949b';
const GLASS = '#cfe6ee';

export function fridgeParts(f: Pick<FurnitureItem, 'width' | 'depth' | 'height'>, hinge: 'left' | 'right', deg: number): FridgePart[] {
  const { width: W, depth: D, height: H } = f;
  const out: FridgePart[] = [];
  const box = (key: FridgePart['key'], x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, color: string, opacity?: number) => {
    if (x1 - x0 > 1 && y1 - y0 > 1 && z1 - z0 > 0.5)
      out.push({
        key,
        poly: [
          { x: x0, y: y0 },
          { x: x1, y: y0 },
          { x: x1, y: y1 },
          { x: x0, y: y1 },
        ],
        z0,
        z1,
        color,
        ...(opacity ? { opacity } : {}),
      });
  };
  const [xL, xR, yB, yF] = [-W / 2, W / 2, -D / 2, D / 2 - DOOR_T];
  // двухкамерный (высокий) — морозильная камера снизу, около 38 % высоты
  const split = H >= 1400 ? Math.round(H * 0.38) : null;
  const foot = 25;
  box('fridge:body', xL + 20, xR - 20, yB + 20, yF - 15, 0, foot, '#3b4047');
  const rooms: [number, number, boolean][] = split
    ? [
        [foot, split, true],
        [split, H, false],
      ]
    : [[foot, H, false]];
  if (deg <= 0) box('fridge:body', xL, xR, yB, yF, foot, H, BODY);
  else {
    box('fridge:body', xL, xR, yB, yB + WALL, foot, H, BODY);
    box('fridge:body', xL, xL + WALL, yB + WALL, yF, foot, H, BODY);
    box('fridge:body', xR - WALL, xR, yB + WALL, yF, foot, H, BODY);
    const [a, b, back] = [xL + WALL, xR - WALL, yB + WALL];
    for (const [z0, z1, frozen] of rooms) {
      box('fridge:body', a, b, back, yF, z0, z0 + WALL, INNER);
      if (z1 === H) box('fridge:body', a, b, back, yF, H - WALL, H, BODY);
      const [lo, hi] = [z0 + WALL, z1 === H ? H - WALL : z1];
      box('fridge:inside', a, b, back, back + 4, lo, hi, INNER);
      if (frozen) {
        // морозильные ящики
        const n = Math.max(2, Math.round((hi - lo) / 210));
        const h = (hi - lo) / n;
        for (let i = 0; i < n; i++) {
          box('fridge:inside', a + 8, b - 8, back + 20, yF - 25, lo + i * h + 6, lo + (i + 1) * h - 12, '#e4eef2');
          box('fridge:inside', -W * 0.16, W * 0.16, yF - 25, yF - 14, lo + (i + 1) * h - 48, lo + (i + 1) * h - 28, STEEL);
        }
        continue;
      }
      // овощной ящик и стеклянные полки
      const crisper = Math.min(190, (hi - lo) * 0.24);
      for (const [p, q] of [
        [a + 8, -4],
        [4, b - 8],
      ])
        box('fridge:inside', p, q, back + 20, yF - 30, lo + 4, lo + crisper - 8, '#dcebe2');
      const n = Math.max(2, Math.round((hi - lo - crisper) / 260));
      for (let i = 0; i < n; i++) {
        const z = lo + crisper + (i * (hi - lo - crisper)) / n;
        box('fridge:inside', a, b, back + 4, yF - 40, z, z + 6, GLASS, 0.75);
        box('fridge:inside', a, b, yF - 40, yF - 32, z - 3, z + 9, '#ffffff');
      }
      box('fridge:inside', -60, 60, back + 60, back + 120, hi - 8, hi, '#fff6d8');
    }
  }
  const { door, handle } = doorPolys(W, D, hinge, deg, DOOR_T);
  // точка на двери: u — от петель вдоль неё, v — от её внутренней стороны внутрь камеры
  const [free, hingeAt, outer] = door;
  const u = { x: (free.x - hingeAt.x) / W, y: (free.y - hingeAt.y) / W };
  const n = { x: (hingeAt.x - outer.x) / DOOR_T, y: (hingeAt.y - outer.y) / DOOR_T };
  const at = (a: number, v: number): Point => ({ x: hingeAt.x + u.x * a + n.x * v, y: hingeAt.y + u.y * a + n.y * v });
  const onDoor = (a0: number, a1: number, v0: number, v1: number, z0: number, z1: number, color: string, opacity?: number) =>
    out.push({ key: 'fridge:inside', poly: [at(a0, v0), at(a1, v0), at(a1, v1), at(a0, v1)], z0, z1, color, ...(opacity ? { opacity } : {}) });
  for (const [z0, z1, frozen] of rooms) {
    const [a, b] = [z0 === foot ? foot : z0 + 3, z1 === H ? H : z1 - 3];
    out.push({ key: 'fridge:door', poly: door, z0: a, z1: b, color: DOOR });
    // ручки соседних дверей — рядом, у стыка
    const len = Math.min(380, (b - a) * 0.45);
    const h0 = split ? (frozen ? b - 60 - len : a + 60) : b - 90 - len;
    out.push({ key: 'fridge:handle', poly: handle, z0: h0, z1: h0 + len, color: STEEL });
    if (deg <= 0) continue;
    onDoor(WALL, W - WALL, 0, 6, a + 25, b - 25, INNER);
    if (frozen) continue;
    const k = Math.max(2, Math.round((b - a) / 330));
    for (let i = 0; i < k; i++) {
      const z = a + 60 + (i * (b - a - 120)) / k;
      onDoor(WALL + 15, W - WALL - 15, 6, 85, z, z + 8, '#ffffff');
      onDoor(WALL + 15, W - WALL - 15, 79, 85, z + 8, z + 75, GLASS, 0.7);
    }
  }
  return out;
}
