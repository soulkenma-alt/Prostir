// Подписи на развёртке: не поверх значков, мебели и друг друга.
import { describe, expect, it } from 'vitest';
import { elevationCaptions, CAPTION_LINE, type CaptionItem } from './elevationCaptions';

const frame = { x0: 0, x1: 800, y0: 0, y1: 400 };
const at = (key: string, x: number, y: number, lines: string[], selected = false): CaptionItem => ({ key, box: { x0: x - 15, x1: x + 15, y0: y - 30, y1: y + 30 }, lines, selected });

describe('подписи на развёртке', () => {
  it('свободно — справа целиком', () => {
    const c = elevationCaptions([at('a', 200, 200, ['Полотенцесушитель', 'выводы h 850'])], [], frame).get('a')!;
    expect(c.lines.length).toBe(2);
    expect(c.x).toBeGreaterThan(215);
  });
  it('справа стоит шкаф — слева; тесно — только название; совсем нет места — ничего, у выбранного есть всегда', () => {
    const near = [at('a', 200, 200, ['Полотенцесушитель']), at('b', 250, 200, ['Шкаф'])];
    expect(elevationCaptions(near, [], frame).get('a')!.x).toBeLessThan(185);
    const lines = ['Люк', 'очень длинная вторая строка'];
    const walls = [
      { x0: 0, x1: 184, y0: 0, y1: 400 },
      { x0: 260, x1: 800, y0: 0, y1: 400 },
    ];
    expect(elevationCaptions([at('a', 200, 200, lines)], walls, frame).get('a')!.lines).toEqual(['Люк']);
    const all = [frame];
    expect(elevationCaptions([at('a', 200, 200, lines)], all, frame).has('a')).toBe(false);
    expect(elevationCaptions([at('a', 200, 200, lines, true)], all, frame).get('a')!.lines).toEqual(lines);
  });
  it('две подписи не ложатся одна на другую', () => {
    const m = elevationCaptions([at('a', 200, 200, ['Холодная']), at('b', 200, 262, ['Горячая'])], [], frame);
    const [a, b] = [m.get('a')!, m.get('b')!];
    expect(Math.abs(a.y - b.y) >= CAPTION_LINE - 1 || Math.abs(a.x - b.x) > 40).toBe(true);
  });
});
