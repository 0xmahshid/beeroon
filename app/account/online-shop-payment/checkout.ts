import { redirect } from "next/navigation";
import { accountUrl, telegramConnectionPath } from "@/lib/account-routing";
import { createSupabaseServerClient, hasSupabaseConfiguration } from "@/lib/supabase-server";
import { businessTelegramLinked } from "@/lib/telegram-account-link.server";

export function onlineShopPaymentUrl(businessId: string, notice?: string) {
  const search = new URLSearchParams({ business: businessId });
  if (notice) search.set("notice", notice);
  return "/account/online-shop-payment?" + search.toString();
}

export async function onlineShopPaymentSession(businessId: string) {
  if (!hasSupabaseConfiguration()) return null;

  const session = await createSupabaseServerClient();
  const { data: { user } } = await session.auth.getUser();
  const next = onlineShopPaymentUrl(businessId);
  if (!user) redirect(accountUrl("login", next));

  const linked = await businessTelegramLinked(user.id);
  if (linked === false) redirect(telegramConnectionPath(next));
  if (linked === null) return null;
  return { session, ownerId: user.id };
}
