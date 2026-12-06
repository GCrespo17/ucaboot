import { API_URL } from "./config";

// coverUrl / imageUrl: absoluta (Supabase) o relativa (/api/files/…) en local.
export function mediaUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (/^https?:\/\//i.test(url)) return url;
  const path = url.startsWith("/") ? url : `/${url}`;
  return `${API_URL}${path}`;
}
