import { Group, Line, Rect, Shape, Text } from 'react-konva';
import { pointInPolygon } from '../geometry/polygon';
import { SKIRTING_T, skirtingRuns } from '../geometry/finish/skirting';
import { doorSteps, floorPieces, STEP_CRITICAL, STEP_NOTE, stepNormal } from '../geometry/finish/floorFinish';
import { add, scale as mul } from '../geometry/vec';
import { getMaterial } from '../model/finishCatalog';
import type { Id, Project, Variant } from '../model/types';
import { COLORS, FONT } from './style';
import { centroid } from '../geometry/polygon';
import { floorLayoutOf, gridLayouts } from '../geometry/finish/floorLayout';
import { doorwayStrips } from '../geometry/finish/doorwayFloor';
import { ceilingInfo } from '../geometry/finish/ceiling';
import type { FinishCategory } from '../model/finish';
import type { Point } from '../model/types';

type Hatch = 'tile' | 'plank' | 'soft' | 'none';
/** Условная штриховка покрытия (технический вид, п. 56): плитка — сетка, доска — продольные линии, мягкие — диагонали. */
function hatchOf(c: FinishCategory | undefined): Hatch {
  if (!c) return 'none';
  if (c === 'ceramic' || c === 'porcelain' || c === 'stone') return 'tile';
  if (c === 'laminate' || c === 'parquet' || c === 'parquetBoard' || c === 'engineered' || c === 'vinyl') return 'plank';
  if (c === 'carpet' || c === 'linoleum') return 'soft';
  return 'none';
}
function hatch(g: CanvasRenderingContext2D, polys: Point[][][], kind: Hatch, scale: number): void {
  if (kind === 'none') return;
  const all = polys.flat(2);
  const x0 = Math.min(...all.map((p) => p.x));
  const x1 = Math.max(...all.map((p) => p.x));
  const y0 = Math.min(...all.map((p) => p.y));
  const y1 = Math.max(...all.map((p) => p.y));
  g.save();
  g.beginPath();
  for (const poly of polys) for (const r of poly) r.forEach((p, k) => (k ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
  g.clip('evenodd');
  g.strokeStyle = 'rgba(58,63,69,0.45)';
  g.lineWidth = 1 / scale;
  g.beginPath();
  const step = kind === 'tile' ? 300 : kind === 'plank' ? 200 : 150;
  if (kind !== 'soft')
    for (let y = y0; y <= y1; y += step) {
      g.moveTo(x0, y);
      g.lineTo(x1, y);
    }
  if (kind === 'tile')
    for (let x = x0; x <= x1; x += step) {
      g.moveTo(x, y0);
      g.lineTo(x, y1);
    }
  if (kind === 'soft')
    for (let d = x0 - (y1 - y0); d <= x1; d += step) {
      g.moveTo(d, y0);
      g.lineTo(d + (y1 - y0), y1);
    }
  g.stroke();
  g.restore();
}

/** Насколько плотно залит пол цветом покрытия на плане. */
export const FLOOR_ALPHA = 0.78;

/** Цвет покрытия с прозрачностью (#rrggbb → rgba). */
function tint(hex: string | undefined, a: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex ?? '');
  if (!m) return `rgba(160, 160, 160, ${a})`;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

/**
 * Отделка пола на плане (слой «Отделка»): участки покрытий цветом материала, граница участка пунктиром,
 * у дверей с перепадом — подпись «±N мм» (жёлтая — порог/профиль, красная — ступенька).
 */
export function FinishView({
  variant,
  project,
  scale,
  focusId,
  technical = false,
  selectedAt = null,
}: {
  variant: Variant;
  project: Pick<Project, 'materials'>;
  scale: number;
  focusId: Id | null;
  technical?: boolean;
  /** Точка выбранной комнаты: подписи покрытий в техническом виде — только у неё (14.12.2026). */
  selectedAt?: Point | null;
}) {
  const pieces = floorPieces(variant);
  // зоны потолка (п. 54) — штрихпунктиром: на плане видно, где короб или островок
  const czones = Object.values(variant.finishes.ceilings ?? {}).flatMap((c) => (ceilingInfo(variant, c)?.zones ?? []).filter((z) => !z.fromLevel)); // перепады «Проектирования» рисует LevelsView
  if (!pieces.length && !czones.length) return null;
  const steps = doorSteps(variant).filter((s) => Math.abs(s.delta) >= 0.5);
  const fs = 11 / scale;
  const laidOut = new Set(
    Object.values(variant.finishes.floors)
      .filter((f) => {
        const info = f.layout ? floorLayoutOf(variant, project, f.id) : null;
        return !!info && Math.min(info.spec.L, info.spec.W) * scale >= 3;
      })
      .map((f) => f.id),
  );
  return (
    <Group listening={false}>
      {pieces.map((pc, i) => {
        const m = getMaterial(project, variant.finishes.floors[pc.finishId]?.materialId);
        const focus = pc.finishId === focusId;
        const area = variant.finishes.floors[pc.finishId]?.target.kind === 'area';
        return (
          <Shape
            key={`${pc.finishId}-${i}`}
            sceneFunc={(ctx, shape) => {
              ctx.beginPath();
              for (const poly of pc.polys)
                for (const r of poly) {
                  r.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
                  ctx.closePath();
                }
              ctx.fillStrokeShape(shape);
              // технический вид: штриховка по виду покрытия вместо цвета (условное обозначение)
              // раскладка есть — её линии и есть обозначение; штриховка поверх давала «двойную картинку» (14.12.2026)
              if (technical && !laidOut.has(pc.finishId)) hatch(ctx._context, pc.polys, hatchOf(m?.category), scale);
            }}
            // цвет покрытия узнаваем (мебель, стены и размеры рисуются поверх, подсветка комнаты — тоже)
            fill={technical ? 'rgba(255,255,255,0.6)' : tint(m?.color, focus ? 0.9 : FLOOR_ALPHA)}
            fillRule="evenodd"
            stroke={focus ? COLORS.selection : technical ? '#3a3f45' : area ? '#8a6d3b' : undefined}
            strokeWidth={focus ? 2 : 1}
            dash={focus ? undefined : [5, 4]}
            strokeScaleEnabled={false}
          />
        );
      })}
      {/* пол в проёмах (11.12.2026): половина полосы — покрытие своей комнаты, с её раскладкой (единое полотно идёт через дверь) */}
      {doorwayStrips(variant).map((st, i) => {
        const f = st.piece && variant.finishes.floors[st.piece.finishId];
        if (!f) return null;
        const m = getMaterial(project, f.materialId);
        // раскладка проёма — часть раскладки комнаты (layoutArea): здесь только заливка
        return (
          <Shape
            key={`door-${st.openingId}-${i}`}
            sceneFunc={(ctx) => {
              const g = ctx._context;
              g.beginPath();
              st.polygon.forEach((p, k) => (k ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
              g.closePath();
              g.fillStyle = technical ? 'rgba(255,255,255,0.6)' : tint(m?.color, FLOOR_ALPHA);
              g.fill();
            }}
          />
        );
      })}
      {/* раскладка (п. 51): элементы покрытия; подрезки — светлее, узкие подрезки — красным. Мелко на экране — не рисуем */}
      {gridLayouts(variant, project).map((gl) => {
        // покрытия одной сетки (единое полотно) — одной раскладкой: в проёме нет ложного шва
        if (Math.min(gl.spec.L, gl.spec.W) * scale < 3) return null;
        const els = gl.elements;
        return (
          <Shape
            key={`lay-${gl.ids.join('+')}`}
            sceneFunc={(ctx) => {
              const g = ctx._context;
              const path = (pick: (e: (typeof els)[number]) => boolean) => {
                g.beginPath();
                for (const e of els)
                  if (pick(e)) {
                    e.poly.forEach((p, k) => (k ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
                    g.closePath();
                  }
              };
              path((e) => !e.full && !e.narrow);
              g.fillStyle = 'rgba(255,255,255,0.35)';
              g.fill();
              path((e) => e.narrow);
              g.fillStyle = 'rgba(214,51,108,0.45)';
              g.fill();
              path(() => true);
              g.strokeStyle = 'rgba(40,44,50,0.55)';
              g.lineWidth = 1 / scale;
              g.stroke();
            }}
          />
        );
      })}
      {technical &&
        pieces.map((pc, i) => {
          // подпись покрытия: материал, толщина финиша, площадь участка
          const f = variant.finishes.floors[pc.finishId];
          const m = getMaterial(project, f?.materialId);
          const outer = pc.polys[0]?.[0];
          if (!outer || pc.area < 0.3e6) return null;
          // только у выбранной комнаты (или раскрытого покрытия) — иначе подписи налезают на названия и размеры
          const mine = pc.finishId === focusId || (!!selectedAt && pc.polys.some((poly) => pointInPolygon(selectedAt, poly[0])));
          if (!mine) return null;
          const c = centroid(outer);
          const t = f?.layers.find((l) => l.kind === 'finish')?.thickness;
          const text = `${m?.name ?? 'без покрытия'}${t ? ` ${Math.round(t)} мм` : ''} · ${(pc.area / 1e6).toFixed(1).replace('.', ',')} м²`;
          const w = (text.length * 6 + 8) / scale;
          return (
            <Group key={`t${pc.finishId}-${i}`} x={c.x} y={c.y + 18 / scale}>
              <Rect x={-w / 2} y={-8 / scale} width={w} height={16 / scale} fill="#ffffff" opacity={0.92} stroke="#3a3f45" strokeWidth={1} strokeScaleEnabled={false} />
              <Text x={-w / 2} y={-fs / 2} width={w} align="center" text={text} fontSize={fs} fontFamily={FONT} fill="#22262b" />
            </Group>
          );
        })}
      {czones.map((z) => (
        <Group key={'cz' + z.zone.id}>
          {z.polys.map((poly, k) => (
            <Shape
              key={k}
              sceneFunc={(ctx, shape) => {
                ctx.beginPath();
                for (const r of poly) {
                  r.forEach((p, j) => (j ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
                  ctx.closePath();
                }
                ctx.strokeShape(shape);
              }}
              stroke="#7048e8"
              strokeWidth={1.5}
              dash={[10, 4, 2, 4]}
              strokeScaleEnabled={false}
            />
          ))}
          {z.polys[0]?.[0] && (
            <Text
              x={centroid(z.zone.holes?.length ? z.zone.contour : z.polys[0][0]).x}
              y={centroid(z.zone.holes?.length ? z.zone.contour : z.polys[0][0]).y - (z.zone.holes?.length ? 40 / scale : 0)}
              text={`потолок${z.zone.drop > 0 ? ` −${Math.round(z.zone.drop)}` : ''}${z.zone.name ? ` · ${z.zone.name}` : ''}`}
              fontSize={fs}
              fontFamily={FONT}
              fill="#7048e8"
            />
          )}
        </Group>
      ))}
      {/* плинтус — тёмная полоса толщиной планки вдоль стен, в проёмах разрыв */}
      {Object.values(variant.finishes.floors).flatMap((f) => {
        const sm = getMaterial(project, f.skirting?.materialId);
        const t = Math.max(sm?.thickness ?? SKIRTING_T, 4 / scale);
        return skirtingRuns(variant, f).map((r, i) => {
          const a2 = add(r.a, mul(r.inward, t / 2));
          const b2 = add(r.b, mul(r.inward, t / 2));
          return <Line key={`sk${f.id}-${i}`} points={[a2.x, a2.y, b2.x, b2.y]} stroke={technical ? '#555' : '#6b543c'} strokeWidth={t} lineCap="butt" />;
        });
      })}
      {steps.map((s) => {
        const d = Math.abs(s.delta);
        const col = d >= STEP_CRITICAL ? '#d6336c' : d >= STEP_NOTE ? '#e67700' : COLORS.dimText;
        // подпись — на стороне более высокого пола, «−N» вниз в соседнюю
        const n = stepNormal(variant, s);
        const hi = s.delta > 0 ? 1 : -1;
        const at = add(s.at, mul(n, (hi * 22) / scale));
        const text = `▼ ${Math.round(d)} мм`;
        const w = (text.length * 6.4 + 6) / scale;
        return (
          <Group key={s.openingId} x={at.x} y={at.y}>
            <Rect x={-w / 2} y={-8 / scale} width={w} height={16 / scale} fill="#ffffff" opacity={0.9} cornerRadius={3 / scale} stroke={col} strokeWidth={1} strokeScaleEnabled={false} />
            <Text x={-w / 2} y={-fs / 2} width={w} align="center" text={text} fontSize={fs} fontFamily={FONT} fill={col} fontStyle="bold" />
          </Group>
        );
      })}
    </Group>
  );
}
