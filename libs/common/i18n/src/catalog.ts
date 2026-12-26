import { type MessageNode, parseMessage } from './message';

function parameterNames(nodes: readonly MessageNode[]): string[] {
  return nodes.flatMap((node) => {
    if (typeof node === 'string' || node.type === 'number') return [];
    if (node.type === 'argument') return [node.name];
    return [node.name, ...Object.values(node.cases).flatMap(parameterNames)];
  });
}

const parametersOf = (message: string) => [...new Set(parameterNames(parseMessage(message)))].sort().join(', ');

/**
 * Compares a translation with the source catalog and returns readable problems: missing or extra keys and
 * different parameters. Malformed messages throw. Every catalog has a spec that expects an empty list.
 */
export function catalogProblems(
  source: Readonly<Record<string, string>>,
  translation: Readonly<Record<string, string>>,
): string[] {
  const missing = Object.keys(source).filter((key) => !Object.hasOwn(translation, key));
  const extra = Object.keys(translation).filter((key) => !Object.hasOwn(source, key));
  const different = Object.entries(source).flatMap(([key, message]) => {
    const translated = translation[key];
    if (translated === undefined) return [];
    const [expected, actual] = [parametersOf(message), parametersOf(translated)];
    return expected === actual ? [] : [`${key}: expected parameters (${expected}), found (${actual})`];
  });
  return [...missing.map((key) => `${key}: missing`), ...extra.map((key) => `${key}: not in the source`), ...different];
}
