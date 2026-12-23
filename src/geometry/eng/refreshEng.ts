// Проект прежней версии: приборы, поставленные по старым правилам, — по нынешним (22.12.2026). Один раз при открытии (формат 7 → 8);
// то, что человек двигал сам (`serves.own`, `heightAuto: false`), не трогаем.
import { catalogEntry } from '../../model/catalog';
import { pointBox } from '../../model/pointSize';
import { recessedByDefault, syncRecess } from '../../model/recess';
import type { EngPoint, Id, Variant } from '../../model/types';
import { cookerIssues } from './cooker';
import { fixtureNeeds, movedFromCooker, resetFixturePoints, withFixturePoints } from './fixturePoints';

/** Раньше 900 мм полотенцесушителя считались до середины: он висел на 500–1300. Теперь 900 — низ. */
const RAIL_WAS = 900;

/** Розетки, которые программа ставила прямо за плитой, — сбоку (формат 8 → 9); сдвинутые вручную остаются, о них скажет ⚠. */
export function refreshCookers(v: Variant): Variant {
  return cookerIssues(v).reduce((next, { f, p }) => (p.serves?.itemId === f.id && !p.serves.own ? (movedFromCooker(next, f.id, p.id) ?? next) : next), v);
}

/** Вода и слив машины, стоящей вплотную к стене, — из-за неё на видное место (формат 10 → 11); сдвинутые вручную остаются. */
export const refreshWashers = (v: Variant): Variant => Object.values(v.furniture).reduce((next, f) => (catalogEntry(f.type)?.symbol === 'washer' ? resetFixturePoints(next, f.id, true) : next), v);

export function refreshEng(v: Variant, addFixtures = true): Variant {
  const points: Record<Id, EngPoint> = { ...v.points };
  for (const p of Object.values(points)) {
    if (recessedByDefault(p.type) && p.host && p.recess === undefined) points[p.id] = { ...p, recess: 0 };
    if (p.type === 'towelRail' && p.height === RAIL_WAS && p.heightAuto !== false) points[p.id] = { ...p, height: RAIL_WAS - pointBox(p).lo };
  }
  let next = syncRecess({ ...v, points });
  for (const f of Object.values(v.furniture)) {
    if (f.type.startsWith('towelRail') && addFixtures) next = withFixturePoints(next, [f.id]).variant;
    // вода ванны — к короткой стороне
    else if (fixtureNeeds(f, next).some((n) => n.end !== undefined)) next = resetFixturePoints(next, f.id, true);
  }
  return next;
}
