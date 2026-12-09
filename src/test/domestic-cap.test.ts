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

describe("Power Ranking dinâmico (local 1x vs internacional 3x)", () => {
  const teams = squad("LCK");

  it("pontua vitórias em liga local com peso 1x (+4 por vitória em grupos)", () => {
    const ledger = winStreak({}, domestic(teams), 4);
    expect(ledger.lol?.["team a"]?.points).toBe(16);
  });

  it("credita exatamente uma vez por partida repetida", () => {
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
    expect(twice.lol?.["team a"]?.points).toBe(4);
  });

  it("desconta pontos em derrotas em liga local com piso em 0", () => {
    const start: CareerLedger = {
      lol: {
        "team b": {
          name: "Team B",
          points: 10,
          wins: 0,
          losses: 0,
          played: 0,
          titles: 0,
        },
      },
    };
    const afterOne = creditMatch(
      start,
      domestic(teams),
      { id: "m0", teamAId: "A", teamBId: "B", bye: false },
      "A",
      false,
    );
    expect(afterOne.lol?.["team b"]?.points).toBe(6);
    const afterMany = winStreak(afterOne, domestic(teams), 4);
    expect(afterMany.lol?.["team b"]?.points).toBe(0);
  });

  it("dá peso exatamente 3x maior em torneios internacionais (+12 por vitória em grupos)", () => {
    const ledger = winStreak({}, major(squad("LCK")), 4);
    // 4 vitórias × 12 pts = 48 (3x os 16 pts de 4 vitórias locais)
    expect(ledger.lol?.["team a"]?.points).toBe(48);
  });
});
