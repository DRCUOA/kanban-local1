import { PROJECT_SCOPE_NONE, type ProjectScope } from '@shared/project-scope';

export interface ActiveFilter {
  key: 'project' | 'goal' | 'search' | 'focus';
  label: string;
  value: string;
}

export interface ActiveFilterInput {
  scope: ProjectScope;
  /** The scoped project's name, when one project is chosen. */
  projectName: string | null;
  /** The projects chosen, by name, when there are two or more. */
  projectNames?: string[];
  /** The goals the board is narrowed to, by name. */
  goalNames?: string[];
  searchQuery: string;
  focusMode: boolean;
}

/** One or two names in full; past that the first and how many more. */
function nameList(names: string[]): string {
  if (names.length <= 2) return names.join(', ');
  return `${names[0]} +${names.length - 1}`;
}

/**
 * What is narrowing the board, in words, for the printed day sheet. On screen
 * the filter buttons, the search field and the focus banner say it themselves.
 */
export function describeActiveFilters(input: ActiveFilterInput): ActiveFilter[] {
  const out: ActiveFilter[] = [];
  const projectNames = input.projectNames ?? [];
  if (projectNames.length > 1) {
    out.push({ key: 'project', label: 'Projects', value: nameList(projectNames) });
  } else if (input.projectName !== null) {
    out.push({ key: 'project', label: 'Project', value: input.projectName });
  } else if (input.scope === PROJECT_SCOPE_NONE) {
    out.push({ key: 'project', label: 'Project', value: 'No project' });
  }

  const goalNames = input.goalNames ?? [];
  if (goalNames.length > 0) {
    out.push({
      key: 'goal',
      label: goalNames.length > 1 ? 'Goals' : 'Goal',
      value: nameList(goalNames),
    });
  }

  const query = input.searchQuery.trim();
  if (query) out.push({ key: 'search', label: 'Search', value: `“${query}”` });
  if (input.focusMode) out.push({ key: 'focus', label: 'Focus', value: 'On' });

  return out;
}
