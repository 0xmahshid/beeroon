export function accountOrigin(requestOrigin?: string) {
  const configured = process.env.NEXT_PUBLIC_SITE_URL;
  const productionHost = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return new URL(configured || (productionHost ? "https://" + productionHost : requestOrigin ?? "http://localhost:3000")).origin;
}
