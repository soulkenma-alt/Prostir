// Правая панель в рабочем пространстве «Отделка» (ТЗ 29.11.2026, п. 11, 44–45): только внешний вид выбранного —
// материалы и цвета; форма, размеры и расстановка здесь не меняются (они в «Проектировании»).
// Редакторы те же, что были в панелях проектирования (MaterialPicker, BodyMaterials, RoomFloorBlock, MaterialProps) — данные прежние.
import { useEffect, useMemo, useState } from 'react';
import { saveCabinetTemplate } from '../commands/brushActions';
import { cabinetParts, type CabinetPart } from '../geometry/furniture/cabinetParts';
import { baseKey, groupKey, groupName, isFrontPart, lookColor, lookGroupOf, presentGroups, withLook, type LookGroup, type PartLook } from '../model/partLooks';
import { ParamLooks } from './furniture/ParamEditor';
import { ctxOf } from '../geometry/families';
import { selectedRoom, updateOpeningAction } from '../commands/actions';
import { editCabinet, editCabinets } from '../commands/cabinetActions';
import { updateCountertopAction } from '../commands/countertopActions';
import { facadeSuffixes } from '../geometry/furniture/cabinetParts';
import { applyFacadeLook, cabinetOf, type CabinetSpec } from '../model/cabinet';
import { getActiveVariant } from '../model/factory';
import { groupMembers } from '../model/items';
import { FACADE_GROUPS, resolveAppearance } from '../model/materials';
import type { FurnitureItem, Id } from '../model/types';
import { useEditor } from '../store/editor';
import { MaterialProps } from './FinishPanels';
import { RoomFloorBlock } from './FloorPanel';
import { BodyMaterials } from './furniture/CabinetBody';
import { facadeSuffix } from './furniture/cabinetUi';
import { MaterialPicker } from './MaterialPicker';
import { Section, SectionGroup } from './fields';
import { setWorkspace } from './workspace';
import { catalogCovers } from './sheet';
import { MatSelect, RoomCeilingBlock, RoomWallsBlock, WallSideFinish } from './WallCeilingPanels';
import { applyToWalls } from '../commands/wallCeilingActions';
import { FinishSummary } from './FinishMulti';
import { FurniturePartsBlock, SlabsBlock } from './EstimateParts';
import { GoodsShopSection } from './PriceLinkFields';

const CT_DEFAULT = '#d9d4cc';

export function FinishProperties() {
  // пипетка — в «Цвет», валик — в «Шаблоны» (меню слева); в свойствах их нет (11.12.2026)
  return <FinishBody />;
}

function FinishBody() {
  const sel = useEditor((s) => s.selection);
  const project = useEditor((s) => s.project);
  const v = getActiveVariant(project);
  if (sel.kind === 'material') return <MaterialProps id={sel.id} />;
  if (sel.kind === 'none') return <FinishSummary />;
  if (sel.kind === 'room') return <RoomFinish />;
  if (sel.kind === 'furniture') return <FurnitureFinish ids={sel.ids} part={sel.part} />;
  if (sel.kind === 'countertop') {
    const c = v.countertops[sel.id];
    if (!c) return null;
    return (
      <div className="props">
        <MaterialPicker
          label="Столешница"
          material={c.material}
          color={c.color}
          inherit={{ color: CT_DEFAULT, source: 'default', label: 'по умолчанию' }}
          onMaterial={(material) => updateCountertopAction(c.id, { material }, 'Материал столешницы')}
          onColor={(color) => updateCountertopAction(c.id, { color, material: undefined }, 'Цвет столешницы')}
        />
        {/* смета — как в «Проектировании» (14.12.2026) */}
        <SectionGroup key={c.id} initial="Смета: плиты и швы">
          <Section title="Смета: плиты и швы">
            <SlabsBlock ctIds={[c.id]} apronIds={[]} compact />
          </Section>
          <GoodsShopSection target="countertop" id={c.id} />
        </SectionGroup>
      </div>
    );
  }
  if (sel.kind === 'opening') {
    const o = v.openings[sel.id];
    if (!o) return null;
    if (o.kind !== 'door') return <NoFinish text="У окна и проёма без двери пока нет настроек отделки (откосы и подоконник — с отделкой стен)." />;
    return (
      <div className="props">
        <MaterialPicker label="Полотно двери" material={o.leafMaterial} onMaterial={(leafMaterial) => updateOpeningAction(o.id, { leafMaterial }, 'Материал двери')} />
      </div>
    );
  }
  if (sel.kind === 'walls') return <WallsFinish ids={sel.ids} />;
  return <NoFinish text="У этого объекта нет настроек отделки." />;
}

/** Одна стена — её стороны и слои отделки; несколько (рамкой, Shift) — общий материал на все, потом каждая по отдельности. */
function WallsFinish({ ids }: { ids: Id[] }) {
  const side = useEditor((s) => s.wallSide);
  const [mat, setMat] = useState<Id | undefined>('std-paint');
  const id = ids[0];
  return (
    <div className="props">
      {ids.length > 1 && (
        <div className="floor-slot open">
          <p className="small">
            <b>Выбрано стен: {ids.length}.</b> Основная отделка — на стороны, обращённые в комнаты (полосы и фартуки остаются).
          </p>
          <MatSelect value={mat} surface="wall" onChange={setMat} />
          <button className="wide" disabled={!mat} onClick={() => mat && applyToWalls(ids, mat)}>
            Применить ко всем выбранным
          </button>
          <p className="muted small">Ниже — первая из выбранных.</p>
        </div>
      )}
      <WallSideFinish key={`${id}:${side?.wallId === id ? side.side : ''}`} wallId={id} />
    </div>
  );
}

function NoFinish({ text }: { text: string }) {
  return (
    <div className="props">
      <p className="muted small">{text}</p>
      <button onClick={() => setWorkspace('design')}>Свойства формы — в «Проектировании»</button>
    </div>
  );
}

/** Открыт раздел бокового меню «Пол» / «Стены» / «Потолок» — справа только он (11.12.2026). */
const ONLY: Partial<Record<string, { id: 'floor' | 'walls' | 'ceiling'; title: string }>> = {
  ffloor: { id: 'floor', title: 'Пол' },
  fwalls: { id: 'walls', title: 'Стены' },
  fceiling: { id: 'ceiling', title: 'Потолок' },
};

function RoomFinish() {
  const section = useEditor((s) => s.finishSection);
  const catalog = useEditor((s) => s.catalog);
  const marked = useEditor((s) => s.finishMarked);
  const room = selectedRoom();
  if (!room) return <p className="muted">Комната больше не замкнута.</p>;
  // отметки сохранены, а открыта одна комната — явно: правка только её
  const onlyNote = marked.length > 0 && (
    <p className="hint small">
      Только «{room.displayName}». Отмеченные комнаты ({marked.length}) — слева, щелчком по образцу.{' '}
      <button className="link-btn" onClick={() => useEditor.setState({ selection: { kind: 'none' } })}>
        К отмеченным
      </button>
    </p>
  );
  // на узком экране каталог закрывается при выборе комнаты — тогда раздел, из которого её открыли
  const only = catalog ? ONLY[catalog] : section && catalogCovers() ? ONLY[{ floor: 'ffloor', walls: 'fwalls', ceiling: 'fceiling' }[section]] : undefined;
  if (only)
    return (
      <div className="props">
        <div className="target-title">
          {only.title} · {room.displayName}
        </div>
        {onlyNote}
        {only.id === 'floor' ? <RoomFloorBlock room={room} /> : only.id === 'walls' ? <RoomWallsBlock room={room} /> : <RoomCeilingBlock room={room} />}
      </div>
    );
  return (
    <div className="props">
      <div className="target-title">Отделка · {room.displayName}</div>
      {onlyNote}
      <SectionGroup key={`${room.key}:${section ?? ''}`} initial={section ?? 'floor'}>
        <Section title="Пол" id="floor">
          <RoomFloorBlock room={room} />
        </Section>
        <Section title="Стены" id="walls">
          <RoomWallsBlock room={room} />
        </Section>
        <Section title="Потолок" id="ceiling">
          <RoomCeilingBlock room={room} />
        </Section>
      </SectionGroup>
    </div>
  );
}

type Scope = 'part' | 'section' | 'cabinet' | 'group' | 'selected';

/** Отделка мебели: корпусная — фасады (выбранный / секция / шкаф / группа / все выбранные), корпус, ручки; прочая — материал, если есть. */
function FurnitureFinish({ ids, part }: { ids: Id[]; part?: string }) {
  const project = useEditor((s) => s.project);
  const v = getActiveVariant(project);
  const items = ids.map((id) => v.furniture[id]).filter((f): f is FurnitureItem => !!f);
  const cabs = items.filter((f) => cabinetOf(f));
  const f = items[0];
  const c = f ? cabinetOf(f) : null;
  if (!f) return null;
  // цена и ссылка (смета) — и у некорпусной мебели (14.12.2026)
  const shop =
    items.length === 1 ? (
      <SectionGroup key={f.id}>
        <GoodsShopSection target="furniture" id={f.id} />
      </SectionGroup>
    ) : null;
  if (!c && !cabs.length && ctxOf(f))
    return (
      <div className="props">
        <ParamLooks f={f} />
        {shop}
      </div>
    );
  if (!c)
    return (
      <>
        <NoFinish
          text={
            cabs.length
              ? 'Первый выбранный предмет — не корпусная мебель. Выберите шкаф, чтобы менять фасады и корпус.'
              : 'Материалы этого предмета (ткань, дерево) пока задаются в его свойствах в «Проектировании». Здесь — фасады и корпус шкафов, столешницы, двери, пол.'
          }
        />
        {shop && <div className="props">{shop}</div>}
      </>
    );
  return <CabinetFinish f={f} c={c} part={part} selected={cabs.map((x) => x.id)} />;
}

function CabinetFinish({ f, c, part, selected }: { f: FurnitureItem; c: CabinetSpec; part?: string; selected: Id[] }) {
  const v = getActiveVariant(useEditor((s) => s.project));
  const suffix = facadeSuffix(part?.replace(/:handle$/, ''));
  const sid = suffix ? /^sec:([^:]+):/.exec(part ?? '')?.[1] : undefined;
  const sec = sid ? c.sections.find((s) => s.id === sid) : undefined;
  const group = f.groupId ? groupMembers(v, f.id).filter((id) => v.furniture[id] && cabinetOf(v.furniture[id])) : [];
  const scopes: [Scope, string][] = [
    ...(suffix && sec ? ([['part', 'выбранному фасаду']] as [Scope, string][]) : []),
    ...(sec && c.sections.length > 1 ? ([['section', 'секции']] as [Scope, string][]) : []),
    ['cabinet', 'всему шкафу'],
    ...(group.length > 1 ? ([['group', `группе (${group.length})`]] as [Scope, string][]) : []),
    ...(selected.length > 1 ? ([['selected', `всем выбранным (${selected.length})`]] as [Scope, string][]) : []),
  ];
  const narrow: Scope = selected.length > 1 ? 'selected' : suffix && sec ? 'part' : 'cabinet';
  const [scope, setScope] = useState<Scope>(narrow);
  // сменился выбранный фасад / шкаф — самая узкая область
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setScope(narrow), [f.id, part, selected.length]);
  const sc: Scope = scopes.some(([k]) => k === scope) ? scope : 'cabinet';

  const many = sc === 'group' ? group : sc === 'selected' ? selected : null;
  const ov = sec && suffix ? sec.facades?.[suffix] : undefined;
  const cabinetLook = resolveAppearance(c.facadeMaterial, c.facadeColor, c.facadeColor);
  const look = (l: { material?: string; color?: string }) => {
    const what = l.material ? 'Материал' : 'Цвет';
    if (many) return editCabinets(many, (x) => applyFacadeLook(x, '', '', [], l, 'cabinet'), `${what} фасадов (${many.length})`);
    if (sc === 'cabinet') return editCabinet(f.id, (x) => applyFacadeLook(x, '', '', [], l, 'cabinet'), `${what} фасадов шкафа`);
    if (!sec || (sc === 'part' && !suffix)) return;
    const key = suffix ?? facadeSuffixes(f, c, sec.id)[0] ?? '';
    editCabinet(f.id, (x) => applyFacadeLook(x, sec.id, key, facadeSuffixes(f, x, sec.id), l, sc === 'part' ? 'part' : 'section'), sc === 'part' ? `${what} фасада` : `${what} фасадов секции`);
  };
  const resetPart =
    sc === 'part' && sec && suffix && ov ? () => editCabinet(f.id, (x) => applyFacadeLook(x, sec.id, suffix, facadeSuffixes(f, x, sec.id), null, 'part'), 'Фасад как у шкафа') : undefined;
  const bodyMany = (fn: (x: CabinetSpec) => CabinetSpec, label: string) => (many ? editCabinets(many, fn, `${label} (${many.length})`) : editCabinet(f.id, fn, label));
  // отделка по деталям (п. 46, 50): выбранная деталь (не фасад) и группы «все полки», «цоколь»…
  const parts = useMemo(() => cabinetParts(f, c), [f, c]);
  const plain = useMemo(() => cabinetParts(f, { ...c, looks: undefined }), [f, c]);
  const selPart = part ? (parts.find((p) => p.key === part) ?? parts.find((p) => p.key === baseKey(part))) : undefined;
  const detail = selPart && !isFrontPart(selPart) && selPart.role !== 'glass' && selPart.role !== 'niche' ? selPart : undefined;
  const groups = presentGroups(parts);
  const ownGroups = groups.filter((g) => c.looks?.[groupKey(g)]).length;
  const setLook = (key: string, l: PartLook | null, label: string) => bodyMany((x) => ({ ...x, looks: withLook(x.looks, key, l) }), label);

  return (
    <div className="props">
      <div className="field">
        <span className="field-label">Применить к</span>
        <div className="segmented wrap" role="radiogroup" aria-label="Где менять материал">
          {scopes.map(([k, l]) => (
            <button key={k} role="radio" aria-checked={sc === k} className={sc === k ? 'active' : ''} onClick={() => setScope(k)}>
              {l}
            </button>
          ))}
        </div>
        {!suffix && <span className="muted small">Свой цвет одного фасада — кликните фасад в 3D или на развёртке.</span>}
      </div>
      <SectionGroup key={`${f.id}:${detail?.key ?? ''}`} initial={detail ? 'Деталь' : 'Фасады'}>
        {detail && <DetailSection c={c} part={detail} plain={plain} onSet={setLook} many={many?.length} />}
        <Section title="Фасады" summary={cabinetLook.label}>
          <MaterialPicker
            groups={FACADE_GROUPS}
            label={sc === 'part' ? 'Этот фасад' : sc === 'section' ? 'Фасады секции' : many ? `Фасады (${many.length})` : 'Фасады шкафа'}
            material={sc === 'part' ? ov?.material : c.facadeMaterial}
            color={sc === 'part' ? ov?.color : c.facadeColor}
            inherit={sc === 'part' ? cabinetLook : undefined}
            onMaterial={(material) => material && look({ material })}
            onColor={(color) => look({ color })}
            onReset={resetPart}
            resetLabel="Как у шкафа"
          />
        </Section>
        <Section title="Корпус" summary={resolveAppearance(c.bodyMaterial, c.bodyColor, c.bodyColor).label}>
          {many ? (
            <MaterialPicker
              label={`Корпус (${many.length})`}
              material={c.bodyMaterial}
              color={c.bodyColor}
              onMaterial={(bodyMaterial) => bodyMany((x) => ({ ...x, bodyMaterial }), 'Материал корпуса')}
              onColor={(bodyColor) => bodyMany((x) => ({ ...x, bodyColor, bodyMaterial: undefined }), 'Цвет корпуса')}
            />
          ) : (
            <BodyMaterials f={f} c={c} />
          )}
        </Section>
        {groups.length > 0 && (
          <Section title="Детали по видам" summary={ownGroups ? `своих: ${ownGroups}` : 'как у корпуса'}>
            <GroupLooks c={c} groups={groups} plain={plain} initial={detail ? lookGroupOf(detail.role) : null} onSet={setLook} many={many?.length} />
          </Section>
        )}
        <Section title="Ручки" summary={c.handle.kind === 'none' ? 'без ручек' : ''}>
          {c.handle.kind === 'none' ? (
            <p className="muted small">Без ручек — вид ручек выбирается в «Проектировании» (Фасады → Ручки).</p>
          ) : (
            <label className="field">
              <span className="field-label">Цвет ручек{many ? ` (${many.length})` : ''}</span>
              <input type="color" value={c.handle.color} onChange={(e) => bodyMany((x) => ({ ...x, handle: { ...x.handle, color: e.target.value } }), 'Цвет ручек')} />
            </label>
          )}
        </Section>
        {/* смета — как в «Проектировании» (14.12.2026): материалы корпуса и фасадов влияют на неё прямо здесь */}
        <Section title="Смета: на заказ по деталям">
          <FurniturePartsBlock ids={many ?? [f.id]} defaultOpen />
        </Section>
        {!many && <GoodsShopSection target="furniture" id={f.id} />}
      </SectionGroup>
      {!many && (
        <button className="small-btn" onClick={() => saveCabinetTemplate(f.id)} title="Сохранить отделку этого шкафа как шаблон валика — потом кликами на другие шкафы">
          🖌 Отделку шкафа — в валик
        </button>
      )}
    </div>
  );
}

type SetLook = (key: string, l: PartLook | null, label: string) => void;

/** Выбранная деталь (полка, боковина, цоколь, ручка…): свой вид у неё одной или у всех деталей этого вида. */
function DetailSection({ c, part, plain, onSet, many }: { c: CabinetSpec; part: CabinetPart; plain: CabinetPart[]; onSet: SetLook; many?: number }) {
  const key = baseKey(part.key);
  const g = lookGroupOf(part.role);
  const own = c.looks?.[key];
  const base = plain.find((p) => p.key === part.key) ?? part;
  const gl = g ? c.looks?.[groupKey(g)] : undefined;
  const inh = gl ? lookColor(gl, base.color) : { color: base.color, material: base.material };
  const inherit = resolveAppearance(inh.material, inh.material ? undefined : inh.color, inh.color);
  return (
    <Section title="Деталь" summary={part.name}>
      <MaterialPicker
        label={many ? `${part.name} (${many})` : part.name}
        material={own?.material}
        color={own?.color}
        inherit={{ ...inherit, source: 'inherited', label: gl ? `как у всех: ${inherit.label}` : inherit.label }}
        onMaterial={(material) => material && onSet(key, { material }, `${part.name}: материал`)}
        onColor={(color) => onSet(key, { color }, `${part.name}: цвет`)}
        onReset={own ? () => onSet(key, null, `${part.name}: как у всех`) : undefined}
        resetLabel="Как у всех"
      />
      {g && <p className="muted small">Всем деталям вида «{groupName(g)}» сразу — в разделе «Детали по видам».</p>}
    </Section>
  );
}

/** Группы деталей: все полки, перегородки, цоколь, опоры, ручки, короба ящиков… */
function GroupLooks({ c, groups, plain, initial, onSet, many }: { c: CabinetSpec; groups: LookGroup[]; plain: CabinetPart[]; initial: LookGroup | null; onSet: SetLook; many?: number }) {
  const [g0, setG] = useState<LookGroup>(initial && groups.includes(initial) ? initial : groups[0]);
  const g = groups.includes(g0) ? g0 : groups[0];
  const key = groupKey(g);
  const own = c.looks?.[key];
  const sample = plain.find((p) => lookGroupOf(p.role) === g);
  const inherit = resolveAppearance(sample?.material, sample?.material ? undefined : sample?.color, sample?.color ?? '#cccccc');
  return (
    <>
      <div className="segmented wrap" role="radiogroup" aria-label="Вид деталей">
        {groups.map((x) => (
          <button key={x} role="radio" aria-checked={g === x} className={g === x ? 'active' : ''} onClick={() => setG(x)}>
            {groupName(x)}
            {c.looks?.[groupKey(x)] ? ' •' : ''}
          </button>
        ))}
      </div>
      <MaterialPicker
        label={`Все: ${groupName(g).toLowerCase()}${many ? ` (${many} шкафов)` : ''}`}
        material={own?.material}
        color={own?.color}
        inherit={{ ...inherit, source: 'inherited', label: `как у корпуса: ${inherit.label}` }}
        onMaterial={(material) => material && onSet(key, { material }, `${groupName(g)}: материал`)}
        onColor={(color) => onSet(key, { color }, `${groupName(g)}: цвет`)}
        onReset={own ? () => onSet(key, null, `${groupName(g)}: как у корпуса`) : undefined}
        resetLabel="Как у корпуса"
      />
      <p className="muted small">«•» — у вида свой цвет. Своя отделка одной детали главнее; при смене конструкции отделка видов сохраняется.</p>
    </>
  );
}
