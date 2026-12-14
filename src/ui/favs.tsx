// Избранные материалы (материалы отделки и декоры мебели) — помнит браузер (uiPrefs.favMaterials), общее для меню «Отделки» и выбора материала.
import { useState } from 'react';
import { Star } from 'lucide-react';
import { loadPrefs, savePrefs } from '../store/uiPrefs';

export function useFavs() {
  const [fav, setFav] = useState<string[]>(() => loadPrefs().favMaterials ?? []);
  const toggle = (id: string) => {
    const cur = loadPrefs().favMaterials ?? [];
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    setFav(next);
    savePrefs({ favMaterials: next });
  };
  return { fav, toggle };
}

export function StarButton({ on, onClick, name }: { on: boolean; onClick: () => void; name: string }) {
  return (
    <button
      className={`star-btn ${on ? 'on' : ''}`}
      onClick={onClick}
      aria-pressed={on}
      aria-label={on ? `Убрать «${name}» из избранного` : `«${name}» в избранное`}
      title={on ? 'Убрать из избранного' : 'В избранное'}
    >
      <Star size={15} strokeWidth={1.75} fill={on ? 'currentColor' : 'none'} aria-hidden />
    </button>
  );
}
