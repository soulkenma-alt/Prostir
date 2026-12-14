// Схематичные миниатюры техники для каталога: у каждого вида прибора свой узнаваемый рисунок (духовка — дверца со стеклом
// и панель управления, холодильник — две двери, варочная — конфорки…). Цвета — те же нейтральные, что у схем шкафов.
import { MODULE_ALIASES, moduleTypeOf } from '../../model/moduleRegistry';
import type { FurnitureItem } from '../../model/types';

const BODY = '#eef1f5';
const LINE = '#8a919b';
const DARK = '#4a4f57';
const GLASS = '#bfe0f5';

/** Вид прибора по типу предмета (null — не прибор). */
export function applianceKind(f: Pick<FurnitureItem, 'type'>): { kind: string; subtype?: string } | null {
  const mt = moduleTypeOf(f);
  if (!mt || !(mt.startsWith('appliance.') || mt.startsWith('plumbing.'))) return null;
  return { kind: mt, subtype: MODULE_ALIASES[f.type]?.subtype };
}

/** Короткое описание прибора для карточки: «Встраиваемый · 600 мм». */
export function applianceNote(f: Pick<FurnitureItem, 'type' | 'width'>): string | null {
  const a = applianceKind(f);
  if (!a) return null;
  const SUB: Record<string, string> = {
    builtin: 'Встраиваемый',
    freestanding: 'Отдельностоящий',
    wide_freestanding: 'Широкий, отдельностоящий',
    induction: 'Индукционная',
    electric: 'Электрическая',
    gas: 'Газовая',
    chimney: 'Купольная',
  };
  const sub = a.subtype ? SUB[a.subtype] : undefined;
  return [sub, `${Math.round(f.width)} мм`].filter(Boolean).join(' · ');
}

const s = { stroke: LINE, strokeWidth: 3, fill: BODY } as const;

/** Миниатюра прибора 100×100 (рисунок по виду, не по размерам). */
export function ApplianceThumb({ kind, subtype, className = 'lib-thumb' }: { kind: string; subtype?: string; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 100 100" aria-hidden="true">
      {draw(kind, subtype)}
    </svg>
  );
}

function knobs(y: number, xs: number[]) {
  return xs.map((x) => <circle key={x} cx={x} cy={y} r={3.5} fill={DARK} />);
}

function draw(kind: string, subtype?: string) {
  switch (kind) {
    case 'appliance.oven':
      return (
        <>
          <rect x={14} y={14} width={72} height={72} rx={3} {...s} />
          <line x1={14} y1={30} x2={86} y2={30} stroke={LINE} strokeWidth={3} />
          {knobs(22, [26, 38, 74])}
          <rect x={44} y={18} width={20} height={8} rx={1} fill={DARK} />
          <rect x={24} y={44} width={52} height={32} rx={3} fill={GLASS} stroke={LINE} strokeWidth={2} />
          <rect x={30} y={36} width={40} height={4} rx={2} fill={DARK} />
        </>
      );
    case 'appliance.microwave':
      return (
        <>
          <rect x={8} y={28} width={84} height={46} rx={4} {...s} />
          <rect x={16} y={36} width={50} height={30} rx={3} fill={GLASS} stroke={LINE} strokeWidth={2} />
          <rect x={72} y={36} width={14} height={7} rx={1} fill={DARK} />
          {[50, 58].map((y) => [75, 83].map((x) => <circle key={`${x}${y}`} cx={x} cy={y} r={2.6} fill={DARK} />))}
        </>
      );
    case 'appliance.fridge':
      if (subtype === 'wide_freestanding')
        return (
          <>
            <rect x={14} y={6} width={72} height={88} rx={5} {...s} />
            <line x1={50} y1={6} x2={50} y2={94} stroke={LINE} strokeWidth={3} />
            <rect x={42} y={30} width={3} height={22} rx={1.5} fill={DARK} />
            <rect x={55} y={30} width={3} height={22} rx={1.5} fill={DARK} />
          </>
        );
      return (
        <>
          <rect x={24} y={6} width={52} height={88} rx={5} {...s} />
          <line x1={24} y1={60} x2={76} y2={60} stroke={LINE} strokeWidth={3} />
          <rect x={66} y={22} width={3} height={24} rx={1.5} fill={DARK} />
          <rect x={66} y={66} width={3} height={18} rx={1.5} fill={DARK} />
        </>
      );
    case 'appliance.hob':
      return (
        <>
          <rect x={10} y={10} width={80} height={80} rx={6} {...s} fill={subtype === 'induction' ? '#5d636b' : BODY} />
          {[
            [32, 32, 12],
            [68, 32, 9],
            [32, 68, 9],
            [68, 68, 12],
          ].map(([cx, cy, r]) => (
            <circle key={`${cx}${cy}`} cx={cx} cy={cy} r={r} fill="none" stroke={subtype === 'induction' ? '#d6dade' : DARK} strokeWidth={3} />
          ))}
        </>
      );
    case 'appliance.cooker':
      return (
        <>
          <rect x={14} y={8} width={72} height={84} rx={3} {...s} />
          {knobs(17, [26, 38, 50, 62, 74])}
          <line x1={14} y1={26} x2={86} y2={26} stroke={LINE} strokeWidth={3} />
          <rect x={30} y={33} width={40} height={4} rx={2} fill={DARK} />
          <rect x={24} y={42} width={52} height={32} rx={3} fill={GLASS} stroke={LINE} strokeWidth={2} />
          <line x1={14} y1={82} x2={86} y2={82} stroke={LINE} strokeWidth={2} />
        </>
      );
    case 'appliance.dishwasher':
      return (
        <>
          <rect x={18} y={10} width={64} height={80} rx={3} {...s} />
          <line x1={18} y1={24} x2={82} y2={24} stroke={LINE} strokeWidth={3} />
          <rect x={56} y={15} width={18} height={5} rx={1} fill={DARK} />
          {knobs(17.5, [28])}
          <rect x={34} y={30} width={32} height={4} rx={2} fill={DARK} />
          {subtype === 'builtin' ? null : <rect x={22} y={84} width={56} height={4} fill={LINE} />}
        </>
      );
    case 'appliance.hood':
      return (
        <>
          <rect x={40} y={8} width={20} height={42} {...s} />
          <path d="M 12 74 L 30 48 L 70 48 L 88 74 Z" {...s} />
          <rect x={12} y={74} width={76} height={8} {...s} />
          {knobs(78, [74, 82])}
        </>
      );
    case 'plumbing.sink':
      return (
        <>
          <rect x={8} y={20} width={84} height={66} rx={6} {...s} />
          <rect x={18} y={36} width={64} height={42} rx={9} fill="#fff" stroke={LINE} strokeWidth={3} />
          <circle cx={50} cy={64} r={3.5} fill={DARK} />
          <circle cx={50} cy={27} r={4} fill={DARK} />
          <path d="M 50 27 L 50 18 Q 50 12 58 12 L 62 12" fill="none" stroke={DARK} strokeWidth={3.5} strokeLinecap="round" />
        </>
      );
    default:
      return <rect x={14} y={14} width={72} height={72} rx={4} {...s} />;
  }
}
