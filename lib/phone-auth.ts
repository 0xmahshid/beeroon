import { normalizePersian } from "./persian";

export const PHONE_AUTH_EMAIL_DOMAIN = "phone.beeroon.invalid";

function asciiDigits(value: string) {
  return normalizePersian(value.replace(/[٠-٩]/gu, (digit) => String(digit.charCodeAt(0) - 0x0660)), { digits: "en" });
}

export function iranianMobile(value: unknown) {
  if (typeof value !== "string" || value.length > 32) return null;
  const compact = asciiDigits(value).replace(/[\s-]/g, "");
  const match = /^(?:0|\+98|0098|98)(9[0-9]{9})$/.exec(compact);
  return match ? "0" + match[1] : null;
}

export function phoneAuthPin(value: unknown) {
  if (typeof value !== "string" || value.length > 12) return null;
  const pin = asciiDigits(value);
  return /^[0-9]{6}$/.test(pin) ? pin : null;
}
