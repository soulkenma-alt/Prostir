// Шкаф под мойку: назначение, мойка, связь с вырезом, свои объёмы, П-выемка ящика. Каждая правка — одна команда
// (через editCabinet: история, подгонка, проверка зон). Сантехнику плана и вырезы столешницы эти команды не двигают.
import { cabinetOf, type CabinetSpec } from '../model/cabinet';
import { getActiveVariant } from '../model/factory';
import { defaultSink, type DrawerNotch, type SinkBox, type SinkSpec, type SinkVolumeKind } from '../model/sink';
import type { Id } from '../model/types';
import { notchAround, sinkCutoutsOver, sinkPlace } from '../geometry/kitchen/sink';
import { flash, useEditor } from '../store/editor';
import { editCabinet } from './cabinetActions';
import { stackLayout } from '../model/cabinetStack';
import { frameOf, frontZoneH } from '../model/cabinet';

const variant = () => getActiveVariant(useEditor.getState().project);
const item = (id: Id) => variant().furniture[id];

/** Назначить «под мойку» (с мойкой по умолчанию; есть вырез «мойка» над шкафом — сразу связать) или снять назначение. */
export function setSinkAssigned(id: Id, on: boolean): void {
  const f = item(id);
  if (!f) return;
  if (!on) {
    editCabinet(id, (c) => ({ ...c, sink: undefined, sinkOff: true }), 'Шкаф не под мойку');
    return;
  }
  const over = sinkCutoutsOver(variant(), f);
  const sink: SinkSpec = { ...defaultSink(f.width), ...(over.length === 1 ? { link: over[0] } : {}) };
  editCabinet(id, ({ sinkOff: _off, ...c }) => (void _off, { ...c, sink, ...(c.topKind === 'full' ? { topKind: 'rails' as const } : {}) }), 'Шкаф под мойку');
  const c = cabinetOf(item(id) ?? f);
  if (over.length === 1) flash('Под мойку: мойка связана с вырезом столешницы над шкафом; крышка заменена царгами');
  else if (c?.topKind === 'rails') flash('Под мойку: крышка заменена царгами. Вырез мойки в столешнице можно связать в панели');
}

export function patchSink(id: Id, patch: Partial<SinkSpec>, label: string): void {
  editCabinet(id, (c) => (c.sink ? { ...c, sink: { ...c.sink, ...patch } } : c), label);
}

/** Связать с вырезом над шкафом (или отвязать — своё положение = текущее по вырезу, мойка не прыгает). */
export function linkSink(id: Id, link: SinkSpec['link'] | null): void {
  const f = item(id);
  const c = f && cabinetOf(f);
  if (!f || !c?.sink) return;
  if (link) {
    patchSink(id, { link }, 'Мойка по вырезу');
    return;
  }
  const pl = sinkPlace(variant(), f, c.sink);
  patchSink(id, { link: undefined, x: Math.round(pl.x), width: Math.round(pl.width), depth: Math.round(pl.depth) }, 'Отвязать мойку от выреза');
}

/** Свой объём (box), убрать (null) или вернуть пример (undefined). */
export function setSinkVolume(id: Id, kind: SinkVolumeKind, box: SinkBox | null | undefined, label: string): void {
  editCabinet(
    id,
    (c) => {
      if (!c.sink) return c;
      const volumes = { ...(c.sink.volumes ?? {}) };
      if (box === undefined) delete volumes[kind];
      else volumes[kind] = box;
      return { ...c, sink: { ...c.sink, volumes: Object.keys(volumes).length ? volumes : undefined } };
    },
    label,
  );
}

const withNotch = (c: CabinetSpec, sid: Id, zid: Id, notch: DrawerNotch | undefined): CabinetSpec => ({
  ...c,
  sections: c.sections.map((s) => (s.id !== sid || !s.zones ? s : { ...s, zones: s.zones.map((z) => (z.id !== zid ? z : notch ? { ...z, notch } : (({ notch: _n, ...rest }) => (void _n, rest))(z))) })),
});

/** П-образная выемка ящика: задать, убрать или «по сифону» (вокруг сифона/измельчителя с запасом 30). */
export function setDrawerNotch(id: Id, sid: Id, zid: Id, notch: DrawerNotch | undefined | 'auto'): void {
  const f = item(id);
  const c = f && cabinetOf(f);
  if (!f || !c) return;
  let n: DrawerNotch | undefined;
  if (notch === 'auto') {
    const sec = c.sections.find((s) => s.id === sid);
    const box = sec?.zones && stackLayout(sec.zones, frontZoneH(f, c), c.gap).boxes.find((b) => b.zone.id === zid);
    if (!box) return;
    const fr = frameOf(f, c);
    // верх короба ящика: верх зоны фасада − 40 (как в cabinetParts)
    const zTop = fr.b0 + c.gap / 2 + box.z1 - 40;
    const zBottom = Math.max(fr.z0, fr.b0 + c.gap / 2 + box.z0 + 15);
    const a = notchAround(variant(), f, c, zBottom, zTop);
    if (!a) {
      flash('На высоте ящика нет сифона, шлангов и труб — выемка не нужна (или задайте её числами)');
      return;
    }
    n = a;
  } else n = notch;
  editCabinet(id, (x) => withNotch(x, sid, zid, n), n ? 'П-образная выемка' : 'Убрать выемку');
}
