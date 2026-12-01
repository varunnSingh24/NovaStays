/**
 * Storage abstraction. Production uses Supabase Storage; tests use memory.
 * Buckets (created by the *_supabase_storage migration):
 *   photos      public   processed AVIF/WebP variants, cached forever (versioned keys)
 *   originals   private  uploaded originals, kept so variants can be regenerated
 *   guest-docs  private  ID documents (Phase 5)
 *   invoices    private  GST invoice PDFs (Phase 6), served only through an owner check
 */
export type Bucket = "photos" | "originals" | "guest-docs" | "invoices";

/**
 * Where the browser should send a file. File bodies never pass through our
 * server functions (Vercel's request-body limit would break 20 MB phone photos).
 */
export type UploadTarget =
  | {
      kind: "tus";
      /** Supabase resumable-upload endpoint. The browser authenticates with the admin's own session token. */
      endpoint: string;
      bucket: Bucket;
      objectName: string;
      contentType: string;
      /** Supabase requires exactly 6 MB chunks. */
      chunkSize: number;
    }
  | { kind: "put"; url: string; headers: Record<string, string> };

export interface StorageDriver {
  readonly name: string;
  uploadTarget(bucket: Bucket, key: string, contentType: string): Promise<UploadTarget>;
  put(bucket: Bucket, key: string, body: Buffer, opts: { contentType: string; cacheControl?: string }): Promise<void>;
  get(bucket: Bucket, key: string): Promise<Buffer>;
  /** Size in bytes, or null if the object doesn't exist. */
  stat(bucket: Bucket, key: string): Promise<{ size: number } | null>;
  remove(bucket: Bucket, keys: string[]): Promise<void>;
  /** Keys under a prefix (used to clean up old variant versions). */
  list(bucket: Bucket, prefix: string): Promise<string[]>;
  /**
   * A one-time signed upload for exactly this key (no session needed): guests
   * upload ID documents straight to the private bucket with it. Valid ~2 hours,
   * can't overwrite an existing object.
   */
  signedUpload(bucket: Bucket, key: string, contentType: string): Promise<UploadTarget>;
  /** Short-lived URL for a private object (download original, view ID document). */
  signedUrl(bucket: Bucket, key: string, expiresInSeconds: number, downloadName?: string): Promise<string>;
}
