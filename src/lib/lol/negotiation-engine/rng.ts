/**
 * PRNG determinístico com semente (Mulberry32 + hash FNV-1a).
 * Sem Math.random() nem Date.now() — a mesma semente garante resultados idênticos
 * em testes, replays e recarregamento de saves.
 */

export interface SeededRng {
  /** Semente inicial normalizada (uint32). */
  readonly initialSeed: number;
  /** Estado atual do PRNG (permite serializar/retomar uma sessão determinística). */
  getState(): number;
  /** Retorna número pseudoaleatório uniforme em [0, 1). */
  next(): number;
  /** Inteiro uniforme em [min, max] (inclusive). */
  int(min: number, max: number): number;
  /** Número uniforme em [min, max). */
  range(min: number, max: number): number;
  /** Retorna true com probabilidade p (0..1). */
  chance(p: number): boolean;
  /** Clona o gerador no estado atual sem mutar o original. */
  clone(): SeededRng;
}

export function hashSeed(input: string | number): number {
  if (typeof input === "number" && Number.isFinite(input)) {
    return (Math.imul(input | 0, 2654435761) >>> 0) || 0x9e3779b9;
  }
  const str = String(input);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 0x9e3779b9;
}

export function createSeededRng(seed: string | number): SeededRng {
  const initialSeed = hashSeed(seed);
  let state = initialSeed >>> 0;

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const int = (min: number, max: number): number => {
    const lo = Math.ceil(Math.min(min, max));
    const hi = Math.floor(Math.max(min, max));
    return lo + Math.floor(next() * (hi - lo + 1));
  };

  const range = (min: number, max: number): number => min + next() * (max - min);

  const chance = (p: number): boolean => next() < p;

  const clone = (): SeededRng => createSeededRngFromState(initialSeed, state);

  return {
    initialSeed,
    getState: () => state,
    next,
    int,
    range,
    chance,
    clone,
  };
}

export function createSeededRngFromState(initialSeed: number, currentState: number): SeededRng {
  let state = currentState >>> 0;
  const init = initialSeed >>> 0;

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  return {
    initialSeed: init,
    getState: () => state,
    next,
    int: (min, max) => {
      const lo = Math.ceil(Math.min(min, max));
      const hi = Math.floor(Math.max(min, max));
      return lo + Math.floor(next() * (hi - lo + 1));
    },
    range: (min, max) => min + next() * (max - min),
    chance: (p) => next() < p,
    clone: () => createSeededRngFromState(init, state),
  };
}
