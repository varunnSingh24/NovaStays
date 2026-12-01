import "server-only";

/**
 * ISO 3166 countries with English names, from the runtime's own region data
 * (built on the server and passed to forms, so server and browser agree).
 */
let cached: { code: string; name: string }[] | null = null;
const NOT_COUNTRIES = new Set(["EU", "EZ", "UN", "QO", "XA", "XB", "ZZ", "AC", "CP", "DG", "EA", "IC", "TA", "CQ"]);

export function countries() {
  if (cached) return cached;
  const names = new Intl.DisplayNames(["en"], { type: "region" });
  const out: { code: string; name: string }[] = [];
  for (let a = 65; a <= 90; a++)
    for (let b = 65; b <= 90; b++) {
      const code = String.fromCharCode(a, b);
      if (NOT_COUNTRIES.has(code)) continue;
      const name = names.of(code);
      if (name && name !== code) out.push({ code, name });
    }
  out.sort((x, y) => (x.code === "IN" ? -1 : y.code === "IN" ? 1 : x.name.localeCompare(y.name)));
  return (cached = out);
}

/** "GB" → "United Kingdom" (the code itself if unknown). */
export function countryName(code: string | null | undefined) {
  if (!code) return "—";
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}
