import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { UserRole } from '@pikzu/contracts';
import type { FastifyRequest } from 'fastify';
import { AuthService } from './auth.service.js';
import { ALLOW_PENDING_DELETION, IS_PUBLIC, REQUIRED_ROLES } from './decorators.js';

/**
 * Global guard. Secure by default: every route needs a session unless marked @Public().
 * `admin` satisfies any role requirement.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly authService: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    const request = context.switchToHttp().getRequest<FastifyRequest>();

    if (request.headers.cookie || request.headers.authorization) {
      request.auth = (await this.authService.resolve(request.headers)) ?? undefined;
    }
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;
    if (!request.auth) throw new UnauthorizedException();

    // An account waiting for deletion can only see its profile and reactivate.
    if (
      request.auth.user.deletionRequestedAt &&
      !this.reflector.getAllAndOverride<boolean>(ALLOW_PENDING_DELETION, targets)
    ) {
      throw new ForbiddenException({
        message: 'This account is scheduled for deletion. Reactivate it to continue.',
        code: 'ACCOUNT_PENDING_DELETION',
      });
    }
    const required = this.reflector.getAllAndOverride<UserRole[] | undefined>(REQUIRED_ROLES, targets);
    const roles = request.auth.user.roles;
    if (required?.length && !roles.includes('admin') && !required.some((r) => roles.includes(r))) {
      throw new ForbiddenException();
    }
    return true;
  }
}
