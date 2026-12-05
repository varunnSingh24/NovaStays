import Link from "next/link";
import { requireAdmin } from "@/features/auth/guards";
import { listAudit } from "@/features/ops/audit-log";
import { SectionLabel } from "@/ui/primitives";

export const metadata = { title: "Activity" };
export const instant = false;

const field = "w-full border-0 border-b border-text/25 bg-transparent pb-2 text-text outline-none focus:border-accent";
const when = (d: Date) => d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
const json = (v: unknown) => JSON.stringify(v, null, 2);

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ entity?: string; action?: string; actor?: string; before?: string }> }) {
  await requireAdmin({ role: "OWNER" });
  const sp = await searchParams;
  const { rows, entities, next } = await listAudit(sp);
  return (
    <main className="flex flex-col gap-10 p-[var(--spacing-margin)] md:p-12">
      <header className="flex flex-col gap-4">
        <SectionLabel index={1}>Activity</SectionLabel>
        <h1 className="display text-display-md">Who changed what</h1>
        <p className="max-w-[60ch] text-muted">Every admin change, with what it was before and after. Entries can&rsquo;t be edited or deleted, by anyone.</p>
      </header>
      <form className="grid gap-6 md:grid-cols-[1fr_1fr_1fr_auto] md:items-end" role="search" aria-label="Filter activity">
        <label className="flex flex-col gap-2">
          <span className="label text-muted">What</span>
          <select name="entity" defaultValue={sp.entity ?? ""} className={field}>
            <option value="" className="bg-base">Everything</option>
            {entities.map((e) => (
              <option key={e} value={e} className="bg-base">{e}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-2">
          <span className="label text-muted">Action contains</span>
          <input name="action" defaultValue={sp.action} placeholder="refund, publish…" className={field} />
        </label>
        <label className="flex flex-col gap-2">
          <span className="label text-muted">By (email)</span>
          <input name="actor" defaultValue={sp.actor} className={field} />
        </label>
        <button className="label border border-base-line px-5 py-3 hover:border-text">Filter</button>
      </form>
      <ol className="flex flex-col divide-y divide-base-line border-y border-base-line">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-col gap-2 py-4">
            <p className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <span className="tabular text-small text-muted">{when(r.createdAt)}</span>
              <span className="text-text">{r.action}</span>
              <span className="text-small text-muted">
                {r.entityType} {r.entityId.length > 12 ? `…${r.entityId.slice(-8)}` : r.entityId}
              </span>
              <span className="text-small text-muted">{r.actor?.email ?? (r.actorId ? "removed account" : "guest or system")}</span>
            </p>
            {r.before != null || r.after != null ? (
              <details className="text-small">
                <summary className="label cursor-pointer text-muted hover:text-text">Details</summary>
                <div className="mt-3 grid gap-4 md:grid-cols-2">
                  {r.before != null ? <pre className="max-h-80 overflow-auto bg-base-raised p-3 text-[0.75rem] text-muted">{json(r.before)}</pre> : null}
                  {r.after != null ? <pre className="max-h-80 overflow-auto bg-base-raised p-3 text-[0.75rem]">{json(r.after)}</pre> : null}
                </div>
              </details>
            ) : null}
          </li>
        ))}
        {!rows.length ? <li className="py-10 text-center text-muted">Nothing matches.</li> : null}
      </ol>
      {next ? (
        <Link href={`?${new URLSearchParams({ ...(sp as Record<string, string>), before: next })}`} className="label self-start hover:text-accent">
          Older →
        </Link>
      ) : null}
    </main>
  );
}
