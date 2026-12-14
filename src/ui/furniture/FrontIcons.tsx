// Рисунки фасадов для кнопок выбора (ТЗ v2 §10: «Выбор кнопками с SVG, не таблицей»; рисунки — docs/TZ-V2/svg/fronts).
import type { ZoneKind } from '../../model/cabinet';
import type { OpeningChoice } from './ZoneTreeUI';

export type FrontIconName = 'drawer' | 'fixed' | 'flap' | 'hinged-left' | 'hinged-right' | 'two' | 'lift' | 'open' | 'sliding' | 'niche';

const PATHS: Record<FrontIconName, { d: string; dash?: string; bold?: string }> = {
  drawer: { d: 'M30 24H60 M45 44V66 M39 60L45 66L51 60' },
  fixed: { d: 'M12 10L78 80 M78 10L12 80' },
  flap: { d: '', dash: 'M12 80L45 10L78 80', bold: 'M30 20H60' },
  'hinged-left': { d: '', dash: 'M12 10L78 45L12 80', bold: 'M68 36V54' },
  'hinged-right': { d: '', dash: 'M78 10L12 45L78 80', bold: 'M22 36V54' },
  two: { d: 'M45 10V80', dash: 'M12 10L45 45L12 80 M78 10L45 45L78 80', bold: 'M39 38V52 M51 38V52' },
  lift: { d: '', dash: 'M12 10L45 80L78 10', bold: 'M30 70H60' },
  open: { d: 'M12 45H78', dash: 'M12 10H78' },
  sliding: { d: 'M45 10V80 M22 35H38L32 29 M38 35L32 41 M68 55H52L58 49 M52 55L58 61' },
  niche: { d: 'M22 22H68V68H22Z M30 30H60' },
};

export function FrontIcon({ name, size = 28 }: { name: FrontIconName; size?: number }) {
  const p = PATHS[name];
  return (
    <svg className="front-icon" width={size} height={size} viewBox="0 0 90 90" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="12" y="10" width="66" height="70" />
      {p.d && <path d={p.d} />}
      {p.dash && <path d={p.dash} strokeDasharray="3 2" />}
      {p.bold && <path d={p.bold} strokeWidth={3} />}
    </svg>
  );
}

export const KIND_ICON: Record<ZoneKind, FrontIconName> = { drawer: 'drawer', door: 'hinged-left', flap: 'flap', open: 'open', blind: 'fixed', niche: 'niche', split: 'sliding' };
export const OPENING_ICON: Record<OpeningChoice, FrontIconName> = { left: 'hinged-left', right: 'hinged-right', two: 'two', up: 'lift', down: 'flap', sliding: 'sliding', none: 'open' };
