// Варианты отделки (ТЗ 29.11.2026, п. 55): создать, копировать, переименовать, переключить, удалить, сравнить, убрать потерянные.
// Все — одна запись в истории отмен (commitVariant). Модель — model/finishOptions.ts.
import { ctxOf } from '../geometry/families';
import { floorPieces } from '../geometry/finish/floorFinish';
import { getActiveVariant, uid } from '../model/factory';
import { getMaterial } from '../model/finishCatalog';
import {
  addFinishOption,
  copyFinishOption,
  deleteFinishOption,
  dropLost,
  finishOptionsOf,
  lostRefs,
  renameFinishOption,
  switchFinishOption,
  withActiveSnapshot,
  type FinishOption,
} from '../model/finishOptions';
import type { FurnitureItem, Id, Variant } from '../model/types';
import type { Finishes } from '../model/finish';
import { getDerived } from '../geometry/derived';
import { wallSideRooms } from '../geometry/walls/surfaces';
import { askConfirm, commitVariant, flash, useEditor } from '../store/editor';

const v = () => getActiveVariant(useEditor.getState().project);

/** Параметры-виды не-корпусной мебели (ткань, дерево): общие и у элементов. */
export function lookKeys(f: FurnitureItem): string[] {
  const c = ctxOf(f);
  if (!c) return [];
  const els = c.fam.elements?.(c) ?? [];
  return [...new Set([...c.fam.fields, ...els.flatMap((e) => e.fields)].filter((x) => x.kind === 'look').map((x) => x.key))];
}

const nextName = (list: FinishOption[]) => {
  let n = list.length + 1;
  while (list.some((x) => x.name.startsWith(`Отделка ${n}`))) n++;
  return `Отделка ${n}`;
};

export const finishList = (vv: Variant = v()) => finishOptionsOf(vv, lookKeys);

export function switchFinish(id: Id): void {
  const cur = v();
  const next = switchFinishOption(cur, id, lookKeys);
  if (next === cur) return;
  const name = next.finishOptions?.list.find((x) => x.id === id)?.name ?? '';
  commitVariant(`Отделка: ${name}`, next);
  const lost = lostRefs(next, next.finishes);
  flash(lost.length ? `«${name}»: потерянных ссылок ${lost.length} — см. меню отделки` : `Действует «${name}»`);
}

/** «Создать без покрытий»: сначала сказать, что будет с покрытиями и отделкой мебели (разбор «Отделки», этап 4). */
export function askEmptyFinish(): void {
  const cur = v();
  const o = finishList(cur);
  const name = o.list.find((x) => x.id === o.active)?.name ?? 'текущий';
  const f = cur.finishes;
  const n = (x: object) => Object.keys(x).length;
  askConfirm(
    'Новый вариант без покрытий',
    [
      `Пол, стены и потолок в новом варианте — без отделки.`,
      `Покрытия «${name}» (пол: ${n(f.floors)}, области стен: ${n(f.walls)}, потолки: ${n(f.ceilings)}) остаются в «${name}» — к ним можно вернуться в этом меню.`,
      'Мебель, столешницы и двери — с той же отделкой, что сейчас.',
    ].join('\n'),
    () => addFinish('empty'),
    'Создать',
  );
}

export function addFinish(mode: 'copy' | 'empty'): void {
  const cur = v();
  const name = nextName(finishList(cur).list);
  commitVariant(mode === 'copy' ? `Новая отделка (копия)` : 'Новая отделка', addFinishOption(cur, uid(), name, mode, lookKeys));
  flash(`Создана «${name}»${mode === 'empty' ? ' — пол, стены и потолок без отделки; мебель как была' : ' — копия текущей'}. Прежняя сохранена`);
}

export function copyFinish(id: Id): void {
  const cur = v();
  const src = finishList(cur).list.find((x) => x.id === id);
  if (!src) return;
  commitVariant('Копия отделки', copyFinishOption(cur, id, uid(), `${src.name} (копия)`, lookKeys));
}

export function renameFinish(id: Id): void {
  const o = finishList().list.find((x) => x.id === id);
  if (!o) return;
  useEditor.setState({ dialog: { kind: 'text', title: 'Название варианта отделки', initial: o.name, onSubmit: (n) => n.trim() && commitVariant('Название отделки', renameFinishOption(v(), id, n.trim(), lookKeys)) } });
}

export function deleteFinish(id: Id): void {
  const o = finishList().list.find((x) => x.id === id);
  if (!o) return;
  const list = finishList().list;
  const i = list.findIndex((x) => x.id === id);
  const next = finishList().active === id ? list.filter((x) => x.id !== id)[Math.max(0, i - 1)] : null;
  askConfirm(`Удалить «${o.name}»?`, `Вариант отделки «${o.name}» будет удалён (геометрия и мебель не меняются).${next ? ` Откроется «${next.name}».` : ''} Отменить — Ctrl+Z.`, () => {
    const next = deleteFinishOption(v(), id, lookKeys);
    if (!next) return flash('Последний вариант отделки удалить нельзя');
    commitVariant('Удаление отделки', next);
  }, 'Удалить');
}

/** Потерянные ссылки во всех вариантах отделки (действующий — по текущим данным). */
export function allLost(vv: Variant = v()) {
  const o = finishOptionsOf(vv, lookKeys);
  return o.list.map((x) => ({ option: x, lost: x.id === o.active ? lostRefs(vv, vv.finishes) : lostRefs(vv, x.finishes, x) }));
}

export function dropLostRefs(): void {
  const cur = v();
  const o = withActiveSnapshot(cur, lookKeys);
  const list = o.list.map((x) => dropLost(cur, x.finishes, x).option!);
  const active = list.find((x) => x.id === o.active)!;
  commitVariant('Убрать потерянные ссылки отделки', { ...cur, finishes: active.finishes, ...(cur.finishOptions ? { finishOptions: { ...o, list } } : {}) });
}

// ───── сравнение ─────

export interface FinishCompareRow {
  id: Id;
  name: string;
  active: boolean;
  /** Площадь пола с покрытием, м², по материалам. */
  floors: { name: string; m2: number }[];
  wallSides: number;
  ceilings: number;
  /** Фасады мебели: сколько шкафов какого вида (материал / цвет). */
  facades: { name: string; n: number }[];
  countertops: string[];
  lost: number;
}

/** Таблица сравнения вариантов отделки: что лежит на полу (площади), стены, потолки, фасады, столешницы, потерянные ссылки. */
export function compareFinishes(vv: Variant = v()): FinishCompareRow[] {
  const p = useEditor.getState().project;
  const o = withActiveSnapshot(vv, lookKeys);
  return o.list.map((x) => {
    const fin = x.finishes;
    const tmp: Variant = { ...vv, finishes: fin };
    const byMat = new Map<string, number>();
    for (const pc of floorPieces(tmp)) {
      const mid = fin.floors[pc.finishId]?.materialId;
      const name = (mid && getMaterial(p, mid)?.name) || 'без покрытия';
      byMat.set(name, (byMat.get(name) ?? 0) + pc.area / 1e6);
    }
    const fac = new Map<string, number>();
    for (const [id, l] of Object.entries(x.furniture)) {
      if (!l.cabinet || !vv.furniture[id]) continue;
      const k = l.cabinet.facadeMaterial ?? l.cabinet.facadeColor;
      fac.set(k, (fac.get(k) ?? 0) + 1);
    }
    return {
      id: x.id,
      name: x.name,
      active: x.id === o.active,
      floors: [...byMat].map(([name, m2]) => ({ name, m2 })),
      wallSides: Object.keys(fin.walls).length,
      ceilings: Object.keys(fin.ceilings).length,
      facades: [...fac].map(([name, n]) => ({ name, n })),
      countertops: [...new Set(Object.entries(x.countertops).filter(([id]) => vv.countertops[id]).map(([, c]) => c.material ?? c.color ?? 'по умолчанию'))],
      lost: lostRefs(vv, fin, x).length,
    };
  });
}

// ───── различия (разбор «Отделки», этап 4) ─────

/** Что лежит на поверхностях варианта отделки: «Кухня · фартук» → «Плитка настенная 300×600». */
export function finishSurfaces(vv: Variant, fin: Finishes): Map<string, string> {
  const p = useEditor.getState().project;
  const tmp: Variant = { ...vv, finishes: fin };
  const out = new Map<string, string>();
  const nm = (mid: Id | undefined, color?: string) => `${(mid && getMaterial(p, mid)?.name) || 'без материала'}${color ? ` ${color.toUpperCase()}` : ''}`;
  for (const pc of floorPieces(tmp)) {
    const f = fin.floors[pc.finishId];
    if (!f) continue;
    const where = f.target.kind === 'room' ? 'пол' : f.name ? `пол «${f.name}»` : 'участок пола';
    out.set(`${pc.room.displayName} · ${where}`, nm(f.materialId));
  }
  const sides = wallSideRooms(vv);
  for (const w of Object.values(fin.walls)) {
    const room = sides.get(`${w.wallId}:${w.side}`)?.[0]?.displayName;
    if (!room) continue;
    const where = w.region.kind === 'full' ? 'стены' : w.apron ? 'фартук' : 'участок стены';
    const k = `${room} · ${where}`;
    const val = nm(w.materialId, w.color);
    const prev = out.get(k);
    out.set(k, prev && prev !== val && !prev.split(' / ').includes(val) ? `${prev} / ${val}` : (prev ?? val));
  }
  const rooms = getDerived(vv).rooms;
  for (const c of Object.values(fin.ceilings)) {
    const room = rooms.find((r) => r.labelId === c.labelId)?.displayName;
    if (room) out.set(`${room} · потолок`, nm(c.materialId, c.color));
  }
  return out;
}

/** Различия двух вариантов по комнатам и поверхностям: «Кухня · фартук: Плитка белая → Плитка серая». */
export function finishDiff(vv: Variant, aId: Id, bId: Id): { where: string; from: string; to: string }[] {
  const o = withActiveSnapshot(vv, lookKeys);
  const a = o.list.find((x) => x.id === aId);
  const b = o.list.find((x) => x.id === bId);
  if (!a || !b) return [];
  const A = finishSurfaces(vv, a.finishes);
  const B = finishSurfaces(vv, b.finishes);
  const keys = [...new Set([...A.keys(), ...B.keys()])].sort((x, y) => x.localeCompare(y, 'ru'));
  return keys.filter((k) => A.get(k) !== B.get(k)).map((k) => ({ where: k, from: A.get(k) ?? 'нет отделки', to: B.get(k) ?? 'нет отделки' }));
}
