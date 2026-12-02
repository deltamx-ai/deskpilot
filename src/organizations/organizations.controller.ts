import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { UserView } from '../users/users.types.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { CreateOrganizationDto } from './dto/create-organization.dto.js';
import { OrganizationResponseDto } from './dto/organization-response.dto.js';
import { UpdateOrganizationDto } from './dto/update-organization.dto.js';
import { OrganizationsService } from './organizations.service.js';

@ApiTags('organizations')
@ApiBearerAuth()
@Controller('organizations')
export class OrganizationsController {
  constructor(private readonly organizationsService: OrganizationsService) {}

  @Post()
  @ApiOperation({ summary: 'Create an organization and become its owner' })
  @ApiCreatedResponse({ type: OrganizationResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid request body' })
  @ApiConflictResponse({ description: 'Organization slug is already in use' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid access token' })
  async create(
    @CurrentUser() user: UserView,
    @Body() dto: CreateOrganizationDto,
  ): Promise<OrganizationResponseDto> {
    const access = await this.organizationsService.create(user.id, dto);
    return OrganizationResponseDto.from(access);
  }

  @Get()
  @ApiOperation({ summary: 'List organizations for the current user' })
  @ApiOkResponse({ type: [OrganizationResponseDto] })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid access token' })
  async list(
    @CurrentUser() user: UserView,
  ): Promise<OrganizationResponseDto[]> {
    const accesses = await this.organizationsService.list(user.id);
    return accesses.map((access) => OrganizationResponseDto.from(access));
  }

  @Get(':organizationId')
  @ApiOperation({ summary: 'Get an organization by id' })
  @ApiOkResponse({ type: OrganizationResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid organization id' })
  @ApiNotFoundResponse({
    description: 'Organization not found or not accessible',
  })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid access token' })
  async get(
    @CurrentUser() user: UserView,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
  ): Promise<OrganizationResponseDto> {
    const access = await this.organizationsService.get(organizationId, user.id);
    return OrganizationResponseDto.from(access);
  }

  @Patch(':organizationId')
  @ApiOperation({ summary: 'Update organization name or slug' })
  @ApiOkResponse({ type: OrganizationResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid organization id or body' })
  @ApiForbiddenResponse({ description: 'Owner or admin role required' })
  @ApiNotFoundResponse({
    description: 'Organization not found or not accessible',
  })
  @ApiConflictResponse({ description: 'Organization slug is already in use' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid access token' })
  async update(
    @CurrentUser() user: UserView,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Body() dto: UpdateOrganizationDto,
  ): Promise<OrganizationResponseDto> {
    const access = await this.organizationsService.update(
      organizationId,
      user.id,
      dto,
    );
    return OrganizationResponseDto.from(access);
  }
}
