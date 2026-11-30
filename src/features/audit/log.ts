import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { AdminContext } from "@/features/auth/guards";

type Tx = Prisma.TransactionClient;

/**
 * Append an audit entry (who, what, before/after). Call inside the same
 * transaction as the change, so a change is never recorded without its entry, or the reverse.
 */
export function audit(
  tx: Tx,
  admin: Pick<AdminContext, "id" | "role">,
  action: string,
  entity: { type: string; id: string },
  before?: unknown,
  after?: unknown,
) {
  const json = (v: unknown) => (v === undefined ? undefined : (JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue));
  return tx.auditLog.create({
    data: {
      actorId: admin.id,
      actorRole: admin.role,
      action,
      entityType: entity.type,
      entityId: entity.id,
      before: json(before),
      after: json(after),
    },
  });
}
