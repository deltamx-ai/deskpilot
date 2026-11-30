import { Injectable, type LoggerService } from '@nestjs/common';

type LogLevel = 'debug' | 'info' | 'warn' | 'error';

/**
 * Small JSON-line logger so logs can be shipped/parsed by an aggregator.
 * Request-scoped metadata is passed as an object message by the HTTP
 * interceptor/filter; request bodies and credentials are never logged.
 */
@Injectable()
export class JsonLogger implements LoggerService {
  log(message: unknown, context?: string): void {
    this.write('info', message, context);
  }

  error(message: unknown, stack?: string, context?: string): void {
    this.write('error', message, context, stack);
  }

  warn(message: unknown, context?: string): void {
    this.write('warn', message, context);
  }

  debug(message: unknown, context?: string): void {
    this.write('debug', message, context);
  }

  verbose(message: unknown, context?: string): void {
    this.write('debug', message, context);
  }

  fatal(message: unknown, context?: string): void {
    this.write('error', message, context);
  }

  private write(
    level: LogLevel,
    message: unknown,
    context?: string,
    stack?: string,
  ): void {
    const entry = {
      timestamp: new Date().toISOString(),
      level,
      ...(context ? { context } : {}),
      message: this.normalize(message),
      ...(stack ? { stack } : {}),
    };

    let line: string;

    try {
      line = JSON.stringify(entry);
    } catch {
      line = JSON.stringify({
        timestamp: new Date().toISOString(),
        level: 'error',
        context,
        message: 'Unable to serialize log entry',
      });
    }

    if (level === 'error') {
      process.stderr.write(`${line}\n`);
    } else {
      process.stdout.write(`${line}\n`);
    }
  }

  private normalize(value: unknown): unknown {
    if (value instanceof Error) {
      return {
        name: value.name,
        message: value.message,
        stack: value.stack,
      };
    }

    return value;
  }
}
