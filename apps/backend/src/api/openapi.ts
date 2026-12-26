import { allEndpoints, buildOpenApi, productName } from '@app/contracts';

export const openApiDocument = () => buildOpenApi(allEndpoints, { title: `${productName} API`, version: '1' });
