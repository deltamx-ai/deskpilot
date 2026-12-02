import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { StorageModule } from '../infrastructure/storage/storage.module.js';
import { QueueModule } from '../infrastructure/queue/queue.module.js';
import { KnowledgeBasesModule } from '../knowledge-bases/knowledge-bases.module.js';
import { WorkspacesModule } from '../workspaces/workspaces.module.js';
import { DocumentsController } from './documents.controller.js';
import { DocumentsRepository } from './documents.repository.js';
import { DocumentsService } from './documents.service.js';

@Module({
  imports: [
    DatabaseModule,
    WorkspacesModule,
    KnowledgeBasesModule,
    StorageModule,
    QueueModule,
  ],
  controllers: [DocumentsController],
  providers: [DocumentsRepository, DocumentsService],
  exports: [DocumentsRepository, DocumentsService],
})
export class DocumentsModule {}
