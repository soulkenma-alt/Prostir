// «Место в стене» (20.12.2026): где в толще стены стоит рама окна или коробка двери. Стены старых домов — 400–600 мм,
// а окно — 70: блок ставится у одной грани, посередине или на заданном расстоянии, остальное — откосы и подоконник.
import { updateOpeningAction } from '../commands/actions';
import { getDerived, type NamedRoom } from '../geometry/derived';
import { doorMechanism } from '../geometry/walls/doors';
import { blockDepth, defaultRevealDepth } from '../geometry/walls/openingBlock';
import { openingGeom, wallPoint } from '../geometry/walls/openings';
import { roomAt } from '../geometry/walls/rooms';
import { getActiveVariant } from '../model/factory';
import type { Id, OpeningTrimSpec } from '../model/types';
import { useEditor } from '../store/editor';
import { LengthField, Section } from './fields';
import { SegmentedControl } from './kit';

export function OpeningSeat({ id }: { id: Id }) {
  const project = useEditor((s) => s.project);
  const v = getActiveVariant(project);
  const o = v.openings[id];
  const d = getDerived(v, project.settings.roomSort);
  const og = o ? openingGeom(d.geom, o) : null;
  // раздвижная висит на стене, проём без двери — на всю толщину
  if (!o || !og || (o.kind !== 'window' && o.kind !== 'door') || (o.kind === 'door' && doorMechanism(o) === 'sliding')) return null;
  const unit = project.settings.unit;
  const wallT = og.oMax - og.oMin;
  const depth = blockDepth(o, wallT);
  const free = wallT - depth;
  const far = og.inside === 'max' ? 'min' : 'max';
  // комната за гранью; общая стена — это две наложенные стены, поэтому ищем не по стене, а по месту
  const roomOn = (side: 'min' | 'max') => {
    for (let k = 20; k <= 700; k += 40) {
      const r = roomAt(d.rooms, wallPoint(og, (og.s0 + og.s1) / 2, side === 'max' ? og.oMax + k : og.oMin - k)) as NamedRoom | null;
      if (r) return r.displayName;
    }
    return 'улица';
  };
  const set = o.trim?.revealDepth !== undefined;
  // не задано: окно — как посчитано по толщине, дверь — посередине (так она и стоит в 3D)
  const inset = og.block ? (og.inside === 'max' ? og.oMax - og.block[1] : og.block[0] - og.oMin) : o.kind === 'window' ? Math.min(free, defaultRevealDepth(o, wallT, depth)) : free / 2;
  const near = (a: number, b: number) => Math.abs(a - b) < 1;
  const at = near(inset, 0) ? 'in' : near(inset, free) ? 'out' : near(inset, free / 2) ? 'mid' : 'own';
  const put = (revealDepth: number, frameDepth = o.trim?.frameDepth) => {
    const trim: OpeningTrimSpec = { ...(o.trim ?? {}), revealDepth: Math.min(Math.max(0, revealDepth), wallT), revealSide: og.inside, frameDepth };
    if (frameDepth === undefined) delete trim.frameDepth;
    updateOpeningAction(id, { trim }, 'Место в стене');
  };
  const reset = () => {
    const { revealDepth: _d, revealSide: _s, ...rest } = o.trim ?? {};
    updateOpeningAction(id, { trim: Object.keys(rest).length ? rest : undefined }, 'Место в стене');
  };
  const what = o.kind === 'window' ? 'рам' : 'короб';
  const inName = roomOn(og.inside);
  const outName = roomOn(far);
  const swingInset = o.swing === og.inside ? inset : free - inset;
  const mm = (x: number) => `${Math.round(x)}`;
  return (
    <Section title="Место в стене" summary={`стена ${mm(wallT)}, до ${what === 'рам' ? 'рамы' : 'коробки'} ${mm(inset)} мм`}>
      <SeatScheme wallT={wallT} inset={inset} depth={depth} inName={inName} outName={outName} />
      <SegmentedControl
        label="Место в толще стены"
        value={at}
        options={[
          { value: 'in' as const, label: `у грани: ${inName}` },
          { value: 'mid' as const, label: 'посередине' },
          { value: 'out' as const, label: `у грани: ${outName}` },
        ]}
        onChange={(k) => put(k === 'in' ? 0 : k === 'out' ? free : free / 2)}
      />
      <div className="dim-fields">
        <LengthField label="Отступ от комнаты" value={inset} unit={unit} min={0} onCommit={(x) => put(Math.min(x, free))} />
        <LengthField
          label={`Глубина ${what === 'рам' ? 'рамы' : 'коробки'}`}
          value={depth}
          unit={unit}
          min={20}
          onCommit={(x) => {
            const dep = Math.min(x, wallT);
            put(at === 'in' ? 0 : at === 'out' ? wallT - dep : at === 'mid' ? (wallT - dep) / 2 : Math.min(inset, wallT - dep), dep);
          }}
        />
      </div>
      <p className="muted small">
        От грани ({inName}) до {what === 'рам' ? 'рамы' : 'коробки'} {mm(inset)} мм, с другой стороны ({outName}) остаётся {mm(free - inset)} мм.
        {!set && (o.kind === 'window' ? ' Место типовое: рама в наружной трети стены.' : ' Место не задано: в 3D дверь посередине, на плане — у грани стены.')}
      </p>
      {o.kind === 'door' && set && swingInset >= 60 && <p className="muted small">Полотно открывается внутри проёма: дальше 90° не даст откос глубиной {mm(swingInset)} мм.</p>}
      {set && (
        <button className="link-btn" onClick={reset}>
          Вернуть типовое место
        </button>
      )}
    </Section>
  );
}

/** Разрез стены сверху: толщина, рама (коробка), откосы в мм. */
function SeatScheme({ wallT, inset, depth, inName, outName }: { wallT: number; inset: number; depth: number; inName: string; outName: string }) {
  const H = 80;
  const k = H / wallT;
  const y = (t: number) => 16 + t * k;
  const label = (a: number, b: number) =>
    (b - a) * k >= 10 ? (
      <text x={110} y={y((a + b) / 2)} fontSize={10.5} textAnchor="middle" dominantBaseline="middle" fill="#4a5059">
        {Math.round(b - a)}
      </text>
    ) : null;
  return (
    <svg className="seat-scheme" viewBox="0 0 220 112" role="img" aria-label="Место в толще стены, вид сверху">
      {[0, 160].map((x) => (
        <rect key={x} x={x} y={16} width={60} height={H} fill="#c9ccd2" stroke="#3a3f47" />
      ))}
      <rect x={60} y={y(inset)} width={100} height={Math.max(3, depth * k)} fill="#dcecf6" stroke="#3a3f47" strokeWidth={1.5} />
      {label(0, inset)}
      {label(inset, inset + depth)}
      {label(inset + depth, wallT)}
      <text x={110} y={9} fontSize={10.5} textAnchor="middle" fill="#4a5059">
        {inName}
      </text>
      <text x={110} y={108} fontSize={10.5} textAnchor="middle" fill="#4a5059">
        {outName}
      </text>
    </svg>
  );
}
