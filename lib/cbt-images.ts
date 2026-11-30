import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";

const BUCKET = "cbt-images";
const LIMIT = 5 * 1024 * 1024;

// Call only after server-side assessment authorization and mutation checks.
export async function uploadCbtImage(db: SupabaseClient, assessmentId: string, file: File) {
  if (!/^[0-9a-f-]{36}$/i.test(assessmentId)) throw new Error("Invalid assessment ID");
  if (!file.size || file.size > LIMIT) throw new Error("Image must be between 1 byte and 5 MB");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const png = bytes.length >= 8 && [137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v);
  const jpeg = bytes.length >= 3 && bytes[0]===255 && bytes[1]===216 && bytes[2]===255;
  const webp = bytes.length >= 12 && String.fromCharCode(...bytes.slice(0,4))==="RIFF" && String.fromCharCode(...bytes.slice(8,12))==="WEBP";
  const format = png ? {ext:"png",mime:"image/png"} : jpeg ? {ext:"jpg",mime:"image/jpeg"} : webp ? {ext:"webp",mime:"image/webp"} : null;
  if (!format || file.type !== format.mime) throw new Error("Choose a valid PNG, JPEG or WebP image");
  const path = assessmentId + "/" + randomUUID() + "." + format.ext;
  const {error} = await db.storage.from(BUCKET).upload(path, bytes, {contentType:format.mime,upsert:false});
  if(error) throw new Error("Unable to store question image");
  return path;
}
