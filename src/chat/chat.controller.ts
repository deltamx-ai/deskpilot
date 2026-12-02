import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import type { UserView } from '../users/users.types.js';
import { ChatService } from './chat.service.js';
import {
  AskResponseDto,
  ConversationResponseDto,
  MessageResponseDto,
  SourceResponseDto,
} from './dto/chat-response.dto.js';
import { CreateConversationDto } from './dto/create-conversation.dto.js';
import { CreateMessageDto } from './dto/create-message.dto.js';

@ApiTags('conversations')
@ApiBearerAuth()
@Controller('workspaces/:workspaceId')
export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  @Post('conversations')
  @ApiOperation({
    summary: 'Create a conversation bound to one knowledge base',
  })
  @ApiCreatedResponse({ type: ConversationResponseDto })
  async createConversation(
    @CurrentUser() user: UserView,
    @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string,
    @Body() dto: CreateConversationDto,
  ): Promise<ConversationResponseDto> {
    return ConversationResponseDto.from(
      await this.chatService.createConversation(workspaceId, user.id, dto),
    );
  }

  @Get('conversations')
  @ApiOperation({ summary: 'List the current user conversations' })
  @ApiOkResponse({ type: [ConversationResponseDto] })
  async listConversations(
    @CurrentUser() user: UserView,
    @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string,
  ): Promise<ConversationResponseDto[]> {
    const rows = await this.chatService.listConversations(workspaceId, user.id);
    return rows.map((row) => ConversationResponseDto.from(row));
  }

  @Get('conversations/:conversationId')
  @ApiOperation({ summary: 'Get a conversation' })
  @ApiOkResponse({ type: ConversationResponseDto })
  async getConversation(
    @CurrentUser() user: UserView,
    @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string,
    @Param('conversationId', new ParseUUIDPipe()) conversationId: string,
  ): Promise<ConversationResponseDto> {
    return ConversationResponseDto.from(
      await this.chatService.getConversation(
        workspaceId,
        conversationId,
        user.id,
      ),
    );
  }

  @Get('conversations/:conversationId/messages')
  @ApiOperation({ summary: 'List conversation messages' })
  @ApiOkResponse({ type: [MessageResponseDto] })
  async listMessages(
    @CurrentUser() user: UserView,
    @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string,
    @Param('conversationId', new ParseUUIDPipe()) conversationId: string,
  ): Promise<MessageResponseDto[]> {
    const rows = await this.chatService.listMessages(
      workspaceId,
      conversationId,
      user.id,
    );
    return rows.map((row) => MessageResponseDto.from(row));
  }

  @Post('conversations/:conversationId/messages')
  @ApiOperation({ summary: 'Ask a grounded question and generate an answer' })
  @ApiCreatedResponse({ type: AskResponseDto })
  async ask(
    @CurrentUser() user: UserView,
    @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string,
    @Param('conversationId', new ParseUUIDPipe()) conversationId: string,
    @Body() dto: CreateMessageDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ): Promise<AskResponseDto> {
    const result = await this.chatService.ask(
      workspaceId,
      conversationId,
      user.id,
      dto,
      idempotencyKey,
    );

    return AskResponseDto.from(
      result.userMessage,
      result.assistantMessage,
      result.sources,
      result.usage,
    );
  }

  @Get('messages/:messageId/sources/:sourceId')
  @ApiOperation({ summary: 'Get a verified answer source' })
  @ApiOkResponse({ type: SourceResponseDto })
  async getSource(
    @CurrentUser() user: UserView,
    @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string,
    @Param('messageId', new ParseUUIDPipe()) messageId: string,
    @Param('sourceId', new ParseUUIDPipe()) sourceId: string,
  ): Promise<SourceResponseDto> {
    return SourceResponseDto.from(
      await this.chatService.getSource(
        workspaceId,
        messageId,
        sourceId,
        user.id,
      ),
    );
  }
}
