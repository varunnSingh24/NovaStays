import "server-only";
import { createClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";

/**
 * Secret-key client. Bypasses RLS and Storage policies: use only on the server,
 * for signed URLs, storage writes by the photo pipeline, and user administration.
 * Never pass its results to the client without filtering.
 */
export function supabaseAdmin() {
  const { NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY } = env("supabaseSecret");
  return createClient(NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
