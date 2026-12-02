import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiNoContentResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { authThrottlePolicy } from './auth-throttle.policy.js';
import type { UserView } from '../users/users.types.js';
import { AuthService } from './auth.service.js';
import { CurrentUser } from './decorators/current-user.decorator.js';
import { Public } from './decorators/public.decorator.js';
import { AuthResponseDto } from './dto/auth-response.dto.js';
import { getRefreshCookieOptions, readCookie } from './refresh-token.utils.js';
import { RefreshSessionsService } from './refresh-sessions.service.js';
import { LoginDto } from './dto/login.dto.js';
import { RegisterDto } from './dto/register.dto.js';
import { UserResponseDto } from './dto/user-response.dto.js';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly refreshSessionsService: RefreshSessionsService,
    private readonly configService: ConfigService,
  ) {}

  @Public()
  @Throttle({
    default: {
      limit: () => authThrottlePolicy.limit,
      ttl: () => authThrottlePolicy.ttl,
    },
  })
  @Post('register')
  @ApiOperation({ summary: 'Register a new user' })
  @ApiCreatedResponse({ type: UserResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid request body' })
  @ApiConflictResponse({ description: 'Email is already registered' })
  async register(@Body() dto: RegisterDto): Promise<UserResponseDto> {
    const user = await this.authService.register(dto);
    return UserResponseDto.from(user);
  }

  @Public()
  @Throttle({
    default: {
      limit: () => authThrottlePolicy.limit,
      ttl: () => authThrottlePolicy.ttl,
    },
  })
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Login with email and password' })
  @ApiOkResponse({ type: AuthResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid request body' })
  @ApiUnauthorizedResponse({ description: 'Invalid email or password' })
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthResponseDto> {
    const result = await this.authService.login(dto);
    const refresh = await this.refreshSessionsService.create(result.user.id);
    this.setRefreshCookie(response, refresh.token);
    return AuthResponseDto.from(result);
  }

  @Public()
  @Throttle({
    default: {
      limit: () => authThrottlePolicy.limit,
      ttl: () => authThrottlePolicy.ttl,
    },
  })
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Rotate the refresh cookie and issue a new access token',
  })
  @ApiOkResponse({ type: AuthResponseDto })
  @ApiUnauthorizedResponse({
    description: 'Missing, expired, or reused refresh token',
  })
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthResponseDto> {
    const token = readCookie(request, this.refreshCookieName());

    if (!token) {
      throw new UnauthorizedException('Refresh token is missing');
    }

    const rotated = await this.refreshSessionsService.rotate(token);
    const tokens = await this.authService.issueAccessToken(rotated.user);
    this.setRefreshCookie(response, rotated.token);

    return AuthResponseDto.from({
      ...tokens,
      tokenType: 'Bearer',
      user: rotated.user,
    });
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Revoke the current refresh session and clear its cookie',
  })
  @ApiNoContentResponse({ description: 'Refresh session revoked' })
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const cookieName = this.refreshCookieName();
    const token = readCookie(request, cookieName);

    if (token) {
      await this.refreshSessionsService.revoke(token);
    }

    response.clearCookie(
      cookieName,
      getRefreshCookieOptions(this.configService),
    );
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get the currently authenticated user' })
  @ApiOkResponse({ type: UserResponseDto })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid access token' })
  me(@CurrentUser() user: UserView): UserResponseDto {
    return UserResponseDto.from(user);
  }

  private refreshCookieName(): string {
    return (
      this.configService.get<string>('REFRESH_COOKIE_NAME') ??
      'deskpilot_refresh'
    );
  }

  private setRefreshCookie(response: Response, token: string): void {
    response.cookie(
      this.refreshCookieName(),
      token,
      getRefreshCookieOptions(this.configService),
    );
  }
}
