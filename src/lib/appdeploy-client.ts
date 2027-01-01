type Listener = (message: any) => void;

type RealtimeClient = {
  active: boolean;
  roomId: string;
  socket: WebSocket | null;
  open: (() => void) | null;
  close: (() => void) | null;
  error: (() => void) | null;
  message: Listener | null;
  pollTimer: number | null;
  reconnectTimer: number | null;
  pollInFlight: boolean;
  connected: boolean;
  connectionId: string;
  connectToRoom: () => void;
  startPolling: () => void;
  stopRoom: () => void;
};

let subscribedRoom = "";
let lastUpdated = 0;
let activeClient: RealtimeClient | null = null;

async function request(path: string, options: RequestInit = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.message || data?.error || "Request failed (" + response.status + ")");
  return { data };
}

function clearClientTimers(client: RealtimeClient) {
  if (client.pollTimer !== null) window.clearTimeout(client.pollTimer);
  if (client.reconnectTimer !== null) window.clearTimeout(client.reconnectTimer);
  client.pollTimer = null;
  client.reconnectTimer = null;
}

export const api = {
  get: (path: string) => request(path),
  post: async (path: string, body: any) => {
    if (path === "/api/subscriptions") {
      subscribedRoom = String(body?.entity_id || "");
      lastUpdated = 0;
      activeClient?.connectToRoom();
      return { data: {} };
    }
    if (path === "/api/subscriptions/remove") {
      if (subscribedRoom === body?.entity_id) {
        subscribedRoom = "";
        activeClient?.stopRoom();
      }
      return { data: {} };
    }
    return request(path, { method: "POST", body: JSON.stringify(body) });
  }
};

export const ws = {
  connect: () => {
    const client: RealtimeClient = {
      active: true,
      roomId: "",
      socket: null,
      open: null,
      close: null,
      error: null,
      message: null,
      pollTimer: null,
      reconnectTimer: null,
      pollInFlight: false,
      connected: false,
      connectionId: "cf-" + Math.random().toString(36).slice(2),
      connectToRoom: () => {},
      startPolling: () => {},
      stopRoom: () => {}
    };

    client.startPolling = () => {
      if (!client.active || client.connected || client.pollTimer !== null || !subscribedRoom) return;
      const poll = async () => {
        client.pollTimer = null;
        if (!client.active || client.connected || !subscribedRoom) return;
        const roomId = subscribedRoom;
        if (client.message && !client.pollInFlight) {
          client.pollInFlight = true;
          try {
            const response = await request("/api/rooms/" + encodeURIComponent(roomId));
            const room = response.data?.room;
            if (room && room.updatedAt > lastUpdated) {
              lastUpdated = room.updatedAt;
              client.message({
                type: "entity.update",
                payload: { entity_type: "fight_room", entity_id: roomId, data: room }
              });
            }
            if (!client.connected) client.open?.();
          } catch {
            client.error?.();
          } finally {
            client.pollInFlight = false;
          }
        }
        if (client.active && !client.connected && subscribedRoom) {
          client.pollTimer = window.setTimeout(poll, 350);
        }
      };
      void poll();
    };

    client.stopRoom = () => {
      client.roomId = "";
      client.connected = false;
      clearClientTimers(client);
      const currentSocket = client.socket;
      client.socket = null;
      if (currentSocket && currentSocket.readyState < WebSocket.CLOSING) {
        currentSocket.close(1000, "Left room");
      }
      client.close?.();
    };

    client.connectToRoom = () => {
      if (!client.active) return;
      const roomId = subscribedRoom;
      if (!roomId) {
        client.stopRoom();
        return;
      }
      if (client.roomId === roomId && client.socket &&
          (client.socket.readyState === WebSocket.CONNECTING || client.socket.readyState === WebSocket.OPEN)) {
        return;
      }

      clearClientTimers(client);
      const oldSocket = client.socket;
      client.socket = null;
      if (oldSocket && oldSocket.readyState < WebSocket.CLOSING) oldSocket.close(1000, "Switching rooms");
      client.roomId = roomId;
      client.connected = false;

      try {
        const socketUrl = new URL("/api/rooms/" + encodeURIComponent(roomId) + "/ws", window.location.href);
        socketUrl.protocol = socketUrl.protocol === "https:" ? "wss:" : "ws:";
        const socket = new WebSocket(socketUrl.toString());
        client.socket = socket;

        socket.onopen = () => {
          if (!client.active || client.socket !== socket) {
            socket.close();
            return;
          }
          client.connected = true;
          if (client.pollTimer !== null) window.clearTimeout(client.pollTimer);
          client.pollTimer = null;
          client.open?.();
        };

        socket.onmessage = (event) => {
          if (!client.active || client.socket !== socket) return;
          try {
            const message = JSON.parse(String(event.data));
            client.message?.(message);
          } catch {
            // Ignore malformed realtime messages.
          }
        };

        socket.onerror = () => {
          if (client.socket === socket) {
            client.error?.();
            client.startPolling();
          }
        };

        socket.onclose = () => {
          if (client.socket !== socket) return;
          client.socket = null;
          client.connected = false;
          client.close?.();
          if (client.active && subscribedRoom === roomId) {
            client.startPolling();
            client.reconnectTimer = window.setTimeout(() => client.connectToRoom(), 1500);
          }
        };
      } catch {
        client.error?.();
        client.startPolling();
        client.reconnectTimer = window.setTimeout(() => client.connectToRoom(), 1500);
      }
    };

    const socketApi = {
      ready: Promise.resolve(),
      connectionId: client.connectionId,
      onOpen: (fn: () => void) => { client.open = fn; fn(); if (client.connected) fn(); },
      onClose: (fn: () => void) => { client.close = fn; },
      onError: (fn: () => void) => { client.error = fn; },
      onMessage: (fn: Listener) => { client.message = fn; },
      disconnect: () => {
        client.active = false;
        clearClientTimers(client);
        const currentSocket = client.socket;
        client.socket = null;
        if (currentSocket && currentSocket.readyState < WebSocket.CLOSING) {
          currentSocket.close(1000, "Client disconnected");
        }
        client.connected = false;
        if (activeClient === client) activeClient = null;
      }
    };

    activeClient = client;
    if (subscribedRoom) client.connectToRoom();
    return socketApi;
  }
};
