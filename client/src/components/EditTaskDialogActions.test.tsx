// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { EditTaskDialogActions } from './EditTaskDialogActions';

/** The rarer task actions sit behind the More button. */
const openMore = () => fireEvent.click(screen.getByTestId('button-task-more'));

describe('EditTaskDialogActions', () => {
  const defaults = {
    onDelete: vi.fn(),
    onCancel: vi.fn(),
    isSaving: false,
  };

  it('renders Cancel and Save buttons', () => {
    render(<EditTaskDialogActions {...defaults} />);

    expect(screen.getByText('Cancel')).toBeDefined();
    expect(screen.getByTestId('button-save-task')).toBeDefined();
    expect(screen.getByText('Save')).toBeDefined();
  });

  it('offers Delete in the More menu', () => {
    render(<EditTaskDialogActions {...defaults} />);
    openMore();
    expect(screen.getByTestId('button-delete-task')).toBeDefined();
  });

  it('calls onCancel when Cancel is clicked', () => {
    const onCancel = vi.fn();
    render(<EditTaskDialogActions {...defaults} onCancel={onCancel} />);

    fireEvent.click(screen.getByText('Cancel'));
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it('shows "Saving..." and disables the save button when isSaving is true', () => {
    render(<EditTaskDialogActions {...defaults} isSaving={true} />);

    const saveBtn = screen.getByTestId('button-save-task');
    expect(saveBtn.textContent).toBe('Saving...');
    expect(saveBtn).toHaveProperty('disabled', true);
  });

  it('renders the History button when onViewHistory is provided', () => {
    const onViewHistory = vi.fn();
    render(<EditTaskDialogActions {...defaults} onViewHistory={onViewHistory} />);

    openMore();
    expect(screen.getByText('History')).toBeDefined();
    fireEvent.click(screen.getByText('History'));
    expect(onViewHistory).toHaveBeenCalledOnce();
  });

  it('offers Ask AI in the More menu when onAskAi is provided', () => {
    const onAskAi = vi.fn();
    render(<EditTaskDialogActions {...defaults} onAskAi={onAskAi} />);

    openMore();
    fireEvent.click(screen.getByText('Ask AI'));
    expect(onAskAi).toHaveBeenCalledOnce();
  });

  it('does not render the History button when onViewHistory is omitted', () => {
    render(<EditTaskDialogActions {...defaults} />);
    openMore();
    expect(screen.queryByText('History')).toBeNull();
  });

  it('renders the Share button when onShare is provided', () => {
    const onShare = vi.fn();
    render(<EditTaskDialogActions {...defaults} onShare={onShare} />);

    openMore();
    fireEvent.click(screen.getByTestId('button-share-task'));
    expect(onShare).toHaveBeenCalledOnce();
  });

  it('does not render the Share button when onShare is omitted', () => {
    render(<EditTaskDialogActions {...defaults} />);
    openMore();
    expect(screen.queryByTestId('button-share-task')).toBeNull();
  });

  it('shows confirmation dialog content when Delete is clicked', () => {
    render(<EditTaskDialogActions {...defaults} />);

    openMore();
    fireEvent.click(screen.getByTestId('button-delete-task'));
    expect(screen.getByText('Delete task?')).toBeDefined();
    expect(screen.getByText('This action cannot be undone.')).toBeDefined();
  });
});
