import { describe, expect, it } from "vitest";
import {
  isHallOfFameChampionshipVisible,
  isHomeChampionshipVisible,
} from "../lib/lol/home-championships";

describe("championship cards on the home page", () => {
  it.each([
    "Supercopa Intercontinental",
    "Rift Masters",
    "Copa dos Desafiantes Internacional",
    "Rift Rivals: Batalha Continental",
    "Global Masters",
  ])("hides %s and its yearly editions only for LoL", (name) => {
    expect(isHomeChampionshipVisible({ name })).toBe(false);
    expect(isHomeChampionshipVisible({ name: `${name.toUpperCase()} 2026`, game: "lol" })).toBe(false);
    expect(isHomeChampionshipVisible({ name, game: "cs2" })).toBe(true);
  });

  it.each(["Worlds 2026", "MSI 2026", "First Stand 2026", "LCK 2026", "Global Masters Personalizado 2026"])(
    "keeps the other championship %s",
    (name) => expect(isHomeChampionshipVisible({ name, game: "lol" })).toBe(true),
  );
});

describe("championship cards in the Hall of Fame podium", () => {
  it.each([
    "Rift Rivals: Batalha Continental",
    "Rift Rivals",
    "Global Masters",
    "Rift Masters",
  ])("hides %s and its yearly editions only for LoL", (name) => {
    expect(isHallOfFameChampionshipVisible({ name })).toBe(false);
    expect(isHallOfFameChampionshipVisible({ name: `${name.toUpperCase()} 2030`, game: "lol" })).toBe(false);
    expect(isHallOfFameChampionshipVisible({ name, game: "cs2" })).toBe(true);
  });

  it.each([
    "World Championship (Worlds)",
    "Mid-Season Invitational (MSI)",
    "First Stand Tournament",
    "Copa Intercontinental",
    "CBLOL",
    "LCK",
  ])("keeps %s visible in the Hall of Fame", (name) => {
    expect(isHallOfFameChampionshipVisible({ name, game: "lol" })).toBe(true);
  });
});