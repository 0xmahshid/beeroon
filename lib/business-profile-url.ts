export function businessProfilePath(id: string): string {
  return `/business/${encodeURIComponent(id)}`;
}

export function businessProfileUrl(id: string): string {
  const origin = process.env.BEEROON_PUBLIC_PROFILE_ORIGIN || process.env.NEXT_PUBLIC_SITE_URL || "https://beeroon.vercel.app";
  return new URL(businessProfilePath(id), origin).href;
}
