import { BullModule } from '@nestjs/bullmq';
import { Analytics } from './observability/analytics.js';
import { CloudinaryImages } from './storage/cloudinary-images.js';
import { Global, Module } from '@nestjs/common';
import { AuditService } from './audit/audit.service.js';
import { AppConfig } from './config/config.module.js';
import { FieldCipher } from './crypto/field-cipher.js';
import { Mailer, SmtpMailer } from './mail/mailer.js';
import { Outbox } from './outbox/outbox.js';
import { QUEUE } from './queue/queues.js';
import { SearchService } from './search/search.service.js';
import { SettingsService } from './settings/settings.service.js';
import { StorageService, storageProvider } from './storage/storage.service.js';

const queues = BullModule.registerQueue(...Object.values(QUEUE).map((name) => ({ name })));

/** Cross-cutting services available to every module. */
@Global()
@Module({
  imports: [
    BullModule.forRootAsync({
      inject: [AppConfig],
      useFactory: (config: AppConfig) => ({
        connection: { url: config.env.REDIS_URL, maxRetriesPerRequest: null },
        prefix: 'bull',
        defaultJobOptions: {
          attempts: 5,
          backoff: { type: 'exponential', delay: 5_000 },
          removeOnComplete: 1_000,
          removeOnFail: 5_000,
        },
      }),
    }),
    queues,
  ],
  providers: [
    { provide: Mailer, useClass: SmtpMailer },
    {
      provide: FieldCipher,
      inject: [AppConfig],
      useFactory: (config: AppConfig) =>
        new FieldCipher(config.env.FIELD_ENCRYPTION_KEYS, config.env.BLIND_INDEX_KEY),
    },
    AuditService,
    Outbox,
    SearchService,
    storageProvider,
    CloudinaryImages,
    Analytics,
    SettingsService,
  ],
  exports: [
    SettingsService,
    Mailer,
    FieldCipher,
    AuditService,
    Outbox,
    SearchService,
    StorageService,
    CloudinaryImages,
    Analytics,
    queues,
  ],
})
export class PlatformModule {}
