"use server";

/**
 * Guest reviews. Real reviews only: each one is entered by an admin who
 * confirms it came from a real guest, with where it came from. The Guest
 * Words chapter only appears once at least one review is published.
 */
import { revalidateTag } from "next/cache";
import { z } from "zod";
import { guarded } from "@/features/admin/guarded";
import { audit } from "@/features/audit/log";
import { ActionError } from "@/lib/action-result";
import { db } from "@/lib/db";

const refresh = () => revalidateTag("homepage", { expire: 0 });

const reviewSchema = z.object({
  authorName: z.string().trim().min(1, "Add the guest's name as they gave it.").max(60),
  authorCity: z.string().trim().max(60).nullable(),
  quote: z.string().trim().min(10, "Paste the guest's words.").max(600, "Keep it under 600 characters."),
  rating: z.number().int().min(1).max(5).nullable(),
  stayedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  source: z.enum(["direct", "airbnb", "booking.com", "google", "other"]),
  sourceUrl: z.url({ protocol: /^https$/, message: "Use the full https:// link." }).nullable(),
  unitId: z.string().min(1).nullable(),
  sortOrder: z.number().int().min(0).max(999),
});
export type ReviewInput = z.infer<typeof reviewSchema>;

function fieldErrors(e: z.ZodError) {
  const out: Record<string, string> = {};
  for (const i of e.issues) out[String(i.path[0])] ??= i.message;
  return out;
}

/**
 * Create (no id) or update a review. Creating requires `confirmedReal` — the
 * admin's statement that this is a real guest's words — and it's recorded.
 */
export async function saveReview(id: string | null, input: ReviewInput, confirmedReal: boolean) {
  return guarded("reviews.edit", async (admin) => {
    const parsed = reviewSchema.safeParse(input);
    if (!parsed.success) throw new ActionError("Some fields need a look.", { fieldErrors: fieldErrors(parsed.error) });
    const r = parsed.data;
    if (!id && confirmedReal !== true) throw new ActionError("Confirm this review is a real guest's words, as they wrote them.");
    if (r.unitId && !(await db.unit.count({ where: { id: r.unitId, deletedAt: null } }))) throw new ActionError("That residence no longer exists.");
    const data = { ...r, stayedOn: r.stayedOn ? new Date(`${r.stayedOn}T00:00:00Z`) : null };

    const saved = await db.$transaction(async (tx) => {
      if (id) {
        const before = await tx.review.findUnique({ where: { id } });
        if (!before) throw new ActionError("That review was deleted. Reload the page.");
        const after = await tx.review.update({ where: { id }, data });
        await audit(tx, admin, "review.edit", { type: "Review", id }, before, after);
        return after;
      }
      const created = await tx.review.create({ data: { ...data, published: false } });
      await audit(tx, admin, "review.create", { type: "Review", id: created.id }, undefined, { ...created, confirmedReal: true });
      return created;
    });
    if (saved.published) refresh();
    return { id: saved.id };
  });
}

export async function setReviewPublished(id: string, published: boolean) {
  return guarded("reviews.edit", async (admin) => {
    const on = z.boolean().parse(published);
    await db.$transaction(async (tx) => {
      const before = await tx.review.findUnique({ where: { id }, select: { published: true } });
      if (!before) throw new ActionError("That review was deleted. Reload the page.");
      await tx.review.update({ where: { id }, data: { published: on } });
      await audit(tx, admin, on ? "review.publish" : "review.unpublish", { type: "Review", id }, before, { published: on });
    });
    refresh();
    return {};
  });
}

export async function deleteReview(id: string) {
  return guarded("reviews.edit", async (admin) => {
    await db.$transaction(async (tx) => {
      const before = await tx.review.findUnique({ where: { id } });
      if (!before) return;
      await tx.review.delete({ where: { id } });
      await audit(tx, admin, "review.delete", { type: "Review", id }, before);
    });
    refresh();
    return {};
  });
}
