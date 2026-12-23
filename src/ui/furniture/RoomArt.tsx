// Рисунки плиток первого экрана каталога (12.12.2026): помещения и типы — простые линейные схемы в стиле миниатюр мебели
// (контур currentColor, светлая заливка), чтобы помещение узнавалось с одного взгляда. Нет рисунка — значок.
import type { ReactNode } from 'react';

const F = 'var(--art-fill, #eef2f8)';
const W = '#fff';

const sofa = (
  <>
    <rect x="10" y="16" width="44" height="14" rx="3" fill={F} />
    <rect x="6" y="20" width="8" height="14" rx="3" fill={W} />
    <rect x="50" y="20" width="8" height="14" rx="3" fill={W} />
    <rect x="14" y="24" width="36" height="10" rx="2" fill={W} />
    <path d="M10 34v4M54 34v4" />
  </>
);
const bed = (
  <>
    <rect x="8" y="14" width="48" height="20" rx="2" fill={F} />
    <rect x="8" y="10" width="6" height="28" rx="1.5" fill={W} />
    <rect x="16" y="16" width="10" height="7" rx="2" fill={W} />
    <rect x="16" y="25" width="10" height="7" rx="2" fill={W} />
    <path d="M30 14v20" />
  </>
);
const table = (
  <>
    <rect x="12" y="16" width="40" height="5" rx="1" fill={F} />
    <path d="M16 21v17M48 21v17" />
    <rect x="4" y="22" width="7" height="8" rx="1.5" fill={W} />
    <path d="M5 30v8M10 30v8" />
    <rect x="53" y="22" width="7" height="8" rx="1.5" fill={W} />
    <path d="M54 30v8M59 30v8" />
  </>
);
const chair = (
  <>
    <rect x="24" y="6" width="16" height="16" rx="2" fill={F} />
    <rect x="22" y="22" width="20" height="5" rx="1.5" fill={W} />
    <path d="M24 27v11M40 27v11" />
  </>
);
const wardrobe = (
  <>
    <rect x="16" y="4" width="32" height="34" rx="1.5" fill={F} />
    <path d="M32 4v34M29 18v6M35 18v6M16 38v2M48 38v2" />
  </>
);
const kitchen = (
  <>
    <rect x="6" y="20" width="52" height="18" rx="1" fill={F} />
    <path d="M6 24h52M24 24v14M42 24v14" />
    <rect x="8" y="4" width="16" height="10" rx="1" fill={W} />
    <rect x="40" y="4" width="16" height="10" rx="1" fill={W} />
    <path d="M28 12h8l-1.5 5h-5z" fill={W} />
    <path d="M32 31v2M50 31v2M15 31v2" />
  </>
);
const bath = (
  <>
    <path d="M6 20h52v6a10 10 0 0 1-10 10H16A10 10 0 0 1 6 26z" fill={F} />
    <path d="M10 36l-2 4M54 36l2 4M12 20V9a4 4 0 0 1 8 0v1" />
    <path d="M17 12h6" />
  </>
);
const kids = (
  <>
    <rect x="6" y="18" width="34" height="14" rx="2" fill={F} />
    <path d="M6 14v24M40 14v24M6 18h34" />
    <rect x="44" y="26" width="14" height="12" rx="1.5" fill={W} />
    <circle cx="51" cy="16" r="5" fill={W} />
    <path d="M47 16h8" />
  </>
);
const hall = (
  <>
    <path d="M12 6h40" />
    <path d="M18 6v6M32 6v6M46 6v6" />
    <path d="M14 14c2 8 6 10 8 10M30 14c0 6 2 9 4 10" />
    <rect x="10" y="28" width="44" height="10" rx="1.5" fill={F} />
    <path d="M10 33h44" />
  </>
);
const office = (
  <>
    <rect x="6" y="16" width="38" height="4" rx="1" fill={F} />
    <path d="M9 20v18M41 20v18" />
    <rect x="16" y="6" width="16" height="10" rx="1" fill={W} />
    <rect x="48" y="14" width="10" height="10" rx="2" fill={W} />
    <path d="M47 26h12M53 26v8M48 38l5-4 5 4" />
  </>
);
const balcony = (
  <>
    <path d="M6 22h52M6 38h52M10 22v16M18 22v16M26 22v16M34 22v16M42 22v16M50 22v16" />
    <rect x="40" y="10" width="12" height="9" rx="1" fill={F} />
    <path d="M44 10c-2-4 0-7 2-8M48 10c2-4 1-6 0-7" />
  </>
);
const fridge = (
  <>
    <rect x="12" y="4" width="18" height="34" rx="2" fill={F} />
    <path d="M12 16h18M26 8v5M26 20v6" />
    <rect x="36" y="16" width="20" height="22" rx="2" fill={W} />
    <circle cx="46" cy="28" r="6" fill={F} />
    <path d="M38 20h6" />
  </>
);
const mirror = (
  <>
    <ellipse cx="32" cy="18" rx="12" ry="15" fill={F} />
    <path d="M26 12l6-4M27 18l9-7" />
    <path d="M24 32l-4 7M40 32l4 7" />
  </>
);
const sport = (
  <>
    <path d="M10 4v34M26 4v34M10 10h16M10 18h16M10 26h16M10 34h16" />
    <circle cx="46" cy="30" r="8" fill={F} />
    <path d="M38 30h16M46 22c-3 5-3 11 0 16" />
  </>
);
const plant = (
  <>
    <path d="M24 28h16l-2 10H26z" fill={F} />
    <path d="M32 28V14M32 20c-6-2-9-7-9-12 5 1 8 5 9 12M32 16c5-2 8-6 8-11-5 1-7 5-8 11" />
  </>
);
const star = <path d="M32 4l5.6 11.6 12.7 1.7-9.3 8.8 2.3 12.6L32 32.6l-11.3 6.1L23 26.1l-9.3-8.8 12.7-1.7z" fill={F} />;

const ART: Record<string, ReactNode> = {
  kitchen,
  living: sofa,
  bedroom: bed,
  kids,
  hall,
  bath,
  office,
  balcony,
  storage: wardrobe,
  soft: sofa,
  beds: bed,
  tables: table,
  chairs: chair,
  appliances: fridge,
  plumbing: bath,
  mirrors: mirror,
  sport,
  decor: plant,
  my: star,
};

/** Рисунок плитки по ключу раздела (последняя часть id: kitchen, bedroom…); null — рисунка нет. */
export function RoomArt({ id, office }: { id: string; office?: 'chair' }): ReactNode {
  const art = office === 'chair' ? chair : ART[id];
  if (!art) return null;
  return (
    <svg className="room-art" viewBox="0 0 64 44" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
      {art}
    </svg>
  );
}
