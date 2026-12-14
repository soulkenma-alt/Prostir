import { autosave } from '../io/autosave';
import { backupCurrent } from './BackupsDialog';
import { currentFileName, forgetFileHandle, openProjectFromFile, pickFile, readUnderlayImage, saveProjectToFile } from '../io/projectFile';
import { createProject } from '../model/factory';
import { commitUnderlay, flash, loadProject, screenToWorld, setLayer, useEditor } from '../store/editor';

const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Неизвестная ошибка');

export function newProject(): void {
  useEditor.setState({
    dialog: {
      kind: 'confirm',
      title: 'Новый проект',
      message: 'Начать новый план? Текущий план будет заменён (сохраните его в файл, если он нужен).',
      onConfirm: () => {
        void backupCurrent('перед новым проектом');
        forgetFileHandle();
        loadProject(createProject());
        void autosave(useEditor.getState().project);
        flash('Создан новый проект');
      },
    },
  });
}

export async function openProject(): Promise<void> {
  try {
    const p = await openProjectFromFile();
    if (!p) return;
    await backupCurrent('перед открытием файла');
    loadProject(p);
    const file = await currentFileName();
    flash(file ? `Открыт «${file}» — Ctrl+S сохраняет в этот же файл` : `Открыт проект «${p.name}»`);
  } catch (e) {
    flash(`Не удалось открыть: ${errorText(e)}`);
  }
}

export async function saveProject(saveAs = false): Promise<void> {
  try {
    const name = await saveProjectToFile(useEditor.getState().project, saveAs);
    if (name) flash(`Сохранено: ${name}`);
  } catch (e) {
    flash(`Не удалось сохранить: ${errorText(e)}`);
  }
}

export async function loadUnderlay(): Promise<void> {
  try {
    const file = await pickFile('image/png,image/jpeg');
    if (!file) return;
    const data = await readUnderlayImage(file);
    const { viewSize } = useEditor.getState();
    const c = screenToWorld({ x: viewSize.w / 2, y: viewSize.h / 2 });
    const w = data.widthPx * data.scale;
    const h = data.heightPx * data.scale;
    commitUnderlay('Загрузка подложки', { ...data, x: c.x - w / 2, y: c.y - h / 2 });
    setLayer('underlay', { visible: true, locked: false });
    useEditor.setState({ needsFit: true });
    flash('Подложка загружена. Откалибруйте её по известному размеру.');
  } catch (e) {
    flash(`Не удалось загрузить подложку: ${errorText(e)}`);
  }
}

export function removeUnderlay(): void {
  commitUnderlay('Удаление подложки', null);
}

/** «Открыть пример»: учебный проект «Кухня + коридор» (текущий план — в резервную версию). */
export async function openSampleProject(): Promise<void> {
  const { sampleProject } = await import('../model/sampleProject');
  await backupCurrent('перед учебным проектом');
  forgetFileHandle();
  loadProject(sampleProject());
  void autosave(useEditor.getState().project);
  flash('Открыт учебный проект «Кухня + коридор» — попробуйте «Отделку»: пол, стены, потолок');
}
