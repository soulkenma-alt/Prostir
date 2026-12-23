// Ниши под встроенную технику: список в конструкторе шкафа и блок «Встроено» у самой техники.
import { applianceBase } from '../../model/appliance';
import { editCabinet, setSection } from '../../commands/cabinetActions';
import { Icon } from '../icons';
import { updateFurnitureAction } from '../../commands/actions';
import { axes } from '../../geometry/furniture/furniture';
import { cabinetOf, newNiche, type CabinetSpec, type NicheKind, type SectionSpec } from '../../model/cabinet';
import { getActiveVariant } from '../../model/factory';
import { NICHE_NAMES, applianceKind, cabinetNiches, hostNiche, nicheFit, nicheTaken } from '../../model/niches';
import { FitStatusLine } from './AppliancePanel';
import type { FurnitureItem } from '../../model/types';
import { setSelection, useEditor } from '../../store/editor';
import { LengthField } from '../fields';

const KINDS: NicheKind[] = ['oven', 'microwave', 'dishwasher', 'fridge', 'fridgeFree', 'washer', 'any'];
const DEFAULT_H: Record<NicheKind, number> = { oven: 600, microwave: 380, dishwasher: 820, fridge: 1780, fridgeFree: 1900, washer: 850, any: 600 };

/** Ниши секции: тип, высота от низа фасадов, высота; занятость. */
/** zoned — секция по зонам: положение и размер ниши задаются её зоной (в списке зон), здесь — тип и что стоит. */
export function NicheList({ f, c, sec, zoned }: { f: FurnitureItem; c: CabinetSpec; sec: SectionSpec; zoned?: boolean }) {
  const project = useEditor((s) => s.project);
  const v = getActiveVariant(project);
  const unit = project.settings.unit;
  const niches = sec.niches ?? [];
  const edit = (next: SectionSpec['niches'], label: string) => editCabinet(f.id, (x) => setSection(x, sec.id, { niches: next }), label);
  if (c.shape || c.corner) return null;
  return (
    <div className="field niche-list">
      <span className="field-label">Ниши под встроенную технику</span>
      {niches.map((n) => {
        const occupant = nicheTaken(v, f.id, n.id);
        const g = occupant ? cabinetNiches(f, c).find((x) => x.niche.id === n.id) : undefined;
        const fit = occupant && g ? nicheFit(occupant, g) : null;
        return (
          <div key={n.id} className="niche-row">
            <select
              value={n.kind}
              onChange={(e) =>
                edit(
                  niches.map((x) => (x.id === n.id ? { ...x, kind: e.target.value as NicheKind } : x)),
                  'Тип ниши',
                )
              }
            >
              {KINDS.map((k) => (
                <option key={k} value={k}>
                  {NICHE_NAMES[k]}
                </option>
              ))}
            </select>
            {!zoned && (
              <LengthField
                label="Низ ниши (от низа фасадов)"
                value={n.bottom}
                unit={unit}
                min={0}
                onCommit={(bottom) =>
                  edit(
                    niches.map((x) => (x.id === n.id ? { ...x, bottom } : x)),
                    'Высота ниши',
                  )
                }
              />
            )}
            {!zoned && (
              <LengthField
                label="Высота ниши"
                value={n.height}
                unit={unit}
                min={100}
                onCommit={(height) =>
                  edit(
                    niches.map((x) => (x.id === n.id ? { ...x, height } : x)),
                    'Размер ниши',
                  )
                }
              />
            )}
            <div className="niche-foot">
              {occupant ? (
                <button className="link-btn" onClick={() => setSelection({ kind: 'furniture', ids: [occupant.id] })}>
                  стоит: {occupant.name}
                </button>
              ) : (
                <span className="muted small">свободна — перетащите технику на шкаф</span>
              )}
              {!zoned && (
                <button
                  className="ct-lock"
                  title="Убрать нишу"
                  aria-label="Убрать нишу"
                  onClick={() =>
                    edit(
                      niches.filter((x) => x.id !== n.id),
                      'Убрать нишу',
                    )
                  }
                >
                  <Icon name="close" size={16} />
                </button>
              )}
            </div>
            {fit && <FitStatusLine fit={fit} />}
          </div>
        );
      })}
      {zoned ? (
        <p className="muted small">Высота и место ниши — в списке зон секции (там же удалить или вставить новую).</p>
      ) : (
        <div className="segmented wrap">
          {KINDS.map((k) => (
            <button key={k} onClick={() => edit([...niches, newNiche(k, Math.max(0, ...niches.map((x) => x.bottom + x.height + 2), 0), DEFAULT_H[k])], 'Ниша под технику')}>
              + {NICHE_NAMES[k]}
            </button>
          ))}
        </div>
      )}
      <p className="muted small">Духовка и микроволновка — в открытой нише (фасад вокруг неё делится сам); посудомойка и холодильник — за фасадом шкафа.</p>
    </div>
  );
}

/** У техники: где встроена, высота в нише, вынуть. */
export function ApplianceHost({ f }: { f: FurnitureItem }) {
  const project = useEditor((s) => s.project);
  const v = getActiveVariant(project);
  if (!applianceKind(f)) return null;
  const hn = hostNiche(v, f);
  if (!hn) {
    // отдельностоящей технике шкаф не нужен
    if (applianceBase(f)?.installation === 'freestanding') return null;
    const any = Object.values(v.furniture).some((x) => {
      const c = cabinetOf(x);
      return c && cabinetNiches(x, c).length > 0;
    });
    return <p className="muted small">Встраиваемая техника: перетащите на шкаф с нишей{any ? '' : ' (ниша добавляется в конструкторе шкафа, группа «Конструкция»)'} — встанет внутрь и выровняется.</p>;
  }
  const { cab, g } = hn;
  const setBottom = (bottom: number) =>
    editCabinet(cab.id, (x) => setSection(x, g.section.id, { niches: (g.section.niches ?? []).map((n) => (n.id === g.niche.id ? { ...n, bottom } : n)) }), 'Высота техники в шкафу');
  const takeOut = () => {
    // вынуть: техника становится отдельной и встаёт перед шкафом
    const { uy } = axes(cab);
    const d = cab.depth / 2 + f.depth / 2 + 100;
    updateFurnitureAction([f.id], { host: undefined, x: cab.x + uy.x * d, y: cab.y + uy.y * d, elevation: 0 }, 'Вынуть технику из шкафа');
  };
  return (
    <div className="appliance-host">
      <div>
        Встроено в{' '}
        <button className="link-btn" onClick={() => setSelection({ kind: 'furniture', ids: [cab.id] })}>
          «{cab.name}»
        </button>
        , ниша: {NICHE_NAMES[g.niche.kind]}
      </div>
      <LengthField label="Высота: низ ниши от низа фасадов" value={g.niche.bottom} unit={project.settings.unit} min={0} onCommit={setBottom} />
      <p className="muted small">От пола: {Math.round(f.elevation)} мм. Ниша и фасады шкафа подстраиваются.</p>
      <button className="small-btn" onClick={takeOut}>
        Вынуть из шкафа
      </button>
    </div>
  );
}
