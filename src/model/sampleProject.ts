// Учебный проект «Кухня + коридор» (разбор «Отделки», этап 4): открывается с первого экрана кнопкой «Открыть пример».
// Две комнаты за перегородкой с дверью, окно на кухне, входная дверь в коридоре; отделки нет — её назначают по уроку.
import { createProject, defaultOpening, getActiveVariant, uid } from './factory';
import { addPolyline, rectangleCorners, setRoomName, type WallProps } from './ops';
import type { Opening, Project, Variant, Wall } from './types';

export const SAMPLE_NAME = 'Учебный проект: Кухня + коридор';

/** Проект открыт с первого экрана как пример — показываем пометку «Учебный проект». */
export const isSampleProject = (p: Pick<Project, 'name'>) => p.name.startsWith('Учебный проект');

const W = 3600;
const KITCHEN = 3000;
const CORRIDOR = 1600;

export function sampleProject(): Project {
  const p = createProject(SAMPLE_NAME);
  let v = getActiveVariant(p);
  const bearing: WallProps = { thickness: 200, kind: 'bearing', alignment: 'right', height: 2700 };
  const partition: WallProps = { thickness: 100, kind: 'partition', alignment: 'center', height: 2700 };
  const H = KITCHEN + 100 + CORRIDOR;
  v = addPolyline(v, rectangleCorners({ x: 0, y: 0 }, { x: W, y: H }).map((point) => ({ point })), true, bearing);
  v = addPolyline(v, [{ point: { x: 0, y: KITCHEN + 50 } }, { point: { x: W, y: KITCHEN + 50 } }], false, partition);
  const wallAt = (y: number): Wall | undefined =>
    Object.values(v.walls).find((w) => {
      const a = v.nodes[w.startNodeId];
      const b = v.nodes[w.endNodeId];
      return Math.abs(a.y - y) < 1 && Math.abs(b.y - y) < 1;
    });
  const len = (w: Wall) => Math.hypot(v.nodes[w.endNodeId].x - v.nodes[w.startNodeId].x, v.nodes[w.endNodeId].y - v.nodes[w.startNodeId].y);
  const openings: Opening[] = [];
  // x — центр проёма на плане (стены горизонтальные, направление обхода любое)
  const put = (w: Wall | undefined, o: Omit<Opening, 'id' | 'wallId' | 'offset'>, x: number) => w && len(w) > 0 && openings.push({ ...o, id: uid(), wallId: w.id, offset: Math.abs(x - v.nodes[w.startNodeId].x) });
  put(wallAt(0), defaultOpening('window'), W / 2);
  put(wallAt(KITCHEN + 50), defaultOpening('door'), 800);
  put(wallAt(H), defaultOpening('door', true), W - 800);
  v = { ...v, openings: { ...v.openings, ...Object.fromEntries(openings.map((o) => [o.id, o])) } };
  v = setRoomName(v, null, { x: W / 2, y: KITCHEN / 2 }, 'Кухня');
  v = setRoomName(v, null, { x: W / 2, y: KITCHEN + 100 + CORRIDOR / 2 }, 'Коридор');
  return { ...p, variants: p.variants.map((x: Variant) => (x.id === v.id ? v : x)) };
}
