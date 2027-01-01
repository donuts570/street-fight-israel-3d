// Eretz Ir: every room is a Durable Object that passes messages between its players.
// (The class keeps the name RoomHub so the existing Cloudflare setup stays valid.)
export class RoomHub {
  clients = new Set<any>();
  last = ""; // latest game state, sent to whoever joins or reconnects
  constructor(_state: unknown) {}
  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return new Response("Expected WebSocket", { status: 426 });
    if (this.clients.size >= 40) return new Response("Room is full", { status: 429 });
    const pair = new (globalThis as any).WebSocketPair();
    const client = pair[0], server = pair[1];
    server.accept();
    this.clients.add(server);
    const drop = () => { this.clients.delete(server); };
    server.addEventListener("close", drop);
    server.addEventListener("error", drop);
    server.addEventListener("message", (event: any) => {
      const text = event.data;
      if (typeof text !== "string" || text.length > 100000) return;
      let message: any;
      try { message = JSON.parse(text); } catch { return; }
      if (message?.players) this.last = text;
      for (const other of this.clients) {
        if (other === server) continue;
        try { other.send(text); } catch { this.clients.delete(other); }
      }
    });
    if (this.last) server.send(this.last);
    return new Response(null, { status: 101, webSocket: client } as any);
  }
}

export default {
  async fetch(request: Request, env: any): Promise<Response> {
    const room = new URL(request.url).pathname.match(/^\/api\/room\/(\d{5})$/);
    if (room) return env.ROOM_HUB.get(env.ROOM_HUB.idFromName("eretz-" + room[1])).fetch(request);
    return env.ASSETS.fetch(request);
  },
};
