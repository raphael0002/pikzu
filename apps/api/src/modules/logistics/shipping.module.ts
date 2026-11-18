import { Module } from '@nestjs/common';
import { OrdersModule } from '../orders/orders.module.js';
import { CodRemittanceService } from './cod-remittance.service.js';
import { CourierHttp, CourierRegistry } from './courier-registry.js';
import { ShipmentService } from './shipment.service.js';
import { ShippingController } from './shipping.controller.js';

/** Courier bookings, tracking and COD remittances (depends on orders; quotes live in LogisticsModule). */
@Module({
  imports: [OrdersModule],
  controllers: [ShippingController],
  providers: [CourierHttp, CourierRegistry, ShipmentService, CodRemittanceService],
  exports: [ShipmentService],
})
export class ShippingModule {}
