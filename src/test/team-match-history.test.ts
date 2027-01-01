import { describe, expect, it } from "vitest";
import { buildTeamCompetitionHistory } from "@/lib/lol/team-match-history";
import type { Championship, Team } from "@/lib/lol/types";

function makeTeam(id: string, name: string, tag: string, region = "CBLOL"): Team {
  return { id, name, tag, region };
}

describe("buildTeamCompetitionHistory", () => {
  it("lista confrontos disputados, agendados e TBD agrupados por competição", () => {
    const faze = makeTeam("faze", "FaZe Brasil", "FAZE");
    const legacy = makeTeam("legacy", "Legacy BR", "LGC");
    const loud = makeTeam("loud", "LOUD", "LLL");
    const mgs = makeTeam("mgs", "Magic Squad", "MGS");

    const cblol: Championship = {
      id: "cblol-1",
      name: "CBLOL",
      season: "2063 - 1",
      game: "lol",
      region: "CBLOL",
      teams: [faze, legacy, loud, mgs],
      phases: [
        {
          id: "p-g",
          name: "Fase de Grupos",
          kind: "groups",
          config: {
            kind: "groups",
            groupCount: 1,
            qualifiersPerGroup: 2,
            bestOf: 3,
            doubleRoundRobin: false,
          },
          groups: [{ id: "ga", name: "Grupo A", teamIds: ["faze", "legacy", "loud", "mgs"] }],
          matches: [
            {
              id: "m1",
              groupId: "ga",
              round: 1,
              slot: 0,
              teamAId: "faze",
              teamBId: "loud",
              scoreA: 2,
              scoreB: 0,
              winnerId: "faze",
              bestOf: 3,
              mvp: { playerName: "Copy", teamId: "faze", role: "adc", kda: "8/1/6", rating: 9.4 },
            },
            {
              id: "m2",
              groupId: "ga",
              round: 2,
              slot: 0,
              teamAId: "legacy",
              teamBId: "faze",
              scoreA: 2,
              scoreB: 1,
              winnerId: "legacy",
              bestOf: 3,
            },
            {
              id: "m3",
              groupId: "ga",
              round: 3,
              slot: 0,
              teamAId: "faze",
              teamBId: "mgs",
              winnerId: null,
              bestOf: 3,
            },
          ],
        },
        {
          id: "p-po",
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
              id: "po1",
              round: 5,
              slot: 0,
              bracketSide: "lower",
              teamAId: "faze",
              teamBId: null,
              winnerId: null,
              bestOf: 5,
            },
          ],
        },
      ],
      splitHistory: [
        {
          splitLabel: "2062 - 2",
          savedAt: "2062-11-01T00:00:00Z",
          records: { "faze brasil": { w: 1, l: 0 } },
          matches: [
            {
              phase: "Grande Final",
              round: 1,
              bestOf: 5,
              teamA: "FaZe Brasil",
              teamB: "LOUD",
              scoreA: 3,
              scoreB: 1,
              winner: "A",
              mvp: "Copy",
            },
          ],
        },
      ],
      updatedAt: Date.now(),
    };

    const groups = buildTeamCompetitionHistory({
      team: faze,
      game: "lol",
      championships: [cblol],
      currentChampionshipId: "cblol-1",
    });

    // 1) Atual (2063 - 1) + 2) Arquivado (2062 - 2)
    expect(groups).toHaveLength(2);

    const cur = groups[0];
    expect(cur.archived).toBe(false);
    expect(cur.wins).toBe(1);
    expect(cur.losses).toBe(1);
    expect(cur.upcoming).toBe(2);
    expect(cur.total).toBe(4);
    expect(cur.winRate).toBe(50);

    expect(cur.matches[0].outcome).toBe("win");
    expect(cur.matches[0].teamScore).toBe(2);
    expect(cur.matches[0].opponentScore).toBe(0);
    expect(cur.matches[0].mvp).toBe("Copy");

    expect(cur.matches[1].outcome).toBe("loss");
    expect(cur.matches[1].opponentName).toBe("Legacy BR");

    expect(cur.matches[2].outcome).toBe("upcoming");
    expect(cur.matches[2].opponentName).toBe("Magic Squad");
    expect(cur.matches[2].isTbdOpponent).toBe(false);

    expect(cur.matches[3].outcome).toBe("upcoming");
    expect(cur.matches[3].isTbdOpponent).toBe(true);

    const arch = groups[1];
    expect(arch.archived).toBe(true);
    expect(arch.splitLabel).toBe("2062 - 2");
    expect(arch.wins).toBe(1);
    expect(arch.losses).toBe(0);
    expect(arch.matches[0].opponentName).toBe("LOUD");
    expect(arch.matches[0].opponentTeam?.tag).toBe("LLL");
  });

  it("isola LoL e CS2 corretamente", () => {
    const team = makeTeam("faze", "FaZe Brasil", "FAZE");
    const lolChamp: Championship = {
      id: "lol-1",
      name: "CBLOL",
      season: "2063 - 1",
      game: "lol",
      teams: [team, makeTeam("loud", "LOUD", "LLL")],
      phases: [
        {
          id: "p1",
          name: "Grupos",
          kind: "groups",
          config: { kind: "groups", groupCount: 1, qualifiersPerGroup: 1, bestOf: 3, doubleRoundRobin: false },
          matches: [
            { id: "m1", round: 1, slot: 0, teamAId: "faze", teamBId: "loud", winnerId: "faze", scoreA: 2, scoreB: 0, bestOf: 3 },
          ],
        },
      ],
    };

    expect(
      buildTeamCompetitionHistory({
        team,
        game: "cs2",
        championships: [lolChamp],
      }),
    ).toHaveLength(0);
  });
});
