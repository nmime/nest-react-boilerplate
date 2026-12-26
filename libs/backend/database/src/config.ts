import { type ConfigOf, defineConfig } from '@app/core';
import { z } from 'zod';

// `prefer`, `allow` and `verify-ca` are refused because the driver does not do what their names promise.
const tlsModes = ['disable', 'require', 'verify-full', 'no-verify'];

/**
 * TLS is part of the URL: `?sslmode=verify-full&sslrootcert=/path/ca.pem`. The driver checks the certificate and the
 * host name in every mode except `no-verify`; without `sslmode` the connection is plain.
 */
const databaseUrl = z
  .url({ protocol: /^postgres(ql)?$/, error: 'must be a postgresql:// URL' })
  .refine((url) => new URL(url).pathname.length > 1, 'must name a database')
  .refine(
    (url) => {
      const mode = new URL(url).searchParams.get('sslmode');
      return mode === null || tlsModes.includes(mode);
    },
    `sslmode must be one of: ${tlsModes.join(', ')}`,
  );

export const databaseConfig = defineConfig('database', ({ hardened }) => ({
  DATABASE_URL: hardened ? databaseUrl : databaseUrl.default('postgresql://app:app@localhost:55432/app'),
  /** Per process. Replicas times this number must stay below the server's max_connections. */
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(200).default(10),
}));
export type DatabaseConfig = ConfigOf<typeof databaseConfig>;
