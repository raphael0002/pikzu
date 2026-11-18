import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { Redis } from 'ioredis';
import { Observable, Subject, filter, interval, map, merge } from 'rxjs';

export interface ChatEvent {
  type: 'message' | 'offer' | 'read' | 'delivered' | 'typing';
  conversationId: string;
  payload: unknown;
}

const CHANNEL_PREFIX = 'chat:user:';
const HEARTBEAT_MS = 25_000;

/**
 * Live chat delivery over Server-Sent Events. Every API instance subscribes once to
 * Redis and fans events out to its own open streams, so it scales horizontally.
 */
@Injectable()
export class ChatRealtime implements OnModuleDestroy {
  private readonly logger = new Logger(ChatRealtime.name);
  private readonly events = new Subject<{ userId: string; event: ChatEvent }>();
  private subscriber: Redis | undefined;

  constructor(private readonly redis: Redis) {}

  async publish(userId: string, event: ChatEvent): Promise<void> {
    await this.redis.publish(`${CHANNEL_PREFIX}${userId}`, JSON.stringify(event)).catch((error: Error) => {
      this.logger.warn(`realtime publish failed: ${error.message}`);
    });
  }

  stream(userId: string): Observable<{ data: ChatEvent | { type: 'ping' } }> {
    this.ensureSubscribed();
    return merge(
      this.events.pipe(
        filter((e) => e.userId === userId),
        map((e) => ({ data: e.event })),
      ),
      interval(HEARTBEAT_MS).pipe(map(() => ({ data: { type: 'ping' as const } }))),
    );
  }

  private ensureSubscribed(): void {
    if (this.subscriber) return;
    this.subscriber = this.redis.duplicate();
    void this.subscriber.psubscribe(`${CHANNEL_PREFIX}*`);
    this.subscriber.on('pmessage', (_pattern: string, channel: string, message: string) => {
      try {
        this.events.next({
          userId: channel.slice(CHANNEL_PREFIX.length),
          event: JSON.parse(message) as ChatEvent,
        });
      } catch {
        /* ignore malformed */
      }
    });
  }

  async onModuleDestroy(): Promise<void> {
    this.events.complete();
    await this.subscriber?.quit().catch(() => undefined);
  }
}
