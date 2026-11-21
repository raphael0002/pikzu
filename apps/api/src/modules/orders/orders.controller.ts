import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthUser } from '../identity/decorators.js';
import { AddressService } from './address.service.js';
import { OrderService } from './order.service.js';
import {
  CancelOrderDto,
  CreateAddressDto,
  CreateOrderDto,
  ListOrdersQuery,
  QuoteOrderDto,
  UpdateAddressDto,
} from './orders.dto.js';

@ApiTags('orders')
@Controller()
export class OrdersController {
  constructor(
    private readonly addresses: AddressService,
    private readonly orders: OrderService,
  ) {}

  @Get('addresses')
  listAddresses(@CurrentUser() user: AuthUser) {
    return this.addresses.list(user);
  }

  @Post('addresses')
  createAddress(@CurrentUser() user: AuthUser, @Body() dto: CreateAddressDto) {
    return this.addresses.create(user, dto);
  }

  @Patch('addresses/:id')
  updateAddress(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAddressDto,
  ) {
    return this.addresses.update(user, id, dto);
  }

  @Delete('addresses/:id')
  @HttpCode(204)
  removeAddress(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.addresses.remove(user, id);
  }

  @Post('orders/quote')
  @HttpCode(200)
  quote(@CurrentUser() user: AuthUser, @Body() dto: QuoteOrderDto) {
    return this.orders.quote(user, dto);
  }

  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'Unique per checkout attempt; retries reuse it',
  })
  @Post('orders')
  create(
    @CurrentUser() user: AuthUser,
    @Headers('idempotency-key') key: string | undefined,
    @Body() dto: CreateOrderDto,
  ) {
    return this.orders.create(user, key, dto);
  }

  /** The buyer's unpaid wallet checkouts ("Finish paying"); not listed as orders. */
  @Get('orders/unpaid')
  unpaid(@CurrentUser() user: AuthUser) {
    return this.orders.list(user, 'buyer', true);
  }

  @Get('orders')
  list(@CurrentUser() user: AuthUser, @Query() query: ListOrdersQuery) {
    return this.orders.list(user, query.role);
  }

  @Get('orders/:id')
  view(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.view(id, user);
  }

  @Post('orders/:id/cancel')
  @HttpCode(200)
  cancel(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelOrderDto) {
    return this.orders.cancel(user, id, dto.reason);
  }

  @Post('orders/:id/confirm-receipt')
  @HttpCode(200)
  confirmReceipt(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.confirmReceipt(user, id);
  }
}
