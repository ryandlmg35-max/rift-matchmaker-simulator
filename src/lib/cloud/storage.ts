import LZString from "lz-string";

/** Only simulator saves are encoded; auth and unrelated browser keys stay untouched. */
export const SYNCED_KEYS = [
  "lol-esports-sim:v2",
  "lol-esports-sim:cs2-seeded",
  "lol-esports-sim:cs2-seeded-v3",
  "lol-esports-sim:lol-intl-seeded-v1",
  "lol-esports-sim:career:v1",
  "lol-esports-sim:career-seeded:v1",
  "esports-manager-career-v1",
];
const PREFIX = "esports-save:lz1:";
let installed = false;
let rawGet: Storage["getItem"] | null = null;
let observer: ((key: string, value: string | null) => void) | null = null;

export function observeSaveWrites(callback: typeof observer) {
  observer = callback;
}

export function storedValueLength(key: string): number {
  if (typeof window === "undefined") return 0;
  return (rawGet ? rawGet.call(window.localStorage, key) : window.localStorage.getItem(key))?.length ?? 0;
}

export function encodeSave(value: string) {
  const compressed = PREFIX + LZString.compressToUTF16(value);
  return compressed.length < value.length ? compressed : value;
}

export function decodeSave(value: string | null): string | null {
  if (!value?.startsWith(PREFIX)) return value;
  const decoded = LZString.decompressFromUTF16(value.slice(PREFIX.length));
  if (decoded === null) throw new Error("Não foi possível ler o save compactado.");
  return decoded;
}

/** Synchronous compatibility with existing stores; the cloud always receives plain JSON. */
export function installSaveStorage() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  const proto = Storage.prototype;
  const get = proto.getItem;
  rawGet = get;
  const set = proto.setItem;
  const remove = proto.removeItem;
  proto.getItem = function (key: string) {
    const value = get.call(this, key);
    return this === window.localStorage && SYNCED_KEYS.includes(key) ? decodeSave(value) : value;
  };
  proto.setItem = function (key: string, value: string) {
    if (this !== window.localStorage || !SYNCED_KEYS.includes(key)) {
      return set.call(this, key, value);
    }
    const str = String(value);
    // Queue BEFORE the local write: a full browser must not block cloud saving.
    observer?.(key, str);
    // Evita travar a UI com compressão LZString síncrona a cada ação:
    // escreve direto (instantâneo) e só comprime se passar de 1.8MB ou bater na cota local.
    if (str.length < 1_800_000) {
      try {
        set.call(this, key, str);
        return;
      } catch {
        // Cota local cheia — cai para a versão compactada abaixo.
      }
    }
    set.call(this, key, encodeSave(str));
  };
  proto.removeItem = function (key: string) {
    remove.call(this, key);
    if (this === window.localStorage && SYNCED_KEYS.includes(key)) observer?.(key, null);
  };
  // Reclaim space from legacy saves without deleting any data or sending migrations to cloud.
  for (const key of SYNCED_KEYS) {
    try {
      const raw = get.call(window.localStorage, key);
      if (raw !== null && !raw.startsWith(PREFIX)) set.call(window.localStorage, key, encodeSave(raw));
    } catch { /* Keep the original save if browser storage is unavailable. */ }
  }
}