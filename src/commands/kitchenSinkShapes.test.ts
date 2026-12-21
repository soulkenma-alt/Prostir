// ТЗ «Регрессии» §18: мойка в мастере — форма отдельно от чаш, режимы (конкретная / из разрешённых / авто), свои размеры
// у каждой разрешённой, монтаж «вровень со столешницей»; форма — в реальной геометрии (вырез, чаши, борт, уступ).
import { beforeEach, describe, expect, it } from 'vitest';
import { createProject, defaultLayers, DEFAULT_SETTINGS, getActiveVariant } from '../model/factory';
import { addPolyline, rectangleCorners, type WallProps } from '../model/ops';
import { cabinetOf } from '../model/cabinet';
import { sinkCabinetFor, type SinkOption } from '../model/sink';
import { AUTO_SINKS, choiceCombos, currentSinkOption, DEFAULT_NEEDS, legacySinkOptions, sinkChoiceOf, sinkOptionsOf, type KitchenNeeds } from '../geometry/kitchen/kitchenSmart';
import { sinkSolidParts, sinkIssues } from '../geometry/kitchen/sink';
import { buildScene } from '../geometry/solids';
import { commitVariant, loadProject, useEditor } from '../store/editor';
import { applyVariant, openKitchenWizard, proposeVariants, savedNeeds, setNeeds } from './kitchenWizardActions';

const props: WallProps = { thickness: 100, kind: 'partition', alignment: 'left', height: 2700 };
const v = () => getActiveVariant(useEditor.getState().project);
const items = () => Object.values(v().furniture);
const N = (p: Partial<KitchenNeeds>) => ({ ...DEFAULT_NEEDS, ...p }) as KitchenNeeds;

const build = (opt: SinkOption) => {
  setNeeds({ shape: 'straight', sink: 'buy', sinkMode: 'exact', sinkOptions: [opt] });
  proposeVariants();
  applyVariant(0);
  const sink = items().find((f) => f.type === 'kitchen-sink')!;
  const cut = Object.values(v().countertops).flatMap((c) => c.cutouts).find((c) => c.kind === 'sink')!;
  return { sink, spec: cabinetOf(sink)!.sink!, cut };
};

beforeEach(() => {
  loadProject(createProject());
  commitVariant('Комната', addPolyline(v(), rectangleCorners({ x: 0, y: 0 }, { x: 3600, y: 2800 }).map((point) => ({ point })), true, props));
  openKitchenWizard(null);
});

describe('мойка: модель настроек', () => {
  it('прежние ответы переносятся: id = вид чаш, чаша — у первой отмеченной, остальные типовые', () => {
    const l = legacySinkOptions(N({ sinkKinds: ['single', 'double'], sinkKind: 'double', sinkBowl: 340, sinkMount: 'undermount' }));
    expect(l.map((o) => o.id)).toEqual(['double', 'single']);
    expect(l[0]).toMatchObject({ kind: 'double', bowl: 340, mount: 'undermount', shape: 'rect' });
    expect(l[1].bowl).toBeUndefined();
    // угловая конфигурация — угловая форма
    expect(legacySinkOptions(N({ sinkKind: 'corner' }))[0].shape).toBe('corner');
  });

  it('режимы: конкретная — одна, авто — типовые, мойка уже стоит — ничего', () => {
    const two: SinkOption[] = [
      { id: 'a', shape: 'round', kind: 'single', mount: 'inset' },
      { id: 'b', shape: 'rect', kind: 'double', mount: 'undermount', width: 860, depth: 440 },
    ];
    expect(sinkOptionsOf(N({ sinkMode: 'exact', sinkOptions: two })).map((o) => o.id)).toEqual(['a']);
    expect(sinkOptionsOf(N({ sinkMode: 'allowed', sinkOptions: two }))).toHaveLength(2);
    expect(sinkOptionsOf(N({ sinkMode: 'auto', sinkOptions: two }))).toEqual(AUTO_SINKS);
    expect(sinkOptionsOf(N({ sink: 'have', sinkOptions: two }))).toEqual([]);
  });

  it('у каждой разрешённой — свои размеры: перебор берёт параметры своей мойки, а не первой', () => {
    const two: SinkOption[] = [
      { id: 'a', shape: 'rect', kind: 'single', mount: 'inset', bowl: 340 },
      { id: 'b', shape: 'rect', kind: 'double', mount: 'undermount', width: 860, depth: 440 },
    ];
    const n = N({ sinkMode: 'allowed', sinkOptions: two });
    const combos = choiceCombos(n);
    expect(combos.map((c) => c.patch.sinkPick)).toEqual(['a', 'b']);
    expect(sinkChoiceOf({ ...n, ...combos[1].patch })).toMatchObject({ kind: 'double', mount: 'undermount', width: 860, depth: 440 });
    expect(sinkChoiceOf({ ...n, ...combos[0].patch })).toMatchObject({ kind: 'single', bowl: 340 });
    expect(currentSinkOption({ ...n, sinkPick: 'нет такой' })?.id).toBe('a');
  });

  it('выбор мойки перебора не сохраняется в ответах кухни', () => {
    expect('sinkPick' in savedNeeds(N({ sinkPick: 'b' }))).toBe(false);
  });
});

describe('мойка: форма в реальной геометрии', () => {
  it('шкаф и вырез: круглая — круглый вырез, овальная — овальный, конкретная модель — вырез по её размерам', () => {
    expect(sinkCabinetFor({ kind: 'single', shape: 'round' }).cutShape).toBe('round');
    expect(sinkCabinetFor({ kind: 'single', shape: 'oval' }).cutShape).toBe('oval');
    expect(sinkCabinetFor({ kind: 'single', shape: 'trapezoid' }).cutShape).toBe('rect');
    const m = sinkCabinetFor({ kind: 'single', width: 580, depth: 500, mount: 'inset' });
    expect(m.cutout).toEqual({ width: 560, depth: 480 });
    expect(m.width).toBe(600);
    // крыло слева — вырез сдвинут в другую сторону
    expect(sinkCabinetFor({ kind: 'wing', wingSide: 'left' }).wingShift).toBe(-200);
  });

  it('овальная мойка из мастера: овальный вырез, чаша-кольцо в 3D, борт скруглён', () => {
    const { spec, cut, sink } = build({ id: 'o', shape: 'oval', kind: 'single', mount: 'inset' });
    expect(spec.shape).toBe('oval');
    expect(cut.shape).toBe('oval');
    const parts = sinkSolidParts(v(), sink, spec);
    expect(parts.some((p) => p.key === 'sink:bowl:0:wall')).toBe(true);
    expect(parts.find((p) => p.key === 'sink:rim')!.poly.length).toBeGreaterThan(4);
  });

  it('полторы чаши трапециевидная: две чаши разной ширины, борт — трапеция', () => {
    const { spec, sink } = build({ id: 't', shape: 'trapezoid', kind: 'one_and_half', mount: 'inset' });
    expect(spec.preset).toBe('one_and_half');
    const parts = sinkSolidParts(v(), sink, spec);
    const bottoms = parts.filter((p) => /:bottom$/.test(p.key)).map((p) => Math.max(...p.poly.map((q) => q.x)) - Math.min(...p.poly.map((q) => q.x)));
    expect(bottoms).toHaveLength(2);
    expect(Math.abs(bottoms[0] - bottoms[1])).toBeGreaterThan(50);
    const rim = parts.find((p) => p.key === 'sink:rim')!.poly;
    expect(rim).toHaveLength(4);
    const front = rim.filter((q) => q.y > 0).map((q) => q.x);
    const back = rim.filter((q) => q.y < 0).map((q) => q.x);
    expect(Math.max(...front) - Math.min(...front)).toBeLessThan(Math.max(...back) - Math.min(...back));
  });

  it('крыло слева: крыло над соседним шкафом, чаша — над своим, «выходит за шкаф» нет', () => {
    const { spec, sink } = build({ id: 'w', shape: 'rect', kind: 'wing', wingSide: 'left', mount: 'inset' });
    const bowl = sinkSolidParts(v(), sink, spec).find((p) => p.key === 'sink:bowl:0:bottom')!;
    const xs = bowl.poly.map((q) => q.x);
    expect(Math.min(...xs)).toBeGreaterThan(-sink.width / 2);
    expect(Math.max(...xs)).toBeLessThan(sink.width / 2);
    expect(sinkIssues(v(), sink).some((i) => i.key === 'outside')).toBe(false);
  });

  it('вровень со столешницей: вырез «flush», столешница с уступом под борт, борт не выше столешницы', () => {
    const { spec, cut, sink } = build({ id: 'f', shape: 'rect', kind: 'single', mount: 'flush' });
    expect(spec.mount).toBe('flush');
    expect(cut.mount).toBe('flush');
    const ct = Object.values(v().countertops)[0];
    const slabs = buildScene(v(), DEFAULT_SETTINGS, { layers: defaultLayers() }).prisms.filter((p) => p.kind === 'countertop' && p.pick?.kind === 'countertop' && p.polygon === ct.points);
    expect(slabs).toHaveLength(2);
    const rim = sinkSolidParts(v(), sink, spec).find((p) => p.key === 'sink:rim')!;
    expect(sink.elevation + rim.z1).toBeLessThanOrEqual(ct.elevation + ct.thickness);
  });
});
