import handler from "vinext/server/app-router-entry";
import { handleProRequest, type ProEnv } from "./pro";
import { handleCaseRequest, type CaseEnv } from "./case";
import { handlePrintRequest, type PrintEnv } from "./print";

type AppEnv = NonNullable<Parameters<typeof handler.fetch>[1]> & ProEnv & CaseEnv & PrintEnv & { PLAY_CERT_FINGERPRINTS?: string };

// Android app links: tells Android that the Google Play app may open this site full screen.
// Fingerprints are public. More can be added here or as a comma-separated
// PLAY_CERT_FINGERPRINTS variable on the worker.
const PLAY_PACKAGE = "com.luckybearcreations.fluidstudio";
const PLAY_FINGERPRINTS = [
  // Upload key (PWABuilder package).
  "A3:58:AD:BA:7F:0C:DF:D3:DB:89:2A:08:E7:D8:3F:59:A7:1A:7D:EB:ED:A7:49:DE:58:08:FE:A6:8E:8E:81:96",
  // Google Play app signing key (Play Console → App signing): what installs from Play carry.
  "52:9E:DB:95:7C:3F:A2:1E:34:8E:B8:F2:69:8A:86:C6:B8:0D:16:86:1C:DC:15:E2:A4:42:D6:4B:F2:64:6B:75",
];

function assetLinks(env: AppEnv): Response {
  const extra = (env.PLAY_CERT_FINGERPRINTS ?? "").split(",").map((f) => f.trim().toUpperCase()).filter((f) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(f));
  const body = [{
    relation: ["delegate_permission/common.handle_all_urls"],
    target: { namespace: "android_app", package_name: env.PLAY_PACKAGE_NAME || PLAY_PACKAGE, sha256_cert_fingerprints: [...new Set([...PLAY_FINGERPRINTS, ...extra])] },
  }];
  return new Response(JSON.stringify(body, null, 2), { headers: { "content-type": "application/json", "cache-control": "public, max-age=300" } });
}
type AppContext = Parameters<typeof handler.fetch>[2];

// Safe browser protections on every answer. No Content-Security-Policy: Stripe,
// Google Play billing and the Android app need room, so that would need its own test.
const SECURITY_HEADERS: Record<string, string> = {
  "Strict-Transport-Security": "max-age=31536000",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "SAMEORIGIN",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(self)",
};

function withSecurityHeaders(response: Response): Response {
  // A 101 (upgrade) answer must pass through untouched.
  if (response.status === 101) return response;
  const out = new Response(response.body, response);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) if (!out.headers.has(name)) out.headers.set(name, value);
  // vinext marks pages as cacheable for a year in shared caches. Don't pass that on:
  // an old page would point at files that a new version has removed.
  if (out.headers.get("Cache-Control")?.includes("s-maxage")) out.headers.delete("Cache-Control");
  return out;
}

async function route(request: Request, env: AppEnv, ctx: AppContext): Promise<Response> {
  // Pro checks run in the worker so the subscription can't be faked in the browser.
  const { pathname } = new URL(request.url);
  if (pathname === "/.well-known/assetlinks.json") return assetLinks(env);
  if (pathname.startsWith("/api/pro/")) return handleProRequest(request, env);
  // Phone case orders: stores the pour and hands back the payment link.
  if (pathname.startsWith("/api/case/")) return handleCaseRequest(request, env);
  // Print and canvas orders: same idea, one payment link per size.
  if (pathname.startsWith("/api/print/")) return handlePrintRequest(request, env);
  return handler.fetch(request, env, ctx);
}

export default {
  async fetch(request: Request, env: AppEnv, ctx: AppContext) {
    const url = new URL(request.url);
    // Send plain http visits to the secure address (local dev keeps http).
    if (url.protocol === "http:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
      url.protocol = "https:";
      return withSecurityHeaders(Response.redirect(url.toString(), 301));
    }
    return withSecurityHeaders(await route(request, env, ctx));
  },
};
