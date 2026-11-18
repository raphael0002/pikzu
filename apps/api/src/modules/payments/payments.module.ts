import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { GatewayHttp, PaymentGateways } from './gateways.js';
import { PaymentService } from './payment.service.js';
import { PaymentsController } from './payments.controller.js';
import { PayoutService } from './payout.service.js';
import { RefundService } from './refund.service.js';

@Module({
  imports: [OrdersModule, CatalogModule],
  controllers: [PaymentsController],
  providers: [GatewayHttp, PaymentGateways, PaymentService, PayoutService, RefundService],
  exports: [PaymentService, PayoutService, RefundService],
})
export class PaymentsModule {}
