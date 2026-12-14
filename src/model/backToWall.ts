// Какая мебель у стены сама разворачивается спинкой к ней: корпусная с задней стенкой, обрамление холодильника (задней стенки нет,
// но сторона к стене однозначна — за холодильником) и отдельностоящая техника (холодильник, стиральная, плита…).
// Сантехника (ванна, унитаз, биде, раковина, душевая кабина, полотенцесушитель, настенный смеситель) — тоже (12.12.2026).
// Столы, стулья, кровати — нет (только параллельно стене).
import { applianceBase } from './appliance';
import { inCounter, isFridgeSurround } from './kitchenAppliance';
import { catalogEntry } from './catalog';
import type { FurnitureItem } from './types';

/** Сантехника, которая стоит спинкой к стене: семейство → какие конфигурации (нет списка — все). */
const PLUMBING_BACK: Record<string, string[] | null> = {
  bath: ['straight', 'corner'],
  toilet: null,
  basin: ['pedestal', 'wall'],
  shower: ['tray', 'cabin', 'enclosure'],
  showerSystem: null,
  towelRail: null,
  faucet: ['basinWall', 'bathWall'],
};

/** Без спинки (13.12.2026): у стены только параллельно — столы (кроме письменных), стулья, табуреты, пуфы, ковры, шторы, растения. */
const NO_BACK_FAMILIES = new Set(['rug', 'curtain', 'chair', 'plant', 'table', 'stepTable', 'toyBox', 'clock', 'picture', 'glassPanel']);
const NO_BACK_SYMBOLS = new Set(['table', 'tableRound', 'coffeeTable', 'chair', 'stool', 'rug', 'plant']);
const NO_BACK_TYPES = new Set(['pouf', 'coffeeTable', 'table.side', 'bench', 'kids.chair', 'crib', 'kids.toyBox']);

/**
 * Спинкой к стене (13.12.2026 — вся мебель со спинкой): кровать изголовьем, диваны, кресла, тумбы, комоды, шкафы, стеллажи,
 * письменные столы, техника и сантехника. Варочная и мойка в столешнице — по своей стене (counterItemFacing).
 */
export function turnsBackToWall(f: FurnitureItem): boolean {
  if (isFridgeSurround(f)) return true;
  if (inCounter(f)) return false;
  const e = catalogEntry(f.type);
  if (NO_BACK_TYPES.has(f.type)) return false;
  // письменный стол — к стене; обеденный, журнальный — нет
  if (e?.symbol === 'desk') return true;
  const p = f.param ?? e?.param;
  if (p) {
    // отдельностоящая ванна — посреди комнаты
    if (p.family === 'bath') return PLUMBING_BACK.bath!.includes(p.config);
    if (p.family in PLUMBING_BACK) return true;
    if (NO_BACK_FAMILIES.has(p.family)) return false;
    if (p.family === 'bench' && p.config !== 'shoe') return false;
    return true;
  }
  if (e && NO_BACK_SYMBOLS.has(e.symbol)) return false;
  const a = applianceBase(f);
  if (a && a.category === 'hob') return false;
  return true;
}
