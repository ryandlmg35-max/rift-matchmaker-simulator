import type { GameId } from "./types";

const HIDDEN_HOME_CHAMPIONSHIPS = new Set([
  "supercopa intercontinental",
  "rift masters",
  "copa dos desafiantes internacional",
  "rift rivals: batalha continental",
  "global masters",
]);

/** Hide only the requested LoL cards; preserve tournaments and their saved data. */
export function isHomeChampionshipVisible(championship: { name: string; game?: GameId }): boolean {
  if ((championship.game ?? "lol") !== "lol") return true;
  const name = championship.name.trim().toLowerCase().replace(/\s+\d{4}$/, "").trim();
  return !HIDDEN_HOME_CHAMPIONSHIPS.has(name);
}