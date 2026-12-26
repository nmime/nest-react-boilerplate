import { register } from 'node:module';
import { redact } from './telemetry-redaction';

// The rest of @app/core must not be imported here: it would load fastify, pg and redis before they are patched.
let shutdown: (() => Promise<void>) | undefined;
const flushLimitMs = 3000;

/**
 * Sends traces over OTLP when `OTEL_EXPORTER_OTLP_ENDPOINT` is set; otherwise loads nothing. Has to finish before
 * the application is loaded, so it runs in a file given to `node --import`.
 */
export async function startTelemetry(name: string): Promise<void> {
  if (!process.env.OTEL_EXPORTER_OTLP_ENDPOINT?.trim()) return;
  // Lets the instrumentations patch packages that are loaded with `import`.
  register('@opentelemetry/instrumentation/hook.mjs', import.meta.url);
  const [sdk, exporter, http, nest, pg, redis, fastify] = await Promise.all([
    import('@opentelemetry/sdk-node'),
    import('@opentelemetry/exporter-trace-otlp-http'),
    import('@opentelemetry/instrumentation-http'),
    import('@opentelemetry/instrumentation-nestjs-core'),
    import('@opentelemetry/instrumentation-pg'),
    import('@opentelemetry/instrumentation-redis'),
    import('@fastify/otel'),
  ]);
  /** The one place every span passes on its way out. */
  class RedactingExporter extends exporter.OTLPTraceExporter {
    override export(...[spans, done]: Parameters<InstanceType<typeof exporter.OTLPTraceExporter>['export']>): void {
      for (const { attributes } of spans) redact(attributes);
      super.export(spans, done);
    }
  }
  const node = new sdk.NodeSDK({
    serviceName: process.env.OTEL_SERVICE_NAME?.trim() || name,
    traceExporter: new RedactingExporter(),
    // Traces only; empty lists keep the SDK from choosing exporters for the rest.
    metricReaders: [],
    logRecordProcessors: [],
    instrumentations: [
      new http.HttpInstrumentation({
        ignoreIncomingRequestHook: ({ url }) => url === '/live' || url === '/ready',
      }),
      new fastify.FastifyOtelInstrumentation({ registerOnInitialization: true, instrumentHooks: false }),
      new nest.NestInstrumentation(),
      new pg.PgInstrumentation(),
      // Keys hold e-mail addresses, so only the command is recorded.
      new redis.RedisInstrumentation({ dbStatementSerializer: (command) => command }),
    ],
  });
  node.start();
  shutdown = () => node.shutdown();
}

/** Sends what is left. Never fails and never holds up the end of the process for long. */
export async function stopTelemetry(): Promise<void> {
  if (!shutdown) return;
  const { promise: expired, resolve } = Promise.withResolvers<void>();
  const timer = setTimeout(resolve, flushLimitMs);
  await Promise.race([shutdown().catch(() => undefined), expired]);
  clearTimeout(timer);
}
