"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";
import { accountUrl, telegramConnectionPath } from "@/lib/account-routing";
import { readPinReceipt } from "@/lib/business-pin-receipt.server";
import { createOwnedOnlineListingPayment, OnlineListingPaymentError, submitOwnedOnlineListingPaymentReceipt } from "@/lib/online-listing-payments.server";
import { checkRateLimit, isValidUuid } from "@/lib/rate-limit";
import { drainTelegramOutbox } from "@/lib/telegram-outbox.server";
import { pinRecipient } from "../pin/checkout";
import { onlineShopPaymentSession, onlineShopPaymentUrl } from "./checkout";

function redirectPaymentError(businessId: string, error: unknown): never {
  const code = error instanceof OnlineListingPaymentError ? error.code : "unavailable";
  const next = onlineShopPaymentUrl(businessId);
  if (code === "not-authenticated") redirect(accountUrl("login", next));
  if (code === "telegram-required") redirect(telegramConnectionPath(next));
  redirect(onlineShopPaymentUrl(businessId, code));
}

export async function startOnlineShopPayment(businessId: string) {
  if (!isValidUuid(businessId)) redirect("/account#member-businesses");
  const context = await onlineShopPaymentSession(businessId);
  const recipient = pinRecipient();
  if (!context || !recipient) redirect(onlineShopPaymentUrl(businessId, "unavailable"));

  try {
    await createOwnedOnlineListingPayment(context.session, businessId, recipient);
  } catch (error) {
    redirectPaymentError(businessId, error);
  }
  redirect(onlineShopPaymentUrl(businessId));
}

export async function submitOnlineShopReceipt(businessId: string, orderId: string, form: FormData) {
  if (!isValidUuid(businessId)) redirect("/account#member-businesses");
  if (!isValidUuid(orderId)) redirect(onlineShopPaymentUrl(businessId, "payment-closed"));
  const context = await onlineShopPaymentSession(businessId);
  if (!context) redirect(onlineShopPaymentUrl(businessId, "unavailable"));
  if (!checkRateLimit("online-shop-receipt-submit", context.ownerId, 60_000, 10).ok) {
    redirect(onlineShopPaymentUrl(businessId, "receipt-rate-limited"));
  }

  const result = await readPinReceipt(form.get("receipt"));
  if ("error" in result) redirect(onlineShopPaymentUrl(businessId, result.error));
  try {
    await submitOwnedOnlineListingPaymentReceipt(context.session, orderId, result.receipt);
  } catch (error) {
    redirectPaymentError(businessId, error);
  }
  after(async () => { await drainTelegramOutbox(); });
  redirect(onlineShopPaymentUrl(businessId));
}
