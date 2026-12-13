import type { WorkflowSummaryDtoOutput } from '@area/shared';
import { describe, expect, it } from 'vitest';
import {
  filterWorkflows,
  formatDate,
  isFilter,
  runningCount,
} from './workflows.ts';

const wf = (name: string, enabled: boolean): WorkflowSummaryDtoOutput => ({
  id: name,
  name,
  enabled,
  version: 1,
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-08T12:00:00Z',
});

const list = [
  wf('Bug triage', true),
  wf('Deadline mails', false),
  wf('Telegram to-do', true),
];

describe('runningCount', () => {
  it('counts the enabled workflows', () => {
    expect(runningCount(list)).toBe(2);
    expect(runningCount([])).toBe(0);
  });
});

describe('filterWorkflows', () => {
  const names = (query: string, filter: 'all' | 'running' | 'paused') =>
    filterWorkflows(list, query, filter).map((w) => w.name);

  it('keeps everything without query on "all"', () => {
    expect(names('', 'all')).toEqual([
      'Bug triage',
      'Deadline mails',
      'Telegram to-do',
    ]);
  });

  it('splits running and paused', () => {
    expect(names('', 'running')).toEqual(['Bug triage', 'Telegram to-do']);
    expect(names('', 'paused')).toEqual(['Deadline mails']);
  });

  it('searches the name, ignoring case and outer spaces', () => {
    expect(names('  TELEGRAM ', 'all')).toEqual(['Telegram to-do']);
  });

  it('combines the search and the filter', () => {
    expect(names('mails', 'running')).toEqual([]);
    expect(names('mails', 'paused')).toEqual(['Deadline mails']);
  });
});

describe('isFilter', () => {
  it.each(['all', 'running', 'paused'])('accepts %s', (v) => {
    expect(isFilter(v)).toBe(true);
  });

  it.each(['', 'ALL', 'toString'])('refuses %j', (v) => {
    expect(isFilter(v)).toBe(false);
  });
});

describe('formatDate', () => {
  it('follows the language', () => {
    expect(formatDate('2026-12-08T12:00:00Z', 'en')).toBe('Dec 8, 2026');
    expect(formatDate('2026-12-08T12:00:00Z', 'fr')).toBe('8 déc. 2026');
  });
});
