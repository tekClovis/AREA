// The workflow list's logic: filtering and counting, kept apart from the components.
import type { Language, WorkflowSummaryDtoOutput } from '@area/shared';

export const FILTERS = ['all', 'running', 'paused'] as const;
export type Filter = (typeof FILTERS)[number];

// i18n keys of the filter buttons, from @area/shared.
export const FILTER_LABELS = {
  all: 'workflows.filterAll',
  running: 'workflows.filterRunning',
  paused: 'workflows.filterPaused',
} as const satisfies Record<Filter, string>;

export function isFilter(value: string): value is Filter {
  return (FILTERS as readonly string[]).includes(value);
}

export function runningCount(list: WorkflowSummaryDtoOutput[]): number {
  return list.filter((w) => w.enabled).length;
}

// The server's order is kept; the search ignores case and surrounding spaces.
export function filterWorkflows(
  list: WorkflowSummaryDtoOutput[],
  query: string,
  filter: Filter,
): WorkflowSummaryDtoOutput[] {
  const needle = query.trim().toLowerCase();
  return list.filter(
    (w) =>
      (filter === 'all' || w.enabled === (filter === 'running')) &&
      w.name.toLowerCase().includes(needle),
  );
}

export function formatDate(iso: string, lang: Language): string {
  return new Intl.DateTimeFormat(lang, { dateStyle: 'medium' }).format(
    new Date(iso),
  );
}
