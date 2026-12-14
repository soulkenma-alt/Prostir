import type { Project } from '../model/types';

/** Часть проекта, изменения которой попадают в историю undo/redo. */
export type Doc = Pick<Project, 'variants' | 'activeVariantId' | 'underlay' | 'materials' | 'baselineVariantId'>;

export interface Command {
  label: string;
  apply(p: Project): Project;
  revert(p: Project): Project;
}

export function docOf(p: Project): Doc {
  return { variants: p.variants, activeVariantId: p.activeVariantId, underlay: p.underlay, materials: p.materials, baselineVariantId: p.baselineVariantId };
}

/**
 * Команда-снимок: хранит «до» и «после» документа.
 * Модель неизменяемая, поэтому снимки делят неизменённые части и стоят дёшево.
 * Настройки и видимость слоёв в историю не входят.
 */
export function docChange(label: string, before: Doc, after: Doc): Command {
  return {
    label,
    apply: (p) => ({ ...p, ...after }),
    revert: (p) => ({ ...p, ...before }),
  };
}

export function sameDoc(a: Doc, b: Doc): boolean {
  return a.variants === b.variants && a.activeVariantId === b.activeVariantId && a.underlay === b.underlay && a.materials === b.materials && a.baselineVariantId === b.baselineVariantId;
}

export const HISTORY_LIMIT = 300;

export interface HistoryState {
  past: Command[];
  future: Command[];
}

export function pushCommand(h: HistoryState, cmd: Command): HistoryState {
  const past = [...h.past, cmd];
  if (past.length > HISTORY_LIMIT) past.shift();
  return { past, future: [] };
}
