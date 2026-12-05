// Pure helpers for image uploads sent as data URLs (same transport as
// operator documents). Images only — never PDFs or SVG (SVG can carry
// script).
const IMAGE_MIME_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/webp": "webp",
};

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export type DecodedImage = { mime: string; ext: string; buffer: Buffer };

export function decodeImageDataUrl(value: unknown): { ok: true; image: DecodedImage } | { ok: false; error: string } {
  if (typeof value !== "string") return { ok: false, error: "file is required" };
  const match = value.match(/^data:([\w./+-]+);base64,(.+)$/);
  if (!match) return { ok: false, error: "File must be a PNG, JPEG or WEBP image" };
  const ext = IMAGE_MIME_EXT[match[1]];
  if (!ext) return { ok: false, error: "File must be a PNG, JPEG or WEBP image" };
  const buffer = Buffer.from(match[2], "base64");
  if (buffer.byteLength === 0) return { ok: false, error: "File is empty" };
  if (buffer.byteLength > MAX_IMAGE_BYTES) return { ok: false, error: "Image must be smaller than 5MB" };
  return { ok: true, image: { mime: match[1], ext, buffer } };
}
