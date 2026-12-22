// ТЗ «Регрессии» §21–24: вытяжки (ориентир высоты, воздуховод, антресоль, «к варочной»), рабочие места и готовящие, горячая зона.
import { beforeEach, describe, expect, it } from 'vitest';
import { createProject, defaultOpening, getActiveVariant } from '../../model/factory';
import { addFurniture, addOpening, furnitureFromCatalog } from '../../model/items';
import { catalogEntry } from '../../model/catalog';
import { addPolyline, rectangleCorners, type WallProps } from '../../model/ops';
import { isHob, isHood } from '../../model/kitchenAppliance';
import type { Point, Variant } from '../../model/types';
import { activeProfile, commitVariant, loadProject, useEditor } from '../../store/editor';
import { applyVariant, openKitchenWizard, proposeVariants, setNeeds } from '../../commands/kitchenWizardActions';
import { moveHoodToHob } from '../../commands/kitchenApplianceActions';
import { designClearance } from './kitchenHood';
import { kitchenChecks } from './kitchenChecks';
import { hotZoneIssues, simultaneousPlaces, workEnv, type WorkZone } from './kitchenWork';
import { kitchenRooms, smartCandidates, workSurface } from './kitchenSmart';

const props: WallProps = { thickness: 100, kind: 'partition', alignment: 'left', height: 2700 };
const v = () => getActiveVariant(useEditor.getState().project);
const items = (vv: Variant) => Object.values(vv.furniture);
const wallAlong = (vv: Variant, pick: (a: Point, b: Point) => boolean) => Object.values(vv.walls).find((w) => pick(vv.nodes[w.startNodeId], vv.nodes[w.endNodeId]))!;

function room(w = 3600, h = 2800) {
  loadProject(createProject());
  commitVariant(
    'Комната',
    addPolyline(
      v(),
      rectangleCorners({ x: 0, y: 0 }, { x: w, y: h }).map((point) => ({ point })),
      true,
      props,
    ),
  );
}

function build(needs: Parameters<typeof setNeeds>[0]) {
  openKitchenWizard(null);
  setNeeds(needs);
  proposeVariants();
  const res = useEditor.getState().kitchenWizard!.results!;
  expect(res.length).toBeGreaterThan(0);
  applyVariant(0);
  return v();
}

describe('вытяжка (§21)', () => {
  beforeEach(() => room());

  it('ориентир высоты зависит от конструкции и нагрева', () => {
    expect(designClearance('chimney')).toBe(650);
    expect(designClearance('chimney', 'gas')).toBe(750);
    expect(designClearance('angled')).toBe(550);
  });

  it('отвод воздуха — воздуховод у вытяжки; рециркуляция — без него; своё расстояние — в требованиях', () => {
    const a = build({ shape: 'straight', hood: 'buy', hoodMode: 'exact', hoodKind: 'chimney', hoodAir: 'exhaust', hoodClearance: 700, upper: false });
    const hood = items(a).find((f) => isHood(f))!;
    const hob = items(a).find((f) => isHob(f))!;
    expect(hood.install?.duct).toBeTruthy();
    expect(Object.values(hood.install?.hoodMinClearance ?? {})).toContain(700);
    expect(Math.round(hood.elevation - (hob.elevation + hob.height))).toBeGreaterThanOrEqual(690);
    room();
    const b = build({ shape: 'straight', hood: 'buy', hoodMode: 'exact', hoodKind: 'chimney', hoodAir: 'recirc', upper: false });
    expect(items(b).find((f) => isHood(f))!.install?.duct).toBeFalsy();
  });

  it('вытяжка не над варочной — замечание с исправлением «к варочной»', () => {
    const a = build({ shape: 'straight', hood: 'buy', hoodMode: 'exact', hoodKind: 'chimney', upper: false });
    const hood = items(a).find((f) => isHood(f))!;
    const hob = items(a).find((f) => isHob(f))!;
    const moved = { ...a, furniture: { ...a.furniture, [hood.id]: { ...hood, x: hood.x + (hood.rotation % 180 === 0 ? 1200 : 0), y: hood.y + (hood.rotation % 180 === 0 ? 0 : 1200) } } };
    commitVariant('сдвиг', moved);
    const issue = kitchenChecks(v()).find((x) => x.code === 'HOOD_NOT_OVER_HOB');
    expect(issue?.fix?.kind).toBe('hoodToHob');
    moveHoodToHob(hood.id, hob.id);
    expect(kitchenChecks(v()).some((x) => x.code === 'HOOD_NOT_OVER_HOB')).toBe(false);
  });
});

describe('рабочие места (§22–23)', () => {
  it('место перед столешницей занято — участок не считается рабочим', () => {
    room();
    const n = { shape: 'straight' as const, microwave: 'no' as const };
    openKitchenWizard(null);
    setNeeds(n);
    const c = smartCandidates(v(), useEditor.getState().kitchenWizard!.needs, [], { profile: activeProfile() })[0];
    const r = kitchenRooms(v())[0];
    const free = workSurface(c.plan, { microwave: 'no', microwavePlace: 'upper' }, workEnv(v(), c.plan, r.contour));
    expect(free.zones).toBeGreaterThan(0);
    // стол вплотную перед лучшим участком
    const z = free.list!.filter((x) => !x.why).sort((a, b) => b.usableLength - a.usableLength)[0];
    const mid = z.standingPolygon.reduce((s, p) => ({ x: s.x + p.x / 4, y: s.y + p.y / 4 }), { x: 0, y: 0 });
    const table = { ...furnitureFromCatalog(catalogEntry('table')!, mid, 0), width: 400, depth: 400 };
    const vv = addFurniture(v(), [table]);
    const blocked = workSurface(c.plan, { microwave: 'no', microwavePlace: 'upper' }, workEnv(vv, c.plan, r.contour));
    expect(blocked.zones).toBe(free.zones - 1);
    expect(blocked.list!.some((x) => /мебель/.test(x.why ?? ''))).toBe(true);
    expect(blocked.usable).toBeLessThan(free.usable);
  });

  it('места у противоположных рядов в узком проходе пересекаются — одно место на двоих', () => {
    const sq = (x0: number, y0: number, x1: number, y1: number): Point[] => [
      { x: x0, y: y0 },
      { x: x1, y: y0 },
      { x: x1, y: y1 },
      { x: x0, y: y1 },
    ];
    const z = (id: string, stand: Point[]): WorkZone => ({
      id,
      arm: 0,
      t0: 0,
      t1: 1000,
      usableLength: 1000,
      usableDepth: 600,
      worktopPolygon: [],
      standingPolygon: stand,
      accessible: true,
      places: 1,
    });
    // проход 900: места (по 600) напротив друг друга налезают
    expect(simultaneousPlaces([z('a', sq(0, 600, 1000, 1200)), z('b', sq(0, 900, 1000, 1500))]).places).toBe(1);
    // проход 1200 — не налезают
    expect(simultaneousPlaces([z('a', sq(0, 600, 1000, 1200)), z('b', sq(0, 1200, 1000, 1800))]).places).toBe(2);
  });

  it('двое готовящих: варианты объясняют, сколько мест помещается', () => {
    room(2400, 2000);
    openKitchenWizard(null);
    setNeeds({ shape: 'straight', cooks: 2 });
    const all = smartCandidates(v(), useEditor.getState().kitchenWizard!.needs, [], { profile: activeProfile() });
    expect(all.length).toBeGreaterThan(0);
    for (const c of all) {
      const ok = c.pros.some((p) => /рабочих места, где можно работать одновременно/.test(p));
      const no = c.cons.some((p) => /^Одновременно работать могут/.test(p));
      expect(ok !== no, c.title).toBe(true);
      expect(ok).toBe((c.surface?.places ?? 0) >= 2);
    }
  });
});

describe('горячая зона: двери на других стенах и пути (§24)', () => {
  beforeEach(() => {
    room(3600, 2800);
    // дверь на короткой стене (x = 0), у угла с длинной стороной y = 0
    const vv = v();
    const w = wallAlong(vv, (a, b) => a.x === 0 && b.x === 0);
    const len = Math.abs(vv.nodes[w.endNodeId].y - vv.nodes[w.startNodeId].y);
    const startAtTop = vv.nodes[w.startNodeId].y === 0;
    commitVariant('Дверь', addOpening(vv, { ...defaultOpening('door'), wallId: w.id, offset: startAtTop ? 600 : len - 600 }).variant);
  });

  it('варочная у двери соседней стены — найдена', () => {
    const vv = v();
    const hob = { ...furnitureFromCatalog(catalogEntry('hobInduction')!, { x: 500, y: 300 }, 0), elevation: 850 };
    const r = kitchenRooms(vv)[0];
    const near = hotZoneIssues(vv, hob, r.contour, 400, new Set());
    expect(near.some((x) => x.what === 'дверь')).toBe(true);
    const far = hotZoneIssues(vv, { ...hob, x: 3000 }, r.contour, 400, new Set());
    expect(far.length).toBe(0);
  });

  it('«строго исключать» — нарушающие варианты помечены; обычная проверка — нет', () => {
    openKitchenWizard(null);
    setNeeds({ shape: 'straight', hotZone: 'strict', hotBuffer: 600 });
    const strict = smartCandidates(v(), useEditor.getState().kitchenWizard!.needs, [], { profile: activeProfile() });
    const hot = strict.filter((c) => c.cons.some((x) => x.startsWith('Варочная у входа')));
    for (const c of hot) expect(c.excluded).toBeTruthy();
    setNeeds({ hotZone: 'normal' });
    const normal = smartCandidates(v(), useEditor.getState().kitchenWizard!.needs, [], { profile: activeProfile() });
    expect(normal.every((c) => !c.excluded)).toBe(true);
  });
});
