// Раздел «Стили» в «Отделке» (ТЗ §10б, 15.12.2026; гаммы и рисунки — 22.12.2026): стиль — карточка с рисунком комнаты и кружками гамм.
// Щелчок по карточке — окно: комнаты и что менять → новый вариант или заменить → уже заданное → применить.
import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { askDeleteStyle, askSaveStyle, myStyles, startApplyStyle, styleColors } from '../commands/styleActions';
import { INTERIOR_STYLES, tonesOf, withTone, type InteriorStyle } from '../model/styles/interiorStyles';
import { STYLE_MOODS, type StyleMood } from '../model/styles/styleTones';
import { useEditor } from '../store/editor';

const LINE = 'rgba(0, 0, 0, 0.18)';

/** Гостиная, кухня и ванная в цветах стиля. */
function StylePicture({ s }: { s: InteriorStyle }) {
  const materials = useEditor((st) => st.project.materials);
  const c = styleColors({ materials }, s);
  const door = (x: number, y: number, w: number, h: number, fill: string, k: string) => (
    <g key={k}>
      <rect x={x} y={y} width={w} height={h} fill={fill} stroke={LINE} strokeWidth={0.6} />
      {c.frame && <rect x={x + 2.5} y={y + 2.5} width={w - 5} height={h - 5} fill="none" stroke={LINE} strokeWidth={0.6} />}
      <rect x={x + w - 3} y={y + h / 2 - 3} width={1.2} height={6} fill={c.handle} />
    </g>
  );
  return (
    <svg className="style-picture" viewBox="0 0 240 96" aria-hidden="true">
      {/* гостиная */}
      <rect x={0} y={0} width={104} height={72} fill={c.wall} />
      <rect x={0} y={72} width={104} height={24} fill={c.floor} />
      {c.tiled ? (
        <path d="M0 84H104M26 72v24M52 72v24M78 72v24" stroke={LINE} strokeWidth={0.6} />
      ) : (
        [78, 84, 90].map((y) => <path key={y} d={`M0 ${y}H104M${(y * 7) % 90} ${y}v6M${(y * 7 + 45) % 90} ${y}v6`} stroke={LINE} strokeWidth={0.6} />)
      )}
      <rect x={34} y={14} width={34} height={20} fill="#ffffff" stroke={c.wood} strokeWidth={2.5} />
      <path d="M39 30l8-9 6 6 4-4 6 7z" fill={c.soft} opacity={0.7} />
      <rect x={24} y={46} width={54} height={18} rx={4} fill={c.soft} stroke={LINE} strokeWidth={0.6} />
      <rect x={18} y={54} width={66} height={16} rx={4} fill={c.soft} stroke={LINE} strokeWidth={0.6} />
      <path d="M51 47v11M26 58h50" stroke={LINE} strokeWidth={0.8} />
      <path d="M24 70v6M78 70v6" stroke={c.wood} strokeWidth={2.5} />
      <path d="M94 34v42M89 76h10" stroke={c.metal} strokeWidth={1.6} />
      <path d="M87 36l3-12h8l3 12z" fill="#fff6dd" stroke={c.metal} strokeWidth={0.8} />
      {/* кухня */}
      <rect x={104} y={0} width={88} height={78} fill={c.kitchenWall} />
      <rect x={104} y={76} width={88} height={20} fill={c.kitchenFloor} />
      <path d="M104 86h88M126 76v20M148 76v20M170 76v20" stroke={LINE} strokeWidth={0.6} />
      {[0, 1, 2, 3].map((k) => door(110 + k * 19, 10, 19, 22, c.upper, `u${k}`))}
      {[0, 1, 2, 3].map((k) => door(110 + k * 19, 50, 19, 26, c.lower, `l${k}`))}
      <rect x={108} y={46} width={80} height={4} fill={c.top} stroke={LINE} strokeWidth={0.6} />
      {/* ванная */}
      <rect x={192} y={0} width={48} height={78} fill={c.wetWall} />
      <path d="M192 13h48M192 26h48M192 39h48M192 52h48M192 65h48M208 0v78M224 0v78" stroke={LINE} strokeWidth={0.6} />
      <rect x={192} y={76} width={48} height={20} fill={c.wetFloor} />
      <path d="M192 86h48M216 76v20" stroke={LINE} strokeWidth={0.6} />
      <path d="M197 54h38v8q0 12-10 12h-18q-10 0-10-12z" fill="#ffffff" stroke={LINE} strokeWidth={0.8} />
      <path d="M203 54v-8h6" fill="none" stroke={c.metal} strokeWidth={2} />
      {/* потолок и границы */}
      <rect x={0} y={0} width={192} height={5} fill={c.ceiling} />
      <path d="M104 0v96M192 0v96" stroke="#ffffff" strokeWidth={2.5} />
    </svg>
  );
}

function StyleCard({ s, mood }: { s: InteriorStyle; mood?: StyleMood }) {
  const materials = useEditor((st) => st.project.materials);
  const tones = tonesOf(s);
  const [picked, setPicked] = useState<string | null>(null);
  // выбран отбор «Тёмные» — карточка сразу в такой гамме; своя выбранная гамма важнее, если она подходит
  const fits = tones.filter((t) => !mood || t.mood === mood);
  const tone = fits.find((t) => t.id === picked) ?? fits[0];
  const shown = tone ? withTone(s, tone.id) : s;
  return (
    <div className="style-card">
      <button className="style-main" data-item={`style:${shown.id}`} onClick={() => startApplyStyle(shown)} title={`Применить стиль «${shown.name}»`}>
        <StylePicture s={shown} />
        <span className="style-name">{s.name}</span>
        <span className="style-hint">{shown.hint}</span>
      </button>
      {tones.length > 1 && (
        <div className="style-tones" role="group" aria-label={`Гамма стиля «${s.name}»`}>
          {fits.map((t) => {
            const c = styleColors({ materials }, withTone(s, t.id));
            return (
              <button key={t.id} className="style-tone" aria-pressed={t === tone} aria-label={t.name} title={t.name} onClick={() => setPicked(t.id)}>
                <span style={{ background: `conic-gradient(${c.wall} 0 33.3%, ${c.lower} 0 66.6%, ${c.soft} 0)` }} />
              </button>
            );
          })}
          <span className="style-tone-name">{tone.name}</span>
        </div>
      )}
    </div>
  );
}

export function StylesCatalog() {
  const [own, setOwn] = useState<InteriorStyle[]>([]);
  const [mood, setMood] = useState<StyleMood | undefined>();
  const reload = () => void myStyles().then(setOwn);
  useEffect(reload, []);
  const list = INTERIOR_STYLES.filter((s) => !mood || tonesOf(s).some((t) => t.mood === mood));
  return (
    <div className="style-catalog">
      <p className="muted small">Кружки под рисунком — гаммы стиля. Щелчок по рисунку — применить к комнатам: перед заменой программа спросит.</p>
      <div className="style-moods" role="group" aria-label="Какие гаммы показать">
        <button aria-pressed={!mood} onClick={() => setMood(undefined)}>
          Все
        </button>
        {STYLE_MOODS.map((m) => (
          <button key={m.id} aria-pressed={mood === m.id} onClick={() => setMood(m.id)}>
            {m.name}
          </button>
        ))}
      </div>
      <div className="style-list">
        {list.map((s) => (
          <StyleCard key={s.id} s={s} mood={mood} />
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
