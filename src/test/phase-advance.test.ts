import { describe, expect, it } from "vitest";
import { planPhaseAdvance } from "@/lib/lol/advance";
import type { Phase } from "@/lib/lol/types";

const target: Phase = { id: "playoffs", name: "Playoffs", kind: "bracket", matches: [],
  config: { kind: "bracket", type: "single", slots: 2, defaultBestOf: 5, finalBestOf: 5, bracketReset: false } };
const matches = [
  { id: "ab", teamAId: "A", teamBId: "B", winnerId: "A", bestOf: 1 as const, groupId: "g" },
  { id: "cd", teamAId: "C", teamBId: "D", winnerId: "C", bestOf: 1 as const, groupId: "g" },
];
const divisionTeamIds = new Set(["A", "B", "C", "D", "eliminated-playin", "direct"]);
const swiss: Phase = { id: "swiss", name: "Fase Suíça", kind: "swiss", matches,
  config: { kind: "swiss", winsToAdvance: 1, lossesToEliminate: 1, defaultBestOf: 1 } };

describe("classificação entre fases", () => {
  it("descarta times antigos presentes na chave ao puxar da Suíça", () => {
    const staleTarget: Phase = { ...target, seededTeamIds: ["eliminated-playin", "direct"],
      matches: [{ id: "old", teamAId: "eliminated-playin", teamBId: "direct", winnerId: null, bestOf: 5 }] };
    expect(planPhaseAdvance({ previous: swiss, target: staleTarget, divisionTeamIds })?.teamIds).toEqual(["A", "C"]);
  });
  it("mantém apenas os diretos explicitamente configurados após a Suíça", () => {
    expect(planPhaseAdvance({ previous: swiss, target: { ...target, directTeamIds: ["direct"] }, divisionTeamIds })?.teamIds).toEqual(["direct", "A", "C"]);
  });
  it("não recupera eliminados do Play-In após a Suíça", () => {
    expect(planPhaseAdvance({ previous: swiss, target, divisionTeamIds })?.teamIds).toEqual(["A", "C"]);
  });
  it("não recupera eliminados de outras fases após os grupos", () => {
    const previous: Phase = { ...swiss, kind: "groups", name: "Grupos", groups: [{ id: "g", name: "G", teamIds: ["A", "C", "B", "D"] }],
      config: { kind: "groups", groupCount: 1, doubleRoundRobin: false, bestOf: 1, qualifiersPerGroup: 2 } };
    expect(planPhaseAdvance({ previous, target, divisionTeamIds })?.teamIds).toEqual(["A", "C"]);
  });
  it("preserva os cabeças de chave aguardando classificados do Play-In", () => {
    const previous: Phase = { ...swiss, name: "Play-In", internationalPlayIn: true, advanceCount: 2 };
    expect(planPhaseAdvance({ previous, target, divisionTeamIds })?.teamIds).toEqual(["eliminated-playin", "direct", "A", "C"]);
  });
});