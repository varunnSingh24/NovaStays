/**
 * Human labels for placeholder fields, used by the "Needs info" badges.
 * Field keys match `placeholderFields` entries written by prisma/seed.ts.
 */
const labels: Record<string, string> = {
  // Unit
  name: "Name",
  type: "Type",
  maxGuests: "Max guests",
  bedrooms: "Bedrooms",
  beds: "Beds",
  bathrooms: "Bathrooms",
  areaSqft: "Area",
  floor: "Floor",
  view: "View",
  signatureFeature: "Signature feature",
  tagline: "Tagline",
  story: "Story",
  specs: "Detail facts",
  houseRules: "House rules",
  location: "Address & map pin",
  rates: "Rates",
  cleaningFee: "Cleaning fee",
  extraGuestFee: "Extra-guest fee",
  deposit: "Deposit",
  minNights: "Minimum nights",
  photos: "Photos",
  // Settings
  city: "City & area",
  address: "Business address",
  phone: "Phone",
  whatsapp: "WhatsApp",
  email: "Email",
  gstin: "GSTIN",
  legalName: "Legal name",
  checkInOut: "Check-in / check-out times",
  defaultCancellation: "Cancellation policy",
  taxRates: "GST rates (confirm with your CA)",
  idRetention: "ID retention days",
  notifications: "Notification recipients",
  logo: "Logo",
};

export function describePlaceholders(fields: string[]): string[] {
  return fields.map((f) => labels[f] ?? f);
}
