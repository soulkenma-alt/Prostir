// Выбор языка интерфейса (23.12.2026): первый экран и настройки. Кружочками, названия — на языке, который сейчас включён.
// План сохраняется, страница открывается на новом языке.
import { lang, LANG_NAMES, LANGS, type Lang } from '../i18n/runtime';
import { Icon } from './icons';
import { switchLang } from './useAutosave';

/** Флажок рисунком (эмодзи флагов в Windows не показываются); у русского — белый. */
function Flag({ id }: { id: Lang }) {
  return (
    <svg className="lang-flag" viewBox="0 0 24 16" width={24} height={16} aria-hidden="true">
      {id === 'ru' && <rect width={24} height={16} fill="#ffffff" />}
      {id === 'uk' && (
        <>
          <rect width={24} height={8} fill="#0057b7" />
          <rect y={8} width={24} height={8} fill="#ffd700" />
        </>
      )}
      {id === 'en' && (
        <>
          <rect width={24} height={16} fill="#012169" />
          <path d="M0 0L24 16M24 0L0 16" stroke="#ffffff" strokeWidth={3.2} />
          <path d="M0 0L24 16M24 0L0 16" stroke="#c8102e" strokeWidth={1.2} />
          <path d="M12 0V16M0 8H24" stroke="#ffffff" strokeWidth={5.4} />
          <path d="M12 0V16M0 8H24" stroke="#c8102e" strokeWidth={3.2} />
        </>
      )}
    </svg>
  );
}

/** title — подпись со значком глобуса над списком (на первом экране). */
export function LangSwitch({ title = false }: { title?: boolean }) {
  return (
    <div className="lang-switch" role="radiogroup" aria-label="Язык интерфейса">
      {title && (
        <span className="lang-title">
          <Icon name="globe" size={16} /> Язык
        </span>
      )}
      <div className="lang-list">
        {LANGS.map((id) => (
          <label key={id} className={`lang-option ${id === lang ? 'active' : ''}`}>
            <input type="radio" name="ui-lang" value={id} checked={id === lang} onChange={() => void switchLang(id)} />
            <Flag id={id} />
            {LANG_NAMES[lang][id]}
          </label>
        ))}
      </div>
    </div>
  );
}
