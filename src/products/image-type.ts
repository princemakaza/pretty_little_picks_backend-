/** Detects the type from the file's contents, because the name and type sent by the browser can be faked. */
export function detectImageType(data: Buffer): { ext: string; mime: string } | null {
  if (data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return { ext: "jpg", mime: "image/jpeg" };
  if (data.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")))
    return { ext: "png", mime: "image/png" };
  if (data.toString("latin1", 0, 4) === "RIFF" && data.toString("latin1", 8, 12) === "WEBP")
    return { ext: "webp", mime: "image/webp" };
  return null;
}
