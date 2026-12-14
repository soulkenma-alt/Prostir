// Статус предмета при перепланировке (п. 17): относительно исходной планировки — остаётся / переносится / новый.
// Показывается, только если исходная отмечена и открыт другой вариант.
import { returnToBase } from '../../commands/furnitureStatusActions';
import { getActiveVariant } from '../../model/factory';
import { FURN_STATUS_NAMES, furnitureDiff, furnitureStatusOf } from '../../model/furnitureStatus';
import type { FurnitureItem } from '../../model/types';
import { useEditor } from '../../store/editor';

export function FurnitureStatusLine({ f }: { f: FurnitureItem }) {
  const project = useEditor((s) => s.project);
  const plan = getActiveVariant(project);
  const base = project.variants.find((v) => v.id === project.baselineVariantId);
  const st = furnitureStatusOf(base, plan, f.id);
  if (!st || !base) return null;
  const from = st === 'move' ? furnitureDiff(base, plan).from[f.id] : undefined;
  const dist = from ? Math.round(Math.hypot(f.x - from.x, f.y - from.y)) : 0;
  return (
    <p className={`small furn-status furn-status-${st}`}>
      По сравнению с исходной «{base.name}»: <b>{FURN_STATUS_NAMES[st].toLowerCase()}</b>
      {from && (
        <>
          {dist > 0 ? ` на ${dist} мм` : ''}
          {Math.round(from.rotation) !== Math.round(f.rotation) ? `, поворот ${Math.round(from.rotation)}° → ${Math.round(f.rotation)}°` : ''}.{' '}
          <button className="link-btn" onClick={() => returnToBase(f.id)}>
            Вернуть на исходное место
          </button>
        </>
      )}
      {st === 'new' && ' — добавлена в этом варианте'}
    </p>
  );
}
