// The run history's logic: dates, durations and step counts shown on the runs page.
import type {
  Language,
  RunDtoOutputNodesItem,
  RunDtoOutputStatus,
} from '@area/shared';

// One formatter per language: building one resolves locale data, formatting is cheap.
const dateTimes = new Map<Language, Intl.DateTimeFormat>();
const seconds = new Map<Language, Intl.NumberFormat>();

// When a run was created, in the page's language and the reader's time zone.
export function formatDateTime(iso: string, lang: Language): string {
  let formatter = dateTimes.get(lang);
  if (formatter === undefined) {
    formatter = new Intl.DateTimeFormat(lang, {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
    dateTimes.set(lang, formatter);
  }
  return formatter.format(new Date(iso));
}

// How long a run took, or null while it is queued or still running.
export function formatDuration(
  startedAt: string | null,
  finishedAt: string | null,
  lang: Language,
): string | null {
  if (startedAt === null || finishedAt === null) return null;
  let formatter = seconds.get(lang);
  if (formatter === undefined) {
    formatter = new Intl.NumberFormat(lang, {
      style: 'unit',
      unit: 'second',
      unitDisplay: 'long',
      maximumFractionDigits: 1,
    });
    seconds.set(lang, formatter);
  }
  const ms = Date.parse(finishedAt) - Date.parse(startedAt);
  return formatter.format(ms / 1000);
}

// A finished run will not change: the page stops polling it.
export function isFinished(status: RunDtoOutputStatus): boolean {
  return status === 'succeeded' || status === 'failed';
}

// Badge colour of a run or step status: done, failed, in progress, or never reached.
export const statusColor: Record<
  RunDtoOutputStatus | RunDtoOutputNodesItem['status'],
  string
> = {
  succeeded: 'teal',
  failed: 'red',
  running: 'blue',
  queued: 'blue',
  skipped: 'gray',
  pending: 'gray',
};

// Steps done, and the 1-based step that failed, if any.
export function runProgress(nodes: readonly RunDtoOutputNodesItem[]): {
  done: number;
  total: number;
  failedStep: number | null;
} {
  const failed = nodes.findIndex((n) => n.status === 'failed');
  return {
    done: nodes.filter((n) => n.status === 'succeeded').length,
    total: nodes.length,
    failedStep: failed === -1 ? null : failed + 1,
  };
}
