import { z } from 'zod';
import { defineReaction, PermanentNodeError } from '../../nodes/node';
import { requireToken } from '../http';
import { githubPost, REPO } from './github.client';

// GitHub refuses a comment over 65,536 characters (422).
const MAX_BODY = 65_536;
// Checked in run(): on save the param may still be `{{ trigger.number }}`.
const ISSUE_NUMBER = /^[1-9]\d{0,9}$/;

export const githubCommentIssueParamsSchema = z.object({
  repo: z.string().regex(REPO),
  // An issue or a pull request: GitHub numbers them together. Text, so it can hold a
  // `{{ }}` reference (ADR 0007, Where).
  number: z.string().min(1),
  body: z.string().regex(/\S/).max(MAX_BODY),
});

const commentSchema = z.object({ id: z.number(), html_url: z.string() });

export const githubCommentIssueReaction = defineReaction({
  type: 'github.comment_issue',
  params: githubCommentIssueParamsSchema,
  publishes: ['comment_id', 'url'],

  async run({ repo, number, body }, context) {
    const token = requireToken(context, 'GitHub');
    // Also keeps the value from changing the request path (`1/../../user`).
    if (!ISSUE_NUMBER.test(number))
      throw new PermanentNodeError(
        'invalid_params',
        'number: not an issue number',
      );
    const res = await githubPost(
      `/repos/${repo}/issues/${number}/comments`,
      { body },
      token,
      context.signal,
    );
    // The comment exists now: an answer we cannot read must not be retried, or it would be
    // posted twice.
    const comment = commentSchema.safeParse(await res.json().catch(() => null));
    if (!comment.success)
      throw new PermanentNodeError(
        'provider_error',
        'GitHub answered without the comment',
      );
    return { comment_id: String(comment.data.id), url: comment.data.html_url };
  },
});
