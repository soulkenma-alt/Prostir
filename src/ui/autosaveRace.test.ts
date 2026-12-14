// Гонка при запуске (29.11.2026): план из автосохранения дочитался, когда пользователь уже начал правку —
// правка не затирается молча, автосохранение на паузе до решения.
import { describe, expect, it } from 'vitest';
import { createProject } from '../model/factory';
import { useEditor } from '../store/editor';
import { applyAutosaveLoad } from './useAutosave';

type Choice = { kind: 'choice'; options: { label: string; primary?: boolean; run: () => void }[] };

describe('восстановление автосохранения после начала правки', () => {
  it('без правок — подставляется сразу', async () => {
    const saved = createProject();
    useEditor.setState({ past: [], autosaveBlocked: null, dialog: null });
    await applyAutosaveLoad({ status: 'ok', project: saved });
    expect(useEditor.getState().project.id).toBe(saved.id);
    expect(useEditor.getState().autosaveBlocked).toBeNull();
  });

  it('с правками — текущий план остаётся, автосохранение приостановлено, вопрос; «Восстановить» подставляет сохранённый', async () => {
    const current = useEditor.getState().project;
    const saved = createProject();
    useEditor.setState({ past: [{ label: 'правка', apply: (p: unknown) => p, revert: (p: unknown) => p } as never], autosaveBlocked: null, dialog: null });
    await applyAutosaveLoad({ status: 'ok', project: saved });
    const s = useEditor.getState();
    expect(s.project).toBe(current);
    expect(s.autosaveBlocked?.kind).toBe('conflict');
    const d = s.dialog as unknown as Choice;
    expect(d.kind).toBe('choice');
    d.options.find((o) => o.primary)!.run();
    expect(useEditor.getState().project.id).toBe(saved.id);
    expect(useEditor.getState().autosaveBlocked).toBeNull();
  });

  it('«Оставить текущий» — правка остаётся, автосохранение снова пишет', async () => {
    const current = useEditor.getState().project;
    useEditor.setState({ past: [{ label: 'правка', apply: (p: unknown) => p, revert: (p: unknown) => p } as never], autosaveBlocked: null, dialog: null });
    await applyAutosaveLoad({ status: 'ok', project: createProject() });
    (useEditor.getState().dialog as unknown as Choice).options.find((o) => !o.primary)!.run();
    expect(useEditor.getState().project).toBe(current);
    expect(useEditor.getState().autosaveBlocked).toBeNull();
  });
});
