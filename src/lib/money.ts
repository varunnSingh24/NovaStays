/** Money helpers. Amounts are integer paise everywhere; rupees only at the edges. Safe on the client (no zod). */
export const toPaise = (r: number | null) => (r == null ? null : Math.round(r * 100));
export const toRupees = (p: number | null) => (p == null ? null : Math.round(p / 100));

export function formatINR(paise: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(paise / 100);
}
