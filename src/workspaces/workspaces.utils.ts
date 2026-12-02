export function normalizeWorkspaceSlug(slug: string): string {
  return slug.trim().toLowerCase();
}

export function normalizeWorkspaceName(name: string): string {
  return name.trim();
}
