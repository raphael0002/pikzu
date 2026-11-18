import {
  SetMetadata,
  UnauthorizedException,
  createParamDecorator,
  type ExecutionContext,
} from '@nestjs/common';
import type { UserRole } from '@pikzu/contracts';
import type { FastifyRequest } from 'fastify';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  emailVerified: boolean;
  image: string | null;
  roles: UserRole[];
  /** Set while the account waits to be deleted: only reactivation and the profile work. */
  deletionRequestedAt?: Date | null;
}

export interface AuthContext {
  user: AuthUser;
  sessionId: string;
}

declare module 'fastify' {
  interface FastifyRequest {
    auth?: AuthContext;
  }
}

export const IS_PUBLIC = 'pikzu:public';
export const REQUIRED_ROLES = 'pikzu:roles';

/** Route needs no session (a session is still attached when present). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Route needs any of these roles. Implies authentication. */
export const Roles = (...roles: UserRole[]) => SetMetadata(REQUIRED_ROLES, roles);

/** The signed-in user. Only valid on authenticated routes. */
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  const auth = ctx.switchToHttp().getRequest<FastifyRequest>().auth;
  if (!auth) throw new UnauthorizedException();
  return auth.user;
});

/** The signed-in user if any (for public routes that personalise). */
export const OptionalUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): AuthUser | undefined =>
    ctx.switchToHttp().getRequest<FastifyRequest>().auth?.user,
);

export const ALLOW_PENDING_DELETION = 'allowPendingDeletion';
/** Routes an account waiting for deletion can still use (profile, reactivate). */
export const AllowPendingDeletion = () => SetMetadata(ALLOW_PENDING_DELETION, true);
