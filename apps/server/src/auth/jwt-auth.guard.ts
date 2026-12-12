import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JsonWebTokenError, JwtService } from '@nestjs/jwt';
import { ProblemException } from '../openapi/problem.schemas';
import type { AuthRequest } from './current-user.decorator';
import { IS_PUBLIC_KEY } from './public.decorator';

// RFC 6750: one space, then the token; the scheme name is case-insensitive.
const BEARER = /^bearer ([^\s]+)$/i;

// Global (APP_GUARD): every route needs a valid access token unless marked @Public(),
// so a forgotten marker fails closed.
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<AuthRequest>();
    const token = BEARER.exec(req.headers.authorization ?? '')?.[1];
    if (!token) throw new ProblemException('unauthorized');

    // verifyOptions pin HS256 (auth.module.ts), so `alg: none` and other algorithms fail here.
    const payload = await this.jwt
      .verifyAsync<{ sub?: unknown }>(token)
      .catch((error: unknown) => {
        // Only a bad token is the caller's fault; anything else (e.g. config) must surface as a 500.
        if (error instanceof JsonWebTokenError) return undefined;
        throw error;
      });
    if (typeof payload?.sub !== 'string') {
      throw new ProblemException('unauthorized');
    }
    req.user = { id: payload.sub };
    return true;
  }
}
