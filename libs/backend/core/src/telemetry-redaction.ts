import type { Attributes } from '@opentelemetry/api';

/** A quoted name stays. Everything else that may hold a value is cut out, also when the text ends inside it. */
const quotedName = /"[^"]*"/;
const values = [
  /--.*/,
  /\/\*[^]*?\*\//,
  /(?<!\w)\$(?<tag>[a-z_]\w*)?\$[^]*?\$\k<tag>\$/,
  /\be'[^'\\]*(?:(?:\\[^]|'')[^'\\]*)*(?:'|$)/,
  /'[^']*(?:''[^']*)*(?:'|$)/,
  /\b\d[\w.]*/,
];
const nameOrValue = new RegExp([quotedName, ...values].map(({ source }) => source).join('|'), 'gi');

/** The ORM writes parameters into the statement, so its text holds e-mail addresses, hashes and one-time links. */
export const maskSql = (text: string): string =>
  text.replace(nameOrValue, (match) => (match.startsWith('"') ? match : '?'));

/** Queries hold sign-in codes and one-time tokens; the path of the Bot API holds the token of the bot. */
const maskUrl = (url: string): string => url.replace(/\?[^]*/, '').replace(/\/bot\d+[^/]*/, '/bot?');

/** Removes secrets from the attributes of a span, whichever instrumentation recorded them. */
export function redact(attributes: Attributes): void {
  delete attributes['url.query'];
  for (const [key, value] of Object.entries(attributes)) {
    if (typeof value !== 'string') continue;
    if (key === 'db.query.text') attributes[key] = maskSql(value);
    if (key.startsWith('url.')) attributes[key] = maskUrl(value);
  }
}
