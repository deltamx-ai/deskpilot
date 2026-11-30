import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import type { Response } from 'express';
import type { Observable } from 'rxjs';
import { JsonLogger } from '../logger/json.logger.js';
import type { RequestWithId } from '../middleware/request-id.middleware.js';

@Injectable()
export class RequestLoggingInterceptor implements NestInterceptor {
  constructor(private readonly logger: JsonLogger) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const request = http.getRequest<RequestWithId>();
    const response = http.getResponse<Response>();
    const startedAt = Date.now();

    // 'finish' is emitted after the exception filter has written the final
    // status, so error responses are logged with their real status code.
    response.once('finish', () => {
      this.logger.log(
        {
          event: 'http_request',
          requestId: request.requestId,
          method: request.method,
          path: request.originalUrl.split('?')[0],
          statusCode: response.statusCode,
          durationMs: Date.now() - startedAt,
        },
        'HTTP',
      );
    });

    return next.handle();
  }
}
