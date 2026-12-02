import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { EmbeddingModule } from '../infrastructure/ai/embedding.module.js';
import { StorageModule } from '../infrastructure/storage/storage.module.js';
import { UsageModule } from '../usage/usage.module.js';
import { IngestionRepository } from './ingestion.repository.js';
import { IngestionService } from './ingestion.service.js';

@Module({
  imports: [DatabaseModule, StorageModule, EmbeddingModule, UsageModule],
  providers: [IngestionRepository, IngestionService],
  exports: [IngestionRepository, IngestionService],
})
export class IngestionModule {}
