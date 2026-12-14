# 8. Transactional email

**Date:** 2026-12-11
**Status:** Accepted

## Context

[0006](0006-third-party-dependencies.md) picks `nodemailer` + Mailpit (dev) but not the transport config, who sends, or the production provider. Constraints: resend must not reveal account existence, even by timing ([api.md](../architecture/api.md) §2); an SMTP outage must not break register; only hashes of single-use secrets are stored, and dumps include `pgboss` ([database.md](../architecture/database.md) §3, §8).

## Decision

- **Transport:** `SMTP_URL` (credentials in the URL, like `DATABASE_URL`) + `MAIL_FROM`. Dev: `smtp://mailpit:1025`. Provider change = env change.
- **No Mailpit in production:** startup refuses a local/`mailpit` host or a URL without credentials; transport sets `requireTLS`.
- **Queued:** register (in its transaction) and resend queue `mail.send_confirmation { userId, locale }`, `singletonKey: userId`, policy `exclusive`, retried with backoff. The api never talks SMTP.
- **Resend always queues:** unknown or confirmed email → a job with `userId: null` and a random key, discarded by the worker. Same work either way; no email address in the queue.
- **Mail cooldown:** about one confirmation mail per account per minute (`singletonSeconds: 60`, fixed slot, at most two across a boundary), for register and resend alike; an earlier link stays valid but confirms only the current password. Per-IP limits: #43.
- **Worker makes the token:** per attempt, replace the user's `email_confirmation` row with `sha256` of a fresh token (24 h), then send; the new link replaces the previous one when sent. No usable token in the db, queue or dumps.
- **Link:** `${WEB_URL}/confirm#token=…`; the fragment stays out of server logs and `Referer`.
- **Content:** plain text, `en`/`fr` from `Accept-Language`.
- **Production provider: Brevo.**

| Provider | Free tier (2026-12-11) | Hosted | Verdict |
| --- | --- | --- | --- |
| **Brevo** | 300/day | EU | **Chosen:** largest free tier, GDPR, SMTP; branded footer |
| Mailjet | 200/day, 6,000/month | EU | Close second |
| Scaleway TEM | 300/month, then €0.25/1k | EU | Cheapest paid; free tier too small |
| Resend | 100/day, 3,000/month | US | Low cap, US |
| Amazon SES | credits only, ~$0.10/1k | any | Setup overkill for the MVP |
| Postmark | 100/month | US | Too small |

## Options considered

| Choice | Rejected | Why |
| --- | --- | --- |
| Worker sends | Send in the request | SMTP outage breaks register; resend timing leaks |
| Resend always queues | Queue only for unconfirmed users / queue by email | Extra write leaks existence / email in `pgboss.job` and dumps |
| Worker makes token | Api makes it in the register transaction | Raw token sits in `pgboss.job` and dumps |
| One `SMTP_URL` | Five `SMTP_*` vars / provider HTTP API | More config / provider lock-in |

## Consequences

- **+** Register and resend never wait on SMTP; misconfigured production fails loudly.
- **−** No worker, no mail until it is back; a rare retry mails twice (first link dead).
- **−** Free plans need a verified sender; without our own domain (SPF/DKIM) mail may hit spam.
