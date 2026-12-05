import "server-only";
import { z } from "zod";
import { applyEnvAliases } from "./env-aliases";

// At runtime too: on Vercel, server functions see the integration's names, not what the build mapped.
applyEnvAliases();

/**
 * Server environment, validated with Zod.
 *
 * Variables are grouped by feature and each group is validated the first time
 * it's used. The build doesn't need WhatsApp keys, for example, but the first
 * OTP send fails loudly with the exact variable name if one is missing or malformed.
 * Every variable is documented in .env.example.
 */

const url = z.url();

const schemas = {
  database: z.object({
    DATABASE_URL: url.describe("Runtime connection: Supabase transaction pooler (port 6543)"),
  }),
  supabase: z.object({
    NEXT_PUBLIC_SUPABASE_URL: url,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(20),
  }),
  supabaseSecret: z.object({
    NEXT_PUBLIC_SUPABASE_URL: url,
    SUPABASE_SECRET_KEY: z.string().min(20).describe("Server only. Never prefix with NEXT_PUBLIC_"),
  }),
  adminSession: z.object({
    ADMIN_SESSION_SECRET: z.string().min(32, "Use at least 32 random characters (openssl rand -base64 48)"),
    ADMIN_IDLE_MINUTES: z.coerce.number().int().min(5).max(240).default(30),
  }),
  booking: z.object({
    BOOKING_SESSION_SECRET: z.string().min(32, "Use at least 32 random characters (openssl rand -base64 48)").describe("Signs the cookie that ties a hold to the browser that made it"),
  }),
  pii: z.object({
    PII_ENCRYPTION_KEY: z
      .string()
      .refine((v) => Buffer.from(v, "base64").length === 32, "Must be 32 random bytes, base64 (openssl rand -base64 32)")
      .describe("AES-256-GCM key for passport and visa numbers (Form C)"),
  }),
  otpHook: z.object({
    SUPABASE_SEND_SMS_HOOK_SECRET: z
      .string()
      .regex(/^v1,whsec_[A-Za-z0-9+/=]+$/, "Copy the secret exactly as Supabase shows it: v1,whsec_…"),
  }),
  messaging: z.discriminatedUnion("MESSAGING_PROVIDER", [
    z.object({ MESSAGING_PROVIDER: z.literal("console") }),
    z.object({
      MESSAGING_PROVIDER: z.literal("meta"),
      WHATSAPP_PHONE_NUMBER_ID: z.string().regex(/^\d+$/),
      WHATSAPP_ACCESS_TOKEN: z.string().min(20),
      WHATSAPP_API_VERSION: z.string().regex(/^v\d+\.\d+$/).default("v23.0"),
      WHATSAPP_OTP_TEMPLATE: z.string().default("otp_authentication"),
      WHATSAPP_OTP_TEMPLATE_LANG: z.string().default("en"),
    }),
  ]),
  razorpay: z.object({
    RAZORPAY_KEY_ID: z.string().regex(/^rzp_(test|live)_[A-Za-z0-9]+$/, "Copy the Key Id from Razorpay Dashboard → Account & Settings → API keys"),
    RAZORPAY_KEY_SECRET: z.string().min(16).describe("Server only"),
    RAZORPAY_WEBHOOK_SECRET: z.string().min(12).describe("The secret you typed when adding the webhook in the Razorpay Dashboard"),
    // Only for the local stand-in gateway (e2e/local-stack/fake-razorpay.mjs). Leave unset in production.
    RAZORPAY_API_BASE: url.default("https://api.razorpay.com"),
  }),
  email: z.discriminatedUnion("EMAIL_PROVIDER", [
    z.object({ EMAIL_PROVIDER: z.literal("console"), EMAIL_FROM: z.string().default("Urban Nova Stays <stay@localhost>"), EMAIL_REPLY_TO: z.string().optional() }),
    z.object({ EMAIL_PROVIDER: z.literal("mailpit"), EMAIL_FROM: z.string().min(3), EMAIL_REPLY_TO: z.string().optional(), MAILPIT_URL: url.default("http://localhost:8025") }),
    z.object({ EMAIL_PROVIDER: z.literal("resend"), EMAIL_FROM: z.string().min(3).describe('"Urban Nova Stays <stay@yourdomain>" on a domain verified in Resend'), EMAIL_REPLY_TO: z.string().optional(), RESEND_API_KEY: z.string().regex(/^re_/, "Resend API keys start with re_") }),
  ]),
  site: z.object({
    NEXT_PUBLIC_SITE_URL: url.default("http://localhost:3000").describe("Absolute links in emails and WhatsApp messages"),
  }),
} as const;

type Schemas = typeof schemas;
type Group = keyof Schemas;
const cache = new Map<Group, unknown>();

export function env<G extends Group>(group: G): z.infer<Schemas[G]> {
  if (cache.has(group)) return cache.get(group) as z.infer<Schemas[G]>;
  const source =
    group === "messaging" ? { MESSAGING_PROVIDER: "console", ...process.env }
    : group === "email" ? { EMAIL_PROVIDER: "console", ...process.env }
    : process.env;
  const parsed = schemas[group].safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  • ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Environment group "${group}" is invalid:\n${issues}\nSee .env.example.`);
  }
  cache.set(group, parsed.data);
  return parsed.data as z.infer<Schemas[G]>;
}

/** For tests only. */
export function __resetEnvCache() {
  cache.clear();
}
