import { describe, expect, it } from "vitest";
import { getOfficialRegionRanking } from "@/lib/lol/international";
import type { CareerLedger, IntlEditionRecord, IntlRegionPerf } from "@/lib/lol/types";

const poorRun: IntlRegionPerf = { wins: 0, losses: 3, played: 3, coefPoints: -6, bestStage: "groups" };

function edition(index: number, performance: IntlRegionPerf = poorRun): IntlEditionRecord {
  return {
    editionKey: `worlds-${index}`, champName: "Worlds", season: String(2026 + index),
    level: "major", at: `${2026 + index}-11-01`, regionScores: { LCK: performance },
  };
}

function ranking(history: IntlEditionRecord[]) {
  const ledger: CareerLedger = { intlHistory: { lol: history } };
  return getOfficialRegionRanking(ledger, "lol");
}

describe("Estabilidade do ranking regional", () => {
  it("mantém a LCK no Top 2 e com quatro vagas Worlds após uma única campanha ruim", () => {
    const lck = ranking([edition(0)]).find(row => row.region === "LCK");
    expect(lck?.momentumScore).toBe(-2);
    expect(lck?.rank).toBe(2);
    expect(lck?.worldsSlots).toBe(4);
  });

  it("aplica a penalidade de 26 pontos quando há duas campanhas ruins confirmadas", () => {
    const lck = ranking([edition(0), edition(1)]).find(row => row.region === "LCK");
    expect(lck?.momentumScore).toBe(-40);
    expect(lck?.rank).toBe(6);
    expect(lck?.worldsSlots).toBe(2);
  });

  it("usa somente as últimas seis edições na janela de momento", () => {
    const champion: IntlRegionPerf = { wins: 5, losses: 0, played: 5, coefPoints: 20, bestStage: "champion" };
    const history = [edition(0), ...Array.from({ length: 6 }, (_, i) => edition(i + 1, champion))];
    const lck = ranking(history).find(row => row.region === "LCK");
    expect(lck?.recentEditions).toBe(6);
    expect(lck?.momentumScore).toBe(200);
  });

  it("não usa o histórico de LoL no momento regional de CS2", () => {
    const ledger: CareerLedger = { intlHistory: { lol: [edition(0), edition(1)] } };
    const cs2 = getOfficialRegionRanking(ledger, "cs2");
    expect(cs2.map(row => row.region).sort()).toEqual(["ASIA", "CIS", "EU", "NA", "SA"]);
    expect(cs2.map(row => row.momentumScore)).toEqual([0, 0, 0, 0, 0]);
  });
});