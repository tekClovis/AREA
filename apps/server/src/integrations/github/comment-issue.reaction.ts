import { z } from 'zod';
import { defineReaction, PermanentNodeError } from '../../nodes/node';
import { requireToken } from '../http';
import { githubPost, issueParams, issuePath } from './github.client';

// GitHub refuses a comment over 65,536 characters (422).
const MAX_BODY = 65_536;

export const githubCommentIssueParamsSchema = z.object({
  ...issueParams,
  body: z.string().regex(/\S/).max(MAX_BODY),
});

const commentSchema = z.object({ id: z.number(), html_url: z.string() });

export const githubCommentIssueReaction = defineReaction({
  type: 'github.comment_issue',
  params: githubCommentIssueParamsSchema,
  publishes: ['comment_id', 'url'],

  async run({ repo, number, body }, context) {
    const token = requireToken(context, 'GitHub');
    const res = await githubPost(
      issuePath(repo, number, 'comments'),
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
