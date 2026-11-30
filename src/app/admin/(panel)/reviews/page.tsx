import { requireAdmin } from "@/features/auth/guards";
import { db } from "@/lib/db";
import { ReviewsManager } from "./reviews-manager";

export const instant = false;
export const metadata = { title: "Reviews" };

export default async function ReviewsAdmin() {
  await requireAdmin();
  const [reviews, units, chapter] = await Promise.all([
    db.review.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }] }),
    db.unit.findMany({ where: { deletedAt: null }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true } }),
    db.homeChapter.findUnique({ where: { key: "GUEST_WORDS" }, select: { enabled: true } }),
  ]);
  return (
    <ReviewsManager
      units={units}
      chapterOn={chapter?.enabled ?? true}
      reviews={reviews.map((r) => ({
        id: r.id,
        published: r.published,
        input: {
          authorName: r.authorName,
          authorCity: r.authorCity,
          quote: r.quote,
          rating: r.rating,
          stayedOn: r.stayedOn?.toISOString().slice(0, 10) ?? null,
          source: r.source as "direct",
          sourceUrl: r.sourceUrl,
          unitId: r.unitId,
          sortOrder: r.sortOrder,
        },
      }))}
    />
  );
}
