/**
 * Load environment for CLI scripts the same way Next.js does: .env.local wins
 * over .env. Import this FIRST, before anything that reads process.env.
 */
import { config } from "dotenv";

config({ path: [".env.local", ".env"], quiet: true });
