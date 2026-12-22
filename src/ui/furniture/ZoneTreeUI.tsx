// Полное дерево секций в панели шкафа (ТЗ «Мебель → Кухня» §6.2): кнопки открывания, деление зоны по вертикали
// и по горизонтали, колонки (ширина, замок, добавить/удалить), вложенные зоны. Все правки — `editZoneTree` (одна отмена).
import { FrontIcon, OPENING_ICON } from './FrontIcons';
import { Icon } from '../icons';
import { editZoneTree } from '../../commands/cabinetActions';
import type { CabinetSpec, OpenKind, SectionSpec, ZoneCol, ZoneKind, ZoneSpec } from '../../model/cabinet';
import { colLayout, insertInColumn, patchInTree, removeInTree, sectionFrontW, setColWidth, setColZoneHeight, splitHorizontal, splitVertical, unsplit, addColumn } from '../../model/sectionTree';
import { stackLayout } from '../../model/cabinetStack';
import type { FurnitureItem, Id } from '../../model/types';
import { askConfirm, pickCabinetPart, useEditor } from '../../store/editor';
import { LengthField } from '../fields';

/** Вид открывания (§6.2) — одна кнопка задаёт тип фасада и открывание. */
export type OpeningChoice = 'left' | 'right' | 'two' | 'up' | 'down' | 'sliding' | 'none';
export const OPENING_CHOICES: { id: OpeningChoice; title: string }[] = [
  { id: 'left', title: 'Левая' },
  { id: 'right', title: 'Правая' },
  { id: 'two', title: 'Две' },
  { id: 'up', title: 'Подъём вверх' },
  { id: 'down', title: 'Откидная вниз' },
  { id: 'sliding', title: 'Раздвижная' },
  { id: 'none', title: 'Нет фасада' },
];

/** Текущий вид открывания зоны (ящик, ниша, глухая — нет кнопки). */
export function openingOf(z: ZoneSpec): OpeningChoice | null {
  if (z.kind === 'open') return 'none';
  if (z.kind === 'flap') return z.opening === 'down' ? 'down' : 'up';
  if (z.kind !== 'door') return null;
  if (z.opening === 'sliding') return 'sliding';
  if ((z.doors ?? 1) === 2) return 'two';
  return z.opening === 'right' ? 'right' : 'left';
}

/** Что меняет выбор: тип зоны и поля фасада. */
export function openingPatch(ch: OpeningChoice): { kind: ZoneKind; patch: Partial<ZoneSpec> } {
  switch (ch) {
    case 'left':
    case 'right':
      return { kind: 'door', patch: { doors: 1, opening: ch } };
    case 'two':
      return { kind: 'door', patch: { doors: 2, opening: 'left' } };
    case 'sliding':
      return { kind: 'door', patch: { doors: 2, opening: 'sliding' } };
    case 'up':
      return { kind: 'flap', patch: { opening: 'up' as OpenKind } };
    case 'down':
      return { kind: 'flap', patch: { opening: 'down' as OpenKind } };
    default:
      return { kind: 'open', patch: {} };
  }
}

/** Доступность по геометрии: две створки и раздвижная — от 300 мм ширины, подъём/откидная — до 1200 мм. */
export function openingAllowed(ch: OpeningChoice, w: number, h: number): boolean {
  if (ch === 'two' || ch === 'sliding') return w >= 300;
  if (ch === 'up' || ch === 'down') return w <= 1200 && h <= 900;
  return true;
}

export function OpeningButtons({ z, w, h, onPick }: { z: ZoneSpec; w: number; h: number; onPick: (ch: OpeningChoice) => void }) {
  const cur = openingOf(z);
  return (
    <div className="field">
      <span className="field-label">Открывание</span>
      <div className="front-choice opening-buttons">
        {OPENING_CHOICES.map((o) => {
          const ok = openingAllowed(o.id, w, h);
          return (
            <button
              key={o.id}
              className={`front-btn ${cur === o.id ? 'active' : ''}`}
              disabled={!ok}
              aria-pressed={cur === o.id}
              title={ok ? o.title : `${o.title}: не подходит по размеру фасада ${Math.round(w)}×${Math.round(h)}`}
              onClick={() => cur !== o.id && onPick(o.id)}
            >
              <FrontIcon name={OPENING_ICON[o.id]} />
              <span>{o.title}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

const NAME: Record<ZoneKind, string> = { drawer: 'Ящик', door: 'Дверь', flap: 'Откидной', open: 'Открытая', niche: 'Ниша', blind: 'Глухая', split: 'Колонки' };
/** Подписи кнопок «Тип» — как у зон по высоте (ZonePanel). */
const KIND_LABEL: Record<ZoneKind, string> = { drawer: 'ящик', door: 'дверь', flap: 'откидной', open: 'открытая полка', niche: 'ниша', blind: 'глухая панель', split: 'колонки' };

/** Id вложенной зоны из ключа детали («sec:<id>:drawer:<z>», «sec:<id>:door@<z>:0», «flap@<z>», «blind@<z>»). */
export function zoneIdOfPart(part?: string): string | undefined {
  if (!part) return undefined;
  const rest = part.split(':').slice(2);
  const head = rest[0] ?? '';
  const at = head.indexOf('@');
  if (at > 0) return head.slice(at + 1);
  if (head === 'drawer') return rest[1];
  return undefined;
}

/** Колонки зоны «split»: ширины, замки, вложенные зоны и их правка. */
export function SplitEditor({ f, c, sec, z, H, W, part }: { f: FurnitureItem; c: CabinetSpec; sec: SectionSpec; z: ZoneSpec; H: number; W: number; part?: string }) {
  const unit = useEditor((s) => s.project.settings.unit);
  const run = (fn: (zs: ZoneSpec[]) => ZoneSpec[] | { error: string }, label: string) => editZoneTree(f.id, sec.id, fn, label);
  const sel = zoneIdOfPart(part);
  const C = colLayout(z.cols!, W, c.gap);
  return (
    <div className="zone-tree">
      <span className="field-label">Колонки (слева направо)</span>
      {C.boxes.map((b, ci) => {
        const col = b.col;
        const S = stackLayout(col.zones, H, c.gap);
        return (
          <div key={col.id} className="zone-col">
            <div className="zone-main">
              <span className="zone-name">Колонка {ci + 1}</span>
              <LengthField label="" value={Math.round(b.x1 - b.x0)} unit={unit} min={100} onCommit={(v) => run((zs) => setColWidth(zs, col.id, v, true), 'Ширина колонки')} />
              <button
                className={`ct-lock ${col.lock ? 'active' : ''}`}
                aria-pressed={!!col.lock}
                title={col.lock ? 'Ширина закреплена — нажмите, чтобы снять фиксацию' : 'Закрепить ширину колонки'}
                onClick={() => run((zs) => setColWidth(zs, col.id, col.lock ? null : Math.round(b.x1 - b.x0), !col.lock), col.lock ? 'Снять фиксацию ширины' : 'Закрепить ширину')}
              >
                <Icon name={col.lock ? 'lock' : 'unlock'} size={16} />
              </button>
            </div>
            {[...S.boxes].reverse().map((bz) => {
              const q = bz.zone;
              const h = bz.z1 - bz.z0;
              const w = b.x1 - b.x0;
              const active = sel === q.id || (!!q.cols && q.cols.some((cc) => cc.zones.some((x) => x.id === sel)));
              return (
                <div key={q.id} className={`zone-row ${active ? 'active' : ''}`}>
                  <div className="zone-main">
                    <button
                      className="zone-name"
                      onClick={() =>
                        pickCabinetPart(f.id, `sec:${sec.id}:${q.kind === 'drawer' ? `drawer:${q.id}` : q.kind === 'door' ? `door@${q.id}:0` : q.kind === 'flap' ? `flap@${q.id}` : `blind@${q.id}`}`)
                      }
                    >
                      {NAME[q.kind]}
                    </button>
                    <LengthField label="" value={Math.round(h)} unit={unit} min={20} onCommit={(v) => run((zs) => setColZoneHeight(zs, q.id, v), 'Высота фасада')} />
                    <button
                      className={`ct-lock ${q.lock ? 'active' : ''}`}
                      aria-pressed={!!q.lock}
                      title={q.lock ? 'Высота закреплена — снять фиксацию' : 'Закрепить высоту'}
                      onClick={() =>
                        run((zs) => (q.lock ? patchInTree(zs, q.id, { lock: undefined }) : setColZoneHeight(zs, q.id, Math.round(h), true)), q.lock ? 'Снять фиксацию высоты' : 'Закрепить высоту')
                      }
                    >
                      <Icon name={q.lock ? 'lock' : 'unlock'} size={16} />
                    </button>
                    <button
                      className="ct-lock"
                      title={`Удалить: ${NAME[q.kind].toLowerCase()}`}
                      aria-label={`Удалить: ${NAME[q.kind].toLowerCase()}`}
                      onClick={() => run((zs) => removeInTree(zs, q.id), 'Удалить зону')}
                    >
                      <Icon name="close" size={16} />
                    </button>
                  </div>
                  {active && q.kind !== 'split' && (
                    <div className="zone-detail props">
                      <div className="segmented wrap">
                        {(['drawer', 'door', 'flap', 'open', 'blind'] as ZoneKind[]).map((k) => (
                          <button
                            aria-pressed={!!(q.kind === k)}
                            key={k}
                            className={q.kind === k ? 'active' : ''}
                            onClick={() =>
                              q.kind !== k &&
                              run((zs) => patchInTree(zs, q.id, { kind: k, ...(k === 'door' ? { doors: 1, opening: 'left' } : k === 'flap' ? { opening: 'up' } : {}) }), `Тип: ${NAME[k]}`)
                            }
                          >
                            {NAME[k]}
                          </button>
                        ))}
                      </div>
                      {q.kind !== 'drawer' && q.kind !== 'blind' && (
                        <OpeningButtons
                          z={q}
                          w={w}
                          h={h}
                          onPick={(ch) =>
                            run((zs) => {
                              const p = openingPatch(ch);
                              return patchInTree(zs, q.id, { kind: p.kind, ...p.patch });
                            }, 'Открывание')
                          }
                        />
                      )}
                      <div className="segmented wrap">
                        <button onClick={() => run((zs) => splitHorizontal(zs, q.id), 'Разделить по горизонтали')}>Разделить по горизонтали</button>
                        <button onClick={() => run((zs) => splitVertical(zs, q.id), 'Разделить по вертикали')}>Разделить по вертикали</button>
                      </div>
                    </div>
                  )}
                  {q.kind === 'split' && <SplitEditor f={f} c={c} sec={sec} z={q} H={h} W={w} part={part} />}
                </div>
              );
            })}
            <div className="segmented wrap">
              <button onClick={() => run((zs) => insertInColumn(zs, col.id, col.zones.length, 'drawer'), 'Добавить ящик')}>＋ ящик</button>
              <button onClick={() => run((zs) => insertInColumn(zs, col.id, col.zones.length, 'door'), 'Добавить дверь')}>＋ дверь</button>
              <button onClick={() => run((zs) => addColumn(zs, col.id, 'left'), 'Добавить секцию слева')}>＋ слева</button>
              <button onClick={() => run((zs) => addColumn(zs, col.id, 'right'), 'Добавить секцию справа')}>＋ справа</button>
            </div>
          </div>
        );
      })}
      <div className="segmented wrap">
        <button onClick={() => run((zs) => unsplit(zs, z.id), 'Снять деление')} title="Оставить одну зону (первую из первой колонки) на всю ширину">
          Снять деление
        </button>
      </div>
    </div>
  );
}

/** Ширина фасада секции (для кнопок открывания и колонок). */
export const sectionW = (f: FurnitureItem, c: CabinetSpec, sid: Id) =>
  sectionFrontW(
    f,
    c,
    c.sections.findIndex((s) => s.id === sid),
  );

/** «Разделить по вертикали» для зоны секции. */
export function splitZoneVertical(f: FurnitureItem, sid: Id, zid: Id) {
  return editZoneTree(f.id, sid, (zs) => splitVertical(zs, zid), 'Разделить по вертикали');
}

// ───────────── Выбранная зона внутри колонки: свои свойства и действия ─────────────

export interface Located {
  zone: ZoneSpec;
  /** Размеры фасада зоны, мм. */
  w: number;
  h: number;
  /** Колонка-хозяин (нет — зона верхнего уровня секции). */
  col?: ZoneCol;
  colW?: number;
  colIdx?: number;
  nCols?: number;
  split?: ZoneSpec;
  /** Место в колонке (снизу вверх) и число зон в ней. */
  idx?: number;
  count?: number;
}

/** Найти зону дерева с её размерами (высоты — по стопке, ширины — по колонкам). */
export function locateZone(zones: ZoneSpec[], H: number, W: number, gap: number, id: Id): Located | null {
  const S = stackLayout(zones, H, gap);
  for (const b of S.boxes) {
    const z = b.zone;
    const h = b.z1 - b.z0;
    if (z.id === id) return { zone: z, w: W, h };
    if (!z.cols) continue;
    const L = colLayout(z.cols, W, gap);
    for (const [ci, cb] of L.boxes.entries()) {
      const r = locateZone(cb.col.zones, h, cb.x1 - cb.x0, gap, id);
      if (!r) continue;
      if (!r.col) return { ...r, col: cb.col, colW: cb.x1 - cb.x0, colIdx: ci, nCols: z.cols.length, split: z, idx: cb.col.zones.findIndex((q) => q.id === id), count: cb.col.zones.length };
      return r;
    }
  }
  return null;
}

/** Где колонка: «левая / правая» для двух, иначе номер. */
export const colWord = (i: number, n: number) => (n === 2 ? (i === 0 ? 'левая' : 'правая') : `колонка ${i + 1} из ${n}`);

const KINDS: ZoneKind[] = ['drawer', 'door', 'flap', 'open', 'blind'];
const kindPatch = (k: ZoneKind): Partial<ZoneSpec> => ({ kind: k, ...(k === 'door' ? { doors: 1 as const, opening: 'left' as OpenKind } : k === 'flap' ? { opening: 'up' as OpenKind } : {}) });

/**
 * Свойства и действия зоны внутри колонки (блок «Выбрано»): тип, открывание, высота с замком, ширина колонки,
 * разделить по вертикали / горизонтали, добавить выше / ниже, колонку слева / справа, удалить, снять деление.
 * Все правки — `editZoneTree` (одна отмена); то, что не помещается, не применяется — сообщение с причиной.
 */
export function NestedZonePanel({ f, sec, at }: { f: FurnitureItem; sec: SectionSpec; at: Located }) {
  const unit = useEditor((s) => s.project.settings.unit);
  const run = (fn: (zs: ZoneSpec[]) => ZoneSpec[] | { error: string }, label: string) => editZoneTree(f.id, sec.id, fn, label);
  const z = at.zone;
  const col = at.col!;
  const split = at.split!;
  const name = NAME[z.kind].toLowerCase();
  const sameKind: ZoneKind = KINDS.includes(z.kind) ? z.kind : 'door';
  return (
    <div className="zone-only nested-zone">
      <div className="field">
        <span className="field-label">Тип</span>
        <div className="segmented wrap">
          {KINDS.map((k) => (
            <button key={k} className={z.kind === k ? 'active' : ''} aria-pressed={z.kind === k} onClick={() => z.kind !== k && run((zs) => patchInTree(zs, z.id, kindPatch(k)), `Тип: ${NAME[k]}`)}>
              {KIND_LABEL[k]}
            </button>
          ))}
        </div>
      </div>
      {(z.kind === 'door' || z.kind === 'flap' || z.kind === 'open') && (
        <OpeningButtons
          z={z}
          w={at.w}
          h={at.h}
          onPick={(ch) =>
            run((zs) => {
              const p = openingPatch(ch);
              return patchInTree(zs, z.id, { kind: p.kind, ...p.patch });
            }, 'Открывание')
          }
        />
      )}
      <div className="zone-main">
        <span className="zone-name">Высота</span>
        <LengthField label="" value={Math.round(at.h)} unit={unit} min={20} onCommit={(v) => run((zs) => setColZoneHeight(zs, z.id, v), `Высота: ${name}`)} />
        <button
          className={`ct-lock ${z.lock ? 'active' : ''}`}
          aria-pressed={!!z.lock}
          title={z.lock ? 'Высота закреплена — нажмите, чтобы открепить' : 'Закрепить высоту: другие правки её не изменят'}
          aria-label={z.lock ? 'Открепить высоту' : 'Закрепить высоту'}
          onClick={() => run((zs) => (z.lock ? patchInTree(zs, z.id, { lock: undefined }) : setColZoneHeight(zs, z.id, Math.round(at.h), true)), z.lock ? 'Открепить высоту' : 'Закрепить высоту')}
        >
          <Icon name={z.lock ? 'lock' : 'unlock'} size={16} />
        </button>
      </div>
      <div className="zone-sub muted small">
        {z.height === null ? 'авто — делит остаток колонки' : 'высота задана'}
        {z.height !== null && !z.lock && (at.count ?? 1) > 1 && (
          <button className="link-btn" onClick={() => run((zs) => patchInTree(zs, z.id, { height: null }), `Авто: ${name}`)}>
            сделать авто
          </button>
        )}
      </div>
      <div className="zone-main">
        <span className="zone-name">Ширина колонки</span>
        <LengthField label="" value={Math.round(at.colW ?? at.w)} unit={unit} min={100} onCommit={(v) => run((zs) => setColWidth(zs, col.id, v, true), 'Ширина колонки')} />
        <button
          className={`ct-lock ${col.lock ? 'active' : ''}`}
          aria-pressed={!!col.lock}
          title={col.lock ? 'Ширина закреплена — нажмите, чтобы снять фиксацию' : 'Закрепить ширину колонки'}
          aria-label={col.lock ? 'Открепить ширину колонки' : 'Закрепить ширину колонки'}
          onClick={() => run((zs) => setColWidth(zs, col.id, col.lock ? null : Math.round(at.colW ?? at.w), !col.lock), col.lock ? 'Снять фиксацию ширины' : 'Закрепить ширину')}
        >
          <Icon name={col.lock ? 'lock' : 'unlock'} size={16} />
        </button>
      </div>
      <div className="zone-actions">
        <span className="field-label">Разделить</span>
        <div className="btn-grid">
          <button onClick={() => run((zs) => splitVertical(zs, z.id), 'Разделить по вертикали')} title="Две колонки рядом: эта слева, справа — такая же новая">
            ⫴ по вертикали
          </button>
          <button onClick={() => run((zs) => splitHorizontal(zs, z.id), 'Разделить по горизонтали')} title="Две зоны друг над другом: над этой — такая же новая">
            ☰ по горизонтали
          </button>
        </div>
        <span className="field-label">Добавить</span>
        <div className="btn-grid">
          <button onClick={() => run((zs) => insertInColumn(zs, col.id, (at.idx ?? 0) + 1, sameKind), 'Добавить выше')} title="Новая зона над этой (в той же колонке)">
            ＋ выше
          </button>
          <button onClick={() => run((zs) => insertInColumn(zs, col.id, at.idx ?? 0, sameKind), 'Добавить ниже')} title="Новая зона под этой (в той же колонке)">
            ＋ ниже
          </button>
          <button onClick={() => run((zs) => addColumn(zs, col.id, 'left'), 'Колонка слева')}>＋ колонка слева</button>
          <button onClick={() => run((zs) => addColumn(zs, col.id, 'right'), 'Колонка справа')}>＋ колонка справа</button>
        </div>
        <span className="field-label">Убрать</span>
        <div className="btn-grid">
          <button onClick={() => run((zs) => removeInTree(zs, z.id), `Удалить: ${name}`)} title="Соседние зоны остаются своего типа; освободившееся место — соседу">
            ✕ Удалить {name}
          </button>
          <button
            onClick={() =>
              askConfirm(
                'Снять деление?',
                `Останется одна зона на всю ширину (первая из левой колонки); остальные колонки (${(at.nCols ?? 2) - 1}) удалятся. Отменить можно Ctrl+Z.`,
                () => run((zs) => unsplit(zs, split.id), 'Снять деление'),
                'Снять деление',
              )
            }
          >
            Снять деление
          </button>
        </div>
      </div>
    </div>
  );
}
