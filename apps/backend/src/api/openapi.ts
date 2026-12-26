import { allEndpoints, buildOpenApi, productName } from '@app/contracts';

/** Without a name it describes the API as it is served over https. */
export const openApiDocument = (sessionCookie?: string) =>
  buildOpenApi(allEndpoints, { title: `${productName} API`, version: '1' }, sessionCookie);
