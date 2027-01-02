import { describe, expect, it } from "vitest";
import { aggregateBestTeamRanking } from "@/components/lol/ballon-dor-ranking-view";
import type { BallonDorEdition, BallonDorPlayerNominee, BallonDorTeamNominee } from "@/lib/lol/types";

function makeTeamNom(
  teamName: string,
  teamTag: string,
  region: string,
  score: number,
  voteSharePct: number,
  goldenRoad = false,
): BallonDorTeamNominee {
  return {
    teamName,
    teamTag,
    region,
    score,
    voteSharePct,
    rosterIgns: ["Top", "Jg", "Mid", "Adc", "Sup"],
    stats: {
      worldsTitles: score > 90 ? 1 : 0,
      msiTitles: goldenRoad ? 1 : 0,
      intercontinentalTitles: goldenRoad ? 1 : 0,
      minorIntlTitles: 0,
      domesticTitles: 2,
      wins: 40,
      losses: 6,
      winRatePct: 87,
      goldenRoad,
    },
    highlight: "Temporada dominante",
  };
}

const DUMMY_PLAYER: BallonDorPlayerNominee = {
  ign: "Star",
  role: "mid",
  country: "KR",
  teamName: "T1",
  teamTag: "T1",
  region: "LCK",
  overall: 95,
  score: 98,
  voteSharePct: 50,
  stats: {
    worldsTitles: 1,
    msiTitles: 1,
    intercontinentalTitles: 1,
    minorIntlTitles: 0,
    domesticTitles: 2,
    mvps: 5,
    intlMvps: 2,
    playoffMvps: 1,
    wins: 40,
    losses: 6,
  },
  highlight: "MVP",
};

function makeEdition(year: string, bestTeams: BallonDorTeamNominee[]): BallonDorEdition {
  return {
    id: `bd_${year}`,
    year,
    game: "lol",
    hostCity: "São Paulo",
    hostCountry: "BR",
    createdAt: `${year}-12-20T00:00:00.000Z`,
    bestLeague: {
      winner: {
        region: "LCK",
        leagueName: "LCK",
        score: 95,
        voteSharePct: 55,
        stats: { intlTitles: 2, worldsTitle: true, msiTitle: true, intlFinals: 3, intlWinRatePct: 75, activeTeams: 10 },
        highlight: "Topo mundial",
      },
      nominees: [],
    },
    bestTeam: {
      winner: bestTeams[0],
      nominees: bestTeams,
    },
    bestByRole: {
      top: { winner: DUMMY_PLAYER, nominees: [DUMMY_PLAYER] },
      jungle: { winner: DUMMY_PLAYER, nominees: [DUMMY_PLAYER] },
      mid: { winner: DUMMY_PLAYER, nominees: [DUMMY_PLAYER] },
      adc: { winner: DUMMY_PLAYER, nominees: [DUMMY_PLAYER] },
      support: { winner: DUMMY_PLAYER, nominees: [DUMMY_PLAYER] },
    },
    worldBestPlayer: {
      winner: DUMMY_PLAYER,
      nominees: [DUMMY_PLAYER],
    },
  };
}

describe("aggregateBestTeamRanking", () => {
  it("agrega prêmios, 2º, 3º, Top 4, Golden Roads e anos vencidos sem duplicar o vencedor", () => {
    const ed2026 = makeEdition("2026", [
      makeTeamNom("T1", "T1", "LCK", 98, 46, true),
      makeTeamNom("Gen.G", "GEN", "LCK", 89, 28),
      makeTeamNom("LOUD", "LLL", "CBLOL", 82, 16),
      makeTeamNom("Bilibili Gaming", "BLG", "LPL", 75, 10),
    ]);
    const ed2027 = makeEdition("2027", [
      makeTeamNom("LOUD", "LLL", "CBLOL", 96, 44),
      makeTeamNom("T1", "T1", "LCK", 90, 30),
      makeTeamNom("Gen.G", "GEN", "LCK", 81, 16),
      makeTeamNom("G2 Esports", "G2", "LEC", 74, 10),
    ]);

    const ranked = aggregateBestTeamRanking([ed2027, ed2026]);
    expect(ranked.map((t) => t.teamName)).toEqual([
      "T1",
      "LOUD",
      "Gen.G",
      "Bilibili Gaming",
      "G2 Esports",
    ]);

    // T1: 1 título (Golden Road), 1 vice -> #1 no desempate
    expect(ranked[0].trophies).toBe(1);
    expect(ranked[0].secondPlaces).toBe(1);
    expect(ranked[0].goldenRoads).toBe(1);
    expect(ranked[0].yearsWon).toEqual(["2026"]);
    expect(ranked[0].topFourFinishes).toBe(2);

    // LOUD: 1 título, 1 terceiro -> #2
    expect(ranked[1].trophies).toBe(1);
    expect(ranked[1].thirdPlaces).toBe(1);
    expect(ranked[1].yearsWon).toEqual(["2027"]);

    // Gen.G: 0 títulos, 1 vice, 1 terceiro -> #3
    expect(ranked[2].trophies).toBe(0);
    expect(ranked[2].secondPlaces).toBe(1);
    expect(ranked[2].thirdPlaces).toBe(1);
  });
});
