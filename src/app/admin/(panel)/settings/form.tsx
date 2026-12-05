"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { saveSettings, type SettingsInput } from "@/features/ops/settings-actions";
import { NumberInput, Select, TextInput } from "@/ui/admin-kit";
import { Button } from "@/ui/primitives";

type Values = Omit<SettingsInput, "notifyEmails" | "notifyWhatsapps"> & { notifyEmails: string[]; notifyWhatsapps: string[] };

export function SettingsForm({ initial, policies, placeholders, readOnly }: { initial: Values; policies: { id: string; name: string; summary: string }[]; placeholders: string[]; readOnly: boolean }) {
  const router = useRouter();
  const [v, setV] = useState({ ...initial, notifyEmails: initial.notifyEmails.join(", "), notifyWhatsapps: initial.notifyWhatsapps.join(", ") });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((s) => ({ ...s, [k]: e.target.value }));
  const flag = (group: string) => (placeholders.includes(group) ? "Needs info" : undefined);
  const list = (s: string) => s.split(/[,\s]+/).map((x) => x.trim()).filter(Boolean);

  const submit = () =>
    start(async () => {
      setErrors({});
      const r = await saveSettings({ ...v, idRetentionDays: Number(v.idRetentionDays), notifyEmails: list(v.notifyEmails), notifyWhatsapps: list(v.notifyWhatsapps) });
      if (r.ok) toast("Settings saved");
      else {
        setErrors(r.fieldErrors ?? {});
        toast.error(r.error);
      }
      router.refresh();
    });

  return (
    <form className="flex max-w-4xl flex-col gap-12" onSubmit={(e) => (e.preventDefault(), submit())}>
      <fieldset disabled={readOnly} className="flex flex-col gap-12">
        <Group title="Business">
          <TextInput label="Name guests see" value={v.businessName} error={errors.businessName} onChange={set("businessName")} />
          <TextInput label="Legal name (on invoices)" value={v.legalName ?? ""} hint={flag("legalName")} error={errors.legalName} onChange={set("legalName")} />
          <TextInput label="GSTIN" value={v.gstin ?? ""} hint={flag("gstin") ?? "Leave empty if you're not registered for GST (ask your CA first: the site charges GST)."} error={errors.gstin} onChange={set("gstin")} />
          <TextInput label="Invoice prefix" value={v.invoicePrefix} hint="UNS gives UNS/2026-27/000001. Change it only before your first invoice." error={errors.invoicePrefix} onChange={set("invoicePrefix")} />
        </Group>
        <Group title="Address">
          <TextInput label="Street address" className="md:col-span-2" value={v.addressLine ?? ""} hint={flag("address")} error={errors.addressLine} onChange={set("addressLine")} />
          <TextInput label="City" value={v.city ?? ""} hint={flag("city")} error={errors.city} onChange={set("city")} />
          <TextInput label="State" value={v.state ?? ""} error={errors.state} onChange={set("state")} />
          <TextInput label="PIN code" value={v.postalCode ?? ""} error={errors.postalCode} onChange={set("postalCode")} />
        </Group>
        <Group title="Contact (shown to guests)">
          <TextInput label="Phone" value={v.phone ?? ""} placeholder="+91…" hint={flag("phone")} error={errors.phone} onChange={set("phone")} />
          <TextInput label="WhatsApp" value={v.whatsapp ?? ""} placeholder="+91…" hint={flag("whatsapp")} error={errors.whatsapp} onChange={set("whatsapp")} />
          <TextInput label="Email" type="email" value={v.email ?? ""} hint={flag("email")} error={errors.email} onChange={set("email")} />
          <TextInput label="Instagram link" value={v.instagram ?? ""} error={errors.instagram} onChange={set("instagram")} />
        </Group>
        <Group title="Stays">
          <TextInput label="Check-in from" type="time" value={v.defaultCheckInTime} hint={flag("checkInOut") ?? "Residences can override."} error={errors.defaultCheckInTime} onChange={set("defaultCheckInTime")} />
          <TextInput label="Check-out by" type="time" value={v.defaultCheckOutTime} error={errors.defaultCheckOutTime} onChange={set("defaultCheckOutTime")} />
          <Select
            label="Default cancellation policy"
            value={v.defaultCancellationId ?? ""}
            hint={flag("defaultCancellation") ?? policies.find((p) => p.id === v.defaultCancellationId)?.summary}
            onChange={set("defaultCancellationId")}
            options={[{ value: "", label: "Choose…" }, ...policies.map((p) => ({ value: p.id, label: p.name }))]}
          />
          <TextInput label="House manual link (optional)" value={v.houseManualUrl ?? ""} error={errors.houseManualUrl} onChange={set("houseManualUrl")} />
          <NumberInput label="Keep guest ID for (days after check-out)" min={1} max={365} value={Number(v.idRetentionDays)} hint={flag("idRetention")} onValue={(n) => setV((s) => ({ ...s, idRetentionDays: Math.round(n ?? 30) }))} />
        </Group>
        <Group title="Alerts to you">
          <TextInput label="Emails (comma-separated)" className="md:col-span-2" value={v.notifyEmails} hint={flag("notifications") ?? "New bookings, cancellations, failed payments."} error={errors["notifyEmails.0"]} onChange={set("notifyEmails")} />
          <TextInput label="WhatsApp numbers (comma-separated)" className="md:col-span-2" value={v.notifyWhatsapps} placeholder="+919800000000" error={errors["notifyWhatsapps.0"]} onChange={set("notifyWhatsapps")} />
        </Group>
      </fieldset>
      {readOnly ? (
        <p className="text-muted">Only the owner can change settings.</p>
      ) : (
        <Button variant="accent" className="self-start" disabled={pending}>
          {pending ? "Saving…" : "Save settings"}
        </Button>
      )}
    </form>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="grid gap-6 md:grid-cols-2">
      <legend className="display mb-6 text-3xl">{title}</legend>
      {children}
    </fieldset>
  );
}
