import { assertSellerAccount, type CatalogueClient } from "./seller-fields";

const BUCKET = "product-images";
const prefix = BUCKET + "/";
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const extensions = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as const;
const max = 8 * 1024 * 1024;
type Mime = keyof typeof extensions;
export function photoReference(seller: string, id: string, type: string) {
  if (!uuid.test(seller) || !uuid.test(id) || !Object.hasOwn(extensions, type))
    throw Error("invalid_photo");
  return prefix + seller + "/" + id + "." + extensions[type as Mime];
}
export function managedPath(ref: unknown, seller: string | null | undefined) {
  if (
    !seller ||
    !uuid.test(seller) ||
    typeof ref !== "string" ||
    !ref.startsWith(prefix + seller + "/")
  )
    return null;
  const path = ref.slice(prefix.length),
    file = path.slice(seller.length + 1),
    [id, ext, ...more] = file.split(".");
  if (!uuid.test(id) || more.length || !["jpg", "png", "webp"].includes(ext)) return null;
  return path;
}
export async function photoKind(file: Blob): Promise<Mime | null> {
  if (file.size < 12 || file.size > max || !Object.hasOwn(extensions, file.type)) return null;
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const starts = (codes: number[], position = 0) => codes.every((n, i) => n === head[i + position]);
  if (file.type === "image/jpeg" && starts([255, 216, 255])) return file.type;
  if (file.type === "image/png" && starts([137, 80, 78, 71, 13, 10, 26, 10])) return file.type;
  if (file.type === "image/webp" && starts([82, 73, 70, 70]) && starts([87, 69, 66, 80], 8))
    return file.type;
  return null;
}

/** Decode the chosen photo locally. Only the displayed pixels enter the
 * reviewed upload, without the source name or embedded EXIF/GPS data. */
export async function preparePhoto(file: File) {
  if (!(await photoKind(file))) throw Error("invalid_photo");
  const source = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = source;
    await img.decode();
    const w = img.naturalWidth,
      h = img.naturalHeight;
    if (!w || !h || w * h > 25_000_000 || w > 12000 || h > 12000) throw Error("invalid_dimensions");
    const scale = Math.min(1, 2400 / Math.max(w, h));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const context = canvas.getContext("2d");
    if (!context) throw Error("preview_unavailable");
    context.drawImage(img, 0, 0, canvas.width, canvas.height);
    const copy = await new Promise<Blob | null>((finish) =>
      canvas.toBlob(finish, "image/webp", 0.94),
    );
    if (!copy || !(await photoKind(copy))) throw Error("invalid_photo");
    return copy;
  } finally {
    URL.revokeObjectURL(source);
  }
}
export async function sendPhoto(db: CatalogueClient, seller: string, blob: Blob) {
  const type = await photoKind(blob);
  if (!type) throw Error("invalid_photo");
  const ref = photoReference(seller, crypto.randomUUID(), type);
  const path = managedPath(ref, seller)!;
  await assertSellerAccount(db, seller);
  const { data, error } = await db.storage
    .from(BUCKET)
    .upload(path, blob, { contentType: type, upsert: false });
  if (error || data?.path !== path) throw Error("upload_unconfirmed");
  await assertSellerAccount(db, seller);
  return ref;
}
export async function readPhoto(db: CatalogueClient, seller: string, ref: string) {
  const path = managedPath(ref, seller);
  if (!path) throw Error("invalid_reference");
  const { data, error } = await db.storage.from(BUCKET).download(path);
  const type = !error && data ? await photoKind(data) : null;
  if (!type || !data || !path.endsWith("." + extensions[type])) throw Error("photo_unavailable");
  return data;
}
