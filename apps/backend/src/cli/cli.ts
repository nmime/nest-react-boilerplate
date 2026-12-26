import { parseArgs } from 'node:util';
import { emailSchema, roles, roleSchema } from '@app/contracts';
import { AppError, ConfigError, isHardened } from '@app/core';
import { createMigration, migrateUp, migrationStatus } from '@app/database';
import { openApiDocument } from '../api/openapi';
import { entities } from '../features';
import { grantRoleTo, seed } from './accounts';

const migrationsFolder = 'libs/backend/database/src/migrations';

const usage = `Usage: cli <command>

  migrate                              Apply the pending migrations
  migrate:status                       Show which migrations are applied and which are pending
  migration:new <Name>                 Write a migration for the changed entities (development only)
  seed                                 Create the demo accounts and notes, safe to repeat (development only)
  grant-role --email <e> --role <r>    Give a role to an existing account with a confirmed address
  openapi                              Print the OpenAPI document`;

/** The command line is wrong or the command may not run here: shown without a stack. */
class UsageError extends Error {}

function developmentOnly(command: string) {
  if (isHardened()) throw new UsageError(`"${command}" is for development; NODE_ENV says this is not`);
}

const commands: Record<string, (args: string[]) => Promise<void>> = {
  async migrate(args) {
    parseArgs({ args });
    const applied = await migrateUp();
    for (const name of applied) console.log(`Applied ${name}`);
    if (applied.length === 0) console.log('Nothing to apply');
  },

  async 'migrate:status'(args) {
    parseArgs({ args });
    const { executed, pending } = await migrationStatus();
    for (const name of executed) console.log(`applied  ${name}`);
    for (const name of pending) console.log(`pending  ${name}`);
  },

  async 'migration:new'(args) {
    const [name, ...rest] = parseArgs({ args, allowPositionals: true }).positionals;
    if (!name || rest.length > 0) throw new UsageError('Give one name, for example: migration:new AddNoteColor');
    developmentOnly('migration:new');
    const file = await createMigration(name, { entities, directory: `../../${migrationsFolder}` });
    console.log(
      file
        ? `Wrote ${migrationsFolder}/${file}; review it, run "pnpm format", then migrate`
        : 'The entities did not change',
    );
  },

  async seed(args) {
    parseArgs({ args });
    developmentOnly('seed');
    await seed();
    console.log('The demo accounts are ready');
  },

  async 'grant-role'(args) {
    const { values } = parseArgs({ args, options: { email: { type: 'string' }, role: { type: 'string' } } });
    const email = emailSchema.safeParse(values.email);
    const role = roleSchema.safeParse(values.role);
    if (!email.success) throw new UsageError('--email must be an e-mail address');
    if (!role.success) throw new UsageError(`--role must be one of: ${roles.join(', ')}`);
    await grantRoleTo(email.data, role.data);
    console.log(`${email.data} now has the role "${role.data}"`);
  },

  async openapi(args) {
    parseArgs({ args });
    console.log(JSON.stringify(openApiDocument(), null, 2));
  },
};

/** Returns the exit code: 0 done, 1 failed, 2 wrong use. */
export async function runCli([name, ...args]: string[]): Promise<number> {
  const command = Object.hasOwn(commands, name ?? '') ? commands[name ?? ''] : undefined;
  if (!command) {
    console.error(name ? `Unknown command "${name}"\n\n${usage}` : usage);
    return 2;
  }
  try {
    await command(args);
    return 0;
  } catch (error) {
    if (error instanceof UsageError || isParseError(error)) {
      console.error(error.message);
      return 2;
    }
    console.error(error instanceof ConfigError || error instanceof AppError ? error.message : error);
    return 1;
  }
}

const isParseError = (error: unknown): error is Error =>
  error instanceof Error && String(Reflect.get(error, 'code')).startsWith('ERR_PARSE_ARGS');
