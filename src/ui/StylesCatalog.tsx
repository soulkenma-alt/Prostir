// Раздел «Стили» в «Отделке» (ТЗ §10б, 15.12.2026): готовые стили интерьера карточками и «Мои стили».
// Щелчок по карточке — окно: комнаты и что менять → новый вариант или заменить → уже заданное → применить.
import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { askDeleteStyle, askSaveStyle, myStyles, startApplyStyle, styleSwatches } from '../commands/styleActions';
import { INTERIOR_STYLES, type InteriorStyle } from '../model/interiorStyles';
import { useEditor } from '../store/editor';

function StyleCard({ s }: { s: InteriorStyle }) {
  const materials = useEditor((st) => st.project.materials);
  const colors = styleSwatches({ materials }, s);
  return (
    <button className="style-card" data-item={`style:${s.id}`} onClick={() => startApplyStyle(s)} title={`Применить стиль «${s.name}»`}>
      <span className="style-name">{s.name}</span>
      <span className="style-swatches" aria-hidden>
        {colors.map((c, i) => (
          <span key={i} style={{ background: c }} />
        ))}
      </span>
      <span className="style-hint">{s.hint}</span>
    </button>
  );
}

export function StylesCatalog() {
  const [own, setOwn] = useState<InteriorStyle[]>([]);
  const reload = () => void myStyles().then(setOwn);
  useEffect(reload, []);
  return (
    <div className="style-catalog">
      <p className="muted small">
        Стиль меняет пол, стены, потолок и вид мебели в отмеченных комнатах или во всей квартире — с учётом типа комнаты (в ванной плитка). Перед заменой заданного программа спросит.
      </p>
      <div className="style-list">
        {INTERIOR_STYLES.map((s) => (
          <StyleCard key={s.id} s={s} />
        ))}
      </div>
      <div className="style-section-title">Мои стили</div>
      <div className="style-list">
        {own.map((s) => (
          <div key={s.id} className="style-own-row">
            <StyleCard s={s} />
            <button className="icon-btn" aria-label={`Удалить стиль «${s.name}»`} title="Удалить стиль" onClick={() => askDeleteStyle(s, reload)}>
              <Trash2 size={16} strokeWidth={1.75} aria-hidden />
            </button>
          </div>
        ))}
        {!own.length && <p className="muted small">Пока нет. Сохраните отделку проекта как свой стиль — его можно применить в любом проекте.</p>}
        <button onClick={() => askSaveStyle(reload)}>Сохранить текущую отделку как стиль</button>
      </div>
    </div>
  );
}
