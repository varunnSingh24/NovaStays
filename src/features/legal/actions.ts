"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { z } from "zod";
import { guarded } from "@/features/admin/guarded";
import { audit } from "@/features/audit/log";
import { ActionError } from "@/lib/action-result";
import { db } from "@/lib/db";

const schema = z.object({ title: z.string().trim().min(2).max(80), body: z.string().max(60_000) });

/** Save a legal page. Any edit clears "reviewed", unless this save is the review. Owner only. */
export async function saveLegalPage(slug: string, input: z.input<typeof schema>, reviewed: boolean) {
  return guarded("settings.edit", async (admin) => {
    const v = schema.safeParse(input);
    if (!v.success) throw new ActionError(v.error.issues[0].message);
    await db.$transaction(async (tx) => {
      const before = await tx.legalPage.findUnique({ where: { slug } });
      if (!before) throw new ActionError("No such page.");
      const changed = before.title !== v.data.title || before.body !== v.data.body;
      const reviewedAt = reviewed ? new Date() : changed ? null : before.reviewedAt;
      await tx.legalPage.update({ where: { slug }, data: { ...v.data, reviewedAt } });
      await audit(tx, admin, reviewed ? "legal.review" : "legal.update", { type: "LegalPage", id: slug }, { title: before.title, reviewedAt: before.reviewedAt }, { title: v.data.title, reviewedAt });
    });
    revalidateTag("legal", { expire: 0 });
    revalidatePath(`/${slug}`);
    revalidatePath("/admin/legal");
    return {};
  });
}
