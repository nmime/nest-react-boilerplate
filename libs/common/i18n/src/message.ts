export type MessageNode =
  | string
  | { type: 'argument'; name: string }
  | { type: 'number' }
  | { type: 'plural' | 'select'; name: string; cases: Record<string, MessageNode[]> };

/**
 * Parses the ICU subset used by the catalogs: `{name}`, `{n, plural, =0 {…} one {…} other {…}}` with `#`,
 * and `{x, select, a {…} other {…}}`, nested as needed. Quote a literal brace as `'{'`; any other
 * apostrophe is plain text. Malformed messages throw.
 */
export function parseMessage(message: string): MessageNode[] {
  let position = 0;

  const fail = (reason: string): never => {
    throw new SyntaxError(`${reason} at ${position} in message "${message}"`);
  };
  const skipSpaces = () => {
    while (/\s/.test(message[position] ?? '')) position += 1;
  };
  const accept = (character: string) => {
    skipSpaces();
    if (message[position] !== character) return false;
    position += 1;
    return true;
  };
  const expect = (character: string) => {
    if (!accept(character)) fail(`Expected "${character}"`);
  };
  const readWord = () => {
    skipSpaces();
    const word = /^[\w=.-]+/.exec(message.slice(position))?.[0] ?? '';
    if (!word) fail('Expected a name');
    position += word.length;
    return word;
  };

  function readArgument(): MessageNode {
    const name = readWord();
    if (accept('}')) return { type: 'argument', name };
    expect(',');
    const type = readWord();
    if (type !== 'plural' && type !== 'select') return fail(`Unknown format "${type}"`);
    expect(',');
    const cases: Record<string, MessageNode[]> = {};
    while (!accept('}')) {
      const selector = readWord();
      expect('{');
      cases[selector] = readNodes(true, type === 'plural');
      expect('}');
    }
    if (!cases['other']) fail(`Missing "other" case for "${name}"`);
    return { type, name, cases };
  }

  function readNodes(nested: boolean, plural: boolean): MessageNode[] {
    const nodes: MessageNode[] = [];
    let text = '';
    const flush = () => {
      if (text) nodes.push(text);
      text = '';
    };
    while (position < message.length) {
      const quoted = /^'([{}#])'/.exec(message.slice(position, position + 3));
      const character = message.charAt(position);
      if (quoted) {
        text += quoted[1];
        position += 3;
      } else if (character === '{') {
        flush();
        position += 1;
        nodes.push(readArgument());
      } else if (character === '}') {
        if (!nested) fail('Unexpected "}"');
        break;
      } else {
        position += 1;
        if (character === '#' && plural) {
          flush();
          nodes.push({ type: 'number' });
        } else {
          text += character;
        }
      }
    }
    flush();
    return nodes;
  }

  return readNodes(false, false);
}
