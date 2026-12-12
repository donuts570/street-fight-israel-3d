type Env = { SUPABASE_URL?: string; SUPABASE_SERVICE_ROLE_KEY?: string; ADMIN_ACCESS_KEY?: string };
let envRef: Env = {};
export function setDbEnv(env: Env) { envRef = env; }
export function isAdminKey(value: unknown): boolean {
  const expected = envRef.ADMIN_ACCESS_KEY || '';
  if (!expected || typeof value !== 'string' || value.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ value.charCodeAt(i);
  return diff === 0;
}
function base() {
  if (!envRef.SUPABASE_URL || !envRef.SUPABASE_SERVICE_ROLE_KEY) throw new Error("Server is missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
  return envRef.SUPABASE_URL.replace(/\/$/, "") + "/rest/v1";
}
async function rest(path: string, init: RequestInit = {}) {
  const key = envRef.SUPABASE_SERVICE_ROLE_KEY!;
  const response = await fetch(base() + path, { ...init, headers: {
    apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json",
    ...(init.headers || {})
  }});
  const raw = await response.text();
  if (!response.ok) throw new Error("Supabase " + response.status + ": " + raw);
  return raw ? JSON.parse(raw) : null;
}
export const db = {
  list: async <T>(table: string, limit = 200): Promise<T[]> => {
    const total = Math.max(1, Math.min(5000, Math.floor(limit)));
    const rows: any[] = [];
    // Read consecutive pages so busy rooms and old records cannot hide active presence.
    for (let offset = 0; offset < total; offset += 1000) {
      const pageSize = Math.min(1000, total - offset);
      const page = await rest("/" + table + "?select=id,record,updated_at&order=updated_at.desc&limit=" + pageSize, {
        headers: { Range: offset + "-" + (offset + pageSize - 1), "Range-Unit": "items" }
      });
      rows.push(...(page || []));
      if (!page || page.length < pageSize) break;
    }
    return rows.map((row: any) => ({ ...(row.record as T), updatedAt: Number(row.updated_at) }));
  },
  get: async <T>(table: string, ids: string[]) => {
    const rows = await rest("/" + table + "?id=in.(" + ids.map(encodeURIComponent).join(",") + ")&select=id,record,updated_at");
    return (rows || []).map((row: any) => ({ ...(row.record as T), updatedAt: Number(row.updated_at) }));
  },
  tx: {
    add: async (table: string, records: any[]) => {
      const rows = records.map((record) => ({ id: record.id, record, updated_at: record.updatedAt }));
      const result = await rest("/" + table + "?select=id", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify(rows) });
      return result || [];
    },
    update: async (table: string, updates: any[], options: any = {}) => {
      const results = [];
      for (const update of updates) {
        const expected = update.if?.updatedAt;
        const row = { id: update.id, record: update.record, updated_at: update.record.updatedAt };
        const filter = "/" + table + "?id=eq." + encodeURIComponent(update.id) +
          (expected === undefined ? "" : "&updated_at=eq." + encodeURIComponent(String(expected))) + "&select=id";
        const result = await rest(filter, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify(row) });
        results.push(...(result || []));
      }
      return results;
    }
  }
};
export function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
}
export function error(message: string, status = 500) { return json({ error: message, message }, status); }
