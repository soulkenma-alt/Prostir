// Доработка мастера кухни (23.11): посудомойка под варочной, шкаф под мойку по выбранной мойке, антресоли до потолка.
import { beforeEach, describe, expect, it } from 'vitest';
import { createProject, getActiveVariant } from '../model/factory';
import { addPolyline, rectangleCorners, type WallProps } from '../model/ops';
import { cabinetOf, frameOf, sectionSpans } from '../model/cabinet';
import { cutoutPolygon } from '../geometry/kitchen/countertop';
import { sinkCabinetFor } from '../model/sink';
import { commitVariant, loadProject, useEditor } from '../store/editor';
import { applyVariant, openKitchenWizard, proposeVariants, setNeeds } from './kitchenWizardActions';

const props: WallProps = { thickness: 100, kind: 'partition', alignment: 'left', height: 2700 };
const v = () => getActiveVariant(useEditor.getState().project);
const wiz = () => useEditor.getState().kitchenWizard!;
const items = () => Object.values(v().furniture);

beforeEach(() => {
  loadProject(createProject());
  commitVariant('Комната', addPolyline(v(), rectangleCorners({ x: 0, y: 0 }, { x: 3600, y: 2800 }).map((point) => ({ point })), true, props));
  openKitchenWizard(null);
});

describe('шкаф под мойку по выбранной мойке', () => {
  it('ширина шкафа: чаши между боковинами, подстольная шире, две чаши — 800', () => {
    expect(sinkCabinetFor({ kind: 'single' }).width).toBe(600);
    expect(sinkCabinetFor({ kind: 'single', bowl: 340 }).width).toBe(450);
    expect(sinkCabinetFor({ kind: 'single', bowl: 400 }).width).toBe(500);
    expect(sinkCabinetFor({ kind: 'one_and_half' }).width).toBe(600);
    expect(sinkCabinetFor({ kind: 'double' }).width).toBe(800);
    expect(sinkCabinetFor({ kind: 'single', bowl: 450, mount: 'undermount' }).width).toBe(600);
    expect(sinkCabinetFor({ kind: 'single', bowl: 500, mount: 'undermount' }).width).toBe(800);
    expect(sinkCabinetFor({ kind: 'wing', bowl: 400 }).wingShift).toBe(200);
    expect(sinkCabinetFor({ kind: 'corner' }).width).toBe(0);
  });

  it('мойки ещё нет: две чаши подстольная — шкаф 900, в столешнице подстольный вырез', () => {
    setNeeds({ shape: 'straight', sink: 'buy', sinkKind: 'double', sinkBowl: 340, sinkMount: 'undermount' });
    proposeVariants();
    applyVariant(0);
    const sink = items().find((f) => f.type === 'kitchen-sink')!;
    expect(sink.width).toBe(900);
    expect(cabinetOf(sink)!.sink!.bowls).toBe(2);
    const cut = Object.values(v().countertops).flatMap((c) => c.cutouts).find((c) => c.kind === 'sink')!;
    expect(cut.mount).toBe('undermount');
    expect(cut.width).toBe(700);
  });

  it('мойка уже есть — шкаф по ширине из ответа', () => {
    setNeeds({ shape: 'straight', sink: 'have', sinkWidth: 500 });
    proposeVariants();
    applyVariant(0);
    expect(items().find((f) => f.type === 'kitchen-sink')!.width).toBe(500);
  });
});

describe('посудомойка под варочной', () => {
  it('под варочной — посудомойка с вырезом варочной над ней, духовка уходит в пенал', () => {
    setNeeds({ shape: 'straight', dishwasher: 'buy', dishwasherPlace: 'hob', oven: 'buy', ovenPlace: 'underHob' });
    proposeVariants();
    const c = wiz().results![0];
    expect(c.pros.some((p) => /Посудомойка под варочной/.test(p))).toBe(true);
    applyVariant(0);
    // п. 39: посудомойка — модуль под неё (он несёт вырез варочной) + встраиваемая машина в его нише
    const dw = items().find((f) => f.type === 'base.dishwasher')!;
    expect(dw.hobAbove).toBe(true);
    expect(items().some((f) => f.type === 'dishwasherBuiltIn' && f.host?.cabinetId === dw.id)).toBe(true);
    expect(items().some((f) => f.type === 'kitchen-appliance')).toBe(false);
    expect(items().some((f) => f.type === 'kitchenTallOven')).toBe(true);
    const cuts = Object.values(v().countertops).flatMap((ct) => ct.cutouts);
    expect(cuts.some((x) => x.kind === 'hob')).toBe(true);
  });
});

describe('антресоли до потолка', () => {
  it('над верхними и высокими — до потолка с зазором 10 мм', () => {
    setNeeds({ shape: 'straight', upper: true, mezzanine: true });
    proposeVariants();
    applyVariant(0);
    const mz = items().filter((f) => f.type === 'wall.mezzanine' || /^Антресоль/.test(f.name));
    expect(mz.length).toBeGreaterThan(0);
    for (const m of mz) expect(m.elevation + m.height).toBe(2690);
    const uppers = items().filter((f) => f.type === 'kitchenUpper');
    for (const u of uppers) expect(mz.some((m) => Math.hypot(m.x - u.x, m.y - u.y) < 1 && Math.abs(m.elevation - (u.elevation + u.height)) < 1)).toBe(true);
  });

  it('без галочки антресолей нет', () => {
    setNeeds({ shape: 'straight', upper: true });
    proposeVariants();
    applyVariant(0);
    expect(items().some((f) => f.type === 'wall.mezzanine')).toBe(false);
  });
});

describe('угловые под мойку: глухой угол и диагональный', () => {
  const cutOf = () => Object.values(v().countertops).flatMap((c) => c.cutouts).filter((c) => c.kind === 'sink');
  for (const [corner, type] of [
    ['blindSink', 'base.corner.blind.sink'],
    ['diagonalSink', 'base.corner.diagonal.sink'],
  ] as const) {
    it(`${corner}: угловой в кухне, мойки в ряду нет, вырез в столешнице`, () => {
      setNeeds({ shape: 'L', corner });
      proposeVariants();
      const res = wiz().results!;
      expect(res.length).toBeGreaterThan(0);
      applyVariant(0);
      const ci = items().find((f) => f.type === type);
      expect(ci).toBeTruthy();
      expect(items().some((f) => f.type === 'kitchen-sink')).toBe(false);
      expect(cutOf().length).toBe(1);
    });
  }

  it('глухой угол под мойку: вырез над дверной частью, не над глухой', () => {
    setNeeds({ shape: 'L', corner: 'blindSink' });
    proposeVariants();
    applyVariant(0);
    const f = items().find((x) => x.type === 'base.corner.blind.sink')!;
    const c = cabinetOf(f)!;
    expect(c.sections.some((s) => s.front === 'blind')).toBe(true);
    expect(c.sections.find((s) => s.front !== 'blind')!.front).toBe('doors');
    // центр выреза — над дверной частью (в осях предмета), а не над глухой
    const ct = Object.values(v().countertops).find((x) => x.cutouts.some((k) => k.kind === 'sink'))!;
    const poly = cutoutPolygon(ct, ct.cutouts.find((k) => k.kind === 'sink')!);
    const cx = poly.reduce((a, q) => a + q.x, 0) / poly.length;
    const cy = poly.reduce((a, q) => a + q.y, 0) / poly.length;
    const r = (-f.rotation * Math.PI) / 180;
    const lx = (cx - f.x) * Math.cos(r) - (cy - f.y) * Math.sin(r);
    const spans = sectionSpans(c, frameOf(f, c));
    const k = c.sections.findIndex((s) => s.front !== 'blind');
    expect(lx).toBeGreaterThan(spans[k].x0);
    expect(lx).toBeLessThan(spans[k].x1);
  });

  it('угловая мойка и «подобрать» — пробуются все угловые под мойку', () => {
    setNeeds({ shape: 'L', sink: 'buy', sinkKind: 'corner' });
    proposeVariants();
    const kinds = new Set(wiz().results!.flatMap((c) => c.plan.cornerItems.map((f) => f.type)));
    expect([...kinds].some((t) => /sink/.test(t))).toBe(true);
  });
});
