import { createHash, randomBytes, scrypt, type ScryptOptions, timingSafeEqual } from 'node:crypto';

/** 256 random bits, so a plain fast hash is enough to store it safely. */
export const newToken = () => randomBytes(32).toString('base64url');
export const hashToken = (token: string) => createHash('sha256').update(token).digest('base64url');

/** 32 MiB and about 100 ms per password. Changing it affects new hashes only: each one carries its parameters. */
const cost = { N: 2 ** 15, r: 8, p: 3 };
const keyLength = 32;

const encode = ({ N, r, p }: typeof cost, salt: Buffer, key: Buffer) =>
  ['scrypt', N, r, p, salt.toString('base64url'), key.toString('base64url')].join('$');

/** Matches no password and takes exactly as long to check as a real hash. */
const dummyHash = encode(cost, randomBytes(16), randomBytes(keyLength));

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return encode(cost, salt, await derive(password, salt, keyLength, cost));
}

/** Pass undefined for an unknown account: the answer is false, after the same amount of work. */
export async function verifyPassword(password: string, stored: string | undefined): Promise<boolean> {
  const [algorithm, N, r, p, salt = '', key = ''] = (stored ?? dummyHash).split('$');
  if (algorithm !== 'scrypt') throw new Error('Unknown password hash format');
  const expected = Buffer.from(key, 'base64url');
  const parameters = { N: Number(N), r: Number(r), p: Number(p) };
  const actual = await derive(password, Buffer.from(salt, 'base64url'), expected.length, parameters);
  return timingSafeEqual(actual, expected) && stored !== undefined;
}

/** Runs in the thread pool. NFKC: the same password typed on another keyboard has the same bytes. */
function derive(password: string, salt: Buffer, length: number, options: ScryptOptions & typeof cost): Promise<Buffer> {
  const { promise, resolve, reject } = Promise.withResolvers<Buffer>();
  const maxmem = 256 * options.N * options.r;
  scrypt(password.normalize('NFKC'), salt, length, { ...options, maxmem }, (error, key) =>
    error ? reject(error) : resolve(key),
  );
  return promise;
}
