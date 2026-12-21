import { describe, expect, it } from 'vitest';
import { lockedCorners } from '../geometry/walls/corners';
import { blockersFor } from '../geometry/walls/constraints';
import { getDerived } from '../geometry/derived';
import { dist, dot, normalize, sub } from '../geometry/vec';
import { createVariant } from './factory';
import { addPolyline, addWall, moveNodesChecked, rectangleCorners, setCornerLock, setWallAngleChecked, setWallLengthChecked, turnInRoom, type WallProps } from './ops';
import type { Id, Variant } from './types';
import { addParallelWall, splitRoomAcross, angleBetween, cornerWalls, makeRelation, roomAngleAt, setCornerAngle, setLengthLock, setRoomAngleAt } from './wallConstraints';

const bearing: WallProps = { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 };
const partition: WallProps = { thickness: 100, kind: 'partition', alignment: 'right', height: 2700 };
const room = () => addPolyline(createVariant(), rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })), true, bearing);
const locks = (v: Variant) => lockedCorners(v, true);
const wallBy = (v: Variant, f: (a: { x: number; y: number }, b: { x: number; y: number }) => boolean): Id =>
  Object.values(v.walls).find((w) => f(v.nodes[w.startNodeId], v.nodes[w.endNodeId]))!.id;
const top = (v: Variant) => wallBy(v, (a, b) => a.y === 0 && b.y === 0);
const bottom = (v: Variant) => wallBy(v, (a, b) => a.y === 3000 && b.y === 3000);
const left = (v: Variant) => wallBy(v, (a, b) => a.x === 0 && b.x === 0);
const wlen = (v: Variant, id: Id) => dist(v.nodes[v.walls[id].startNodeId], v.nodes[v.walls[id].endNodeId]);
const areas = (v: Variant) => getDerived(v).rooms.map((r) => Math.round(r.area / 1e4) / 100).sort((a, b) => a - b);

describe('закрепление длины', () => {
  it('прямоугольник: длина верхней закреплена — нижнюю удлинить нельзя, с сообщением', () => {
    let v = room();
    v = setLengthLock(v, top(v), true);
    const r = setWallLengthChecked(v, bottom(v), 4500, 'start', locks(v));
    expect(r.error).toMatch(/длина стены 4000 мм закреплена/);
    expect(r.variant).toBe(v);
  });

  it('высоту комнаты менять можно — закреплённая длина верхней не меняется', () => {
    let v = room();
    v = setLengthLock(v, top(v), true);
    const t = top(v);
    const r = setWallLengthChecked(v, left(v), 3500, 'start', locks(v));
    expect(r.error).toBeUndefined();
    expect(wlen(r.variant, t)).toBeCloseTo(4000, 3);
  });

  it('свою закреплённую длину ввести нельзя', () => {
    let v = room();
    v = setLengthLock(v, top(v), true);
    expect(setWallLengthChecked(v, top(v), 4200, 'start', locks(v)).error).toMatch(/закреплена/);
  });
});

describe('стена с примыканием остаётся прямой (фиксация 90°)', () => {
  const withPartition = () => {
    const v = room();
    return addParallelWall(v, top(v), 1200, partition).variant;
  };

  it('удлинить нижнюю: левая стена (разделена примыканием) переезжает целиком, углы прямые', () => {
    const v = withPartition();
    const b = bottom(v);
    const r = setWallLengthChecked(v, b, 4500, 'start', locks(v));
    expect(r.error).toBeUndefined();
    const xs = Object.values(r.variant.nodes).map((n) => Math.round(n.x));
    // все узлы левой стороны — на одной вертикали
    expect(new Set(xs.filter((x) => x < 100)).size).toBe(1);
    expect(areas(r.variant)).toEqual([5.4, 7.65]);
  });

  it('верхняя закреплена по длине — удлинить нижнюю нельзя (сообщение), а не изогнуть стены', () => {
    let v = withPartition();
    v = setLengthLock(v, top(v), true);
    const r = setWallLengthChecked(v, bottom(v), 4500, 'start', locks(v));
    expect(r.error).toMatch(/Нельзя/);
    // что мешает: стена с закреплённой длиной; после снятия — правка проходит
    const b = blockersFor(r.error!);
    expect(b?.lengths).toContain(top(v));
    const free = setLengthLock(v, top(v), false);
    expect(setWallLengthChecked(free, bottom(free), 4500, 'start', locks(free)).error).toBeUndefined();
    expect(r.variant).toBe(v);
  });
});

describe('закреплённый угол любой величины', () => {
  it('угол 100° держится при переносе соседнего узла', () => {
    // ломаная A(0,0) — X(3000,0) — B под 100°
    const t = (100 * Math.PI) / 180;
    const B = { x: 3000 - 2000 * Math.cos(t), y: 2000 * Math.sin(t) };
    let v = addPolyline(createVariant(), [{ point: { x: 0, y: 0 } }, { point: { x: 3000, y: 0 } }, { point: B }], false, partition);
    const X = Object.values(v.nodes).find((n) => n.x === 3000)!.id;
    v = setCornerLock(v, X, 'on');
    const A = Object.values(v.nodes).find((n) => n.x === 0)!.id;
    const r = moveNodesChecked(v, { [A]: { x: 200, y: -400 } }, locks(v));
    expect(r.error).toBeUndefined();
    const nv = r.variant;
    const xn = Object.values(nv.nodes).find((n) => n.id === X) ?? Object.values(nv.nodes).find((n) => Math.abs(n.x - 3000) < 600)!;
    const ends = Object.values(nv.nodes).filter((n) => n.id !== xn.id);
    const u1 = normalize(sub(ends[0], xn));
    const u2 = normalize(sub(ends[1], xn));
    expect((Math.acos(dot(u1, u2)) * 180) / Math.PI).toBeCloseTo(100, 2);
  });

  it('угол в узле задаётся числом: поворачивается короткая стена', () => {
    const v = addPolyline(createVariant(), [{ point: { x: 0, y: 0 } }, { point: { x: 3000, y: 0 } }, { point: { x: 3000, y: 1000 } }], false, partition);
    const X = Object.values(v.nodes).find((n) => n.x === 3000 && n.y === 0)!.id;
    // поворачиваем короткую стену (стена 1 или 2 — по выбору в панели)
    const short = cornerWalls(v, X).findIndex((w) => w.endNodeId !== X ? v.nodes[w.endNodeId].y === 1000 : v.nodes[w.startNodeId].y === 1000) as 0 | 1;
    const r = setCornerAngle(v, X, 75, locks(v), short);
    expect(r.error).toBeUndefined();
    const n = r.variant.nodes[X];
    const ends = Object.values(r.variant.nodes).filter((m) => m.id !== X);
    const ang = (Math.acos(dot(normalize(sub(ends[0], n)), normalize(sub(ends[1], n)))) * 180) / Math.PI;
    expect(ang).toBeCloseTo(75, 3);
    // длинная стена на месте
    expect(r.variant.nodes[Object.values(v.nodes).find((m) => m.x === 0)!.id]).toEqual({ ...v.nodes[Object.values(v.nodes).find((m) => m.x === 0)!.id] });
  });
});

describe('параллельно и перпендикулярно', () => {
  const two = () => {
    let v = addWall(createVariant(), { point: { x: 0, y: 0 } }, { point: { x: 3000, y: 0 } }, partition);
    v = addWall(v, { point: { x: 0, y: 2000 } }, { point: { x: 2800, y: 2300 } }, partition);
    const a = wallBy(v, (p, q) => p.y === 0 && q.y === 0);
    const b = Object.keys(v.walls).find((id) => id !== a)!;
    return { v, a, b };
  };

  it('сделать параллельной: стена повёрнута и закреплена; поворот первой тянет вторую', () => {
    const { v, a, b } = two();
    const r = makeRelation(v, a, b, 'parallel', 'start', locks(v));
    expect(r.error).toBeUndefined();
    expect(angleBetween(r.variant, a, b)).toBeCloseTo(0, 6);
    expect(r.variant.walls[b].rel).toEqual({ kind: 'parallel', to: a });
    const turned = setWallAngleChecked(r.variant, a, 20, 'start', locks(r.variant));
    expect(turned.error).toBeUndefined();
    expect(angleBetween(turned.variant, a, b)).toBeCloseTo(0, 2);
  });

  it('перпендикулярно: угол между стенами 90°', () => {
    const { v, a, b } = two();
    const r = makeRelation(v, a, b, 'perp', 'start', locks(v));
    expect(angleBetween(r.variant, a, b)).toBeCloseTo(90, 6);
    const turned = setWallAngleChecked(r.variant, a, 30, 'start', locks(r.variant));
    expect(angleBetween(turned.variant, a, b)).toBeCloseTo(90, 2);
  });
});

describe('углы комнаты и параллельная стена', () => {
  it('внутренний угол комнаты у конца стены — 90°, задаётся числом', () => {
    const v = room();
    const t = top(v);
    const A = v.walls[t].startNodeId;
    expect(roomAngleAt(v, t, A)?.deg).toBeCloseTo(90, 6);
    // угол открепляем: правка намеренная
    const l = left(v);
    const r = setRoomAngleAt(v, l, A, 100, new Set());
    expect(r.error).toBeUndefined();
    expect(roomAngleAt(r.variant, l, A)?.deg).toBeCloseTo(100, 3);
  });

  it('параллельная стена в 1200 мм от верхней: комната делится, проход 1200 в свету', () => {
    const v = room();
    const r = addParallelWall(v, top(v), 1200, partition);
    expect(r.error).toBeUndefined();
    // 4 × 1,2 и 4 × (3 − 1,2 − 0,1)
    expect(areas(r.variant)).toEqual([4.8, 6.8]);
  });
});

describe('угол меняется — меняются длины незакреплённых стен', () => {
  const at = (v: Variant, x: number, y: number) => Object.values(v.nodes).find((n) => Math.abs(n.x - x) < 0.5 && Math.abs(n.y - y) < 0.5);
  const tl = (v: Variant) => at(v, 0, 0)!.id;
  const turnOf = (v: Variant, X: Id, f: (w: { id: Id }) => boolean) => cornerWalls(v, X).findIndex(f) as 0 | 1;

  it('угол 100° у левого верхнего: левая стена наклонилась, её низ скользит по нижней; верх и правая на месте', () => {
    const v = room();
    const X = tl(v);
    const r = setCornerAngle(v, X, 100, locks(v), turnOf(v, X, (w) => w.id === left(v)));
    expect(r.error).toBeUndefined();
    const nv = r.variant;
    expect(at(nv, 0, 0)).toBeTruthy();
    expect(at(nv, 4000, 0)).toBeTruthy();
    expect(at(nv, 4000, 3000)).toBeTruthy();
    // низ левой стены на линии нижней (y = 3000), левее 0
    const bl = Object.values(nv.nodes).find((n) => Math.abs(n.y - 3000) < 0.5 && n.x < -1)!;
    expect(bl.x).toBeCloseTo(-3000 * Math.tan((10 * Math.PI) / 180), 3);
    expect(Object.keys(nv.nodes)).toHaveLength(4);
  });

  it('длина левой закреплена: низ по дуге, нижняя переезжает параллельно, меняется длина правой', () => {
    let v = room();
    v = setLengthLock(v, left(v), true);
    const X = tl(v);
    const r = setCornerAngle(v, X, 100, locks(v), turnOf(v, X, (w) => w.id === left(v)));
    expect(r.error).toBeUndefined();
    const nv = r.variant;
    expect(wlen(nv, left(v))).toBeCloseTo(3000, 3);
    expect(at(nv, 4000, 0)).toBeTruthy();
    const y = 3000 * Math.cos((10 * Math.PI) / 180);
    // нижняя горизонтальна на новой высоте, правая укоротилась
    expect(Object.values(nv.nodes).filter((n) => Math.abs(n.y - y) < 0.5)).toHaveLength(2);
    expect(at(nv, 4000, y)).toBeTruthy();
  });

  it('обе стены: каждая поворачивается на половину разницы', () => {
    const v = room();
    const X = tl(v);
    const r = setCornerAngle(v, X, 80, locks(v), 'both');
    expect(r.error).toBeUndefined();
    const nv = r.variant;
    const ws = cornerWalls(nv, X);
    const n = nv.nodes[X];
    const u = ws.map((w) => normalize(sub(nv.nodes[w.startNodeId === X ? w.endNodeId : w.startNodeId], n)));
    expect((Math.acos(dot(u[0], u[1])) * 180) / Math.PI).toBeCloseTo(80, 3);
    // верхняя опустилась на 5°, левая наклонилась на 5°
    // каждая стена отклонилась от прежнего направления (по осям) на 5°
    for (const d of u) {
      const a = Math.abs((Math.atan2(d.y, d.x) * 180) / Math.PI) % 90;
      expect(Math.min(a, 90 - a)).toBeCloseTo(5, 3);
    }
    expect(at(nv, 4000, 3000)).toBeTruthy();
  });

  it('направление стены числом: конец скользит по соседней, дальние углы на месте', () => {
    const v = room();
    const t = top(v);
    const r = setWallAngleChecked(v, t, -5, 'start', locks(v));
    expect(r.error).toBeUndefined();
    expect(at(r.variant, 0, 0)).toBeTruthy();
    expect(at(r.variant, 4000, 3000)).toBeTruthy();
    expect(at(r.variant, 0, 3000)).toBeTruthy();
    expect(at(r.variant, 4000, 4000 * Math.tan((5 * Math.PI) / 180))).toBeTruthy();
  });

  it('закреплённый вручную угол в конце стены — нельзя, с сообщением', () => {
    let v = room();
    const tr = at(v, 4000, 0)!.id;
    v = setCornerLock(v, tr, 'on');
    const r = setWallAngleChecked(v, top(v), -5, 'start', locks(v));
    expect(r.error).toMatch(/Нельзя/);
  });
});

describe('угол 90° у почти прямого угла, конец стены в узле с несколькими стенами', () => {
  it('89,7° → 90°: низ левой стены скользит по нижней, хотя в том узле сходятся три стены', () => {
    let v = addPolyline(createVariant(), [{ point: { x: 16, y: 0 } }, { point: { x: 4000, y: 0 } }, { point: { x: 4000, y: 3000 } }, { point: { x: 0, y: 3000 } }], true, bearing);
    // от левого нижнего угла вниз — стена соседней комнаты
    v = addWall(v, { point: { x: 0, y: 3000 } }, { point: { x: 0, y: 5000 } }, bearing);
    const X = Object.values(v.nodes).find((n) => n.x === 16)!.id;
    const leftId = wallBy(v, (a, b) => (a.x === 16 && b.x === 0) || (a.x === 0 && b.x === 16));
    const t = cornerWalls(v, X).findIndex((w) => w.id === leftId) as 0 | 1;
    const r = setCornerAngle(v, X, 90, locks(v), t);
    expect(r.error).toBeUndefined();
    const n = r.variant.nodes[X];
    const ends = cornerWalls(r.variant, X).map((w) => normalize(sub(r.variant.nodes[w.startNodeId === X ? w.endNodeId : w.startNodeId], n)));
    expect((Math.acos(dot(ends[0], ends[1])) * 180) / Math.PI).toBeCloseTo(90, 3);
    expect(getDerived(r.variant).rooms).toHaveLength(1);
  });
});

describe('угол у общей стены двух комнат', () => {
  // A 4000×3000 и B 3000×3000 справа вплотную: общая стена по всей длине
  const two = () => {
    let v = addPolyline(createVariant(), rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })), true, bearing);
    v = addPolyline(v, rectangleCorners({ x: 4200, y: 0 }, { x: 7200, y: 3000 }).map((point) => ({ point })), true, bearing);
    return v;
  };
  it('общая по всей длине: стена соседа поворачивается вместе, комнат по-прежнему две', () => {
    const v = two();
    const right = wallBy(v, (a, b) => a.x === 4000 && b.x === 4000);
    const r = setRoomAngleAt(v, right, v.walls[right].startNodeId, 95, locks(v));
    expect(r.error).toBeUndefined();
    expect(roomAngleAt(r.variant, right, v.walls[right].startNodeId)?.deg).toBeCloseTo(95, 3);
    expect(getDerived(r.variant).rooms).toHaveLength(2);
  });

  it('угол не в ту сторону молча не ставится', () => {
    const v = two();
    const right = wallBy(v, (a, b) => a.x === 4000 && b.x === 4000);
    const n = v.walls[right].startNodeId;
    const r = setRoomAngleAt(v, right, n, 95, locks(v));
    if (!r.error) expect(roomAngleAt(r.variant, right, n)?.deg).toBeCloseTo(95, 3);
  });
});

describe('угол с подгонкой длин по контуру комнаты', () => {
  // Г-образная комната; закреплены 4690, 1760 и 3030 (нижняя) — меняются только остальные
  const lroom = () => {
    const pts = [[0, 0], [4690, 0], [4690, 1760], [3030, 1760], [3030, 3030], [0, 3030]];
    let v = addPolyline(createVariant(), pts.map(([x, y]) => ({ point: { x, y } })), true, bearing);
    v = setLengthLock(v, wallBy(v, (a, b) => a.y === 0 && b.y === 0), true);
    v = setLengthLock(v, wallBy(v, (a, b) => a.x === 4690 && b.x === 4690), true);
    v = setLengthLock(v, wallBy(v, (a, b) => a.y === 3030 && b.y === 3030), true);
    return v;
  };
  const lockedLens = (v: Variant) => Object.values(v.walls).filter((w) => w.lockLength).map((w) => Math.round(wlen(v, w.id))).sort();

  it('угол комнаты: закреплённые стены стоят на месте, меняются незакреплённые, комната одна (или «Нельзя»)', () => {
    const v = lroom();
    const pinned = Object.values(v.walls).filter((w) => w.lockLength).flatMap((w) => [w.startNodeId, w.endNodeId]);
    let done = 0;
    for (const w of Object.values(v.walls)) for (const n of [w.startNodeId, w.endNodeId]) for (const t of [85, 95, 100]) {
      const cur = roomAngleAt(v, w.id, n);
      if (!cur || cur.deg > 180) continue;
      const r = setRoomAngleAt(v, w.id, n, t, locks(v));
      if (r.error) {
        expect(r.variant).toBe(v);
        continue;
      }
      expect(roomAngleAt(r.variant, w.id, n)?.deg).toBeCloseTo(t, 2);
      expect(lockedLens(r.variant)).toEqual([1760, 3030, 4690]);
      for (const id of pinned) expect(r.variant.nodes[id]).toMatchObject({ x: v.nodes[id].x, y: v.nodes[id].y });
      expect(getDerived(r.variant).rooms).toHaveLength(1);
      done++;
    }
    expect(done).toBeGreaterThan(5);
  });

  it('подгонка по контуру: остальные стены сохраняют направления, контур замкнут', () => {
    const v = room();
    const l = left(v);
    const pivot = Object.values(v.nodes).find((n) => n.x === 0 && n.y === 0)!.id;
    const far = v.walls[l].startNodeId === pivot ? v.walls[l].endNodeId : v.walls[l].startNodeId;
    const rad = (95 * Math.PI) / 180;
    const r = turnInRoom(v, l, v.walls[l].startNodeId === pivot ? { x: Math.cos(rad), y: Math.sin(rad) } : { x: -Math.cos(rad), y: -Math.sin(rad) }, pivot, locks(v));
    expect(r.error).toBeUndefined();
    expect(r.variant.nodes[pivot]).toMatchObject({ x: 0, y: 0 });
    expect(r.variant.nodes[far].x).toBeLessThan(0);
    for (const id of [top(v), bottom(v)]) {
      const w = r.variant.walls[id];
      expect(r.variant.nodes[w.startNodeId].y).toBeCloseTo(r.variant.nodes[w.endNodeId].y, 3);
    }
    expect(getDerived(r.variant).rooms).toHaveLength(1);
  });

  it('в комнате висящая стенка: подгонка не разрывает её, комната одна', () => {
    let v = room();
    v = addWall(v, { point: { x: 2000, y: 3000 } }, { point: { x: 2000, y: 1500 } }, partition);
    const l = left(v);
    const pivot = Object.values(v.nodes).find((n) => n.x === 0 && n.y === 0)!.id;
    const rad = (95 * Math.PI) / 180;
    const r = turnInRoom(v, l, v.walls[l].startNodeId === pivot ? { x: Math.cos(rad), y: Math.sin(rad) } : { x: -Math.cos(rad), y: -Math.sin(rad) }, pivot, locks(v));
    expect(r.error).toBeUndefined();
    const stub = wallBy(r.variant, (p, q) => Math.abs(p.x - q.x) < 1 && Math.min(p.y, q.y) > 1000 && Math.min(p.y, q.y) < 2000);
    expect(wlen(r.variant, stub)).toBeCloseTo(1500, 1);
    expect(getDerived(r.variant).rooms).toHaveLength(1);
  });

  it('подстроиться нечем (закреплены верх, низ и левая) — сообщение, план не меняется', () => {
    let v = room();
    for (const id of [top(v), bottom(v), left(v)]) v = setLengthLock(v, id, true);
    const l = left(v);
    const n = v.walls[l].startNodeId;
    const r = setRoomAngleAt(v, l, n, 95, locks(v));
    expect(r.error).toMatch(/^Нельзя/);
    expect(r.variant).toBe(v);
  });
});

describe('угол комнаты у новой стены, делящей комнату', () => {
  it('у Т-стыка угол меняется в обе стороны (проверяется в той же комнате)', () => {
    let v = room();
    v = addPolyline(v, [{ point: { x: 2000, y: 0 } }, { point: { x: 2000, y: 3000 } }], false, partition);
    const w = Object.values(v.walls).find((x) => x.thickness === 100)!;
    for (const n of [w.startNodeId, w.endNodeId]) for (const t of [80, 100]) {
      const r = setRoomAngleAt(v, w.id, n, t, locks(v));
      expect(r.error).toBeUndefined();
      expect(roomAngleAt(r.variant, w.id, n)?.deg).toBeCloseTo(t, 2);
    }
  });
});

describe('угол между свободными стенами, соседи с 🔒 длиной', () => {
  it('90° получается сдвигом самого угла: закреплённые длины и дальние концы на месте', async () => {
    const { moveCornerToAngle } = await import('./wallConstraints');
    const pts = [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 3000 }, { x: 1000, y: 3060 }, { x: 0, y: 2000 }];
    let v = addPolyline(createVariant(), pts.map((point) => ({ point })), true, bearing);
    const at = (p: { x: number; y: number }) => Object.values(v.nodes).find((n) => Math.hypot(n.x - p.x, n.y - p.y) < 1)!.id;
    const x = at(pts[3]);
    const wall = (p: { x: number; y: number }, q: { x: number; y: number }) => wallBy(v, (a, b) => (dist(a, p) < 1 && dist(b, q) < 1) || (dist(a, q) < 1 && dist(b, p) < 1));
    const right = wall(pts[1], pts[2]);
    const left = wall(pts[4], pts[0]);
    v = setLengthLock(setLengthLock(v, right, true), left, true);
    for (const r of [setCornerAngle(v, x, 90, locks(v)), moveCornerToAngle(v, x, 90, locks(v))]) {
      expect(r.error).toBeUndefined();
      const ws = cornerWalls(r.variant, x);
      expect(angleBetween(r.variant, ws[0].id, ws[1].id)).toBeCloseTo(90, 3);
      for (const id of [right, left]) {
        const w = r.variant.walls[id];
        expect(dist(r.variant.nodes[w.startNodeId], r.variant.nodes[w.endNodeId])).toBeCloseTo(dist(v.nodes[v.walls[id].startNodeId], v.nodes[v.walls[id].endNodeId]), 3);
      }
    }
  });
});

describe('разделить комнату перегородкой (ТЗ v2 §3)', () => {
  it('поперёк верхней стены в 1500 мм от угла: две комнаты, площади за вычетом перегородки', () => {
    const v = room();
    const r = splitRoomAcross(v, top(v), { x: 1500, y: 500 }, { ...partition, alignment: 'center' });
    expect(r.error).toBeUndefined();
    expect(r.along).toBeCloseTo(1500, 3);
    // 1,45 × 3 и 2,45 × 3
    expect(areas(r.variant)).toEqual([4.35, 7.35]);
  });

  it('точное положение числом и за краем стены — отказ', () => {
    const v = room();
    expect(areas(splitRoomAcross(v, top(v), { x: 100, y: 500 }, { ...partition, alignment: 'center' }, 2000).variant)).toEqual([5.85, 5.85]);
    const r = splitRoomAcross(v, top(v), { x: 10, y: 500 }, { ...partition, alignment: 'center' });
    expect(r.error).toMatch(/выходит за стену/);
    expect(r.variant).toBe(v);
  });
});
