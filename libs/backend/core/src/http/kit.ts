import type { IncomingMessage } from 'node:http';
import fastifyCookie from '@fastify/cookie';
import fastifyHelmet from '@fastify/helmet';
import { Logger } from '@nestjs/common';
import { HttpAdapterHost, ModuleRef } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import type { FastifyError, FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ConfigOf } from '../config';
import { AppError } from '../errors';
import { healthPaths } from '../health';
import { principalOf } from '../principal';
import { requestContext, requestIdFrom } from '../request-context';
import { AccessGuard } from './access.guard';
import type { httpConfig } from './config';
import { csrfHook } from './csrf';
import { ProblemFilter, renderProblem } from './problem.filter';
import { defaultRateLimit, type RateLimit, rateLimitHook } from './rate-limit';
import { ResponseInterceptor } from './response.interceptor';

type HttpConfig = ConfigOf<typeof httpConfig>;

export const createAdapter = ({ TRUST_PROXY }: HttpConfig) =>
  new FastifyAdapter({
    trustProxy: TRUST_PROXY,
    bodyLimit: 1024 * 1024,
    requestTimeout: 30_000,
    genReqId: ({ headers }: IncomingMessage) => requestIdFrom(headers['x-request-id']),
    // A malformed URL is refused by the router, before hooks and filters.
    frameworkErrors: (error: FastifyError, request: FastifyRequest, reply: FastifyReply) => {
      const { body, headers } = renderProblem(new AppError('bad_request', error.statusCode ?? 400), request);
      reply.status(body.status).headers(headers).send(body);
    },
  });

/** Everything between the socket and a controller. Production and `createTestApp` both install exactly this. */
export async function installHttpKit(
  app: NestFastifyApplication,
  { CORS_ORIGINS }: HttpConfig,
  rateLimit: RateLimit = defaultRateLimit,
): Promise<void> {
  const adapter = app.getHttpAdapter();
  if (!(adapter instanceof FastifyAdapter)) throw new Error('The HTTP kit needs Fastify');
  const fastify: FastifyInstance = adapter.getInstance();
  // This hook runs before every other one, so each log line and each error knows its request.
  adapter.setOnRequestHook((request, reply, done) => {
    reply.header('x-request-id', request.id);
    if (request.url.startsWith('/api')) reply.header('cache-control', 'no-store');
    requestContext.run({ requestId: request.id }, done);
  });
  fastify.addHook('onResponse', logRequest(new Logger('Request')));

  if (CORS_ORIGINS.length > 0) {
    app.enableCors({
      origin: CORS_ORIGINS,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
      exposedHeaders: ['x-request-id', 'retry-after'],
      maxAge: 600,
    });
  }
  // Awaited, so that these hooks come before the next ones and a refused request has the same headers.
  await app.register(fastifyHelmet, {
    contentSecurityPolicy: { useDefaults: false, directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
    // This host cannot promise https for its subdomains, and nginx does not either.
    strictTransportSecurity: { includeSubDomains: false },
  });
  await app.register(fastifyCookie);
  fastify.addHook('onRequest', rateLimitHook(rateLimit));
  fastify.addHook('onRequest', csrfHook(CORS_ORIGINS));

  app.useGlobalGuards(new AccessGuard(app.get(ModuleRef)));
  app.useGlobalInterceptors(new ResponseInterceptor());
  app.useGlobalFilters(new ProblemFilter(app.get(HttpAdapterHost)));
}

function logRequest(logger: Logger) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const route = request.routeOptions.url;
    if (healthPaths.has(route)) return;
    const { method, id: requestId } = request;
    // The pattern, not the URL: addresses may hold tokens and would make every line its own group.
    logger.log(`${method} ${route ?? 'unknown route'} ${reply.statusCode}`, {
      method,
      route,
      status: reply.statusCode,
      durationMs: Math.round(reply.elapsedTime),
      requestId,
      userId: principalOf(request)?.userId,
    });
  };
}
