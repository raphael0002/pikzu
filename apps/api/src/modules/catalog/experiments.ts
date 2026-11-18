import { createHash } from 'node:crypto';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Injectable,
  NotFoundException,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PrismaClient } from '@pikzu/db';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { OptionalUser, Public, Roles, type AuthUser } from '../identity/decorators.js';

export interface Arm {
  name: string;
  weight: number;
}

/** Stable, weighted assignment: the same viewer always lands in the same arm of an experiment. */
export function assignArm(experiment: string, viewerKey: string, arms: Arm[]): string {
  const total = arms.reduce((s, a) => s + Math.max(0, a.weight), 0);
  if (total <= 0) return arms[0]?.name ?? 'control';
  const bucket = createHash('sha256').update(`${experiment}:${viewerKey}`).digest().readUInt32BE(0) / 2 ** 32;
  let edge = 0;
  for (const arm of arms) {
    edge += Math.max(0, arm.weight) / total;
    if (bucket < edge) return arm.name;
  }
  return arms[arms.length - 1]!.name;
}

/** The feed experiment and the freshness weight of each of its arms (unknown arms = control). */
export const FEED_EXPERIMENT = 'feed_freshness';
export const FRESHNESS_BY_ARM: Record<string, number> = { control: 1, fresh: 1.6 };

const armSchema = z.object({
  name: z.string().regex(/^[a-z0-9_]{1,30}$/),
  weight: z.number().int().min(0).max(100),
});
class ExperimentDto extends createZodDto(
  z.object({
    key: z.string().regex(/^[a-z0-9_]{3,40}$/),
    description: z.string().trim().max(200).default(''),
    arms: z.array(armSchema).min(2).max(5),
  }),
) {}
class ExperimentStateDto extends createZodDto(z.object({ active: z.boolean() })) {}

/**
 * A/B tests: experiments with weighted arms, stable per-viewer assignment, the arm stamped on
 * every feed event ("key:arm"), and per-arm results: completion rate as the metric, skip rate
 * as the guardrail.
 */
@Injectable()
export class ExperimentService {
  constructor(private readonly db: PrismaClient) {}

  /** The viewer's arm in every running experiment, e.g. { feed_freshness: "fresh" }. */
  async assignments(viewerKey: string): Promise<Record<string, string>> {
    const running = await this.db.experiment.findMany({ where: { active: true } });
    return Object.fromEntries(
      running.map((e) => [e.key, assignArm(e.key, viewerKey, e.arms as unknown as Arm[])]),
    );
  }

  list() {
    return this.db.experiment.findMany({ orderBy: { createdAt: 'desc' } });
  }

  create(dto: ExperimentDto) {
    return this.db.experiment.create({
      data: { key: dto.key, description: dto.description, arms: dto.arms, active: true },
    });
  }

  async setActive(key: string, active: boolean) {
    const { count } = await this.db.experiment.updateMany({ where: { key }, data: { active } });
    if (!count) throw new NotFoundException();
  }

  /** Per arm: impressions, views, completes, skips, completion rate and skip rate. */
  async results(key: string) {
    const rows = await this.db.$queryRaw<{ arm: string; event: string; n: number }[]>`
      SELECT split_part(variant, ':', 2) AS arm, event, count(*)::int AS n
      FROM feed_events WHERE split_part(variant, ':', 1) = ${key}
      GROUP BY 1, 2`;
    const arms = new Map<string, Record<string, number>>();
    for (const r of rows) arms.set(r.arm, { ...(arms.get(r.arm) ?? {}), [r.event]: r.n });
    return [...arms.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([arm, c]) => {
        const watched = (c.view ?? 0) + (c.complete ?? 0) + (c.skip ?? 0);
        return {
          arm,
          impressions: c.impression ?? 0,
          views: c.view ?? 0,
          completes: c.complete ?? 0,
          skips: c.skip ?? 0,
          completionRate: watched ? (c.complete ?? 0) / watched : 0,
          skipRate: watched ? (c.skip ?? 0) / watched : 0,
        };
      });
  }
}

@ApiTags('experiments')
@Controller()
export class ExperimentController {
  constructor(private readonly experiments: ExperimentService) {}

  /** The app reads its arms here to switch client-side variants. */
  @Public()
  @Get('experiments')
  mine(@OptionalUser() viewer?: AuthUser) {
    return viewer ? this.experiments.assignments(viewer.id) : {};
  }

  @Roles('admin')
  @Get('admin/experiments')
  list() {
    return this.experiments.list();
  }

  @Roles('admin')
  @Post('admin/experiments')
  create(@Body() dto: ExperimentDto) {
    return this.experiments.create(dto);
  }

  @Roles('admin')
  @Patch('admin/experiments/:key')
  @HttpCode(204)
  setActive(@Param('key') key: string, @Body() dto: ExperimentStateDto) {
    return this.experiments.setActive(key, dto.active);
  }

  @Roles('admin')
  @Get('admin/experiments/:key/results')
  results(@Param('key') key: string) {
    return this.experiments.results(key);
  }
}
