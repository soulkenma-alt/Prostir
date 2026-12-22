import { useEffect } from 'react';
import { stopBrush } from '../commands/brushActions';
import { deleteSelection, duplicateSelection, flipSelection, rotateSelection } from '../commands/actions';
import { flash, redo, setSelection, undo, useEditor } from '../store/editor';
import { currentTool, switchTool } from '../tools';
import { isExactInputChar } from '../tools/exactInput';
import { saveProject } from './fileActions';
import { nudgeFurniture, type NudgeDir } from '../commands/nudgeActions';
import { copySelection, pasteClip } from '../commands/clipboard';

const NUDGE: Record<string, NudgeDir | undefined> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable;
}

/** Открыто окно поверх плана (смета, экспорт, справка, версии…): клавиши плана — Delete, Ctrl+Z, инструменты — не действуют. */
export function modalOpen(): boolean {
  return typeof document !== 'undefined' && !!document.querySelector('.dialog-backdrop');
}

export function applyLengthText(text: string): void {
  const ok = currentTool().applyLength?.(text) ?? false;
  if (!ok) flash('Не удалось разобрать значение');
}

export function useHotkeys(): void {
  useEffect(() => {
    const set = useEditor.setState;

    const onKeyDown = (e: KeyboardEvent) => {
      const s = useEditor.getState();
      const mod = e.ctrlKey || e.metaKey;

      if (mod && e.code === 'KeyS') {
        e.preventDefault();
        void saveProject(e.shiftKey);
        return;
      }
      if (e.key === 'F1') {
        e.preventDefault();
        useEditor.setState({ help: s.help ? null : { tab: 'tools', tool: s.tool } });
        return;
      }
      if (isTyping(e.target) || s.dialog || modalOpen()) return;

      if (mod && e.code === 'KeyZ') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && e.code === 'KeyD') {
        e.preventDefault();
        duplicateSelection();
        return;
      }
      if (mod && e.code === 'KeyC') {
        e.preventDefault();
        copySelection();
        return;
      }
      if (mod && e.code === 'KeyV') {
        e.preventDefault();
        pasteClip();
        return;
      }
      if (mod && e.code === 'KeyY') {
        e.preventDefault();
        redo();
        return;
      }
      // стрелки — сдвиг выбранной мебели: 10 мм, Shift — 100, Ctrl — 1 (22.12.2026)
      const arrow = NUDGE[e.key];
      if (arrow && !e.altKey && s.lengthInput === null && nudgeFurniture(arrow, mod ? 1 : e.shiftKey ? 100 : 10)) {
        e.preventDefault();
        return;
      }
      if (mod || e.altKey) return;

      // «Комната прямоугольником»: Tab — от ширины к длине.
      if (e.key === 'Tab' && s.tool === 'rect' && s.toolStatus.acceptsLength) {
        e.preventDefault();
        const cur = s.lengthInput ?? (s.toolStatus.lengthInitial ?? '').split(/\s*[xх×*]\s*/)[0] ?? '';
        if (!/[xх×*]/.test(cur)) set({ lengthInput: `${cur.trim()} x ` });
        return;
      }

      // Точный ввод: просто начать печатать цифры.
      if (s.lengthInput !== null) {
        if (e.key === 'Enter') {
          e.preventDefault();
          const text = s.lengthInput;
          set({ lengthInput: null });
          applyLengthText(text);
          return;
        }
        if (e.key === 'Escape') {
          set({ lengthInput: null });
          return;
        }
        if (e.key === 'Backspace') {
          e.preventDefault();
          const t = s.lengthInput.slice(0, -1);
          set({ lengthInput: t.length ? t : null });
          return;
        }
        if (isExactInputChar(e.key)) {
          e.preventDefault();
          set({ lengthInput: s.lengthInput + e.key });
          return;
        }
      } else if (s.toolStatus.acceptsLength && /^[0-9]$/.test(e.key)) {
        e.preventDefault();
        set({ lengthInput: e.key });
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        if (!s.spaceDown) set({ spaceDown: true });
        return;
      }

      const tool = currentTool();
      if (tool.keyDown?.(e)) {
        e.preventDefault();
        return;
      }

      if (e.key === 'Escape') {
        if (s.contextMenu) set({ contextMenu: null });
        else if (stopBrush()) return;
        else if (!tool.cancel()) {
          if (s.tool !== 'select') switchTool('select');
          else if (s.selection.kind !== 'none') setSelection({ kind: 'none' });
          else if (s.fullscreen) set({ fullscreen: false });
        }
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        deleteSelection();
        return;
      }
      switch (e.code) {
        case 'KeyF':
          flipSelection(e.shiftKey);
          break;
        case 'KeyR':
          rotateSelection(e.shiftKey ? -90 : 90);
          break;
        case 'KeyM':
          switchTool('measure');
          break;
        case 'KeyV':
          switchTool('select');
          break;
        case 'KeyW':
          switchTool('wall');
          break;
        case 'KeyH':
          switchTool('pan');
          break;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') set({ spaceDown: false });
    };
    const onBlur = () => set({ spaceDown: false });

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);
}
