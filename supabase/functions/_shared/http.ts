export const ALLOWED_CORS_HEADERS =
  "authorization, x-client-info, apikey, content-type, x-backup-cron-token";

export function parseAllowedOrigins(raw = Deno.env.get("APP_ORIGIN") ?? ""): string[] {
  return raw
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0 && origin !== "*");
}

export function resolveAllowedOrigin(
  requestOrigin: string | null,
  raw = Deno.env.get("APP_ORIGIN") ?? ""
): string | null {
  if (!requestOrigin) return null;
  const trimmed = requestOrigin.trim();
  if (!trimmed || trimmed === "null" || trimmed === "*") return null;
  const allowed = parseAllowedOrigins(raw);
  return allowed.includes(trimmed) ? trimmed : null;
}

export function buildCorsHeaders(
  allowedOrigin: string | null,
  methods = "GET, POST, OPTIONS"
): Record<string, string> {
  return {
    ...(allowedOrigin ? { "Access-Control-Allow-Origin": allowedOrigin } : {}),
    "Access-Control-Allow-Headers": ALLOWED_CORS_HEADERS,
    "Access-Control-Allow-Methods": methods,
    "Vary": "Origin",
  };
}

export function jsonResponse(
  body: unknown,
  status = 200,
  requestOrOrigin?: Request | string | null,
  methods = "GET, POST, OPTIONS"
): Response {
  const allowedOrigin =
    typeof requestOrOrigin === "string" || requestOrOrigin === null
      ? resolveAllowedOrigin(requestOrOrigin)
      : requestOrOrigin
        ? resolveAllowedOrigin(requestOrOrigin.headers.get("origin"))
        : null;

  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...buildCorsHeaders(allowedOrigin, methods),
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

export function handleCorsPreflight(
  request: Request,
  methods = "GET, POST, OPTIONS"
): Response {
  const allowedOrigin = resolveAllowedOrigin(request.headers.get("origin"));
  if (!allowedOrigin) {
    return jsonResponse({ error: "ORIGIN_FORBIDDEN" }, 403, null, methods);
  }
  return new Response(null, {
    status: 204,
    headers: {
      ...buildCorsHeaders(allowedOrigin, methods),
      "Cache-Control": "no-store",
    },
  });
}

export function missingSecrets(names: string[]): string[] {
  return names.filter((name) => !Deno.env.get(name));
}
