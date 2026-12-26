import { type CallHandler, type ExecutionContext, type NestInterceptor } from '@nestjs/common';
import { map, type Observable } from 'rxjs';
import { endpointOf } from './route';

/** Sends only what the endpoint declares: fields outside the response schema never leave the process. */
export class ResponseInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const endpoint = endpointOf(context.getHandler());
    if (!endpoint) return next.handle();
    return next.handle().pipe(
      map((result: unknown) => {
        const parsed = endpoint.schemas.response?.safeParse(result);
        if (!parsed || parsed.success) return parsed?.data;
        const problems = parsed.error.issues.map(({ path, message }) => `${path.join('.')}: ${message}`);
        throw new Error(
          `Result of ${endpoint.method} ${endpoint.path} does not fit its schema (${problems.join('; ')})`,
        );
      }),
    );
  }
}
