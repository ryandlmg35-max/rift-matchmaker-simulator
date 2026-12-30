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
});
