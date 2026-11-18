import { Module } from '@nestjs/common';
import { CatalogProcessor, CatalogScheduler } from './modules/catalog/catalog.processor.js';
import { DOMAIN_MODULES, INFRA_MODULES } from './app.module.js';
import { ShippingProcessor, ShippingScheduler } from './modules/logistics/shipping.processor.js';
import { MediaProcessor, MediaScheduler } from './modules/media/media.processor.js';
import { OrdersProcessor, OrdersScheduler } from './modules/orders/orders.processor.js';
import { PaymentsProcessor, PaymentsScheduler } from './modules/payments/payments.processor.js';
import { OutboxRelay } from './platform/outbox/outbox.relay.js';

/**
 * Background worker: video transcoding, payment reconciliation, courier sync,
 * release sweeper and outbox notifications. Scales independently of the API.
 */
@Module({
  imports: [...INFRA_MODULES, ...DOMAIN_MODULES],
  providers: [
    OutboxRelay,
    MediaProcessor,
    MediaScheduler,
    OrdersProcessor,
    OrdersScheduler,
    PaymentsProcessor,
    PaymentsScheduler,
    ShippingProcessor,
    ShippingScheduler,
    CatalogProcessor,
    CatalogScheduler,
  ],
})
export class WorkerModule {}
