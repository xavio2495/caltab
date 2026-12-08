// The site's own address in front of the relay: its API under /api, and the order pages as they are.
// Same origin, so the session cookie is first party. RELAY_URL and PROXY_SECRET are server-side only;
// the secret is how the relay knows the client address given here is the real one.
import { NextResponse, type NextRequest } from "next/server";

export function proxy(request: NextRequest) {
  const relay = process.env.RELAY_URL;
  if (!relay) return NextResponse.next();
  const { pathname, search } = request.nextUrl;
  const headers = new Headers(request.headers);
  // set on every request, so a visitor's own values never get through
  headers.set("x-caltab-proxy", process.env.PROXY_SECRET ?? "");
  // Vercel writes this itself from the connection
  headers.set("x-client-ip", (request.headers.get("x-vercel-forwarded-for") ?? request.headers.get("x-real-ip") ?? "").split(",")[0].trim());
  const path = pathname.startsWith("/api/") ? `/v1/${pathname.slice("/api/".length)}` : pathname;
  return NextResponse.rewrite(new URL(path + search, relay), { request: { headers } });
}

export const config = {
  matcher: ["/api/:path*", "/r/:path*", "/sign/:path*", "/signed/:path*", "/pay/:path*", "/quick/:path*", "/v1/ics/:path*", "/sign.js", "/quick.js", "/icon.svg", "/inter.woff2"],
};
