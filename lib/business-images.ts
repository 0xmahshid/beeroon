export function getBusinessImageUrl(imageUrl: string | null | undefined, socialLinks: unknown): string | null {
  if (imageUrl) return imageUrl;
  if (socialLinks && typeof socialLinks === "object" && !Array.isArray(socialLinks)) {
    const value = (socialLinks as Record<string, unknown>)._image_url;
    if (typeof value === "string" && value.trim()) return value;
  }
  return null;
}
