import { useEffect, useCallback } from 'react';
import { KEYBOARD_STAGE_KIND_MAP, type StageKindValue } from '@shared/constants';

export interface KeyboardShortcuts {
  onNewTask?: () => void;
  onSave?: () => void;
  onCancel?: () => void;
  onMoveToStatus?: (kind: StageKindValue) => void;
  onPriorityChange?: (direction: 'up' | 'down') => void;
}

/** Dialogs, popovers, menus and lists that are open and close on Escape themselves. */
export const OPEN_LAYERS = ['dialog', 'alertdialog', 'menu', 'listbox']
  .map((role) => `[role="${role}"][data-state="open"]`)
  .join(',');

export function useKeyboardShortcuts(shortcuts: KeyboardShortcuts) {
  const handleKeyDown = useCallback(
    (event: KeyboardEvent) => {
      // Ignore if typing in an input, textarea, or contenteditable
      const target = event.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) {
        // Allow Enter to work in inputs
        // (Enter in a textarea is a new line, so it is left alone.)
        if (
          event.key === 'Enter' &&
          target.tagName !== 'TEXTAREA' &&
          shortcuts.onSave &&
          !event.shiftKey
        ) {
          event.preventDefault();
          shortcuts.onSave();
          return;
        }
        return;
      }

      // N = New task
      if (event.key === 'n' && !event.metaKey && !event.ctrlKey && shortcuts.onNewTask) {
        event.preventDefault();
        shortcuts.onNewTask();
        return;
      }

      // Enter = Save (when not in input)
      if (event.key === 'Enter' && shortcuts.onSave) {
        event.preventDefault();
        shortcuts.onSave();
        return;
      }

      // 1-4 = move to a kind of column
      const mappedStatus = KEYBOARD_STAGE_KIND_MAP[event.key];
      if (mappedStatus && shortcuts.onMoveToStatus) {
        event.preventDefault();
        shortcuts.onMoveToStatus(mappedStatus);
        return;
      }

      // Cmd/Ctrl + ↑ ↓ = Change priority
      if ((event.metaKey || event.ctrlKey) && shortcuts.onPriorityChange) {
        if (event.key === 'ArrowUp') {
          event.preventDefault();
          shortcuts.onPriorityChange('up');
          return;
        }
        if (event.key === 'ArrowDown') {
          event.preventDefault();
          shortcuts.onPriorityChange('down');
          return;
        }
      }
    },
    [shortcuts],
  );

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [handleKeyDown]);

  // Escape closes the one dialog that is open. A dialog closes itself on
  // Escape too, but not while a task's hover preview is still up: the preview
  // takes the key. With something open on top of a dialog, Escape belongs to
  // that, and closing the task form underneath would be wrong. So what is open
  // is read first, before any of them handles the key (hence capture).
  const { onCancel } = shortcuts;
  useEffect(() => {
    if (!onCancel) return;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (document.querySelectorAll(OPEN_LAYERS).length > 1) return;
      onCancel();
    };
    window.addEventListener('keydown', handleEscape, { capture: true });
    return () => {
      window.removeEventListener('keydown', handleEscape, { capture: true });
    };
  }, [onCancel]);
}
