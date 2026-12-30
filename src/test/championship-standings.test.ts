import { describe, expect, it } from "vitest";
import { computeChampionshipRanking } from "../lib/lol/championship-standings";
import type { Phase, Team } from "../lib/lol/types";

function makeTeams(count: number): Team[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `t${i + 1}`,
    name: `Time ${i + 1}`,
    tag: `T${i + 1}`,
    region: "BR",
    color: "#ffffff",
  }));
}

describe("computeChampionshipRanking", () => {
  it("ordena do pior eliminado até o campeão em mata-mata simples", () => {
    const teams = makeTeams(4);
    const phases: Phase[] = [
      {
        id: "p1",
        name: "Playoffs",
        kind: "bracket",
        config: {
          kind: "bracket",
          slots: 4,
          type: "single",
          defaultBestOf: 5,
          finalBestOf: 5,
          bracketReset: false,
        },
        matches: [
          {
            id: "sf1",
            teamAId: "t1",
            teamBId: "t4",
            winnerId: "t1",
            scoreA: 3,
            scoreB: 0,
            bestOf: 5,
            round: 0,
            slot: 0,
            nextMatchId: "gf",
            roundName: "Semifinal",
          },
          {
            id: "sf2",
            teamAId: "t2",
            teamBId: "t3",
            winnerId: "t2",
            scoreA: 3,
            scoreB: 2,
            bestOf: 5,
            round: 0,
            slot: 1,
            nextMatchId: "gf",
            roundName: "Semifinal",
          },
          {
            id: "gf",
            teamAId: "t1",
            teamBId: "t2",
            winnerId: "t1",
            scoreA: 3,
            scoreB: 1,
            bestOf: 5,
            round: 1,
            slot: 0,
            nextMatchId: null,
            roundName: "Grande Final",
          },
        ],
      },
    ];

    const ranked = computeChampionshipRanking(teams, phases);
    expect(ranked.map((r) => [r.position, r.team.id, r.status])).toEqual([
      [4, "t4", "eliminated"],
      [3, "t3", "eliminated"],
      [2, "t2", "runnerUp"],
      [1, "t1", "champion"],
    ]);
    expect(ranked[0].positionRange).toBe("3º–4º");
    expect(ranked[1].positionRange).toBe("3º–4º");
    expect(ranked[3].stageDetail).toBe("Campeão");
  });

  it("mantém time da Upper que caiu pra Lower como vivo e elimina apenas quem cai na Lower", () => {
    const teams = makeTeams(4);
    const phases: Phase[] = [
      {
        id: "p1",
        name: "Playoffs",
        kind: "bracket",
        config: {
          kind: "bracket",
          slots: 4,
          type: "double",
          defaultBestOf: 5,
          finalBestOf: 5,
          bracketReset: false,
        },
        matches: [
          {
            id: "ub1",
            teamAId: "t1",
            teamBId: "t4",
            winnerId: "t1",
            scoreA: 3,
            scoreB: 0,
            bestOf: 5,
            round: 0,
            slot: 0,
            bracketSide: "upper",
            nextMatchId: "ubf",
            loserNextMatchId: "lb1",
          },
          {
            id: "ub2",
            teamAId: "t2",
            teamBId: "t3",
            winnerId: "t2",
            scoreA: 3,
            scoreB: 1,
            bestOf: 5,
            round: 0,
            slot: 1,
            bracketSide: "upper",
            nextMatchId: "ubf",
            loserNextMatchId: "lb1",
          },
          {
            id: "ubf",
            teamAId: "t1",
            teamBId: "t2",
            winnerId: null,
            bestOf: 5,
            round: 1,
            slot: 0,
            bracketSide: "upper",
            nextMatchId: "gf",
            loserNextMatchId: "lbf",
          },
          {
            id: "lb1",
            teamAId: "t4",
            teamBId: "t3",
            winnerId: "t3",
            scoreA: 1,
            scoreB: 3,
            bestOf: 5,
            round: 0,
            slot: 0,
            bracketSide: "lower",
            nextMatchId: "lbf",
          },
          {
            id: "lbf",
            teamAId: "t3",
            teamBId: null,
            winnerId: null,
            bestOf: 5,
            round: 1,
            slot: 0,
            bracketSide: "lower",
            nextMatchId: "gf",
          },
          {
            id: "gf",
            teamAId: null,
            teamBId: null,
            winnerId: null,
            bestOf: 5,
            round: 2,
            slot: 0,
            bracketSide: "grand",
            nextMatchId: null,
          },
        ],
      },
    ];

    const ranked = computeChampionshipRanking(teams, phases);
    expect(ranked[0]).toMatchObject({
      position: 4,
      status: "eliminated",
      team: expect.objectContaining({ id: "t4" }),
    });
    expect(ranked.slice(1).every((r) => r.status === "alive")).toBe(true);
    expect(ranked[1].positionRange).toBe("Top 3");
  });

  it("elimina times 0-3 e 1-3 no Suíço e preserva times diretos da fase seguinte vivos", () => {
    const teams = makeTeams(5);
    const phases: Phase[] = [
      {
        id: "swiss",
        name: "Fase Suíça",
        kind: "swiss",
        config: {
          kind: "swiss",
          winsToAdvance: 3,
          lossesToEliminate: 3,
          defaultBestOf: 1,
        },
        seededTeamIds: ["t1", "t2", "t3", "t4"],
        matches: [
          // t4 perde 3 (0-3), t3 ganha 1 e perde 3 (1-3), t1 ganha 3 (3-0), t2 ganha 2 e perde 1 (2-1)
          { id: "m1", teamAId: "t1", teamBId: "t4", winnerId: "t1", scoreA: 1, scoreB: 0, bestOf: 1 },
          { id: "m2", teamAId: "t2", teamBId: "t4", winnerId: "t2", scoreA: 1, scoreB: 0, bestOf: 1 },
          { id: "m3", teamAId: "t3", teamBId: "t4", winnerId: "t3", scoreA: 1, scoreB: 0, bestOf: 1 },
          { id: "m4", teamAId: "t1", teamBId: "t3", winnerId: "t1", scoreA: 1, scoreB: 0, bestOf: 1 },
          { id: "m5", teamAId: "t2", teamBId: "t3", winnerId: "t2", scoreA: 1, scoreB: 0, bestOf: 1 },
          { id: "m6", teamAId: "t1", teamBId: "t2", winnerId: "t1", scoreA: 1, scoreB: 0, bestOf: 1 },
          { id: "m7", teamAId: "t1", teamBId: "t3", winnerId: "t1", scoreA: 1, scoreB: 0, bestOf: 1 },
        ],
      },
      {
        id: "playoffs",
        name: "Playoffs",
        kind: "bracket",
        directTeamIds: ["t5"],
        config: {
          kind: "bracket",
          slots: 4,
          type: "single",
          defaultBestOf: 5,
          finalBestOf: 5,
          bracketReset: false,
        },
        matches: [],
      },
    ];

    const ranked = computeChampionshipRanking(teams, phases);
    expect(ranked[0]).toMatchObject({
      position: 5,
      status: "eliminated",
      stageDetail: "0V-3D",
      team: expect.objectContaining({ id: "t4" }),
    });
    expect(ranked[1]).toMatchObject({
      position: 4,
      status: "eliminated",
      stageDetail: "1V-3D",
      team: expect.objectContaining({ id: "t3" }),
    });
    // t5 (directTeamIds esperando nos playoffs), t2 (2-1) e t1 (3-0) seguem vivos
    expect(ranked.slice(2).every((r) => r.status === "alive")).toBe(true);
  });

  it("marca lanternas da fase de grupos como eliminados matematicamente antes mesmo do grupo/fase acabar", () => {
    // 2 grupos de 4 (Top 2 de cada grupo avançam aos playoffs):
    // Grupo A após Rodada 2 (falta Rodada 3): t1 2-0, t2 2-0, t3 0-2, t4 0-2 -> t3 e t4 já estão eliminados matematicamente!
    // Grupo B ainda 0 jogos disputados -> todos vivos.
    const teams = makeTeams(8);
    const phases: Phase[] = [
      {
        id: "groups",
        name: "Fase de Grupos",
        kind: "groups",
        config: {
          kind: "groups",
          groupCount: 2,
          qualifiersPerGroup: 2,
          bestOf: 3,
          doubleRoundRobin: false,
        },
        groups: [
          { id: "ga", name: "Grupo A", teamIds: ["t1", "t2", "t3", "t4"] },
          { id: "gb", name: "Grupo B", teamIds: ["t5", "t6", "t7", "t8"] },
        ],
        matches: [
          // Grupo A - R1 & R2 concluídas: t1 e t2 venceram t3 e t4
          { id: "ga-1", groupId: "ga", teamAId: "t1", teamBId: "t3", winnerId: "t1", scoreA: 2, scoreB: 0, bestOf: 3 },
          { id: "ga-2", groupId: "ga", teamAId: "t2", teamBId: "t4", winnerId: "t2", scoreA: 2, scoreB: 0, bestOf: 3 },
          { id: "ga-3", groupId: "ga", teamAId: "t1", teamBId: "t4", winnerId: "t1", scoreA: 2, scoreB: 0, bestOf: 3 },
          { id: "ga-4", groupId: "ga", teamAId: "t2", teamBId: "t3", winnerId: "t2", scoreA: 2, scoreB: 1, bestOf: 3 },
          // Grupo A - R3 ainda em aberto!
          { id: "ga-5", groupId: "ga", teamAId: "t1", teamBId: "t2", winnerId: null, bestOf: 3 },
          { id: "ga-6", groupId: "ga", teamAId: "t3", teamBId: "t4", winnerId: null, bestOf: 3 },
          // Grupo B - todo em aberto
          { id: "gb-1", groupId: "gb", teamAId: "t5", teamBId: "t6", winnerId: null, bestOf: 3 },
          { id: "gb-2", groupId: "gb", teamAId: "t7", teamBId: "t8", winnerId: null, bestOf: 3 },
          { id: "gb-3", groupId: "gb", teamAId: "t5", teamBId: "t7", winnerId: null, bestOf: 3 },
          { id: "gb-4", groupId: "gb", teamAId: "t6", teamBId: "t8", winnerId: null, bestOf: 3 },
          { id: "gb-5", groupId: "gb", teamAId: "t5", teamBId: "t8", winnerId: null, bestOf: 3 },
          { id: "gb-6", groupId: "gb", teamAId: "t6", teamBId: "t7", winnerId: null, bestOf: 3 },
        ],
      },
      {
        id: "playoffs",
        name: "Playoffs",
        kind: "bracket",
        config: {
          kind: "bracket",
          slots: 4,
          type: "single",
          defaultBestOf: 5,
          finalBestOf: 5,
          bracketReset: false,
        },
        matches: [],
      },
    ];

    const ranked = computeChampionshipRanking(teams, phases);
    const byId = new Map(ranked.map((r) => [r.team.id, r]));

    expect(byId.get("t3")?.status).toBe("eliminated");
    expect(byId.get("t4")?.status).toBe("eliminated");
    expect(byId.get("t1")?.status).toBe("alive");
    expect(byId.get("t1")?.stageDetail).toContain("classificado");
    expect(byId.get("t2")?.status).toBe("alive");
    expect(byId.get("t2")?.stageDetail).toContain("classificado");
    // Grupo B segue todo vivo
    for (const id of ["t5", "t6", "t7", "t8"]) {
      expect(byId.get(id)?.status).toBe("alive");
    }
  });

  it("detecta eliminação matemática por confronto direto obrigatório entre rivais (2-0, 1-1, 1-1, 0-2)", () => {
    const teams = makeTeams(4);
    const phases: Phase[] = [
      {
        id: "groups",
        name: "Fase de Grupos",
        kind: "groups",
        config: {
          kind: "groups",
          groupCount: 1,
          qualifiersPerGroup: 2,
          bestOf: 3,
          doubleRoundRobin: false,
        },
        groups: [{ id: "ga", name: "Grupo A", teamIds: ["t1", "t2", "t3", "t4"] }],
        matches: [
          // R1 & R2: t1 2-0, t2 1-1, t3 1-1, t4 0-2
          { id: "m1", groupId: "ga", teamAId: "t1", teamBId: "t2", winnerId: "t1", scoreA: 2, scoreB: 0, bestOf: 3 },
          { id: "m2", groupId: "ga", teamAId: "t3", teamBId: "t4", winnerId: "t3", scoreA: 2, scoreB: 0, bestOf: 3 },
          { id: "m3", groupId: "ga", teamAId: "t1", teamBId: "t3", winnerId: "t1", scoreA: 2, scoreB: 0, bestOf: 3 },
          { id: "m4", groupId: "ga", teamAId: "t2", teamBId: "t4", winnerId: "t2", scoreA: 2, scoreB: 0, bestOf: 3 },
          // R3 em aberto: t2 (1-1) vs t3 (1-1) garante que um deles vai a 2-1, eliminando t4 (máx 1-2)!
          { id: "m5", groupId: "ga", teamAId: "t1", teamBId: "t4", winnerId: null, bestOf: 3 },
          { id: "m6", groupId: "ga", teamAId: "t2", teamBId: "t3", winnerId: null, bestOf: 3 },
        ],
      },
      {
        id: "playoffs",
        name: "Playoffs",
        kind: "bracket",
        config: {
          kind: "bracket",
          slots: 2,
          type: "single",
          defaultBestOf: 5,
          finalBestOf: 5,
          bracketReset: false,
        },
        matches: [],
      },
    ];

    const ranked = computeChampionshipRanking(teams, phases);
    const byId = new Map(ranked.map((r) => [r.team.id, r]));
    expect(byId.get("t4")?.status).toBe("eliminated");
    expect(byId.get("t1")?.status).toBe("alive");
    expect(byId.get("t2")?.status).toBe("alive");
    expect(byId.get("t3")?.status).toBe("alive");
  });
});
