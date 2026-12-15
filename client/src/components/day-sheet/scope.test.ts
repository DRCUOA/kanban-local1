import { describe, it, expect } from 'vitest';
import { describeDaySheetScope } from './scope';
import type { ActiveFilter } from '@/pages/Dashboard/active-filters';

const f = (key: ActiveFilter['key'], label: string, value: string) => ({ key, label, value });

describe('describeDaySheetScope', () => {
  it('is null when nothing narrows the board', () => {
    expect(describeDaySheetScope([])).toBeNull();
  });

  it('names each filter, separated so a value can hold a comma', () => {
    expect(
      describeDaySheetScope([
        f('project', 'Projects', 'Shed, House'),
        f('goal', 'Goal', 'Move in'),
        f('search', 'Search', '“invoice”'),
        f('focus', 'Focus', 'On'),
      ]),
    ).toBe('projects Shed, House; goal Move in; search “invoice”; focus mode on');
  });

  it('drops decorative emoji from names', () => {
    expect(describeDaySheetScope([f('goal', 'Goal', 'Waiting ✋️ ')])).toBe('goal Waiting');
  });
});
