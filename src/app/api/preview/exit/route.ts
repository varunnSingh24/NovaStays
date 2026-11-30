import { draftMode } from "next/headers";
import { redirect } from "next/navigation";

export async function GET(request: Request) {
  (await draftMode()).disable();
  const back = new URL(request.headers.get("referer") ?? "/", request.url);
  redirect(back.origin === new URL(request.url).origin ? back.pathname : "/");
}
