"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";
import { accountUrl } from "@/lib/account-routing";
import { normalizeBusinessPinReference } from "@/lib/business-pins";
import { BusinessPinError, createOwnedBusinessPin, submitOwnedBusinessPinReference } from "@/lib/business-pins.server";
import { isValidUuid } from "@/lib/rate-limit";
import { createSupabaseServerClient, hasSupabaseConfiguration } from "@/lib/supabase-server";
import { drainTelegramOutbox } from "@/lib/telegram-outbox.server";
import { pinRecipient, pinUrl } from "./checkout";

function redirectPinError(businessId: string, error: unknown): never {
  const reason = error instanceof BusinessPinError ? error.code : "unavailable";
  if (reason === "not-authenticated") redirect(accountUrl("login", pinUrl(businessId)));
  redirect(pinUrl(businessId, reason));
}

export async function createPinOrder(businessId: string) {
  if (!isValidUuid(businessId)) redirect("/account#member-businesses");
  const recipient = pinRecipient();
  if (!recipient || !hasSupabaseConfiguration()) redirect(pinUrl(businessId, "unavailable"));

  const session = await createSupabaseServerClient();
  try {
    await createOwnedBusinessPin(session, businessId, recipient);
  } catch (error) {
    redirectPinError(businessId, error);
  }
  redirect(pinUrl(businessId));
}

export async function submitPinPayment(businessId: string, orderId: string, form: FormData) {
  if (!isValidUuid(businessId)) redirect("/account#member-businesses");
  if (!isValidUuid(orderId)) redirect(pinUrl(businessId, "pin-closed"));
  const reference = normalizeBusinessPinReference(form.get("reference"));
  if (!reference) redirect(pinUrl(businessId, "invalid-reference"));
  if (!hasSupabaseConfiguration()) redirect(pinUrl(businessId, "unavailable"));

  const session = await createSupabaseServerClient();
  try {
    await submitOwnedBusinessPinReference(session, orderId, reference);
  } catch (error) {
    redirectPinError(businessId, error);
  }
  after(async () => { await drainTelegramOutbox(); });
  redirect(pinUrl(businessId));
}
