import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import { NcmAdapter, PathaoAdapter, type CourierAdapter, type FetchLike } from '@pikzu/couriers';

import { AppConfig } from '../../platform/config/config.module.js';

/** Outbound HTTP for couriers (overridden in tests). */
@Injectable()
export class CourierHttp {
  fetch: FetchLike = (url, init) => fetch(url, init);
}

/** Builds the adapters that have credentials. Unconfigured couriers are booked manually. */
@Injectable()
export class CourierRegistry {
  private readonly adapters = new Map<string, CourierAdapter>();

  constructor(config: AppConfig, http: CourierHttp) {
    const env = config.env;
    const fetchImpl: FetchLike = (url, init) => http.fetch(url, init);
    if (env.NCM_API_TOKEN && env.NCM_WEBHOOK_SECRET) {
      this.adapters.set(
        'ncm',
        new NcmAdapter(
          {
            baseUrl: env.NCM_BASE_URL,
            apiToken: env.NCM_API_TOKEN,
            pickupBranch: env.NCM_PICKUP_BRANCH,
            webhookSecret: env.NCM_WEBHOOK_SECRET,
          },
          fetchImpl,
        ),
      );
    }
    if (
      env.PATHAO_CLIENT_ID &&
      env.PATHAO_CLIENT_SECRET &&
      env.PATHAO_USERNAME &&
      env.PATHAO_PASSWORD &&
      env.PATHAO_STORE_ID &&
      env.PATHAO_WEBHOOK_SECRET
    ) {
      this.adapters.set(
        'pathao',
        new PathaoAdapter(
          {
            baseUrl: env.PATHAO_BASE_URL,
            clientId: env.PATHAO_CLIENT_ID,
            clientSecret: env.PATHAO_CLIENT_SECRET,
            username: env.PATHAO_USERNAME,
            password: env.PATHAO_PASSWORD,
            storeId: env.PATHAO_STORE_ID,
            webhookSecret: env.PATHAO_WEBHOOK_SECRET,
          },
          fetchImpl,
        ),
      );
    }
  }

  /** Codes of couriers booked through their API (the rest are booked by hand). */
  connected(): string[] {
    return [...this.adapters.keys()];
  }

  find(courier: string): CourierAdapter | undefined {
    return this.adapters.get(courier);
  }

  get(courier: string): CourierAdapter {
    const adapter = this.adapters.get(courier);
    if (!adapter) {
      throw new UnprocessableEntityException({
        message: `${courier} booking is not connected; ops will book this pickup manually`,
        code: 'COURIER_UNAVAILABLE',
      });
    }
    return adapter;
  }
}
