import { z } from 'zod';
import { defineTrigger } from '../../nodes/node';
import { requireToken } from '../http';
import { githubGet, nextPage, REPO } from './github.client';

export const githubNewIssueParamsSchema = z.object({
  repo: z.string().regex(REPO),
});

// `since`: the newest `updated_at` seen; `baselineAt`: issues created before it never fire.
const cursorSchema = z.object({
  since: z.iso.datetime(),
  baselineAt: z.iso.datetime(),
  etag: z.string().optional(),
});

const issueSchema = z.object({
  id: z.number(),
  // The repo's "#n", which github.comment_issue takes; `id` is GitHub-wide.
  number: z.number(),
  title: z.string(),
  html_url: z.string(),
  created_at: z.iso.datetime(),
  updated_at: z.iso.datetime(),
  user: z.object({ login: z.string() }).nullable(),
  labels: z.array(z.union([z.string(), z.object({ name: z.string() })])),
  // Set on pull requests, which this endpoint lists too.
  pull_request: z.unknown().optional(),
});

// The listing is eventually consistent: each poll re-reads this much before `since`, and
// hook_event's dedup on `externalId` drops what was already seen.
const OVERLAP_MS = 60_000;
// 1,000 issues updated between two polls; past that the oldest-created are skipped.
const MAX_PAGES = 10;

const serverNow = (res: Response): string => {
  const date = Date.parse(res.headers.get('date') ?? '');
  return new Date(Number.isNaN(date) ? Date.now() : date).toISOString();
};

export const githubNewIssueTrigger = defineTrigger({
  type: 'github.new_issue',
  params: githubNewIssueParamsSchema,
  publishes: ['title', 'number', 'labels', 'url', 'author'],

  async poll({ repo }, rawCursor, context) {
    const token = requireToken(context, 'GitHub');
    const cursor = cursorSchema.safeParse(rawCursor).data;

    // Baseline: checks the repo can be read (a 404 shows at save), fires nothing.
    if (!cursor) {
      const res = await githubGet(
        `/repos/${repo}/issues?per_page=1`,
        token,
        context.signal,
      );
      const now = serverNow(res);
      return { cursor: { since: now, baselineAt: now }, events: [] };
    }

    const since = new Date(Date.parse(cursor.since) - OVERLAP_MS).toISOString();
    let res = await githubGet(
      `/repos/${repo}/issues?state=all&sort=created&direction=desc&per_page=100&since=${since}`,
      token,
      context.signal,
      cursor.etag,
    );
    if (res.status === 304) return { cursor, events: [] };
    const etag = res.headers.get('etag') ?? undefined;

    const items: z.infer<typeof issueSchema>[] = [];
    for (let page = 1; ; page++) {
      items.push(...z.array(issueSchema).parse(await res.json()));
      const next = nextPage(res);
      if (!next || page === MAX_PAGES) break;
      res = await githubGet(next, token, context.signal);
    }

    const baselineMs = Date.parse(cursor.baselineAt);
    const events = items
      .filter(
        (item) =>
          !item.pull_request && Date.parse(item.created_at) >= baselineMs,
      )
      .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))
      .map((issue) => ({
        externalId: String(issue.id),
        payload: {
          title: issue.title,
          number: issue.number,
          labels: issue.labels.map((l) => (typeof l === 'string' ? l : l.name)),
          url: issue.html_url,
          author: issue.user?.login ?? '',
        },
      }));

    const latest = Math.max(
      Date.parse(cursor.since),
      ...items.map((item) => Date.parse(item.updated_at)),
    );
    return {
      cursor: {
        since: new Date(latest).toISOString(),
        baselineAt: cursor.baselineAt,
        ...(etag ? { etag } : {}),
      },
      events,
    };
  },
});
