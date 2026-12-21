// Проверки конструкции корпусной мебели для списка ⚠: зоны секции не сходятся, полка пересекает ящик или нишу,
// встроенная техника не помещается в нишу (или ниши больше нет). Ничего не исправляют сами — только сообщают.
import { cabinetOf } from '../../model/cabinet';
import { spanError } from '../../model/frontSpans';
import { sectionStack, stackError } from '../../model/cabinetStack';
import { installSpecOf, stackVerdict } from '../../model/appliance';
import { cabinetNiches, nicheFit } from '../../model/niches';
import { fridgeFrontIssues } from '../../model/applianceFronts';
import type { FurnitureItem, Variant } from '../../model/types';
import { cabinetParts, type CabinetPart } from './cabinetParts';
import type { PlanWarning } from './clearance';
import { footprint } from './furniture';
import { cornerConflicts } from '../kitchen/cornerAccess';
import { sinkIssues } from '../kitchen/sink';

const zOverlap = (a: { z0: number; z1: number }, b: { z0: number; z1: number }) => Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0) > 1;
const xs = (p: CabinetPart) => {
  const v = p.poly.map((q) => q.x);
  return { x0: Math.min(...v), x1: Math.max(...v) };
};
const xOverlap = (a: CabinetPart, b: CabinetPart) => {
  const p = xs(a);
  const q = xs(b);
  return Math.min(p.x1, q.x1) - Math.max(p.x0, q.x0) > 1;
};

/** Проблемы конструкции одного шкафа (без привязки к плану). */
export function cabinetProblems(f: FurnitureItem, hosted: FurnitureItem[] = []): { key: string; message: string; level: 'critical' | 'note'; ids: string[] }[] {
  const c = cabinetOf(f);
  if (!c) return [];
  const out: { key: string; message: string; level: 'critical' | 'note'; ids: string[] }[] = [];
  const many = c.sections.length > 1;
  const where = (sid: string) => {
    const i = c.sections.findIndex((s) => s.id === sid);
    return !many ? '' : c.corner ? (i === 0 ? ', плечо вдоль стены' : ', боковое плечо') : `, секция ${i + 1}`;
  };
  for (const s of c.sections) {
    const L = sectionStack(f, c, s);
    const err = L && stackError(L);
    if (err) out.push({ key: `cab-zones-${f.id}-${s.id}`, message: `«${f.name}»${where(s.id)}: ${err}`, level: 'critical', ids: [f.id] });
  }
  for (const sp of c.spans ?? []) {
    const err = spanError(c, sp);
    if (err) out.push({ key: `cab-span-${f.id}-${sp.id}`, message: `«${f.name}»: ${err}`, level: 'critical', ids: [f.id] });
    else if (sp.kind === 'door' && sp.opening !== 'sliding') {
      // одна дверь на несколько секций — тяжёлая и широкая
      const w = cabinetParts(f, c).find((p) => p.key === `span:${sp.id}:door:0`);
      const xs = w?.poly.map((q) => q.x) ?? [];
      const dw = xs.length ? Math.max(...xs) - Math.min(...xs) : 0;
      if (dw > 600) out.push({ key: `cab-span-wide-${f.id}-${sp.id}`, message: `«${f.name}»: общая дверь шириной ${Math.round(dw)} мм — шире 600 мм, распашной двери нужны усиленные петли; лучше две двери`, level: 'note', ids: [f.id] });
    }
  }
  const parts = cabinetParts(f, c);
  const shelves = parts.filter((p) => p.role === 'shelf' && p.key.includes(':shelf:'));
  const boxes = parts.filter((p) => p.role === 'drawerBox');
  const seen = new Set<string>();
  // угловой Г: ящики плеч — по реальным контурам (Г-полка, фасады и ручки другого плеча, оба открыты)
  if (c.corner) {
    for (const k of cornerConflicts(f, c)) out.push({ key: `cab-corner-${f.id}-${k.key}`, message: `«${f.name}»: ${k.text}`, level: k.level, ids: [f.id] });
    shelves.length = 0;
  }
  for (const sh of shelves) {
    const hit = boxes.find((b) => b.sectionId === sh.sectionId && zOverlap(sh, b) && xOverlap(sh, b));
    if (hit && sh.sectionId && !seen.has(sh.key)) {
      seen.add(sh.key);
      out.push({ key: `cab-shelf-${f.id}-${sh.key}`, message: `«${f.name}»${where(sh.sectionId)}: ${sh.name.toLowerCase()} пересекает ящик — сдвиньте полку или ящик`, level: 'critical', ids: [f.id] });
    }
  }
  const niches = cabinetNiches(f, c);
  for (const sh of shelves) {
    const g = niches.find((n) => n.section.id === sh.sectionId && sh.z0 < n.z1 - 1 && sh.z1 > n.z0 + 1);
    if (g && !seen.has(sh.key)) {
      seen.add(sh.key);
      out.push({ key: `cab-shelf-niche-${f.id}-${sh.key}`, message: `«${f.name}»${where(g.section.id)}: ${sh.name.toLowerCase()} заходит в нишу под технику`, level: 'critical', ids: [f.id] });
    }
  }
  for (const a of hosted) {
    const g = niches.find((n) => n.niche.id === a.host!.nicheId);
    if (!g) out.push({ key: `cab-host-${a.id}`, message: `«${a.name}»: ниши в «${f.name}» больше нет — техника стоит без привязки`, level: 'note', ids: [a.id, f.id] });
    else {
      const fr = nicheFit(a, g);
      if (fr?.status === 'invalid') out.push({ key: `cab-host-${a.id}`, message: `«${a.name}» не помещается в «${f.name}»: ${fr.problems.map((p) => p.text).join('; ')} — увеличьте нишу, выберите другую технику или выньте её`, level: 'critical', ids: [a.id, f.id] });
      else if (fr?.status === 'warning-unverified' && installSpecOf(a)?.installation === 'freestanding')
        out.push({ key: `cab-host-${a.id}`, message: `«${a.name}» в обрамлении «${f.name}»: по габаритам помещается, монтаж не подтверждён (${fr.unverified.join('; ')})`, level: 'note', ids: [a.id, f.id] });
      for (const msg of fridgeFrontIssues(f, c, g, a)) out.push({ key: `cab-front-${a.id}-${msg.key}`, message: `«${f.name}»: ${msg.text}`, level: msg.level, ids: [a.id, f.id] });
    }
  }
  // стиральная и сушильная колонной (в одной секции одна над другой) — только по паспорту обеих
  const machines = hosted.filter((a) => {
    const s = installSpecOf(a);
    return s && (s.category === 'washer' || s.category === 'dryer');
  });
  for (let i = 0; i < machines.length; i++)
    for (let j = i + 1; j < machines.length; j++) {
      const a = machines[i];
      const b = machines[j];
      if (a.host!.sectionId !== b.host!.sectionId) continue;
      const v = stackVerdict(installSpecOf(a)!, installSpecOf(b)!);
      if (!v.ok) out.push({ key: `cab-stack-${a.id}-${b.id}`, message: `«${f.name}», колонна «${a.name}» + «${b.name}»: ${v.text}`, level: 'note', ids: [a.id, b.id, f.id] });
    }
  return out;
}

/** Проверки всех шкафов варианта — в список ⚠ (раздел «Конструкция мебели»). */
export function cabinetIssues(v: Variant): PlanWarning[] {
  const all = Object.values(v.furniture);
  const out: PlanWarning[] = [];
  for (const f of all) {
    if (!f.cabinet && !cabinetOf(f)) continue;
    const hosted = all.filter((a) => a.host?.cabinetId === f.id);
    for (const p of cabinetProblems(f, hosted)) out.push({ key: p.key, kind: 'cabinet', message: p.message, level: p.level, furnitureIds: p.ids, polygon: footprint(f) });
    // шкаф под мойку: чаша, сифон, шланги, трубы против корпуса, полок и ящиков (на всём ходе), паспорт, коммуникации
    for (const s of sinkIssues(v, f)) out.push({ key: `sink-${f.id}-${s.key}`, kind: 'cabinet', message: `«${f.name}» (под мойку): ${s.text}`, level: s.level, furnitureIds: [f.id], polygon: footprint(f) });
  }
  return out;
}
