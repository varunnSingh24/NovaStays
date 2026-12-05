/**
 * Calendar dates as "YYYY-MM-DD" strings in India time. Stays are calendar
 * dates, not instants, so all maths happens on UTC midnights of those strings
 * (no daylight-saving or timezone drift). Safe on server and client.
 */
export type ISODate = string;

const DAY = 864e5;
const re = /^\d{4}-\d{2}-\d{2}$/;

export const isISODate = (s: unknown): s is ISODate => typeof s === "string" && re.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

export function todayIST(now = new Date()): ISODate {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

const toUTC = (d: ISODate) => Date.parse(`${d}T00:00:00Z`);
const fromUTC = (ms: number): ISODate => new Date(ms).toISOString().slice(0, 10);

export const addDays = (d: ISODate, n: number) => fromUTC(toUTC(d) + n * DAY);
export const nightsBetween = (from: ISODate, to: ISODate) => Math.round((toUTC(to) - toUTC(from)) / DAY);
export const weekday = (d: ISODate) => new Date(toUTC(d)).getUTCDay();
export const startOfMonth = (d: ISODate) => `${d.slice(0, 7)}-01`;
export function addMonths(d: ISODate, n: number): ISODate {
  const x = new Date(toUTC(startOfMonth(d)));
  x.setUTCMonth(x.getUTCMonth() + n);
  return fromUTC(x.getTime());
}
export const daysInMonth = (d: ISODate) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7), 0)).getUTCDate();

export function formatDate(d: ISODate, style: "short" | "long" | "month" | "weekday-long" = "short") {
  const opts: Intl.DateTimeFormatOptions =
    style === "short"
      ? { day: "numeric", month: "short" }
      : style === "long"
        ? { day: "numeric", month: "long", year: "numeric" }
        : style === "month"
          ? { month: "long", year: "numeric" }
          : { weekday: "long", day: "numeric", month: "long", year: "numeric" };
  return new Intl.DateTimeFormat("en-IN", { ...opts, timeZone: "UTC" }).format(new Date(toUTC(d)));
}

/** Validate a stay from query params: both dates, check-out after check-in, not in the past. */
export function parseStay(from: unknown, to: unknown, today = todayIST()): { from: ISODate; to: ISODate; nights: number } | null {
  if (!isISODate(from) || !isISODate(to)) return null;
  const nights = nightsBetween(from, to);
  if (nights < 1 || nights > 365 || from < today) return null;
  return { from, to, nights };
}

/** "14:00" → "2 pm", "11:30" → "11:30 am". */
export function clock(t: string | null | undefined) {
  if (!t) return null;
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`;
}
