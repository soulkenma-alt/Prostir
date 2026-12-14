// Свои слои: создать, переименовать, скрыть/заблокировать, скопировать (с объектами), удалить; перенести объекты в слой.
import { getActiveVariant, uid } from '../model/factory';
import { copyLayer, deleteLayer, layerCount, userLayer, type LayeredKey } from '../model/userLayers';
import type { Id, UserLayer } from '../model/types';
import { commitProject, commitVariant, flash, useEditor } from '../store/editor';

const project = () => useEditor.getState().project;

/** Свойства слоёв — как видимость системных слоёв: без записи в историю. */
function setLayers(userLayers: UserLayer[]): void {
  useEditor.setState({ project: { ...project(), userLayers } });
}

export function addUserLayer(): void {
  useEditor.setState({
    dialog: {
      kind: 'text',
      title: 'Новый слой',
      initial: `Слой ${(project().userLayers ?? []).length + 1}`,
      onSubmit: (name) => {
        const l: UserLayer = { id: uid(), name: name.trim() || 'Слой', visible: true, locked: false };
        setLayers([...(project().userLayers ?? []), l]);
        useEditor.setState({ activeUserLayer: l.id });
        flash(`Слой «${l.name}» активен: новые предметы попадают в него`);
      },
    },
  });
}

export function patchUserLayer(id: Id, patch: Partial<UserLayer>): void {
  setLayers((project().userLayers ?? []).map((l) => (l.id === id ? { ...l, ...patch } : l)));
}

export function renameUserLayer(id: Id): void {
  const l = userLayer(project(), id);
  if (!l) return;
  useEditor.setState({ dialog: { kind: 'text', title: 'Название слоя', initial: l.name, onSubmit: (name) => patchUserLayer(id, { name: name.trim() || l.name }) } });
}

export function copyUserLayer(id: Id): void {
  const r = copyLayer(project(), id);
  if (!r) return;
  commitProject('Копия слоя', r.project);
  useEditor.setState({ project: { ...useEditor.getState().project, userLayers: r.project.userLayers } });
}

export function deleteUserLayer(id: Id): void {
  const p = project();
  const l = userLayer(p, id);
  if (!l) return;
  const n = p.variants.reduce((s, v) => s + layerCount(v, id), 0);
  useEditor.setState({
    dialog: {
      kind: 'confirm',
      title: 'Удалить слой',
      message: n ? `Удалить слой «${l.name}» и ${n} объект(ов) в нём? Объекты вернуть — Ctrl+Z.` : `Удалить пустой слой «${l.name}»?`,
      onConfirm: () => {
        const next = deleteLayer(project(), id);
        commitProject('Удалить слой', next);
        useEditor.setState({ project: { ...useEditor.getState().project, userLayers: next.userLayers }, ...(useEditor.getState().activeUserLayer === id ? { activeUserLayer: null } : {}) });
      },
    },
  });
}

/** Перенести объекты в слой (null — без слоя). */
export function moveToLayer(kind: LayeredKey, ids: Id[], layerId: Id | null): void {
  const v = getActiveVariant(project());
  const src = { ...(v[kind] as Record<Id, { layer?: Id }>) };
  for (const id of ids) if (src[id]) src[id] = { ...src[id], layer: layerId ?? undefined };
  commitVariant('Перенести в слой', { ...v, [kind]: src });
}
