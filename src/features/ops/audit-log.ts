import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";

/** The activity log, newest first, filtered by what changed and who did it. */
export async function listAudit(f: { entity?: string; action?: string; actor?: string; before?: string }) {
  const where: Prisma.AuditLogWhereInput = {};
  if (f.entity) where.entityType = f.entity;
  if (f.action) where.action = { contains: f.action.toLowerCase() };
  if (f.actor) where.actor = { email: { contains: f.actor.toLowerCase() } };
  if (f.before) where.createdAt = { lt: new Date(f.before) };
  const [rows, entities] = await Promise.all([
    db.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, take: 100, include: { actor: { select: { email: true } } } }),
    db.auditLog.findMany({ distinct: ["entityType"], select: { entityType: true }, orderBy: { entityType: "asc" } }),
  ]);
  return { rows, entities: entities.map((e) => e.entityType), next: rows.length === 100 ? rows[99].createdAt.toISOString() : null };
}
