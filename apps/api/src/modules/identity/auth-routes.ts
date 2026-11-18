import { fromNodeHeaders } from 'better-auth/node';
import type { FastifyInstance } from 'fastify';
import { AUTH_BASE_PATH, CLIENT_IP_HEADER, type Auth } from './auth.js';

/**
 * Bridges Fastify to Better Auth's Fetch handler for everything under /v1/auth/*.
 * The URL is rebuilt from the configured public origin, never the Host header,
 * and the client IP comes from Fastify's proxy-aware `request.ip`.
 */
export function registerAuthRoutes(fastify: FastifyInstance, auth: Auth, publicOrigin: string): void {
  fastify.route({
    method: ['GET', 'POST'],
    url: `${AUTH_BASE_PATH}/*`,
    async handler(request, reply) {
      const headers = fromNodeHeaders(request.headers);
      headers.set(CLIENT_IP_HEADER, request.ip);

      let body: string | undefined;
      if (request.body !== undefined && request.body !== null) {
        body = typeof request.body === 'string' ? request.body : JSON.stringify(request.body);
      }

      const response = await auth.handler(
        new Request(new URL(request.url, publicOrigin), { method: request.method, headers, body }),
      );

      void reply.status(response.status);
      response.headers.forEach((value, key) => {
        if (key !== 'set-cookie') void reply.header(key, value);
      });
      for (const cookie of response.headers.getSetCookie()) void reply.header('set-cookie', cookie);
      return reply.send(response.body ? await response.text() : null);
    },
  });
}
