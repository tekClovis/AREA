// The run history's logic: dates, durations and step counts shown on the runs screens.
// Same names and contracts as the web app's features/runs/runs.ts.
import type {
  Language,
  RunDtoOutputNodesItem,
  RunDtoOutputStatus,
} from '@area/shared';

// One formatter per language: building one resolves locale data, formatting is cheap.
const dateTimes = new Map<Language, Intl.DateTimeFormat>();
const seconds = new Map<Language, Intl.NumberFormat>();

// When a run was created, in the app's language and the phone's time zone.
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

// A finished run will not change: the screen stops polling it.
export function isFinished(status: RunDtoOutputStatus): boolean {
  return status === 'succeeded' || status === 'failed';
}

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

function statusOf(err: unknown): number | undefined {
  const status = (err as { status?: unknown } | null)?.status;
  return typeof status === 'number' ? status : undefined;
}

// A 400 (id not a UUID) or 404 (gone, or someone else's): the workflow or run is not there.
export function isGone(err: unknown): boolean {
  const status = statusOf(err);
  return status === 404 || status === 400;
}

// A 4xx will not change: no retry, so the screen says so at once instead of spinning.
// Network errors and 5xx are retried as usual.
export function retryServerErrors(count: number, err: unknown): boolean {
  const status = statusOf(err);
  return (status === undefined || status >= 500) && count < 3;
}
