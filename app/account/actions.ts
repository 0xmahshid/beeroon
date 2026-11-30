"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { accountOrigin } from "@/lib/account-origin";
import { accountReturnPath, accountUrl } from "@/lib/account-routing";
import { hasSupabaseConfiguration, createSupabaseServerClient } from "@/lib/supabase-server";
import { TELEGRAM_AUTH_EMAIL_DOMAIN } from "@/lib/telegram-sign-in.server";
import { PHONE_AUTH_EMAIL_DOMAIN } from "@/lib/phone-auth";
import { createSupabaseServiceClient } from "@/lib/supabase-service";
import { deleteOwnedBusiness, setOwnedBusinessInstallments, setOwnedBusinessOfferings, setOwnedBusinessPhoneVisibility } from "@/lib/owned-business.server";
import { INSTALLMENT_OPTIONS, isInstallmentMethod } from "@/lib/installments";
import { readOfferings } from "@/lib/offerings";

function read(form: FormData, key: string) {
  const value = form.get(key);
  return typeof value === "string" ? value : "";
}

function validEmail(value: string) {
  return value.length < 255 && !value.endsWith("@" + TELEGRAM_AUTH_EMAIL_DOMAIN)
    && !value.endsWith("@" + PHONE_AUTH_EMAIL_DOMAIN)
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

export async function removeListing(id: string, form: FormData) {
  if (read(form, "confirm") !== "yes") redirect("/account#member-businesses");
  const supabase = await createSupabaseServerClient();
  const removed = await deleteOwnedBusiness(supabase, id).catch(() => false);
  revalidatePath("/account");
  redirect("/account?status=" + (removed ? "listing-deleted" : "listing-change-failed") + "#member-businesses");
}

export async function changePhoneVisibility(id: string, showPhone: boolean) {
  const supabase = await createSupabaseServerClient();
  const changed = await setOwnedBusinessPhoneVisibility(supabase, id, showPhone).catch(() => false);
  revalidatePath("/account");
  redirect("/account?status=" + (changed ? "phone-visibility-changed" : "listing-change-failed") + "#member-businesses");
}

export async function changeInstallmentMethods(id: string, form: FormData) {
  const values = form.getAll("installment_methods");
  if (values.length > INSTALLMENT_OPTIONS.length || !values.every(isInstallmentMethod)) {
    redirect("/account?status=listing-change-failed#member-businesses");
  }
  const supabase = await createSupabaseServerClient();
  const changed = await setOwnedBusinessInstallments(supabase, id, [...new Set(values)]).catch(() => false);
  if (changed) revalidatePath("/business/" + id);
  revalidatePath("/account");
  redirect("/account?status=" + (changed ? "installments-changed" : "listing-change-failed") + "#member-businesses");
}

export async function changeBusinessOfferings(id: string, form: FormData) {
  const offerings = readOfferings(form);
  if (!offerings) redirect("/account?status=invalid-offerings#member-businesses");
  const supabase = await createSupabaseServerClient();
  const changed = await setOwnedBusinessOfferings(supabase, id, offerings).catch(() => false);
  if (changed) {
    revalidatePath("/business/" + id);
    revalidatePath("/search");
  }
  revalidatePath("/account");
  redirect("/account?status=" + (changed ? "offerings-changed" : "listing-change-failed") + "#member-businesses");
}

export async function removeMemberAccount(form: FormData) {
  if (read(form, "confirm") !== "yes") redirect("/account?status=account-confirm-needed#account-settings");
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  const service = createSupabaseServiceClient();
  if (!user || user.app_metadata.role === "admin" || !service) redirect("/account?status=account-delete-failed#account-settings");

  const { error } = await service.auth.admin.deleteUser(user.id, true);
  if (error) redirect("/account?status=account-delete-failed#account-settings");
  await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
  revalidatePath("/account");
  redirect("/account?status=account-deleted");
}
