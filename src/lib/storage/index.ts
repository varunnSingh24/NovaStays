import "server-only";
import { env } from "@/lib/env";
import { SupabaseStorage } from "./supabase";
import type { StorageDriver } from "./types";

let driver: StorageDriver | undefined;

export function storage(): StorageDriver {
  driver ??= new SupabaseStorage(env("supabase").NEXT_PUBLIC_SUPABASE_URL);
  return driver;
}

/** Tests swap in MemoryStorage. */
export function __setStorage(d: StorageDriver | undefined) {
  driver = d;
}

export type { Bucket, StorageDriver, UploadTarget } from "./types";
