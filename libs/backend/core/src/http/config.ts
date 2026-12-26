import { isIP } from 'node:net';
import { z } from 'zod';
import { csv, defineConfig } from '../config';

const privateNetworks = ['loopback', 'linklocal', 'uniquelocal'];

/** Hop counts and `true` are refused: with them a client can choose the address it is counted under. */
function isNetwork(value: string): boolean {
  if (privateNetworks.includes(value)) return true;
  const [address = '', prefix, ...rest] = value.split('/');
  const bits = isIP(address) === 6 ? 128 : 32;
  return isIP(address) > 0 && rest.length === 0 && (prefix === undefined || (/^\d+$/.test(prefix) && +prefix <= bits));
}

const isOrigin = (value: string) => URL.canParse(value) && new URL(value).origin === value;

export const httpConfig = defineConfig('http', ({ hardened }) => ({
  /** Development listens on this machine only; a container or a test stack sets 0.0.0.0. */
  HOST: z.string().default(hardened ? '0.0.0.0' : 'localhost'),
  CORS_ORIGINS: csv().refine((list) => list.every(isOrigin), 'must be a list of origins such as https://example.com'),
  TRUST_PROXY: csv()
    .refine((list) => list.every(isNetwork), `must be a list of IP addresses, CIDR ranges or ${privateNetworks}`)
    .transform((list) => (list.length > 0 ? list : privateNetworks)),
  SHUTDOWN_DRAIN_MS: z.coerce
    .number()
    .int()
    .min(0)
    .max(60_000)
    .default(hardened ? 5000 : 0),
}));
