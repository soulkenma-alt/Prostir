// Блок «Выбрано: …» под схемой шкафа: настройки только выбранной детали (ящик, дверь, полка, корзина, деталь корпуса, ручка).
// Сами поля — те же компоненты, что в группах (ZonePanel, FacadeOwn, ShelfRow…), здесь только выбор, что показать.
import { addShelf, editCabinet, setSection } from '../../commands/cabinetActions';
import { Icon } from '../icons';
import { frameOf, sectionSpans, setSectionWidth, frontZoneH, patchSections, type ZoneSpec, type CabinetSpec, type PanelKey, type SectionSpec } from '../../model/cabinet';
import { stackLayout, zoneOfPart, zonesOf } from '../../model/cabinetStack';
import { cabinetParts } from '../../geometry/furniture/cabinetParts';
import type { FurnitureItem } from '../../model/types';
import { pickCabinetPart, useEditor } from '../../store/editor';
import { LengthField } from '../fields';
import { facadeSuffix, partPath, secOf, type Cfg } from './cabinetUi';
import { CornerDoor, DrawerList, DrawerPresets, isZoned } from './CabinetStructure';
import { askConfirm } from '../../store/editor';
import { FacadeHandle, FacadeOwn, HandleControls } from './CabinetFronts';
import { BasketRow, DividerRow, ShelfRow } from './CabinetFill';
import { PanelMaterial, PanelRow } from './CabinetBody';
import { ZonePanel, type ZoneInsert, type ZonePreview } from './ZonePanel';
import { FrontSpansPanel } from './FrontSpansPanel';
import { spanOfPart } from '../../model/frontSpans';
import { NestedZonePanel, locateZone, sectionW, zoneIdOfPart } from './ZoneTreeUI';

export type CabinetGroup = 'config' | 'fronts' | 'fill' | 'body' | 'handles' | 'place';
export const GROUP_TITLES: Record<CabinetGroup, string> = {
  config: 'Конструкция',
  fronts: 'Фасады',
  fill: 'Наполнение',
  body: 'Корпус и материалы',
  handles: 'Ручки и механизмы',
  place: 'Расположение',
};

const PANEL_KEYS: PanelKey[] = ['left', 'right', 'back', 'top', 'bottom'];
const idAfter = (part: string, word: string) => part.split(`:${word}:`)[1]?.split(':')[0];

/**
 * В какой группе настраивается деталь целиком. Фасад (дверь, ящик, откидной, глухая панель, ниша) — «Конструкция»
 * (тип, открывание, высота); ручки — «Фасады»; полки, корзины, внутренние ящики — «Наполнение».
 */
export function groupFor(part: string, sec: SectionSpec | undefined): CabinetGroup {
  if (part.startsWith('span:')) return part.endsWith(':handle') ? 'handles' : 'fronts';
  if (part.includes(':handle') || part.startsWith('handle:')) return 'handles';
  if (part.includes(':niche:') && (part.endsWith(':top') || part.endsWith(':bottom'))) return 'config';
  if (part.includes(':shelf:') || part.endsWith(':rod') || part.includes(':basket:') || part.includes(':divider:')) return 'fill';
  if (part.includes(':drawer:')) return (sec?.drawersInside && sec.front !== 'drawers') || part.includes(':box') ? 'fill' : 'config';
  if (/:(door[:@]|flap|blind|niche:)/.test(part)) return 'config';
  if (part.startsWith('body:partition')) return 'config';
  return 'body';
}

export function CabinetPartCard({
  f,
  c,
  part,
  zones,
  onGroup,
}: {
  f: FurnitureItem;
  c: CabinetSpec;
  part?: string;
  /** Вставка и предпросмотр правки зон — общие со списком зон в «Конструкции». */
  zones: { insert: ZoneInsert | null; onInsert: (i: ZoneInsert | null) => void; preview: ZonePreview | null; onPreview: (p: ZonePreview | null) => void };
  onGroup: (g: CabinetGroup) => void;
}) {
  if (!part) {
    return <p className="muted small part-hint">Нажмите деталь на схеме — здесь появятся её настройки. «＋» на схеме — вставить ящик, дверь или полку.</p>;
  }
  const sid = secOf(part);
  const sec = c.sections.find((s) => s.id === sid);
  const span = spanOfPart(part);
  const title = span ? 'Общий фасад' : (partPath(f, c, part) ?? 'Деталь шкафа');
  const group = groupFor(part, sec);
  const body = <PartBody f={f} c={c} sec={sec} part={part} zones={zones} />;
  return (
    <div className="part-card">
      <div className="part-card-head">
        <span>
          <span className="muted small">Выбрано: </span>
          <b>{title}</b>
        </span>
        <button className="icon-btn" onClick={() => pickCabinetPart(f.id, undefined)} title="Снять выбор детали" aria-label="Снять выбор детали">
          <Icon name="close" size={16} />
        </button>
      </div>
      {sec && !span && !c.corner && c.sections.length > 1 && <SectionWidthRow f={f} c={c} sec={sec} />}
      {body ?? <p className="muted small">Настройки этой детали — в группе «{GROUP_TITLES[group]}».</p>}
      <button className="link-btn small" onClick={() => onGroup(group)}>
        Все настройки: {GROUP_TITLES[group]} ›
      </button>
    </div>
  );
}

/** Поля выбранной детали; null — своих полей нет (только группа). */
function PartBody({ f, c, sec, part, zones }: { f: FurnitureItem; c: CabinetSpec; sec?: SectionSpec; part: string; zones: Parameters<typeof CabinetPartCard>[0]['zones'] }) {
  // общий фасад на несколько секций — его вид, открывание, высота
  const span = spanOfPart(part);
  if (span) {
    const sp = c.spans?.find((s) => s.id === span);
    return sp ? <FrontSpansPanel f={f} c={{ ...c, spans: [sp] }} only /> : null;
  }
  // детали корпуса
  const panel = PANEL_KEYS.find((k) => part === `body:${k}`);
  if (panel && !c.corner && !c.shape) {
    return (
      <>
        <PanelRow f={f} c={c} k={panel} active={false} />
        {c.bodyPerPart && <PanelMaterial f={f} c={c} k={panel} />}
      </>
    );
  }
  // ручка фасада: своя у этого фасада, у секции или у всего шкафа (по умолчанию — только этот фасад)
  const hSuffix = part.endsWith(':handle') ? facadeSuffix(part.slice(0, -':handle'.length)) : null;
  if (hSuffix && sec) return <FacadeHandle f={f} c={c} sec={sec} suffix={hSuffix} />;
  // ручка: общая или своя у секции
  if (part.includes(':handle') && sec) {
    const own = !!sec.handle && c.sections.length > 1;
    return own ? (
      <HandleControls h={{ ...c.handle, ...sec.handle }} onChange={(p, label) => editCabinet(f.id, (x) => setSection(x, sec.id, { handle: { ...c.handle, ...sec.handle, ...p } }), label)} />
    ) : (
      <HandleControls h={c.handle} onChange={(p, label) => editCabinet(f.id, (x) => ({ ...x, handle: { ...x.handle, ...p } }), label)} />
    );
  }
  if (!sec) return null;
  const shelf = idAfter(part, 'shelf');
  if (shelf) {
    return (
      <>
        <ShelfRow f={f} c={c} sec={sec} id={shelf} active />
        <div className="btn-row">
          <button onClick={() => addShelf(f.id, sec.id)}>+ Полка</button>
        </div>
      </>
    );
  }
  const basket = idAfter(part, 'basket');
  if (basket) return <BasketRow f={f} sec={sec} id={basket} active />;
  const divider = idAfter(part, 'divider');
  if (divider) return <DividerRow f={f} sec={sec} id={divider} active />;
  const drawer = idAfter(part, 'drawer');
  // внутренний ящик (за дверью) — высота короба
  if (drawer && sec.drawersInside && sec.front !== 'drawers') {
    const cfg: Cfg = (patch, label) => editCabinet(f.id, (x) => setSection(x, sec.id, typeof patch === 'function' ? patch(x.sections.find((s) => s.id === sec.id)!) : patch), label);
    return <DrawerList f={f} c={c} sec={sec} cfg={cfg} inner only={drawer} />;
  }
  const suffix = facadeSuffix(part);
  const own = suffix ? <FacadeOwn f={f} c={c} sec={sec} suffix={suffix} onEdit={(p, label) => editCabinet(f.id, (x) => setSection(x, sec.id, p), label)} /> : null;
  const look =
    own && suffix ? (
      <>
        {own}
        <details className="cab-more part-look">
          <summary>Ручка этого фасада</summary>
          <FacadeHandle f={f} c={c} sec={sec} suffix={suffix} />
        </details>
      </>
    ) : null;
  // дверь Г-углового: книжка / две отдельные и сторона петель — прямо здесь (раньше только внизу «Конструкции» в ручной настройке)
  if (c.corner && /:door[:@]/.test(part) && !part.endsWith(':handle')) {
    const leg = c.sections.length > 1 ? (c.sections.indexOf(sec) === 1 ? 1 : 0) : part.endsWith(':door:1') ? 1 : part.endsWith(':door:0') ? 0 : undefined;
    return (
      <>
        <CornerDoor f={f} c={c} leg={leg} />
        {look && (
          <details className="cab-more part-look">
            <summary>Вид, цвет и ручка этого фасада</summary>
            {look}
          </details>
        )}
      </>
    );
  }
  // зона по высоте: тип, высота, закрепление, вставить/переставить/удалить; ниже — вид и цвет фасада
  if (isZoned(f, c, sec)) {
    const zs = zonesOf(f, c, sec);
    // зона внутри колонки — её свойства и действия (разделить, добавить, колонки, удалить)
    const leaf = zoneIdOfPart(part);
    const at = zs && leaf ? locateZone(zs, frontZoneH(f, c), sectionW(f, c, sec.id), c.gap, leaf) : null;
    if (at?.col) {
      return (
        <>
          <NestedZonePanel f={f} sec={sec} at={at} />
          {look && (
            <details className="cab-more part-look">
              <summary>Вид, цвет и ручка этого фасада</summary>
              {look}
            </details>
          )}
        </>
      );
    }
    const z = zs ? (zoneOfPart({ ...sec, zones: zs }, part) ?? (sec.zones ? undefined : legacyZone(f, c, zs, part))) : undefined;
    if (z) {
      return (
        <>
          <ZonePanel f={f} c={c} sec={sec} part={part} only={z.id} {...zones} />
          {z.kind === 'drawer' && <SectionDrawerPresets f={f} c={c} sec={sec} />}
          {look && (
            <details className="cab-more part-look">
              <summary>Вид, цвет и ручка этого фасада</summary>
              {look}
            </details>
          )}
        </>
      );
    }
  }
  // наружный ящик секции без зон (угловой или нестандартный корпус)
  if (drawer && !sec.drawersInside) {
    const cfg: Cfg = (patch, label) => editCabinet(f.id, (x) => patchSections(x, sec.id, patch), label);
    return (
      <>
        <DrawerList f={f} c={c} sec={sec} cfg={cfg} inner={false} only={drawer} />
        {look}
      </>
    );
  }
  return look;
}

/**
 * Дверь / откидной / глухая панель секции, ещё не переведённой в зоны (ключ «door:0», «flap»…): зона, которая получится
 * при первой правке, — по высоте детали. Так у обычной секции в «Выбрано» те же действия (разделить, добавить, тип).
 */
function legacyZone(f: FurnitureItem, c: CabinetSpec, zs: ZoneSpec[], part: string): ZoneSpec | undefined {
  const rest = part.split(':').slice(2);
  if (!['door', 'flap', 'blind'].includes(rest[0] ?? '') || part.endsWith(':handle')) return undefined;
  const p = cabinetParts(f, c).find((x) => x.key === part);
  if (!p) return undefined;
  const mid = (p.z0 + p.z1) / 2 - frameOf(f, c).b0;
  const box = stackLayout(zs, frontZoneH(f, c), c.gap).boxes.find((b) => mid >= b.z0 - 1 && mid <= b.z1 + 1 && b.zone.kind !== 'drawer' && b.zone.kind !== 'niche');
  return box?.zone;
}

/** Ширина выбранной секции прямо в «Выбрано» (12.12.2026): раньше — только в «Конструкция → Ширины секций», не найти. */
function SectionWidthRow({ f, c, sec }: { f: FurnitureItem; c: CabinetSpec; sec: SectionSpec }) {
  const unit = useEditor((s) => s.project.settings.unit);
  const i = c.sections.findIndex((s) => s.id === sec.id);
  const sp = sectionSpans(c, frameOf(f, c))[i];
  if (!sp) return null;
  const w = Math.round(sp.x1 - sp.x0);
  return (
    <div className="sec-width-row">
      <LengthField label={`Ширина секции ${i + 1}`} value={w} unit={unit} min={50} onCommit={(v) => editCabinet(f.id, (x) => setSectionWidth(f, x, sec.id, v), 'Ширина секции')} />
      <button
        className={`ct-lock ${sec.widthLock ? 'active' : ''}`}
        aria-pressed={!!sec.widthLock}
        title={sec.widthLock ? 'Ширина закреплена — нажмите, чтобы открепить' : 'Закрепить ширину секции: при смене ширины шкафа и соседей она не изменится'}
        aria-label={sec.widthLock ? 'Открепить ширину секции' : 'Закрепить ширину секции'}
        onClick={() =>
          editCabinet(f.id, (x) => setSection(x, sec.id, sec.widthLock ? { widthLock: undefined } : { widthLock: true, width: w }), sec.widthLock ? 'Открепить ширину' : 'Закрепить ширину')
        }
      >
        <Icon name={sec.widthLock ? 'lock' : 'unlock'} size={16} />
      </button>
      <p className="muted small" style={{ flexBasis: '100%', margin: 0 }}>
        {sec.width === null ? 'авто — делит остаток ширины' : 'ширина задана'}; соседние секции досчитаются.
      </p>
    </div>
  );
}

/** Раскладка ящиков секции — прямо у выбранного ящика (13.12.2026: раньше только в «Конструкции → Ручная»). Ручные зоны — с вопросом. */
function SectionDrawerPresets({ f, c, sec }: { f: FurnitureItem; c: CabinetSpec; sec: SectionSpec }) {
  const template: Cfg = (patch, label) => {
    const run = () => editCabinet(f.id, (x) => patchSections(x, sec.id, (s) => ({ ...(typeof patch === 'function' ? patch(s) : patch), zones: undefined }), 'section'), label);
    if (sec.zones) askConfirm('Заменить зоны секции?', 'Зоны секции настроены вручную. Заменить их готовой раскладкой ящиков? Отменить можно Ctrl+Z.', run, 'Заменить');
    else run();
  };
  return (
    <div className="field">
      <span className="field-label">Ящики секции — готовая раскладка</span>
      <DrawerPresets f={f} c={c} template={template} />
    </div>
  );
}
