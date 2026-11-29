"use server";

import { redirect } from "next/navigation";
import { accountOrigin } from "@/lib/account-origin";
import { accountReturnPath, accountUrl } from "@/lib/account-routing";
import { hasSupabaseConfiguration, createSupabaseServerClient } from "@/lib/supabase-server";
import { TELEGRAM_AUTH_EMAIL_DOMAIN } from "@/lib/telegram-sign-in.server";

function read(form: FormData, key: string) {
  const value = form.get(key);
  return typeof value === "string" ? value : "";
}

function validEmail(value: string) {
  return value.length < 255 && !value.endsWith("@" + TELEGRAM_AUTH_EMAIL_DOMAIN)
    && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export async function submitAccount(form: FormData) {
  const next = accountReturnPath(read(form, "next"));
  const request = read(form, "view");
  const view = request === "signup" || request === "reset" ? request : "login";
  if (!hasSupabaseConfiguration()) redirect(accountUrl(view, next, "unavailable"));

  const email = read(form, "email").trim().toLowerCase();
  const password = read(form, "password");
  if (!validEmail(email) || (view === "login" && (!password || password.length > 128))) {
    redirect(accountUrl(view, next, "invalid"));
  }

  const supabase = await createSupabaseServerClient();
  const callback = new URL("/auth/confirm", accountOrigin());
  if (next !== "/account") callback.searchParams.set("next", next);

  if (view === "reset") {
    callback.searchParams.set("mode", "recovery");
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: callback.href });
    if (error) redirect(accountUrl(view, next, "send-unavailable"));
    redirect(accountUrl("login", next, "reset-sent"));
  }

  if (view === "signup") {
    if (password.length < 8 || password.length > 128) redirect(accountUrl(view, next, "short-password"));
    const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: callback.href } });
    if (error) {
      if (error.code === "weak_password") redirect(accountUrl(view, next, "short-password"));
      if (error.code === "user_already_exists") redirect(accountUrl("login", next, "email-exists"));
      redirect(accountUrl(view, next, "signup-unavailable"));
    }
    if (data.session) redirect(next);
    redirect(accountUrl("login", next, "confirm-sent"));
  }

  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error?.code === "email_not_confirmed") redirect(accountUrl("login", next, "confirm-first"));
  if (error) redirect(accountUrl("login", next, "invalid-credentials"));
  redirect(next);
}

export async function signOutMember() {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut({ scope: "local" });
  redirect("/account");
}
