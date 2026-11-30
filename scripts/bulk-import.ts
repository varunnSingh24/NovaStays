/**
 * One-time bulk import of photos from a folder, through the SAME pipeline as
 * admin uploads (same checks, same variants, same storage).
 *
 *   npm run photos:import -- ./import            import everything
 *   npm run photos:import -- ./import --dry-run  show what would happen
 *
 * Folder layout (names are case-insensitive):
 *   import/
 *     <property-slug>/
 *       hero/            IMG_0001.HEIC …
 *       rooms/<Room>/    e.g. rooms/Bedroom 1/IMG_0002.jpg   (room label from the folder)
 *       details/[<Room>/]
 *       time-of-day/<dawn|noon|golden|night>/
 *       floor-plan/
 *     brand/             site-wide photos for the Brand library
 *
 * Files already imported (same content) are skipped, so the command is safe to re-run.
 */
import "./load-env";
import { createHash } from "node:crypto";
import { readdir, readFile, stat } from "node:fs/promises";
import { basename, extname, join, relative } from "node:path";
import { planFile } from "@/features/photos/import-plan";
import { enqueuePhoto, runPhotoJobs } from "@/features/photos/jobs";
import { originalKey } from "@/features/photos/keys";
import { ACCEPTED_MIME, extensionFor, sniffImage } from "@/features/photos/sniff";
import { db } from "@/lib/db";
import { storage } from "@/lib/storage";

async function walk(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(p)));
    else if (entry.isFile()) out.push(p);
  }
  return out.sort();
}

async function main() {
  const args = process.argv.slice(2);
  const root = args.find((a) => !a.startsWith("--"));
  const dry = args.includes("--dry-run");
  if (!root || !(await stat(root).catch(() => null))?.isDirectory()) {
    console.error("Usage: npm run photos:import -- <folder> [--dry-run]");
    process.exit(2);
  }

  const units = new Map((await db.unit.findMany({ where: { deletedAt: null }, select: { id: true, slug: true, name: true } })).map((u) => [u.slug, u]));
  const counts = { queued: 0, duplicate: 0, skipped: 0 };

  for (const file of await walk(root)) {
    const plan = planFile(root, file);
    const rel = relative(root, file);
    if ("skip" in plan) {
      counts.skipped++;
      if (!basename(file).startsWith(".")) console.log(`  skip  ${rel}: ${plan.skip}`);
      continue;
    }
    const unit = plan.slug ? units.get(plan.slug) : null;
    if (plan.slug && !unit) {
      counts.skipped++;
      console.log(`  skip  ${rel}: no property with the address "${plan.slug}" (check Properties → Basics → Web address)`);
      continue;
    }
    const body = await readFile(file);
    const kind = sniffImage(body);
    if (!kind) {
      counts.skipped++;
      console.log(`  skip  ${rel}: not a JPG, PNG, HEIC or WebP image`);
      continue;
    }
    const sha256 = createHash("sha256").update(body).digest("hex");
    const unitId = unit?.id ?? null;
    if (await db.photo.findFirst({ where: { sha256, unitId, deletedAt: null }, select: { id: true } })) {
      counts.duplicate++;
      console.log(`  same  ${rel}: already imported`);
      continue;
    }
    const label = [plan.category.toLowerCase(), plan.roomLabel, plan.timeOfDay?.toLowerCase()].filter(Boolean).join(" · ");
    console.log(`  ${dry ? "would" : "add "}  ${rel} → ${unit?.name ?? "Brand library"} (${label})`);
    if (dry) {
      counts.queued++;
      continue;
    }

    const max = await db.photo.aggregate({ where: { unitId }, _max: { sortOrder: true } });
    const photo = await db.photo.create({
      data: {
        unitId, originalKey: `pending-${crypto.randomUUID()}`, originalName: basename(file), mimeType: ACCEPTED_MIME[kind], bytes: body.length,
        sha256, category: plan.category, roomLabel: plan.roomLabel, timeOfDay: plan.timeOfDay, sortOrder: (max._max.sortOrder ?? 0) + 1,
        status: "PROCESSING",
      },
    });
    const key = originalKey(photo.id, 0, extensionFor(kind) || extname(file).slice(1));
    await storage().put("originals", key, body, { contentType: ACCEPTED_MIME[kind], cacheControl: "3600" });
    await db.$transaction(async (tx) => {
      await tx.photo.update({ where: { id: photo.id }, data: { originalKey: key } });
      await enqueuePhoto(tx, photo.id, photo.variantVersion);
    });
    counts.queued++;
  }

  console.log(`\n${dry ? "Would import" : "Queued"} ${counts.queued}, already there ${counts.duplicate}, skipped ${counts.skipped}.`);
  if (dry || counts.queued === 0) return;

  console.log("Processing (AVIF + WebP at five sizes; HEIC takes a few seconds each)…");
  const stats = await runPhotoJobs({ db, storage: storage() }, { budgetMs: 6 * 60 * 60 * 1000 });
  console.log(`Done: ${stats.succeeded} ready, ${stats.failed} failed, ${stats.retried} will retry automatically.`);
  if (stats.failed) console.log("Failed photos show in the admin with the reason and a Retry button.");
  console.log("Covers aren't set automatically: choose one per property in Photos.");
}

if (process.argv[1]?.endsWith("bulk-import.ts")) {
  main()
    .catch((e) => {
      console.error(e instanceof Error ? e.message : e);
      process.exitCode = 1;
    })
    .finally(() => db.$disconnect());
}
