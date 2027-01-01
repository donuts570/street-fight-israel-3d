import { gameRoutes } from "./backend/game";
import { judge } from "./judge";
import { setDbEnv, error } from "./backend/cloudflare-db";

interface Env {
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  ADMIN_ACCESS_KEY?: string;
  MAINTENANCE_ACCESS_CODE?: string;
  ASSETS: { fetch(request: Request): Promise<Response> };
  ROOM_HUB: { idFromName(name: string): any; get(id: any): { fetch(request: Request): Promise<Response> } };
}

export class RoomHub {
  state: any;
  clients: Set<WebSocket>;
  constructor(state: any) {
    this.state = state;
    this.clients = new Set();
  }
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname.startsWith("/api/eretz/")) return this.eretz(request);

    if (url.pathname === "/maintenance" && request.method === "GET") {
      const enabled = await this.state.storage.get("maintenanceEnabled");
      return Response.json({ enabled: enabled === true }, { headers: { "Cache-Control": "no-store" } });
    }
    if (url.pathname === "/maintenance" && request.method === "POST") {
      const body = await request.json().catch(() => ({})) as any;
      await this.state.storage.put("maintenanceEnabled", body.enabled === true);
      return Response.json({ enabled: body.enabled === true });
    }
    if (url.pathname === "/broadcast" && request.method === "POST") {
      const message = await request.text();
      for (const client of this.clients) {
        try { client.send(message); } catch { this.clients.delete(client); }
      }
      return new Response("ok");
    }
    if (url.pathname === "/ws" && request.headers.get("Upgrade")?.toLowerCase() === "websocket") {
      const pair = new WebSocketPair();
      const client = pair[0];
      const server = pair[1];
      server.accept();
      this.clients.add(server);
      server.addEventListener("close", () => this.clients.delete(server));
      server.addEventListener("error", () => this.clients.delete(server));
      return new Response(null, { status: 101, webSocket: client } as any);
    }
    return new Response("Not found", { status: 404 });
  }

  // Eretz Ir (/eretz-ir/): each room passes messages between its players.
  // Players use a WebSocket, or plain HTTP requests on networks that block WebSockets.
  eretzLast = "";
  eretzSeq = 0;
  eretzLog: { n: number; text: string }[] = [];
  eretzPass(text: unknown, from?: WebSocket): void {
    if (typeof text !== "string" || text.length > 100000) return;
    let message: any;
    try { message = JSON.parse(text); } catch { return; }
    if (message?.players) this.eretzLast = text;
    this.eretzLog.push({ n: ++this.eretzSeq, text });
    if (this.eretzLog.length > 200) this.eretzLog.shift();
    for (const other of this.clients) {
      if (other === from) continue;
      try { other.send(text); } catch { this.clients.delete(other); }
    }
  }
  async eretz(request: Request): Promise<Response> {
    const noStore = { headers: { "Cache-Control": "no-store" } };
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      if (request.method === "POST") {
        this.eretzPass(await request.text());
        return Response.json({ ok: true }, noStore);
      }
      const since = Number(new URL(request.url).searchParams.get("since") ?? -1);
      // first request, or the room restarted: send only the latest game state
      const fresh = !(since >= 0 && since <= this.eretzSeq);
      const messages = fresh ? (this.eretzLast ? [this.eretzLast] : []) : this.eretzLog.filter((m) => m.n > since).map((m) => m.text);
      return Response.json({ n: this.eretzSeq, messages }, noStore);
    }
    if (this.clients.size >= 40) return new Response("Room is full", { status: 429 });
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    server.accept();
    this.clients.add(server);
    server.addEventListener("close", () => this.clients.delete(server));
    server.addEventListener("error", () => this.clients.delete(server));
    server.addEventListener("message", (event: any) => this.eretzPass(event.data, server));
    if (this.eretzLast) server.send(this.eretzLast);
    return new Response(null, { status: 101, webSocket: client } as any);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    // Serve imported 3D assets from the project's AppDeploy resource host through this Worker.
    // This keeps model loading same-origin for the WebGL loaders on desktop and mobile.
    const modelAssets: Record<string, string> = {
      "/models/shop.fbx": "https://app-c8q5qt.v2.appdeploy.ai/resources/models/shop.fbx",
      "/models/colosseum.3mf": "https://app-c8q5qt.v2.appdeploy.ai/resources/models/colosseum.3mf"
    };
    const modelAssetUrl = modelAssets[url.pathname];
    if (modelAssetUrl) {
      try {
        const modelResponse = await fetch(modelAssetUrl);
        if (!modelResponse.ok) return new Response("3D model asset unavailable", { status: modelResponse.status });
        const contentType = url.pathname.endsWith(".3mf") ? "model/3mf" : "application/octet-stream";
        return new Response(modelResponse.body, {
          headers: {
            "Content-Type": contentType,
            "Cache-Control": "public, max-age=3600, s-maxage=86400",
            "Access-Control-Allow-Origin": "*"
          }
        });
      } catch {
        return new Response("3D model asset unavailable", { status: 502 });
      }
    }

    if (url.pathname === "/api/eretz-judge" && request.method === "POST") return judge(request, env);

    const eretz = url.pathname.match(/^\/api\/eretz\/(\d{5})$/);
    if (eretz) return env.ROOM_HUB.get(env.ROOM_HUB.idFromName("eretz-" + eretz[1])).fetch(request);

    if (url.pathname.startsWith("/api/")) {
      setDbEnv(env);
      const path = url.pathname;
      const method = request.method.toUpperCase();

      if (path === "/api/maintenance" && method === "GET") {
        const id = env.ROOM_HUB.idFromName("GLOBAL_MAINTENANCE");
        return env.ROOM_HUB.get(id).fetch(new Request("https://room-hub/maintenance"));
      }
      if (path === "/api/maintenance" && method === "POST") {
        const body = await request.json().catch(() => ({})) as any;
        if (!env.MAINTENANCE_ACCESS_CODE || typeof body.code !== "string" || body.code !== env.MAINTENANCE_ACCESS_CODE) {
          return Response.json({ error: "קוד שגוי" }, { status: 403, headers: { "Cache-Control": "no-store" } });
        }
        const id = env.ROOM_HUB.idFromName("GLOBAL_MAINTENANCE");
        return env.ROOM_HUB.get(id).fetch(new Request("https://room-hub/maintenance", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled: body.enabled === true })
        }));
      }

      if (method === "GET" && path === "/api/_healthcheck") {
        const hasSupabaseUrl = !!env.SUPABASE_URL;
        const hasServiceRoleKey = !!env.SUPABASE_SERVICE_ROLE_KEY;
        let supabaseReachable: boolean | null = null;
        let supabaseStatus: number | null = null;
        if (hasSupabaseUrl && hasServiceRoleKey) {
          try {
            const supabaseBaseUrl = env.SUPABASE_URL.endsWith("/") ? env.SUPABASE_URL.slice(0, -1) : env.SUPABASE_URL;
            const probe = await fetch(supabaseBaseUrl + "/rest/v1/fight_rooms?select=id&limit=1", {
              headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: "Bearer " + env.SUPABASE_SERVICE_ROLE_KEY }
            });
            supabaseStatus = probe.status;
            supabaseReachable = probe.ok;
          } catch { supabaseReachable = false; }
        }
        return Response.json({
          message: "Success", backend: "cloudflare-supabase", hasSupabaseUrl, hasServiceRoleKey,
          supabaseEnvNames: Object.keys(env).filter((name) => name.toUpperCase().includes("SUPABASE")),
          supabaseReachable, supabaseStatus
        }, { headers: { "Cache-Control": "no-store" } });
      }

      const wsMatch = path.match(/^\/api\/rooms\/([^/]+)\/ws$/);
      if (method === "GET" && wsMatch && env.ROOM_HUB) {
        const roomId = decodeURIComponent(wsMatch[1]).toUpperCase();
        const id = env.ROOM_HUB.idFromName(roomId);
        return env.ROOM_HUB.get(id).fetch(new Request("https://room-hub/ws", request));
      }

      const routeKey = method + " " + path;
      let handler = (gameRoutes as any)[routeKey]?.[0];
      const routeParams: Record<string, string> = {};
      if (!handler && method === "GET" && path.startsWith("/api/rooms/")) {
        handler = (gameRoutes as any)["GET /api/rooms/:id"]?.[0];
        routeParams.id = decodeURIComponent(path.slice("/api/rooms/".length));
      }
      if (method === "POST" && (path === "/api/subscriptions" || path === "/api/subscriptions/remove")) {
        return new Response("{}", { headers: { "Content-Type": "application/json" } });
      }
      if (!handler) return error("API route not found: " + routeKey, 404);

      try {
        const body = method === "GET" ? {} : await request.json().catch(() => ({}));
        const result = await handler({ body, params: routeParams, request });
        const response = result instanceof Response ? result : Response.json(result ?? {});
        if (method === "POST" && (path === "/api/rooms/join" || path === "/api/rooms/action") && response.ok && env.ROOM_HUB) {
          const payload = await response.clone().json().catch(() => null);
          if (payload?.room?.id) {
            const roomId = String(payload.room.id).toUpperCase();
            const id = env.ROOM_HUB.idFromName(roomId);
            const message = {
              type: "entity.update",
              payload: { entity_type: "fight_room", entity_id: roomId, data: payload.room }
            };
            await env.ROOM_HUB.get(id).fetch(new Request("https://room-hub/broadcast", {
              method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(message)
            }));
          }
        }
        return response;
      } catch (e: any) {
        return error(e?.message || "Server error", 500);
      }
    }
    return env.ASSETS.fetch(request);
  }
};
