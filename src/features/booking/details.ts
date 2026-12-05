/**
 * Checkout "Your details": what a guest must give before paying, and the
 * rules for ID documents and Form C. The validation schemas (server); the
 * rules themselves are in details-rules.ts (also used by the browser).
 *
 * Indian guests: one government photo ID (masked Aadhaar, passport, driving
 * licence, voter ID or other). Foreign nationals: passport and visa, plus the
 * Form C fields (the property must file Form C with the FRRO within 24 hours
 * of arrival). ID processing needs explicit consent (DPDP Act).
 */
import { z } from "zod";
import { phoneFromInput } from "@/features/messaging/provider";
/** Accepts local Indian formats (98765 43210) as well as full international numbers. */
const phoneInput = (v: string) => {
  if (!v.trim()) return "";
  try {
    return phoneFromInput(v);
  } catch {
    return v.trim();
  }
};


export * from "./details-rules";

const text = (max: number) => z.string().trim().min(1, "Required").max(max);
const optional = (max: number) => z.string().trim().max(max).transform((v) => v || null).nullable();

export const detailsSchema = z.object({
  fullName: text(120),
  email: z.email("Enter a valid email").max(160),
  phone: z.string().transform(phoneInput).pipe(z.string().regex(/^\+[1-9]\d{7,14}$/, "Include the country code, e.g. +91 98765 43210")),
  addressLine: text(240),
  city: text(80),
  state: optional(80),
  postalCode: text(16),
  country: z.string().trim().regex(/^[A-Z]{2}$/, "Choose a country"),
  nationality: z.string().trim().regex(/^[A-Z]{2}$/, "Choose a nationality"),
  arrivalTime: z.string().trim().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a time like 15:30").nullable(),
  specialRequests: optional(1000),
  idConsent: z.literal(true, { message: "Please agree, so we can keep your ID for the stay" }),
});
export type DetailsInput = z.input<typeof detailsSchema>;

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use the date picker");
export const formCSchema = z.object({
  surname: text(80),
  givenName: text(120),
  gender: z.enum(["F", "M", "X"], { message: "Choose one" }),
  dateOfBirth: date,
  passportNumber: z.string().trim().regex(/^[A-Z0-9]{5,20}$/i, "Letters and digits only"),
  passportPlaceIssue: text(80),
  passportIssueDate: date,
  passportExpiry: date,
  visaNumber: z.string().trim().max(30).transform((v) => v || null).nullable(),
  visaType: optional(40),
  visaPlaceIssue: optional(80),
  visaIssueDate: date.nullable(),
  visaExpiry: date.nullable(),
  arrivedFrom: text(120),
  arrivalInIndia: date,
  portOfArrival: optional(80),
  nextDestination: optional(120),
  purposeOfVisit: text(80),
  permanentAddress: text(300),
  contactInIndia: optional(160),
});
export type FormCInput = z.input<typeof formCSchema>;
