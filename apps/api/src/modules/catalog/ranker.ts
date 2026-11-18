import { Injectable } from '@nestjs/common';
import { PrismaClient } from '@pikzu/db';
import { Redis } from 'ioredis';

/**
 * Learned ranking (blueprint Phase 2): logistic regression predicting "watched to the end" from
 * listing features, trained on the impression log. The feed blends its score into the
 * hand-tuned formula; with too little data nothing is stored and the formula runs alone.
 */
export interface RankerModel {
  bias: number;
  weights: number[];
  samples: number;
  trainedAt: string;
}

/** Feature order, shared by training and serving (see RANKER_FEATURES_SQL). */
export const RANKER_FEATURES = ['freshness', 'trust', 'completion', 'saves', 'boosted'] as const;
export const RANKER_KEY = 'ranker:model';
export const MIN_SAMPLES = 200;

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));

export function predict(model: Pick<RankerModel, 'bias' | 'weights'>, x: number[]): number {
  return sigmoid(model.bias + x.reduce((s, v, i) => s + v * (model.weights[i] ?? 0), 0));
}

/** Batch gradient descent with light L2; inputs are small (features already in about 0–1). */
export function fitLogistic(
  X: number[][],
  y: number[],
  { epochs = 600, rate = 1.5, l2 = 1e-3 } = {},
): Pick<RankerModel, 'bias' | 'weights'> {
  const d = X[0]?.length ?? 0;
  const w = new Array<number>(d).fill(0);
  let b = 0;
  const n = X.length;
  for (let e = 0; e < epochs; e++) {
    const gw = new Array<number>(d).fill(0);
    let gb = 0;
    for (let i = 0; i < n; i++) {
      const err = predict({ bias: b, weights: w }, X[i]!) - y[i]!;
      gb += err;
      for (let j = 0; j < d; j++) gw[j]! += err * X[i]![j]!;
    }
    b -= (rate * gb) / n;
    for (let j = 0; j < d; j++) w[j] = w[j]! - rate * (gw[j]! / n + l2 * w[j]!);
  }
  return { bias: b, weights: w };
}

@Injectable()
export class LearnedRanker {
  constructor(
    private readonly db: PrismaClient,
    private readonly redis: Redis,
  ) {}

  /**
   * One sample per impression in the last 30 days: the listing's features, and 1 if the same
   * viewer finished that clip within a day.
   */
  async train(): Promise<RankerModel | null> {
    const rows = await this.db.$queryRaw<
      {
        freshness: number;
        trust: number;
        completion: number;
        saves: number;
        boosted: number;
        label: number;
      }[]
    >`
      SELECT exp(-extract(epoch FROM (i.created_at - COALESCE(l.published_at, l.created_at))) / 259200.0)::float8 AS freshness,
             (s.trust_score / 100.0)::float8 AS trust,
             ((l.completion_count + 3)::float8 / (l.view_count + 10)) AS completion,
             (ln(1 + l.save_count) / 5.0)::float8 AS saves,
             (CASE WHEN l.boosted_until > i.created_at THEN 1 ELSE 0 END)::float8 AS boosted,
             (CASE WHEN EXISTS (
                SELECT 1 FROM feed_events c
                WHERE c.event = 'complete' AND c.listing_id = i.listing_id AND c.viewer_key = i.viewer_key
                  AND c.created_at BETWEEN i.created_at AND i.created_at + interval '1 day')
              THEN 1 ELSE 0 END)::float8 AS label
      FROM feed_events i
      JOIN listings l ON l.id = i.listing_id
      JOIN sellers s ON s.id = l.seller_id
      WHERE i.event = 'impression' AND i.created_at > now() - interval '30 days'
      ORDER BY i.id DESC
      LIMIT 50000`;
    if (rows.length < MIN_SAMPLES) return null;
    const X = rows.map((r) => RANKER_FEATURES.map((f) => Number(r[f])));
    const fit = fitLogistic(
      X,
      rows.map((r) => Number(r.label)),
    );
    const model: RankerModel = { ...fit, samples: rows.length, trainedAt: new Date().toISOString() };
    await this.redis.set(RANKER_KEY, JSON.stringify(model));
    return model;
  }

  async current(): Promise<RankerModel | null> {
    const raw = await this.redis.get(RANKER_KEY);
    return raw ? (JSON.parse(raw) as RankerModel) : null;
  }
}
