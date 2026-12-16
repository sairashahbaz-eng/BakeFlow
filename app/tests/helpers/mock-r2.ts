/** Create an in-memory R2Bucket test double supporting put, get, and delete. */
export function createTestR2(): {
  bucket: R2Bucket;
  objects: Map<string, { bytes: Uint8Array; contentType?: string }>;
} {
  const objects = new Map<string, { bytes: Uint8Array; contentType?: string }>();

  const bucket = {
    async put(
      key: string,
      value: ReadableStream | ArrayBuffer | ArrayBufferView | string | Blob,
      options?: R2PutOptions
    ) {
      let bytes: Uint8Array;
      if (value instanceof Uint8Array) {
        bytes = new Uint8Array(value);
      } else if (value instanceof ArrayBuffer) {
        bytes = new Uint8Array(value);
      } else if (ArrayBuffer.isView(value)) {
        bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
      } else if (typeof value === "string") {
        bytes = new TextEncoder().encode(value);
      } else {
        bytes = new Uint8Array(await new Response(value).arrayBuffer());
      }

      const contentType =
        options?.httpMetadata && !(options.httpMetadata instanceof Headers)
          ? options.httpMetadata.contentType
          : undefined;

      objects.set(key, { bytes, contentType });
      return { key, size: bytes.byteLength } as unknown as R2Object;
    },

    async get(key: string) {
      const entry = objects.get(key);
      if (!entry) return null;
      return {
        key,
        size: entry.bytes.byteLength,
        body: new ReadableStream({
          start(controller) {
            controller.enqueue(entry.bytes);
            controller.close();
          },
        }),
        httpMetadata: entry.contentType ? { contentType: entry.contentType } : {},
      } as unknown as R2ObjectBody;
    },

    async delete(keys: string | string[]) {
      const list = Array.isArray(keys) ? keys : [keys];
      for (const k of list) {
        objects.delete(k);
      }
    },
  } as unknown as R2Bucket;

  return { bucket, objects };
}
