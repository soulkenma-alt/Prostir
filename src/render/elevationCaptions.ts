// Подписи приборов на развёртке без наложений (23.12.2026): справа, слева, сверху или снизу от значка — где свободно;
// не помещается целиком — только название, не помещается и оно — подписи нет (у выбранного есть всегда). Без React.
import { textPx, LABEL_FS } from './engLabelFit';

export interface Box {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}
export interface CaptionItem {
  key: string;
  /** Значок на экране, px. */
  box: Box;
  lines: string[];
  selected: boolean;
}
export interface Caption {
  x: number;
  y: number;
  lines: string[];
}

export const CAPTION_FS = 11;
export const CAPTION_LINE = 13;
const GAP = 4;
const hits = (a: Box, b: Box) => a.x0 < b.x1 - 0.5 && b.x0 < a.x1 - 0.5 && a.y0 < b.y1 - 0.5 && b.y0 < a.y1 - 0.5;

/** taken — чужое: мебель, проёмы, размеры выбранного; frame — видимое поле развёртки. */
export function elevationCaptions(items: CaptionItem[], taken: Box[], frame: Box): Map<string, Caption> {
  const out = new Map<string, Caption>();
  const busy: Box[] = [...taken, ...items.map((i) => i.box)];
  for (const it of [...items].sort((a, b) => Number(b.selected) - Number(a.selected))) {
    if (!it.lines.length) continue;
    const { x0, x1, y0, y1 } = it.box;
    const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
    const spot = (lines: string[]): Caption | null => {
      const w = Math.max(...lines.map(textPx)) * (CAPTION_FS / LABEL_FS) + 2;
      const h = lines.length * CAPTION_LINE;
      const at: [number, number][] = [
        [x1 + GAP, cy - h / 2],
        [x1 + GAP, cy + GAP],
        [x0 - GAP - w, cy - h / 2],
        [x0 - GAP - w, cy + GAP],
        [cx - w / 2, y0 - GAP - h],
        [cx - w / 2, y1 + GAP + 4],
      ];
      for (const [x, y] of at) {
        const b = { x0: x, x1: x + w, y0: y, y1: y + h };
        if (b.x0 < frame.x0 || b.x1 > frame.x1 || busy.some((q) => hits(b, q))) continue;
        busy.push(b);
        return { x, y, lines };
      }
      return null;
    };
    const c = spot(it.lines) ?? (it.lines.length > 1 ? spot(it.lines.slice(0, 1)) : null) ?? (it.selected ? { x: x1 + GAP, y: cy + GAP, lines: it.lines } : null);
    if (c) out.set(it.key, c);
  }
  return out;
}
