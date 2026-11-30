"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { purgePhoto, restorePhotos } from "@/features/photos/actions";
import { Button } from "@/ui/primitives";

export function TrashActions({ photoId, canPurge }: { photoId: string; canPurge: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <span className="flex gap-5">
      <Button
        variant="quiet"
        disabled={pending || !canPurge}
        onClick={() =>
          start(async () => {
            const res = await restorePhotos([photoId]);
            toast(res.ok ? "Photo restored" : res.error);
            router.refresh();
          })
        }
      >
        Restore
      </Button>
      {canPurge ? (
        <Button
          variant="quiet"
          className="text-danger"
          disabled={pending}
          onClick={() =>
            start(async () => {
              if (!window.confirm("Delete this photo and its files for good? This can't be undone.")) return;
              const res = await purgePhoto(photoId);
              toast(res.ok ? "Deleted permanently" : res.error);
              router.refresh();
            })
          }
        >
          Delete forever
        </Button>
      ) : null}
    </span>
  );
}
