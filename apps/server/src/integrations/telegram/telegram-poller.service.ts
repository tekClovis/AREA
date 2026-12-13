import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { and, eq, gt, ne, sql } from 'drizzle-orm';
import type { PgBoss } from 'pg-boss';
import { hashToken } from '../../auth/confirmation-token';
import { PG_BOSS } from '../../boss/boss.constants';
import { safeError } from '../../config/safe-error';
import { DRIZZLE_DB } from '../../db/db.constants';
import type { Database } from '../../db/db.module';
import {
  serviceConnection,
  servicePoller,
  telegramLinkCode,
} from '../../db/schema';
import { telegramProvider } from './telegram.provider';

export const TELEGRAM_POLL_QUEUE = 'telegram.poll';
export const TELEGRAM_POLL_CRON = '* * * * *';

const DEFAULT_API_BASE = 'https://api.telegram.org';
const DEFAULT_LONG_POLL_SECONDS = 25;
const REQUEST_TIMEOUT_BUFFER_MS = 10_000;

type TelegramUpdate = {
  update_id: number;
  message?: {
    message_id: number;
    chat: { id: number; type: string };
    from?: { language_code?: string };
    text?: string;
  };
};

type TelegramApiResponse<T> =
  | { ok: true; result: T }
  | { ok: false; error_code?: number; description?: string };

const START_COMMAND = /^\/start(?:@\S+)?\s+(\S+)/;

function linkReply(languageCode: string | undefined): string {
  return languageCode?.toLowerCase().startsWith('fr')
    ? 'Votre compte AREA est maintenant lié à ce chat Telegram.'
    : 'Your AREA account is now linked to this Telegram chat.';
}

function alreadyLinkedReply(languageCode: string | undefined): string {
  return languageCode?.toLowerCase().startsWith('fr')
    ? 'Ce chat Telegram est déjà lié à un autre compte AREA.'
    : 'This Telegram chat is already linked to another AREA account.';
}

@Injectable()
export class TelegramPollerService implements OnApplicationBootstrap {
  private readonly logger = new Logger(TelegramPollerService.name);
  private readonly apiBase: string;
  private readonly longPollSeconds: number;

  constructor(
    @Inject(PG_BOSS) private readonly boss: PgBoss,
    @Inject(DRIZZLE_DB) private readonly db: Database,
    private readonly config: ConfigService,
  ) {
    this.apiBase = (
      config.get<string>('TELEGRAM_API_BASE') ?? DEFAULT_API_BASE
    ).replace(/\/+$/, '');
    const rawTimeout = Number(config.get<string>('TELEGRAM_POLL_TIMEOUT'));
    this.longPollSeconds =
      Number.isInteger(rawTimeout) && rawTimeout >= 0
        ? rawTimeout
        : DEFAULT_LONG_POLL_SECONDS;
  }

  async onApplicationBootstrap(): Promise<void> {
    // Exclusive policy: concurrent getUpdates calls to Telegram receive 409 Conflict.
    await this.boss.createQueue(TELEGRAM_POLL_QUEUE, {
      policy: 'exclusive',
    });
    await this.boss.schedule(
      TELEGRAM_POLL_QUEUE,
      TELEGRAM_POLL_CRON,
      {},
      { singletonKey: telegramProvider.id },
    );
    await this.boss.work(TELEGRAM_POLL_QUEUE, async () => {
      try {
        await this.poll();
      } catch (err) {
        this.logger.warn(safeError(err), 'Telegram poll failed');
        throw err;
      }
    });
  }

  async poll(): Promise<void> {
    const token = this.config.get<string>('TELEGRAM_BOT_TOKEN');
    if (!token) {
      this.logger.debug('TELEGRAM_BOT_TOKEN is not set; skipping poll');
      return;
    }

    const [pollerRow] = await this.db
      .select({ cursor: servicePoller.cursor })
      .from(servicePoller)
      .where(eq(servicePoller.provider, telegramProvider.id))
      .limit(1);

    const offset =
      typeof pollerRow?.cursor?.offset === 'number'
        ? pollerRow.cursor.offset
        : undefined;

    const updates = await this.getUpdates(token, offset);
    if (updates.length === 0) return;

    const nextOffset = Math.max(...updates.map((u) => u.update_id)) + 1;
    const replies: Array<{ chatId: number; text: string }> = [];

    await this.db.transaction(async (tx) => {
      for (const update of updates) {
        const message = update.message;
        const text = message?.text?.trim();
        if (!message || !text) continue;

        const match = START_COMMAND.exec(text);
        if (!match) continue;

        const codeHash = hashToken(match[1]!);
        const [claimed] = await tx
          .delete(telegramLinkCode)
          .where(
            and(
              eq(telegramLinkCode.codeHash, codeHash),
              gt(telegramLinkCode.expiresAt, sql`now()`),
            ),
          )
          .returning({ userId: telegramLinkCode.userId });

        if (!claimed) continue;

        const chatId = String(message.chat.id);
        const [otherUser] = await tx
          .select({ id: serviceConnection.id })
          .from(serviceConnection)
          .where(
            and(
              eq(serviceConnection.provider, telegramProvider.id),
              eq(serviceConnection.externalAccountId, chatId),
              ne(serviceConnection.userId, claimed.userId),
            ),
          )
          .limit(1);

        if (otherUser) {
          replies.push({
            chatId: message.chat.id,
            text: alreadyLinkedReply(message.from?.language_code),
          });
          continue;
        }

        await tx
          .insert(serviceConnection)
          .values({
            userId: claimed.userId,
            provider: telegramProvider.id,
            externalAccountId: chatId,
            accessTokenEnc: null,
            refreshTokenEnc: null,
            accessExpiresAt: null,
            needsReauth: false,
          })
          .onConflictDoUpdate({
            target: [serviceConnection.userId, serviceConnection.provider],
            set: {
              externalAccountId: chatId,
              accessTokenEnc: null,
              refreshTokenEnc: null,
              accessExpiresAt: null,
              needsReauth: false,
              updatedAt: sql`now()`,
            },
          });

        replies.push({
          chatId: message.chat.id,
          text: linkReply(message.from?.language_code),
        });
      }

      await tx
        .insert(servicePoller)
        .values({
          provider: telegramProvider.id,
          cursor: { offset: nextOffset },
        })
        .onConflictDoUpdate({
          target: servicePoller.provider,
          set: {
            cursor: { offset: nextOffset },
            updatedAt: sql`now()`,
          },
        });
    });

    // Best-effort confirmation after commit so a send failure never rolls back the link.
    for (const reply of replies) {
      await this.sendMessage(token, reply.chatId, reply.text).catch((err) => {
        this.logger.warn(
          safeError(err),
          'Failed to send Telegram link confirmation',
        );
      });
    }
  }

  private async getUpdates(
    token: string,
    offset: number | undefined,
  ): Promise<TelegramUpdate[]> {
    const url = new URL(`${this.apiBase}/bot${token}/getUpdates`);
    url.searchParams.set('timeout', String(this.longPollSeconds));
    if (offset !== undefined) {
      url.searchParams.set('offset', String(offset));
    }

    let res: Response;
    try {
      res = await fetch(url, {
        method: 'GET',
        redirect: 'error',
        signal: AbortSignal.timeout(
          this.longPollSeconds * 1000 + REQUEST_TIMEOUT_BUFFER_MS,
        ),
      });
    } catch {
      throw new Error('Telegram getUpdates request failed');
    }

    if (!res.ok) {
      throw new Error(`Telegram getUpdates HTTP ${res.status}`);
    }

    const body = (await res.json()) as TelegramApiResponse<TelegramUpdate[]>;
    if (!body.ok) {
      throw new Error(
        `Telegram getUpdates failed: ${body.error_code ?? 'unknown'}`,
      );
    }
    return body.result;
  }

  private async sendMessage(
    token: string,
    chatId: number,
    text: string,
  ): Promise<void> {
    let res: Response;
    try {
      res = await fetch(`${this.apiBase}/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text }),
        redirect: 'error',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_BUFFER_MS),
      });
    } catch {
      throw new Error('Telegram sendMessage request failed');
    }
    if (!res.ok) {
      throw new Error(`Telegram sendMessage HTTP ${res.status}`);
    }
  }
}
