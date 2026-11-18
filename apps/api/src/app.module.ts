import { randomUUID } from 'node:crypto';
import { SupportModule } from './modules/support/support.module.js';
import { Module } from '@nestjs/common';
import { APP_FILTER, APP_PIPE } from '@nestjs/core';
import { ZodValidationPipe } from 'nestjs-zod';
import { LoggerModule } from 'nestjs-pino';
import { AppConfig, ConfigModule } from './platform/config/config.module.js';
import { DatabaseModule } from './platform/database/database.module.js';
import { HealthController } from './platform/http/health.controller.js';
import { ProblemDetailsFilter } from './platform/http/problem-details.filter.js';
import { PlatformModule } from './platform/platform.module.js';
import { IdentityModule } from './modules/identity/identity.module.js';
import { AdminModule } from './modules/admin/admin.module.js';
import { CatalogModule } from './modules/catalog/catalog.module.js';
import { LogisticsModule } from './modules/logistics/logistics.module.js';
import { ShippingModule } from './modules/logistics/shipping.module.js';
import { ComplianceModule } from './modules/compliance/compliance.module.js';
import { GrowthModule } from './modules/growth/growth.module.js';
import { MediaModule } from './modules/media/media.module.js';
import { MessagingModule } from './modules/messaging/messaging.module.js';
import { NotificationsModule } from './modules/notifications/notifications.module.js';
import { OrdersModule } from './modules/orders/orders.module.js';
import { PaymentsModule } from './modules/payments/payments.module.js';
import { TrustSafetyModule } from './modules/trust-safety/trust-safety.module.js';

const QUIET_PATHS = new Set(['/healthz', '/readyz']);

/** Infrastructure shared by the HTTP API and the worker. */
export const INFRA_MODULES = [
  ConfigModule,
  LoggerModule.forRootAsync({
    inject: [AppConfig],
    useFactory: (config: AppConfig) => ({
      pinoHttp: {
        level: config.env.LOG_LEVEL,
        genReqId: (req) => (req.headers['x-request-id'] as string | undefined) ?? randomUUID(),
        redact: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
        autoLogging: { ignore: (req) => QUIET_PATHS.has(req.url ?? '') },
        ...(config.env.NODE_ENV === 'development'
          ? { transport: { target: 'pino-pretty', options: { singleLine: true } } }
          : {}),
      },
    }),
  }),
  DatabaseModule,
  PlatformModule,
];

/** Bounded contexts (modular monolith). Each owns its tables and talks to others via services or the outbox. */
export const DOMAIN_MODULES = [
  IdentityModule,
  MediaModule,
  TrustSafetyModule,
  CatalogModule,
  LogisticsModule,
  OrdersModule,
  PaymentsModule,
  ShippingModule,
  MessagingModule,
  NotificationsModule,
  ComplianceModule,
  SupportModule,
  GrowthModule,
  AdminModule,
];

@Module({
  imports: [...INFRA_MODULES, ...DOMAIN_MODULES],
  controllers: [HealthController],
  providers: [
    { provide: APP_FILTER, useClass: ProblemDetailsFilter },
    { provide: APP_PIPE, useClass: ZodValidationPipe },
  ],
})
export class AppModule {}
