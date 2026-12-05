/**
 * Runs on every deploy (see vercel.json's buildCommand), but only does
 * anything the very first time: on an empty database it loads the starting
 * placeholders (11 residences flagged "Needs info", cancellation presets,
 * GST slabs, legal page drafts). Once the business settings exist it does
 * nothing, so your edits are never touched and deleted residences never
 * come back.
 */
import "./load-env";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { pgConnectionString } from "../src/lib/env-aliases";
import { seed } from "../prisma/seed";

async function main() {
  const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: pgConnectionString(url) }) });
  try {
    if (await prisma.settings.findUnique({ where: { id: 1 }, select: { id: true } })) {
      console.log("first-install: already set up, nothing to do.");
      return;
    }
    const counts = await seed(prisma);
    console.log(`first-install: loaded ${counts.units} placeholder residences, ${counts.amenities} amenities, ${counts.chapters} homepage chapters.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
