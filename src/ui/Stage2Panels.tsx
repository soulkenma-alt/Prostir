// Панели этапа 2: проёмы, короба, проверки. Мебель — в ui/furniture/.
import { addRevealSocket, REVEAL_SOCKET_ABOVE_SILL } from '../commands/revealActions';
import { SegmentedControl } from './kit';
import { alignRowHeightAction, flipOpeningSide, fixDiagnosticAction, updateOpeningAction } from '../commands/actions';
import { Icon } from './icons';
import { fillGap, growCabinetIntoGap, leaveGap } from '../commands/fillerActions';
import { countertopForItems, deleteCountertop } from '../commands/countertopActions';
import { moveHoodToHob } from '../commands/kitchenApplianceActions';
import { getDerived, getWarnings, passageRule } from '../geometry/derived';
import type { PlanWarning } from '../geometry/clearance';
import { bounds } from '../geometry/polygon';
import { DOOR_WIDTHS, defaultOpening, getActiveVariant } from '../model/factory';
import { openingTotalWidth } from '../model/items';
import type { Id, Opening, Wall } from '../model/types';
import { centerOn, commitVariant, flash, setSelection, useEditor } from '../store/editor';
import { setOpeningEdgeDistance, updateBoxes } from '../model/items';
import { openingDimSide, openingEdges, openingGeom } from '../geometry/openings';
import { boxArea, boxOnFloor, boxPolygon } from '../geometry/boxes';
import { boxAsPoly, boxSetEdgeLength } from '../geometry/boxShape';
import { DOOR_STYLES, DOOR_TYPES, doorLeafStyle, doorMechanism } from '../geometry/doors';
import { DoorDirectionScheme, WindowScheme } from './OpeningScheme';
import { MaterialPicker } from './MaterialPicker';
import { materialDef } from '../model/materials';
import { formatArea } from '../model/units';
import { refreshOpeningPreview, switchTool } from '../tools';
import { Check, LengthField, NumberField, OptNumberField, Section, SectionGroup } from './fields';
import type { ReactNode } from 'react';
import { defaultCasingSides, hasSill, openingTrim, REVEAL_NAMES } from '../geometry/openingTrim';
import type { OpeningTrimSpec } from '../model/types';
import { openSettings } from './Overlays';
import { editablePoints, NICHE_MIN_BACK, openingOutline, polygonPatch, polygonProblem, PROFILE_NAMES, type ProfileShape } from '../geometry/openingProfile';
import { openElevation } from './workspace';

type OpeningValue = Omit<Opening, 'id' | 'wallId' | 'offset'>;

/** Где стоит выбранный проём: стена, её направление и что по сторонам — для схемы открывания. */
interface OpeningPlace {
  wall: Pick<Wall, 'thickness' | 'alignment'>;
  angle: number;
  sides: { min: string; max: string };
}

/** Поля проёма — общие для шаблона инструмента и выбранного проёма. */
function OpeningEditor({
  value,
  place,
  onChange,
  extra,
  groupKey = 'tmpl',
  drawOutline,
}: {
  value: OpeningValue;
  place?: OpeningPlace;
  onChange: (patch: Partial<Opening>, label: string) => void;
  extra?: ReactNode;
  groupKey?: string;
  /** Отверстие: нарисовать контур на развёртке. */
  drawOutline?: () => void;
}) {
  const unit = useEditor((s) => s.project.settings.unit);
  const o = value;
  const bd = o.balconyDoor;
  const mech = doorMechanism(o);
  const look = doorLeafStyle(o);
  // старые «стеклянная»/«скрытая» были типами двери — при правке становятся распашной с явным видом
  const legacy = o.doorType === 'glass' || o.doorType === 'hidden';
  const scheme = (o.kind === 'door' || bd) && (
    <div className="field">
      <span className="field-label">Направление открывания</span>
      <DoorDirectionScheme o={o} wall={place?.wall} angle={place?.angle} sides={place?.sides} onChange={(patch) => onChange(patch, 'Открывание двери')} />
      <p className="muted small">
        {o.kind === 'door' && mech === 'double'
          ? 'Нажмите на сторону, куда открываются створки.'
          : o.kind === 'door' && mech === 'pocket'
            ? 'Нажмите на половину, куда уезжает полотно.'
            : o.kind === 'door' && mech === 'sliding'
              ? 'Нажмите на четверть: куда уезжает полотно и с какой стороны стены.'
              : 'Нажмите на четверть: петли у этого края, открывается в эту сторону.'}
      </p>
      <div className="btn-row">
        {(o.kind !== 'door' || mech !== 'pocket') && (
          <button onClick={() => onChange(flipOpeningSide(o, 'swing'), 'Открывание двери')} title="F">
            ⇅ {o.kind === 'door' && mech === 'sliding' ? 'Сторона стены' : 'Наружу / внутрь'} (F)
          </button>
        )}
        {(o.kind !== 'door' || mech !== 'double') && (
          <button onClick={() => onChange(flipOpeningSide(o, 'hinge'), 'Петли двери')} title="Shift+F">
            ⇆ {o.kind === 'door' && (mech === 'sliding' || mech === 'pocket') ? 'Куда уезжает' : o.kind === 'door' && mech === 'folding' ? 'Куда складывается' : 'Левая / правая'} (Shift+F)
          </button>
        )}
      </div>
    </div>
  );
  const sizes = (
    <div className="dim-fields">
      <LengthField label="Ширина" value={o.width} unit={unit} min={200} onCommit={(width) => onChange({ width }, 'Ширина проёма')} />
      <LengthField label="Высота" value={o.height} unit={unit} min={200} onCommit={(height) => onChange({ height }, 'Высота проёма')} />
      {o.kind === 'window' && <LengthField label="От пола" value={o.sill} unit={unit} min={0} onCommit={(sill) => onChange({ sill }, 'Высота подоконника')} />}
    </div>
  );
  const balcony = (side: 'start' | 'end') => ({
    balconyDoor: { width: bd?.width ?? 700, height: bd?.height ?? 2100, side },
  });
  // ТЗ «Регрессии» §13.4–13.5: основные параметры — сверху, остальное — в разделах (открыт один)
  return (
    <>
      {o.kind === 'door' && (
        <>
          <div className="field">
            <span className="field-label">Тип двери</span>
            <div className="choice-list" role="radiogroup">
              {DOOR_TYPES.map((t) => (
                <button
                  key={t.id}
                  role="radio"
                  aria-checked={mech === t.id}
                  className={mech === t.id ? 'active' : ''}
                  onClick={() =>
                    onChange(
                      {
                        doorType: t.id,
                        ...(legacy ? { leafStyle: look } : {}),
                      },
                      'Тип двери',
                    )
                  }
                >
                  <span className="choice-mark">{mech === t.id ? '●' : '○'}</span>
                  {t.label}
                </button>
              ))}
            </div>
          </div>
          {mech === 'double' && (
            <div className="field">
              <span className="field-label">Створки</span>
              <SegmentedControl
                label="Створки"
                wrap={false}
                value={o.leafRatio ?? 0.5}
                options={[
                  { value: 0.5, label: 'равные' },
                  { value: 1 / 3, label: 'полуторная' },
                ]}
                onChange={(leafRatio) => onChange({ leafRatio }, 'Створки двери')}
              />
            </div>
          )}
          {mech === 'folding' && (
            <div className="field">
              <span className="field-label">Панелей</span>
              <SegmentedControl
                label="Панелей"
                value={o.folds ?? 2}
                options={[2, 3, 4, 6].map((n) => ({ value: n, label: n === 2 ? '2 (книжка)' : n === 4 ? '4 (гармошка)' : String(n) }))}
                onChange={(folds) => onChange({ folds }, 'Складная дверь')}
              />
            </div>
          )}
          <Check
            label="Входная дверь"
            checked={o.entrance}
            onChange={(entrance) => {
              const d = defaultOpening('door', entrance);
              onChange({ entrance, width: d.width, height: d.height }, 'Входная дверь');
            }}
          />
          <div className="field">
            <span className="field-label">Ширина: быстрый выбор</span>
            <SegmentedControl
              label="Ширина двери: быстрый выбор"
              value={o.width}
              options={(mech === 'double' ? [1000, 1200, 1400, 1600] : DOOR_WIDTHS).map((w) => ({ value: w, label: String(w) }))}
              onChange={(width) => onChange({ width }, 'Ширина двери')}
            />
          </div>
          {sizes}
          {scheme}
        </>
      )}
      {o.kind === 'window' && (
        <>
          <WindowScheme o={o} />
          <div className="field">
            <span className="field-label">Тип</span>
            <SegmentedControl
              label="Тип окна"
              value={!!bd}
              options={[
                { value: false, label: 'окно' },
                { value: true, label: 'окно + балконная дверь' },
              ]}
              onChange={(withDoor) => onChange(withDoor ? balcony('start') : { balconyDoor: null }, 'Балконная дверь')}
            />
          </div>
          {sizes}
        </>
      )}
      {o.kind === 'passage' && (
        <>
          <PassageShape value={o} onChange={onChange} />
          {sizes}
        </>
      )}
      {o.kind === 'hole' && <HoleShape value={o} place={place} onChange={onChange} drawOutline={drawOutline} />}
      <p className="muted small">Ширина блока: {Math.round(openingTotalWidth(o))} мм.</p>
      <SectionGroup key={groupKey}>
        {o.kind === 'window' && (
          <Section title={bd ? 'Створки и балконная дверь' : 'Створки'} summary={`${o.sections ?? 1} шт.${bd ? ' + дверь' : ''}`}>
            <div className="field">
              <span className="field-label">Створок окна</span>
              <SegmentedControl
                label="Створок окна"
                wrap={false}
                value={o.sections}
                options={[1, 2, 3, 4].map((n) => ({ value: n, label: String(n) }))}
                onChange={(sections) => onChange({ sections }, 'Створки окна')}
              />
            </div>
            {bd && (
              <>
                <div className="field">
                  <span className="field-label">Балконная дверь</span>
                  <SegmentedControl
                    label="Сторона балконной двери"
                    value={bd.side}
                    options={[
                      { value: 'start', label: 'с одной стороны' },
                      { value: 'end', label: 'с другой' },
                    ]}
                    onChange={(side) => onChange(balcony(side), 'Балконная дверь')}
                  />
                </div>
                <div className="dim-fields">
                  <LengthField label="Ширина двери" value={bd.width} unit={unit} min={300} onCommit={(width) => onChange({ balconyDoor: { ...bd, width } }, 'Балконная дверь')} />
                  <LengthField label="Высота двери" value={bd.height} unit={unit} min={500} onCommit={(height) => onChange({ balconyDoor: { ...bd, height } }, 'Балконная дверь')} />
                </div>
                {scheme}
              </>
            )}
          </Section>
        )}
        {extra}
        {o.kind === 'door' && (
          <Section title="Вид и материал" summary={`${DOOR_STYLES.find((s) => s.id === look)?.label ?? ''} · ${materialDef(o.leafMaterial)?.name ?? 'материал по умолчанию'}`}>
            <div className="field">
              <span className="field-label">Внешний вид</span>
              <div className="segmented wrap">
                {DOOR_STYLES.map((t) => (
                  <button
                    key={t.id}
                    className={look === t.id ? 'active' : ''}
                    onClick={() =>
                      onChange(
                        {
                          leafStyle: t.id,
                          ...(legacy ? { doorType: 'single' } : {}),
                        },
                        'Вид двери',
                      )
                    }
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
            <MaterialPicker label="Материал полотна" material={o.leafMaterial} onMaterial={(leafMaterial) => onChange({ leafMaterial }, 'Материал двери')} />
          </Section>
        )}
      </SectionGroup>
    </>
  );
}

/** Настройки инструмента «Проём» (что будет поставлено). */
export function OpeningTemplatePanel() {
  const tmpl = useEditor((s) => s.openingTemplate);
  return (
    <div className="props">
      <OpeningEditor
        value={tmpl}
        onChange={(patch) => {
          useEditor.setState({ openingTemplate: { ...tmpl, ...patch } });
          refreshOpeningPreview();
        }}
      />
    </div>
  );
}

export function OpeningProps({ id }: { id: Id }) {
  const project = useEditor((s) => s.project);
  const v = getActiveVariant(project);
  const o = v.openings[id];
  if (!o) return null;
  const d = getDerived(v, project.settings.roomSort);
  const wg = d.geom.walls.get(o.wallId);
  const roomOn = (side: 'min' | 'max') => d.rooms.find((r) => r.sides.some((x) => x.wallId === o.wallId && x.side === side))?.displayName ?? 'снаружи';
  const place = wg
    ? {
        wall: wg.wall,
        angle: Math.atan2(wg.b.y - wg.a.y, wg.b.x - wg.a.x),
        sides: { min: roomOn('min'), max: roomOn('max') },
      }
    : undefined;
  return (
    <div className="props">
      <OpeningEditor
        value={o}
        place={place}
        groupKey={id}
        onChange={(patch, label) => updateOpeningAction(id, patch, label)}
        drawOutline={() => {
          // ниша — со своей стороны, сквозное — со стороны комнаты
          openElevation(o.wallId, o.cut?.kind === 'recess' ? o.cut.side : undefined);
          useEditor.setState({ elevDraw: { mode: 'outline', openingId: id } });
        }}
        extra={
          <>
            <Section title="Размещение" summary="от углов стены">
              <OpeningPosition id={id} />
              <OpeningMeasureSide id={id} />
            </Section>
            {wg && o.kind !== 'hole' && <OpeningTrimPanel o={o} wallThickness={wg.wall.thickness} />}
          </>
        }
      />
    </div>
  );
}

const CASING_SIDES: {
  id: NonNullable<OpeningTrimSpec['casingSides']>;
  label: string;
}[] = [
  { id: 'both', label: 'с обеих сторон' },
  { id: 'inside', label: 'изнутри' },
  { id: 'outside', label: 'снаружи' },
  { id: 'none', label: 'нет' },
];

/** Коробка, наличники, подоконник: пустое поле — типовое значение (серым) «Требует уточнения». */
function OpeningTrimPanel({ o, wallThickness }: { o: Opening; wallThickness: number }) {
  const tr = openingTrim(o, wallThickness);
  const set = (patch: Partial<OpeningTrimSpec>, label: string) => {
    const next: OpeningTrimSpec = { ...(o.trim ?? {}), ...patch };
    for (const k of Object.keys(next) as (keyof OpeningTrimSpec)[]) if (next[k] === undefined) delete next[k];
    updateOpeningAction(o.id, { trim: Object.keys(next).length ? next : undefined }, label);
  };
  const typ = (_k: keyof OpeningTrimSpec, val: number) => `${Math.round(val)}`;
  // * — типовое значение (поле пустое): требует уточнения
  const lab = (k: keyof OpeningTrimSpec, text: string) => (tr.assumed.has(k) ? `${text} *` : text);
  const casing = tr.casingSides !== 'none';
  const unsure = [...tr.assumed].filter((k) => (k.startsWith('sill') ? hasSill(o) : k === 'casingSides' || casing || k === 'frameDepth'));
  return (
    <Section title={hasSill(o) ? 'Монтаж: наличники и подоконник' : 'Монтаж: коробка и наличники'} summary={unsure.length ? 'типовые размеры — уточнить' : undefined}>
      {o.kind !== 'window' && (
        <OptNumberField
          label={lab('frameDepth', 'Глубина коробки')}
          value={o.trim?.frameDepth}
          suffix="мм"
          decimals={0}
          placeholder={typ('frameDepth', tr.frameDepth)}
          onCommit={(frameDepth) => set({ frameDepth }, 'Коробка двери')}
        />
      )}
      <div className="field">
        <span className="field-label">Наличник{tr.assumed.has('casingSides') ? ' (по умолчанию)' : ''}</span>
        <div className="segmented wrap">
          {CASING_SIDES.map((c) => (
            <button
              key={c.id}
              className={tr.casingSides === c.id ? 'active' : ''}
              onClick={() =>
                set(
                  {
                    casingSides: c.id === defaultCasingSides(o) && !o.trim?.casingSides ? undefined : c.id,
                  },
                  'Наличники',
                )
              }
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>
      {casing && (
        <div className="grid2">
          <OptNumberField
            label={lab('casingWidth', 'Ширина наличника')}
            value={o.trim?.casingWidth}
            suffix="мм"
            decimals={0}
            placeholder={typ('casingWidth', tr.casingWidth)}
            onCommit={(casingWidth) => set({ casingWidth }, 'Наличники')}
          />
          <OptNumberField
            label={lab('casingThickness', 'Выступ наличника')}
            value={o.trim?.casingThickness}
            suffix="мм"
            decimals={0}
            placeholder={typ('casingThickness', tr.casingThickness)}
            onCommit={(casingThickness) => set({ casingThickness }, 'Наличники')}
          />
        </div>
      )}
      {hasSill(o) && (
        <div className="grid2">
          <OptNumberField
            label={lab('sillDepth', 'Выступ подоконника')}
            value={o.trim?.sillDepth}
            suffix="мм"
            decimals={0}
            placeholder={typ('sillDepth', tr.sillDepth)}
            onCommit={(sillDepth) => set({ sillDepth }, 'Подоконник')}
          />
          <OptNumberField
            label={lab('sillThickness', 'Толщина подоконника')}
            value={o.trim?.sillThickness}
            suffix="мм"
            decimals={0}
            placeholder={typ('sillThickness', tr.sillThickness)}
            onCommit={(sillThickness) => set({ sillThickness }, 'Подоконник')}
          />
        </div>
      )}
      {unsure.length > 0 && (
        <p className="muted small">
          * Пустое поле — типовой размер (серым), <b>требует уточнения</b>: измерьте и впишите. По этим размерам мебель прилипает к наличнику и подоконнику и проверяются пересечения.
        </p>
      )}
      {hasSill(o) && <p className="muted small">Низ подоконника — {Math.round(o.sill - tr.sillThickness)} мм от пола: мебель ниже не мешает, выше — упирается.</p>}
      {o.kind !== 'hole' && (
        <>
          <div className="field">
            <span className="field-label">Откосы</span>
            <div className="segmented wrap">
              {(['none', 'plaster', 'pvc', 'drywall'] as const).map((k) => (
                <button key={k} aria-pressed={tr.reveal === k} className={tr.reveal === k ? 'active' : ''} onClick={() => set({ reveal: k === 'none' ? undefined : k }, 'Откосы')}>
                  {REVEAL_NAMES[k]}
                </button>
              ))}
            </div>
          </div>
          {(tr.reveal !== 'none' || o.kind === 'window') && (
            <OptNumberField
              label={lab('revealDepth', 'Глубина откоса (до рамы)')}
              value={o.trim?.revealDepth}
              suffix="мм"
              decimals={0}
              placeholder={typ('revealDepth', tr.revealDepth)}
              onCommit={(revealDepth) => set({ revealDepth }, 'Откосы')}
            />
          )}
          {tr.revealDepth < 40 && tr.reveal !== 'none' && <p className="muted small">Откоса почти нет: рама (коробка) на всю толщину стены. Впишите глубину откоса, если она больше.</p>}
          {tr.revealDepth >= 40 && (
            <div className="field">
              <span className="field-label">Розетка в откосе{o.kind === 'window' ? ` (на ${o.sill + REVEAL_SOCKET_ABOVE_SILL} мм — подоконник + 150)` : ''}</span>
              <div className="pair-buttons">
                <button onClick={() => addRevealSocket(o.id, 'start')}>＋ в левом откосе</button>
                <button onClick={() => addRevealSocket(o.id, 'end')}>＋ в правом откосе</button>
              </div>
            </div>
          )}
        </>
      )}
    </Section>
  );
}

let focusTimer: ReturnType<typeof setTimeout> | undefined;

/** Перейти к месту проверки: выбрать предмет (или дверь), сдвинуть план и на несколько секунд показать конфликт. */
export function focusWarning(w: PlanWarning): void {
  if (w.diag) {
    const v = getActiveVariant(useEditor.getState().project);
    const ids = w.diag.wallIds.filter((id) => v.walls[id]);
    if (ids.length) setSelection({ kind: 'walls', ids });
  } else if (w.openingId && (w.kind === 'door' || w.kind === 'doorway' || w.kind === 'window')) setSelection({ kind: 'opening', id: w.openingId });
  else if (w.furnitureIds.length) setSelection({ kind: 'furniture', ids: w.furnitureIds.slice(0, 1) });
  const pts = [...(w.polygon ?? []), ...(w.line ?? [])];
  if (pts.length && useEditor.getState().viewMode === '2d') {
    const b = bounds(pts);
    centerOn({ x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 });
  }
  useEditor.setState({ warnFocus: w.key });
  clearTimeout(focusTimer);
  focusTimer = setTimeout(() => useEditor.getState().warnFocus === w.key && useEditor.setState({ warnFocus: null }), 4000);
}

export function WarningsList() {
  const project = useEditor((s) => s.project);
  const focus = useEditor((s) => s.warnFocus);
  const v = getActiveVariant(project);
  const warnings = getWarnings(v, passageRule(project.settings), project.materials);
  const geometry = warnings.filter((w) => w.kind === 'geometry');
  // отделка: сначала то, что касается выбранной комнаты
  const sel = useEditor((s) => s.selection);
  const mine = (w: PlanWarning) => sel.kind === 'room' && !!w.rooms?.some((p) => Math.hypot(p.x - sel.point.x, p.y - sel.point.y) < 1);
  const finish = warnings.filter((w) => w.kind === 'finish').sort((a, b) => Number(mine(b)) - Number(mine(a)));
  const cabinet = warnings.filter((w) => w.kind === 'cabinet');
  const own = (w: PlanWarning) => w.kind !== 'geometry' && w.kind !== 'finish' && w.kind !== 'cabinet';
  const critical = warnings.filter((w) => w.level === 'critical' && own(w));
  const notes = warnings.filter((w) => w.level === 'note' && own(w));
  const list = (items: PlanWarning[]) => (
    <ul className="warnings">
      {items.map((w) => (
        <li
          key={w.key}
          ref={focus === w.key ? (el) => el?.scrollIntoView({ block: 'nearest' }) : undefined}
          className={`${w.level} ${focus === w.key ? 'focus' : ''}`}
          onClick={() => focusWarning(w)}
          title="Показать на плане"
        >
          {w.message}
          {w.diag?.fix && (
            <>
              {' '}
              <button
                className="link-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  fixDiagnosticAction(w.diag!);
                }}
              >
                Исправить: {w.diag.fix.toLowerCase()}
              </button>
            </>
          )}
          {w.fix && (
            <>
              {' '}
              <button
                className="link-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  if (w.fix!.kind === 'countertop') countertopForItems(w.fix!.ids);
                  else if (w.fix!.kind === 'deleteCountertop') deleteCountertop(w.fix!.ids[0]);
                  else if (w.fix!.kind === 'hoodToHob') moveHoodToHob(w.fix!.ids[0], w.fix!.ids[1]);
                  else alignRowHeightAction(w.fix!.ids);
                }}
              >
                Исправить: {w.fix.label}
              </button>
            </>
          )}
          {w.kind === 'finish' && w.openingId && w.rooms && (
            <span className="warn-actions">
              <button
                className="link-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelection({ kind: 'opening', id: w.openingId! });
                  focusWarning({ ...w, rooms: undefined });
                }}
              >
                Показать дверь
              </button>
              <button
                className="link-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  useEditor.setState({ finishSection: 'floor', floorOpen: 'steps', floorFocus: null, panelCollapsed: false });
                  setSelection({ kind: 'room', point: w.rooms![0] });
                }}
              >
                Параметры пола
              </button>
            </span>
          )}
          {w.fixes?.map((x) => (
            <span key={x.kind}>
              {' '}
              <button
                className="link-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  if (x.kind === 'fillGap') fillGap(x.ids[0], x.side!, x.width!);
                  else if (x.kind === 'growCabinet') growCabinetIntoGap(x.ids[0], x.side!, x.width!);
                  else if (x.kind === 'leaveGap') leaveGap(x.ids, x.side!);
                }}
              >
                {x.label}
              </button>
            </span>
          ))}
        </li>
      ))}
    </ul>
  );
  return (
    <div>
      {warnings.length === 0 && <p className="muted">Проблем не найдено.</p>}
      {critical.length > 0 && (
        <>
          <div className="block-title warn-title">Критические ({critical.length})</div>
          <p className="muted small">Перекрытый проход, пересечения, дверь не открывается — подсвечены на плане.</p>
          {list(critical)}
        </>
      )}
      {notes.length > 0 && (
        <>
          <div className="block-title">Замечания ({notes.length})</div>
          <p className="muted small">Касания, удары ручкой, узковато — на плане видны, когда выберете пункт.</p>
          {list(notes)}
        </>
      )}
      {cabinet.length > 0 && (
        <>
          <div className="block-title warn-title">Конструкция мебели ({cabinet.length})</div>
          <p className="muted small">Зоны секции не сходятся, полка пересекает ящик или нишу, техника не помещается в нишу.</p>
          {list(cabinet)}
        </>
      )}
      {finish.length > 0 && (
        <>
          <div className="block-title">Отделка ({finish.length})</div>
          <p className="muted small">Перепады чистого пола у дверей, тёплый пол под покрытием.</p>
          {list(finish)}
        </>
      )}
      {geometry.length > 0 && (
        <>
          <div className="block-title">Геометрия стен ({geometry.length})</div>
          <p className="muted small">Микрозазоры, разрывы, дубли, висящие концы. Щелчок — показать место, «Исправить» — соединить или удалить лишнее.</p>
          {list(geometry)}
        </>
      )}
      <button className="link-btn" onClick={() => openSettings('checks')}>
        Ширина прохода, рост жильцов — в настройках проверок…
      </button>
    </div>
  );
}

/** Что ставит инструмент «Короб». */
export function BoxTemplatePanel() {
  const t = useEditor((s) => s.boxTemplate);
  const unit = useEditor((s) => s.project.settings.unit);
  const set = (patch: Partial<typeof t>) => {
    useEditor.setState({ boxTemplate: { ...t, ...patch } });
    switchTool('box');
  };
  return (
    <div className="props">
      <SegmentedControl
        label="Форма короба"
        wrap={false}
        value={t.shape}
        options={[
          { value: 'rect', label: 'Прямоугольный' },
          { value: 'poly', label: 'Произвольный' },
        ]}
        onChange={(shape) => set({ shape })}
      />
      {t.shape === 'rect' ? (
        <div className="grid2">
          <LengthField label="Ширина" value={t.width} unit={unit} min={20} onCommit={(width) => set({ width })} />
          <LengthField label="Глубина" value={t.depth} unit={unit} min={20} onCommit={(depth) => set({ depth })} />
        </div>
      ) : (
        <p className="muted small">Обведите контур кликами — подойдёт для выступов любой формы.</p>
      )}
      <BoxHeight value={t.height} onChange={(height) => set({ height })} />
      <Check label="Ставить несколько подряд" checked={!!t.series} onChange={(series) => useEditor.setState({ boxTemplate: { ...t, series } })} />
    </div>
  );
}

/** Стороны короба: длина каждой вводом; прямоугольный можно превратить в произвольный. */
function BoxSides({ id }: { id: Id }) {
  const project = useEditor((s) => s.project);
  const selection = useEditor((s) => s.selection);
  const b = getActiveVariant(project).boxes[id];
  if (!b) return null;
  const unit = project.settings.unit;
  const poly = boxPolygon(b);
  const selEdge = selection.kind === 'box' ? selection.edge : undefined;
  const setLen = (k: number, L: number) => {
    const cur = getActiveVariant(useEditor.getState().project);
    const r = boxSetEdgeLength(cur.boxes[id], k, L, project.settings.lock90);
    if ('error' in r) flash(r.error);
    else commitVariant('Длина стороны короба', updateBoxes(cur, [id], { shape: 'poly', points: r.points }));
  };
  if (b.shape === 'rect')
    return (
      <button className="small-btn" onClick={() => commitVariant('Короб произвольной формы', updateBoxes(getActiveVariant(useEditor.getState().project), [id], boxAsPoly(b)))}>
        Изменить форму (вершины и стороны)
      </button>
    );
  return (
    <div className="field">
      <span className="field-label">Стороны ({poly.length}). Тяните вершину или сторону; двойной клик по стороне — новая точка, Delete — удалить выбранную.</span>
      {poly.map((a, k) => {
        const c = poly[(k + 1) % poly.length];
        return (
          <div key={k} className={`ct-row ${selEdge === k ? 'active' : ''}`}>
            <button className="ct-num" onClick={() => setSelection({ kind: 'box', ids: [id], edge: k })}>
              {k + 1}
            </button>
            <LengthField label="" value={Math.hypot(c.x - a.x, c.y - a.y)} unit={unit} min={10} onCommit={(L) => setLen(k, L)} />
          </div>
        );
      })}
    </div>
  );
}

function BoxHeight({ value, onChange }: { value: number | null; onChange: (h: number | null) => void }) {
  const unit = useEditor((s) => s.project.settings.unit);
  return (
    <>
      <Check label="Высота до потолка" checked={value === null} onChange={(c) => onChange(c ? null : 300)} />
      {value !== null && <LengthField label="Высота короба" value={value} unit={unit} min={10} onCommit={onChange} />}
    </>
  );
}

export function BoxProps({ ids }: { ids: Id[] }) {
  const project = useEditor((s) => s.project);
  const v = getActiveVariant(project);
  const unit = project.settings.unit;
  const boxes = ids.map((id) => v.boxes[id]).filter(Boolean);
  if (!boxes.length) return null;
  const b = boxes[0];
  const set = (patch: Partial<typeof b>, label: string) => commitVariant(label, updateBoxes(getActiveVariant(useEditor.getState().project), ids, patch));
  return (
    <div className="props">
      {boxes.length === 1 && b.shape === 'rect' && (
        <div className="dim-fields">
          <LengthField label="Ширина" value={b.width} unit={unit} min={20} onCommit={(width) => set({ width }, 'Размер короба')} />
          <LengthField label="Глубина" value={b.depth} unit={unit} min={20} onCommit={(depth) => set({ depth }, 'Размер короба')} />
          <LengthField label="Низ от пола" value={b.elevation ?? 0} unit={unit} min={0} onCommit={(elevation) => set({ elevation }, 'Высота короба от пола')} />
        </div>
      )}
      {!(boxes.length === 1 && b.shape === 'rect') && (
        <LengthField label="Низ от пола" value={b.elevation ?? 0} unit={unit} min={0} onCommit={(elevation) => set({ elevation }, 'Высота короба от пола')} />
      )}
      <BoxHeight value={b.height} onChange={(height) => set({ height }, 'Высота короба')} />
      <div className="kv">
        <span>{boxes.every(boxOnFloor) ? 'Площадь (вычтена из комнаты)' : 'Площадь (короб над полом — из комнаты не вычитается)'}</span>
        <b>{formatArea(boxes.reduce((s, x) => s + boxArea(x), 0))}</b>
      </div>
      {boxes.length === 1 && (
        <SectionGroup key={b.id}>
          <Section title={b.shape === 'rect' ? 'Поворот и стороны' : 'Стороны'} summary={b.shape === 'rect' ? `${Math.round(b.rotation)}°` : undefined}>
            {b.shape === 'rect' && <NumberField label="Поворот" value={b.rotation} suffix="°" onCommit={(rotation) => set({ rotation }, 'Поворот короба')} />}
            <BoxSides id={b.id} />
          </Section>
        </SectionGroup>
      )}
    </div>
  );
}

/** Положение проёма вводом: расстояния от углов до краёв — те же числа, что в цепочке размеров на плане. */
function OpeningPosition({ id }: { id: Id }) {
  const project = useEditor((st) => st.project);
  const v = getActiveVariant(project);
  const o = v.openings[id];
  const d = getDerived(v, project.settings.roomSort);
  const og = o ? openingGeom(d.geom, o) : null;
  if (!o || !og) return null;
  const e = openingEdges(og, openingDimSide(o, d.roomSides.get(o.wallId)));
  const unit = project.settings.unit;
  const set = (which: 'start' | 'end', mm: number) => {
    if (project.layers.walls.locked) return;
    commitVariant('Положение проёма', setOpeningEdgeDistance(getActiveVariant(useEditor.getState().project), id, which, mm, e.f0, e.f1));
  };
  const fields = [
    <LengthField key="s" label={e.startLabel} value={e.fromStart} unit={unit} min={0} onCommit={(mm) => set('start', mm)} />,
    <LengthField key="e" label={e.endLabel} value={e.fromEnd} unit={unit} min={0} onCommit={(mm) => set('end', mm)} />,
  ];
  // левый (верхний) угол — всегда первым
  return <div className="grid2">{e.startFirst ? fields : fields.reverse()}</div>;
}

/** От какой стороны стены считать привязки проёма: от комнаты A, от комнаты B (или снаружи), авто. */
function OpeningMeasureSide({ id }: { id: Id }) {
  const project = useEditor((st) => st.project);
  const v = getActiveVariant(project);
  const o = v.openings[id];
  const d = getDerived(v, project.settings.roomSort);
  if (!o) return null;
  const roomOn = (side: 'min' | 'max') => d.rooms.find((r) => r.sides.some((x) => x.wallId === o.wallId && x.side === side))?.displayName ?? 'снаружи';
  const current = openingDimSide(o, d.roomSides.get(o.wallId));
  const set = (dimSide: 'min' | 'max' | undefined) => updateOpeningAction(id, { dimSide }, 'Сторона размеров');
  return (
    <div className="field">
      <span className="field-label">Размеры считать от стороны</span>
      <SegmentedControl
        label="Размеры считать от стороны"
        value={o.dimSide ?? 'auto'}
        options={[
          ...(['max', 'min'] as const).map((side) => ({ value: side, label: roomOn(side), title: 'Положение проёма не меняется' })),
          { value: 'auto' as const, label: `авто (${roomOn(current)})` },
        ]}
        onChange={(side) => set(side === 'auto' ? undefined : side)}
      />
    </div>
  );
}

const SHAPES = [
  { id: 'rect', label: 'Прямоугольный' },
  { id: 'arch', label: 'Арка' },
  { id: 'rounded', label: 'Скруглённый' },
] as const;

/** Форма проёма без двери (по высоте) и эскиз спереди. */
function PassageShape({ value, onChange }: { value: OpeningValue; onChange: (patch: Partial<Opening>, label: string) => void }) {
  const unit = useEditor((st) => st.project.settings.unit);
  const shape = value.shape ?? 'rect';
  const spring = value.springHeight ?? Math.max(0, value.height - value.width / 2);
  const radius = value.cornerRadius ?? 150;
  return (
    <>
      <SegmentedControl label="Форма проёма" value={shape} options={SHAPES.map((sh) => ({ value: sh.id, label: sh.label }))} onChange={(s) => onChange({ shape: s }, 'Форма проёма')} />
      {shape === 'arch' && (
        <div className="grid2">
          <LengthField label="Начало арки от пола" value={spring} unit={unit} min={0} onCommit={(springHeight) => onChange({ springHeight: Math.min(springHeight, value.height) }, 'Арка')} />
          <LengthField label="Подъём арки" value={value.height - spring} unit={unit} min={0} onCommit={(rise) => onChange({ springHeight: Math.max(0, value.height - rise) }, 'Арка')} />
        </div>
      )}
      {shape === 'rounded' && (
        <LengthField label="Радиус скругления" value={radius} unit={unit} min={0} onCommit={(cornerRadius) => onChange({ cornerRadius: Math.min(cornerRadius, value.width / 2) }, 'Скругление')} />
      )}
      <OpeningSketch width={value.width} height={value.height} shape={shape} spring={spring} radius={radius} />
    </>
  );
}

/** Вид проёма спереди (живой эскиз): форма и размеры. */
function OpeningSketch({ width, height, shape, spring, radius }: { width: number; height: number; shape: 'rect' | 'arch' | 'rounded'; spring: number; radius: number }) {
  const W = 220;
  const k = Math.min(W / width, 150 / height);
  const w = width * k;
  const h = height * k;
  const ox = (W - w) / 2;
  const oy = 160 - h;
  const sp = spring * k;
  const r = Math.min(radius * k, w / 2, h);
  let d: string;
  if (shape === 'arch') {
    const rise = h - sp;
    d = `M${ox},160 L${ox},${160 - sp} A${w / 2},${Math.max(rise, 0.1)} 0 0 1 ${ox + w},${160 - sp} L${ox + w},160`;
  } else if (shape === 'rounded') {
    d = `M${ox},160 L${ox},${oy + r} Q${ox},${oy} ${ox + r},${oy} L${ox + w - r},${oy} Q${ox + w},${oy} ${ox + w},${oy + r} L${ox + w},160`;
  } else d = `M${ox},160 L${ox},${oy} L${ox + w},${oy} L${ox + w},160`;
  return (
    <svg className="sketch" viewBox="0 0 220 176" width="100%" role="img" aria-label="Эскиз проёма">
      <rect x="0" y="0" width="220" height="160" fill="#eceae6" />
      <path d={`${d} Z`} fill="#ffffff" stroke="#3a3f47" strokeWidth="1.5" />
      <line x1="0" y1="160" x2="220" y2="160" stroke="#3a3f47" />
      <text x="110" y="173" textAnchor="middle" fontSize="11" fill="#4a5059">
        {Math.round(width)} × {Math.round(height)}
      </text>
    </svg>
  );
}

const HOLE_SHAPES: ProfileShape[] = ['rectangle', 'circle', 'arch', 'polygon'];

/**
 * Отверстие и ниша (ТЗ 29.11, п. 21): сквозное / ниша, форма, размеры, высота от пола, глубина и сторона ниши, точки контура.
 * Глубина ниши не больше толщины стены за вычетом остатка (иначе стала бы сквозной). Контур проверяется перед записью.
 */
function HoleShape({
  value: o,
  place,
  onChange,
  drawOutline,
}: {
  value: OpeningValue & { offset?: number };
  place?: OpeningPlace;
  onChange: (patch: Partial<Opening>, label: string) => void;
  drawOutline?: () => void;
}) {
  const unit = useEditor((st) => st.project.settings.unit);
  const shape = o.profile?.shape ?? 'rectangle';
  const recess = o.cut?.kind === 'recess' ? o.cut : null;
  const maxDepth = place ? Math.max(10, place.wall.thickness - NICHE_MIN_BACK) : undefined;
  const setShape = (sh: ProfileShape) => {
    if (sh === shape) return;
    if (sh === 'circle') return onChange({ profile: { shape: 'circle' }, height: o.width }, 'Форма отверстия');
    if (sh === 'arch') return onChange({ profile: { shape: 'arch' }, height: Math.max(o.height, o.width / 2) }, 'Форма отверстия');
    if (sh === 'polygon') return onChange({ profile: { shape: 'polygon', points: editablePoints({ ...o, id: '', wallId: '', offset: 0 }) } }, 'Форма отверстия');
    onChange({ profile: { shape: 'rectangle' } }, 'Форма отверстия');
  };
  const pts = o.profile?.shape === 'polygon' ? o.profile.points : [];
  const setPoints = (next: { x: number; y: number }[], label: string) => {
    const why = polygonProblem(next);
    if (why) return flash(`Контур не изменён: ${why.toLowerCase()}`);
    onChange(polygonFit(o, next), label);
  };
  return (
    <>
      <SegmentedControl
        label="Исполнение"
        value={!!recess}
        options={[
          { value: false, label: 'Сквозное' },
          { value: true, label: 'Ниша' },
        ]}
        onChange={(niche) => (niche ? onChange({ cut: { kind: 'recess', side: 'max', depth: Math.min(100, maxDepth ?? 100) } }, 'Ниша') : onChange({ cut: undefined }, 'Сквозное отверстие'))}
      />
      <SegmentedControl label="Форма" value={shape} options={HOLE_SHAPES.map((sh) => ({ value: sh, label: PROFILE_NAMES[sh] }))} onChange={setShape} />
      <div className="dim-fields">
        {shape === 'circle' ? (
          <LengthField label="Диаметр" value={o.width} unit={unit} min={20} onCommit={(dm) => onChange({ width: dm, height: dm }, 'Диаметр отверстия')} />
        ) : (
          <>
            <LengthField label="Ширина" value={o.width} unit={unit} min={20} onCommit={(width) => onChange({ width }, 'Ширина отверстия')} />
            <LengthField label="Высота" value={o.height} unit={unit} min={20} onCommit={(height) => onChange({ height }, 'Высота отверстия')} />
          </>
        )}
        <LengthField label="От пола" value={o.sill} unit={unit} min={0} onCommit={(sill) => onChange({ sill }, 'Высота отверстия от пола')} />
        {shape === 'arch' && (
          <LengthField
            label="Подъём арки"
            value={Math.min(o.profile?.shape === 'arch' ? (o.profile.rise ?? o.width / 2) : o.width / 2, o.height)}
            unit={unit}
            min={0}
            onCommit={(rise) => onChange({ profile: { shape: 'arch', rise: Math.min(rise, o.height) } }, 'Арка отверстия')}
          />
        )}
        {recess && (
          <LengthField
            label="Глубина"
            value={recess.depth}
            unit={unit}
            min={10}
            max={maxDepth}
            onCommit={(depth) => onChange({ cut: { ...recess, depth: Math.min(depth, maxDepth ?? depth) } }, 'Глубина ниши')}
          />
        )}
      </div>
      {recess && place && (
        <div className="field">
          <span className="field-label">Ниша со стороны</span>
          <SegmentedControl
            label="Ниша со стороны"
            value={recess.side}
            options={(['min', 'max'] as const).map((sd) => ({ value: sd, label: place.sides[sd] }))}
            onChange={(side) => onChange({ cut: { ...recess, side } }, 'Сторона ниши')}
          />
          {maxDepth !== undefined && (
            <span className="muted small">
              Стена {Math.round(place.wall.thickness)} мм: ниша не глубже {Math.round(maxDepth)} мм.
            </span>
          )}
        </div>
      )}
      {shape === 'polygon' && (
        <div className="field">
          <span className="field-label">Точки контура (от левого нижнего угла, мм)</span>
          {pts.map((p, i) => (
            <div key={i} className="hole-pt">
              <NumberField
                label={`${i + 1}. X`}
                value={p.x}
                suffix="мм"
                decimals={0}
                onCommit={(x) =>
                  setPoints(
                    pts.map((q, k) => (k === i ? { ...q, x } : q)),
                    'Точка контура',
                  )
                }
              />
              <NumberField
                label="Y"
                value={p.y}
                suffix="мм"
                decimals={0}
                onCommit={(y) =>
                  setPoints(
                    pts.map((q, k) => (k === i ? { ...q, y } : q)),
                    'Точка контура',
                  )
                }
              />
              <button
                aria-label="Удалить точку"
                className="icon-btn"
                title="Удалить точку"
                disabled={pts.length <= 3}
                onClick={() =>
                  setPoints(
                    pts.filter((_, k) => k !== i),
                    'Удалить точку контура',
                  )
                }
              >
                <Icon name="close" size={16} />
              </button>
            </div>
          ))}
          <button
            onClick={() => {
              const a = pts[pts.length - 1];
              const b = pts[0];
              setPoints([...pts, { x: Math.round((a.x + b.x) / 2), y: Math.round((a.y + b.y) / 2) }], 'Точка контура');
            }}
          >
            ＋ Точка (между последней и первой)
          </button>
          {drawOutline && <button onClick={drawOutline}>✎ Нарисовать контур на развёртке</button>}
        </div>
      )}
      <HoleSketch o={o} />
    </>
  );
}

/** Новые точки контура (от левого нижнего угла прежнего блока) → поля проёма: габарит, центр, низ. */
function polygonFit(o: OpeningValue & { offset?: number }, next: { x: number; y: number }[]): Partial<Opening> {
  const left = (o.offset ?? 0) - o.width / 2;
  const patch = polygonPatch(next, { left, bottom: o.sill });
  // у шаблона инструмента положения нет — только форма и размеры
  if (o.offset === undefined) delete patch.offset;
  return patch;
}

/** Эскиз отверстия спереди — тот же контур, что в 3D и на развёртке. */
function HoleSketch({ o }: { o: OpeningValue }) {
  const out = openingOutline({ ...o, id: '', wallId: '', offset: 0 });
  const W = 220;
  const top = Math.max(o.sill + o.height, 1);
  const k = Math.min(W / Math.max(o.width * 1.6, 1), 150 / top);
  const ox = (W - o.width * k) / 2;
  const d = out.map((p, i) => `${i ? 'L' : 'M'}${(ox + p.x * k).toFixed(1)},${(160 - p.y * k).toFixed(1)}`).join(' ') + ' Z';
  const niche = o.cut?.kind === 'recess';
  return (
    <svg className="sketch" viewBox="0 0 220 176" width="100%" role="img" aria-label="Эскиз отверстия">
      <rect x="0" y="0" width="220" height="160" fill="#eceae6" />
      <path d={d} fill={niche ? '#d9dcdf' : '#ffffff'} stroke="#3a3f47" strokeWidth="1.5" />
      <line x1="0" y1="160" x2="220" y2="160" stroke="#3a3f47" />
      <text x="110" y="173" textAnchor="middle" fontSize="11" fill="#4a5059">
        {Math.round(o.width)} × {Math.round(o.height)}, от пола {Math.round(o.sill)}
        {niche ? ', ниша' : ''}
      </text>
    </svg>
  );
}
