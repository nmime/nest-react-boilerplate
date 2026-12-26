import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { text } from 'node:stream/consumers';
import { trace } from '@opentelemetry/api';
import { expect, it, onTestFinished, vi } from 'vitest';
import { stopTelemetry, startTelemetry } from './telemetry';
import { maskSql, redact } from './telemetry-redaction';

it.each([
  [`select "u0".* from "users" as "u0" where "u0"."email" = 'ann@x.io' limit 1`, `= ? limit ?`],
  [`values ('it''s', 's3cret')`, 'values (?, ?)'],
  [`values ( E'\\\\''; s3cret', 's3cret')`, 'values ( ?, ?)'],
  [`values ('ends with a backslash \\', 's3cret')`, 'values (?, ?)'],
  [`name like'e\\' or token = 's3cret'`, 'name like? or token = ?'],
  [`values ('"', 's3cret', '"')`, 'values (?, ?, ?)'],
  [`values ('--', 's3cret', '/*', $$ it's s3cret $$, 's3cret') -- it's s3cret`, 'values (?, ?, ?, ?, ?) ?'],
  [`/* it's */ select $a$ '$$' s3cret $a$, 's3cret'`, '? select ?, ?'],
  [`insert into t2 values (-12.5, 1e9, 0x1F, true, null)`, 'insert into t2 values (-?, ?, ?, true, null)'],
  [`select "it's", 's3cret'`, `select "it's", ?`],
  [`select 's3cret that was cut`, 'select ?'],
  [`select E's3cret that was cut\\'`, 'select ?'],
])('masks the values of %s', (sql, expected) => {
  const masked = maskSql(sql);
  expect(masked).toContain(expected);
  expect(masked).not.toMatch(/s3cret|ann@/);
});

it('masks a statement of a megabyte at once', () => {
  expect(maskSql(`select '${`it''s \\ `.repeat(150_000)}'`)).toBe('select ?');
});

it('keeps codes, one-time tokens and the token of the bot out of addresses', () => {
  const attributes = {
    'http.route': '/callback',
    'url.path': '/callback?code=s3cret',
    'url.query': 'code=s3cret',
    'url.full': 'https://api.telegram.org/bot42:s3cret/getUpdates?offset=1',
  };
  redact(attributes);
  expect(attributes).toEqual({
    'http.route': '/callback',
    'url.path': '/callback',
    'url.full': 'https://api.telegram.org/bot?/getUpdates',
  });
});

it('sends spans without secrets', async () => {
  const received = Promise.withResolvers<string>();
  const collector = createServer((request, response) => {
    void text(request).then(received.resolve);
    response.end('{}');
  }).listen(0, '127.0.0.1');
  onTestFinished(() => void collector.close());
  await new Promise((resolve) => collector.once('listening', resolve));
  const { port } = collector.address() as AddressInfo;
  vi.stubEnv('OTEL_EXPORTER_OTLP_ENDPOINT', `http://127.0.0.1:${port}`);

  await startTelemetry('spec');
  const span = trace.getTracer('spec').startSpan('query');
  span.setAttribute('db.query.text', `select 's3cret'`).end();
  await stopTelemetry();
  const body = await received.promise;
  expect(body).toContain('select ?');
  expect(body).not.toContain('s3cret');
});
