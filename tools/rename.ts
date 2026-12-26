// Gives a fork its own names in one pass over the files of the repository:
//   pnpm rename --name "Acme Notes" [--slug acme-notes] [--scope @acme] [--database acme]
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

export interface Names {
  /** Shown to people. */
  name: string;
  /** Repository, images, chart and compose project. */
  slug: string;
  /** Npm scope of the workspace packages. */
  scope: string;
  database: string;
}

const patterns: Record<keyof Names, RegExp> = {
  name: /^[^\n"'<>`$\\]{1,60}$/,
  slug: /^[a-z][a-z\d]*(-[a-z\d]+)*$/,
  scope: /^@[a-z][a-z\d]*(-[a-z\d]+)*$/,
  database: /^[a-z][a-z\d_]{0,30}$/,
};

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Database names are short words, so only the places that clearly name the database are touched. */
const databasePlaces = (name: string) => [
  new RegExp(`(postgres(?:ql)?://[^\\s'"\`/]+/)${escape(name)}\\b`, 'g'),
  new RegExp(`(POSTGRES_DB[:=]\\s*)${escape(name)}\\b`, 'g'),
  new RegExp(`(pg_isready'?.*?-d'?,?\\s*'?)${escape(name)}\\b`, 'g'),
  new RegExp(`((?:dropdb|createdb)\\s[^&\\n]*?\\s)${escape(name)}(?=\\s*(?:&&|"|$))`, 'gm'),
];

export function renameText(text: string, from: Names, to: Names): string {
  // A function as the replacement keeps "$" in a name from being read as a pattern.
  let result = text
    .replaceAll(`${from.scope}/`, () => `${to.scope}/`)
    .replaceAll(from.name, () => to.name)
    .replaceAll(from.slug, () => to.slug);
  for (const place of databasePlaces(from.database)) {
    result = result.replace(place, (_match, before: string) => before + to.database);
  }
  return result;
}

/** The names in use are read from the files that define them, so a repository can be renamed again. */
function currentNames(): Names {
  const find = (file: string, pattern: RegExp) => {
    const found = pattern.exec(readFileSync(file, 'utf8'))?.[1];
    if (!found) throw new Error(`Cannot find the current name in ${file}`);
    return found;
  };
  return {
    name: find('libs/common/contracts/src/product.ts', /productName = '([^']+)'/),
    slug: find('package.json', /"name": "([^"]+)"/),
    scope: find('tools/package.json', /"name": "(@[^/"]+)\//),
    database: find('compose.yaml', /POSTGRES_DB: (\w+)/),
  };
}

function requestedNames(current: Names): Names {
  const { values } = parseArgs({
    options: {
      name: { type: 'string' },
      slug: { type: 'string' },
      scope: { type: 'string' },
      database: { type: 'string' },
    },
  });
  if (!values.name) throw new Error('Usage: pnpm rename --name "Acme Notes" [--slug] [--scope] [--database]');
  const slug =
    values.slug ??
    values.name
      .toLowerCase()
      .replace(/[^a-z\d]+/g, '-')
      .replace(/^-|-$/g, '');
  const names: Names = {
    name: values.name,
    slug,
    scope: values.scope ?? current.scope,
    database: values.database ?? current.database,
  };
  for (const key of Object.keys(patterns) as (keyof Names)[]) {
    if (!patterns[key].test(names[key])) throw new Error(`--${key} "${names[key]}" is not valid`);
  }
  return names;
}

function repositoryFiles(): string[] {
  const args = ['ls-files', '-z', '--cached', '--others', '--exclude-standard'];
  const files = execFileSync('git', args, { encoding: 'utf8' }).split('\0');
  return [...new Set(files)].filter((file) => file && statSync(file, { throwIfNoEntry: false })?.isFile());
}

function main() {
  const current = currentNames();
  const names = requestedNames(current);
  let changed = 0;
  for (const file of repositoryFiles()) {
    const content = readFileSync(file);
    if (content.includes(0)) continue;
    const text = content.toString('utf8');
    const renamed = renameText(text, current, names);
    if (renamed === text) continue;
    writeFileSync(file, renamed);
    changed += 1;
  }
  console.log(`Renamed ${changed} files. Now run "pnpm install", "pnpm format" and "pnpm infra:up".`);
}

if (import.meta.main) main();
