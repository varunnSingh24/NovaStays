import { requireAdmin } from "@/features/auth/guards";
import { db } from "@/lib/db";
import { Hairline, SectionLabel } from "@/ui/primitives";
import { describePlaceholders } from "@/features/units/needs-info";

export const metadata = { title: "Overview" };
// Admin views block on the server (see layout).
export const instant = false;

export default async function AdminOverview() {
  await requireAdmin(); // pages guard themselves too: layouts aren't a security boundary

  const [units, settings] = await Promise.all([
    db.unit.findMany({
      where: { deletedAt: null },
      orderBy: [{ sortOrder: "asc" }, { number: "asc" }],
      select: { id: true, number: true, name: true, type: true, status: true, placeholderFields: true },
    }),
    db.settings.findUnique({ where: { id: 1 }, select: { placeholderFields: true } }),
  ]);
  const unitsNeedingInfo = units.filter((u) => u.placeholderFields.length > 0).length;

  return (
    <main className="flex flex-col gap-16 p-[var(--spacing-margin)] md:p-12">
      <header className="flex flex-col gap-6">
        <SectionLabel index={0}>Overview</SectionLabel>
        <h1 className="display text-display-lg">
          {units.length} residences.
          <br />
          <em className="text-stone">
            {unitsNeedingInfo === 0 ? "All details in." : `${unitsNeedingInfo} need details.`}
          </em>
        </h1>
      </header>

      {settings && settings.placeholderFields.length > 0 ? (
        <section className="flex flex-col gap-4 border-l border-brass pl-6" aria-labelledby="biz">
          <h2 id="biz" className="label text-brass">
            Business settings · needs info
          </h2>
          <p className="text-stone">{describePlaceholders(settings.placeholderFields).join(" · ")}</p>
          <p className="text-small text-stone/70">Editable from Settings in Phase 7. Until then, ask me to change them.</p>
        </section>
      ) : null}

      <section aria-labelledby="units" className="flex flex-col">
        <h2 id="units" className="label pb-4 text-stone">
          Residences
        </h2>
        <Hairline />
        <ul>
          {units.map((u) => (
            <li key={u.id} className="grid grid-cols-[3rem_1fr] gap-x-6 gap-y-2 border-b border-ink-line py-6 md:grid-cols-[3rem_1fr_8rem_1fr]">
              <span className="label tabular pt-2 text-stone">{String(u.number).padStart(2, "0")}</span>
              <span className="display text-3xl">{u.name}</span>
              <span className="label col-start-2 pt-2 text-stone md:col-start-auto">{u.status.toLowerCase()}</span>
              <span className="col-start-2 text-small text-stone md:col-start-auto">
                {u.placeholderFields.length ? (
                  <>
                    <span className="label mr-3 text-brass">Needs info</span>
                    {describePlaceholders(u.placeholderFields).slice(0, 4).join(", ")}
                    {u.placeholderFields.length > 4 ? ` +${u.placeholderFields.length - 4} more` : ""}
                  </>
                ) : (
                  "Complete"
                )}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
