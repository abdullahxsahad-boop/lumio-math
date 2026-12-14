const appOrigin = Deno.env.get("APP_ORIGIN");

export const corsHeaders = {
  ...(appOrigin ? { "Access-Control-Allow-Origin": appOrigin } : {}),
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-backup-cron-token",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Vary": "Origin",
};

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

export function missingSecrets(names: string[]): string[] {
  return names.filter((name) => !Deno.env.get(name));
}
