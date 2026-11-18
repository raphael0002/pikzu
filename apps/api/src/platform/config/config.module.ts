import { Global, Module } from '@nestjs/common';
import { loadEnv, type Env } from './env.js';

/** Typed, validated configuration. Inject `AppConfig` and read `config.env.X`. */
export class AppConfig {
  constructor(readonly env: Env) {}

  get isProduction(): boolean {
    return this.env.NODE_ENV === 'production';
  }
}

@Global()
@Module({
  providers: [{ provide: AppConfig, useFactory: () => new AppConfig(loadEnv()) }],
  exports: [AppConfig],
})
export class ConfigModule {}
