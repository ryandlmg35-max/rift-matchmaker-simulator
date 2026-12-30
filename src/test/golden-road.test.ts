import { describe, expect, it } from "vitest";
import { computeGoldenRoads } from "../lib/lol/golden-road";
import type { Championship, Team } from "../lib/lol/types";

function team(id: string, name: string, region = "CBLOL"): Team {
  return { id, name, tag: name.slice(0, 3).toUpperCase(), region, game: "lol" };
}

function makeLeagueWithHistory(
  id: string,
  name: string,
  region: string,
  history: Array<{ teamName: string; splitLabel: string }>,
): Championship {
  return {
    id,
    name,
    game: "lol",
    region,
    season: "2062 - 2",
    teams: [],
    phases: [],
    history: history.map((h, i) => ({
      id: `${id}-h${i}`,
      teamName: h.teamName,
      teamTag: h.teamName.slice(0, 3).toUpperCase(),
      splitLabel: h.splitLabel,
      savedAt: "2062-12-01T00:00:00.000Z",
    })),
  };
}

describe("computeGoldenRoads — requisitos estritos da corrida", () => {
  it("remove da corrida quem ganhou os 2 splits mas NÃO ganhou o MSI já decidido", () => {
    const champs: Championship[] = [
      makeLeagueWithHistory("lpl", "LPL", "LPL", [
        { teamName: "Anyone's Legend", splitLabel: "2062 - 1" },
        { teamName: "Anyone's Legend", splitLabel: "2062 - 2" },
      ]),
      makeLeagueWithHistory("lec", "LEC", "LEC", [
        { teamName: "Karmine Corp", splitLabel: "2062 - 1" },
        { teamName: "Karmine Corp", splitLabel: "2062 - 2" },
      ]),
      makeLeagueWithHistory("lcs", "LCS", "LCS", [
        { teamName: "Team Liquid", splitLabel: "2062 - 1" },
        { teamName: "Team Liquid", splitLabel: "2062 - 2" },
      ]),
      makeLeagueWithHistory("lck", "LCK", "LCK", [
        { teamName: "Gen.G", splitLabel: "2062 - 1" },
        { teamName: "Gen.G", splitLabel: "2062 - 2" },
      ]),
      {
        id: "msi",
        name: "Mid-Season Invitational (MSI)",
        game: "lol",
        region: "Internacional",
        season: "2062",
        isInternational: true,
        internationalLevel: "major",
        teams: [],
        phases: [],
        history: [
          {
            id: "msi-2062",
            teamName: "Gen.G",
            teamTag: "GEN",
            splitLabel: "2062",
            savedAt: "2062-07-15T00:00:00.000Z",
          },
        ],
      },
    ];

    const res = computeGoldenRoads(champs, "lol");
    expect(res.activeChasers.map((c) => c.teamName)).toEqual(["Gen.G"]);
    expect(res.activeChasers[0].legsCount).toBe(3);
    expect(res.activeChasers[0].alive).toBe(true);

    // Os times que ganharam só os 2 splits sem MSI ficam marcados como eliminados
    expect(res.trackerByTeamYear.get("anyone's legend|2062")?.alive).toBe(false);
    expect(res.trackerByTeamYear.get("karmine corp|2062")?.alive).toBe(false);
    expect(res.trackerByTeamYear.get("team liquid|2062")?.alive).toBe(false);
  });

  it("remove da corrida quem tem 2 splits sem MSI quando o Worlds do ano já começou", () => {
    const tA = team("a", "Anyone's Legend", "LPL");
    const tB = team("b", "Karmine Corp", "LEC");
    const champs: Championship[] = [
      makeLeagueWithHistory("lpl", "LPL", "LPL", [
        { teamName: "Anyone's Legend", splitLabel: "2062 - 1" },
        { teamName: "Anyone's Legend", splitLabel: "2062 - 2" },
      ]),
      {
        id: "worlds",
        name: "Worlds 2062",
        game: "lol",
        region: "Internacional",
        season: "2062",
        isInternational: true,
        internationalLevel: "major",
        teams: [tA, tB],
        phases: [
          {
            id: "p1",
            name: "Fase Suíça",
            kind: "swiss",
            config: { kind: "swiss", winsToAdvance: 3, lossesToEliminate: 3, defaultBestOf: 1 },
            matches: [
              { id: "m1", teamAId: "a", teamBId: "b", winnerId: "a", scoreA: 1, scoreB: 0, bestOf: 1 },
            ],
          },
        ],
      },
    ];

    const res = computeGoldenRoads(champs, "lol");
    expect(res.activeChasers).toEqual([]);
    expect(res.trackerByTeamYear.get("anyone's legend|2062")?.alive).toBe(false);
  });

  it("remove quem venceu o MSI mas perdeu 1 dos 2 splits locais da própria liga", () => {
    const champs: Championship[] = [
      makeLeagueWithHistory("lck", "LCK", "LCK", [
        { teamName: "T1", splitLabel: "2062 - 1" },
        { teamName: "Gen.G", splitLabel: "2062 - 2" },
      ]),
      {
        id: "msi",
        name: "MSI",
        game: "lol",
        region: "Internacional",
        season: "2062",
        isInternational: true,
        internationalLevel: "major",
        teams: [],
        phases: [],
        history: [
          {
            id: "msi-2062",
            teamName: "T1",
            teamTag: "T1",
            splitLabel: "2062",
            savedAt: "2062-07-15T00:00:00.000Z",
          },
        ],
      },
    ];

    const res = computeGoldenRoads(champs, "lol");
    expect(res.activeChasers).toEqual([]);
    expect(res.trackerByTeamYear.get("t1|2062")?.alive).toBe(false);
  });

  it("ignora Demacia Cup ao contar splits locais e mantém elegíveis S1+S2 quando MSI ainda não aconteceu", () => {
    const champs: Championship[] = [
      makeLeagueWithHistory("cblol", "CBLOL", "CBLOL", [
        { teamName: "LOUD", splitLabel: "2062 - 1" },
        { teamName: "LOUD", splitLabel: "2062 - 2" },
      ]),
      makeLeagueWithHistory("demacia", "Demacia Cup 2062", "Internacional", [
        { teamName: "paiN Gaming", splitLabel: "2062" },
      ]),
    ];

    const res = computeGoldenRoads(champs, "lol");
    expect(res.activeChasers.map((c) => c.teamName)).toEqual(["LOUD"]);
    expect(res.trackerByTeamYear.get("pain gaming|2062")).toBeUndefined();
  });
});
