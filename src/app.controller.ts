import { Body, Controller, Get, Post } from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Public } from './auth/decorators/public.decorator.js';
import { EchoDto } from './common/dto/echo.dto.js';
import { AppService } from './app.service.js';

@Public()
@ApiTags('app')
@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  @ApiOperation({ summary: 'Health-ish root endpoint' })
  @ApiOkResponse({ description: 'Returns the default welcome message' })
  getHello(): string {
    return this.appService.getHello();
  }

  @Post('echo')
  @ApiOperation({
    summary: 'Validation smoke-test endpoint',
    description:
      'Used by E2E tests to verify the global ValidationPipe and unified error format.',
  })
  @ApiCreatedResponse({ description: 'Echoes the validated message' })
  echo(@Body() dto: EchoDto): { message: string; tag: string | null } {
    return {
      message: dto.message,
      tag: dto.tag ?? null,
    };
  }
}
