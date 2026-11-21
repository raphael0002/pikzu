import { Body, Controller, Get, Ip, Patch } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { AuditService } from '../../platform/audit/audit.service.js';
import { SettingsService } from '../../platform/settings/settings.service.js';
import { CurrentUser, Public, Roles, type AuthUser } from '../identity/decorators.js';
import { PaymentGateways } from './gateways.js';

class SettingsPatchDto extends createZodDto(
  z
    .object({
      'payments.esewa': z.boolean(),
      'payments.khalti': z.boolean(),
      'payments.connectips': z.boolean(),
      'payments.cod': z.boolean(),
      signups: z.boolean(),
      selling: z.boolean(),
      offers: z.boolean(),
      promos: z.boolean(),
      boosts: z.boolean(),
      notice: z.string().trim().max(200),
    })
    .partial(),
) {}

/**
 * Public app config (what is switched on right now) and the admin switches behind it. Web and
 * Android hide paused services; the API refuses them anyway (SERVICE_PAUSED).
 */
@ApiTags('config')
@Controller()
export class SettingsController {
  constructor(
    private readonly settings: SettingsService,
    private readonly gateways: PaymentGateways,
    private readonly audit: AuditService,
  ) {}

  @Public()
  @Get('config')
  async config() {
    const s = await this.settings.all();
    const wallet = (g: 'esewa' | 'khalti' | 'connectips') =>
      s[`payments.${g}`] && this.gateways.isConfigured(g);
    return {
      payments: {
        esewa: wallet('esewa'),
        khalti: wallet('khalti'),
        connectips: wallet('connectips'),
        cod: s['payments.cod'],
      },
      signups: s.signups,
      selling: s.selling,
      offers: s.offers,
      promos: s.promos,
      boosts: s.boosts,
      notice: s.notice || null,
    };
  }

  @Roles('admin')
  @Get('admin/settings')
  async adminSettings() {
    return {
      settings: await this.settings.all(),
      // Wallets also need credentials: a switched-on wallet without them stays hidden.
      configured: {
        esewa: this.gateways.isConfigured('esewa'),
        khalti: this.gateways.isConfigured('khalti'),
        connectips: this.gateways.isConfigured('connectips'),
      },
    };
  }

  @Roles('admin')
  @Patch('admin/settings')
  async update(@CurrentUser() staff: AuthUser, @Body() dto: SettingsPatchDto, @Ip() ip: string) {
    const settings = await this.settings.update(dto, staff.id);
    await this.audit.record({
      actorUserId: staff.id,
      action: 'settings.update',
      targetType: 'platform',
      targetId: 'settings',
      metadata: { ...dto },
      ip,
    });
    return { settings };
  }
}
