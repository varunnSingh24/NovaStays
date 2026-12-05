import "server-only";
import { AuthError, assertAdmin } from "@/features/auth/guards";
import type { AdminAction } from "@/features/auth/access";
import { ActionError, type ActionResult } from "@/lib/action-result";
import { reportError } from "@/features/monitoring/report";

/**
 * Wrap an admin Server Action: check the session and role for `action`, run it,
 * and turn every failure into a calm ActionResult. Unexpected errors are logged,
 * never shown.
 */
export async function guarded<T extends object>(
  action: AdminAction,
  fn: (admin: Awaited<ReturnType<typeof assertAdmin>>) => Promise<T>,
): Promise<ActionResult<T>> {
  try {
    const admin = await assertAdmin(action);
    return { ok: true, ...(await fn(admin)) };
  } catch (e) {
    if (e instanceof AuthError) return { ok: false, error: e.code === "ROLE_TOO_LOW" ? "Only the owner can do that." : "Your session has ended. Sign in again." };
    if (e instanceof ActionError) return { ok: false, error: e.message, ...e.extra };
    reportError(e, `admin.${action}`);
    return { ok: false, error: "Something went wrong. Nothing was changed." };
  }
}
