// Стили интерьера (ТЗ §10б, 15.12.2026): применить стиль к отмеченным комнатам или всей квартире.
// Порядок вопросов: комнаты и что менять (кнопки «Выбрать все / Снять все») → новый вариант отделки или заменить текущий →
// уже заданное в этих комнатах — заменить или оставить (по частям) → одна запись в истории → чистый пол разошёлся у дверей —
// предложить «Выровнять пол» (только стяжкой, как в панели пола). Свои стили — «Сохранить текущее как стиль» (io/myStyles.ts).
// Ядро — applyStyle (без стора): его же проверяют тесты.
import { getDerived, type NamedRoom } from '../geometry/derived';
import { ctxOf, paramOf } from '../geometry/families/core';
import { doorSteps, floorPieces, withFloorBase } from '../geometry/finish/floorFinish';
import { defaultLayout, layoutForMaterial } from '../geometry/finish/floorLayout';
import { pointInPolygon } from '../geometry/polygon';
import { add, normalize, scale, sub } from '../geometry/vec';
import { loadMyStyles, saveMyStyles } from '../io/myStyles';
import { applyFacadeLook, cabinetOf, fitCabinet, type CabinetSpec } from '../model/cabinet';
import { syncCabinet, zonesError } from '../model/cabinetStack';
import { getActiveVariant, replaceActiveVariant, uid } from '../model/factory';
import { floorBuild, type CeilingDecor, type CeilingFinish, type FinishMaterial, type FloorFinish, type FloorTarget, type WallFinish } from '../model/finish';
import { getMaterial, isStdMaterial } from '../model/finishCatalog';
import { addFinishOption, finishOptionsOf, plainCountertop, plainLook } from '../model/finishOptions';
import {
  DECOR_MATERIAL,
  DECOR_NAMES,
  INTERIOR_STYLES,
  STYLE_AREAS,
  styleAreaOf,
  styleFinishIds,
  styleMaterial,
  type InteriorStyle,
  type StyleArea,
  type StyleSurface,
} from '../model/styles/interiorStyles';
import { materialColor, materialDef } from '../model/materials';
import { moduleTypeOf } from '../model/moduleRegistry';
import { furnitureSig } from '../model/ownership';
import { detectRoomType } from '../model/roomTypes';
import type { Countertop, FurnitureItem, Id, Opening, Project, Variant } from '../model/types';
import { askChoice, commitProject, commitVariant, flash, useEditor } from '../store/editor';
import { layersFor, screedFor } from './floorActions';
import { lookKeys } from './finishOptionActions';
import { roomWallsInto } from './wallCeilingActions';

// ───────────── что меняет стиль ─────────────

export type StylePart = 'floor' | 'walls' | 'ceiling' | 'furniture' | 'countertops' | 'doors' | 'construction';
export const STYLE_PARTS: { id: StylePart; name: string; hint?: string }[] = [
  { id: 'floor', name: 'Пол', hint: 'покрытие и слои по шаблону покрытия' },
  { id: 'walls', name: 'Стены', hint: 'основная отделка; фартук и полосы остаются' },
  { id: 'ceiling', name: 'Потолок', hint: 'покрытие и декор по периметру; зоны остаются' },
  { id: 'furniture', name: 'Мебель', hint: 'корпус, фасады, цвет ручек, обивка, дерево, металл' },
  { id: 'countertops', name: 'Столешницы' },
  { id: 'doors', name: 'Полотна межкомнатных дверей' },
  { id: 'construction', name: 'Вид ручек и фасадов (gola, скоба, рамка)', hint: 'это конструкция шкафа — изменится во всех вариантах отделки' },
];

/** Материал отделки для стиля: проект → материал стиля → свой материал стиля → стандартный. */
function finishMat(p: Pick<Project, 'materials'>, s: InteriorStyle, id: string): FinishMaterial | undefined {
  return p.materials?.[id] ?? styleMaterial(id) ?? s.materials?.find((m) => m.id === id) ?? getMaterial(p, id);
}

/** Материалы, которых не хватает в проекте (материалы стилей, свои материалы стиля). */
export function missingMaterials(p: Pick<Project, 'materials'>, s: InteriorStyle): FinishMaterial[] {
  const out: FinishMaterial[] = [];
  for (const id of styleFinishIds(s)) {
    if (p.materials?.[id] || isStdMaterial(id)) continue;
    const m = styleMaterial(id) ?? s.materials?.find((x) => x.id === id);
    if (m) out.push(structuredClone(m));
  }
  return out;
}

// ───────────── комнаты ─────────────

/** Комнаты с метками (их можно отметить в окне). */
export const styleRooms = (v: Variant): NamedRoom[] => getDerived(v).rooms.filter((r) => r.labelId);

const inRoom = (r: NamedRoom, pt: { x: number; y: number }) => pointInPolygon(pt, r.contour) && !r.holes.some((h) => pointInPolygon(pt, h));
const centroid = (pts: { x: number; y: number }[]) => ({ x: pts.reduce((a, q) => a + q.x, 0) / pts.length, y: pts.reduce((a, q) => a + q.y, 0) / pts.length });

/** Комнаты по обе стороны проёма (точки на 300 мм от оси стены). */
function openingRooms(v: Variant, o: Opening, rooms: NamedRoom[]): NamedRoom[] {
  const g = getDerived(v).geom.walls.get(o.wallId);
  if (!g) return [];
  const d = normalize(sub(g.b, g.a));
  const n = { x: -d.y, y: d.x };
  const c = add(g.a, scale(d, o.offset));
  const out = new Set<NamedRoom>();
  for (const k of [g.wall.thickness / 2 + 300, g.wall.thickness / 2 + 600])
    for (const sgn of [-1, 1]) {
      const pt = add(c, scale(n, sgn * k));
      const r = rooms.find((x) => inRoom(x, pt));
      if (r) out.add(r);
    }
  return [...out];
}

const isLower = (f: FurnitureItem) => !!moduleTypeOf(f)?.startsWith('base.');

// ───────────── что уже задано ─────────────

export interface StyleScope {
  rooms: NamedRoom[];
  floors: FloorFinish[];
  walls: WallFinish[];
  ceilings: CeilingFinish[];
  furniture: FurnitureItem[];
  countertops: Countertop[];
  doors: Opening[];
}

/** Объекты отмеченных комнат. */
export function styleScope(v: Variant, labelIds: Id[]): StyleScope {
  const want = new Set(labelIds);
  const all = styleRooms(v);
  const rooms = all.filter((r) => want.has(r.labelId!));
  const zoneIds = new Set(rooms.flatMap((r) => r.zones.map((z) => z.labelId).filter((x): x is Id => !!x)));
  const floors = Object.values(v.finishes.floors).filter((f) => f.target.kind !== 'area' && (want.has(f.target.labelId) || (f.target.kind === 'zone' && zoneIds.has(f.target.labelId))));
  const sides = new Set(rooms.flatMap((r) => r.sides.map((s) => `${s.wallId}:${s.side}`)));
  const walls = Object.values(v.finishes.walls).filter((w) => !w.apron && (w.region.kind === 'full' || w.region.kind === 'column') && sides.has(`${w.wallId}:${w.side}`));
  const ceilings = Object.values(v.finishes.ceilings).filter((c) => want.has(c.labelId));
  const inAny = (pt: { x: number; y: number }) => rooms.some((r) => inRoom(r, pt));
  const furniture = Object.values(v.furniture).filter((f) => inAny(f));
  const countertops = Object.values(v.countertops).filter((c) => c.points.length > 2 && inAny(centroid(c.points)));
  const doors = Object.values(v.openings).filter((o) => o.kind === 'door' && !o.entrance && openingRooms(v, o, all).some((r) => want.has(r.labelId!)));
  return { rooms, floors, walls, ceilings, furniture, countertops, doors };
}

const hasLook = (f: FurnitureItem) => JSON.stringify(plainLook(f, lookKeys)) !== JSON.stringify(f);

/** Уже заданное в комнатах по частям стиля: число и короткое пояснение. Пусто — спрашивать нечего. */
export function setInScope(p: Project, sc: StyleScope, parts: StylePart[]): { part: StylePart; count: number; text: string }[] {
  const out: { part: StylePart; count: number; text: string }[] = [];
  const names = (ids: (string | undefined)[]) => [...new Set(ids.map((id) => getMaterial(p, id)?.name ?? materialDef(id)?.name).filter(Boolean))].slice(0, 3).join(', ');
  for (const part of parts) {
    if (part === 'floor' && sc.floors.length) out.push({ part, count: sc.floors.length, text: `Пол: ${sc.floors.length} — ${names(sc.floors.map((f) => f.materialId))}` });
    if (part === 'walls' && sc.walls.length) out.push({ part, count: sc.walls.length, text: `Стены: сторон ${sc.walls.length} — ${names(sc.walls.map((w) => w.materialId))}` });
    const ceil = sc.ceilings.filter((c) => c.materialId || c.decor?.length);
    if (part === 'ceiling' && ceil.length) out.push({ part, count: ceil.length, text: `Потолок: ${ceil.length} — ${names(ceil.map((c) => c.materialId)) || 'декор'}` });
    const looks = sc.furniture.filter(hasLook);
    if (part === 'furniture' && looks.length)
      out.push({ part, count: looks.length, text: `Мебель со своей отделкой: ${looks.length} (${[...new Set(looks.map((f) => f.name))].slice(0, 3).join(', ')})` });
    const cts = sc.countertops.filter((c) => c.material || c.color);
    if (part === 'countertops' && cts.length) out.push({ part, count: cts.length, text: `Столешницы со своим материалом: ${cts.length}` });
    const ds = sc.doors.filter((o) => o.leafMaterial);
    if (part === 'doors' && ds.length) out.push({ part, count: ds.length, text: `Двери со своим полотном: ${ds.length}` });
  }
  return out;
}

// ───────────── применение (без стора) ─────────────

export interface StyleResult {
  variant: Variant;
  materials: Record<Id, FinishMaterial>;
  /** Покрытия пола, которые стиль поменял (для «Выровнять пол»). */
  floorIds: Id[];
  counts: Partial<Record<StylePart, number>>;
  /** Шкафы, где вид ручек / фасадов не подошёл (зоны не сходятся) — оставлены прежние. */
  skipped: string[];
}

const look = (x: string): { material?: string; color?: string } => (x.startsWith('#') ? { color: x } : { material: x });
const hex = (x: string) => (x.startsWith('#') ? x : materialColor(x, '#888888'));

function styleCabinet(f: FurnitureItem, c: CabinetSpec, s: InteriorStyle, construction: boolean): CabinetSpec {
  const st = s.furniture;
  const b = look(st.body);
  let out: CabinetSpec = b.material ? { ...c, bodyMaterial: b.material } : { ...c, bodyMaterial: undefined, bodyColor: b.color! };
  // зеркальные и стеклянные фасады (шкаф-купе, зеркальный шкаф) — это не цвет, а вид: не трогаем
  const keepFacade = ['Зеркало', 'Стекло'].includes(materialDef(c.facadeMaterial)?.group ?? '');
  if (!keepFacade) out = applyFacadeLook(out, '', '', [], look(isLower(f) && st.facadeLower ? st.facadeLower : st.facade), 'cabinet');
  const color = hex(st.handleColor);
  out = { ...out, handle: { ...out.handle, color }, sections: out.sections.map((sec) => (sec.handle ? { ...sec, handle: { ...sec.handle, color } } : sec)) };
  if (construction) {
    if (st.handle) out = { ...out, handle: { ...out.handle, kind: st.handle }, sections: out.sections.map((sec) => (sec.handle ? { ...sec, handle: { ...sec.handle, kind: st.handle! } } : sec)) };
    if (st.facadeStyle) out = { ...out, sections: out.sections.map((sec) => (sec.style === 'flat' || sec.style === 'frame' || sec.style === 'panel' ? { ...sec, style: st.facadeStyle! } : sec)) };
  }
  return out;
}

/** Параметры-виды не-корпусной мебели: обивка → soft, дерево → wood, металл → metal (по первой группе поля). */
function styleParam(f: FurnitureItem, s: InteriorStyle): FurnitureItem {
  const c = ctxOf(f);
  const spec = f.param ?? paramOf(f);
  if (!c || !spec) return f;
  const v = { ...spec.v };
  let n = 0;
  for (const field of c.fam.fields) {
    if (field.kind !== 'look' || !field.groups?.length) continue;
    const first = field.groups[0];
    const pick = first === 'Ткань' || first === 'Кожа' ? s.furniture.soft : first === 'Дерево' ? s.furniture.wood : first === 'Металл' ? s.furniture.metal : null;
    const g = materialDef(pick)?.group;
    if (!pick || !g || !field.groups.includes(g)) continue;
    v[field.key] = pick;
    n++;
  }
  return n ? { ...f, param: { ...structuredClone(spec), v } } : f;
}

/** Пол по стилю: слои — по шаблону покрытия (стяжка 50, клей / подложка, гидроизоляция в мокрых), отметка основания, плинтус, пороги — свои. */
function styledFloor(prev: FloorFinish | undefined, target: FloorTarget, materialId: Id, roomType: string | undefined, m: FinishMaterial | undefined): FloorFinish {
  const id = prev?.id ?? uid();
  const layable = !!(m?.length && m?.width);
  const layout = prev?.layout ? layoutForMaterial(prev.layout, prev.materialId, materialId, m) : layable ? defaultLayout(m) : undefined;
  const next: FloorFinish = { ...(prev ?? {}), id, target, materialId, layers: layersFor(materialId, roomType, m) };
  if (layout) next.layout = layout;
  else delete next.layout;
  return next;
}

const STYLE_DECOR = new Set(['cornice', 'molding', 'lightLine']);

/**
 * Положить стиль на вариант (без записи в историю). labelIds — комнаты; parts — что менять; keep — части, где уже
 * заданное остаётся (стиль только заполняет пустое).
 */
export function applyStyle(p: Project, v0: Variant, s: InteriorStyle, labelIds: Id[], parts: StylePart[], keep: StylePart[] = []): StyleResult {
  const want = new Set(parts);
  const kept = new Set(keep);
  const sc = styleScope(v0, labelIds);
  const materials: Record<Id, FinishMaterial> = { ...p.materials };
  for (const m of missingMaterials(p, s)) materials[m.id] = m;
  const pm = { materials };
  const counts: StyleResult['counts'] = {};
  const inc = (k: StylePart) => (counts[k] = (counts[k] ?? 0) + 1);
  const floors = { ...v0.finishes.floors };
  const walls = { ...v0.finishes.walls };
  const ceilings = { ...v0.finishes.ceilings };
  const floorIds: Id[] = [];
  const zoneArea = (name: string, room: NamedRoom): { area: StyleArea; type: string } => {
    const t = detectRoomType(name) ?? room.type;
    return { area: styleAreaOf(t), type: t };
  };
  for (const room of sc.rooms) {
    const labelId = room.labelId!;
    const area = styleAreaOf(room.type);
    if (want.has('floor')) {
      const prev = Object.values(floors).find((f) => f.target.kind === 'room' && f.target.labelId === labelId);
      if (!(prev && kept.has('floor'))) {
        const mid = s.floor[area];
        const f = styledFloor(prev, { kind: 'room', labelId }, mid, room.type, finishMat(pm, s, mid));
        floors[f.id] = f;
        floorIds.push(f.id);
        inc('floor');
      }
      // покрытия зон этой комнаты (кухонная и гостиная зона) — по названию зоны
      for (const z of room.zones) {
        const zf = z.labelId && Object.values(floors).find((f) => f.target.kind === 'zone' && f.target.labelId === z.labelId);
        if (!zf || kept.has('floor')) continue;
        const za = zoneArea(z.name, room);
        const mid = s.floor[za.area];
        const f = styledFloor(zf, zf.target, mid, za.type, finishMat(pm, s, mid));
        floors[f.id] = f;
        floorIds.push(f.id);
      }
    }
    if (want.has('walls')) {
      const sides = new Set(room.sides.map((x) => `${x.wallId}:${x.side}`));
      const has = Object.values(walls).some((w) => !w.apron && (w.region.kind === 'full' || w.region.kind === 'column') && sides.has(`${w.wallId}:${w.side}`));
      if (!(has && kept.has('walls'))) {
        const ws: StyleSurface = s.walls[area];
        if (roomWallsInto(v0, walls, room, ws.material, ws.color)) inc('walls');
      }
    }
    if (want.has('ceiling')) {
      const c = Object.values(ceilings).find((x) => x.labelId === labelId);
      if (!((c?.materialId || c?.decor?.length) && kept.has('ceiling'))) {
        const cs = s.ceiling[area];
        const id = c?.id ?? uid();
        const next: CeilingFinish = { ...(c ?? { id, labelId }), id, labelId, materialId: cs.material };
        if (cs.color) next.color = cs.color;
        else delete next.color;
        const own = (c?.decor ?? []).filter((d) => !(d.along === 'perimeter' && STYLE_DECOR.has(d.kind)));
        const add: CeilingDecor[] =
          area === 'wet' ? [] : (s.decor ?? []).map((kind) => ({ id: uid(), kind, along: 'perimeter', ...(DECOR_MATERIAL[kind] ? { materialId: DECOR_MATERIAL[kind] } : {}) }));
        const decor = [...own, ...add];
        if (decor.length) next.decor = decor;
        else delete next.decor;
        ceilings[id] = next;
        inc('ceiling');
      }
    }
  }
  const furniture = { ...v0.furniture };
  const skipped: string[] = [];
  if (want.has('furniture') || want.has('construction'))
    for (const f0 of sc.furniture) {
      const setLook = hasLook(f0);
      const restyle = want.has('furniture') && !(setLook && kept.has('furniture'));
      let f = restyle ? plainLook(f0, lookKeys) : f0;
      const c = f.cabinet ?? cabinetOf(f);
      if (c) {
        const styled = restyle ? styleCabinet(f, c, s, false) : c;
        let next = styled;
        if (want.has('construction')) {
          const withKind = styleCabinet(f, styled, s, true);
          const fit = syncCabinet(f, fitCabinet(f, withKind, { f, c: styled }).cabinet);
          if (zonesError(f, fit) && !zonesError(f, styled)) skipped.push(f.name);
          else next = fit;
        }
        if (next !== c || restyle) f = { ...f, cabinet: next };
      } else if (restyle) f = styleParam(f, s);
      if (f === f0) continue;
      // снимок сборки кухни: предмет не был изменён вручную — остаётся «не изменённым»
      if (f0.kitchenSig && furnitureSig(f0) === f0.kitchenSig) f = { ...f, kitchenSig: furnitureSig(f) };
      furniture[f.id] = f;
      if (restyle) inc('furniture');
    }
  const countertops = { ...v0.countertops };
  if (want.has('countertops'))
    for (const c of sc.countertops) {
      if ((c.material || c.color) && kept.has('countertops')) continue;
      countertops[c.id] = { ...plainCountertop(c), ...look(s.furniture.countertop) };
      inc('countertops');
    }
  const openings = { ...v0.openings };
  if (want.has('doors') && s.furniture.door)
    for (const o of sc.doors) {
      if (o.leafMaterial && kept.has('doors')) continue;
      openings[o.id] = { ...o, leafMaterial: s.furniture.door };
      inc('doors');
    }
  const variant: Variant = { ...v0, finishes: { ...v0.finishes, floors, walls, ceilings }, furniture, countertops, openings };
  return { variant, materials, floorIds, counts, skipped };
}

// ───────────── «Выровнять пол» ─────────────

export interface LevelGroup {
  floorIds: Id[];
  min: number;
  max: number;
  /** Пары у дверей: «Кухня 64 ↔ Коридор 61». */
  pairs: string[];
}

/** Группы покрытий, связанных дверями, где после стиля чистый пол разошёлся (≥ 3 мм) и есть изменённое покрытие. */
export function levelGroups(v: Variant, changed: Id[]): LevelGroup[] {
  const steps = doorSteps(v);
  const parent = new Map<Id, Id>();
  const find = (x: Id): Id => {
    let r = x;
    while (parent.has(r) && parent.get(r) !== r) r = parent.get(r)!;
    return r;
  };
  for (const st of steps) {
    const a = find(st.a.finishId);
    const b = find(st.b.finishId);
    if (a !== b) parent.set(a, b);
  }
  const level = new Map(floorPieces(v).map((pc) => [pc.finishId, pc.level] as const));
  const ch = new Set(changed);
  const groups = new Map<Id, LevelGroup>();
  for (const st of steps) {
    const root = find(st.a.finishId);
    const g = groups.get(root) ?? { floorIds: [], min: Infinity, max: -Infinity, pairs: [] };
    for (const pc of [st.a, st.b]) {
      if (!g.floorIds.includes(pc.finishId)) g.floorIds.push(pc.finishId);
      const l = level.get(pc.finishId) ?? pc.level;
      g.min = Math.min(g.min, l);
      g.max = Math.max(g.max, l);
    }
    if (Math.abs(st.delta) >= 1) {
      const t = `${st.a.room.name} ${Math.round(st.a.level)} ↔ ${st.b.room.name} ${Math.round(st.b.level)} мм`;
      if (!g.pairs.includes(t)) g.pairs.push(t);
    }
    groups.set(root, g);
  }
  return [...groups.values()].filter((g) => g.max - g.min >= 3 && g.floorIds.some((id) => ch.has(id)));
}

/** Выровнять группы до отметки (to 'max' — по самому высокому, 'min' — по самому низкому), только стяжкой. */
export function leveled(v: Variant, groups: LevelGroup[], to: 'max' | 'min'): { variant: Variant; failed: string[] } {
  const floors = { ...v.finishes.floors };
  const failed: string[] = [];
  const nameOf = (id: Id) => floorPieces(v).find((pc) => pc.finishId === id)?.room.name ?? 'Покрытие';
  for (const g of groups) {
    const target = to === 'max' ? g.max : g.min;
    for (const id of g.floorIds) {
      const f = floors[id];
      if (!f || Math.abs(floorBuild(withFloorBase(v, f)).level - target) < 0.5) continue;
      const r = screedFor(f, target);
      if ('error' in r) {
        failed.push(`${nameOf(id)}: ${r.error}`);
        continue;
      }
      floors[id] = { ...f, layers: f.layers.map((l) => (l.id === r.layer.id ? { ...l, thickness: r.thickness } : l)) };
    }
  }
  return { variant: { ...v, finishes: { ...v.finishes, floors } }, failed };
}

/** Можно ли выровнять по самому низкому (у всех хватает стяжки). */
export const canLevelMin = (v: Variant, groups: LevelGroup[]) => leveled(v, groups, 'min').failed.length === 0;

function offerLeveling(changed: Id[]): void {
  const v = getActiveVariant(useEditor.getState().project);
  const groups = levelGroups(v, changed);
  if (!groups.length) return;
  const pairs = groups.flatMap((g) => g.pairs).slice(0, 8);
  const run = (to: 'max' | 'min') => () => {
    const cur = getActiveVariant(useEditor.getState().project);
    const r = leveled(cur, levelGroups(cur, changed), to);
    commitVariant('Выровнять пол', r.variant);
    flash(r.failed.length ? `Выровнено, кроме: ${r.failed.join('; ')}` : 'Пол выровнен — изменена только толщина стяжки');
  };
  const options = [
    { label: `Выровнять по самому высокому (${Math.round(Math.max(...groups.map((g) => g.max)))} мм)`, primary: true, hint: 'стяжка там, где ниже, станет толще', run: run('max') },
    ...(canLevelMin(v, groups) ? [{ label: `Выровнять по самому низкому`, hint: 'стяжка там, где выше, станет тоньше (не меньше 10 мм)', run: run('min') }] : []),
    { label: 'Оставить как есть', hint: 'перепад покажут проверки ⚠ — пороги или переходные профили', run: () => {} },
  ];
  askChoice(
    'Чистый пол разошёлся у дверей',
    `Слои пола поставлены по шаблону покрытия, высота пола в комнатах стала разной:\n${pairs.join('\n')}\nВыровнять можно только стяжкой — покрытие не меняется. Отменить — Ctrl+Z.`,
    options,
  );
}

// ───────────── окна ─────────────

const project = () => useEditor.getState().project;
const variant = () => getActiveVariant(project());

const nextFinishName = (v: Variant, style: string) => {
  const list = finishOptionsOf(v).list;
  let n = list.length + 1;
  while (list.some((x) => x.name.startsWith(`Отделка ${n}`))) n++;
  return `Отделка ${n} — ${style}`;
};

/** «Применить стиль»: шаг 1 — комнаты и что менять. */
export function startApplyStyle(s: InteriorStyle): void {
  if (project().layers.finish?.locked) return flash('Слой «Отделка» заблокирован');
  const v = variant();
  const rooms = styleRooms(v);
  if (!rooms.length) return flash('В плане нет комнат — нарисуйте стены');
  const marked = new Set(useEditor.getState().finishMarked);
  const anyMarked = rooms.some((r) => marked.has(r.labelId!));
  const areaName = (r: NamedRoom) => ({ living: 'жилая', wet: 'мокрая: плитка', service: 'плитка на полу' })[styleAreaOf(r.type)];
  useEditor.setState({
    dialog: {
      kind: 'checklist',
      title: `Стиль «${s.name}»`,
      message: anyMarked ? 'Отмечены комнаты, выбранные в «Отделке». Что и где поменять:' : 'Комнаты и что поменять:',
      items: [
        ...rooms.map((r) => ({ id: `room:${r.labelId}`, label: r.displayName, hint: areaName(r), checked: anyMarked ? marked.has(r.labelId!) : true, group: 'Комнаты' })),
        ...STYLE_PARTS.filter((x) => x.id !== 'doors' || s.furniture.door).map((x) => ({ id: `part:${x.id}`, label: x.name, hint: x.hint, checked: true, group: 'Что менять' })),
      ],
      groupButtons: true,
      confirmText: 'Далее',
      problem: (ids) => (!ids.some((x) => x.startsWith('room:')) ? 'Отметьте хотя бы одну комнату' : !ids.some((x) => x.startsWith('part:')) ? 'Отметьте, что менять' : null),
      onConfirm: (ids) => {
        const labelIds = ids.filter((x) => x.startsWith('room:')).map((x) => x.slice(5));
        const parts = ids.filter((x) => x.startsWith('part:')).map((x) => x.slice(5) as StylePart);
        askWhere(s, labelIds, parts);
      },
    },
  });
}

/** Шаг 2 — новый вариант отделки или заменить текущий. */
function askWhere(s: InteriorStyle, labelIds: Id[], parts: StylePart[]): void {
  const v = variant();
  const o = finishOptionsOf(v);
  const cur = o.list.find((x) => x.id === o.active)?.name ?? 'Отделка 1';
  const name = nextFinishName(v, s.name);
  askChoice(`Стиль «${s.name}»`, 'Куда положить стиль?', [
    { label: `Новый вариант отделки «${name}»`, primary: true, hint: `«${cur}» останется как есть — варианты можно сравнить`, run: () => askKeep(s, labelIds, parts, name) },
    { label: `Заменить в «${cur}»`, hint: 'отменить — Ctrl+Z', run: () => askKeep(s, labelIds, parts, null) },
    { label: 'Отмена', run: () => {} },
  ]);
}

/** Шаг 3 — уже заданное в этих комнатах: заменить (галочка) или оставить. */
function askKeep(s: InteriorStyle, labelIds: Id[], parts: StylePart[], newName: string | null): void {
  const set = setInScope(project(), styleScope(variant(), labelIds), parts);
  if (!set.length) return run(s, labelIds, parts, [], newName);
  useEditor.setState({
    dialog: {
      kind: 'checklist',
      title: 'Уже задано — заменить?',
      message: 'В этих комнатах уже есть своя отделка. Отмеченное заменится стилем, снятое — останется (стиль заполнит только пустое).',
      items: set.map((x) => ({ id: x.part, label: x.text, checked: true })),
      confirmText: 'Применить',
      onConfirm: (ids) =>
        run(
          s,
          labelIds,
          parts,
          set.map((x) => x.part).filter((pt) => !ids.includes(pt)),
          newName,
        ),
    },
  });
}

function run(s: InteriorStyle, labelIds: Id[], parts: StylePart[], keep: StylePart[], newName: string | null): void {
  const p = project();
  let v = variant();
  if (newName) v = addFinishOption(v, uid(), newName, 'copy', lookKeys);
  const r = applyStyle(p, v, s, labelIds, parts, keep);
  commitProject(`Стиль «${s.name}»`, replaceActiveVariant({ ...p, materials: r.materials }, r.variant));
  const c = r.counts;
  const what = [
    c.floor && `пол ${c.floor}`,
    c.walls && `стены ${c.walls}`,
    c.ceiling && `потолок ${c.ceiling}`,
    c.furniture && `мебель ${c.furniture}`,
    c.countertops && `столешницы ${c.countertops}`,
    c.doors && `двери ${c.doors}`,
  ]
    .filter(Boolean)
    .join(', ');
  flash(
    `${newName ? `Создан «${newName}»` : `Стиль «${s.name}»`}: ${what || 'нечего менять'}${r.skipped.length ? `. Вид ручек не подошёл: ${r.skipped.slice(0, 3).join(', ')} — оставлен прежний` : ''}`,
  );
  if (r.floorIds.length) offerLeveling(r.floorIds);
}

// ───────────── свои стили ─────────────

const mostCommon = (xs: (string | undefined)[]): string | undefined => {
  const n = new Map<string, number>();
  for (const x of xs) if (x) n.set(x, (n.get(x) ?? 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
};

/** Стиль из текущей отделки: по каждой группе комнат — самое частое; мебель — самое частое у шкафов и предметов. Нет — как у base. */
export function styleFromVariant(p: Project, v: Variant, name: string, base: InteriorStyle = INTERIOR_STYLES[0]): InteriorStyle {
  const rooms = styleRooms(v);
  const by = (a: StyleArea) => rooms.filter((r) => styleAreaOf(r.type) === a);
  const floorOf = (r: NamedRoom) => Object.values(v.finishes.floors).find((f) => f.target.kind === 'room' && f.target.labelId === r.labelId)?.materialId;
  const wallsOf = (r: NamedRoom) => {
    const sides = new Set(r.sides.map((x) => `${x.wallId}:${x.side}`));
    return Object.values(v.finishes.walls).filter((w) => !w.apron && w.materialId && sides.has(`${w.wallId}:${w.side}`));
  };
  const surf = (list: { materialId?: string; color?: string }[], dflt: StyleSurface): StyleSurface => {
    const key = mostCommon(list.map((x) => (x.materialId ? `${x.materialId}|${x.color ?? ''}` : undefined)));
    if (!key) return dflt;
    const [material, color] = key.split('|');
    return color ? { material, color } : { material };
  };
  const rec = <T>(fn: (a: StyleArea) => T): Record<StyleArea, T> => ({ living: fn('living'), wet: fn('wet'), service: fn('service') });
  const floor = rec((a) => mostCommon(by(a).map(floorOf)) ?? base.floor[a]);
  const walls = rec((a) => surf(by(a).flatMap(wallsOf), base.walls[a]));
  const ceiling = rec((a) =>
    surf(
      by(a).map((r) => Object.values(v.finishes.ceilings).find((c) => c.labelId === r.labelId) ?? {}),
      base.ceiling[a],
    ),
  );
  const decor = [...new Set(Object.values(v.finishes.ceilings).flatMap((c) => (c.decor ?? []).filter((d) => d.along === 'perimeter' && STYLE_DECOR.has(d.kind)).map((d) => d.kind)))];
  const cabs = Object.values(v.furniture)
    .map((f) => ({ f, c: f.cabinet ?? cabinetOf(f) }))
    .filter((x): x is { f: FurnitureItem; c: CabinetSpec } => !!x.c);
  const facadeOf = (c: CabinetSpec) => c.facadeMaterial ?? c.facadeColor;
  const uppers = cabs.filter((x) => !isLower(x.f));
  const lowers = cabs.filter((x) => isLower(x.f));
  const facade = mostCommon((uppers.length ? uppers : cabs).map((x) => facadeOf(x.c))) ?? base.furniture.facade;
  const facadeLower = mostCommon(lowers.map((x) => facadeOf(x.c)));
  const looks = Object.values(v.furniture).flatMap((f) => Object.values(f.param?.v ?? {}).filter((x): x is string => typeof x === 'string' && !!materialDef(x)));
  const ofGroup = (gs: string[]) => mostCommon(looks.filter((x) => gs.includes(materialDef(x)!.group)));
  const handleKind = mostCommon(cabs.map((x) => x.c.handle.kind));
  const furniture = {
    ...base.furniture,
    body: mostCommon(cabs.map((x) => x.c.bodyMaterial ?? x.c.bodyColor)) ?? base.furniture.body,
    facade,
    ...(facadeLower && facadeLower !== facade ? { facadeLower } : { facadeLower: undefined }),
    countertop: mostCommon(Object.values(v.countertops).map((c) => c.material ?? c.color)) ?? base.furniture.countertop,
    handleColor: mostCommon(cabs.map((x) => x.c.handle.color)) ?? base.furniture.handleColor,
    ...(handleKind ? { handle: handleKind as InteriorStyle['furniture']['handle'] } : {}),
    facadeStyle: (mostCommon(cabs.flatMap((x) => x.c.sections.map((s) => s.style))) as InteriorStyle['furniture']['facadeStyle']) ?? base.furniture.facadeStyle,
    soft: ofGroup(['Ткань', 'Кожа']) ?? base.furniture.soft,
    wood: ofGroup(['Дерево']) ?? base.furniture.wood,
    metal: ofGroup(['Металл']) ?? base.furniture.metal,
    door: mostCommon(Object.values(v.openings).map((o) => o.leafMaterial)) ?? base.furniture.door,
  };
  const st: InteriorStyle = { id: `own-${uid()}`, name, hint: 'Свой стиль', floor, walls, ceiling, ...(decor.length ? { decor } : {}), furniture, own: true };
  // свои материалы отделки — копиями в стиле (применится и в другом проекте)
  st.materials = styleFinishIds(st)
    .filter((id) => !isStdMaterial(id))
    .map((id) => p.materials?.[id] ?? styleMaterial(id))
    .filter((m): m is FinishMaterial => !!m)
    .map((m) => structuredClone(m));
  return st;
}

/** Мои стили — в памяти страницы (загружаются из браузера при открытии раздела). */
export async function myStyles(): Promise<InteriorStyle[]> {
  return loadMyStyles();
}

export function askSaveStyle(onSaved: () => void): void {
  useEditor.setState({
    dialog: {
      kind: 'text',
      title: 'Сохранить текущую отделку как стиль',
      message: 'В стиль попадёт самое частое по группам комнат (жилые / ванная и туалет / кухня и прихожая) и у мебели. Стиль хранится в этом браузере и подходит для любого проекта.',
      initial: 'Мой стиль',
      onSubmit: async (n) => {
        const name = n.trim();
        if (!name) return;
        const st = styleFromVariant(project(), variant(), name);
        const list = await loadMyStyles();
        await saveMyStyles([...list, st]);
        flash(`Стиль «${name}» сохранён`);
        onSaved();
      },
    },
  });
}

export function askDeleteStyle(s: InteriorStyle, onDone: () => void): void {
  askChoice(`Удалить стиль «${s.name}»?`, 'Стиль удалится из этого браузера. Отделка в проектах не меняется.', [
    {
      label: 'Удалить',
      primary: true,
      run: async () => {
        await saveMyStyles((await loadMyStyles()).filter((x) => x.id !== s.id));
        onDone();
      },
    },
    { label: 'Отмена', run: () => {} },
  ]);
}

/** Цвета для рисунка комнаты в карточке стиля. */
export function styleColors(p: Pick<Project, 'materials'>, s: InteriorStyle) {
  const fm = (id: string) => finishMat(p, s, id)?.color ?? '#cccccc';
  const surf = (x: StyleSurface) => x.color ?? fm(x.material);
  const f = s.furniture;
  return {
    wall: surf(s.walls.living),
    kitchenWall: surf(s.walls.service),
    wetWall: surf(s.walls.wet),
    ceiling: surf(s.ceiling.living),
    floor: fm(s.floor.living),
    kitchenFloor: fm(s.floor.service),
    wetFloor: fm(s.floor.wet),
    upper: hex(f.facade),
    lower: hex(f.facadeLower ?? f.facade),
    top: hex(f.countertop),
    handle: hex(f.handleColor),
    soft: hex(f.soft),
    wood: hex(f.wood),
    metal: hex(f.metal),
    frame: f.facadeStyle === 'frame',
    tiled: ['porcelain', 'ceramic'].includes(finishMat(p, s, s.floor.living)?.category ?? ''),
  };
}

export { STYLE_AREAS, DECOR_NAMES };
