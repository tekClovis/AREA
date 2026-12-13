import { Inject, Injectable } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import { createToken } from '../../auth/confirmation-token';
import { DRIZZLE_DB } from '../../db/db.constants';
import type { Database } from '../../db/db.module';
import { serviceConnection, telegramLinkCode } from '../../db/schema';
import { ProblemException } from '../../openapi/problem.schemas';
import { telegramProvider } from './telegram.provider';

export const TELEGRAM_LINK_CODE_TTL_SECONDS = 10 * 60;

@Injectable()
export class TelegramLinkService {
  constructor(@Inject(DRIZZLE_DB) private readonly db: Database) {}

  async createCode(
    userId: string,
  ): Promise<{ code: string; expiresAt: string }> {
    const [existing] = await this.db
      .select({ id: serviceConnection.id })
      .from(serviceConnection)
      .where(
        and(
          eq(serviceConnection.userId, userId),
          eq(serviceConnection.provider, telegramProvider.id),
        ),
      )
      .limit(1);
    if (existing) {
      throw new ProblemException('already-connected');
    }

    const { token: code, hash: codeHash } = createToken();
    const [row] = await this.db
      .insert(telegramLinkCode)
      .values({
        codeHash,
        userId,
        expiresAt: sql`now() + ${TELEGRAM_LINK_CODE_TTL_SECONDS} * interval '1 second'`,
      })
      .onConflictDoUpdate({
        target: telegramLinkCode.userId,
        set: {
          codeHash,
          expiresAt: sql`now() + ${TELEGRAM_LINK_CODE_TTL_SECONDS} * interval '1 second'`,
        },
      })
      .returning({ expiresAt: telegramLinkCode.expiresAt });

    return {
      code,
      expiresAt: row!.expiresAt.toISOString(),
    };
  }
}
