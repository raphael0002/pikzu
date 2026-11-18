import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthGuard } from './auth.guard.js';
import { AuthService } from './auth.service.js';
import { AccountDeletion } from './account-deletion.service.js';
import { MeController } from './me.controller.js';

@Global()
@Module({
  controllers: [MeController],
  providers: [AuthService, AccountDeletion, { provide: APP_GUARD, useClass: AuthGuard }],
  exports: [AuthService, AccountDeletion],
})
export class IdentityModule {}
