import { purgeGuestDocuments } from "@/features/booking/purge-ids";
import { purgeExpiredTrash } from "@/features/trash/purge";
import { cronAuthorised } from "@/lib/cron-auth";

/** Daily: empty Trash items older than 30 days, and delete ID documents past their retention. */
export const maxDuration = 300;

export async function GET(request: Request) {
  if (!cronAuthorised(request)) return Response.json({ error: "unauthorised" }, { status: 401 });
  return Response.json({ ...(await purgeExpiredTrash()), ...(await purgeGuestDocuments()) });
}
