import { describe, expect, it } from 'vitest';
import { AlignSnapper } from './align';

describe('магнитное выравнивание', () => {
  it('ловит линию угла и держит её, пока курсор не отойдёт дальше release', () => {
    const a = new AlignSnapper();
    const corner = { x: 3000, y: 0 };
    // подвели в пределах 10 мм — встало ровно на x угла
    let r = a.apply({ x: 3008, y: 2000 }, { x: 3000, y: 2000 }, [corner], 10, 40);
    expect(r.point.x).toBe(3000);
    expect(r.guides).toHaveLength(1);
    // отвели на 30 мм — всё ещё держит (release 40)
    r = a.apply({ x: 3030, y: 2100 }, { x: 3030, y: 2100 }, [corner], 10, 40);
    expect(r.point.x).toBe(3000);
    // отвели на 60 мм — отпустило
    r = a.apply({ x: 3060, y: 2100 }, { x: 3060, y: 2100 }, [corner], 10, 40);
    expect(r.point.x).toBe(3060);
    expect(r.guides).toHaveLength(0);
  });
});
