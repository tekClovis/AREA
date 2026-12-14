import type { Provider } from '../provider';
import { githubAddLabelReaction } from './add-label.reaction';
import { githubCommentIssueReaction } from './comment-issue.reaction';
import { githubNewIssueTrigger } from './new-issue.trigger';

// A GitHub OAuth App (not a GitHub App); its callback URL is
// WEB_URL/api/connections/github/callback (docs/architecture/api.md §3).
export const github: Provider = {
  id: 'github',
  connect: {
    kind: 'oauth2',
    authorizationUrl: 'https://github.com/login/oauth/authorize',
    tokenUrl: 'https://github.com/login/oauth/access_token',
    // No RFC 7009 endpoint: disconnecting deletes the token; the user revokes the grant
    // in their GitHub settings.
    // `repo` is the only OAuth App scope that reads issues of private repositories;
    // public ones need none, but the trigger must work on both (#53). It also covers
    // commenting on an issue (#151).
    scopes: ['repo'],
    clientIdEnv: 'GITHUB_CLIENT_ID',
    clientSecretEnv: 'GITHUB_CLIENT_SECRET',
  },
  nodes: [
    githubNewIssueTrigger,
    githubCommentIssueReaction,
    githubAddLabelReaction,
  ],
};
