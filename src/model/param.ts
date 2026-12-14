// Параметрическая мебель (не корпусная): диваны, кровати, столы, стулья, зеркала, сантехника, декор…
// Предмет хранит семейство, готовую конфигурацию и только те параметры, что отличаются от неё; состояния механизмов —
// отдельно (сложен / разложен, ящики выдвинуты). Корпусная мебель по-прежнему — CabinetSpec (model/cabinet.ts).
// Только данные — без React, Konva, three. Геометрия семейств — geometry/families.
import type { Id } from './types';

export type ParamValue = number | string | boolean;
export type ParamValues = Record<string, ParamValue>;

export interface ParamSpec {
  /** Семейство ('sofa', 'bed', 'table'…). */
  family: string;
  /** Готовая конфигурация семейства ('straight', 'corner', 'sofaBed'…). */
  config: string;
  /** Параметры, заданные пользователем поверх конфигурации. */
  v: ParamValues;
  /** Свои параметры отдельного элемента (ключ элемента — подушка «seat:1», ящик «drawer:0», полотно «panel:1»). */
  parts?: Record<string, ParamValues>;
  /** Состояния механизмов (ключ — из семейства: unfold, drawers, lift…). */
  state?: ParamValues;
}

/** Предмет, к которому привязан (окно для стола-подоконника и штор). */
export interface OpeningLink {
  openingId: Id;
}
