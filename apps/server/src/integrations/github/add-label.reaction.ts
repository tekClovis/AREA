import { z } from 'zod';
import { defineReaction, PermanentNodeError } from '../../nodes/node';
import { requireToken } from '../http';
import { githubPost, issueParams, issuePath } from './github.client';

// GitHub refuses a label name over 50 characters (422).
const MAX_LABEL = 50;

export const githubAddLabelParamsSchema = z.object({
  ...issueParams,
  label: z.string().regex(/\S/).max(MAX_LABEL),
});

const labelsSchema = z.array(z.object({ name: z.string() }));

export const githubAddLabelReaction = defineReaction({
  type: 'github.add_label',
  params: githubAddLabelParamsSchema,
  publishes: ['labels'],

  async run({ repo, number, label }, context) {
    const token = requireToken(context, 'GitHub');
    const res = await githubPost(
      issuePath(repo, number, 'labels'),
      { labels: [label] },
      token,
      context.signal,
    );
    // The label is added now: an answer we cannot read is not retried either.
    const labels = labelsSchema.safeParse(await res.json().catch(() => null));
    if (!labels.success)
      throw new PermanentNodeError(
        'provider_error',
        'GitHub answered without the labels',
      );
    // Every label of the issue, so a condition can test `includes`.
    return { labels: labels.data.map((l) => l.name) };
  },
});
