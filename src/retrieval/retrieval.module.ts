import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { EmbeddingModule } from '../infrastructure/ai/embedding.module.js';
import { RetrievalService } from './retrieval.service.js';

@Module({
  imports: [DatabaseModule, EmbeddingModule],
  providers: [RetrievalService],
  exports: [RetrievalService],
})
export class RetrievalModule {}
