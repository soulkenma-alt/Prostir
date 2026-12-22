// ТЗ v2 §11: инженерия — 14 групп + «Счётчики и щиты», все точки каталога распределены, отопление — свой слой, старые проекты открываются.
import { describe, expect, it } from 'vitest';
import { POINT_CATALOG, pointType, systemLayer } from '../model/engCatalog';
import { createProject, defaultLayers, DEFAULT_SETTINGS, getActiveVariant, LAYER_IDS, LAYER_NAMES } from '../model/factory';
import { parseProjectText, serializeProject } from '../io/projectFile';
import { buildScene } from '../geometry/solids';
import type { EngPoint } from '../model/types';
import { ENG_GROUPS, ROUTE_SYSTEMS } from './EngTree';

describe('меню «Инженерия» по ТЗ v2', () => {
  it('14 групп в порядке ТЗ и «Счётчики и щиты» после щитка', () => {
    expect(ENG_GROUPS.map((g) => g.title)).toEqual([
      'Розетки',
      'Выключатели',
      'Освещение',
      'Выводы и щиток',
      'Счётчики и щиты',
      'Слаботочные',
      'Климат и вентиляция',
      'Отопление',
      'Водоснабжение',
      'Канализация',
      'Узлы и стояки',
      'Газ',
      'Трассы',
      'Тёплый пол',
      'Группы и цепи',
    ]);
  });

  it('каждая точка каталога — ровно в одной группе (ничего не потеряно)', () => {
    for (const p of POINT_CATALOG) {
      const hits = ENG_GROUPS.filter((g) => g.categories?.includes(p.category));
      expect(hits.length, `${p.type} (${p.category})`).toBe(1);
    }
  });

  it('новые позиции: радиатор, конвектор, терморегулятор отопления, вентканал, смеситель, ХВС под ПММ', () => {
    for (const t of ['radiator', 'convector', 'thermostatRad', 'ventDuct', 'mixer', 'coldDishwasher']) expect(pointType(t), t).toBeTruthy();
    expect(pointType('radiator')!.category).toBe('Отопление');
  });

  it('трассы: электрика, освещение, ХВС, ГВС, канализация', () => {
    const ids = ROUTE_SYSTEMS.map((r) => r.id);
    for (const s of ['power', 'light', 'cold', 'hot', 'drain']) expect(ids).toContain(s);
  });

  it('отопление — свой слой «Отопление», независимо от тёплого пола', () => {
    expect(systemLayer('heat')).toBe('radiators');
    expect(LAYER_IDS).toContain('radiators');
    expect(LAYER_NAMES.radiators).toBe('Отопление');
    expect(LAYER_NAMES.heating).toBe('Тёплый пол');
  });

  it('старый проект без слоя «Отопление» открывается со слоем по умолчанию', () => {
    const p = createProject();
    const raw = JSON.parse(serializeProject(p));
    delete raw.layers.radiators;
    const back = parseProjectText(JSON.stringify(raw));
    expect(back.layers.radiators).toEqual(defaultLayers().radiators);
  });

  it('радиатор в 3D — свой габарит (ширина × высота), низ — на высоте точки', () => {
    const p = createProject();
    const v = getActiveVariant(p);
    const pt: EngPoint = { id: 'r1', type: 'radiator', x: 1000, y: 1000, rotation: 0, host: null, height: 150, size: { width: 1000, height: 600 } };
    const sc = buildScene({ ...v, points: { r1: pt } }, DEFAULT_SETTINGS, { layers: defaultLayers() });
    // секции радиатора вместе — его габарит (у крайних по 4 мм зазора)
    const pr = sc.prisms.filter((x) => x.pick?.kind === 'points' && x.pick.id === 'r1');
    expect(Math.min(...pr.map((q) => q.z0))).toBe(150);
    expect(Math.max(...pr.map((q) => q.z1))).toBe(750);
    const xs = pr.flatMap((q) => q.polygon.map((k) => k.x));
    expect(Math.round(Math.max(...xs) - Math.min(...xs))).toBe(992);
    // слой скрыт — в 3D нет
    const hidden = buildScene({ ...v, points: { r1: pt } }, DEFAULT_SETTINGS, { layers: { ...defaultLayers(), radiators: { visible: false } } });
    expect(hidden.prisms.some((x) => x.pick?.kind === 'points')).toBe(false);
  });
});
