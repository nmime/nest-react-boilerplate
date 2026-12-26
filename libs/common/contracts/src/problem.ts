import { z } from 'zod';

export const problemCodes = [
  // Any endpoint
  'bad_request',
  'validation_failed',
  'unauthorized',
  'forbidden',
  'csrf_rejected',
  'not_found',
  'conflict',
  'payload_too_large',
  'unsupported_media_type',
  'rate_limited',
  'internal',
  'unavailable',
  // Sign-in and accounts
  'invalid_credentials',
  'email_not_verified',
  'account_blocked',
  'token_invalid',
  'sign_in_failed',
  'identity_in_use',
  'last_sign_in_method',
  // Administration
  'last_owner',
  'role_not_allowed',
  'job_not_retryable',
  'broadcast_not_editable',
] as const;
export type ProblemCode = (typeof problemCodes)[number];

export const problemType = (code: ProblemCode) => `urn:problem:${code}`;

/** RFC 9457 body of every error answer, sent as `application/problem+json`. */
export const problemSchema = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  detail: z.string().optional(),
  // A cached client may be older than the server: a code it does not know reads as a generic failure.
  code: z.enum(problemCodes).catch('internal'),
  requestId: z.string(),
  /** `path` is the dotted path of the field inside params, query or body, for example `email` or `roles.0`. */
  errors: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
});
export type Problem = z.output<typeof problemSchema>;
