"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { ADMIN_SEEN_COOKIE } from "./idle";

export async function signOutAdmin() {
  const supabase = await supabaseServer();
  await supabase.auth.signOut({ scope: "local" });
  (await cookies()).delete({ name: ADMIN_SEEN_COOKIE, path: "/admin" });
  redirect("/admin/login?reason=signed-out");
}

export async function signOutGuest() {
  const supabase = await supabaseServer();
  await supabase.auth.signOut({ scope: "local" });
  redirect("/account/login?reason=signed-out");
}
