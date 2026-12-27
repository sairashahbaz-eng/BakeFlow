import type { WorkerBindings } from "../auth/index.ts";

export interface StoredObject {
  body: ReadableStream<Uint8Array>;
  size: number;
  httpMetadata?: {
    contentType?: string;
  };
}

function getSupabaseConfig(env: WorkerBindings) {
  const url = env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  const key = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const bucket = env.SUPABASE_STORAGE_BUCKET?.trim() || "bakeflow-media";

  if (!url || !key) {
    throw new Error("Server-side storage configuration is missing.");
  }

  return { url, key, bucket };
}

function objectUrl(url: string, bucket: string, key: string): string {
  const encodedBucket = encodeURIComponent(bucket);
  const encodedKey = key.split("/").map(encodeURIComponent).join("/");
  return `${url}/storage/v1/object/${encodedBucket}/${encodedKey}`;
}

export async function putStorageObject(
  env: WorkerBindings,
  key: string,
  bytes: Uint8Array,
  contentType: string
): Promise<void> {
  if (env.MEDIA) {
    await env.MEDIA.put(key, bytes, {
      httpMetadata: { contentType },
    });
    return;
  }

  const config = getSupabaseConfig(env);
  const response = await fetch(
    objectUrl(config.url, config.bucket, key),
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.key}`,
        apikey: config.key,
        "Content-Type": contentType,
        "x-upsert": "true",
      },
      body: bytes.buffer.slice(
        bytes.byteOffset,
        bytes.byteOffset + bytes.byteLength
      ) as ArrayBuffer,
    }
  );

  if (!response.ok) {
    throw new Error(`Storage upload failed (${response.status}).`);
  }
}

export async function getStorageObject(
  env: WorkerBindings,
  key: string
): Promise<StoredObject | null> {
  if (env.MEDIA) {
    const object = await env.MEDIA.get(key);
    if (!object) return null;

    return {
      body: object.body,
      size: object.size,
      httpMetadata: object.httpMetadata,
    };
  }

  const config = getSupabaseConfig(env);
  const response = await fetch(
    objectUrl(config.url, config.bucket, key),
    {
      headers: {
        Authorization: `Bearer ${config.key}`,
        apikey: config.key,
      },
    }
  );

  if (response.status === 404) return null;

  if (!response.ok || !response.body) {
    throw new Error(`Storage download failed (${response.status}).`);
  }

  const contentLength = response.headers.get("content-length");
  const parsedSize =
    contentLength === null ? Number.NaN : Number(contentLength);

  return {
    body: response.body,
    size:
      Number.isSafeInteger(parsedSize) && parsedSize >= 0
        ? parsedSize
        : -1,
    httpMetadata: {
      contentType: response.headers.get("content-type") ?? undefined,
    },
  };
}

export async function deleteStorageObject(
  env: WorkerBindings,
  key: string
): Promise<void> {
  if (env.MEDIA) {
    await env.MEDIA.delete(key);
    return;
  }

  const config = getSupabaseConfig(env);
  const response = await fetch(
    `${config.url}/storage/v1/object/${encodeURIComponent(config.bucket)}`,
    {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${config.key}`,
        apikey: config.key,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ prefixes: [key] }),
    }
  );

  if (!response.ok) {
    throw new Error(`Storage delete failed (${response.status}).`);
  }
}
