import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { Public } from '../auth/decorators/public.decorator.js';
import { SkipThrottle } from '@nestjs/throttler';
import { HealthService, type ReadinessReport } from './health.service.js';

@Public()
@SkipThrottle()
@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get('live')
  @ApiOperation({ summary: 'Liveness probe (no external dependencies)' })
  @ApiOkResponse({ description: 'Application process is alive' })
  live(): {
    status: 'ok';
    timestamp: string;
    uptimeSeconds: number;
  } {
    return this.healthService.liveness();
  }

  @Get('ready')
  @ApiOperation({
    summary: 'Readiness probe (PostgreSQL and Redis required)',
  })
  @ApiOkResponse({ description: 'All required dependencies are reachable' })
  @ApiServiceUnavailableResponse({
    description: 'One or more required dependencies are unavailable',
  })
  async ready(
    @Res({ passthrough: true }) response: Response,
  ): Promise<ReadinessReport> {
    const report = await this.healthService.readiness();

    if (report.status !== 'ok') {
      response.status(HttpStatus.SERVICE_UNAVAILABLE);
    }

    return report;
  }
}
