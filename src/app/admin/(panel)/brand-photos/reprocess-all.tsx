"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { reprocessAll } from "@/features/photos/actions";
import { Button } from "@/ui/primitives";

/** OWNER: rebuild every photo's variants (e.g. after changing sizes). Originals are untouched. */
export function ReprocessAll() {
  const [pending, start] = useTransition();
  return (
    <Button
      variant="quiet"
      className="self-start"
      disabled={pending}
      onClick={() =>
        start(async () => {
          if (!window.confirm("Rebuild every photo's sizes from its original? The site keeps showing the current versions until each is done.")) return;
          const res = await reprocessAll();
          toast(res.ok ? `${res.queued} photos queued for reprocessing` : res.error);
        })
      }
    >
      Reprocess all photos
    </Button>
  );
}
