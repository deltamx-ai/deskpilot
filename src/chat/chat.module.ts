import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { LlmModule } from '../infrastructure/ai/llm.module.js';
import { KnowledgeBasesModule } from '../knowledge-bases/knowledge-bases.module.js';
import { RetrievalModule } from '../retrieval/retrieval.module.js';
import { WorkspacesModule } from '../workspaces/workspaces.module.js';
import { UsageModule } from '../usage/usage.module.js';
import { ChatController } from './chat.controller.js';
import { ChatRepository } from './chat.repository.js';
import { ChatService } from './chat.service.js';

@Module({
  imports: [
    DatabaseModule,
    WorkspacesModule,
    KnowledgeBasesModule,
    RetrievalModule,
    LlmModule,
    UsageModule,
  ],
  controllers: [ChatController],
  providers: [ChatRepository, ChatService],
  exports: [ChatRepository, ChatService],
})
export class ChatModule {}
