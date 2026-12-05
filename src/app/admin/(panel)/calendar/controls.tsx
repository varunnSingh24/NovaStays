"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { createBlock, deleteBlock, exportLink, saveImport, syncNow } from "@/features/ops/calendar-actions";
import { formatDate } from "@/lib/dates";
import { Select, TextInput } from "@/ui/admin-kit";
import { Button } from "@/ui/primitives";

const REASON: Record<string, string> = { OWNER_STAY: "Owner stay", MAINTENANCE: "Maintenance", DEEP_CLEAN: "Deep clean", OTHER: "Blocked", ICAL: "Other channel" };

export function BlockPill({ block }: { block: { id: string; reason: string; note: string | null; start: string; end: string; from: number; to: number } }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const label = `${REASON[block.reason]}${block.note ? `: ${block.note}` : ""} · ${formatDate(block.start)} → ${formatDate(block.end)}`;
  return (
    <button
      type="button"
      title={`${label}${block.reason === "ICAL" ? " (synced; remove it on the other channel)" : " · click to remove"}`}
      aria-label={label}
      disabled={pending || block.reason === "ICAL"}
      onClick={() =>
        start(async () => {
          if (!window.confirm(`Remove this block and put ${formatDate(block.start)} → ${formatDate(block.end)} back on sale?`)) return;
          const r = await deleteBlock(block.id);
          if (r.ok) toast("Block removed");
          else toast.error(r.error);
          router.refresh();
        })
      }
      className="hatch z-[1] my-2 truncate border border-muted/40 px-2 py-1 text-left text-[0.75rem] text-text hover:border-text disabled:cursor-default"
      style={{ gridColumn: `${block.from + 1} / ${block.to + 1}`, gridRow: 1 }}
    >
      {REASON[block.reason]}
    </button>
  );
}

export function BlockForm({ units }: { units: { id: string; name: string }[] }) {
  const router = useRouter();
  const [v, setV] = useState({ unitId: units[0]?.id ?? "", from: "", to: "", reason: "OWNER_STAY" as "OWNER_STAY" | "MAINTENANCE" | "DEEP_CLEAN" | "OTHER", note: "" });
  const [pending, start] = useTransition();
  return (
    <form
      className="grid gap-6 md:grid-cols-[1.5fr_1fr_1fr_1fr_1.5fr_auto] md:items-end"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await createBlock(v);
          if (r.ok) {
            toast("Dates blocked");
            setV((s) => ({ ...s, from: "", to: "", note: "" }));
          } else toast.error(r.error);
          router.refresh();
        });
      }}
    >
      <Select label="Residence" value={v.unitId} onChange={(e) => setV({ ...v, unitId: e.target.value })} options={units.map((u) => ({ value: u.id, label: u.name }))} />
      <TextInput label="First night" type="date" value={v.from} onChange={(e) => setV({ ...v, from: e.target.value })} required />
      <TextInput label="Ends (back on sale)" type="date" value={v.to} onChange={(e) => setV({ ...v, to: e.target.value })} required />
      <Select label="Why" value={v.reason} onChange={(e) => setV({ ...v, reason: e.target.value as typeof v.reason })} options={["OWNER_STAY", "MAINTENANCE", "DEEP_CLEAN", "OTHER"].map((r) => ({ value: r, label: REASON[r] }))} />
      <TextInput label="Note (optional)" value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} />
      <Button variant="accent" disabled={pending}>
        Block
      </Button>
    </form>
  );
}

type Feed = { exportToken: string; importUrl: string | null; importLabel: string | null; lastSyncedAt: Date | null; lastError: string | null; lastImported: number | null } | null;

export function ChannelSync({ units, site, isOwner }: { units: { id: string; name: string; feed: Feed }[]; site: string; isOwner: boolean }) {
  if (!isOwner) return <p className="text-muted">Only the owner can connect other channels.</p>;
  return (
    <ul className="flex flex-col divide-y divide-base-line border-y border-base-line">
      {units.map((u) => (
        <ChannelRow key={u.id} unit={u} site={site} />
      ))}
    </ul>
  );
}

function ChannelRow({ unit, site }: { unit: { id: string; name: string; feed: Feed }; site: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [url, setUrl] = useState(unit.feed?.importUrl ?? "");
  const [label, setLabel] = useState(unit.feed?.importLabel ?? "Airbnb");
  const link = unit.feed ? `${site}/api/ical/${unit.feed.exportToken}.ics` : null;
  const run = <T extends object>(fn: () => Promise<{ ok: true } & T | { ok: false; error: string }>, ok: (r: T) => string) =>
    start(async () => {
      const r = await fn();
      if (r.ok) toast(ok(r as T));
      else toast.error(r.error);
      router.refresh();
    });
  const summary = (r: { imported: number; conflicts: string[] }) => `${r.imported} stay${r.imported === 1 ? "" : "s"} imported${r.conflicts.length ? ` · ${r.conflicts.length} clash${r.conflicts.length === 1 ? "" : "es"}` : ""}`;
  return (
    <li className="grid gap-4 py-6 lg:grid-cols-[12rem_1fr_1fr]">
      <p className="display text-2xl">{unit.name}</p>
      <div className="flex flex-col gap-2">
        <p className="label text-muted">This residence&rsquo;s link (give it to the other channel)</p>
        {link ? (
          <>
            <code className="break-all text-small text-text select-all">{link}</code>
            <span className="flex gap-5">
              <Button variant="quiet" onClick={() => navigator.clipboard.writeText(link).then(() => toast("Link copied"))}>
                Copy
              </Button>
              <Button variant="quiet" disabled={pending} onClick={() => window.confirm("Make a new link? The old one stops working, so update it on every channel.") && run(() => exportLink(unit.id, true), () => "New link made")}>
                Make a new link
              </Button>
            </span>
          </>
        ) : (
          <Button variant="line" className="self-start" disabled={pending} onClick={() => run(() => exportLink(unit.id), () => "Link created")}>
            Create link
          </Button>
        )}
      </div>
      <div className="flex flex-col gap-3">
        <div className="grid gap-4 md:grid-cols-[8rem_1fr]">
          <TextInput label="Channel" id={`l-${unit.id}`} value={label} onChange={(e) => setLabel(e.target.value)} />
          <TextInput label="Its calendar link (.ics)" id={`u-${unit.id}`} value={url} placeholder="https://www.airbnb.com/calendar/ical/…" onChange={(e) => setUrl(e.target.value)} />
        </div>
        <span className="flex flex-wrap gap-5">
          <Button variant="quiet" className="text-accent" disabled={pending || url === (unit.feed?.importUrl ?? "")} onClick={() => run(() => saveImport(unit.id, { url, label }), (r: { imported: number; conflicts: string[] }) => (url ? `Saved. ${summary(r)}` : "Disconnected"))}>
            Save
          </Button>
          {unit.feed?.importUrl ? (
            <Button variant="quiet" disabled={pending} onClick={() => run(() => syncNow(unit.id), summary)}>
              Sync now
            </Button>
          ) : null}
        </span>
        {unit.feed?.lastSyncedAt ? (
          <p className={unit.feed.lastError ? "text-small text-danger" : "text-small text-muted"}>
            {unit.feed.lastError ?? `Synced ${new Date(unit.feed.lastSyncedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })} · ${unit.feed.lastImported ?? 0} stays`}
          </p>
        ) : null}
      </div>
    </li>
  );
}
