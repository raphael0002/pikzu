import { Module } from '@nestjs/common';
import { DeliveryQuoteService } from './delivery-quote.service.js';

@Module({
  providers: [DeliveryQuoteService],
  exports: [DeliveryQuoteService],
})
export class LogisticsModule {}
