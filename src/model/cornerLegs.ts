// Плечи Г-образного углового модуля: длина плеча вдоль задней стены — ширина предмета, бокового — глубина предмета.
// Смена длины одного плеча не трогает другое: внутренний угол стен (задняя + боковая) остаётся на месте.
// Только данные — без React, Konva, three.
import { axes } from '../geometry/furniture/furniture';
import { cornerLegSections, type CabinetSpec } from './cabinet';
import { ensureZones } from './cabinetStack';
import type { FurnitureItem } from './types';

export type CornerLeg = 'back' | 'side';

/** Новые размеры и центр предмета при длине плеча value (угол стен на месте). */
export function cornerLegPatch(f: Pick<FurnitureItem, 'x' | 'y' | 'rotation' | 'width' | 'depth'>, c: CabinetSpec, leg: CornerLeg, value: number): Pick<FurnitureItem, 'x' | 'y'> & Partial<Pick<FurnitureItem, 'width' | 'depth'>> {
  const { ux, uy } = axes(f);
  if (leg === 'back') {
    // угол стен — у торца с боковой стеной: x = −W/2 (стена слева) или +W/2 (справа)
    const d = (value - f.width) / 2;
    const dx = c.corner?.side === 'right' ? -d : d;
    return { width: value, x: f.x + ux.x * dx, y: f.y + ux.y * dx };
  }
  // угол стен — у задней стены (y = −D/2)
  const dy = (value - f.depth) / 2;
  return { depth: value, x: f.x + uy.x * dy, y: f.y + uy.y * dy };
}

/** Где на плане внутренний угол стен у Г-образного модуля (для проверки «угол на месте»). */
export function cornerAnchor(f: Pick<FurnitureItem, 'x' | 'y' | 'rotation' | 'width' | 'depth'>, c: CabinetSpec): { x: number; y: number } {
  const { ux, uy } = axes(f);
  const lx = (c.corner?.side === 'right' ? 1 : -1) * (f.width / 2);
  const ly = -f.depth / 2;
  return { x: f.x + ux.x * lx + uy.x * ly, y: f.y + ux.y * lx + uy.y * ly };
}

// ───────────── петли дверей плеч (13.12.2026) ─────────────

/** Петли двери плеча (0 — вдоль задней стены, 1 — боковое): у торца (true) или у угла; нет зон / нет двери — у торца. */
export function cornerHingeAtEnd(c: CabinetSpec, leg: 0 | 1): boolean {
  const s = c.sections.length > 1 ? c.sections[leg] : c.sections[0];
  const door = s?.zones?.find((z) => z.kind === 'door');
  return (door?.opening ?? 'right') !== 'left';
}

/**
 * Петли одиночной двери плеча Г-углового: у торца или у угла. Плечи разделяются (`cornerLegSections`), плечо переводится в зоны;
 * двери у угла — уже не книжка, поэтому сразу «две отдельные». Не получилось — шкаф без изменений.
 */
export function withCornerHinge(f: Pick<FurnitureItem, 'width' | 'depth' | 'height'>, c: CabinetSpec, leg: 0 | 1, atEnd: boolean): CabinetSpec {
  if (!c.corner) return c;
  const x = c.sections.length === 1 ? cornerLegSections(c) : c;
  const s = x.sections[leg];
  if (!s) return c;
  const z = ensureZones(f, x, s);
  if ('error' in z || !z.zones?.some((q) => q.kind === 'door')) return c;
  const zones = z.zones.map((q) => (q.kind === 'door' ? { ...q, opening: atEnd ? ('right' as const) : ('left' as const) } : q));
  return { ...x, corner: { ...x.corner!, ...(atEnd ? {} : { door: 'separate' as const }) }, sections: x.sections.map((q, i) => (i === leg ? { ...z, zones } : q)) };
}
