import type { Wall } from './types';

/** Настоящая стена «после ремонта»: не условная граница и не под демонтаж (препятствие, в 3D, в комнатах). */
export const isSolidWall = (w: Wall): boolean => w.kind !== 'virtual' && !w.demolish;
