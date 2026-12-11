import { JwtService } from '@nestjs/jwt';
import { describe, expect, it } from 'vitest';
import type { Database } from '../db/db.module';
import { ProblemException } from '../openapi/problem.schemas';
import { SessionService } from './session.service';

describe('SessionService', () => {
  it('hashes its dummy at startup so an unknown email is refused, not a 500', async () => {
    const noRow = {
      select: () => ({ from: () => ({ where: async () => [] }) }),
    } as unknown as Database;
    const service = new SessionService(noRow, new JwtService());

    await service.onModuleInit();
    const result = service.login('nobody@example.org', 'whatever');

    await expect(result).rejects.toBeInstanceOf(ProblemException);
    await expect(result).rejects.toMatchObject({
      problemType: 'invalid-credentials',
    });
  });
});
