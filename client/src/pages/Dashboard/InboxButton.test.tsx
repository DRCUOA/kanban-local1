// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import type { Task } from '@shared/schema';
import { InboxButton } from './InboxButton';

const mail = { id: 3, title: 'Quote for the deck', projectId: null, createdAt: new Date() } as Task;

describe('InboxButton', () => {
  it('counts the new mail, and a row closes the list and opens its task', () => {
    const onOpenTask = vi.fn();
    render(<InboxButton tasks={[mail]} onOpenTask={onOpenTask} />);
    expect(screen.getByTestId('inbox-badge').textContent).toBe('1');
    expect(screen.queryByTestId('inbox-list')).toBeNull();

    fireEvent.click(screen.getByTestId('button-inbox'));
    fireEvent.click(screen.getByTestId('inbox-task-3'));
    expect(onOpenTask).toHaveBeenCalledWith(mail);
    expect(screen.queryByTestId('inbox-list')).toBeNull();
  });

  it('has no badge when there is nothing new, and the list says so', () => {
    render(<InboxButton tasks={[]} onOpenTask={vi.fn()} />);
    expect(screen.queryByTestId('inbox-badge')).toBeNull();
    fireEvent.click(screen.getByTestId('button-inbox'));
    expect(screen.getByTestId('inbox-empty')).toBeDefined();
  });
});
