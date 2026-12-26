import { createHash, generateKeyPairSync, randomUUID, sign } from 'node:crypto';

const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

/** An OpenID provider behind `fetch`: `vi.stubGlobal('fetch', provider.fetch)`. It checks what a real one checks. */
export function createFakeProvider(issuer: string, client: { id: string; secret: string }) {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const grants = new Map<string, { parameters: URLSearchParams; claims: Record<string, unknown> }>();
  const provider = {
    discoveries: 0,
    down: false,
    /** Changes the claims of the next tokens, for example a wrong nonce. */
    tamper: {} as Record<string, unknown>,

    /** The person agrees; returns the query of the callback. */
    approve(authorizationUrl: string, claims: Record<string, unknown>): Record<string, string> {
      const parameters = new URL(authorizationUrl).searchParams;
      const code = randomUUID();
      grants.set(code, { parameters, claims });
      return { code, state: parameters.get('state') ?? '', iss: issuer };
    },

    fetch: async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
      const url = new URL(input instanceof Request ? input.url : input);
      if (provider.down) throw new TypeError('fetch failed');
      if (url.pathname === '/.well-known/openid-configuration') {
        provider.discoveries += 1;
        return Response.json({
          issuer,
          authorization_endpoint: `${issuer}/authorize`,
          token_endpoint: `${issuer}/token`,
          jwks_uri: `${issuer}/jwks`,
          response_types_supported: ['code'],
          subject_types_supported: ['public'],
          id_token_signing_alg_values_supported: ['RS256'],
          authorization_response_iss_parameter_supported: true,
        });
      }
      if (url.pathname === '/jwks') {
        return Response.json({
          keys: [{ ...publicKey.export({ format: 'jwk' }), kid: '1', use: 'sig', alg: 'RS256' }],
        });
      }
      if (url.pathname === '/token') return token(new URLSearchParams(String(init?.body)));
      return new Response(null, { status: 404 });
    },
  };

  function token(form: URLSearchParams): Response {
    const grant = grants.get(form.get('code') ?? '');
    grants.delete(form.get('code') ?? '');
    const challenge = createHash('sha256')
      .update(form.get('code_verifier') ?? '')
      .digest('base64url');
    const valid =
      grant?.parameters.get('code_challenge') === challenge &&
      grant.parameters.get('redirect_uri') === form.get('redirect_uri') &&
      form.get('client_id') === client.id &&
      form.get('client_secret') === client.secret;
    if (!valid) return Response.json({ error: 'invalid_grant' }, { status: 400 });
    const now = Math.floor(Date.now() / 1000);
    const claims = { iss: issuer, aud: client.id, iat: now, exp: now + 300, nonce: grant.parameters.get('nonce') };
    const body = `${encode({ alg: 'RS256', kid: '1' })}.${encode({ ...claims, ...grant.claims, ...provider.tamper })}`;
    const signature = sign('sha256', Buffer.from(body), privateKey).toString('base64url');
    return Response.json({ access_token: 'a', token_type: 'bearer', id_token: `${body}.${signature}` });
  }

  return provider;
}
