import Link from "next/link";
import { requireAdmin } from "@/features/auth/guards";
import { listAudit } from "@/features/ops/audit-log";
import { SectionLabel } from "@/ui/primitives";

export const metadata = { title: "Activity" };
export const instant = false;

const field = "w-full border-0 border-b border-bone/25 bg-transparent pb-2 text-bone outline-none focus:border-brass";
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
        <p className="max-w-[60ch] text-stone">Every admin change, with what it was before and after. Entries can&rsquo;t be edited or deleted, by anyone.</p>
      </header>
      <form className="grid gap-6 md:grid-cols-[1fr_1fr_1fr_auto] md:items-end" role="search" aria-label="Filter activity">
        <label className="flex flex-col gap-2">
          <span className="label text-stone">What</span>
          <select name="entity" defaultValue={sp.entity ?? ""} className={field}>
            <option value="" className="bg-ink">Everything</option>
            {entities.map((e) => (
              <option key={e} value={e} className="bg-ink">{e}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-2">
          <span className="label text-stone">Action contains</span>
          <input name="action" defaultValue={sp.action} placeholder="refund, publish…" className={field} />
        </label>
        <label className="flex flex-col gap-2">
          <span className="label text-stone">By (email)</span>
          <input name="actor" defaultValue={sp.actor} className={field} />
        </label>
        <button className="label border border-ink-line px-5 py-3 hover:border-bone">Filter</button>
      </form>
      <ol className="flex flex-col divide-y divide-ink-line border-y border-ink-line">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-col gap-2 py-4">
            <p className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <span className="tabular text-small text-stone">{when(r.createdAt)}</span>
              <span className="text-bone">{r.action}</span>
              <span className="text-small text-stone">
                {r.entityType} {r.entityId.length > 12 ? `…${r.entityId.slice(-8)}` : r.entityId}
              </span>
              <span className="text-small text-stone">{r.actor?.email ?? (r.actorId ? "removed account" : "guest or system")}</span>
            </p>
            {r.before != null || r.after != null ? (
              <details className="text-small">
                <summary className="label cursor-pointer text-stone hover:text-bone">Details</summary>
                <div className="mt-3 grid gap-4 md:grid-cols-2">
                  {r.before != null ? <pre className="max-h-80 overflow-auto bg-ink-soft p-3 text-[0.75rem] text-stone">{json(r.before)}</pre> : null}
                  {r.after != null ? <pre className="max-h-80 overflow-auto bg-ink-soft p-3 text-[0.75rem]">{json(r.after)}</pre> : null}
                </div>
              </details>
            ) : null}
          </li>
        ))}
        {!rows.length ? <li className="py-10 text-center text-stone">Nothing matches.</li> : null}
      </ol>
      {next ? (
        <Link href={`?${new URLSearchParams({ ...(sp as Record<string, string>), before: next })}`} className="label self-start hover:text-brass">
          Older →
        </Link>
      ) : null}
    </main>
  );
}
