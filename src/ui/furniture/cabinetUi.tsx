// Общие мелочи редактора шкафа: ключи деталей, правка предмета, раскрывающиеся группы, путь к выбранной детали.
import { useEffect, useRef, type ReactNode } from 'react';
import { updateFurnitureAction } from '../../commands/actions';
import { patchDraft } from '../../commands/draftActions';
import { cabinetParts } from '../../geometry/furniture/cabinetParts';
import { frameOf, newDrawer, type CabinetSpec, type DrawerSpec, type SectionSpec } from '../../model/cabinet';
import type { FurnitureItem } from '../../model/types';
import { DRAFT_ID, useEditor } from '../../store/editor';
import { ZONE_NAMES, zoneOfPart } from '../../model/cabinetStack';
import { frontZoneH } from '../../model/cabinet';
import { colWord, locateZone, sectionW, zoneIdOfPart } from './ZoneTreeUI';
import { zoneName } from '../../model/cabinetSolver';

export const secOf = (part: string | undefined) => (part?.startsWith('sec:') ? part.split(':')[1] : null);

/** Правка секции: объект полей или функция от секции. */
export type Cfg = (patch: Partial<SectionSpec> | ((s: SectionSpec) => Partial<SectionSpec>), label: string) => void;

/** Изменить сам предмет (размеры, конструкцию целиком): поставленный — командой, новый — без истории. */
export function patchItem(f: FurnitureItem, patch: Partial<FurnitureItem>, label: string): void {
  if (f.id === DRAFT_ID) patchDraft(patch);
  else updateFurnitureAction([f.id], patch, label);
}

/** n ящиков: имеющиеся остаются, новые — заданной высоты. */
export const resizeDrawers = (list: DrawerSpec[], n: number, h: number): DrawerSpec[] => {
  const k = Math.max(0, Math.min(10, Math.round(n)));
  return Array.from({ length: k }, (_, i) => list[i] ?? newDrawer(h));
};

/** Высота фасадной зоны (снизу корпуса до верха, без профиля Gola). */
export const frontZone = (f: FurnitureItem, c: CabinetSpec) => {
  const fr = frameOf(f, c);
  return fr.H - fr.b0 - c.gap - (c.handle.kind === 'gola' ? 30 : 0);
};

/** Раскрывающаяся группа настроек: заголовок с кратким итогом, тело — по клику. */
export function Fold({ title, summary, open, onToggle, children }: { title: string; summary: string; open: boolean; onToggle: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const was = useRef(open);
  // раскрыли — заголовок группы к верху видимой части панели
  useEffect(() => {
    if (open && !was.current) requestAnimationFrame(() => ref.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
    was.current = open;
  }, [open]);
  return (
    <div ref={ref} className={`cab-group ${open ? 'open' : ''}`}>
      <button className="cab-group-head" onClick={onToggle}>
        <b>
          {open ? '▾' : '▸'} {title}
        </b>
        <span className="muted small">{summary}</span>
      </button>
      {open && <div className="cab-group-body props">{children}</div>}
    </div>
  );
}

/** Дополнительные настройки — свёрнуты, пока не понадобятся; в простом режиме скрыты (кроме always). */
export function More({ title, children, always }: { title: string; children: ReactNode; always?: boolean }) {
  const advanced = useEditor((s) => s.advanced);
  if (!advanced && !always) return null;
  return (
    <details className="cab-more">
      <summary>{title}</summary>
      <div className="props">{children}</div>
    </details>
  );
}

/** Строка детали (полка, ящик…): выбранная на схеме подсвечивается (её настройки — в блоке «Выбрано» под схемой). */
export function PartRow({ active, className, children }: { active: boolean; className: string; children: ReactNode }) {
  return <div className={`${className} ${active ? 'active' : ''}`}>{children}</div>;
}

/** Где выбранная деталь: «Секция 2 → Ящик 1» (у шкафа из одной секции — только деталь). */
export function partPath(f: FurnitureItem, c: CabinetSpec, part: string | undefined): string | null {
  if (!part) return null;
  const sid = secOf(part);
  const si = c.sections.findIndex((s) => s.id === sid);
  const sec = c.sections[si];
  const z = sec?.zones ? zoneOfPart(sec, part) : undefined;
  let what = z && sec.zones ? zoneName(sec.zones, z, sec.niches) : cabinetParts(f, c).find((p) => p.key === part)?.name;
  // зона внутри колонок: «Верх → правая → Дверь» (где деление по высоте, какая колонка, что в ней)
  const leaf = zoneIdOfPart(part);
  if (z?.cols && sec.zones && leaf && leaf !== z.id) {
    const at = locateZone(sec.zones, frontZoneH(f, c), sectionW(f, c, sec.id), c.gap, leaf);
    if (at?.col && at.colIdx !== undefined && at.nCols) {
      const i = sec.zones.indexOf(z);
      const n = sec.zones.length;
      const where = n < 2 ? '' : i === n - 1 ? 'Верх' : i === 0 ? 'Низ' : `Середина (${n - i} сверху)`;
      const inCol = (at.count ?? 1) > 1 ? ` (${(at.count ?? 1) - (at.idx ?? 0)}-й сверху)` : '';
      what = [where, colWord(at.colIdx, at.nCols), `${ZONE_NAMES[at.zone.kind]}${inCol}`].filter(Boolean).join(' → ');
    }
  }
  if (!what) return null;
  if (c.corner) return `Угловой шкаф → ${si === 1 || (c.sections.length === 1 && part.endsWith(':door:1')) ? 'боковое плечо' : 'плечо вдоль стены'} → ${what}`;
  return si >= 0 && c.sections.length > 1 ? `Секция ${si + 1} → ${what}` : what;
}

/** Ключ фасада внутри секции из ключа детали: «door:0», «door:r1:0», «flap», «blind», «drawer:<id>». */
export { facadeSuffix } from '../../model/partLooks';
