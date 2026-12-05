import { requireAdmin } from "@/features/auth/guards";
import { describePlaceholders } from "@/features/units/needs-info";
import { db } from "@/lib/db";
import { SectionLabel } from "@/ui/primitives";
import { SettingsForm } from "./form";

export const metadata = { title: "Settings" };
export const instant = false;

export default async function SettingsPage() {
  const admin = await requireAdmin();
  const [s, policies] = await Promise.all([
    db.settings.findUniqueOrThrow({ where: { id: 1 } }),
    db.cancellationPolicy.findMany({ where: { isPreset: true }, orderBy: { name: "asc" }, select: { id: true, name: true, summary: true } }),
  ]);
  const social = (s.socialLinks as { instagram?: string | null } | null) ?? {};
  return (
    <main className="flex flex-col gap-10 p-[var(--spacing-margin)] md:p-12">
      <header className="flex flex-col gap-4">
        <SectionLabel index={1}>Settings</SectionLabel>
        <h1 className="display text-display-md">Your business</h1>
        <p className="max-w-[65ch] text-muted">
          These appear on the site, invoices, emails and WhatsApp messages. Anything still marked &ldquo;Needs info&rdquo; is kept off them until you fill it in.
          {s.placeholderFields.length ? <span className="mt-3 block text-accent">Needs info: {describePlaceholders(s.placeholderFields).join(" · ")}</span> : null}
        </p>
      </header>
      <SettingsForm
        readOnly={admin.role !== "OWNER"}
        policies={policies}
        initial={{
          businessName: s.businessName,
          legalName: s.legalName ?? "",
          addressLine: s.addressLine ?? "",
          city: s.city ?? "",
          state: s.state ?? "",
          postalCode: s.postalCode ?? "",
          phone: s.phone ?? "",
          whatsapp: s.whatsapp ?? "",
          email: s.email ?? "",
          gstin: s.gstin ?? "",
          defaultCheckInTime: s.defaultCheckInTime,
          defaultCheckOutTime: s.defaultCheckOutTime,
          defaultCancellationId: s.defaultCancellationId ?? "",
          idRetentionDays: s.idRetentionDays,
          invoicePrefix: s.invoicePrefix,
          notifyEmails: s.notifyEmails,
          notifyWhatsapps: s.notifyWhatsapps,
          houseManualUrl: s.houseManualUrl ?? "",
          instagram: social.instagram ?? "",
        }}
        placeholders={s.placeholderFields}
      />
    </main>
  );
}
