// Наборы экспорта PNG одной кнопкой и признак сантехники (14.12.2026). Без Konva — для тестов и окна экспорта.
import { paramOf } from '../geometry/families/core';
import { catalogEntry } from '../model/catalog';
import type { FurnitureItem } from '../model/types';
import type { ExportLayers, PngOptions } from './exportPng';

/** Сантехника для набора «Сантехника»: ванна, душ, унитаз, раковина, смеситель, шторки, мойка, стиральная машина. */
const PLUMBING_FAMILIES = new Set(['bath', 'shower', 'toilet', 'basin', 'faucet', 'screen', 'showerSystem']);
export function isPlumbingItem(f: FurnitureItem): boolean {
  const fam = paramOf(f)?.family;
  return (fam !== undefined && PLUMBING_FAMILIES.has(fam)) || catalogEntry(f.type)?.sub === 'Сантехника' || /sink|washer|basin|bidet/i.test(f.type);
}

export type ExportPreset = 'measure' | 'furniture' | 'electric' | 'plumbing' | 'floor';
export const EXPORT_PRESETS: { id: ExportPreset; name: string; hint: string }[] = [
  { id: 'measure', name: 'Обмерный план', hint: 'Стены, двери и окна, размеры комнат и привязки проёмов, названия и площади; без мебели, комнаты белые' },
  { id: 'furniture', name: 'Расстановка мебели', hint: 'Стены, двери и окна, мебель, столешницы, названия, размеры комнат' },
  { id: 'electric', name: 'Электрика', hint: 'Стены, двери и окна, мебель бледно, электрика с привязками точек' },
  { id: 'plumbing', name: 'Сантехника', hint: 'Стены, двери и окна, сантехника, остальная мебель бледно, вода и канализация с привязками' },
  { id: 'floor', name: 'Отделка пола', hint: 'Стены, покрытия и раскладка, перепады, названия и площади' },
];

/** Набор одной кнопкой: слои, цвета комнат, бледная мебель. */
export function presetOptions(p: ExportPreset): Pick<PngOptions, 'layers' | 'roomColors' | 'fade'> {
  const none: ExportLayers = { underlay: false, walls: true, roomFill: false, roomLabels: false, furniture: false, countertops: false, electric: false, plumbing: false, heating: false, radiators: false, vent: false, finish: false, dimensions: false, ties: false };
  switch (p) {
    case 'measure':
      return { layers: { ...none, roomFill: true, roomLabels: true, dimensions: true, ties: true }, roomColors: 'white', fade: undefined };
    case 'furniture':
      return { layers: { ...none, roomFill: true, roomLabels: true, furniture: true, countertops: true, dimensions: true }, roomColors: 'color', fade: undefined };
    case 'electric':
      return { layers: { ...none, roomFill: true, furniture: true, countertops: true, electric: true, ties: true }, roomColors: 'white', fade: 'all' };
    case 'plumbing':
      return { layers: { ...none, roomFill: true, furniture: true, countertops: true, plumbing: true, ties: true }, roomColors: 'white', fade: 'nonPlumbing' };
    case 'floor':
      return { layers: { ...none, roomLabels: true, finish: true }, roomColors: 'white', fade: undefined };
  }
}

