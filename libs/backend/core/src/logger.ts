import type { LoggerService } from '@nestjs/common';
import { type DestinationStream, type Level, type Logger, pino, stdSerializers } from 'pino';
import { build as prettyStream } from 'pino-pretty';
import { z } from 'zod';
import { defineConfig, isHardened } from './config';
import { requestContext } from './request-context';

const loggerConfig = defineConfig('logger', () => ({
  NODE_ENV: z.string().default('development'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).optional(),
}));

const secretKeys = ['password', 'newPassword', 'currentPassword', 'token', 'secret', 'authorization', 'cookie'];

/** Class, text, stack and code of an error and its causes. Other properties may carry queries or user data. */
function serializeError(error: Error) {
  const { type, message, stack, code } = stdSerializers.err(error);
  return { type, message, stack, ...(code === undefined ? {} : { code }) };
}

/**
 * The logger of a process. Code logs through `new Logger(Some.name)` of @nestjs/common: a text, then optionally an
 * error or an object with fields. Every line carries the request and user id.
 */
export class AppLogger implements LoggerService {
  private readonly pino: Logger;

  constructor(name: string, destination?: DestinationStream) {
    const { LOG_LEVEL, NODE_ENV } = loggerConfig.load();
    this.pino = pino(
      {
        // Specs stay quiet unless somebody asks.
        level: LOG_LEVEL ?? (NODE_ENV === 'test' ? 'silent' : 'info'),
        base: { app: name },
        mixin: () => ({ ...requestContext.current() }),
        serializers: { err: serializeError },
        redact: { paths: secretKeys.flatMap((key) => [key, `*.${key}`, `*.*.${key}`]), censor: '[redacted]' },
      },
      destination ??
        (isHardened() ? pino.destination(1) : prettyStream({ ignore: 'app,context', messageFormat, singleLine: true })),
    );
  }

  log(message: unknown, ...rest: unknown[]) {
    this.write('info', message, rest);
  }
  error(message: unknown, ...rest: unknown[]) {
    this.write('error', message, rest);
  }
  warn(message: unknown, ...rest: unknown[]) {
    this.write('warn', message, rest);
  }
  debug(message: unknown, ...rest: unknown[]) {
    this.write('debug', message, rest);
  }
  verbose(message: unknown, ...rest: unknown[]) {
    this.write('trace', message, rest);
  }
  fatal(message: unknown, ...rest: unknown[]) {
    this.write('fatal', message, rest);
  }

  /** Nest appends the context as the last string, and some of its own calls pass a stack before it. */
  private write(level: Level, message: unknown, rest: unknown[]) {
    const fields: Record<string, unknown> = {};
    if (typeof rest.at(-1) === 'string') fields['context'] = rest.at(-1);
    let text: string | undefined;
    for (const part of [message, ...rest]) {
      if (part instanceof Error) fields['err'] = part;
      else if (typeof part === 'object' && part !== null) Object.assign(fields, part);
      else if (part === message) text = String(part);
      else if (typeof part === 'string' && part !== fields['context']) fields['stack'] = part;
    }
    this.pino[level](fields, text);
  }
}

const messageFormat = '\x1b[36m{app}{if context} {context}{end}\x1b[39m {msg}';
