// Разбор «Отделки», этап 4: различия вариантов отделки по комнатам, удаление называет следующий, «Создать без покрытий» спрашивает,
// перепад у двери начинается с названий комнат.
import { beforeEach, describe, expect, it } from 'vitest';
import { getDerived } from '../geometry/derived';
import { floorIssues } from '../geometry/finish/floorFinish';
import { getActiveVariant } from '../model/factory';
import { sampleProject } from '../model/sampleProject';
import { loadProject, useEditor } from '../store/editor';
import { floorForRooms } from './floorActions';
import { addFinish, askEmptyFinish, deleteFinish, finishDiff, finishList } from './finishOptionActions';

const v = () => getActiveVariant(useEditor.getState().project);
const room = (n: string) => getDerived(v()).rooms.find((r) => r.displayName.includes(n))!;
type Dlg = { kind: string; title?: string; message?: string; options?: { label: string; run: () => void }[] } | null;

describe('варианты отделки, этап 4', () => {
  beforeEach(() => loadProject(sampleProject()));

  it('различия — по комнатам и поверхностям', () => {
    const k = room('Кухня');
    floorForRooms([{ labelId: k.labelId!, type: k.type }], 'std-laminate', false);
    addFinish('copy');
    floorForRooms([{ labelId: k.labelId!, type: k.type }], 'std-floorTile', false);
    useEditor.setState({ dialog: null });
    const o = finishList(v());
    const d = finishDiff(v(), o.list[0].id, o.list[1].id);
    expect(d).toHaveLength(1);
    expect(d[0].where).toContain('Кухня · пол');
    expect(d[0].from).toContain('Ламинат');
    expect(d[0].to).toContain('Плитка');
  });

  it('«Создать без покрытий» сначала спрашивает; удаление называет, какой откроется', () => {
    askEmptyFinish();
    const d = useEditor.getState().dialog as Dlg;
    expect(d?.message).toContain('остаются в «Отделка 1»');
    d!.options!.find((x) => x.label === 'Создать')!.run();
    expect(finishList(v()).list).toHaveLength(2);
    deleteFinish(finishList(v()).active);
    expect((useEditor.getState().dialog as Dlg)?.message).toContain('Откроется «Отделка 1»');
  });

  it('перепад у двери — с названий комнат', () => {
    const k = room('Кухня');
    const c = room('Коридор');
    floorForRooms([{ labelId: k.labelId!, type: k.type }], 'std-floorTile', false);
    floorForRooms([{ labelId: c.labelId!, type: c.type }], 'std-laminate', false);
    useEditor.setState({ dialog: null });
    const steps = floorIssues(v(), useEditor.getState().project).filter((i) => i.key.startsWith('step-'));
    for (const s of steps) {
      expect(s.message).toMatch(/Кухня ↔ .*Коридор|Коридор ↔ .*Кухня/);
      expect(s.rooms).toHaveLength(2);
    }
  });
});
