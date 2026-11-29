import { NextResponse } from "next/server";
import { accountOrigin } from "@/lib/account-origin";
import { accountReturnPath, accountUrl } from "@/lib/account-routing";
import { hasSupabaseConfiguration, createSupabaseServerClient } from "@/lib/supabase-server";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = accountOrigin(url.origin);
  const next = accountReturnPath(url.searchParams.get("next"));
  const mode = url.searchParams.get("mode");
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type");
  const recovery = type === "recovery" || mode === "recovery";
  const failure = new URL(accountUrl(recovery ? "reset" : "login", next, "link-expired"), origin);
  if (!hasSupabaseConfiguration()) return NextResponse.redirect(failure);

  const supabase = await createSupabaseServerClient();
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return NextResponse.redirect(failure);
  } else if (tokenHash && (type === "email" || type === "signup" || type === "recovery")) {
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (error) return NextResponse.redirect(failure);
  } else {
    return NextResponse.redirect(failure);
  }
  return NextResponse.redirect(new URL(recovery ? "/auth/password" : next, origin));
}
