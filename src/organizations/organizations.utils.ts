export function normalizeOrganizationSlug(slug: string): string {
  return slug.trim().toLowerCase();
}

export function normalizeOrganizationName(name: string): string {
  return name.trim();
}
