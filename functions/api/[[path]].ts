import { gameRoutes } from "../../backend/game";
import { setDbEnv, error } from "../../backend/cloudflare-db";

type Env = { SUPABASE_URL?: string; SUPABASE_SERVICE_ROLE_KEY?: string };
export const onRequest = async ({ request, env, params }: { request: Request; env: Env; params: { path?: string | string[] } }) => {
  setDbEnv(env);
  const path = "/api/" + (Array.isArray(params.path) ? params.path.join("/") : params.path || "");
  const method = request.method.toUpperCase();

  if (method === "GET" && path === "/api/_healthcheck") {
    const hasSupabaseUrl = !!env.SUPABASE_URL;
    const hasServiceRoleKey = !!env.SUPABASE_SERVICE_ROLE_KEY;
    let supabaseReachable: boolean | null = null;
    let supabaseStatus: number | null = null;
    if (hasSupabaseUrl && hasServiceRoleKey) {
      try {
        const probe = await fetch(env.SUPABASE_URL!.replace(/\/$/, "") + "/rest/v1/fight_rooms?select=id&limit=1", {
          headers: {
            apikey: env.SUPABASE_SERVICE_ROLE_KEY!,
            Authorization: "Bearer " + env.SUPABASE_SERVICE_ROLE_KEY!
          }
        });
        supabaseStatus = probe.status;
        supabaseReachable = probe.ok;
      } catch {
        supabaseReachable = false;
      }
    }
    return Response.json({
      message: "Success",
      backend: "cloudflare-supabase",
      hasSupabaseUrl,
      hasServiceRoleKey,
      supabaseReachable,
      supabaseStatus
    }, { headers: { "Cache-Control": "no-store" } });
  }

  const routeKey = method + " " + path;
  let handler = (gameRoutes as any)[routeKey]?.[0];
  const routeParams: Record<string, string> = {};
  if (!handler && method === "GET" && path.startsWith("/api/rooms/")) {
    handler = (gameRoutes as any)["GET /api/rooms/:id"]?.[0];
    routeParams.id = decodeURIComponent(path.slice("/api/rooms/".length));
  }
  if (method === "POST" && (path === "/api/subscriptions" || path === "/api/subscriptions/remove")) return new Response("{}", { headers: { "Content-Type": "application/json" } });
  if (!handler) return error("API route not found: " + routeKey, 404);
  try {
    const body = method === "GET" ? {} : await request.json().catch(() => ({}));
    const result = await handler({ body, params: routeParams, request });
    return result instanceof Response ? result : Response.json(result ?? {});
  } catch (e: any) {
    return error(e?.message || "Server error", 500);
  }
};
