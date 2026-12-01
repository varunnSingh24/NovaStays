import "server-only";
import { randomBytes } from "node:crypto";
import { isOverlap } from "@/features/booking/hold";
import { addDays, todayIST } from "@/lib/dates";
import { db } from "@/lib/db";
import { buildIcs, parseIcs } from "./ical-format";

/**
 * Calendar sync with other channels (Airbnb, Booking.com, Google Calendar):
 * each residence publishes a secret .ics URL of its busy dates, and can
 * import another channel's .ics as ICAL blocks. iCal is a polling protocol
 * (other channels fetch every 1–3 hours), so it can't prevent a double
 * booking made in that window: conflicts are reported, never overwritten.
 */
export async function ensureFeed(unitId: string) {
  const f = await db.iCalFeed.findUnique({ where: { unitId } });
  if (f) return f;
  return db.iCalFeed.upsert({ where: { unitId }, update: {}, create: { unitId, exportToken: randomBytes(24).toString("base64url") } });
}

export async function regenerateExportToken(unitId: string) {
  await ensureFeed(unitId);
  return db.iCalFeed.update({ where: { unitId }, data: { exportToken: randomBytes(24).toString("base64url") } });
}

/** The .ics for a token, or null. Bookings and your own blocks; imported blocks are left out, so channels don't echo each other. */
export async function exportIcs(token: string) {
  const feed = await db.iCalFeed.findUnique({ where: { exportToken: token }, select: { unitId: true, unit: { select: { name: true, deletedAt: true } } } });
  if (!feed || feed.unit.deletedAt) return null;
  const from = new Date(`${addDays(todayIST(), -30)}T00:00:00Z`);
  const [bookings, blocks] = await Promise.all([
    db.booking.findMany({ where: { unitId: feed.unitId, checkOut: { gt: from }, status: { in: ["CONFIRMED", "CHECKED_IN", "COMPLETED", "HELD"] } }, select: { id: true, checkIn: true, checkOut: true, status: true, holdExpiresAt: true } }),
    db.blockedDate.findMany({ where: { unitId: feed.unitId, endDate: { gt: from }, reason: { not: "ICAL" } }, select: { id: true, startDate: true, endDate: true } }),
  ]);
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const now = Date.now();
  return buildIcs(`${feed.unit.name} · Urban Nova Stays`, [
    ...bookings.filter((b) => b.status !== "HELD" || (b.holdExpiresAt && b.holdExpiresAt.getTime() > now)).map((b) => ({ uid: `${b.id}@urbannova-booking`, start: iso(b.checkIn), end: iso(b.checkOut), summary: "Reserved" })),
    ...blocks.map((b) => ({ uid: `${b.id}@urbannova-block`, start: iso(b.startDate), end: iso(b.endDate), summary: "Not available" })),
  ]);
}

async function fetchIcs(url: string) {
  const u = new URL(url);
  if (u.protocol !== "https:" && !(process.env.NODE_ENV !== "production" && /^(localhost|127\.0\.0\.1)$/.test(u.hostname))) throw new Error("Use an https:// calendar link.");
  const res = await fetch(u, { signal: AbortSignal.timeout(15_000), headers: { Accept: "text/calendar" }, redirect: "follow", cache: "no-store" });
  if (!res.ok) throw new Error(`The calendar link answered ${res.status}.`);
  const text = await res.text();
  if (text.length > 2_000_000) throw new Error("That calendar is too large.");
  if (!text.includes("BEGIN:VCALENDAR")) throw new Error("That link isn't an iCal calendar.");
  return text;
}

/**
 * Import one residence's external calendar: future events become ICAL
 * blocks (matched by UID, so re-syncing updates them), events that vanished
 * are released. An event that collides with a booking or your own block here
 * is skipped and reported: that's a double booking for you to resolve.
 */
export async function syncFeed(unitId: string) {
  const feed = await db.iCalFeed.findUnique({ where: { unitId } });
  if (!feed?.importUrl) return { imported: 0, removed: 0, conflicts: [] as string[] };
  const label = feed.importLabel || "Another channel";
  try {
    const events = parseIcs(await fetchIcs(feed.importUrl));
    const today = todayIST();
    const horizon = addDays(today, 730);
    const wanted = events.filter((e) => e.end > today && e.start < horizon).map((e) => ({ ...e, end: e.end > horizon ? horizon : e.end }));
    const conflicts: string[] = [];
    let imported = 0;
    for (const e of wanted) {
      try {
        const existing = await db.blockedDate.findUnique({ where: { unitId_externalUid: { unitId, externalUid: e.uid } }, select: { id: true, startDate: true, endDate: true } });
        const start = new Date(`${e.start}T00:00:00Z`);
        const end = new Date(`${e.end}T00:00:00Z`);
        if (existing && existing.startDate.getTime() === start.getTime() && existing.endDate.getTime() === end.getTime()) {
          imported++;
          continue;
        }
        if (existing) await db.blockedDate.update({ where: { id: existing.id }, data: { startDate: start, endDate: end } });
        else await db.blockedDate.create({ data: { unitId, startDate: start, endDate: end, reason: "ICAL", externalUid: e.uid, note: `${label}${e.summary ? `: ${e.summary.slice(0, 80)}` : ""}` } });
        imported++;
      } catch (err) {
        if (!isOverlap(err)) throw err;
        conflicts.push(`${e.start} → ${e.end}`);
      }
    }
    const keep = wanted.map((e) => e.uid);
    const { count: removed } = await db.blockedDate.deleteMany({ where: { unitId, reason: "ICAL", externalUid: { notIn: keep.length ? keep : ["-"] } } });
    await db.iCalFeed.update({
      where: { unitId },
      data: { lastSyncedAt: new Date(), lastImported: imported, lastError: conflicts.length ? `${label} has ${conflicts.length} stay${conflicts.length === 1 ? "" : "s"} overlapping bookings or blocks here: ${conflicts.join(", ")}` : null },
    });
    return { imported, removed, conflicts };
  } catch (e) {
    await db.iCalFeed.update({ where: { unitId }, data: { lastSyncedAt: new Date(), lastError: e instanceof Error ? e.message : String(e) } });
    throw e;
  }
}

/** Every residence with an import link (cron, every 10 minutes). */
export async function syncAllFeeds() {
  const feeds = await db.iCalFeed.findMany({ where: { importUrl: { not: null } }, select: { unitId: true } });
  const stats = { feeds: feeds.length, ok: 0, failed: 0, conflicts: 0 };
  for (const f of feeds) {
    try {
      const r = await syncFeed(f.unitId);
      stats.ok++;
      stats.conflicts += r.conflicts.length;
    } catch {
      stats.failed++;
    }
  }
  return stats;
}
