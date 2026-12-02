CREATE UNIQUE INDEX "knowledge_bases_workspace_id_unique" ON "knowledge_bases" USING btree ("workspace_id","id");--> statement-breakpoint

CREATE UNIQUE INDEX "document_versions_document_id_unique" ON "document_versions" USING btree ("document_id","id");--> statement-breakpoint

CREATE UNIQUE INDEX "documents_workspace_id_unique" ON "documents" USING btree ("workspace_id","id");--> statement-breakpoint

ALTER TABLE "conversations" ADD CONSTRAINT "conversations_workspace_kb_fk" FOREIGN KEY ("workspace_id","knowledge_base_id") REFERENCES "public"."knowledge_bases"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint

ALTER TABLE "document_chunks" ADD CONSTRAINT "document_chunks_workspace_kb_fk" FOREIGN KEY ("workspace_id","knowledge_base_id") REFERENCES "public"."knowledge_bases"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint

ALTER TABLE "document_chunks" ADD CONSTRAINT "document_chunks_workspace_document_fk" FOREIGN KEY ("workspace_id","document_id") REFERENCES "public"."documents"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint

ALTER TABLE "document_chunks" ADD CONSTRAINT "document_chunks_document_version_fk" FOREIGN KEY ("document_id","document_version_id") REFERENCES "public"."document_versions"("document_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint

ALTER TABLE "documents" ADD CONSTRAINT "documents_workspace_kb_fk" FOREIGN KEY ("workspace_id","knowledge_base_id") REFERENCES "public"."knowledge_bases"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint

ALTER TABLE "ingestion_runs" ADD CONSTRAINT "ingestion_runs_workspace_document_fk" FOREIGN KEY ("workspace_id","document_id") REFERENCES "public"."documents"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint

ALTER TABLE "ingestion_runs" ADD CONSTRAINT "ingestion_runs_document_version_fk" FOREIGN KEY ("document_id","document_version_id") REFERENCES "public"."document_versions"("document_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
