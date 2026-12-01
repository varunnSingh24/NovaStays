import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import type { Bucket, StorageDriver, UploadTarget } from "./types";

const SIX_MB = 6 * 1024 * 1024;

export class SupabaseStorage implements StorageDriver {
  readonly name = "supabase";
  constructor(private baseUrl: string) {}

  private bucket(b: Bucket) {
    return supabaseAdmin().storage.from(b);
  }

  async uploadTarget(bucket: Bucket, key: string, contentType: string): Promise<UploadTarget> {
    return {
      kind: "tus",
      endpoint: `${this.baseUrl}/storage/v1/upload/resumable`,
      bucket,
      objectName: key,
      contentType,
      chunkSize: SIX_MB,
    };
  }

  async put(bucket: Bucket, key: string, body: Buffer, opts: { contentType: string; cacheControl?: string }) {
    const { error } = await this.bucket(bucket).upload(key, body, {
      contentType: opts.contentType,
      // supabase-js sends this as `max-age=<value>`. Variants are immutable (versioned keys).
      cacheControl: opts.cacheControl ?? "31536000",
      upsert: true,
    });
    if (error) throw new Error(`storage put ${bucket}/${key}: ${error.message}`);
  }

  async get(bucket: Bucket, key: string): Promise<Buffer> {
    const { data, error } = await this.bucket(bucket).download(key);
    if (error || !data) throw new Error(`storage get ${bucket}/${key}: ${error?.message ?? "no data"}`);
    return Buffer.from(await data.arrayBuffer());
  }

  async stat(bucket: Bucket, key: string) {
    const { data, error } = await this.bucket(bucket).info(key);
    if (error || !data) return null;
    return { size: Number(data.size ?? 0) };
  }

  async remove(bucket: Bucket, keys: string[]) {
    for (let i = 0; i < keys.length; i += 500) {
      const { error } = await this.bucket(bucket).remove(keys.slice(i, i + 500));
      if (error) throw new Error(`storage remove ${bucket}: ${error.message}`);
    }
  }

  async list(bucket: Bucket, prefix: string): Promise<string[]> {
    // Supabase lists one folder level at a time.
    const out: string[] = [];
    const walk = async (dir: string) => {
      const { data, error } = await this.bucket(bucket).list(dir, { limit: 1000 });
      if (error) throw new Error(`storage list ${bucket}/${dir}: ${error.message}`);
      for (const item of data ?? []) {
        const path = dir ? `${dir}/${item.name}` : item.name;
        if (item.id === null) await walk(path); // folder
        else out.push(path);
      }
    };
    await walk(prefix.replace(/\/$/, ""));
    return out;
  }

  async signedUpload(bucket: Bucket, key: string, contentType: string): Promise<UploadTarget> {
    const { data, error } = await this.bucket(bucket).createSignedUploadUrl(key, { upsert: false });
    if (error || !data) throw new Error(`storage signedUpload ${bucket}/${key}: ${error?.message}`);
    // The browser PUTs the file body to this URL (what supabase-js uploadToSignedUrl does).
    return { kind: "put", url: data.signedUrl, headers: { "content-type": contentType, "x-upsert": "false", "cache-control": "max-age=0" } };
  }

  async signedUrl(bucket: Bucket, key: string, expiresInSeconds: number, downloadName?: string) {
    const { data, error } = await this.bucket(bucket).createSignedUrl(key, expiresInSeconds, {
      download: downloadName ?? false,
    });
    if (error || !data) throw new Error(`storage signedUrl ${bucket}/${key}: ${error?.message}`);
    return data.signedUrl;
  }
}
