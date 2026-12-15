import type { WorkflowSummaryDtoOutput } from '@area/shared';
import { filterWorkflows, formatDate } from './workflows.ts';

function workflow(id: string, enabled: boolean): WorkflowSummaryDtoOutput {
  return {
    id,
    name: id,
    enabled,
    version: 1,
    createdAt: '2026-12-01T10:00:00Z',
    updatedAt: '2026-12-10T10:00:00Z',
  };
}

const list = [workflow('a', true), workflow('b', false), workflow('c', true)];

it('keeps every workflow for "all"', () => {
  expect(filterWorkflows(list, 'all')).toBe(list);
});

it('keeps only the enabled ones for "running"', () => {
  expect(filterWorkflows(list, 'running').map((w) => w.id)).toEqual(['a', 'c']);
});

it('keeps only the disabled ones for "paused"', () => {
  expect(filterWorkflows(list, 'paused').map((w) => w.id)).toEqual(['b']);
});

it('formats the date in the app language', () => {
  expect(formatDate('2026-12-10T10:00:00Z', 'en')).toBe('Dec 10, 2026');
  expect(formatDate('2026-12-10T10:00:00Z', 'fr')).toBe('10 déc. 2026');
  expect(formatDate('2026-01-02T10:00:00Z', 'en')).toBe('Jan 2, 2026');
});
