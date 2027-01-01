import { describe, expect, it } from "vitest";
import {
  buildTeamChampionshipPerformances,
  summarizeTeamChampionships,
} from "@/lib/lol/team-championship-history";
import type { CareerLedger, Championship, Team } from "@/lib/lol/types";

function makeTeam(id: string, name: string, tag: string): Team {
  return { id, name, tag, region: "CBLOL" };
}

describe("buildTeamChampionshipPerformances", () => {
  it("calcula colocação, vitórias, derrotas e saldo a partir de um campeonato com playoffs", () => {
    const t1 = makeTeam("t1", "LOUD", "LLL");
    const t2 = makeTeam("t2", "PaiN Gaming", "PNG");
    const t3 = makeTeam("t3", "FURIA", "FUR");
    const t4 = makeTeam("t4", "RED Canids", "RED");

    const champ: Championship = {
      id: "cblol-1",
      name: "CBLOL",
      season: "2063 - 1",
      game: "lol",
      region: "CBLOL",
      teams: [t1, t2, t3, t4],
      phases: [
        {
          id: "p-playoffs",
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
              id: "m1",
              round: 0,
              slot: 0,
              teamAId: "t1",
              teamBId: "t3",
              scoreA: 3,
              scoreB: 1,
              winnerId: "t1",
              bestOf: 5,
            },
            {
              id: "m2",
              round: 0,
              slot: 1,
              teamAId: "t2",
              teamBId: "t4",
              scoreA: 3,
              scoreB: 0,
              winnerId: "t2",
              bestOf: 5,
            },
            {
              id: "m3",
              round: 1,
              slot: 0,
              teamAId: "t1",
              teamBId: "t2",
              scoreA: 3,
              scoreB: 2,
              winnerId: "t1",
              bestOf: 5,
            },
          ],
        },
      ],
      updatedAt: Date.now(),
    };

    const loudEntries = buildTeamChampionshipPerformances({
      team: t1,
      game: "lol",
      championships: [champ],
    });
    expect(loudEntries).toHaveLength(1);
    expect(loudEntries[0].position).toBe(1);
    expect(loudEntries[0].positionLabel).toBe("1º");
    expect(loudEntries[0].status).toBe("champion");
    expect(loudEntries[0].wins).toBe(2);
    expect(loudEntries[0].losses).toBe(0);
    expect(loudEntries[0].winRate).toBe(100);
    expect(loudEntries[0].totalTeams).toBe(4);

    const furiaEntries = buildTeamChampionshipPerformances({
      team: t3,
      game: "lol",
      championships: [champ],
    });
    expect(furiaEntries).toHaveLength(1);
    expect(furiaEntries[0].positionLabel).toBe("3º–4º");
    expect(furiaEntries[0].wins).toBe(0);
    expect(furiaEntries[0].losses).toBe(1);
  });

  it("lê splitHistory salvo (com colocação exata e legado sem pos) e não duplica títulos", () => {
    const team = makeTeam("t1", "Red Bull Racing BR", "RBR");
    const champ: Championship = {
      id: "cblol-1",
      name: "CBLOL",
      season: "2063 - 2",
      game: "lol",
      region: "CBLOL",
      teams: [team],
      phases: [],
      history: [
        {
          id: "h1",
          teamName: "Red Bull Racing BR",
          teamTag: "RBR",
          splitLabel: "2062 - 2",
          savedAt: "2062-11-01T00:00:00.000Z",
        },
      ],
      splitHistory: [
        {
          splitLabel: "2063 - 1",
          savedAt: "2063-06-01T00:00:00.000Z",
          records: {
            "red bull racing br": {
              w: 11,
              l: 5,
              pos: 3,
              posRange: "3º–4º",
              stage: "Semifinal",
              total: 10,
              gameDiff: 6,
            },
          },
        },
        {
          splitLabel: "2062 - 2",
          savedAt: "2062-11-01T00:00:00.000Z",
          records: {
            "red bull racing br": { w: 12, l: 4 },
            loud: { w: 13, l: 3 },
          },
        },
      ],
    };

    const career: CareerLedger = {
      titles: [
        {
          champName: "CBLOL",
          label: "2062 - 2",
          teamName: "Red Bull Racing BR",
          teamTag: "RBR",
          at: "2062-11-01T00:00:00.000Z",
          game: "lol",
        },
        {
          champName: "Worlds",
          label: "2061",
          teamName: "Red Bull Racing BR",
          teamTag: "RBR",
          at: "2061-11-15T00:00:00.000Z",
          game: "lol",
        },
      ],
    };

    const entries = buildTeamChampionshipPerformances({
      team,
      game: "lol",
      championships: [champ],
      career,
    });

    // 2063 - 1 (splitHistory com pos), 2062 - 2 (deduplicado com history/career.titles!), Worlds 2061 (title)
    expect(entries).toHaveLength(3);
    expect(entries[0].splitLabel).toBe("2063 - 1");
    expect(entries[0].positionLabel).toBe("3º–4º");
    expect(entries[0].wins).toBe(11);
    expect(entries[0].losses).toBe(5);
    expect(entries[0].stageDetail).toBe("Semifinal");

    expect(entries[1].splitLabel).toBe("2062 - 2");
    expect(entries[1].position).toBe(1); // Promovido pelo c.history mesmo tendo menos vitórias brutas
    expect(entries[1].status).toBe("champion");
    expect(entries[1].wins).toBe(12);
    expect(entries[1].losses).toBe(4);

    expect(entries[2].champName).toMatch(/Worlds/i);
    expect(entries[2].isInternational).toBe(true);
    expect(entries[2].wins).toBeNull();

    const summary = summarizeTeamChampionships(entries);
    expect(summary.played).toBe(3);
    expect(summary.titles).toBe(2);
    expect(summary.totalWins).toBe(23);
    expect(summary.totalLosses).toBe(9);
    expect(summary.winRate).toBe(72);
    expect(summary.bestPositionLabel).toBe("1º");
  });

  it("isola LoL e CS2 corretamente", () => {
    const team = makeTeam("t1", "FURIA", "FUR");
    const lolChamp: Championship = {
      id: "lol-1",
      name: "CBLOL",
      season: "2027 - 1",
      game: "lol",
      teams: [team],
      phases: [],
      splitHistory: [
        { splitLabel: "2026 - 2", savedAt: "2026-10-01T00:00:00Z", records: { furia: { w: 10, l: 2 } } },
      ],
    };
    const csEntries = buildTeamChampionshipPerformances({
      team,
      game: "cs2",
      championships: [lolChamp],
    });
    expect(csEntries).toHaveLength(0);
  });
});
