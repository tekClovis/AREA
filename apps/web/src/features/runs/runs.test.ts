import type { RunDtoOutputNodesItem } from '@area/shared';
import { describe, expect, it } from 'vitest';
import {
  formatDateTime,
  formatDuration,
  isFinished,
  runProgress,
} from './runs.ts';

describe('formatDateTime', () => {
  // The hour depends on the machine's time zone; the date does not, at 17:38 UTC.
  it('formats the date in English', () => {
    expect(formatDateTime('2026-12-04T17:38:00Z', 'en')).toContain(
      'Dec 4, 2026',
    );
  });
});

describe('formatDuration', () => {
  const start = '2026-12-04T17:38:00.000Z';
  const end = '2026-12-04T17:38:01.400Z';

  it('formats seconds in English', () => {
    expect(formatDuration(start, end, 'en')).toBe('1.4 seconds');
  });

  it('formats seconds in French', () => {
    expect(formatDuration(start, end, 'fr')).toMatch(/^1,4\s/);
  });

  it('is null while the run has not started or finished', () => {
    expect(formatDuration(null, end, 'en')).toBeNull();
    expect(formatDuration(start, null, 'en')).toBeNull();
  });
});

describe('isFinished', () => {
  it.each([
    ['succeeded', true],
    ['failed', true],
    ['queued', false],
    ['running', false],
  ] as const)('%s → %s', (status, expected) => {
    expect(isFinished(status)).toBe(expected);
  });
});

function node(status: RunDtoOutputNodesItem['status']): RunDtoOutputNodesItem {
  return {
    nodeId: 'n',
    type: 'trigger',
    status,
    output: null,
    error: null,
    startedAt: null,
    finishedAt: null,
  };
}

describe('runProgress', () => {
  it('counts done steps and finds the first failed one', () => {
    const nodes = ['succeeded', 'succeeded', 'failed', 'pending'] as const;
    expect(runProgress(nodes.map(node))).toEqual({
      done: 2,
      total: 4,
      failedStep: 3,
    });
  });

  it('has no failed step when all succeeded', () => {
    const nodes = ['succeeded', 'succeeded', 'succeeded'] as const;
    expect(runProgress(nodes.map(node))).toEqual({
      done: 3,
      total: 3,
      failedStep: null,
    });
  });
});
