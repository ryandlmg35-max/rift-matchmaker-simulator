import type { GameId } from "./types";

const HIDDEN_HOME_CHAMPIONSHIPS = new Set([
  "supercopa intercontinental",
  "rift masters",
  "copa dos desafiantes internacional",
  "rift rivals: batalha continental",
  "global masters",
]);

const HIDDEN_HALL_OF_FAME_CHAMPIONSHIPS = new Set([
  "rift rivals",
  "rift rivals: batalha continental",
  "global masters",
  "rift masters",
]);

function normalizeChampionshipLabel(name: string): string {
  return name.trim().toLowerCase().replace(/\s+\d{4}$/, "").trim();
}

/** Hide only the requested LoL cards; preserve tournaments and their saved data. */
export function isHomeChampionshipVisible(championship: { name: string; game?: GameId }): boolean {
  if ((championship.game ?? "lol") !== "lol") return true;
  const name = normalizeChampionshipLabel(championship.name);
  return !HIDDEN_HOME_CHAMPIONSHIPS.has(name);
}

/** Hide requested discontinued LoL championships from the Hall of Fame podium (without wiping saved data). */
export function isHallOfFameChampionshipVisible(championship: { name: string; game?: GameId }): boolean {
  if ((championship.game ?? "lol") !== "lol") return true;
  const name = normalizeChampionshipLabel(championship.name);
  if (HIDDEN_HALL_OF_FAME_CHAMPIONSHIPS.has(name)) return false;
  if (/^rift[- ]?rivals\b/i.test(name)) return false;
  return true;
}