import { allEndpoints } from '@app/contracts';
import { expect, it } from 'vitest';
import { openApiDocument } from './openapi';

const document = openApiDocument();

function* refsIn(value: unknown): Generator<string> {
  if (typeof value !== 'object' || value === null) return;
  for (const [key, child] of Object.entries(value)) {
    if (key === '$ref' && typeof child === 'string') yield child;
    else yield* refsIn(child);
  }
}

const resolve = (pointer: string) =>
  pointer
    .slice(2)
    .split('/')
    .reduce<unknown>(
      (node, key) => (typeof node === 'object' && node !== null ? Reflect.get(node, key) : undefined),
      document,
    );

it('has an operation for every endpoint, and every path parameter is described', () => {
  for (const { method, path } of allEndpoints) {
    const template = path.replace(/:(\w+)/g, '{$1}');
    const operation = document.paths[template]?.[method.toLowerCase()] as {
      operationId: string;
      responses: object;
      parameters: { name: string; in: string }[];
    };
    expect(operation, `${method} ${path}`).toMatchObject({ operationId: expect.any(String), responses: {} });
    const described = operation.parameters.filter((parameter) => parameter.in === 'path').map(({ name }) => `:${name}`);
    expect(described, `${method} ${path}`).toEqual(path.match(/:\w+/g) ?? []);
  }
});

it('refers only to schemas it contains', () => {
  const refs = new Set(refsIn(document));
  expect(refs.size).toBeGreaterThan(0);
  for (const ref of refs) expect(resolve(ref), ref).toBeTypeOf('object');
});
