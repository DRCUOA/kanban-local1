import { describe, expect, it } from 'vitest';
import { describeActiveFilters, type ActiveFilterInput } from './active-filters';

const describeWith = (input: Partial<ActiveFilterInput>) =>
  describeActiveFilters({
    scope: 'all',
    projectName: null,
    searchQuery: '',
    focusMode: false,
    ...input,
  });

describe('describeActiveFilters', () => {
  it('says nothing while nothing narrows the board', () => {
    expect(describeWith({})).toEqual([]);
  });

  it('names one project, "No project", and several', () => {
    expect(describeWith({ scope: 3, projectName: 'Shed', projectNames: ['Shed'] })).toEqual([
      { key: 'project', label: 'Project', value: 'Shed' },
    ]);
    expect(describeWith({ scope: 'none' })).toEqual([
      { key: 'project', label: 'Project', value: 'No project' },
    ]);
    expect(describeWith({ projectNames: ['Shed', 'House'] })).toEqual([
      { key: 'project', label: 'Projects', value: 'Shed, House' },
    ]);
  });

  it('names two goals in full and shortens more', () => {
    expect(describeWith({ goalNames: ['Build a shed'] })[0]).toMatchObject({
      label: 'Goal',
      value: 'Build a shed',
    });
    expect(describeWith({ goalNames: ['A', 'B', 'C'] })[0]).toMatchObject({
      label: 'Goals',
      value: 'A +2',
    });
  });

  it('adds search and focus only while on', () => {
    expect(describeWith({ searchQuery: ' paint ', focusMode: true })).toEqual([
      { key: 'search', label: 'Search', value: '“paint”' },
      { key: 'focus', label: 'Focus', value: 'On' },
    ]);
  });
});
