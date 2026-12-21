// ТЗ 04, этап B: установочные данные техники, статус в нише, холодильник с двумя дверями, колонна машин.
import { describe, expect, it } from 'vitest';
import { cabinetProblems } from '../geometry/furniture/cabinetChecks';
import { placeItem } from '../tools/furniturePlace';
import { checkFit, installSpecOf, type ApplianceInstallSpec } from './appliance';
import { fridgeFrontIssues, fridgeFrontsPlan } from './applianceFronts';
import { catalogEntry } from './catalog';
import { cabinetOf, newNiche } from './cabinet';
import { syncCabinet } from './cabinetStack';
import { createVariant } from './factory';
import { addFurniture, furnitureFromCatalog } from './items';
import { cabinetNiches, hostNiche, nicheFit } from './niches';
import type { FurnitureItem } from './types';

const put = (type: string, x = 1000, y = 300) => furnitureFromCatalog(catalogEntry(type)!, { x, y });
const opts = { snap: true, limits: true, tol: 30, alignTol: 20, release: 60 };
const hostIn = (cab: FurnitureItem, a: FurnitureItem) => {
  const v = addFurniture(createVariant(), [cab]);
  return placeItem(v, { ...a, x: cab.x, y: cab.y }, new Set(), opts).item;
};

describe('данные техники и проверка ниши', () => {
  it('пример редактора: духовка в пенале — «помещается по габаритам, монтаж не подтверждён», не зелёный', () => {
    const pen = put('kitchenTallOven');
    const oven = hostIn(pen, put('oven'));
    expect(oven.host).toBeDefined();
    const g = cabinetNiches(pen, cabinetOf(pen)!)[0];
    const r = nicheFit(oven, g)!;
    expect(r.status).toBe('warning-unverified');
    expect(r.unverified.join(' ')).toMatch(/пример редактора/);
    expect(r.unverified.join(' ')).toMatch(/вентиляция не задана/);
  });

  it('прибор выше ниши: точная нехватка в мм, в нишу не ставится, в ⚠ — критично', () => {
    const pen = put('kitchenTallOven');
    const g = cabinetNiches(pen, cabinetOf(pen)!)[0]; // ниша 600
    const tall = { ...put('oven'), height: 700 };
    const r = nicheFit(tall, g)!;
    expect(r.status).toBe('invalid');
    expect(r.problems[0]).toMatchObject({ mm: 90 }); // нужно 690 (пример: габарит − 10), ниша 600
    expect(r.problems[0].text).toMatch(/не хватает 90 мм по высоте/);
    expect(hostIn(pen, tall).host).toBeUndefined();
    const placed = { ...tall, host: { cabinetId: pen.id, sectionId: g.section.id, nicheId: g.niche.id } };
    const msg = cabinetProblems(pen, [placed]).find((p) => p.key === `cab-host-${placed.id}`)!;
    expect(msg.level).toBe('critical');
    expect(msg.message).toMatch(/не хватает 90 мм по высоте/);
  });

  it('свои данные из инструкции: ниша, вентиляция — зелёный; ниша шире допустимой — нельзя', () => {
    const s: ApplianceInstallSpec = {
      applianceId: 'a1',
      category: 'oven',
      installation: 'built-in',
      evidence: 'verified-manual',
      manufacturer: 'Пример',
      model: 'X1',
      nicheMin: { width: 560, height: 590, depth: 550 },
      ventilation: { route: 'сзади, щель 50 мм' },
    };
    const body = { width: 595, height: 595, depth: 548 };
    const box = { kind: 'oven' as const, covered: false, width: 568, height: 600, depth: 560 };
    expect(checkFit(s, body, box).status).toBe('valid');
    const r = checkFit({ ...s, nicheMax: { width: 565 } }, body, box);
    expect(r.status).toBe('invalid');
    expect(r.problems[0].text).toMatch(/больше допустимой на 3 мм по ширине/);
  });

  it('не задано — не ноль: без ниши и зазоров сравнение по габариту и предупреждение', () => {
    const s: ApplianceInstallSpec = { applianceId: 'a2', category: 'washer', installation: 'freestanding', evidence: 'user-supplied' };
    const r = checkFit(s, { width: 600, height: 850, depth: 550 }, { kind: 'washer', covered: true, width: 600, height: 850, depth: 560 });
    expect(r.status).toBe('warning-unverified');
    expect(r.need).toBeNull();
    expect(r.unverified.join(' ')).toMatch(/требуемая ниша не задана/);
    expect(r.unverified.join(' ')).toMatch(/зазоры не заданы: сверху, сзади/);
  });
});

describe('холодильники и посудомойки', () => {
  it('отдельностоящий холодильник не встаёт в нишу встроенного (за фасад), в обрамление — с непроверенными зазорами', () => {
    const cab = put('fridgeBuiltIn');
    const free = { ...put('fridge'), width: 560, depth: 550, height: 1700 };
    const g = cabinetNiches(cab, cabinetOf(cab)!)[0];
    const r = nicheFit(free, g)!;
    expect(r.status).toBe('invalid');
    expect(r.problems.map((p) => p.text).join(' ')).toMatch(/мебельным фасадом/);
    // обрамление: открытая ниша fridgeFree
    const c = cabinetOf(cab)!;
    const frame = { ...c, sections: [{ ...c.sections[0], niches: [newNiche('fridgeFree', 0, 1780)] }] };
    const g2 = cabinetNiches(cab, frame)[0];
    const r2 = nicheFit(free, g2)!;
    expect(r2.status).toBe('warning-unverified');
    expect(r2.unverified.join(' ')).toMatch(/зазоры не заданы: слева, справа, сверху, сзади/);
    expect(r2.unverified.join(' ')).toMatch(/вентиляция не задана/);
  });

  it('посудомойка: отдельностоящую нельзя под фасад; без крепления фасада — нельзя закрыть дверью шкафа', () => {
    const box = { kind: 'dishwasher' as const, covered: true, width: 600, height: 820, depth: 560 };
    const body = { width: 598, height: 815, depth: 550 };
    const free = installSpecOf(put('dishwasher'))!;
    expect(checkFit(free, body, box).status).toBe('invalid');
    const noFront: ApplianceInstallSpec = { applianceId: 'd', category: 'dishwasher', installation: 'built-in', evidence: 'user-supplied', nicheMin: { width: 600, height: 815, depth: 550 }, door: { frontMount: 'none' } };
    expect(checkFit(noFront, body, box).problems.map((p) => p.text).join(' ')).toMatch(/нет крепления мебельного фасада/);
    const ok = { ...noFront, door: { frontMount: 'door-on-door' as const } };
    expect(checkFit(ok, body, box).status).toBe('valid');
    const semi = { ...ok, installation: 'semi' as const };
    expect(checkFit(semi, body, box).unverified.join(' ')).toMatch(/частично встраиваемый/);
  });

  it('встроенный холодильник с двумя дверями: «Фасады по дверям прибора» — граница совпала, антресоль отдельно, сторона по петлям', () => {
    const cab = put('fridgeBuiltIn');
    const fr = { ...put('fridgeUnitBuiltIn'), install: { applianceId: 'f1', category: 'fridge-freezer', installation: 'built-in', evidence: 'user-supplied', nicheMin: { width: 560, height: 1775, depth: 550 }, door: { layout: 'top-bottom', split: 700, hinge: 'right', frontMount: 'sliding-rail' } } as ApplianceInstallSpec };
    const a = hostIn(cab, fr);
    expect(a.host).toBeDefined();
    let v = addFurniture(addFurniture(createVariant(), [cab]), [a]);
    const hn = hostNiche(v, a)!;
    const c = cabinetOf(cab)!;
    const before = fridgeFrontIssues(cab, syncCabinet(cab, c), hn.g, a).map((x) => x.key);
    expect(before).toEqual(expect.arrayContaining(['hinge', 'split']));
    let n = 0;
    const plan = fridgeFrontsPlan(cab, c, hn.g, a, () => `n${n++}`);
    expect(typeof plan).not.toBe('string');
    const next = syncCabinet(cab, plan as never);
    const zones = next.sections[0].zones!;
    expect(zones.map((z) => z.kind)).toEqual(['door', 'door', 'door']);
    expect(zones[0]).toMatchObject({ lock: true, opening: 'right', nicheId: hn.g.niche.id });
    expect(zones[1]).toMatchObject({ lock: true, opening: 'right' });
    expect(zones[2].height).toBeNull(); // антресоль — своя, «авто»
    const g2 = cabinetNiches(cab, next)[0];
    expect(g2.niche.bottom).toBeCloseTo(hn.g.niche.bottom);
    expect(fridgeFrontIssues(cab, next, g2, a)).toEqual([]);
    v = addFurniture(createVariant(), [{ ...cab, cabinet: next }]);
    void v;
  });
});

describe('колонна стиральной и сушильной', () => {
  it('без подтверждения паспорта колонна не «разрешена»', () => {
    const cab = put('kitchenTall');
    const c = cabinetOf(cab)!;
    const n1 = newNiche('washer', 0, 850);
    const n2 = newNiche('washer', 860, 850);
    const spec = { ...c, sections: [{ ...c.sections[0], shelves: [], niches: [n1, n2] }] };
    const big = { ...cab, height: 2100, cabinet: spec };
    const w = { ...put('washer'), host: { cabinetId: big.id, sectionId: spec.sections[0].id, nicheId: n1.id } };
    const d = { ...put('dryer'), host: { cabinetId: big.id, sectionId: spec.sections[0].id, nicheId: n2.id } };
    const p = cabinetProblems(big, [w, d]).find((x) => x.key.startsWith('cab-stack'));
    expect(p?.message).toMatch(/Требуется проверить совместимость комплекта и монтажных креплений/);
    const ok = (a: FurnitureItem): FurnitureItem => ({ ...a, install: { ...installSpecOf(a)!, evidence: 'verified-manual', stack: { allowed: true, kit: 'K-1' } } });
    expect(cabinetProblems(big, [ok(w), ok(d)]).some((x) => x.key.startsWith('cab-stack'))).toBe(false);
  });
});
