import { getGeminiApiKey } from "./ai-brain";
import type { Player } from "./types";

const DB_NAME = "lol-esports-ai-photos-v1";
const STORE_NAME = "photos";

// Cache síncrono em memória (chave = ign em minúsculas -> data URL)
const memoryCache = new Map<string, string>();
const listeners = new Set<() => void>();
let hydrated = false;
let hydratePromise: Promise<void> | null = null;

function notifyListeners() {
  for (const fn of listeners) {
    try {
      fn();
    } catch {
      // ignore
    }
  }
}

export function subscribeAiPhotos(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export function hydrateAiPlayerPhotos(): Promise<void> {
  if (hydrated) return Promise.resolve();
  if (hydratePromise) return hydratePromise;
  hydratePromise = (async () => {
    const db = await openDb();
    if (!db) {
      hydrated = true;
      return;
    }
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, "readonly");
        const store = tx.objectStore(STORE_NAME);
        const cursorReq = store.openCursor();
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (cursor) {
            if (typeof cursor.key === "string" && typeof cursor.value === "string") {
              memoryCache.set(cursor.key, cursor.value);
            }
            cursor.continue();
          } else {
            hydrated = true;
            notifyListeners();
            resolve();
          }
        };
        cursorReq.onerror = () => {
          hydrated = true;
          resolve();
        };
      } catch {
        hydrated = true;
        resolve();
      }
    });
  })();
  return hydratePromise;
}

// Dispara hidratação automaticamente no navegador
if (typeof window !== "undefined") {
  void hydrateAiPlayerPhotos();
}

export function getAiPlayerPhoto(ign?: string | null): string | undefined {
  if (!ign) return undefined;
  return memoryCache.get(ign.trim().toLowerCase());
}

export function getAiPhotoCount(): number {
  return memoryCache.size;
}

export async function saveAiPlayerPhoto(ign: string, dataUrl: string): Promise<void> {
  const key = ign.trim().toLowerCase();
  if (!key) return;
  memoryCache.set(key, dataUrl);
  notifyListeners();
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(dataUrl, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

const COUNTRY_LOOK: Record<string, string> = {
  BR: "Brazilian teenage male",
  KR: "South Korean teenage male",
  CN: "Chinese teenage male",
  TW: "Taiwanese teenage male",
  JP: "Japanese teenage male",
  VN: "Vietnamese teenage male",
  US: "American teenage male",
  CA: "Canadian teenage male",
  FR: "French teenage male",
  DE: "German teenage male",
  ES: "Spanish teenage male",
  PL: "Polish teenage male",
  DK: "Danish teenage male",
  SE: "Swedish teenage male",
  RU: "Eastern European teenage male",
  UA: "Ukrainian teenage male",
  AR: "Argentine teenage male",
  CL: "Chilean teenage male",
  MX: "Mexican teenage male",
  AU: "Australian teenage male",
  GB: "British teenage male",
  TR: "Turkish teenage male",
};

const HAIRSTYLES = [
  "messy fluffy teenage gamer hair slightly covering forehead",
  "short textured Korean two-block haircut",
  "slightly overgrown tousled dark hair",
  "modern tapered fade with messy top",
  "straight medium-length parted hair",
  "curly youthful messy hair",
  "spiky casual gamer haircut",
];

const GLASSES_OPTS = [
  "wearing thin round metal nerd glasses",
  "wearing rectangular black-frame gaming glasses",
  "no glasses, slightly tired late-night solo-queue eyes",
  "no glasses, focused competitive gaze",
  "wearing clear-frame modern glasses",
];

const EXPRESSIONS = [
  "subtle shy competitive smirk",
  "serious deadpan esports media-day expression",
  "confident slight grin",
  "calm stoic pro-gamer stare",
  "focused intense expression",
];

const JERSEY_COLORS = [
  "black and red esports jersey",
  "black and electric blue esports jersey",
  "dark navy and gold esports jersey",
  "white and black esports jersey",
  "black and emerald green esports jersey",
  "dark charcoal and purple esports jersey",
];

function buildUniquePortraitPrompt(player: Player, teamName?: string): string {
  const h = hashSeed(`${player.ign}:${player.role}:${player.country ?? ""}:${teamName ?? ""}`);
  const age = Math.max(17, Math.min(23, player.age ?? 18 + (h % 4)));
  const countryCode = (player.country ?? "BR").trim().toUpperCase();
  const origin = COUNTRY_LOOK[countryCode] ?? "young teenage male";
  const hair = HAIRSTYLES[h % HAIRSTYLES.length];
  const glasses = GLASSES_OPTS[(h >> 3) % GLASSES_OPTS.length];
  const expr = EXPRESSIONS[(h >> 6) % EXPRESSIONS.length];
  const jersey = JERSEY_COLORS[(h >> 9) % JERSEY_COLORS.length];

  return [
    `Photorealistic esports media-day studio headshot portrait of a unique ${age}-year-old ${origin} League of Legends pro player ("lolzeiro" teen gamer vibe).`,
    `Features: ${hair}, ${glasses}, ${expr}, slender youthful face.`,
    `Wearing a clean ${jersey} with NO text, NO letters, and NO logos.`,
    `Head-and-shoulders framing centered facing camera, soft dark neutral esports studio background with subtle rim lighting.`,
    `Authentic real-life photography, 85mm lens, natural skin texture, completely original individual face (seed #${h % 99991}), NO text or watermarks anywhere.`,
  ].join(" ");
}

async function compressToAvatarDataUrl(rawDataUrl: string): Promise<string> {
  if (typeof window === "undefined") return rawDataUrl;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const size = 220;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(rawDataUrl);
          return;
        }
        // Crop quadrado focado no topo (rosto)
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = Math.max(0, (img.height - minSide) * 0.15);
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      } catch {
        resolve(rawDataUrl);
      }
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });
}

async function callGeminiImageEndpoint(apiKey: string, prompt: string): Promise<string> {
  // 1. Tenta modelos Gemini nativos de geração de imagem via generateContent
  const geminiModels = ["gemini-2.5-flash-image", "gemini-2.0-flash-exp-image-generation"];
  let lastError = "Nenhum modelo de imagem respondeu.";

  for (const model of geminiModels) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              responseModalities: ["IMAGE", "TEXT"],
            },
          }),
        },
      );
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        lastError = errBody?.error?.message || `HTTP ${res.status} (${model})`;
        continue;
      }
      const data = await res.json();
      const parts = data?.candidates?.[0]?.content?.parts ?? [];
      for (const part of parts) {
        const inline = part?.inlineData ?? part?.inline_data;
        if (inline?.data) {
          const mime = inline.mimeType || inline.mime_type || "image/png";
          return `data:${mime};base64,${inline.data}`;
        }
      }
      lastError = `Modelo ${model} não retornou imagem.`;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }

  // 2. Fallback: Imagen 3 via predict
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/imagen-3.0-generate-002:predict?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          instances: [{ prompt }],
          parameters: { sampleCount: 1, aspectRatio: "1:1" },
        }),
      },
    );
    if (res.ok) {
      const data = await res.json();
      const b64 = data?.predictions?.[0]?.bytesBase64Encoded;
      if (b64) {
        const mime = data?.predictions?.[0]?.mimeType || "image/jpeg";
        return `data:${mime};base64,${b64}`;
      }
    } else {
      const errBody = await res.json().catch(() => ({}));
      lastError = errBody?.error?.message || `HTTP ${res.status} (imagen-3.0)`;
    }
  } catch (err) {
    lastError = err instanceof Error ? err.message : String(err);
  }

  throw new Error(lastError);
}

/**
 * Gera uma foto única e autêntica com Gemini para um jogador específico,
 * comprime em 220x220 e salva permanentemente no IndexedDB vinculado ao IGN dele.
 */
export async function generateUniquePlayerPhotoWithAI(
  player: Player,
  teamName?: string,
): Promise<string> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new Error("Configure sua chave da API Gemini primeiro.");
  }
  const prompt = buildUniquePortraitPrompt(player, teamName);
  const rawDataUrl = await callGeminiImageEndpoint(apiKey, prompt);
  const compressed = await compressToAvatarDataUrl(rawDataUrl);
  await saveAiPlayerPhoto(player.ign, compressed);
  return compressed;
}
