import { isAllowedOrigin } from "./origin.js";
import { HOME_ICON_SOURCES, serveHomeIcon } from "./home-icons.js";
/**
 * Cloudflare Worker: JSON API for the Territory & Aftermarket Coverage Map.
 * Static UI + map geometry are served by the Assets binding (./public); only /api/* runs this code first.
 *
 *   GET  /api/health
 *   GET  /api/accounts?region=&risk=&equipment=&search=
 *   POST /api/analyze
 *        Demo (default): { "accountIds"?: string[], "selectedId"?: string, "focus"?: string }
 *        BYOK live AI:   { ..., "mode": "live", "provider": "openai"|"anthropic", "apiKey": "...", "model"?: "..." }
 *
 * BYOK keys are read from the request body, used for one upstream call, and never stored or logged.
 */
import { serveHome, parseFrom } from "./suite.js";
import { ENRICHED, BY_ID, rankByPriority } from "./scoring.js";
import { buildBrief } from "./brief.js";
import { liveBrief, AnalyzeError, PROVIDERS, DEFAULT_MODELS } from "./live.js";
import { scrubPii } from "./scrub.js";
import { filterAccounts, summarize, REGIONS, RISK_TIERS, EQUIPMENT } from "../public/filters.js";

export const MAX_BODY_BYTES = 20000;
export const MAX_FOCUS_CHARS = 500;


const HSTS_HEADER = "max-age=31536000; includeSubDomains";

const SITEMAP_XML = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>https://map.jmottram-ai.com/</loc>
  </url>
</urlset>
`;

const ROBOTS_TXT = `User-agent: *
Allow: /
Sitemap: https://map.jmottram-ai.com/sitemap.xml
`;

function isLocalhost(hostname) {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
}

const SECURITY_HEADERS = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "cache-control": "no-store",
  "strict-transport-security": HSTS_HEADER,
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...SECURITY_HEADERS },
  });
}
const fail = (code, message, status = 400) => json({ error: { code, message } }, status);

function handleAccounts(url) {
  const filters = {
    region: url.searchParams.get("region") || "all",
    risk: url.searchParams.get("risk") || "all",
    equipment: url.searchParams.get("equipment") || "all",
    search: url.searchParams.get("search") || "",
  };
  if (filters.region !== "all" && !REGIONS.includes(filters.region)) return fail("invalid_region", "Unknown region.");
  if (filters.risk !== "all" && !RISK_TIERS.includes(filters.risk)) return fail("invalid_risk", "risk must be high, medium or low.");
  if (filters.equipment !== "all" && !EQUIPMENT.some((e) => e.key === filters.equipment)) return fail("invalid_equipment", "Unknown equipment category.");
  const accounts = filterAccounts(ENRICHED, filters);
  return json({
    count: accounts.length,
    total: ENRICHED.length,
    summary: summarize(accounts),
    accounts,
    facets: { regions: REGIONS, riskTiers: RISK_TIERS, equipment: EQUIPMENT },
  });
}

/** Core of POST /api/analyze, exported so tests can inject a mock fetch. */
export async function handleAnalyze(request, fetchImpl) {
  if (!isAllowedOrigin(request)) return fail("origin_not_allowed", "This request did not come from an allowed site.", 403);
  const started = Date.now();
  const declared = Number(request.headers.get("content-length") || 0);
  if (declared > MAX_BODY_BYTES) return fail("body_too_large", "Request body is too large.", 413);
  let body;
  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) return fail("body_too_large", "Request body is too large.", 413);
    body = JSON.parse(raw);
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("not an object");
  } catch {
    return fail("invalid_json", "Request body must be a JSON object.");
  }

  const mode = body.mode === undefined ? "demo" : body.mode;
  if (mode !== "demo" && mode !== "live") return fail("invalid_mode", "mode must be 'demo' or 'live'.");

  let slice = ENRICHED;
  if (body.accountIds !== undefined) {
    if (!Array.isArray(body.accountIds) || body.accountIds.length > ENRICHED.length || body.accountIds.some((id) => typeof id !== "string"))
      return fail("invalid_account_ids", "accountIds must be an array of account id strings.");
    if (body.accountIds.length === 0) return fail("empty_slice", "No accounts in scope. Loosen your filters and try again.");
    const unknown = body.accountIds.filter((id) => !BY_ID.has(id));
    if (unknown.length) return fail("unknown_account", "Unknown account id: " + unknown[0].slice(0, 60), 404);
    slice = [...new Set(body.accountIds)].map((id) => BY_ID.get(id));
  }

  let selected;
  if (body.selectedId !== undefined && body.selectedId !== null && body.selectedId !== "") {
    selected = typeof body.selectedId === "string" ? BY_ID.get(body.selectedId) : undefined;
    if (!selected) return fail("unknown_account", "Unknown selectedId.", 404);
  }

  let focus = "";
  if (body.focus !== undefined && body.focus !== null) {
    if (typeof body.focus !== "string") return fail("invalid_focus", "focus must be a string.");
    focus = body.focus.trim();
    if (focus.length > MAX_FOCUS_CHARS) return fail("focus_too_long", "focus is limited to " + MAX_FOCUS_CHARS + " characters.", 413);
  }

  const base = buildBrief(slice, { selected });

  if (mode === "demo") {
    const scrubbed = scrubPii(focus);
    return json({
      brief: { ...base, ...(focus ? { focusEcho: scrubbed.text } : {}) },
      meta: { mode: "demo", engine: "deterministic-rules-v1", accountsAnalyzed: slice.length, latencyMs: Date.now() - started },
    });
  }

  const provider = body.provider;
  if (typeof provider !== "string" || !PROVIDERS.includes(provider)) return fail("invalid_provider", "provider must be 'openai' or 'anthropic'.");
  const apiKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
  if (!apiKey) return fail("missing_api_key", "Live AI mode requires your own API key.", 401);
  if (apiKey.length > 300 || /\s/.test(apiKey)) return fail("invalid_api_key_format", "That does not look like a valid API key.");
  const model = typeof body.model === "string" && /^[\w.:-]{1,80}$/.test(body.model.trim()) ? body.model.trim() : DEFAULT_MODELS[provider];

  try {
    const { brief, redactions, redactionCount } = await liveBrief({ slice, base, focus, provider, apiKey, model, fetchImpl });
    return json({
      brief,
      meta: {
        mode: "live", engine: "llm-narrative-over-deterministic-numbers", provider, model,
        accountsAnalyzed: slice.length, piiRedactions: redactionCount, redactionTypes: redactions, latencyMs: Date.now() - started,
      },
    });
  } catch (err) {
    if (err instanceof AnalyzeError) return fail(err.code, err.message, err.status);
    return fail("internal_error", "Unexpected error while analyzing.", 500);
  }
}

export function isWorkersDevHost(hostname) {
  return hostname.toLowerCase().endsWith(".workers.dev");
}

const FAVICON_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#0F2547"/><circle cx="16" cy="14" r="6" fill="none" stroke="#2563EB" stroke-width="3"/><path d="M16 28l-7-9h14z" fill="#38bdf8"/></svg>';

function decorateResponse(res, url, isMainPage = false) {
  if (!isWorkersDevHost(url.hostname)) return res;
  const headers = new Headers(res.headers);
  headers.set("x-robots-tag", "noindex, follow");
  if (isMainPage) {
    headers.set("link", '<https://map.jmottram-ai.com/>; rel="canonical"');
  }
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

export async function handleRequest(request, env, fetchImpl) {
  const url = new URL(request.url);
  // crm.jmottram-ai.com is a legacy hostname: permanently redirect to the CRM view on map.jmottram-ai.com,
  // preserving ?account= so deep links keep working.
  if (url.hostname === "crm.jmottram-ai.com" && (request.method === "GET" || request.method === "HEAD")) {
    const target = new URL("https://map.jmottram-ai.com/");
    target.searchParams.set("view", "crm");
    const account = url.searchParams.get("account");
    if (account) target.searchParams.set("account", account);
    const from = parseFrom(url.searchParams.get("from"));
    if (from) target.searchParams.set("from", from.id);
    return new Response(null, {
      status: 301,
      headers: {
        location: target.toString(),
        "cache-control": "public, max-age=3600",
        "strict-transport-security": HSTS_HEADER,
        "x-content-type-options": "nosniff",
        "referrer-policy": "strict-origin-when-cross-origin",
      },
    });
  }
  if (HOME_ICON_SOURCES.has(url.pathname)) return serveHomeIcon(request, url, env, fetchImpl || fetch);
  if (url.protocol === "http:" && !isLocalhost(url.hostname)) {
    const target = new URL(request.url);
    target.protocol = "https:";
    return decorateResponse(
      new Response(null, {
        status: 301,
        headers: {
          location: target.toString(),
          "strict-transport-security": HSTS_HEADER,
          "x-content-type-options": "nosniff",
        },
      }),
      url
    );
  }
  if (url.pathname === "/index.html" && (request.method === "GET" || request.method === "HEAD")) {
    return decorateResponse(
      new Response(null, {
        status: 301,
        headers: {
          location: "/",
          "cache-control": "public, max-age=3600",
          "strict-transport-security": HSTS_HEADER,
          "x-content-type-options": "nosniff",
          "referrer-policy": "strict-origin-when-cross-origin",
        },
      }),
      url,
      true
    );
  }
  if (url.pathname === "/favicon.ico" && (request.method === "GET" || request.method === "HEAD")) {
    return decorateResponse(
      new Response(request.method === "HEAD" ? null : FAVICON_SVG, {
        status: 200,
        headers: {
          "content-type": "image/svg+xml; charset=utf-8",
          "cache-control": "public, max-age=86400",
          "strict-transport-security": HSTS_HEADER,
          "x-content-type-options": "nosniff",
        },
      }),
      url
    );
  }
  if (url.pathname === "/sitemap.xml" && (request.method === "GET" || request.method === "HEAD")) {
    return decorateResponse(
      new Response(request.method === "HEAD" ? null : SITEMAP_XML, {
        status: 200,
        headers: {
          "content-type": "application/xml; charset=utf-8",
          "cache-control": "public, max-age=3600",
          "strict-transport-security": HSTS_HEADER,
          "x-content-type-options": "nosniff",
        },
      }),
      url
    );
  }
  if (url.pathname === "/robots.txt" && (request.method === "GET" || request.method === "HEAD")) {
    return decorateResponse(
      new Response(request.method === "HEAD" ? null : ROBOTS_TXT, {
        status: 200,
        headers: {
          "content-type": "text/plain; charset=utf-8",
          "cache-control": "public, max-age=3600",
          "strict-transport-security": HSTS_HEADER,
          "x-content-type-options": "nosniff",
        },
      }),
      url
    );
  }
  if (url.pathname === "/api/health" && request.method === "GET")
    return decorateResponse(json({ ok: true, service: "territory-coverage-map-ai", defaultMode: "demo", accounts: ENRICHED.length }), url);
  if (url.pathname === "/api/accounts") {
    if (request.method !== "GET") return decorateResponse(fail("method_not_allowed", "Use GET.", 405), url);
    return decorateResponse(handleAccounts(url), url);
  }
  if (url.pathname === "/api/analyze") {
    if (request.method !== "POST") return decorateResponse(fail("method_not_allowed", "Use POST.", 405), url);
    return decorateResponse(await handleAnalyze(request, fetchImpl), url);
  }
  if (url.pathname.startsWith("/api/")) return decorateResponse(fail("not_found", "Not found.", 404), url);
  if (env && env.ASSETS) {
    const assetRes = url.pathname === "/" ? await serveHome(request, env, url) : await env.ASSETS.fetch(request);
    return decorateResponse(assetRes, url, url.pathname === "/");
  }
  return decorateResponse(fail("not_found", "Not found.", 404), url);
}

export default {
  fetch(request, env) {
    return handleRequest(request, env);
  },
};
