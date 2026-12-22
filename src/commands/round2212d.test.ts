// Замечания 22.12.2026: лампы одного светильника по клавишам, мастер-выключатель, вода у короткой стороны ванны, шкафы в стене, меню.
import { describe, expect, it } from 'vitest';
import { fixturesMoved, pointsOfItem, resetFixturePoints, withFixturePoints } from '../geometry/eng/fixturePoints';
import { pointParts } from '../geometry/eng/pointSolids';
import { catalogEntry } from '../model/catalog';
import { addPoints, makePoint, pointPos, updatePoints, wallHostAt } from '../model/eng';
import { pointType } from '../model/engCatalog';
import { createProject, createVariant, getActiveVariant } from '../model/factory';
import { addFurniture, furnitureFromCatalog } from '../model/items';
import {
  cleanLightLinks,
  followKeys,
  keyLines,
  keyText,
  lampShare,
  lightLinkIssues,
  lightsOf,
  linkLights,
  masterLights,
  moveKey,
  setLamps,
  setLampShare,
  splitLight,
  targetsNear,
  unlinkLight,
} from '../model/lightSwitch';
import { addPolyline, rectangleCorners } from '../model/ops';
import { bodyFrom, pointBody } from '../model/pointLook';
import { recessFor, syncRecess } from '../model/recess';
import { withSockets } from '../model/socketBlock';
import type { EngPoint, SocketModule, Variant } from '../model/types';
import { commitVariant, loadProject, useEditor } from '../store/editor';
import { keepShift } from '../ui/scrollKeep';

const room = (thickness = 200, v = createVariant()): Variant =>
  addPolyline(
    v,
    rectangleCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }).map((point) => ({ point })),
    true,
    { thickness, kind: 'bearing', alignment: 'right', height: 2700 },
  );
const free = (type: string, id: string, x = 1000, y = 1000): EngPoint => ({ ...makePoint(type, { x, y }, 0, null, 900, false), id });
const frame = (id: string, list: SocketModule[]): EngPoint => {
  const p = free('switch1', id);
  return { ...p, ...withSockets(p, list) };
};
const shares = (v: Variant, sw = 'S') => v.points.L.control!.filter((c) => c.switchId === sw).map((c) => [c.key, c.lamps]);

describe('лампы одного светильника — разными клавишами', () => {
  const base = () => linkLights(addPoints(room(), [free('switch2', 'S'), free('lightPendant', 'L'), free('lightSpot', 'P')]), 'S', ['L', 'P'], 1);
  const split = () => splitLight(setLamps(base(), 'L', 5), 'S', 'L', 2);

  it('светильник с клавиши 1 предлагается клавише 2, точечный (одна лампа) — нет', () => {
    const v = base();
    expect(targetsNear(v, v.points.S, 2).map((x) => x.p.id)).toEqual(['L']);
    expect(targetsNear(v, v.points.S, 1)).toEqual([]);
  });
  it('5 ламп — 3 и 2; на клавише меняется число, остальные — на другой', () => {
    const v = split();
    expect(shares(v)).toEqual([
      [1, 3],
      [2, 2],
    ]);
    expect(shares(setLampShare(v, 'L', 'S', 2, 4))).toEqual([
      [1, 1],
      [2, 4],
    ]);
    // последняя лампа клавиши не отбирается
    expect(shares(setLampShare(v, 'L', 'S', 2, 9))).toEqual([
      [1, 1],
      [2, 4],
    ]);
    expect(shares(setLamps(v, 'L', 8))).toEqual([
      [1, 4],
      [2, 4],
    ]);
    expect(
      lightsOf(v, 'S')
        .map((p) => p.id)
        .sort(),
    ).toEqual(['L', 'P']);
    expect(lightLinkIssues(v)).toEqual([]);
  });
  it('подпись клавиши — сколько ламп; со своей подписью — тоже', () => {
    const v = split();
    expect(keyText(v, v.points.S, 2)).toBe('Подвесной светильник, 2 лампы из 5');
    const own = updatePoints(v, ['S'], { keyLabels: { 2: 'Свет в спальне' } });
    expect(keyLines(own, own.points.S)[1]).toBe('2 — Свет в спальне, 2 лампы');
  });
  it('клавишу отвязали, перенесли или убрали — одна клавиша снова включает весь светильник', () => {
    const v = split();
    expect(shares(unlinkLight(v, 'L', 'S', 1))).toEqual([[2, undefined]]);
    expect(shares(moveKey(v, 'L', 'S', 1, 2))).toEqual([[2, undefined]]);
    const one = updatePoints(v, ['S'], { type: 'switch1' });
    expect(shares(cleanLightLinks(one))).toEqual([[1, undefined]]);
    expect(shares(followKeys(one, 'S', v.points.S, [0]))).toEqual([[1, undefined]]);
  });
  it('три клавиши: убрали одну — её лампы не теряются', () => {
    let v = addPoints(room(), [frame('S', ['switch2', 'switch1']), free('lightPendant', 'L')]);
    v = splitLight(splitLight(setLamps(linkLights(v, 'S', ['L'], 1), 'L', 6), 'S', 'L', 2), 'S', 'L', 3);
    expect(shares(v).map((x) => x[1])).toEqual([2, 2, 2]);
    expect(shares(unlinkLight(v, 'L', 'S', 3)).reduce((s, x) => s + x[1]!, 0)).toBe(6);
  });
});

describe('мастер-выключатель', () => {
  const v = addPoints(room(), [free('switchMaster', 'M'), free('switch1', 'S'), free('lightPendant', 'L'), free('lightSpot', 'P'), free('fan', 'F')]);
  it('гасит весь свет без привязок, исключённый — нет', () => {
    expect(
      masterLights(v, v.points.M)
        .map((p) => p.id)
        .sort(),
    ).toEqual(['L', 'P']);
    expect(masterLights(v, { ...v.points.M, masterSkip: ['P'] }).map((p) => p.id)).toEqual(['L']);
    expect(keyLines(v, v.points.M)).toEqual(['Весь свет']);
  });
  it('не считается обычным выключателем светильника', () => {
    expect(linkLights(v, 'M', ['L'], 1)).toBe(v);
    expect(lightLinkIssues(linkLights(v, 'S', ['L'], 1)).map((x) => x.ids[0])).toEqual(['P']);
  });
  it('в общей рамке — своя клавиша; гнездо сделали мастером — свет от него отвязан', () => {
    const f = frame('S', ['switch1', 'switch1']);
    const a = linkLights(addPoints(room(), [f, free('lightPendant', 'L')]), 'S', ['L'], 2);
    const next = updatePoints(a, ['S'], withSockets(f, ['switch1', 'master']));
    expect(next.points.S.type).toBe('switchBlock');
    expect(followKeys(next, 'S', a.points.S, [0, 1]).points.L.control).toBeUndefined();
    expect(lampShare(a.points.L, 'S', 2)).toBeNull();
    expect(pointParts(pointType('switchMaster')!).length).toBeGreaterThan(1);
  });
});

describe('ванна: вода у короткой стороны', () => {
  const bath = (x: number) => {
    const f = { ...furnitureFromCatalog(catalogEntry('bath')!, { x, y: 0 }), id: 'B' };
    return addFurniture(room(), [{ ...f, x, y: f.depth / 2 }]);
  };
  const at = (v: Variant, key: string) => {
    const p = pointsOfItem(v, 'B').find((q) => q.serves!.key === key)!;
    return { p, ...pointPos(v, p) };
  };
  it('в углу — на стене у торца, по 75 мм от оси ванны', () => {
    const w = furnitureFromCatalog(catalogEntry('bath')!, { x: 0, y: 0 });
    const v = withFixturePoints(bath(w.width / 2), ['B']).variant;
    for (const [key, d] of [
      ['hot', 75],
      ['cold', -75],
    ] as const) {
      const q = at(v, key);
      expect(q.p.host).toBeTruthy();
      expect(q.x).toBeCloseTo(0, 0);
      expect(q.y).toBeCloseTo(w.depth / 2 + d, 0);
    }
  });
  it('у торца стены нет — за спинкой; прежние места предлагается обновить', () => {
    const v = withFixturePoints(bath(2200), ['B']).variant;
    expect(at(v, 'hot').y).toBeCloseTo(0, 0);
    expect(fixturesMoved(v, 'B')).toBe(false);
    const w = furnitureFromCatalog(catalogEntry('bath')!, { x: 0, y: 0 });
    const corner = { ...v, furniture: { B: { ...v.furniture.B, x: w.width / 2 } } };
    expect(fixturesMoved(corner, 'B')).toBe(true);
    expect(at(resetFixturePoints(corner, 'B'), 'cold').x).toBeCloseTo(0, 0);
  });
});

describe('шкаф счётчика в стене', () => {
  const box = (v: Variant, type = 'waterBox', extra: Partial<EngPoint> = {}): Variant => {
    const h = wallHostAt(v, { x: 2000, y: 0 }, 100)!;
    return addPoints(v, [{ ...makePoint(type, h.pos, 0, h.host, 1000, false), id: 'W', ...extra }]);
  };
  it('толстая стена — корпус целиком внутри, снаружи 10 мм рамки', () => {
    const v = syncRecess(box(room(200), 'waterBox', { recess: 0 }));
    expect(v.points.W.recess).toBe(120);
    const b = pointBody(v.points.W)!;
    expect([bodyFrom(b, true), bodyFrom(b, true) + b.d]).toEqual([-120, 10]);
    const ys = pointParts(pointType('waterBox')!, v.points.W).flatMap((q) => q.poly.map((k) => k.y));
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(-120);
  });
  it('тонкая — выступает на остаток; на стене — как раньше', () => {
    const v = syncRecess(box(room(100), 'waterBox', { recess: 0 }));
    expect(v.points.W.recess).toBe(80);
    const b = pointBody(v.points.W)!;
    expect(bodyFrom(b, true) + b.d).toBe(40);
    const on = box(room(100));
    expect(syncRecess(on)).toBe(on);
    expect(recessFor(on, on.points.W)).toBe(80);
  });
  it('стену сделали толще — глубина пересчиталась сама', () => {
    const project = createProject();
    loadProject(project);
    commitVariant('шкаф', box(room(100, getActiveVariant(project)), 'waterBox', { recess: 0 }));
    const cur = () => getActiveVariant(useEditor.getState().project);
    expect(cur().points.W.recess).toBe(80);
    const w = cur().walls[cur().points.W.host!.wallId];
    commitVariant('толщина', { ...cur(), walls: { ...cur().walls, [w.id]: { ...w, thickness: 250 } } });
    expect(cur().points.W.recess).toBe(120);
  });
});

describe('меню: раскрыли группу — заголовок остался под курсором', () => {
  const view = { top: 100, bottom: 700 };
  it('прежняя группа закрылась выше — список прокручен на столько же', () => expect(keepShift(500, 200, 400, view)).toBe(-300));
  it('содержимое ниже края — подтянуто, заголовок не выше края', () => {
    expect(keepShift(600, 600, 900, view)).toBe(200);
    expect(keepShift(600, 600, 2000, view)).toBe(500);
  });
  it('закрыли прилипший сверху заголовок — группа снова видна', () => expect(keepShift(-300, -300, -264, view)).toBe(-400));
});
