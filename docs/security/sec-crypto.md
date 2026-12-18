# SEC-CRYPTO: encryption of stored OAuth tokens

**Date:** 2026-12-18 · **Issue:** #84 (D4) · **Code:** [token-cipher.ts](../../apps/server/src/crypto/token-cipher.ts), [crypto.module.ts](../../apps/server/src/crypto/crypto.module.ts) · **Template:** [area-security_evidence.pdf](../../resources/area-security_evidence.pdf)

## Feature

- **Identifier:** SEC-CRYPTO
- **Claim:** GitHub OAuth tokens are encrypted at rest with an authenticated cipher. A database dump does not reveal them, and a one-byte change to a stored token is refused.

## Attack scenario

- **Start:** holds a copy of the database (backup, dump or read-only SQL) but not the server environment.
- **Asset:** the GitHub access and refresh tokens in `service_connection`.
- **Action:** read the token columns and use one against GitHub as the user. Second action: change one ciphertext byte to forge a token the server accepts.
- **Impact without the protection:** the stored tokens work directly, so the attacker acts as the user.

## Reproduction

```sh
cd apps/server
npx vitest run src/crypto/token-cipher.spec.ts --reporter=verbose
```

No services are needed. The tests that carry the claim:

| Test | What it shows |
| --- | --- |
| `round-trips` | Encrypt then decrypt returns the token. |
| `refuses a one-byte change at every position` | Any single flipped byte makes decryption fail. |
| `refuses truncation, extension, unknown key id and empty input` | Malformed or foreign blobs are refused with one generic error. |
| `uses a fresh IV each time` | The same token encrypts to different blobs. |
| `supports rotation without a migration` | An old-key blob still decrypts after the active key changes. |
| `rejects bad keyrings`, `rejects malformed key entries`, `rejects keys that are not canonical base64` | A key must be 32 bytes of canonical base64, and the active id must exist. |

## Observed evidence

Run 2026-12-18 on commit `b35737a`: `Tests 10 passed (10)`, all in `token-cipher.spec.ts`.

Not recorded yet: a before/after database dump. It needs a running stack with a connected GitHub account (see Next steps).

## Protection

- **Mechanism:** AES-256-GCM through Node `crypto`, a random 12-byte IV per encryption, a 16-byte authentication tag. The key id is bound as additional authenticated data, so changing it also fails the tag check.
- **Where:** [token-cipher.ts](../../apps/server/src/crypto/token-cipher.ts) (`encrypt`, `decrypt`), called from [connections.service.ts](../../apps/server/src/connections/connections.service.ts) and [connection-tokens.service.ts](../../apps/server/src/connections/connection-tokens.service.ts).
- **Blob:** `[kidLen:1][kid][iv:12][ciphertext][tag:16]`. The schema comment in [service-connection.ts](../../apps/server/src/db/schema/service-connection.ts) states tokens are never stored in plaintext.
- **Key:** read from `TOKEN_ENCRYPTION_KEYS` (`id:<32-byte base64>`, comma-separated). It is never in the source, the repository or the database. `.env.example` has no value and says to generate one with `openssl rand -base64 32`. The server does not start without a valid keyring.
- **Logs:** pino redacts `authorization`, `cookie`, `set-cookie` and the `SECRET_FIELDS` list ([logger.ts](../../apps/server/src/config/logger.ts)). OAuth callback query strings are dropped from request logs.

## Verification

- The evaluator can run `refuses a one-byte change at every position` and see every mutation refused.
- Every refusal raises the same `TokenCipherError`, so the error does not reveal which check failed.

## Limits

- **Not demonstrated:** the before/after dump, and a search of a full run's logs for a token value.
- **Rotation is manual and has no command.** `reencrypt()` and `isCurrent()` are tested, but no CLI or job calls them. Old blobs stay on the old key until the user reconnects, since token refresh is M3 (#50). A comment in the cipher mentions a `crypto:reencrypt` command that does not exist; it must be fixed or removed before the defense.
- **Key compromise:** anyone with the key and a database dump can decrypt. The key is only as safe as the host that runs the containers.
- **Key loss:** the stored tokens are lost and users must reconnect GitHub. There is no key escrow.
- **Visible metadata:** the provider a token belongs to and the blob length are not hidden.

## Next steps

1. Bring up the stack, connect GitHub, dump `service_connection` before and after encryption, and record both here.
2. Search one full workflow run's logs for the token value; expect no match.
3. Fix or remove the `crypto:reencrypt` comment, and state that rotation is manual.
