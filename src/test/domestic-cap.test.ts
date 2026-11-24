/**
 * Regra de pontuação: liga doméstica tem teto de +7 pontos por time
 * dentro do campeonato (commit "reduz pontuacao de liga domestica com teto
 * maximo de 7 pontos"). Internacional não tem teto.
 */
import { describe, expect, it } from "vitest";

import { creditMatch } from "@/lib/lol/store";
import type { CareerLedger, Championship, Team } from "@/lib/lol/types";

const squad = (region: string): Team[] =>
  ["A", "B", "C", "D", "E", "F", "G", "H"].map((id) => ({
    id,
    name: `Team ${id}`,
    tag: id,
    region,
  }));

const domestic = (teams: Team[]): Championship => ({
  id: "lck-spring",
  name: "LCK Spring 2026",
  region: "LCK",
  internationalLevel: "none",
  isInternational: false,
  teams,
  phases: [],
});

const major = (teams: Team[]): Championship => ({
  id: "worlds",
  name: "Worlds 2026",
  internationalLevel: "major",
  teams,
  phases: [],
});

/** Faz o time "A" vencer `n` partidas diferentes, sempre contra "B". */
function winStreak(ledger: CareerLedger, c: Championship, n: number): CareerLedger {
  let out = ledger;
  for (let i = 0; i < n; i++) {
    out = creditMatch(
      out,
      c,
      { id: `m${i}`, teamAId: "A", teamBId: "B", bye: false },
      "A",
      false,
    );
  }
  return out;
}

describe("Teto de pontos em liga doméstica", () => {
  const teams = squad("LCK");

  it("não deixa um time passar de 7 pontos em 8 vitórias seguidas", () => {
    const ledger = winStreak({}, domestic(teams), 8);
    expect(ledger.lol?.["team a"]?.points).toBe(7);
    expect(ledger.domesticCap?.["lck-spring|team a"]).toBe(7);
  });

  it("credita o teto exatamente uma vez por partida repetida", () => {
    const once = creditMatch(
      {},
      domestic(teams),
      { id: "m0", teamAId: "A", teamBId: "B", bye: false },
      "A",
      false,
    );
    const twice = creditMatch(
      once,
      domestic(teams),
      { id: "m0", teamAId: "A", teamBId: "B", bye: false },
      "A",
      false,
    );
    expect(twice.lol?.["team a"]?.points).toBe(1);
  });

  it("tira 1 ponto por derrota em liga doméstica", () => {
    const ledger = winStreak({}, domestic(teams), 3);
    expect(ledger.lol?.["team b"]?.points).toBe(-3);
  });

  it("não aplica teto em torneio internacional", () => {
    const ledger = winStreak({}, major(squad("LCK")), 8);
    // 8 vitórias × (3 pts base × 2.0 de major) = 48, sem corte em 7.
    expect(ledger.lol?.["team a"]?.points).toBe(48);
    expect(ledger.domesticCap).toBeUndefined();
  });
});
