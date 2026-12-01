import type { Bucket, StorageDriver, UploadTarget } from "./types";

/** In-memory storage for tests. */
export class MemoryStorage implements StorageDriver {
  readonly name = "memory";
  readonly objects = new Map<string, { body: Buffer; contentType: string; cacheControl?: string }>();
  private k = (b: Bucket, key: string) => `${b}/${key}`;

  async uploadTarget(bucket: Bucket, key: string): Promise<UploadTarget> {
    return { kind: "put", url: `memory://${bucket}/${key}`, headers: {} };
  }
  async signedUpload(bucket: Bucket, key: string, contentType: string): Promise<UploadTarget> {
    return { kind: "put", url: `memory://${bucket}/${key}?signed-upload`, headers: { "content-type": contentType } };
  }
  async put(bucket: Bucket, key: string, body: Buffer, opts: { contentType: string; cacheControl?: string }) {
    this.objects.set(this.k(bucket, key), { body: Buffer.from(body), ...opts });
  }
  async get(bucket: Bucket, key: string) {
    const o = this.objects.get(this.k(bucket, key));
    if (!o) throw new Error(`memory get ${bucket}/${key}: not found`);
    return o.body;
  }
  async stat(bucket: Bucket, key: string) {
    const o = this.objects.get(this.k(bucket, key));
    return o ? { size: o.body.length } : null;
  }
  async remove(bucket: Bucket, keys: string[]) {
    for (const key of keys) this.objects.delete(this.k(bucket, key));
  }
  async list(bucket: Bucket, prefix: string) {
    const p = this.k(bucket, prefix);
    return [...this.objects.keys()].filter((k) => k.startsWith(p)).map((k) => k.slice(bucket.length + 1));
  }
  async signedUrl(bucket: Bucket, key: string) {
    return `memory://${bucket}/${key}?signed`;
  }
}
