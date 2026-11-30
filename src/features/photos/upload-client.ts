"use client";

import * as tus from "tus-js-client";
import type { UploadTarget } from "@/lib/storage/types";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { MIN_LONG_EDGE } from "./keys";

/** SHA-256 of the file, for the "you've uploaded this before" warning. */
export async function sha256(file: File): Promise<string | undefined> {
  if (!crypto?.subtle || file.size > 60 * 1024 * 1024) return undefined;
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Cheap check before uploading 20 MB over 4G: is it big enough? Browsers can
 * decode JPG/PNG/WebP here. HEIC usually can't be decoded, so the server checks it.
 */
export async function precheck(file: File): Promise<string | null> {
  if (/heic|heif/i.test(file.type) || /\.hei[cf]$/i.test(file.name)) return null;
  try {
    const bmp = await createImageBitmap(file);
    const long = Math.max(bmp.width, bmp.height);
    bmp.close();
    return long < MIN_LONG_EDGE ? `${file.name} is ${long}px on its long side. Photos need at least ${MIN_LONG_EDGE}px.` : null;
  } catch {
    return null; // let the server decide
  }
}

export type UploadHandle = { done: Promise<void>; abort: () => void };

/** Upload straight to storage, resumable, with progress. */
export function uploadFile(file: File, target: UploadTarget, onProgress: (fraction: number) => void): UploadHandle {
  if (target.kind === "put") {
    const xhr = new XMLHttpRequest();
    const done = new Promise<void>((resolve, reject) => {
      xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
      xhr.onload = () => (xhr.status < 300 ? resolve() : reject(new Error(`Upload failed (${xhr.status})`)));
      xhr.onerror = () => reject(new Error("Network error"));
      xhr.open("PUT", target.url);
      for (const [k, v] of Object.entries(target.headers)) xhr.setRequestHeader(k, v);
      xhr.send(file);
    });
    return { done, abort: () => xhr.abort() };
  }

  let upload: tus.Upload | null = null;
  const done = (async () => {
    // The admin's own session authorises the upload. Storage policies allow
    // only admins (and an OWNER only after two-step verification) to write originals.
    const { data } = await supabaseBrowser().auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new Error("Your session has ended. Sign in again.");
    await new Promise<void>((resolve, reject) => {
      upload = new tus.Upload(file, {
        endpoint: target.endpoint,
        retryDelays: [0, 2000, 5000, 10000, 20000, 30000],
        chunkSize: target.chunkSize,
        uploadDataDuringCreation: true,
        removeFingerprintOnSuccess: true,
        headers: {
          authorization: `Bearer ${token}`,
          apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "",
          "x-upsert": "true",
        },
        metadata: { bucketName: target.bucket, objectName: target.objectName, contentType: target.contentType, cacheControl: "3600" },
        onProgress: (sent, total) => onProgress(total ? sent / total : 0),
        onSuccess: () => resolve(),
        onError: (e) => reject(e),
      });
      // Resume a half-finished upload of the same file (e.g. after the phone lost signal).
      upload.findPreviousUploads().then((prev) => {
        if (prev.length) upload!.resumeFromPreviousUpload(prev[0]);
        upload!.start();
      });
    });
  })();
  return { done, abort: () => void (upload as tus.Upload | null)?.abort(true) };
}
