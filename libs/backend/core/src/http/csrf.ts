import type { FastifyReply, FastifyRequest } from 'fastify';
import { forbidden } from '../errors';

const safeMethods = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Lets a browser change something only from our own pages or an allowed origin. Holds for requests without a
 * session too, otherwise another site could sign a visitor in to an account of its choice.
 */
export function csrfHook(allowedOrigins: readonly string[]) {
  return async (request: FastifyRequest, _reply: FastifyReply): Promise<void> => {
    if (safeMethods.has(request.method)) return;
    const { origin, 'sec-fetch-site': site } = request.headers;
    // Neither header: not a browser, so there is no cookie to abuse.
    if (origin === undefined && site === undefined) return;
    if (site === 'same-origin' || site === 'none') return;
    if (origin !== undefined && (allowedOrigins.includes(origin) || hostOf(origin) === request.host)) return;
    throw forbidden(undefined, 'csrf_rejected');
  };
}

const hostOf = (origin: string) => (URL.canParse(origin) ? new URL(origin).host : undefined);
