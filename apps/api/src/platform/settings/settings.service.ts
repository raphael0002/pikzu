import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { Prisma, PrismaClient } from '@pikzu/db';

/** Every switch an admin controls, with its default when never set. */
export const SETTING_DEFAULTS = {
  'payments.esewa': true,
  'payments.khalti': true,
  'payments.connectips': true,
  'payments.cod': true,
  signups: true,
  selling: true,
  offers: true,
  promos: true,
  boosts: true,
  /** Shown as a banner across web and app when not empty (maintenance, holidays). */
  notice: '',
};

export type SettingKey = keyof typeof SETTING_DEFAULTS;
export type Settings = { [K in SettingKey]: (typeof SETTING_DEFAULTS)[K] extends boolean ? boolean : string };
export type Toggle = { [K in SettingKey]: Settings[K] extends boolean ? K : never }[SettingKey];

const CACHE_MS = 10_000;

/** What buyers and sellers read when a service is paused. */
const PAUSED: Record<Toggle, string> = {
  'payments.esewa': 'eSewa payments are paused right now. Try another way to pay.',
  'payments.khalti': 'Khalti payments are paused right now. Try another way to pay.',
  'payments.connectips': 'connectIPS payments are paused right now. Try another way to pay.',
  'payments.cod': 'Cash on delivery is paused right now. Pay with a wallet instead.',
  signups: 'New sign-ups are paused for a short while. Please try again later.',
  selling: 'Listing new items is paused for a short while. Please try again later.',
  offers: 'Offers are paused right now. You can still buy at the listed price.',
  promos: 'Promo codes are paused right now.',
  boosts: 'Boosts are paused right now.',
};

/**
 * Platform switches stored in `platform_settings`, cached for 10 s per API instance so a toggle
 * takes effect everywhere within seconds without a database read on every request.
 */
@Injectable()
export class SettingsService {
  private cache: { at: number; value: Settings } | null = null;

  constructor(private readonly db: PrismaClient) {}

  async all(): Promise<Settings> {
    if (this.cache && Date.now() - this.cache.at < CACHE_MS) return this.cache.value;
    const rows = await this.db.platformSetting.findMany();
    const value = { ...SETTING_DEFAULTS } as Settings;
    for (const row of rows) {
      if (!(row.key in SETTING_DEFAULTS)) continue;
      const key = row.key as SettingKey;
      if (typeof row.value === typeof SETTING_DEFAULTS[key])
        (value as Record<string, unknown>)[key] = row.value;
    }
    this.cache = { at: Date.now(), value };
    return value;
  }

  async isOn(key: Toggle): Promise<boolean> {
    return (await this.all())[key];
  }

  /** Throws 503 SERVICE_PAUSED with a human message when the switch is off. */
  async assertOn(key: Toggle): Promise<void> {
    if (!(await this.isOn(key))) {
      throw new ServiceUnavailableException({ message: PAUSED[key], code: 'SERVICE_PAUSED' });
    }
  }

  async update(patch: Partial<Settings>, updatedBy: string): Promise<Settings> {
    const entries = Object.entries(patch).filter(([k]) => k in SETTING_DEFAULTS);
    await this.db.$transaction(
      entries.map(([key, value]) =>
        this.db.platformSetting.upsert({
          where: { key },
          create: { key, value: value as Prisma.InputJsonValue, updatedBy },
          update: { value: value as Prisma.InputJsonValue, updatedBy },
        }),
      ),
    );
    this.cache = null;
    return this.all();
  }
}
