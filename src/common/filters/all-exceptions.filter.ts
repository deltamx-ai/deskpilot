import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { Response } from 'express';
import { JsonLogger } from '../logger/json.logger.js';
import type { RequestWithId } from '../middleware/request-id.middleware.js';

interface ErrorDetails {
  error: string;
  message: string | string[];
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  constructor(private readonly logger: JsonLogger) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const response = http.getResponse<Response>();
    const request = http.getRequest<RequestWithId>();

    const statusCode =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;
    const { error, message } = this.extractDetails(exception, statusCode);
    const requestId = request.requestId ?? 'unknown';
    const path = request.originalUrl?.split('?')[0] ?? request.url;

    const payload = {
      statusCode,
      error,
      message,
      requestId,
      timestamp: new Date().toISOString(),
      path,
    };

    const logPayload = {
      event: 'http_exception',
      requestId,
      method: request.method,
      path,
      statusCode,
      error,
      message: Array.isArray(message) ? message.join('; ') : message,
    };

    if (statusCode >= 500) {
      this.logger.error(
        logPayload,
        exception instanceof Error ? exception.stack : undefined,
        'ExceptionFilter',
      );
    }

    if (response.headersSent) {
      return;
    }

    response.status(statusCode).json(payload);
  }

  private extractDetails(exception: unknown, statusCode: number): ErrorDetails {
    if (statusCode >= 500) {
      return {
        error: 'Internal Server Error',
        // Never leak internal errors or stack traces to API clients.
        message: 'Internal server error',
      };
    }

    if (!(exception instanceof HttpException)) {
      return {
        error: 'Internal Server Error',
        // Never leak internal errors or stack traces to API clients.
        message: 'Internal server error',
      };
    }

    const body = exception.getResponse();

    if (typeof body === 'string') {
      return { error: exception.name, message: body };
    }

    if (body && typeof body === 'object') {
      const record = body as Record<string, unknown>;
      const message =
        typeof record.message === 'string' || Array.isArray(record.message)
          ? (record.message as string | string[])
          : exception.message;

      return {
        error: typeof record.error === 'string' ? record.error : exception.name,
        message,
      };
    }

    return {
      error: exception.name,
      message: exception.message,
    };
  }
}
