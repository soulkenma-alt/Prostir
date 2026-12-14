// Операции со столешницами. Чистые функции: Variant → Variant.
import type { Countertop, Id, Variant } from './types';

export function addCountertop(v: Variant, c: Countertop): Variant {
  return { ...v, countertops: { ...(v.countertops ?? {}), [c.id]: c } };
}

export function updateCountertop(v: Variant, id: Id, patch: Partial<Countertop>): Variant {
  const c = v.countertops?.[id];
  if (!c) return v;
  return { ...v, countertops: { ...v.countertops, [id]: { ...c, ...patch, id } } };
}

export function deleteCountertops(v: Variant, ids: Id[]): Variant {
  const countertops = { ...(v.countertops ?? {}) };
  for (const id of ids) delete countertops[id];
  return { ...v, countertops };
}
