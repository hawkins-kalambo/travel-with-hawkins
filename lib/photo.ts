/**
 * A photo from a phone, made small enough to send on a slow connection: at
 * most 900 pixels wide or high, as a JPEG data address. Runs in the browser.
 */
export async function shrinkPhoto(file: File, longest = 900): Promise<string> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error("Choose a JPG, PNG or WebP photo.");
  const picture = await createImageBitmap(file).catch(() => null);
  if (!picture) throw new Error("We could not open that photo. Try another one.");
  const scale = Math.min(1, longest / Math.max(picture.width, picture.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(picture.width * scale));
  canvas.height = Math.max(1, Math.round(picture.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This phone can't prepare the photo. Try another browser.");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  return canvas.toDataURL("image/jpeg", 0.86);
}
