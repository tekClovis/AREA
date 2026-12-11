import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService, TokenExpiredError } from '@nestjs/jwt';
import { describe, expect, it, vi } from 'vitest';
import { ProblemException } from '../openapi/problem.schemas';
import { JwtAuthGuard } from './jwt-auth.guard';

describe('JwtAuthGuard', () => {
  const guardRejecting = (error: Error) => {
    const reflector = new Reflector();
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
    const jwt = new JwtService();
    vi.spyOn(jwt, 'verifyAsync').mockRejectedValue(error);
    return new JwtAuthGuard(reflector, jwt);
  };

  const context = {
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({
      getRequest: () => ({ headers: { authorization: 'Bearer x' } }),
    }),
  } as unknown as ExecutionContext;

  it('lets a non-JWT failure through instead of turning it into a 401', async () => {
    const boom = new Error('boom');

    await expect(guardRejecting(boom).canActivate(context)).rejects.toBe(boom);
  });

  it('turns a JWT failure into 401 unauthorized', async () => {
    const expired = new TokenExpiredError('jwt expired', new Date());

    const result = guardRejecting(expired).canActivate(context);

    await expect(result).rejects.toBeInstanceOf(ProblemException);
    await expect(result).rejects.toMatchObject({ problemType: 'unauthorized' });
  });
});
