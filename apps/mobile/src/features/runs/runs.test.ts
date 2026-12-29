import type { RunDtoOutputNodesItem } from '@area/shared';
import {
  formatDateTime,
  formatDuration,
  isFinished,
  isGone,
  retryServerErrors,
  runProgress,
} from './runs.ts';

describe('formatDateTime', () => {
  // The hour depends on the machine's time zone; the date does not, at 17:38 UTC.
  it('formats the date in English', () => {
    expect(formatDateTime('2026-12-04T17:38:00Z', 'en')).toContain(
      'Dec 4, 2026',
    );
  });

  it('formats the date in French', () => {
    expect(formatDateTime('2026-12-04T17:38:00Z', 'fr')).toContain(
      '4 déc. 2026',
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

describe('isGone', () => {
  it.each([
    [{ status: 404 }, true],
    [{ status: 400 }, true],
    [{ status: 500 }, false],
    [new TypeError('Network request failed'), false],
    [null, false],
  ])('%p → %s', (err, expected) => {
    expect(isGone(err)).toBe(expected);
  });
});

describe('retryServerErrors', () => {
  it('retries network errors and 5xx up to three times', () => {
    expect(retryServerErrors(0, new TypeError('Network request failed'))).toBe(
      true,
    );
    expect(retryServerErrors(2, { status: 503 })).toBe(true);
    expect(retryServerErrors(3, { status: 503 })).toBe(false);
  });

  it('does not retry 4xx', () => {
    expect(retryServerErrors(0, { status: 404 })).toBe(false);
    expect(retryServerErrors(0, { status: 400 })).toBe(false);
  });
});
