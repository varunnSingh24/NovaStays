import { handleSendSmsHook } from "@/features/auth/send-otp-hook";
import { messaging } from "@/features/messaging";
import { env } from "@/lib/env";
import { rateLimit } from "@/lib/rate-limit";

/** Supabase Auth → Hooks → Send SMS hook → HTTPS → <site>/api/auth/send-otp-hook */
export async function POST(request: Request) {
  const result = await handleSendSmsHook({
    rawBody: await request.text(),
    headers: Object.fromEntries(request.headers),
    secret: env("otpHook").SUPABASE_SEND_SMS_HOOK_SECRET,
    messaging: messaging(),
    limit: (key) => rateLimit(key, 5, 60 * 60), // 5 codes per number per hour
  });
  return Response.json(result.body, { status: result.status });
}
