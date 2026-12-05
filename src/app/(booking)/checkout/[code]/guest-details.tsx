"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition, type ReactNode } from "react";
import { confirmPhone, finishIdUpload, removeIdDocument, saveDetails, saveFormC, startIdUpload } from "@/features/booking/actions";
import type { Checkout } from "@/features/booking/checkout";
import type { DetailsInput, FormCInput } from "@/features/booking/details";
import { DOC_KINDS, DOC_LABEL, DOC_MAX_BYTES, detailsMissing, missingDocuments, type DocKind } from "@/features/booking/details-rules";
// The Supabase client (≈ 65 kB) loads only when the guest asks for a WhatsApp code.
const supabase = () => import("@/lib/supabase/browser").then((m) => m.supabaseBrowser());
import { Button, cx } from "@/ui/primitives";

type Country = { code: string; name: string };

/** "14:00" → "2 pm" */
const clock = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`;
};
type Errors = Record<string, string>;

const control = "w-full border-b border-base-line bg-transparent py-2.5 text-text outline-none transition-colors focus:border-accent aria-[invalid=true]:border-danger";

function Field({ id, label, error, hint, children, className }: { id: string; label: string; error?: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <div className={cx("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="label text-muted">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-err`} className="text-small text-danger">{error}</p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-small text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

export function GuestDetails({ c, countries }: { c: Checkout; countries: Country[] }) {
  if (!c.session)
    return (
      <div className="flex flex-col gap-4 border border-base-line p-6">
        <p className="text-text">Sign in to continue. We&rsquo;ll send a code to your email or WhatsApp; your dates stay held meanwhile.</p>
        <Link href={`/account/login?next=${encodeURIComponent(`/checkout/${c.code}`)}`} className="label self-start bg-accent px-7 py-4 text-base-raised hover:bg-accent-deep">
          Sign in to continue
        </Link>
      </div>
    );

  const missing = detailsMissing(c);
  return (
    <div className="flex flex-col gap-12">
      {missing.length ? (
        <div className="border-l border-accent pl-4 text-small" aria-live="polite">
          <p className="text-text">Still needed before payment:</p>
          <ul className="mt-1 list-disc pl-5 text-muted">
            {missing.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="border-l border-ok pl-4 text-small text-text" role="status">Everything&rsquo;s in. You can pay now.</p>
      )}
      <DetailsForm c={c} countries={countries} />
      {c.guest.phone && !c.guest.phoneVerified ? <PhoneVerify code={c.code} phone={c.guest.phone} /> : null}
      {c.guest.signedIn ? <Documents c={c} /> : null}
      {c.guest.signedIn && c.guest.nationality !== "IN" ? <FormC c={c} countries={countries} /> : null}
    </div>
  );
}

function DetailsForm({ c, countries }: { c: Checkout; countries: Country[] }) {
  const router = useRouter();
  const g = c.guest;
  const [v, setV] = useState<DetailsInput>({
    fullName: g.fullName,
    email: g.email ?? c.session?.email ?? "",
    phone: g.phone ?? (c.session?.phone ? `+${c.session.phone}` : ""),
    addressLine: g.addressLine ?? "",
    city: g.city ?? "",
    state: g.state ?? "",
    postalCode: g.postalCode ?? "",
    country: g.country,
    nationality: g.nationality,
    arrivalTime: c.arrivalTime,
    specialRequests: c.specialRequests ?? "",
    idConsent: c.idConsent as true,
  });
  const [errors, setErrors] = useState<Errors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const set = (patch: Partial<DetailsInput>) => setV((x) => ({ ...x, ...patch }));
  const err = (k: string) => (errors[k] ? { "aria-invalid": true as const, "aria-describedby": `d-${k}-err` } : {});

  const submit = () =>
    start(async () => {
      setMessage(null);
      const res = await saveDetails(c.code, v);
      if (res.ok) {
        setErrors({});
        setMessage("Saved");
        router.refresh();
      } else {
        setErrors(res.fieldErrors ?? {});
        setMessage(res.error);
      }
    });

  return (
    <form className="flex flex-col gap-8" onSubmit={(e) => (e.preventDefault(), submit())} noValidate>
      <fieldset className="grid gap-6 sm:grid-cols-2">
        <legend className="display mb-6 text-3xl">You</legend>
        <Field id="d-fullName" label="Full name, as on your ID" error={errors.fullName} className="sm:col-span-2">
          <input id="d-fullName" autoComplete="name" value={v.fullName} onChange={(e) => set({ fullName: e.target.value })} className={control} {...err("fullName")} />
        </Field>
        <Field id="d-email" label="Email" error={errors.email}>
          <input id="d-email" type="email" autoComplete="email" value={v.email} onChange={(e) => set({ email: e.target.value })} className={control} {...err("email")} />
        </Field>
        <Field id="d-phone" label="Mobile (WhatsApp)" error={errors.phone} hint={g.phoneVerified ? "Verified" : "With country code. We'll verify it by WhatsApp."}>
          <input id="d-phone" type="tel" autoComplete="tel" placeholder="+91 98765 43210" value={v.phone} onChange={(e) => set({ phone: e.target.value.replace(/[^\d+]/g, "") })} className={cx(control, "tabular")} {...err("phone")} />
        </Field>
        <Field id="d-nationality" label="Nationality" error={errors.nationality}>
          <select id="d-nationality" value={v.nationality} onChange={(e) => set({ nationality: e.target.value })} className={cx(control, "bg-base [&>option]:bg-base-raised")}>
            {countries.map((x) => (
              <option key={x.code} value={x.code}>{x.name}</option>
            ))}
          </select>
        </Field>
      </fieldset>

      <fieldset className="grid gap-6 sm:grid-cols-2">
        <legend className="display mb-6 text-3xl">Address</legend>
        <Field id="d-addressLine" label="Street address" error={errors.addressLine} className="sm:col-span-2">
          <input id="d-addressLine" autoComplete="street-address" value={v.addressLine} onChange={(e) => set({ addressLine: e.target.value })} className={control} {...err("addressLine")} />
        </Field>
        <Field id="d-city" label="City" error={errors.city}>
          <input id="d-city" autoComplete="address-level2" value={v.city} onChange={(e) => set({ city: e.target.value })} className={control} {...err("city")} />
        </Field>
        <Field id="d-state" label="State or region (optional)" error={errors.state}>
          <input id="d-state" autoComplete="address-level1" value={v.state ?? ""} onChange={(e) => set({ state: e.target.value })} className={control} />
        </Field>
        <Field id="d-postalCode" label="PIN or postal code" error={errors.postalCode}>
          <input id="d-postalCode" autoComplete="postal-code" value={v.postalCode} onChange={(e) => set({ postalCode: e.target.value })} className={cx(control, "tabular")} {...err("postalCode")} />
        </Field>
        <Field id="d-country" label="Country" error={errors.country}>
          <select id="d-country" autoComplete="country" value={v.country} onChange={(e) => set({ country: e.target.value })} className={cx(control, "bg-base [&>option]:bg-base-raised")}>
            {countries.map((x) => (
              <option key={x.code} value={x.code}>{x.name}</option>
            ))}
          </select>
        </Field>
      </fieldset>

      <fieldset className="grid gap-6 sm:grid-cols-2">
        <legend className="display mb-6 text-3xl">Arrival</legend>
        <Field id="d-arrivalTime" label="Expected arrival (optional)" error={errors.arrivalTime} hint={`Check-in is from ${clock(c.policy?.checkInTime ?? "14:00")}.`}>
          <input id="d-arrivalTime" type="time" value={v.arrivalTime ?? ""} onChange={(e) => set({ arrivalTime: e.target.value || null })} className={cx(control, "tabular")} />
        </Field>
        <Field id="d-specialRequests" label="Anything we should know? (optional)" error={errors.specialRequests} className="sm:col-span-2">
          <textarea id="d-specialRequests" rows={3} maxLength={1000} value={v.specialRequests ?? ""} onChange={(e) => set({ specialRequests: e.target.value })} className={cx(control, "resize-y")} />
        </Field>
      </fieldset>

      <label className={cx("flex cursor-pointer gap-3 border p-4", errors.idConsent ? "border-danger" : "border-base-line")}>
        <input type="checkbox" checked={v.idConsent === true} onChange={(e) => set({ idConsent: e.target.checked as true })} className="mt-1 accent-[var(--uns-accent)]" aria-describedby="consent-text" />
        <span id="consent-text" className="text-small text-text">
          I agree to Urban Nova Stays keeping a copy of the ID I upload, only to register my stay as the law requires (and file Form C for foreign nationals). It&rsquo;s visible to the property&rsquo;s staff only and deleted {c.idRetentionDays} days after check-out.
          {errors.idConsent ? <span className="mt-1 block text-danger">{errors.idConsent}</span> : null}
        </span>
      </label>

      <div className="flex flex-wrap items-center gap-6">
        <Button variant="line" type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save details"}
        </Button>
        {message ? <p role="status" className={cx("m-pop text-small", message === "Saved" ? "text-ok" : "text-danger")}>{message}</p> : null}
      </div>
    </form>
  );
}

/** Verify the phone with a WhatsApp code (Supabase phone change → our WhatsApp hook). */
function PhoneVerify({ code, phone }: { code: string; phone: string }) {
  const router = useRouter();
  const id = useId();
  const [sent, setSent] = useState(false);
  const [otp, setOtp] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const send = () =>
    start(async () => {
      setMsg(null);
      const { error } = await (await supabase()).auth.updateUser({ phone });
      if (error) setMsg(/already|registered|exists/i.test(error.message) ? "That number is already on another account. Sign in with WhatsApp using it instead." : "We couldn't send a code to that number.");
      else setSent(true);
    });
  const verify = () =>
    start(async () => {
      setMsg(null);
      const { error } = await (await supabase()).auth.verifyOtp({ phone, token: otp, type: "phone_change" });
      if (error) return setMsg("That code didn't work. Check it, or send a new one.");
      const res = await confirmPhone(code);
      if (res.ok) router.refresh();
      else setMsg(res.error);
    });
  return (
    <section aria-labelledby={`${id}-t`} className="flex flex-col gap-4 border border-base-line p-6">
      <h3 id={`${id}-t`} className="display text-2xl">Verify your mobile</h3>
      <p className="text-small text-muted">
        We&rsquo;ll send a code to <span className="tabular text-text">{phone}</span> on WhatsApp.
      </p>
      {sent ? (
        <form className="flex flex-wrap items-end gap-4" onSubmit={(e) => (e.preventDefault(), verify())}>
          <Field id={`${id}-otp`} label="Code">
            <input id={`${id}-otp`} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} className={cx(control, "w-32 tabular tracking-[0.3em]")} />
          </Field>
          <Button variant="line" type="submit" disabled={busy || otp.length < 6}>Verify</Button>
          <button type="button" className="label text-muted hover:text-text" disabled={busy} onClick={send}>Send again</button>
        </form>
      ) : (
        <Button variant="line" type="button" disabled={busy} onClick={send} className="self-start">
          Send code by WhatsApp
        </Button>
      )}
      {msg ? <p role="alert" className="text-small text-danger">{msg}</p> : null}
    </section>
  );
}

function Documents({ c }: { c: Checkout }) {
  const router = useRouter();
  const foreign = c.guest.nationality !== "IN";
  const kinds = (foreign ? ["PASSPORT_BIO", "VISA"] : DOC_KINDS.filter((k) => k !== "VISA")) as DocKind[];
  const [kind, setKind] = useState<DocKind>(kinds[0]);
  const [msg, setMsg] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const missing = missingDocuments(c.guest.nationality, c.documents.map((d) => d.kind as DocKind));

  const upload = (file: File) =>
    start(async () => {
      setMsg(null);
      if (file.size > DOC_MAX_BYTES) return setMsg("That file is over 10 MB. Take the photo again at a lower size, or upload a PDF scan.");
      const type = file.type || (/\.hei[cf]$/i.test(file.name) ? "image/heic" : "");
      setProgress("Uploading…");
      const s = await startIdUpload(c.code, kind, type, file.size);
      if (!s.ok) {
        setProgress(null);
        return setMsg(s.error);
      }
      const put = s.target.kind === "put" ? await fetch(s.target.url, { method: "PUT", headers: s.target.headers, body: file }).catch(() => null) : null;
      if (!put?.ok) {
        setProgress(null);
        return setMsg("The upload didn't go through. Check your connection and try again.");
      }
      setProgress("Checking…");
      const f = await finishIdUpload(c.code, s.key, kind);
      setProgress(null);
      if (!f.ok) return setMsg(f.error);
      router.refresh();
    });

  const remove = (id: string) =>
    start(async () => {
      const r = await removeIdDocument(c.code, id);
      if (!r.ok) setMsg(r.error);
      router.refresh();
    });

  return (
    <section aria-labelledby="docs-t" className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h3 id="docs-t" className="display text-3xl">Photo ID</h3>
        <p className="text-small text-muted">
          {foreign
            ? "Your passport's photo page and your Indian visa. Hotels must register foreign guests with the FRRO (Form C) within 24 hours of arrival."
            : "One government photo ID for the main guest. For Aadhaar, use the masked version (only the last 4 digits showing)."}{" "}
          A clear photo or a PDF, up to 10 MB. Stored privately, never shown publicly.
        </p>
      </div>
      {c.documents.length ? (
        <ul className="flex flex-col">
          {c.documents.map((d) => (
            <li key={d.id} className="flex items-baseline justify-between gap-4 border-b border-base-line py-3">
              <span className="text-text">
                {DOC_LABEL[d.kind as DocKind] ?? d.kind} <span className="label text-muted">· {d.sizeBytes < 1_048_576 ? `${Math.max(1, Math.round(d.sizeBytes / 1024))} KB` : `${(d.sizeBytes / 1_048_576).toFixed(1)} MB`} · received</span>
              </span>
              <button type="button" disabled={busy} onClick={() => remove(d.id)} className="label text-muted hover:text-danger">
                Remove
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {missing.length ? <p className="text-small text-muted">Still needed: {missing.join(", ")}.</p> : null}
      <div className="flex flex-wrap items-end gap-6">
        <Field id="doc-kind" label="Document">
          <select id="doc-kind" value={kind} onChange={(e) => setKind(e.target.value as DocKind)} className={cx(control, "bg-base [&>option]:bg-base-raised")}>
            {kinds.map((k) => (
              <option key={k} value={k}>{DOC_LABEL[k]}</option>
            ))}
          </select>
        </Field>
        <label className={cx("label cursor-pointer border border-text/30 px-7 py-3.5 text-text hover:border-text", busy && "pointer-events-none opacity-50")}>
          {progress ?? "Choose a file"}
          <input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif,application/pdf" disabled={busy}
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) upload(f); }} />
        </label>
      </div>
      {msg ? <p role="alert" className="text-small text-danger">{msg}</p> : null}
    </section>
  );
}

const FORM_C_FIELDS: { k: keyof FormCInput; label: string; type?: "date" | "select"; span?: boolean; optional?: boolean }[] = [
  { k: "surname", label: "Surname" },
  { k: "givenName", label: "Given names" },
  { k: "gender", label: "Gender", type: "select" },
  { k: "dateOfBirth", label: "Date of birth", type: "date" },
  { k: "passportNumber", label: "Passport number" },
  { k: "passportPlaceIssue", label: "Passport issued at (place)" },
  { k: "passportIssueDate", label: "Passport issue date", type: "date" },
  { k: "passportExpiry", label: "Passport expiry", type: "date" },
  { k: "visaNumber", label: "Visa number", optional: true },
  { k: "visaType", label: "Visa type (e.g. tourist, e-visa)", optional: true },
  { k: "visaPlaceIssue", label: "Visa issued at", optional: true },
  { k: "visaIssueDate", label: "Visa issue date", type: "date", optional: true },
  { k: "visaExpiry", label: "Visa expiry", type: "date", optional: true },
  { k: "arrivalInIndia", label: "Date of arrival in India", type: "date" },
  { k: "arrivedFrom", label: "Arriving from (city, country)" },
  { k: "portOfArrival", label: "Port of arrival in India", optional: true },
  { k: "nextDestination", label: "Next destination", optional: true },
  { k: "purposeOfVisit", label: "Purpose of visit" },
  { k: "permanentAddress", label: "Address in your home country", span: true },
  { k: "contactInIndia", label: "Contact in India (optional)", span: true, optional: true },
];

function FormC({ c }: { c: Checkout; countries: Country[] }) {
  const router = useRouter();
  const [v, setV] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Errors>({});
  const [msg, setMsg] = useState<string | null>(c.hasFormC ? "Form C details saved. Enter them again only to change them." : null);
  const [busy, start] = useTransition();
  const submit = () =>
    start(async () => {
      const input = Object.fromEntries(FORM_C_FIELDS.map((f) => [f.k, v[f.k]?.trim() ? v[f.k].trim() : f.optional ? null : ""])) as unknown as FormCInput;
      const res = await saveFormC(c.code, input);
      if (res.ok) {
        setErrors({});
        setV({});
        setMsg("Form C details saved.");
        router.refresh();
      } else {
        setErrors(res.fieldErrors ?? {});
        setMsg(res.error);
      }
    });
  return (
    <form className="flex flex-col gap-6" onSubmit={(e) => (e.preventDefault(), submit())} noValidate>
      <div className="flex flex-col gap-2">
        <h3 className="display text-3xl">Form C</h3>
        <p className="text-small text-muted">The property files this with the Bureau of Immigration (FRRO) within 24 hours of your arrival. Passport and visa numbers are stored encrypted.</p>
      </div>
      <div className="grid gap-6 sm:grid-cols-2">
        {FORM_C_FIELDS.map((f) => {
          const id = `fc-${f.k}`;
          const common = { id, value: v[f.k] ?? "", "aria-invalid": errors[f.k] ? true : undefined, "aria-describedby": errors[f.k] ? `${id}-err` : undefined, className: cx(control, f.type === "select" && "bg-base [&>option]:bg-base-raised") };
          return (
            <Field key={f.k} id={id} label={f.label} error={errors[f.k]} className={f.span ? "sm:col-span-2" : undefined}>
              {f.type === "select" ? (
                <select {...common} onChange={(e) => setV((x) => ({ ...x, [f.k]: e.target.value }))}>
                  <option value="">Choose</option>
                  <option value="F">Female</option>
                  <option value="M">Male</option>
                  <option value="X">Another gender</option>
                </select>
              ) : (
                <input {...common} type={f.type ?? "text"} onChange={(e) => setV((x) => ({ ...x, [f.k]: e.target.value }))} />
              )}
            </Field>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-6">
        <Button variant="line" type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save Form C details"}
        </Button>
        {msg ? <p role="status" className="text-small text-muted">{msg}</p> : null}
      </div>
    </form>
  );
}
