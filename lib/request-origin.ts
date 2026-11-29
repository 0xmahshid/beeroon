/** Compare the browser's origin to the host accepted by Next or its proxy. */
export function sameOriginMutation(request: { headers: Headers; url: string }) {
  const browserOrigin = request.headers.get("origin");
  if (!browserOrigin || request.headers.get("sec-fetch-site") === "cross-site") return false;
  try {
    const url = new URL(browserOrigin);
    if (url.origin !== browserOrigin) return false;
    const internal = new URL(request.url);
    const protocol = request.headers.get("x-forwarded-proto") ?? internal.protocol.slice(0, -1);
    const host = request.headers.get("host") ?? internal.host;
    return url.protocol === `${protocol}:` && url.host === host;
  } catch {
    return false;
  }
}
