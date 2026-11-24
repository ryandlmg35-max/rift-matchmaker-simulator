import { supabase } from "@/integrations/supabase/client";

/** Chaves do navegador que são espelhadas na nuvem (tabela user_saves). */
export const SYNCED_KEYS = [
  "lol-esports-sim:v2",
  "lol-esports-sim:cs2-seeded",
  "lol-esports-sim:career:v1",
  "lol-esports-sim:career-seeded:v1",
  "esports-manager-career-v1",
];

let currentUser: string | null = null;
const pending = new Map<string, string | null>();
let timer: ReturnType<typeof setTimeout> | null = null;
let patched = false;

async function flush() {
  timer = null;
  if (!currentUser || pending.size === 0) return;
  const uid = currentUser;
  const entries = [...pending.entries()];
  pending.clear();
  const upserts = entries.filter(([, v]) => v !== null).map(([key, data]) => ({ user_id: uid, key, data: data as string, updated_at: new Date().toISOString() }));
  const removes = entries.filter(([, v]) => v === null).map(([k]) => k);
  if (upserts.length) {
    const { error } = await supabase.from("user_saves").upsert(upserts);
    if (error) console.error("[cloud-sync] falha ao salvar", error);
  }
  if (removes.length) await supabase.from("user_saves").delete().eq("user_id", uid).in("key", removes);
}

function queue(key: string, value: string | null) {
  if (!currentUser || !SYNCED_KEYS.includes(key)) return;
  pending.set(key, value);
  if (timer) clearTimeout(timer);
  timer = setTimeout(flush, 1500);
}

function patchStorage() {
  if (patched) return;
  patched = true;
  const proto = Storage.prototype;
  const set = proto.setItem;
  const remove = proto.removeItem;
  proto.setItem = function (k: string, v: string) {
    set.call(this, k, v);
    if (this === window.localStorage) queue(k, v);
  };
  proto.removeItem = function (k: string) {
    remove.call(this, k);
    if (this === window.localStorage) queue(k, null);
  };
  window.addEventListener("beforeunload", () => void flush());
}

/** Ao entrar: baixa os saves da nuvem (ou sobe os locais se a nuvem estiver vazia). */
export async function startSync(userId: string) {
  patchStorage();
  currentUser = userId;
  const marker = `cloud-sync:loaded:${userId}`;
  if (sessionStorage.getItem(marker)) return;
  const { data, error } = await supabase.from("user_saves").select("key,data").eq("user_id", userId);
  if (error) { console.error("[cloud-sync]", error); return; }
  sessionStorage.setItem(marker, "1");
  if (data && data.length > 0) {
    let changed = false;
    for (const row of data) {
      if (window.localStorage.getItem(row.key) !== row.data) { changed = true; currentUser = null; window.localStorage.setItem(row.key, row.data); currentUser = userId; }
    }
    if (changed) window.location.reload();
  } else {
    for (const k of SYNCED_KEYS) {
      const v = window.localStorage.getItem(k);
      if (v !== null) pending.set(k, v);
    }
    await flush();
  }
}

export async function stopSync() {
  await flush();
  if (currentUser) sessionStorage.removeItem(`cloud-sync:loaded:${currentUser}`);
  currentUser = null;
}
