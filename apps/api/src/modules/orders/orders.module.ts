import { PromoController, PromoService } from './promo.service.js';
import { Module } from '@nestjs/common';
import { LogisticsModule } from '../logistics/logistics.module.js';
import { AddressService } from './address.service.js';
import { LedgerService } from './ledger.service.js';
import { OrderStateService } from './order-state.service.js';
import { OrderSweeper } from './order-sweeper.js';
import { OrderService } from './order.service.js';
import { OrdersController } from './orders.controller.js';

@Module({
  imports: [LogisticsModule],
  controllers: [OrdersController, PromoController],
  providers: [PromoService, AddressService, LedgerService, OrderStateService, OrderService, OrderSweeper],
  exports: [LedgerService, OrderStateService, OrderService, OrderSweeper, AddressService],
})
export class OrdersModule {}
