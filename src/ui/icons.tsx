// Значки интерфейса (ТЗ v2 §16): Lucide + свои технические в той же сетке 24×24, stroke 1.75, currentColor.
// Значки на самом плане (∟, 🔒, ∥, ⊥ у углов и стен) — техническая графика Konva, здесь не участвуют.
import type { SVGProps } from 'react';
import {
  AppWindow,
  ArrowLeft,
  Bath,
  Box,
  BrickWall,
  Cable,
  Calculator,
  ChefHat,
  ChevronLeft,
  ChevronRight,
  CircleDashed,
  CircleHelp,
  Copy,
  DoorOpen,
  Ellipsis,
  Expand,
  Eye,
  EyeOff,
  Fan,
  Flame,
  FolderOpen,
  Gauge,
  Globe,
  Grid2x2,
  Hand,
  Heater,
  Layers,
  Lock,
  LockOpen,
  Lightbulb,
  ListTree,
  Maximize,
  Minimize,
  Minus,
  MousePointer2,
  Network,
  PanelRightClose,
  PanelRightOpen,
  Pentagon,
  Pin,
  PinOff,
  Plug,
  PlugZap,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Route,
  Ruler,
  Scissors,
  Search,
  Settings,
  Sofa,
  Square,
  SquareDashed,
  SquareDashedMousePointer,
  SquareStack,
  ThermometerSun,
  ToggleLeft,
  Trash2,
  TriangleAlert,
  Undo2,
  Waves,
  Wind,
  X,
  Droplet,
  Zap,
  type LucideIcon,
} from 'lucide-react';

/** Свои технические значки (docs/TZ-V2/code/TechnicalIcons.tsx + svg/tools, svg/engineering). Пути в сетке 24×24. */
const TECH = {
  'numeric-dimension': 'M2 4H22V17H2Z M6 8H8V13 M12 8H16L12 13H16 M3 20V22M21 20V22M3 21H21',
  'fit-plan': 'M3 8V3H8 M16 3H21V8 M21 16V21H16 M8 21H3V16 M7 7H17V17H7Z M7 12H17M12 7V12',
  'expand-cabinet': 'M3 5H15V21H3Z M3 10H15M3 15H15 M7 8H11M7 13H11M7 18H11 M17 3H22V8M22 3L16 9',
  'project-variants': 'M3 3H15V15H3Z M9 9H21V21H9Z M12 15L15 18L19 13',
  'parallel-wall': 'M3 5H21M3 19H21 M7 10V14M17 10V14 M7 12H17M10 9L7 12L10 15 M14 9L17 12L14 15',
  'split-room': 'M3 3H21V21H3Z M12 3V21 M9 9H6M6 9L8 7M6 9L8 11 M15 15H18M18 15L16 13M18 15L16 17',
  /** Граница без стены — пунктир. */
  boundary: 'M3 21L5 19M7 17L9 15M11 13L13 11M15 9L17 7M19 5L21 3',
  /** Стена — две параллельные линии с торцами. */
  wall: 'M3 9H21V15H3Z M7 9L3 13 M13 9L7 15 M19 9L13 15 M21 11L17 15',
  window: 'M3 9H21V15H3Z M3 12H21 M9 9V15M15 9V15',
  door: 'M3 20H8 M16 20H21 M8 20V5 M8 5A15 15 0 0 1 21 18',
  passage: 'M3 20V6H21V20 M7 20V10H17V20',
  hole: 'M3 4H21V20H3Z M12 12m-4 0a4 4 0 1 0 8 0a4 4 0 1 0 -8 0',
  niche: 'M3 4H21V20H3Z M7 8H17V16H7Z M7 8L9 10M17 8L15 10M7 16L9 14M17 16L15 14',
  /** Короб / шахта — квадрат со штриховкой. */
  shaft: 'M4 4H20V20H4Z M4 10L10 4M4 16L16 4M8 20L20 8M14 20L20 14',
  /** Колонна — круг в квадрате сечения. */
  column: 'M4 4H20V20H4Z M12 12m-5 0a5 5 0 1 0 10 0a5 5 0 1 0 -10 0',
  /** Балка — потолок и брус под ним на стенах. */
  beam: 'M3 4H21 M5 4V9H19V4 M3 4V20 M21 4V20',
  floorLevel: 'M3 18H11V12H21 M16 9V4 M14 6L16 4L18 6',
  ceilingLevel: 'M3 6H11V12H21 M16 15V20 M14 18L16 20L18 18',
  socket: 'M12 12m-7 0a7 7 0 1 0 14 0a7 7 0 1 0 -14 0 M9 10V14M15 10V14',
  heatedFloor: 'M3 19H21 M5 15C7 13 9 17 11 15S15 13 17 15S19 17 21 15 M5 10C7 8 9 12 11 10S15 8 17 10S19 12 21 10',
  radiator: 'M4 6V18M8 6V18M12 6V18M16 6V18M20 6V18 M3 9H21M3 15H21',
  sewer: 'M4 4V14A6 6 0 0 0 10 20H20 M8 4V14A2 2 0 0 0 10 16H20',
  board: 'M4 3H20V21H4Z M8 7H16 M8 11H16 M8 15H12',
  rj45: 'M5 6H19V18H5Z M9 10V14M12 10V14M15 10V14 M10 18V21H14V18',
  elevation: 'M3 4H21V20H3Z M3 16H21 M7 16V10H11V16 M14 8H18V12H14Z',
  view3d: 'M12 3L20 7.5V16.5L12 21L4 16.5V7.5Z M12 12L20 7.5M12 12V21M12 12L4 7.5',
  plan2d: 'M3 3H21V21H3Z M3 12H12V21 M12 3V8',
  fillSquare: 'M5 5H19V19H5Z',
  drawers: 'M4 3H20V21H4Z M4 9H20M4 15H20 M10 6H14M10 12H14M10 18H14',
} as const;

const LUCIDE = {
  select: MousePointer2,
  marquee: SquareDashedMousePointer,
  pan: Hand,
  measure: Ruler,
  rect: Square,
  roomPoly: Pentagon,
  split: Scissors,
  furniture: Sofa,
  eng: PlugZap,
  globe: Globe,
  finish: Layers,
  route: Route,
  cable: Cable,
  plug: Plug,
  light: Lightbulb,
  switch: ToggleLeft,
  fan: Fan,
  wind: Wind,
  gas: Flame,
  heater: Heater,
  water: Droplet,
  waves: Waves,
  thermostat: ThermometerSun,
  gauge: Gauge,
  network: Network,
  zap: Zap,
  groups: ListTree,
  kitchen: ChefHat,
  bath: Bath,
  stack: SquareStack,
  dashed: SquareDashed,
  dashedCircle: CircleDashed,
  appWindow: AppWindow,
  doorOpen: DoorOpen,
  brickWall: BrickWall,
  box: Box,
  tiles: Grid2x2,
  estimate: Calculator,
  undo: Undo2,
  redo: Redo2,
  file: FolderOpen,
  warning: TriangleAlert,
  settings: Settings,
  help: CircleHelp,
  fullscreen: Maximize,
  exitFullscreen: Minimize,
  pin: Pin,
  unpin: PinOff,
  close: X,
  layers: Layers,
  zoomIn: Plus,
  zoomOut: Minus,
  rotateLeft: RotateCcw,
  rotateRight: RotateCw,
  copy: Copy,
  trash: Trash2,
  collapsePanel: PanelRightClose,
  expandPanel: PanelRightOpen,
  search: Search,
  back: ArrowLeft,
  prev: ChevronLeft,
  next: ChevronRight,
  more: Ellipsis,
  expand: Expand,
  show: Eye,
  hide: EyeOff,
  lock: Lock,
  unlock: LockOpen,
} satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof LUCIDE | keyof typeof TECH;

export const ICON_NAMES: IconName[] = [...(Object.keys(LUCIDE) as IconName[]), ...(Object.keys(TECH) as IconName[])];

export function isIconName(s: string): s is IconName {
  return s in LUCIDE || s in TECH;
}

/** Значок интерфейса: 16 / 20 / 24 px, цвет — currentColor. Подпись даёт кнопка (title / aria-label), сам значок скрыт от чтения. */
export function Icon({ name, size = 20, ...rest }: { name: IconName; size?: 16 | 18 | 20 | 24 } & Omit<SVGProps<SVGSVGElement>, 'name'>) {
  if (name in TECH)
    return (
      <svg
        className="ui-icon"
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
        {...rest}
      >
        <path d={TECH[name as keyof typeof TECH]} />
      </svg>
    );
  const L = LUCIDE[name as keyof typeof LUCIDE];
  return <L className="ui-icon" size={size} strokeWidth={1.75} aria-hidden focusable={false} />;
}
