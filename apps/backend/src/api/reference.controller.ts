import { AuthCookies } from '@app/auth';
import { productName } from '@app/contracts';
import { Internal, isHardened, notFound } from '@app/core';
import { Controller, Get, Header } from '@nestjs/common';
import { openApiDocument } from './openapi';

const cdn = 'https://cdn.jsdelivr.net';
const swagger = `${cdn}/npm/swagger-ui-dist@5.36.0`;

const page = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${productName} API</title>
    <link rel="stylesheet" href="${swagger}/swagger-ui.css" crossorigin="anonymous"
      integrity="sha384-z/AtSaOHGn5MJ5auAHXUypohywlIWLBZo1jeGmhdpVIbCnFhxAH92cwdV41oyINc" />
  </head>
  <body>
    <div id="reference"></div>
    <script src="${swagger}/swagger-ui-bundle.js" crossorigin="anonymous"
      integrity="sha384-fUpRgC19yPykTqzdrUbdAg8NTiu16NEKf9U12J+IJWCg8/1mEI8f2+PEIz60Wyd+"></script>
    <script>SwaggerUIBundle({ url: '/api/openapi.json', dom_id: '#reference' });</script>
  </body>
</html>`;

/** For development only: a hardened process answers as if these addresses did not exist. */
@Internal()
@Controller('api')
export class ReferenceController {
  constructor(private readonly cookies: AuthCookies) {}

  @Get('openapi.json')
  document() {
    if (isHardened()) throw notFound();
    return openApiDocument(this.cookies.sessionName);
  }

  /** Sign in with `POST /api/auth/login` on the page and every other request uses that session. */
  @Get('docs')
  @Header('content-type', 'text/html; charset=utf-8')
  @Header(
    'content-security-policy',
    `default-src 'none'; connect-src 'self'; img-src data:; script-src 'unsafe-inline' ${cdn}; style-src 'unsafe-inline' ${cdn}`,
  )
  page() {
    if (isHardened()) throw notFound();
    return page;
  }
}
