import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { displayNameSchema, emailSchema, isoDate, returnToSchema } from './fields';
import { page, pageQuery } from './pagination';
import { coversRoles, permissionsOf } from './permissions';
import { problemSchema } from './problem';
import { usersApi } from './users.api';

describe('fields', () => {
  it('encodes dates and passes wire strings through', () => {
    const date = new Date('2026-01-02T03:04:05.678Z');
    expect(isoDate.parse(date)).toBe('2026-01-02T03:04:05.678Z');
    expect(isoDate.parse('2026-01-02T03:04:05Z')).toBe('2026-01-02T03:04:05Z');
    expect(isoDate.safeParse(new Date(Number.NaN)).success).toBe(false);
    expect(isoDate.safeParse('yesterday').success).toBe(false);
  });

  it('normalises e-mail addresses', () => {
    expect(emailSchema.parse('  Ann@Example.COM ')).toBe('ann@example.com');
    expect(emailSchema.safeParse('ann@').success).toBe(false);
  });

  it('keeps every character of a text except those that cannot be stored', () => {
    expect(displayNameSchema.parse(' Zoë 👩‍👩‍👧\t\n1 ')).toBe('Zoë 👩‍👩‍👧\t\n1');
    expect(
      ['a\0b', 'a\ud83db', '\udc69', '👩\ud83d'].filter((text) => displayNameSchema.safeParse(text).success),
    ).toEqual([]);
  });

  it('checks a text in browsers that have no isWellFormed', () => {
    vi.spyOn(String.prototype, 'isWellFormed').mockImplementation(() => {
      throw new TypeError('isWellFormed is not a function');
    });
    expect(displayNameSchema.parse('Zoë')).toBe('Zoë');
  });

  it.each(['/', '/notes?search=a#top', '/a//b'])('accepts the return path %s', (path) => {
    expect(returnToSchema.parse(path)).toBe(path);
  });

  it.each(['', 'notes', '//evil.example', '/\\evil.example', 'https://evil.example', '/a\nb', '/a\\b'])(
    'rejects the return path %j',
    (path) => {
      expect(returnToSchema.safeParse(path).success).toBe(false);
    },
  );
});

describe('pagination', () => {
  it('reads query strings and applies limits', () => {
    expect(pageQuery.parse({})).toEqual({ limit: 20 });
    expect(pageQuery.parse({ limit: '50', cursor: 'abc' })).toEqual({ limit: 50, cursor: 'abc' });
    expect(['0', '101', 'x', '1.5'].filter((limit) => pageQuery.safeParse({ limit }).success)).toEqual([]);
  });

  it('strips unknown fields from responses', () => {
    const thing = z.object({ id: z.string(), createdAt: isoDate });
    const items = [{ id: '1', createdAt: new Date(0), ownerId: 'secret' }];
    expect(page(thing).parse({ items, nextCursor: null })).toEqual({
      items: [{ id: '1', createdAt: '1970-01-01T00:00:00.000Z' }],
      nextCursor: null,
    });
  });
});

describe('permissions', () => {
  it('adds up the permissions of all roles', () => {
    expect(permissionsOf(['user']).size).toBe(0);
    expect(permissionsOf(['user', 'support']).has('users:read')).toBe(true);
    expect(permissionsOf(['support']).has('users:write')).toBe(false);
  });

  it('keeps an admin from reaching owners', () => {
    const admin = permissionsOf(['admin']);
    expect(coversRoles(admin, ['support', 'admin'])).toBe(true);
    expect(coversRoles(admin, ['owner'])).toBe(false);
    expect(coversRoles(permissionsOf(['owner']), ['owner', 'admin'])).toBe(true);
  });

  it('removes repeated roles from a request', () => {
    const body = usersApi.setRoles.schemas.body.parse({ roles: ['admin', 'admin'], reason: 'promotion' });
    expect(body.roles).toEqual(['admin']);
  });
});

it('reads a problem with a code that this client does not know', () => {
  const problem = { type: 'urn:problem:new', title: 'New', status: 409, code: 'new', requestId: 'r1' };
  expect(problemSchema.parse(problem)).toMatchObject({ code: 'internal', status: 409, title: 'New' });
});
