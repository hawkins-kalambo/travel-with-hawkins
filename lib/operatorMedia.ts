import "server-only";

import { randomUUID } from "crypto";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import type { DecodedImage } from "@/lib/imageUpload";

// Private bucket (see 2026_12_06_operator_media.sql): files are only ever
// readable through short-lived signed URLs, so pending/rejected images are
// never public.
const BUCKET = "operator-media";

export async function storeOperatorImage(
  operatorId: string,
  folder: "logo" | `vehicles/${string}`,
  image: DecodedImage
): Promise<string | null> {
  const path = `${operatorId}/${folder}/${randomUUID()}.${image.ext}`;
  const { error } = await supabaseAdmin.storage.from(BUCKET).upload(path, image.buffer, {
    contentType: image.mime,
    upsert: false,
  });
  if (error) {
    console.error("Operator image upload failed", error.message);
    return null;
  }
  return path;
}

export async function removeOperatorImages(paths: (string | null | undefined)[]): Promise<void> {
  const list = paths.filter((path): path is string => Boolean(path));
  if (!list.length) return;
  const { error } = await supabaseAdmin.storage.from(BUCKET).remove(list);
  if (error) console.warn("Failed to remove operator images", error.message);
}

// Default 1 hour: long enough for a page view, short enough not to become a
// permanent public link.
export async function signOperatorImages(paths: string[], expiresInSeconds = 3600): Promise<Map<string, string>> {
  const unique = Array.from(new Set(paths.filter(Boolean)));
  const out = new Map<string, string>();
  if (!unique.length) return out;
  const { data, error } = await supabaseAdmin.storage.from(BUCKET).createSignedUrls(unique, expiresInSeconds);
  if (error) {
    console.warn("Failed to sign operator images", error.message);
    return out;
  }
  for (const item of data ?? []) {
    if (item.path && item.signedUrl) out.set(item.path, item.signedUrl);
  }
  return out;
}
