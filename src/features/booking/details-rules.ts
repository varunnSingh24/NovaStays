/**
 * Guest-details rules shared by the server and the checkout form: which
 * documents are needed, what's still missing, file types. No validation
 * library here, so the browser doesn't download one (schemas live in details.ts).
 */
export const ID_NOTICE_VERSION = "2026-12";

export const DOC_KINDS = ["AADHAAR_MASKED", "PASSPORT_BIO", "VISA", "DRIVING_LICENCE", "VOTER_ID", "OTHER_GOVT_ID"] as const;
export type DocKind = (typeof DOC_KINDS)[number];
export const DOC_LABEL: Record<DocKind, string> = {
  AADHAAR_MASKED: "Aadhaar (masked)",
  PASSPORT_BIO: "Passport (photo page)",
  VISA: "Visa",
  DRIVING_LICENCE: "Driving licence",
  VOTER_ID: "Voter ID",
  OTHER_GOVT_ID: "Other government photo ID",
};

export const DOC_MIME = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "application/pdf"] as const;
export const DOC_MAX_BYTES = 10 * 1024 * 1024;

/** Which documents this guest still has to upload. */
export function missingDocuments(nationality: string, have: DocKind[]): string[] {
  if (nationality !== "IN") {
    return [...(have.includes("PASSPORT_BIO") ? [] : ["Passport (photo page)"]), ...(have.includes("VISA") ? [] : ["Visa"])];
  }
  return have.some((k) => k !== "VISA") ? [] : ["A government photo ID"];
}

type Status = {
  guest: { signedIn: boolean; fullName: string; email: string | null; phone: string | null; phoneVerified: boolean; addressLine: string | null; city: string | null; postalCode: string | null; country: string; nationality: string };
  documents: { kind: string }[];
  idConsent: boolean;
  hasFormC: boolean;
};

/** Everything checkout needs before payment, as a list of what's still missing. */
export function detailsMissing(c: Status): string[] {
  const g = c.guest;
  const out: string[] = [];
  if (!g.signedIn) return ["Sign in"];
  if (!g.fullName || !g.email || !g.addressLine || !g.city || !g.postalCode) out.push("Your contact details and address");
  if (!g.phone || !g.phoneVerified) out.push("A verified phone number");
  out.push(...missingDocuments(g.nationality, c.documents.map((d) => d.kind as DocKind)));
  if (!c.idConsent) out.push("Consent to keep your ID for the stay");
  if (g.nationality !== "IN" && !c.hasFormC) out.push("Form C details");
  return out;
}

export const detailsComplete = (c: Status) => detailsMissing(c).length === 0;

/** The real type of an uploaded file, from its first bytes (never trust the name or the browser's claim). */
export function sniffMime(head: Uint8Array): (typeof DOC_MIME)[number] | null {
  const at = (i: number, ...bytes: number[]) => bytes.every((b, j) => head[i + j] === b);
  const ascii = (i: number, s: string) => at(i, ...[...s].map((ch) => ch.charCodeAt(0)));
  if (at(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (ascii(0, "RIFF") && ascii(8, "WEBP")) return "image/webp";
  if (ascii(0, "%PDF-")) return "application/pdf";
  if (ascii(4, "ftyp")) {
    const brand = String.fromCharCode(...head.slice(8, 12));
    if (["heic", "heix", "hevc", "hevx", "heim", "heis"].includes(brand)) return "image/heic";
    if (["mif1", "msf1"].includes(brand)) return "image/heif";
  }
  return null;
}
