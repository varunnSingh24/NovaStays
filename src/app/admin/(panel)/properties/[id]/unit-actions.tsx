"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import type { ActionResult } from "@/lib/action-result";
import { commitUnit, discardDraft, duplicateUnit, purgeUnit, restoreUnit, trashUnit } from "@/features/units/actions";
import { Dialog } from "@/ui/admin-kit";
import { Button } from "@/ui/primitives";

type Status = "DRAFT" | "PUBLISHED" | "HIDDEN" | "ARCHIVED";
type Failure = Extract<ActionResult, { ok: false }>;

const STATUS_COPY: Record<Status, { verb: string; done: string; explain: string }> = {
  PUBLISHED: { verb: "Publish", done: "Published. It's live on the site.", explain: "Listed on the site and bookable." },
  HIDDEN: { verb: "Hide", done: "Hidden. Bookable by direct link only.", explain: "Not listed, but still bookable by its direct link." },
  DRAFT: { verb: "Unpublish", done: "Unpublished. It's back to a draft.", explain: "Taken off the site. Existing bookings are kept." },
  ARCHIVED: { verb: "Archive", done: "Archived.", explain: "Retired. Off the site, kept for your records." },
};

export function UnitActions(props: {
  unitId: string;
  name: string;
  status: Status;
  trashed: boolean;
  hasDraft: boolean;
  blockers: string[];
  isOwner: boolean;
}) {
  const { unitId, name, status, trashed, hasDraft, blockers, isOwner } = props;
  const router = useRouter();
  const [pending, start] = useTransition();
  const [confirm, setConfirm] = useState<{ title: string; failure: Failure; retry: () => Promise<ActionResult> } | null>(null);
  const [purgeOpen, setPurgeOpen] = useState(false);
  const [typed, setTyped] = useState("");

  function act(label: string, fn: () => Promise<ActionResult<object>>, done: string, retry?: () => Promise<ActionResult<object>>) {
    start(async () => {
      const res = await fn();
      if (res.ok) {
        toast(done);
        router.refresh();
        return;
      }
      if ((res.bookings?.length || res.blockers?.length) && (retry || res.blockers?.length)) {
        setConfirm({ title: label, failure: res, retry: retry ?? fn });
        return;
      }
      toast.error(res.error);
    });
  }

  const goTo = (next: Status) =>
    act(STATUS_COPY[next].verb, () => commitUnit(unitId, next), STATUS_COPY[next].done, () => commitUnit(unitId, next, true));

  if (trashed) {
    return (
      <div className="flex flex-wrap items-center gap-6">
        <Button variant="line" disabled={pending || !isOwner} onClick={() => act("Restore", () => restoreUnit(unitId), "Restored from Trash.")}>
          Restore
        </Button>
        {isOwner ? (
          <Button variant="quiet" className="text-danger" onClick={() => setPurgeOpen(true)}>
            Delete permanently
          </Button>
        ) : null}
        <Dialog open={purgeOpen} onClose={() => setPurgeOpen(false)} title="Delete permanently?">
          <p className="text-muted">
            This removes the property, its photos and their files for good. It can&apos;t be undone. Type{" "}
            <strong className="text-text">{name}</strong> to confirm.
          </p>
          <input
            aria-label="Type the property name to confirm"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            className="border-0 border-b border-text/25 bg-transparent pb-2 text-text outline-none focus:border-danger"
          />
          <div className="flex gap-6">
            <Button
              variant="line"
              className="border-danger text-danger"
              disabled={typed.trim() !== name || pending}
              onClick={() =>
                start(async () => {
                  const res = await purgeUnit(unitId, typed);
                  if (!res.ok) return void toast.error(res.error);
                  toast("Deleted permanently.");
                  router.push("/admin/trash");
                })
              }
            >
              Delete forever
            </Button>
            <Button variant="quiet" onClick={() => setPurgeOpen(false)}>
              Keep it
            </Button>
          </div>
        </Dialog>
      </div>
    );
  }

  const live = status === "PUBLISHED" || status === "HIDDEN";

  return (
    <div className="flex flex-col items-start gap-4 lg:items-end">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <a href={`/api/admin/preview?unit=${unitId}`} target="_blank" rel="noreferrer" className="label text-muted underline-offset-[6px] hover:text-text hover:underline">
          Preview ↗
        </a>
        {hasDraft ? (
          <>
            <Button variant="quiet" disabled={pending} onClick={() => act("Discard", () => discardDraft(unitId), "Changes discarded.")}>
              Discard changes
            </Button>
            <Button
              variant={live ? "accent" : "line"}
              disabled={pending}
              onClick={() => act("Save", () => commitUnit(unitId, "KEEP"), live ? "Changes are live." : "Changes saved.")}
            >
              {live ? "Publish changes" : "Save changes"}
            </Button>
          </>
        ) : null}
        {status !== "PUBLISHED" ? (
          <Button variant={hasDraft && live ? "line" : "accent"} disabled={pending} onClick={() => goTo("PUBLISHED")}>
            Publish
          </Button>
        ) : null}
      </div>
      <details className="relative">
        <summary className="label cursor-pointer list-none text-muted hover:text-text">More actions ▾</summary>
        <ul className="absolute right-0 z-30 mt-3 flex w-72 flex-col border border-base-line bg-base-raised py-2 text-small">
          {(["HIDDEN", "DRAFT", "ARCHIVED"] as const)
            .filter((s) => s !== status)
            .map((s) => (
              <li key={s}>
                <button className="flex w-full flex-col px-5 py-3 text-left hover:bg-base" onClick={() => goTo(s)} disabled={pending}>
                  <span className="text-text">{STATUS_COPY[s].verb}</span>
                  <span className="text-muted">{STATUS_COPY[s].explain}</span>
                </button>
              </li>
            ))}
          <li>
            <button
              className="flex w-full flex-col px-5 py-3 text-left hover:bg-base"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const res = await duplicateUnit(unitId);
                  if (!res.ok) return void toast.error(res.error);
                  toast("Duplicated as a draft. Photos are being copied.");
                  router.push(`/admin/properties/${res.id}/basics`);
                })
              }
            >
              <span className="text-text">Duplicate</span>
              <span className="text-muted">Copies everything except bookings.</span>
            </button>
          </li>
          {isOwner ? (
            <li className="border-t border-base-line">
              <button
                className="flex w-full flex-col px-5 py-3 text-left hover:bg-base"
                disabled={pending}
                onClick={() =>
                  act("Move to Trash", () => trashUnit(unitId), "Moved to Trash. Restore it within 30 days.", () => trashUnit(unitId, true))
                }
              >
                <span className="text-danger">Move to Trash</span>
                <span className="text-muted">Restorable for 30 days.</span>
              </button>
            </li>
          ) : null}
        </ul>
      </details>
      {blockers.length && status !== "PUBLISHED" ? (
        <p className="max-w-sm text-small text-muted lg:text-right">Before publishing: {blockers.join(" ")}</p>
      ) : null}

      <Dialog open={Boolean(confirm)} onClose={() => setConfirm(null)} title={confirm?.failure.blockers?.length ? "Not ready yet" : `${confirm?.title}?`}>
        {confirm?.failure.blockers?.length ? (
          <>
            <ul className="flex list-disc flex-col gap-2 pl-5 text-muted">
              {confirm.failure.blockers.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
            <Button variant="line" onClick={() => setConfirm(null)}>
              OK
            </Button>
          </>
        ) : confirm ? (
          <>
            <p className="text-muted">{confirm.failure.error} They stay valid, and guests keep their stays. Check you mean to continue:</p>
            <ul className="flex flex-col divide-y divide-base-line border-y border-base-line text-small">
              {confirm.failure.bookings!.map((b) => (
                <li key={b.code} className="flex justify-between gap-4 py-2">
                  <span className="tabular text-text">{b.code}</span>
                  <span className="text-muted">{b.guest}</span>
                  <span className="tabular text-muted">
                    {b.checkIn} → {b.checkOut}
                  </span>
                </li>
              ))}
            </ul>
            <div className="flex gap-6">
              <Button
                variant="line"
                disabled={pending}
                onClick={() => {
                  const retry = confirm.retry;
                  setConfirm(null);
                  act(confirm.title, retry, "Done.");
                }}
              >
                {confirm.title} anyway
              </Button>
              <Button variant="quiet" onClick={() => setConfirm(null)}>
                Cancel
              </Button>
            </div>
          </>
        ) : null}
      </Dialog>
    </div>
  );
}
