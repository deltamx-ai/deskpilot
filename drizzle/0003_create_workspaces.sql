ALTER TYPE "public"."organization_member_role" ADD VALUE 'knowledge_manager' BEFORE 'member';--> statement-breakpoint
ALTER TYPE "public"."organization_status" ADD VALUE 'archived' BEFORE 'suspended';--> statement-breakpoint
ALTER TABLE "organization_members" RENAME TO "workspace_members";--> statement-breakpoint
ALTER TABLE "organizations" RENAME TO "workspaces";--> statement-breakpoint
ALTER TABLE "workspace_members" RENAME COLUMN "organization_id" TO "workspace_id";--> statement-breakpoint
ALTER TABLE "workspaces" DROP CONSTRAINT "organizations_name_not_blank_check";--> statement-breakpoint
ALTER TABLE "workspaces" DROP CONSTRAINT "organizations_slug_normalized_check";--> statement-breakpoint
ALTER TABLE "workspace_members" DROP CONSTRAINT "organization_members_organization_id_organizations_id_fk";
--> statement-breakpoint
ALTER TABLE "workspace_members" DROP CONSTRAINT "organization_members_user_id_users_id_fk";
--> statement-breakpoint
DROP INDEX "organization_members_org_user_unique";--> statement-breakpoint
DROP INDEX "organization_members_user_idx";--> statement-breakpoint
DROP INDEX "organizations_slug_unique";--> statement-breakpoint
ALTER TABLE "workspace_members" ADD CONSTRAINT "workspace_members_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_members" ADD CONSTRAINT "workspace_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "workspace_members_workspace_user_unique" ON "workspace_members" USING btree ("workspace_id","user_id");--> statement-breakpoint
CREATE INDEX "workspace_members_user_idx" ON "workspace_members" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "workspaces_slug_unique" ON "workspaces" USING btree ("slug");--> statement-breakpoint
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_name_not_blank_check" CHECK (length(btrim("workspaces"."name")) > 0);--> statement-breakpoint
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_slug_normalized_check" CHECK ("workspaces"."slug" = lower(btrim("workspaces"."slug")));