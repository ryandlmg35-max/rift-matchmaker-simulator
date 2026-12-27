import { describe, expect, it } from "vitest";
import { redrawPhaseGroups } from "../lib/lol/promotion";
import type { Phase } from "../lib/lol/types";

function makeSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

describe("redrawPhaseGroups", () => {
  it("sorteia times de forma balanceada entre os grupos, muda a composição e preserva confrontos inter-conferência", () => {
    const teamIds = ["t1", "t2", "t3", "t4", "t5", "t6", "t7", "t8", "t9", "t10"];
    const phase: Phase = {
      id: "phase_conf",
      name: "Fase de Conferências (NFL)",
      kind: "groups",
      config: {
        kind: "groups",
        groupCount: 2,
        doubleRoundRobin: true,
        qualifiersPerGroup: 3,
        bestOf: 3,
      },
      groups: [
        { id: "gA", name: "Grupo A", teamIds: ["t1", "t2", "t3", "t4", "t5"] },
        { id: "gB", name: "Grupo B", teamIds: ["t6", "t7", "t8", "t9", "t10"] },
      ],
      matches: [
        {
          id: "old_played",
          teamAId: "t1",
          teamBId: "t2",
          bestOf: 3,
          scoreA: 2,
          scoreB: 0,
          winnerId: "t1",
          groupId: "gA",
          round: 0,
        },
        {
          id: "old_cross",
          teamAId: "t1",
          teamBId: "t6",
          bestOf: 3,
          winnerId: null,
          groupId: "cross-conference",
          round: 10,
        },
      ],
      seededTeamIds: teamIds,
    };

    const redrawn = redrawPhaseGroups(phase, teamIds, {
      conferencesEnabled: true,
      rng: makeSeededRng(42),
    });

    expect(redrawn.groups).toHaveLength(2);
    expect(redrawn.groups![0].name).toBe("Grupo A");
    expect(redrawn.groups![1].name).toBe("Grupo B");
    expect(redrawn.groups![0].teamIds).toHaveLength(5);
    expect(redrawn.groups![1].teamIds).toHaveLength(5);

    const allPlaced = [...redrawn.groups![0].teamIds, ...redrawn.groups![1].teamIds];
    expect(new Set(allPlaced).size).toBe(10);
    expect([...allPlaced].sort()).toEqual([...teamIds].sort());

    // Deve mudar a composição dos grupos em relação ao split anterior
    const prevA = ["t1", "t2", "t3", "t4", "t5"].join(",");
    const nextA = [...redrawn.groups![0].teamIds].sort().join(",");
    expect(nextA).not.toBe(prevA);

    // Todos os resultados anteriores são descartados e confrontos inter-conferência são regenerados
    expect(redrawn.matches.every((m) => m.winnerId === null)).toBe(true);
    expect(redrawn.matches.some((m) => m.groupId === "cross-conference")).toBe(true);
    expect(redrawn.matches.some((m) => m.groupId === "gA")).toBe(true);
    expect(redrawn.matches.some((m) => m.groupId === "gB")).toBe(true);
  });
});
