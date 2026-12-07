/**
 * Normalizes HTTPS image URLs for safe inline rendering, automatically converting
 * Google Drive file-share links into direct thumbnail image URLs.
 */
export function resolveImageAssetUrl(raw?: string | null): string {
  const trimmed = (raw || "").trim();
  if (!/^https:\/\/.+/i.test(trimmed)) return "";

  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (host === "drive.google.com" || host === "docs.google.com") {
      // Match /file/d/<FILE_ID>/view or /d/<FILE_ID>/...
      const pathMatch = /\/d\/([a-zA-Z0-9_-]{10,})/.exec(parsed.pathname);
      const id = pathMatch?.[1] || parsed.searchParams.get("id") || "";
      if (id && /^[a-zA-Z0-9_-]{10,}$/.test(id)) {
        return `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w1000`;
      }
    }
  } catch {
    return "";
  }

  return trimmed;
}
