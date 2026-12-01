/**
 * iCalendar (RFC 5545), only the subset channel managers use for
 * availability: all-day VEVENTs with DTSTART/DTEND dates and a UID. Pure.
 */

export type IcsEvent = { uid: string; start: string; end: string; summary?: string };

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const ymd = (iso: string) => iso.replace(/-/g, "");
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/** Lines longer than 75 octets are folded with CRLF + space. */
function fold(line: string) {
  const out: string[] = [];
  let rest = line;
  while (Buffer.byteLength(rest) > 75) {
    let cut = 75;
    while (Buffer.byteLength(rest.slice(0, cut)) > 75) cut--;
    out.push(rest.slice(0, cut));
    rest = ` ${rest.slice(cut)}`;
  }
  out.push(rest);
  return out.join("\r\n");
}

/** A calendar of busy dates. No guest names or details: other channels only need "not available". */
export function buildIcs(name: string, events: IcsEvent[], now = new Date()) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Urban Nova Stays//Availability//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${esc(name)}`,
    ...events.flatMap((e) => [
      "BEGIN:VEVENT",
      `UID:${esc(e.uid)}`,
      `DTSTAMP:${stamp(now)}`,
      `DTSTART;VALUE=DATE:${ymd(e.start)}`,
      `DTEND;VALUE=DATE:${ymd(e.end)}`,
      `SUMMARY:${esc(e.summary ?? "Not available")}`,
      "TRANSP:OPAQUE",
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}

/** "20270501" or "20270501T140000Z" → "2027-05-01" (date-times keep their calendar date, in UTC or as written). */
function toISODate(v: string) {
  const m = /^(\d{4})(\d{2})(\d{2})/.exec(v.trim());
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

/** All-day (or timed) events with a start; a missing end means one night. Cancelled events are dropped. */
export function parseIcs(text: string): IcsEvent[] {
  const unfolded = text.replace(/\r\n/g, "\n").replace(/\n[ \t]/g, "");
  const events: IcsEvent[] = [];
  let cur: Record<string, string> | null = null;
  for (const raw of unfolded.split("\n")) {
    const line = raw.trimEnd();
    if (line === "BEGIN:VEVENT") cur = {};
    else if (line === "END:VEVENT" && cur) {
      const start = cur.DTSTART ? toISODate(cur.DTSTART) : null;
      let end = cur.DTEND ? toISODate(cur.DTEND) : null;
      if (start && cur.STATUS?.toUpperCase() !== "CANCELLED") {
        if (!end || end <= start) end = new Date(Date.parse(`${start}T00:00:00Z`) + 864e5).toISOString().slice(0, 10);
        events.push({ uid: cur.UID || `${start}-${end}`, start, end, summary: cur.SUMMARY?.replace(/\\([,;\\])/g, "$1").replace(/\\n/gi, " ") });
      }
      cur = null;
    } else if (cur) {
      const i = line.indexOf(":");
      if (i > 0) {
        const key = line.slice(0, i).split(";")[0].toUpperCase();
        if (!(key in cur)) cur[key] = line.slice(i + 1);
      }
    }
  }
  return events;
}
