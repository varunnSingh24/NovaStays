import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { fillTokens, Markdown } from "@/features/legal/markdown";
import { hoursLabel, LEGAL_SLUGS, legalPage, type LegalPageData, type LegalSlug } from "@/features/legal/data";
import { Hairline } from "@/ui/primitives";

const TITLES: Record<LegalSlug, string> = { terms: "Terms", privacy: "Privacy", "cancellation-refund": "Cancellation & refunds", "house-rules": "House rules", contact: "Contact" };

export async function legalMetadata(slug: LegalSlug): Promise<Metadata> {
  const p = await legalPage(slug);
  if (!p) return {};
  return {
    title: p.title,
    alternates: { canonical: `/${slug}` },
    // Drafts awaiting your lawyer's review stay out of search results.
    robots: p.reviewedAt ? undefined : { index: false, follow: true },
  };
}

function Policies({ policies }: { policies: LegalPageData["policies"] }) {
  if (!policies.length) return <p className="text-muted">The policy for each residence is shown on its page and at checkout.</p>;
  return (
    <div className="flex flex-col gap-8">
      {policies.map((p) => (
        <section key={p.name} className="flex flex-col gap-3 border border-base-line p-6">
          <h3 className="display text-2xl">{p.name}</h3>
          <p className="text-muted">{p.summary}</p>
          <table className="w-full text-left text-small">
            <caption className="sr-only">Refund of the stay by when you cancel</caption>
            <thead className="label text-muted">
              <tr className="border-b border-base-line">
                <th className="py-2 font-normal">If you cancel</th>
                <th className="py-2 text-right font-normal">Refund of the stay</th>
              </tr>
            </thead>
            <tbody>
              {p.rules.map((r, i) => (
                <tr key={i} className="border-b border-base-line">
                  <td className="py-2">{r.minHoursBeforeCheckIn === 0 && i > 0 ? `Less than ${hoursLabel(p.rules[i - 1].minHoursBeforeCheckIn).replace(" or more", "")}` : hoursLabel(r.minHoursBeforeCheckIn)}</td>
                  <td className="tabular py-2 text-right">{r.refundPercent}%</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-small text-muted">
            Cleaning fee: {p.refundsFees ? "refunded in full" : "not refunded"}. Deposit: always refunded. {p.residences.length ? `Applies to ${p.residences.join(", ")}.` : ""}
          </p>
        </section>
      ))}
    </div>
  );
}

function ResidenceRules({ list }: { list: LegalPageData["residenceRules"] }) {
  if (!list.length) return null;
  return (
    <div className="flex flex-col gap-8">
      {list.map((u) => (
        <section key={u.slug} className="flex flex-col gap-3">
          <h2 className="display text-3xl">
            <Link href={`/residences/${u.slug}`} className="hover:text-accent">{u.name}</Link>
          </h2>
          <ul className="flex list-disc flex-col gap-2 pl-5 text-muted marker:text-accent">
            {u.rules.map((r, i) => (
              <li key={i}>
                <span className="text-text">{r.title}.</span> {r.body}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

export async function LegalView({ slug }: { slug: LegalSlug }) {
  const p = await legalPage(slug);
  if (!p) notFound();
  const source = fillTokens(p.body, p.facts, ["policies", "residenceRules"]);
  return (
    <main className="grid-12 min-h-dvh content-start gap-y-12 pt-40 pb-24">
      <header className="col-span-12 flex flex-col gap-4 md:col-span-8 md:col-start-3">
        <p className="label text-muted">Policies</p>
        <h1 className="display text-display-lg">{p.title}</h1>
        <p className="text-small text-muted">
          {p.reviewedAt ? `Last updated ${p.updatedAt.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" })}` : "Draft, awaiting legal review. It may change before we open for bookings."}
        </p>
      </header>
      <article className="col-span-12 md:col-span-8 md:col-start-3">
        <Markdown source={source} blocks={{ policies: <Policies policies={p.policies} />, residenceRules: <ResidenceRules list={p.residenceRules} /> }} />
      </article>
      <nav aria-label="Policies" className="col-span-12 flex flex-col gap-6 md:col-span-8 md:col-start-3">
        <Hairline />
        <ul className="flex flex-wrap gap-x-8 gap-y-3">
          {LEGAL_SLUGS.filter((s) => s !== slug).map((s) => (
            <li key={s}>
              <Link href={`/${s}`} className="label text-muted hover:text-text">{TITLES[s]}</Link>
            </li>
          ))}
          <li>
            <Link href="/" className="label text-muted hover:text-text">Home</Link>
          </li>
        </ul>
      </nav>
    </main>
  );
}
