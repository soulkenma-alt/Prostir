// ТЗ «Умная кухня», этап 5: 2D и 3D из одних данных — каждая деталь предмета в 3D лежит в его контуре на плане и в его высоте.
import { beforeEach, describe, expect, it } from 'vitest';
import { createProject, defaultLayers, defaultOpening, getActiveVariant, DEFAULT_SETTINGS } from '../model/factory';
import { addOpening } from '../model/items';
import { addPolyline, rectangleCorners, type WallProps } from '../model/ops';
import type { Variant } from '../model/types';
import { loadProject, commitVariant, useEditor } from '../store/editor';
import { applyVariant, openKitchenWizard, proposeVariants, setNeeds } from '../commands/kitchenWizardActions';
import { buildScene } from './solids';
import { createSurround } from '../commands/fridgeFitActions';
import { catalogEntry } from '../model/catalog';
import { addFurniture, furnitureFromCatalog } from '../model/items';
import { nicheSnap } from '../tools/furniturePlace';
import { furniturePieces } from './furniture/furnitureShape';
import { convexOverlap } from './furniture/furniture';
import { cutoutPolygon } from './kitchen/countertop';
import { pointInPolygon } from './polygon';
import { sinksOver } from "./kitchen/countertopLink";
import { isHob } from '../model/kitchenAppliance';

const props: WallProps = { thickness: 100, kind: 'partition', alignment: 'left', height: 2700 };
const v = () => getActiveVariant(useEditor.getState().project);
const wallAlong = (vv: Variant, horizontal: boolean, at: number) =>
  Object.values(vv.walls).find((w) => {
    const a = vv.nodes[w.startNodeId];
    const b = vv.nodes[w.endNodeId];
    return horizontal ? a.y === at && b.y === at : a.x === at && b.x === at;
  })!;

beforeEach(() => {
  loadProject(createProject());
  let r = addPolyline(v(), rectangleCorners({ x: 0, y: 0 }, { x: 3600, y: 2800 }).map((point) => ({ point })), true, props);
  r = addOpening(r, { ...defaultOpening('window'), wallId: wallAlong(r, true, 0).id, offset: 1800 }).variant;
  r = addOpening(r, { ...defaultOpening('window', false), balconyDoor: { side: 'start', width: 700, height: 2100 }, wallId: wallAlong(r, false, 3600).id, offset: 1400 }).variant;
  commitVariant('Комната', r);
});

/** Каждая деталь — в контуре и высоте своего предмета; детали разных предметов не врезаются друг в друга. */
function check(vv: Variant) {
  const sc = buildScene(vv, DEFAULT_SETTINGS, { layers: defaultLayers() });
  const bad: string[] = [];
  for (const f of Object.values(vv.furniture)) {
    const pcs = furniturePieces(f).flat();
    const xs = pcs.map((p) => p.x);
    const ys = pcs.map((p) => p.y);
    const box = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
    const mine = sc.prisms.filter((p) => p.pick?.kind === 'furniture' && p.pick.id === f.id && !(p.pick.part ?? '').includes('handle') && !(p.pick.part ?? '').startsWith('sink:'));
    if (!mine.length) bad.push(`${f.name}: нет в 3D`);
    for (const p of mine) {
      const out = p.polygon.some((q) => q.x < box.x0 - 3 || q.x > box.x1 + 3 || q.y < box.y0 - 3 || q.y > box.y1 + 3);
      const zout = p.z0 < f.elevation - 3 || p.z1 > f.elevation + f.height + 3;
      if (out || zout) bad.push(`${f.name} ${f.type} ${p.pick && 'part' in p.pick ? p.pick.part : ''} ${out ? 'план' : ''} ${zout ? `z ${p.z0}-${p.z1} vs ${f.elevation}-${f.elevation + f.height}` : ''}`);
    }
  }
  expect(bad).toEqual([]);
  // детали разных предметов в 3D не врезаются друг в друга (холодильник — в боковины обрамления, духовка — в полки пенала…)
  const parts = sc.prisms.filter((p) => p.pick?.kind === 'furniture' && !(p.pick.part ?? '').includes('handle') && !(p.pick.part ?? '').startsWith('sink:') && !(p.pick.part ?? '').includes(':niche:'));
  const hit: string[] = [];
  for (let i = 0; i < parts.length; i++)
    for (let j = i + 1; j < parts.length; j++) {
      const a = parts[i];
      const b = parts[j];
      const ia = (a.pick as { id: string }).id;
      const ib = (b.pick as { id: string }).id;
      if (ia === ib || Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0) <= 1) continue;
      // корпус варочной под стеклом проходит сквозь вырез столешницы и заходит под неё (≤ 10 мм) — в царги шкафа, над посудомойкой
      // (там нужна низкая модель и ножки посудомойки ниже — пояснение в варианте); глубже — ошибка
      const hobRail = (p: typeof a, q: typeof a) => isHob(vv.furniture[(p.pick as { id: string }).id]) && Math.min(p.z1, q.z1) - Math.max(p.z0, q.z0) <= 10;
      if (hobRail(a, b) || hobRail(b, a)) continue;
      if (convexOverlap(a.polygon, b.polygon, 1)) hit.push(`${vv.furniture[ia].name} [${(a.pick as { part?: string }).part ?? ''}] × ${vv.furniture[ib].name} [${(b.pick as { part?: string }).part ?? ''}]`);
    }
  expect(hit).toEqual([]);
}

describe('2D и 3D согласованы', () => {
  it('кухня с холодильником в обрамлении, пеналом с духовкой и СВЧ, посудомойкой', () => {
    openKitchenWizard(null);
    setNeeds({ fridge: 'have', fridgeKind: 'free', oven: 'have', ovenPlace: 'tall', microwave: 'have', microwavePlace: 'tall', dishwasher: 'have' });
    proposeVariants();
    applyVariant(0);
    // духовка и СВЧ — настоящие приборы в нишах пенала (мастер ставит их сам, ТЗ «Регрессии» §17)
    const tall = Object.values(v().furniture).find((f) => f.type === 'kitchenTallOven')!;
    for (const t of ['oven', 'microwaveBuiltIn']) {
      const a = Object.values(v().furniture).find((f) => f.type === t);
      expect(a?.host?.cabinetId, t).toBe(tall.id);
      // ниша занята — второй такой же прибор туда не встаёт
      const raw = furnitureFromCatalog(catalogEntry(t)!, { x: tall.x, y: tall.y }, tall.rotation);
      expect(nicheSnap(v(), { ...raw, elevation: t === 'oven' ? 700 : 1500 }), t).toBeNull();
    }
    const vv = v();
    // духовка, СВЧ, холодильник (в обрамлении по умолчанию) и посудомойка — в модуле под неё (ТЗ 29.11.2026, п. 39)
    expect(Object.values(vv.furniture).filter((f) => f.host).length).toBe(4);
    const fr = Object.values(vv.furniture).find((f) => f.type === "fridge")!;
    const sur = vv.furniture[fr.host!.cabinetId];
    expect(sur.type).toBe("tall.fridge.freestanding");
    // обрамление шире холодильника на зазоры и боковины, холодильник по центру
    expect(sur.width).toBeGreaterThan(fr.width + 50);
    expect(Math.hypot(fr.x - sur.x, fr.y - sur.y)).toBeLessThan(fr.depth);
    // одиночная дверь рядом с обрамлением — петли с дальней стороны (дверь открывается от него)
    let near = 0;
    for (const f of Object.values(vv.furniture)) {
      const sec = f.cabinet?.sections.length === 1 ? f.cabinet.sections[0] : undefined;
      if (!sec || sec.front !== "doors" || sec.doors !== 1 || f.id === sur.id) continue;
      const side = (sur.x - f.x) * Math.cos((f.rotation * Math.PI) / 180) + (sur.y - f.y) * Math.sin((f.rotation * Math.PI) / 180);
      if (Math.abs(side) > (f.width + sur.width) / 2 + 5 || Math.hypot(sur.x - f.x, sur.y - f.y) > (f.width + sur.width) / 2 + 400) continue;
      near++;
      expect(sec.opening, f.name).toBe(side > 0 ? "left" : "right");
    }
    expect(near).toBeGreaterThan(0);
    check(vv);
  });

  it("холодильник «Открыто» — без обрамления", () => {
    openKitchenWizard(null);
    setNeeds({ fridge: "have", fridgeKind: "free", fridgeSurround: false });
    proposeVariants();
    applyVariant(0);
    const vv = v();
    const fr = Object.values(vv.furniture).find((f) => f.type === "fridge")!;
    expect(fr.host).toBeUndefined();
    expect(Object.values(vv.furniture).some((f) => f.type === "tall.fridge.freestanding")).toBe(false);
    check(vv);
  });

  it('холодильник в обрамлении: обрамление вокруг, без врезаний; дверь и балконная дверь — в проёме стены', () => {
    const fr = furnitureFromCatalog(catalogEntry('fridge')!, { x: 2400, y: 1400 }, 0);
    commitVariant('Холодильник', addFurniture(v(), [fr]));
    createSurround(fr.id);
    const vv = v();
    expect(vv.furniture[fr.id].host).toBeTruthy();
    check(vv);
    // проёмы: стекло, рама и полотно — в теле стены, в границах проёма
    const sc = buildScene(vv, DEFAULT_SETTINGS, { layers: defaultLayers() });
    for (const o of Object.values(vv.openings)) {
      const mine = sc.prisms.filter((p) => p.pick?.kind === 'opening' && p.pick.id === o.id);
      expect(mine.length).toBeGreaterThan(0);
      const top = Math.max(o.sill + o.height, o.balconyDoor?.height ?? 0);
      for (const p of mine) expect(p.z1).toBeLessThanOrEqual(top + 80); // + наличник над проёмом
    }
  });

  it("столешница при «Применить»: вырезы мойки и варочной, мойка шкафа связана с вырезом, в 3D — чаша, смеситель, стеклокерамика", () => {
    openKitchenWizard(null);
    setNeeds({ shape: "straight" });
    proposeVariants();
    applyVariant(0);
    const vv = v();
    const k = Object.values(vv.kitchens ?? {})[0];
    expect(k.countertops.length).toBeGreaterThan(0);
    const ct = vv.countertops[k.countertops[0]];
    const kinds = ct.cutouts.map((x) => x.kind).sort();
    expect(kinds).toEqual(["hob", "sink"]);
    expect(ct.source?.autoCuts).toHaveLength(2);
    const sinkCab = Object.values(vv.furniture).find((f) => f.type === "kitchen-sink")!;
    expect(sinkCab.cabinet?.sink?.link?.cutoutId).toBe(ct.cutouts.find((x) => x.kind === "sink")!.id);
    const sc = buildScene(vv, DEFAULT_SETTINGS, { layers: defaultLayers() });
    const top = ct.elevation + ct.thickness;
    const mine = sc.prisms.filter((q) => q.pick?.kind === "countertop" && q.pick.id === ct.id);
    // варочная — настоящий прибор над вырезом (стеклокерамика выреза под ним не рисуется — без мерцания)
    const hob = Object.values(vv.furniture).find((f) => isHob(f))!;
    expect(hob).toBeTruthy();
    expect(pointInPolygon({ x: hob.x, y: hob.y }, cutoutPolygon(ct, ct.cutouts.find((x) => x.kind === "hob")!))).toBe(true);
    expect(mine.some((q) => q.color === "#17191c" && q.z0 === top)).toBe(false);
    expect(sc.prisms.some((q) => q.pick?.kind === "furniture" && q.pick.id === hob.id && q.z1 > top)).toBe(true);
    expect(mine.some((q) => q.z1 === top + 280)).toBe(true); // смеситель
    expect(sc.prisms.some((q) => q.pick?.kind === "furniture" && q.pick.id === sinkCab.id && (q.pick.part ?? "").startsWith("sink:bowl"))).toBe(true);
    // пересборка без правок — та же столешница (id), материал сохраняется; правленая — остаётся как есть
    commitVariant("Материал", { ...vv, countertops: { ...vv.countertops, [ct.id]: { ...ct, material: "stone-white" } } });
    openKitchenWizard(k.id);
    setNeeds({ shape: "straight" });
    proposeVariants();
    applyVariant(0);
    const ct2 = v().countertops[ct.id];
    expect(ct2?.material).toBe("stone-white");
    expect(ct2.cutouts).toHaveLength(2);
    const moved = { ...ct2, cutouts: ct2.cutouts.map((x) => (x.kind === "hob" ? { ...x, along: x.along + 30 } : x)), source: { ...ct2.source!, autoCuts: ct2.source!.autoCuts!.filter((id) => ct2.cutouts.find((x) => x.id === id)!.kind !== "hob") } };
    commitVariant("Вырез", { ...v(), countertops: { ...v().countertops, [ct.id]: moved } });
    openKitchenWizard(Object.values(v().kitchens ?? {})[0].id);
    proposeVariants();
    applyVariant(0);
    // правленая столешница остаётся как есть; вырез мойки уходит, только если мойки над ним больше нет (её переставила сборка)
    const sinkCut = moved.cutouts.find((x) => x.kind === "sink")!;
    const stays = sinksOver(v(), v().countertops[ct.id], sinkCut.id).length > 0;
    expect(v().countertops[ct.id].cutouts).toEqual(stays ? moved.cutouts : moved.cutouts.filter((x) => x.kind !== "sink"));
  });

  it("угловой под мойку — круглый вырез у угла", () => {
    openKitchenWizard(null);
    setNeeds({ shape: "L", corner: "sink" });
    proposeVariants();
    const i = useEditor.getState().kitchenWizard!.results!.findIndex((c) => c.plan.cornerItems.some((f) => f.type === "base.corner.sink"));
    expect(i).toBeGreaterThanOrEqual(0);
    applyVariant(i);
    const vv = v();
    const ct = Object.values(vv.countertops ?? {}).find((c) => c.cutouts.some((x) => x.shape === "round"));
    expect(ct).toBeTruthy();
    const corner = Object.values(vv.furniture).find((f) => f.type === "base.corner.sink")!;
    const cut = ct!.cutouts.find((x) => x.shape === "round")!;
    const sc = buildScene(vv, DEFAULT_SETTINGS, { layers: defaultLayers() });
    // чаша рисуется сама (шкаф углового — без мойки-спецификации)
    expect(sc.prisms.some((q) => q.pick?.kind === "countertop" && q.pick.id === ct!.id && q.color === "#b9c0c8")).toBe(true);
    const poly = cutoutPolygon(ct!, cut);
    const c = { x: poly.reduce((q, p) => q + p.x, 0) / poly.length, y: poly.reduce((q, p) => q + p.y, 0) / poly.length };
    expect(furniturePieces(corner).some((pc) => pointInPolygon(c, pc))).toBe(true);
    expect(cut.width).toBe(450);
  });
});

describe('окна и столешница', () => {
  it('столешница под окном с подоконником ниже её верха — критично; выступ подоконника 0 — без замечания', async () => {
    const { getWarnings, passageRule } = await import('./derived');
    const { makeCountertop } = await import('./kitchen/countertop');
    const { addCountertop } = await import('../model/countertops');
    const vv = v();
    const win = Object.values(vv.openings).find((o) => o.kind === 'window' && !o.balconyDoor)!; // окно в стене y = 0, центр x = 1800
    const ct = { ...makeCountertop('ct1', [{ x: 1000, y: 50 }, { x: 2600, y: 50 }, { x: 2600, y: 650 }, { x: 1000, y: 650 }], 'Столешница'), elevation: 820, thickness: 38 };
    commitVariant('Столешница', addCountertop(vv, ct));
    const rule = passageRule(useEditor.getState().project.settings);
    const has = () => getWarnings(v(), rule, useEditor.getState().project.materials).some((x) => x.key === `sill-ct-ct1-${win.id}`);
    expect(has()).toBe(true);
    commitVariant('Подоконник', { ...v(), openings: { ...v().openings, [win.id]: { ...win, trim: { sillDepth: 0 } } } });
    expect(has()).toBe(false);
  });

  it('окно в 3D — с рамой, створками и ручками; дверь — с ручкой', () => {
    const vv = v();
    const sc = buildScene(vv, DEFAULT_SETTINGS, { layers: defaultLayers() });
    const win = Object.values(vv.openings).find((o) => o.kind === 'window' && !o.balconyDoor)!;
    const parts = sc.prisms.filter((p) => p.pick?.kind === 'opening' && p.pick.id === win.id);
    expect(parts.filter((p) => p.color === '#f4f5f7').length).toBeGreaterThanOrEqual(8); // рама 4 + створка 4
    expect(parts.some((p) => p.color === '#d9dbde')).toBe(true); // ручка
    // всё — в границах проёма по высоте
    for (const p of parts.filter((q) => q.kind !== 'wall' || q.color !== '#f1eee8')) {
      expect(p.z0).toBeGreaterThanOrEqual(win.sill - 1);
      expect(p.z1).toBeLessThanOrEqual(win.sill + win.height + 80);
    }
  });

  it("дверь — наличник сверху; «Открыть двери и окна» — полотно и створки поворачиваются в комнату", async () => {
    const { allTrimPieces } = await import("./walls/openingTrim");
    const vv0 = v();
    const door = addOpening(vv0, { ...defaultOpening("door"), wallId: wallAlong(vv0, false, 0).id, offset: 1400 });
    commitVariant("Дверь", door.variant);
    const vv = v();
    const d = Object.values(vv.openings).find((o) => o.kind === "door")!;
    expect(allTrimPieces(vv).some((t) => t.openingId === d.id && t.kind === "casing" && t.z0 === d.height)).toBe(true);
    const far = (opn: boolean, id: string, kind: string) => {
      const sc = buildScene(vv, DEFAULT_SETTINGS, { layers: defaultLayers(), openings: opn });
      // наибольшее удаление детали от оси стены x = 0 (дверь) / y = 0 (окно)
      return Math.max(...sc.prisms.filter((p) => p.pick?.kind === "opening" && p.pick.id === id && p.kind === kind).flatMap((p) => p.polygon.map((q) => (kind === "leaf" ? Math.abs(q.x) : Math.abs(q.y)))));
    };
    expect(far(false, d.id, "leaf")).toBeLessThan(150);
    expect(far(true, d.id, "leaf")).toBeGreaterThan(d.width - 100);
    const win = Object.values(vv.openings).find((o) => o.kind === "window" && !o.balconyDoor)!;
    expect(far(false, win.id, "glass")).toBeLessThan(150);
    expect(far(true, win.id, "glass")).toBeGreaterThan(300);
  });

  it("холодильник в 3D — корпус, две двери с ручками; «Открыть дверцы» — двери поворачиваются", () => {
    const fr = furnitureFromCatalog(catalogEntry("fridge")!, { x: 2400, y: 1400 }, 0);
    commitVariant("Холодильник", addFurniture(v(), [fr]));
    const parts = (deg: number) => buildScene(v(), DEFAULT_SETTINGS, { layers: defaultLayers(), open: { doorAngle: deg, drawers: 0, hideFronts: false } }).prisms.filter((p) => p.pick?.kind === "furniture" && p.pick.id === fr.id);
    const closed = parts(0);
    expect(closed.filter((p) => p.pick?.kind === "furniture" && p.pick.part === "fridge:door")).toHaveLength(2);
    expect(closed.filter((p) => p.pick?.kind === "furniture" && p.pick.part === "fridge:handle")).toHaveLength(2);
    const front = (ps: typeof closed) => Math.max(...ps.filter((p) => p.pick?.kind === "furniture" && p.pick.part === "fridge:door").flatMap((p) => p.polygon.map((q) => q.y)));
    expect(front(parts(90)) - front(closed)).toBeGreaterThan(fr.width - 100);
  });
});
