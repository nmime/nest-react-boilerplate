import type { FactoryProvider } from '@nestjs/common';
import { z } from 'zod';

export interface Config<T extends object> {
  /** Inject with `@Inject(someConfig.token)`. */
  readonly token: symbol;
  readonly provider: FactoryProvider<T>;
  load(env?: NodeJS.ProcessEnv): T;
}
export type ConfigOf<C> = C extends Config<infer T> ? T : never;

/** Staging and any unknown environment count as production: only these two names relax anything. */
export const isHardened = (env: NodeJS.ProcessEnv = process.env) =>
  !['', 'development', 'test'].includes(env.NODE_ENV?.trim() ?? '');

export class ConfigError extends Error {
  override readonly name = 'ConfigError';
}

/** Describes the environment variables of one module. A blank variable counts as unset. */
export function defineConfig<S extends z.ZodRawShape>(
  name: string,
  shape: (mode: { hardened: boolean }) => S,
): Config<z.output<z.ZodObject<S>>> {
  const token = Symbol(`${name} config`);
  const load = (env: NodeJS.ProcessEnv = process.env) => {
    const given = Object.fromEntries(Object.entries(env).filter(([, value]) => value?.trim()));
    const result = z.object(shape({ hardened: isHardened(env) })).safeParse(given);
    if (result.success) return Object.freeze(result.data) as z.output<z.ZodObject<S>>;
    // Values never go into the message: they may be secrets.
    const problems = result.error.issues.map(({ path, message }) => {
      const key = String(path[0]);
      return `  ${key}: ${given[key] === undefined ? 'is required but not set' : message}`;
    });
    throw new ConfigError([`Invalid environment for "${name}":`, ...problems].join('\n'));
  };
  return { token, load, provider: { provide: token, useFactory: () => load() } };
}

/** `true`/`1` or `false`/`0`. */
export const flag = (): z.ZodType<boolean> =>
  z.stringbool({ truthy: ['true', '1'], falsy: ['false', '0'], error: 'must be true or false' });

/** `a, b`; unset means an empty list. */
export const csv = (): z.ZodType<string[]> =>
  z
    .string()
    .default('')
    .transform((value) =>
      value
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean),
    );

/** The token of @BotFather, for every module that talks to Telegram. */
export const telegramBotToken = () =>
  z
    .string()
    .trim()
    .regex(/^\d+:[\w-]+$/, 'must look like 123456:letters-and-digits');

/** At least 32 characters. Hardened environments must set it, and not to the published development value. */
export function secret(developmentValue: string, mode: { hardened: boolean }): z.ZodType<string> {
  const value = z.string().min(32, 'must have at least 32 characters');
  if (!mode.hardened) return value.default(developmentValue);
  return value.refine((given) => given !== developmentValue, 'must not be the development value');
}
