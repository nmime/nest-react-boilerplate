import type { Locale } from './locales';
import { type MessageNode, parseMessage } from './message';

export type MessageParams = Readonly<Record<string, string | number>>;
export interface Translator<Key extends string = string> {
  (key: Key, params?: MessageParams): string;
  readonly locale: Locale;
}

/**
 * Creates the translate function for one catalog. A parameter that was not given stays visible as `{name}`,
 * and an unknown key comes back unchanged, so a mistake shows up on the screen instead of breaking it.
 */
export function createTranslator<Key extends string>(
  locale: Locale,
  messages: Readonly<Record<Key, string>>,
): Translator<Key> {
  const parsed = new Map<string, MessageNode[]>();
  const pluralRules = new Intl.PluralRules(locale);
  const numbers = new Intl.NumberFormat(locale);

  function format(nodes: readonly MessageNode[], params: MessageParams, count: number): string {
    return nodes.map((node) => formatNode(node, params, count)).join('');
  }

  function formatNode(node: MessageNode, params: MessageParams, count: number): string {
    if (typeof node === 'string') return node;
    if (node.type === 'number') return numbers.format(count);
    const value = params[node.name];
    if (node.type === 'argument') return value === undefined ? `{${node.name}}` : String(value);
    if (node.type === 'select') return format(node.cases[String(value)] ?? node.cases['other'] ?? [], params, count);
    const amount = Number(value ?? 0);
    const chosen = node.cases[`=${amount}`] ?? node.cases[pluralRules.select(amount)] ?? node.cases['other'] ?? [];
    return format(chosen, params, amount);
  }

  const translate = (key: Key, params: MessageParams = {}): string => {
    const message = Object.prototype.hasOwnProperty.call(messages, key) ? messages[key] : undefined;
    if (message === undefined) return key;
    let nodes = parsed.get(key);
    if (!nodes) {
      nodes = parseMessage(message);
      parsed.set(key, nodes);
    }
    return format(nodes, params, 0);
  };
  return Object.assign(translate, { locale });
}
