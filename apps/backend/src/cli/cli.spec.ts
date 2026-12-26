import { beforeEach, describe, expect, it, vi } from 'vitest';
import { runCli } from './cli';

describe('cli', () => {
  const output: string[] = [];
  const errors: string[] = [];
  beforeEach(() => {
    output.length = errors.length = 0;
    vi.spyOn(console, 'log').mockImplementation((text) => void output.push(String(text)));
    vi.spyOn(console, 'error').mockImplementation((text) => void errors.push(String(text)));
  });

  it('prints the OpenAPI document and nothing else', async () => {
    expect(await runCli(['openapi'])).toBe(0);
    expect(JSON.parse(output.join('\n'))).toMatchObject({ openapi: '3.1.0' });
  });

  it.each([
    [[], 'Usage'],
    [['toString'], 'Unknown command'],
    [['migrate', '--force'], '--force'],
    [['migrate', 'down'], 'down'],
    [['migration:new'], 'one name'],
    [['migration:new', 'Add', 'Color'], 'one name'],
    [['grant-role', '--email', 'ann'], '--email'],
    [['grant-role', '--email', 'ann@example.com', '--role', 'king'], 'owner'],
  ])('explains wrong use: %j', async (args, message) => {
    expect(await runCli(args)).toBe(2);
    expect(errors.join('\n')).toContain(message);
    expect(output).toEqual([]);
  });

  it.each([[['seed']], [['migration:new', 'AddColor']]])('refuses %j outside development', async (args) => {
    vi.stubEnv('NODE_ENV', 'production');
    expect(await runCli(args)).toBe(2);
    expect(errors.join('\n')).toContain('for development');
  });

  it('names a missing setting without a stack', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('DATABASE_URL', '');
    expect(await runCli(['migrate'])).toBe(1);
    expect(errors.join('\n')).toMatch(/DATABASE_URL: is required but not set$/);
  });
});
