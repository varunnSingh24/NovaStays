"use client";

import { useRouter } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import { abandonUpload, completeUpload, startUploads } from "@/features/photos/actions";
import { acceptedByName } from "@/features/photos/sniff";
import { precheck, sha256, uploadFile } from "@/features/photos/upload-client";

export type QueueItem = {
  key: string;
  name: string;
  progress: number;
  state: "checking" | "uploading" | "done" | "error";
  error?: string;
  abort?: () => void;
};

const PARALLEL = 2; // two at a time: fast on Wi-Fi, gentle on 4G

/** Upload queue: check → hash → reserve rows → upload direct to storage → confirm. */
export function useUploads(unitId: string | null) {
  const router = useRouter();
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const busy = useRef(false);

  const patch = (key: string, p: Partial<QueueItem>) => setQueue((q) => q.map((x) => (x.key === key ? { ...x, ...p } : x)));

  const add = useCallback(
    async (files: File[]) => {
      const fresh = files.map((f) => ({ file: f, key: `${f.name}-${f.size}-${f.lastModified}-${Math.random().toString(36).slice(2, 6)}` }));
      setQueue((q) => [...q.filter((x) => x.state !== "done"), ...fresh.map(({ file, key }) => ({ key, name: file.name, progress: 0, state: "checking" as const }))]);

      // 1. Reject what we can on the phone, before spending data on it.
      const ok: typeof fresh = [];
      for (const item of fresh) {
        const reason = !acceptedByName(item.file.name, item.file.type)
          ? `${item.file.name}: only JPG, PNG, HEIC and WebP photos.`
          : item.file.size > 50 * 1024 * 1024
            ? `${item.file.name} is over 50 MB.`
            : await precheck(item.file);
        if (reason) patch(item.key, { state: "error", error: reason });
        else ok.push(item);
      }
      if (!ok.length) return;

      // 2. Reserve a row per file and get upload targets.
      const metas = await Promise.all(ok.map(async ({ file }) => ({ name: file.name, size: file.size, type: file.type, sha256: await sha256(file) })));
      const res = await startUploads(unitId, metas);
      if (!res.ok) {
        for (const item of ok) patch(item.key, { state: "error", error: res.error });
        return void toast.error(res.error);
      }
      const dupes = res.uploads.filter((u) => u.duplicateOf);
      if (dupes.length) toast(`${dupes.length} photo${dupes.length > 1 ? "s look" : " looks"} like one already here`, { description: "Uploading anyway. Delete any you don't need." });
      router.refresh();

      // 3. Upload, a couple at a time.
      const jobs = ok.map((item, i) => ({ ...item, upload: res.uploads[i] }));
      let next = 0;
      busy.current = true;
      const worker = async () => {
        while (next < jobs.length) {
          const job = jobs[next++];
          const handle = uploadFile(job.file, job.upload.target, (f) => patch(job.key, { progress: f }));
          patch(job.key, { state: "uploading", abort: handle.abort });
          try {
            await handle.done;
            const done = await completeUpload(job.upload.photoId);
            if (!done.ok) throw new Error(done.error);
            patch(job.key, { state: "done", progress: 1, abort: undefined });
            router.refresh();
          } catch (e) {
            await abandonUpload(job.upload.photoId);
            patch(job.key, { state: "error", error: e instanceof Error ? e.message : "Upload failed", abort: undefined });
          }
        }
      };
      await Promise.all(Array.from({ length: Math.min(PARALLEL, jobs.length) }, worker));
      busy.current = false;
      router.refresh();
    },
    [router, unitId],
  );

  const clearFinished = () => setQueue((q) => q.filter((x) => x.state === "uploading" || x.state === "checking"));
  return { queue, add, clearFinished, uploading: () => busy.current };
}
