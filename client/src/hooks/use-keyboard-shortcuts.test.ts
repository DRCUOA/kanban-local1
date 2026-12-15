// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook } from '@testing-library/react';
import { useKeyboardShortcuts } from './use-keyboard-shortcuts';

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
});

const press = (target: Element, key: string) => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
};

describe('useKeyboardShortcuts', () => {
  it('on Escape closes a dialog open by itself, but not one with something open on top', () => {
    const onCancel = vi.fn();
    renderHook(() => {
      useKeyboardShortcuts({ onCancel });
    });
    const layer = (role: string) => {
      const el = document.body.appendChild(document.createElement('div'));
      el.setAttribute('role', role);
      el.dataset.state = 'open';
      return el;
    };
    layer('dialog');
    for (const role of ['dialog', 'alertdialog', 'menu', 'listbox']) {
      const top = layer(role);
      press(top, 'Escape');
      top.remove();
    }
    expect(onCancel).not.toHaveBeenCalled();
    press(document.body, 'Escape');
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it('lets Enter make a new line in a textarea', () => {
    const onSave = vi.fn();
    renderHook(() => {
      useKeyboardShortcuts({ onSave });
    });
    const area = document.body.appendChild(document.createElement('textarea'));
    expect(press(area, 'Enter').defaultPrevented).toBe(false);
    expect(onSave).not.toHaveBeenCalled();
  });
});
