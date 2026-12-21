// 13.12.2026, часть 2 замечаний: одна плитка на тип, шторки и ограждения, раковины как мойки (на тумбе), унитазы с проверками,
// техника сверху (на тумбе, столешнице) и розетка в 1,5 м.
import { beforeEach, describe, expect, it } from 'vitest';
import { catalogEntry } from '../model/catalog';
import { createProject, getActiveVariant } from '../model/factory';
import { addFurniture, furnitureFromCatalog, manualFromCatalog } from '../model/items';
import { addPolyline, rectangleCorners, type WallProps } from '../model/ops';
import { addPoints, makePoint } from '../model/eng';
import { getWarnings } from '../geometry/derived';
import { paramGeom } from '../geometry/families';
import { mountSnap, syncMounted } from '../geometry/furniture/fixtureMount';
import { gadgetIssues } from '../geometry/furniture/gadgetChecks';
import { gridTiles, groupConfigs } from '../ui/furniture/pageModel';
import { commitVariant, loadProject, useEditor } from '../store/editor';
import type { FurnitureItem, Variant } from '../model/types';
import { countertopForItems } from './countertopActions';
import { BASIN_RIM, vanityFor } from './bathActions';

const props: WallProps = { thickness: 100, kind: 'partition', alignment: 'left', height: 2700 };
const v = () => getActiveVariant(useEditor.getState().project);
const at = (type: string, x: number, y: number, rot = 0) => furnitureFromCatalog(catalogEntry(type)!, { x, y }, rot);
const withCfg = (f: FurnitureItem, config: string): FurnitureItem => ({ ...f, param: { family: f.param?.family ?? catalogEntry(f.type)!.param!.family, config, v: {} } });
const rule = { comfort: 800, min: 600 };

beforeEach(() => {
  loadProject(createProject());
  commitVariant('Комната', addPolyline(v(), rectangleCorners({ x: 0, y: 0 }, { x: 3600, y: 2800 }).map((point) => ({ point })), true, props));
});

describe('каталог: одна плитка на тип', () => {
  it('столы одного типа — одна плитка; формы — в «Готовых»', () => {
    const tiles = gridTiles(['table', 'tableRound', 'table.oval', 'table.square', 'desk', 'table.corner']);
    expect(tiles.map((t) => t.name)).toEqual(['Обеденный стол', 'Письменный стол']);
    const coffee = groupConfigs(catalogEntry('coffeeTable')!);
    expect(coffee).toContain('coffeeRound');
    expect(coffee).not.toContain('desk');
  });
  it('телевизоры — одна плитка со всеми диагоналями', () => {
    expect(groupConfigs(catalogEntry('tech.tv')!)).toEqual(expect.arrayContaining(['tv32', 'tv55', 'tv75wall']));
    expect(groupConfigs(catalogEntry('tech.tv')!)).not.toContain('soundbar');
  });
});

describe('шторки и ограждения', () => {
  it('распашная шторка на ванну — зона открывания; ткань — без зоны', () => {
    expect(paramGeom(withCfg(at('screen.bath', 1000, 1000), 'bathSwing'))!.motion.length).toBe(1);
    expect(paramGeom(at('screen.curtain', 1000, 1000))!.motion.length).toBe(0);
  });
});

describe('раковина на тумбе', () => {
  it('мебельная раковина садится на тумбу во всю ширину и едет с ней', () => {
    const vanity = { ...at('vanity', 1000, 230), width: 800, depth: 460, height: 830 };
    const basin = withCfg(at('basin.overlay', 1000, 250), 'vanity60');
    const vv = addFurniture(v(), [vanity]);
    const m = mountSnap(vv, basin)!;
    expect(m.item.mountOn).toBe(vanity.id);
    expect(m.item.width).toBe(800);
    expect(m.item.elevation).toBe(830 - (m.item.height - 20));
    let w: Variant = addFurniture(vv, [m.item]);
    w = { ...w, furniture: { ...w.furniture, [vanity.id]: { ...w.furniture[vanity.id], x: 1500 } } };
    expect(syncMounted(w).furniture[basin.id].x).toBeCloseTo(1500, 0);
  });
  it('тумба под раковину по монтажу: мебельная — та же ширина, накладная — шире; верх на 850', () => {
    const b = withCfg({ ...at('basin.overlay', 0, 0), width: 600, depth: 460, height: 180 }, 'vanity60');
    expect(vanityFor(b)).toEqual({ width: 600, depth: 460, height: BASIN_RIM - 20 });
    const o = { ...at('basin.overlay', 0, 0), width: 500, depth: 400, height: 150 };
    expect(vanityFor(o)!.width).toBe(700);
  });
});

describe('унитаз', () => {
  it('ось ближе 400 мм к стене — замечание; перед ним меньше 600 — критично', () => {
    const wc = at('toilet', 400, 425, 0); // спинкой к стене (грань y = 100), ось в 300 мм от стены (грань x = 100)
    const chest = at('chest', 400, 425 + 325 + 400 + 200, 180); // комод в 400 мм перед унитазом
    commitVariant('Унитаз', addFurniture(v(), [wc, chest]));
    const ws = getWarnings(v(), rule);
    expect(ws.find((w) => w.key === `toilet-${wc.id}-left`)?.level).toBe('note');
    expect(ws.find((w) => w.key === `toilet-${wc.id}-front`)?.level).toBe('critical');
  });
});

describe('техника сверху', () => {
  it('чайник на столешнице — едет вместе с ней; телевизор — на тумбе', () => {
    const b1 = manualFromCatalog(catalogEntry('kitchen-base')!, { x: 400, y: 350 }, 0);
    commitVariant('Шкаф', addFurniture(v(), [b1]));
    countertopForItems([b1.id]);
    const ct = Object.values(v().countertops)[0];
    const kettle = at('tech.kettle', 400, 300);
    const m = mountSnap(v(), kettle)!;
    expect(m.item.mountOn).toBe(ct.id);
    expect(m.item.elevation).toBe(Math.round(ct.elevation + ct.thickness));
    let w = addFurniture(v(), [m.item]);
    w = { ...w, countertops: { ...w.countertops, [ct.id]: { ...ct, points: ct.points.map((q) => ({ x: q.x + 300, y: q.y })) } } };
    expect(syncMounted(w).furniture[kettle.id].x).toBeCloseTo(700, 0);

    const stand = at('tvStand', 2000, 2500, 180);
    const tv = at('tech.tv', 2000, 2500);
    const vv = addFurniture(v(), [stand]);
    const t = mountSnap(vv, tv)!;
    expect(t.item.mountOn).toBe(stand.id);
    expect(t.item.elevation).toBe(stand.elevation + stand.height);
    expect(t.item.rotation).toBe(180);
  });
  it('розетка в 1,5 м — замечание только при электрике на плане', () => {
    const tv = at('tech.purifier', 1800, 1400);
    let w = addFurniture(v(), [tv]);
    expect(gadgetIssues(w).filter((x) => x.key.startsWith('gadget-socket'))).toHaveLength(0);
    w = addPoints(w, [makePoint('socket', { x: 60, y: 300 }, 0, null, 300, false)]);
    expect(gadgetIssues(w).filter((x) => x.key === `gadget-socket-${tv.id}`)).toHaveLength(1);
    w = addPoints(w, [makePoint('socket', { x: 1800, y: 1900 }, 0, null, 300, false)]);
    expect(gadgetIssues(w).filter((x) => x.key === `gadget-socket-${tv.id}`)).toHaveLength(0);
  });
});
