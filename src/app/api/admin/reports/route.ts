import { withAdmin } from "@/features/auth/guards";
import { bookingsCsv, gstCsv, reportRange } from "@/features/ops/reports";

/** GET /api/admin/reports?type=bookings|gst&from=&to= — CSV downloads. Owner only. */
export const GET = withAdmin("reports.view", async (_admin, request: Request) => {
  const sp = new URL(request.url).searchParams;
  const { from, to } = reportRange(sp.get("from") ?? undefined, sp.get("to") ?? undefined);
  const type = sp.get("type") === "gst" ? "gst" : "bookings";
  const csv = type === "gst" ? await gstCsv(from, to) : await bookingsCsv(from, to);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="urban-nova-${type}-${from}-to-${to}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
});
