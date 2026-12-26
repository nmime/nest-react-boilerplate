import { randomInt, randomUUID } from 'node:crypto';
import { auditEntities } from '@app/audit';
import type { Role } from '@app/contracts';
import { createTestApp } from '@app/core/testing';
import { DatabaseModule, newId, sql } from '@app/database';
import { createTestDatabase } from '@app/database/testing';
import { jobsEntities } from '@app/jobs';
import { AuthModule } from '../auth.module';
import { hashPassword } from '../credentials';
import { authEntities, User, UserPassword } from '../entities';

interface Mail {
  template: string;
  locale: string;
  data: { displayName: string; url?: string };
}

const password = 'correct horse';
/** Limits on e-mails outlive a test, so every test writes to addresses of its own. */
export const addressFor = (name: string) => `${name}-${randomUUID()}@example.com`;

type TestApp = Awaited<ReturnType<typeof createTestApp>>;

/** One browser at an address of its own, so that the limits of other tests do not count for it. */
class Browser {
  cookies: Record<string, string> = {};
  readonly ip = `10.${randomInt(256)}.${randomInt(256)}.${randomInt(256)}`;

  constructor(private readonly app: TestApp) {}

  async send(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, payload?: object) {
    const { ip: remoteAddress, cookies } = this;
    const answer = await this.app.inject({ method, url: `/api${url}`, payload, cookies, remoteAddress });
    for (const { name, value } of answer.cookies) {
      if (value) this.cookies[name] = value;
      else delete this.cookies[name];
    }
    return answer;
  }

  /** Status and problem code, which is what most tests are about. */
  async outcome(...request: Parameters<Browser['send']>): Promise<[number, string?]> {
    const answer = await this.send(...request);
    return answer.statusCode < 400 ? [answer.statusCode] : [answer.statusCode, answer.json().code];
  }

  signIn(email: string, secret = password) {
    return this.outcome('POST', '/auth/login', { email, password: secret });
  }

  async isSignedIn(): Promise<boolean> {
    return (await this.send('GET', '/me')).statusCode === 200;
  }
}

/** The real module on a real database; e-mails stay in the job queue, where tests read them. */
export async function createAuthApp() {
  const entities = [...authEntities, ...jobsEntities, ...auditEntities];
  const database = await createTestDatabase({ entities });
  const app = await createTestApp({ imports: [DatabaseModule.forRoot({ entities }), AuthModule] });

  const mails = async (to: string): Promise<Mail[]> => {
    const rows = await sql<{ payload: Mail }>(
      database.em(),
      `select payload from jobs where name = 'notifications.email' and payload->>'to' = ? order by id`,
      [to],
    );
    return rows.map(({ payload }) => payload);
  };

  return {
    app,
    database,
    password,
    mails,
    browser: () => new Browser(app),
    query: <Row extends object>(text: string, params?: unknown[]) => sql<Row>(database.em(), text, params),
    /** The secret of the newest link with this template. */
    async mailToken(to: string, template: string): Promise<string> {
      const mail = (await mails(to)).findLast((sent) => sent.template === template);
      return new URL(mail?.data.url ?? 'missing:').searchParams.get('token') ?? '';
    },
    /** A confirmed account with the password `password`. */
    async addUser(name: string, roles: Role[] = ['user'], email = addressFor(name)) {
      const user = { id: newId(), email, displayName: name };
      const em = database.em();
      await em.insert(User, { ...user, locale: 'en', roles, emailVerifiedAt: new Date() });
      await em.insert(UserPassword, { userId: user.id, hash: await hashPassword(password) });
      return user;
    },
    async close() {
      await app.close();
      await database.close();
    },
  };
}
export type AuthApp = Awaited<ReturnType<typeof createAuthApp>>;
