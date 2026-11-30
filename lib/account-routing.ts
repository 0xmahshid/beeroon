const returnPaths = new Set(["/account", "/account/advertising", "/account/pin", "/account/online-shop-payment", "/account/connect-telegram", "/register-business", "/register-online-shop"]);
const internalOrigin = "https://beeroon.example";

export function accountReturnPath(value: unknown) {
  if (typeof value !== "string" || !value.startsWith("/") || value.length > 500) return "/account";
  try {
    const path = new URL(value, internalOrigin);
    if (path.origin === internalOrigin && returnPaths.has(path.pathname)) return path.pathname + path.search;
  } catch {
    // Use the account page for invalid destinations.
  }
  return "/account";
}

export function accountUrl(view: string, next: string, status?: string) {
  const params = new URLSearchParams();
  if (view !== "login") params.set("view", view);
  if (next !== "/account") params.set("next", next);
  if (status) params.set("status", status);
  return "/account" + (params.size ? "?" + params.toString() : "");
}

export function telegramConnectionPath(destination: unknown) {
  const next = accountReturnPath(destination);
  if (next === "/account/connect-telegram" || next.startsWith("/account/connect-telegram?")) return "/account/connect-telegram";
  return "/account/connect-telegram?" + new URLSearchParams({ next });
}
