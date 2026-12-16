import type { AllowedImageMime, MediaKind, MediaRecord } from "../../shared/catalog.ts";

interface MediaRow {
  id: string;
  bakery_id: string;
  kind: MediaKind;
  object_key: string;
  mime: AllowedImageMime;
  bytes: number;
  caption: string;
  created_at: string;
}

function mapMediaRow(row: MediaRow): MediaRecord {
  return {
    id: row.id,
    bakeryId: row.bakery_id,
    kind: row.kind,
    objectKey: row.object_key,
    mime: row.mime,
    bytes: Number(row.bytes),
    caption: row.caption,
    createdAt: row.created_at,
  };
}

/** Insert a new media metadata row into D1. */
export async function insertMediaRow(
  db: D1Database,
  record: MediaRecord
): Promise<MediaRecord> {
  await db
    .prepare(
      `INSERT INTO media (id, bakery_id, kind, object_key, mime, bytes, caption, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      record.id,
      record.bakeryId,
      record.kind,
      record.objectKey,
      record.mime,
      record.bytes,
      record.caption,
      record.createdAt
    )
    .run();

  return record;
}

/** Find one media row strictly scoped to the given bakery ID. */
export async function findMediaByIdForBakery(
  db: D1Database,
  bakeryId: string,
  mediaId: string
): Promise<MediaRecord | null> {
  const row = await db
    .prepare(
      `SELECT id, bakery_id, kind, object_key, mime, bytes, caption, created_at
       FROM media
       WHERE id = ? AND bakery_id = ?
       LIMIT 1`
    )
    .bind(mediaId, bakeryId)
    .first<MediaRow>();

  return row ? mapMediaRow(row) : null;
}

/** List media files owned by the given bakery, optionally filtered by kind. */
export async function listMediaForBakery(
  db: D1Database,
  bakeryId: string,
  kind?: MediaKind
): Promise<MediaRecord[]> {
  const res = kind
    ? await db
        .prepare(
          `SELECT id, bakery_id, kind, object_key, mime, bytes, caption, created_at
           FROM media
           WHERE bakery_id = ? AND kind = ?
           ORDER BY created_at DESC`
        )
        .bind(bakeryId, kind)
        .all<MediaRow>()
    : await db
        .prepare(
          `SELECT id, bakery_id, kind, object_key, mime, bytes, caption, created_at
           FROM media
           WHERE bakery_id = ?
           ORDER BY created_at DESC`
        )
        .bind(bakeryId)
        .all<MediaRow>();

  return (res.results ?? []).map(mapMediaRow);
}

/** Delete one scoped media row after detaching optional logo/banner references. */
export async function deleteMediaRowForBakery(
  db: D1Database,
  bakeryId: string,
  mediaId: string
): Promise<MediaRecord | null> {
  const existing = await findMediaByIdForBakery(db, bakeryId, mediaId);
  if (!existing) {
    return null;
  }

  await db.batch([
    db
      .prepare("UPDATE bakeries SET logo_id = NULL WHERE id = ? AND logo_id = ?")
      .bind(bakeryId, mediaId),
    db
      .prepare("UPDATE bakeries SET banner_id = NULL WHERE id = ? AND banner_id = ?")
      .bind(bakeryId, mediaId),
    db
      .prepare("UPDATE products SET image_id = NULL WHERE bakery_id = ? AND image_id = ?")
      .bind(bakeryId, mediaId),
    db
      .prepare("DELETE FROM media WHERE id = ? AND bakery_id = ?")
      .bind(mediaId, bakeryId),
  ]);

  return existing;
}
