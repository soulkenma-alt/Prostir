// «Отделка» → «Выбор» → «Множественный выбор»: рамкой. В рамку попали предметы мебели — выбираются они (центр внутри),
// иначе стены (середина внутри). Shift — добавить к уже выбранным того же вида. Клик без рамки — добавить / убрать один объект.
import { getDerived } from '../geometry/derived';
import { footprint } from '../geometry/furniture/furniture';
import { hitWall } from '../geometry/hit';
import { isSolidWall } from '../model/wallKind';
import type { Id, Point, Variant } from '../model/types';
import type { LayerId, LayerState } from '../model/types';
import { flash, useEditor } from '../store/editor';
import { setOverlay, setStatus, tolerance, variant } from './helpers';
import type { Tool, ToolPointer } from './types';

const inside = (p: Point, a: Point, b: Point) => p.x >= Math.min(a.x, b.x) && p.x <= Math.max(a.x, b.x) && p.y >= Math.min(a.y, b.y) && p.y <= Math.max(a.y, b.y);

function pointIn(p: Point, poly: Point[]): boolean {
  let res = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) res = !res;
  }
  return res;
}

/** Что внутри рамки: мебель (центр внутри) или, если мебели нет, стены (середина внутри). Скрытые слои не выбираются. */
export function marqueePick(v: Variant, layers: Pick<Record<LayerId, LayerState>, 'furniture' | 'walls'>, a: Point, b: Point): { kind: 'furniture' | 'walls'; ids: Id[] } | null {
  if (layers.furniture.visible) {
    const ids = Object.values(v.furniture)
      .filter((f) => {
        const fp = footprint(f);
        const c = { x: fp.reduce((s, p) => s + p.x, 0) / fp.length, y: fp.reduce((s, p) => s + p.y, 0) / fp.length };
        return inside(c, a, b);
      })
      .map((f) => f.id);
    if (ids.length) return { kind: 'furniture', ids };
  }
  if (layers.walls.visible) {
    const ids = Object.values(v.walls)
      .filter((w) => isSolidWall(w))
      .filter((w) => {
        const p = v.nodes[w.startNodeId];
        const q = v.nodes[w.endNodeId];
        return !!p && !!q && inside({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }, a, b);
      })
      .map((w) => w.id);
    if (ids.length) return { kind: 'walls', ids };
  }
  return null;
}

export class MarqueeTool implements Tool {
  id = 'marquee' as const;
  private a: Point | null = null;
  private b: Point | null = null;
  private shift = false;

  activate(): void {
    this.a = null;
    this.update();
  }

  deactivate(): void {
    this.a = null;
    setOverlay({});
  }

  pointerDown(e: ToolPointer): void {
    if (e.button !== 0) return;
    this.a = e.world;
    this.b = e.world;
    this.shift = e.shift;
    this.update();
  }

  pointerMove(e: ToolPointer): void {
    if (!this.a) return;
    this.b = e.world;
    this.update();
  }

  pointerUp(e: ToolPointer): void {
    const a = this.a;
    const b = this.b;
    this.a = null;
    if (!a || !b) return this.update();
    const s = useEditor.getState();
    const v = variant();
    const tiny = Math.hypot(b.x - a.x, b.y - a.y) < tolerance(e, 4);
    let got: { kind: 'furniture' | 'walls'; ids: Id[] } | null;
    if (tiny) {
      const fid = s.project.layers.furniture.visible ? Object.values(v.furniture).find((f) => pointIn(a, footprint(f)))?.id : undefined;
      const wid = hitWall(getDerived(v).geom, a, tolerance(e));
      got = fid ? { kind: 'furniture', ids: [fid] } : wid ? { kind: 'walls', ids: [wid] } : null;
    } else got = marqueePick(v, s.project.layers, a, b);
    if (!got) {
      if (!this.shift && !tiny) useEditor.setState({ selection: { kind: 'none' } });
      this.update();
      return;
    }
    const kind = got.kind;
    const prev = s.selection.kind === kind ? s.selection.ids : [];
    let ids = got.ids;
    if (tiny) ids = prev.includes(ids[0]) ? prev.filter((x) => x !== ids[0]) : [...prev, ids[0]];
    else if (this.shift) ids = [...new Set([...prev, ...ids])];
    useEditor.setState({ selection: ids.length ? { kind, ids } : { kind: 'none' } });
    if (!tiny) flash(`Выбрано: ${kind === 'furniture' ? `предметов ${ids.length}` : `стен ${ids.length}`}`);
    this.update();
  }

  abortGesture(): void {
    this.a = null;
    this.update();
  }

  cancel(): boolean {
    if (!this.a) return false;
    this.a = null;
    this.update();
    return true;
  }

  private update(): void {
    const a = this.a;
    const b = this.b;
    setOverlay(a && b ? { outline: [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }] } : {});
    setStatus({ hint: 'Протяните рамку — мебель (или стены) внутри будут выбраны; Shift — добавить; клик — добавить / убрать один объект', acceptsLength: false });
  }
}
