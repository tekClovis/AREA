import { createParamDecorator, type ExecutionContext } from '@nestjs/common';

export type AuthUser = { id: string };

// What JwtAuthGuard attaches to the request it lets through.
export type AuthRequest = {
  headers: { authorization?: string };
  user?: AuthUser;
};

// Only on protected routes: the guard has set req.user before the handler runs.
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthUser =>
    context.switchToHttp().getRequest<AuthRequest>().user!,
);
