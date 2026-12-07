import { supabase } from "@/integrations/supabase/client";
import { installSaveStorage, observeSaveWrites, SYNCED_KEYS } from "./storage";
export { SYNCED_KEYS } from "./storage";

export type SyncStatus = "offline" | "loading" | "saving" | "saved" | "error";
let status: SyncStatus = "offline";
const listeners = new Set<(status: SyncStatus) => void>();
function publish(next: SyncStatus) {
  status = next;
  listeners.forEach((listener) => listener(next));
}
export function subscribeSync(listener: (status: SyncStatus) => void) {
  listeners.add(listener);
  listener(status);
  return () => { listeners.delete(listener); };
}

let currentUser: string | null = null;
const pending = new Map<string, string | null>();
let timer: ReturnType<typeof setTimeout> | null = null;
let inFlight: Promise<void> | null = null;
let restoring = false;
let ready = false;
let listening = false;

function schedule(delay = 1500) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void flushSync(), delay);
}

export async function flushSync(): Promise<void> {
  if (timer) clearTimeout(timer);
  timer = null;
  if (inFlight) {
    await inFlight;
    if (status !== "error" && pending.size) return flushSync();
    return;
  }
  if (!currentUser || !ready || pending.size === 0) return;
  const uid = currentUser;
  const entries = [...pending.entries()];
  publish("saving");
  inFlight = (async () => {
    try {
      const upserts = entries.flatMap(([key, data]) => data === null ? [] : [{ user_id: uid, key, data, updated_at: new Date().toISOString() }]);
      const removes = entries.filter(([, v]) => v === null).map(([key]) => key);
      if (upserts.length) {
        const { error } = await supabase.from("user_saves").upsert(upserts);
        if (error) throw error;
      }
      if (removes.length) {
        const { error } = await supabase.from("user_saves").delete().eq("user_id", uid).in("key", removes);
        if (error) throw error;
      }
      if (uid !== currentUser) return;
      // Do not discard edits made while this request was running.
      for (const [key, value] of entries) if (pending.get(key) === value) pending.delete(key);
      publish(pending.size ? "saving" : "saved");
      if (pending.size) schedule();
    } catch (error) {
      console.error("[cloud-sync] falha ao salvar", error);
      if (uid === currentUser) {
        publish("error");
        schedule(5000);
      }
    }
  })();
  await inFlight;
  inFlight = null;
}

function queue(key: string, value: string | null) {
  if (restoring || !currentUser || !SYNCED_KEYS.includes(key)) return;
  pending.set(key, value);
  if (ready) {
    publish("saving");
    schedule();
  }
}

/** Retorna true quando o usuário está logado e sincronizando com a nuvem. */
export function isCloudSyncActive(): boolean {
  return currentUser !== null;
}

observeSaveWrites(queue);

/** Ao entrar: baixa os saves da nuvem (ou sobe os locais se a nuvem estiver vazia). */
export async function startSync(userId: string) {
  installSaveStorage();
  if (!listening) {
    listening = true;
    window.addEventListener("pagehide", () => void flushSync());
    window.addEventListener("online", () => {
      if (currentUser) void (ready ? flushSync() : startSync(currentUser));
    });
  }
  if (currentUser === userId && (ready || status === "loading")) return;
  if (currentUser && currentUser !== userId) await stopSync();
  currentUser = userId;
  publish("loading");
  const marker = `cloud-sync:loaded:${userId}`;
  try {
    const { data, error } = await supabase.from("user_saves").select("key,data").eq("user_id", userId);
    if (error) throw error;
    if (currentUser !== userId) return;
    if (!sessionStorage.getItem(marker) && data?.length) {
      let changed = false;
      restoring = true;
      try {
        for (const row of data) {
          if (!SYNCED_KEYS.includes(row.key) || pending.has(row.key)) continue;
          if (window.localStorage.getItem(row.key) !== row.data) {
            try {
              window.localStorage.setItem(row.key, row.data);
              changed = true;
            } catch (err) {
              console.warn("[cloud-sync] cache local cheio ao restaurar chave:", row.key, err);
            }
          }
        }
      } finally { restoring = false; }
      sessionStorage.setItem(marker, "1");
      if (changed) { window.location.reload(); return; }
    } else {
      // Include local edits from an earlier page load/offline session, not only empty accounts.
      for (const key of SYNCED_KEYS) {
        const value = window.localStorage.getItem(key);
        if (value !== null && !pending.has(key)) pending.set(key, value);
      }
      sessionStorage.setItem(marker, "1");
    }
    ready = true;
    if (pending.size) await flushSync();
    else publish("saved");
  } catch (error) {
    console.error("[cloud-sync] falha ao recuperar", error);
    publish("error");
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { if (currentUser === userId) void startSync(userId); }, 5000);
  }
}

export async function stopSync() {
  await flushSync();
  if (pending.size || (currentUser && !ready)) throw new Error("Há alterações ainda não salvas na nuvem. Aguarde e tente novamente.");
  if (currentUser) sessionStorage.removeItem(`cloud-sync:loaded:${currentUser}`);
  currentUser = null;
  ready = false;
  if (timer) clearTimeout(timer);
  timer = null;
  publish("offline");
}
