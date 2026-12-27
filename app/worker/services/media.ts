import { deleteStorageObject, getStorageObject, putStorageObject } from "./storage.ts";
import type { OwnerBakeryRecord } from "../../shared/bakery.ts";
import {
  MAX_IMAGE_BYTES,
  OwnerMediaUploadKindSchema,
  type AllowedImageMime,
  type MediaRecord,
  type OwnerUploadKind,
} from "../../shared/catalog.ts";
import { getPlanLimits } from "../../shared/plans.ts";
import type { WorkerBindings } from "../auth/index.ts";
import {
  deleteMediaRowForBakery,
  findMediaByIdForBakery,
  insertMediaRow,
} from "../db/media.ts";
import { BakeryForbiddenError } from "../db/bakeries.ts";

export class MediaValidationError extends Error {
  readonly status: 413 | 422;
  readonly code: string;

  constructor(status: 413 | 422, code: string, message: string) {
    super(message);
    this.name = "MediaValidationError";
    this.status = status;
    this.code = code;
  }
}

export interface DetectedImage {
  mime: AllowedImageMime;
  ext: "jpg" | "png" | "webp";
}

/** Verify image magic bytes (JPEG, PNG, WebP), size limit (3 MiB), and claimed MIME. */
export function inspectImageSignature(
  bytes: Uint8Array,
  claimedMime?: string
): DetectedImage {
  if (bytes.byteLength === 0) {
    throw new MediaValidationError(422, "EMPTY_FILE", "Uploaded image file is empty.");
  }

  if (bytes.byteLength > MAX_IMAGE_BYTES) {
    throw new MediaValidationError(
      413,
      "FILE_TOO_LARGE",
      "Image exceeds the maximum allowed size of 3 MiB."
    );
  }

  let detected: DetectedImage | null = null;

  // JPEG: FF D8 FF
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    detected = { mime: "image/jpeg", ext: "jpg" };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  else if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    detected = { mime: "image/png", ext: "png" };
  }
  // WebP: RIFF....WEBP
  else if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    detected = { mime: "image/webp", ext: "webp" };
  }

  if (!detected) {
    throw new MediaValidationError(
      422,
      "INVALID_FILE_SIGNATURE",
      "Only valid JPEG, PNG, or WebP images are supported."
    );
  }

  const normalizedClaim = claimedMime?.trim().toLowerCase() ?? "";
  if (
    normalizedClaim &&
    normalizedClaim !== "application/octet-stream" &&
    normalizedClaim !== detected.mime
  ) {
    throw new MediaValidationError(
      422,
      "MIME_MISMATCH",
      `File contents (${detected.mime}) do not match declared type (${normalizedClaim}).`
    );
  }

  return detected;
}

/** Validate, store in R2 MEDIA, and record metadata in D1 with orphan cleanup on failure. */
export async function uploadOwnerMedia(
  env: WorkerBindings,
  bakery: OwnerBakeryRecord,
  input: {
    file: File;
    rawKind: string;
    caption?: string;
  }
): Promise<MediaRecord> {
  if (bakery.status === "suspended") {
    throw new BakeryForbiddenError(
      "STORE_SUSPENDED",
      "Suspended stores cannot upload media until reinstated."
    );
  }

  const parsedKind = OwnerMediaUploadKindSchema.safeParse(input.rawKind);
  if (!parsedKind.success) {
    throw new MediaValidationError(
      422,
      "INVALID_MEDIA_KIND",
      "Allowed media kinds are logo, banner, product, or gallery."
    );
  }
  const kind: OwnerUploadKind = parsedKind.data;

  if (kind === "gallery" && !getPlanLimits(bakery.plan).galleryEnabled) {
    throw new BakeryForbiddenError(
      "PLAN_UPGRADE_REQUIRED",
      "Gallery uploads require Pro or Premium plan."
    );
  }

  if (input.file.size > MAX_IMAGE_BYTES) {
    throw new MediaValidationError(
      413,
      "FILE_TOO_LARGE",
      "Image exceeds the maximum allowed size of 3 MiB."
    );
  }

  const rawBytes = new Uint8Array(await input.file.arrayBuffer());
  const { mime, ext } = inspectImageSignature(rawBytes, input.file.type);

  const id = `med_${crypto.randomUUID().replace(/-/g, "")}`;
  const objectKey = `bakeries/${bakery.id}/${kind}/${id}.${ext}`;
  const createdAt = new Date().toISOString();
  const caption = (input.caption ?? "").trim().slice(0, 140);

  

  await putStorageObject(env, objectKey, rawBytes, mime);

  try {
    return await insertMediaRow(env.DB, {
      id,
      bakeryId: bakery.id,
      kind,
      objectKey,
      mime,
      bytes: rawBytes.byteLength,
      caption,
      createdAt,
    });
  } catch (err) {
    // R2 and D1 do not share a transaction; clean up the new unreferenced R2 object.
    await deleteStorageObject(env, objectKey).catch(() => {});
    throw err;
  }
}

/** Stream a verified R2 media object with safe headers, or return 404 JSON if missing. */
export async function streamAuthorizedMedia(
  env: WorkerBindings,
  media: MediaRecord,
  cacheControl: string
): Promise<Response> {
  const object = await getStorageObject(env, media.objectKey);
  if (!object) {
    return Response.json(
      {
        error: {
          code: "NOT_FOUND",
          message: "Media bytes were not found in storage.",
        },
      },
      { status: 404 }
    );
  }

  const headers = new Headers();
  headers.set("Content-Type", media.mime);
  if (object.size >= 0) {
    headers.set("Content-Length", String(object.size));
  }
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Cache-Control", cacheControl);

  return new Response(object.body, {
    status: 200,
    headers,
  });
}

/** Delete an owner's media record and remove its R2 object. */
export async function removeOwnerMedia(
  env: WorkerBindings,
  bakery: OwnerBakeryRecord,
  mediaId: string
): Promise<boolean> {
  if (bakery.status === "suspended") {
    throw new BakeryForbiddenError(
      "STORE_SUSPENDED",
      "Suspended stores cannot delete media until reinstated."
    );
  }

  const deleted = await deleteMediaRowForBakery(env.DB, bakery.id, mediaId);
  if (!deleted) {
    return false;
  }

  await deleteStorageObject(env, deleted.objectKey).catch(() => {});
  return true;
}

/** Verify a media ID belongs to the given bakery and matches the expected purpose kind. */
export async function assertScopedMediaKind(
  db: D1Database,
  bakeryId: string,
  mediaId: string,
  expectedKind: OwnerUploadKind
): Promise<MediaRecord> {
  const media = await findMediaByIdForBakery(db, bakeryId, mediaId);
  if (!media) {
    throw new MediaNotFoundOrForeignError();
  }
  if (media.kind !== expectedKind) {
    throw new MediaValidationError(
      422,
      "INVALID_MEDIA_KIND",
      `Selected media has kind "${media.kind}" but "${expectedKind}" is required.`
    );
  }
  return media;
}

export class MediaNotFoundOrForeignError extends Error {
  constructor() {
    super("Referenced media was not found for this bakery.");
    this.name = "MediaNotFoundOrForeignError";
  }
}
