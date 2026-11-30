import { normalizeBusinessPinCard } from "@/lib/business-pins";

export function pinUrl(businessId: string, notice?: string) {
  const search = new URLSearchParams({ business: businessId });
  if (notice) search.set("notice", notice);
  return "/account/pin?" + search.toString();
}

export function pinRecipient() {
  const card = normalizeBusinessPinCard(process.env.BEEROON_PIN_CARD_NUMBER);
  const name = process.env.BEEROON_PIN_CARDHOLDER?.trim();
  if (!card || !name || name.length < 2 || name.length > 100 || /[\u0000-\u001f\u007f]/u.test(name)) return null;
  return { card, name };
}
