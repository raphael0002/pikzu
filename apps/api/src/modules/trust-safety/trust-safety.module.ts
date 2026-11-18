import { Module } from '@nestjs/common';
import { OrdersModule } from '../orders/orders.module.js';
import { AdminModerationController } from './admin-moderation.controller.js';
import { BlockService } from './block.service.js';
import { DisputeService } from './dispute.service.js';
import { KycService } from './kyc.service.js';
import { ModerationService } from './moderation.service.js';
import { ReportService } from './report.service.js';
import { TrustSafetyController } from './trust-safety.controller.js';
import { TrustService } from './trust.service.js';

@Module({
  imports: [OrdersModule],
  controllers: [AdminModerationController, TrustSafetyController],
  providers: [ModerationService, DisputeService, KycService, ReportService, BlockService, TrustService],
  exports: [ModerationService, BlockService, TrustService],
})
export class TrustSafetyModule {}
