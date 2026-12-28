import { describe, expect, it } from "vitest";
import { winProbability } from "../lib/lol/momentum";
import { getOfficialRegionRanking } from "../lib/lol/international";
import { getTeamBaseBudget } from "../lib/lol/transfers";
import { generateAcademyRookie, getResolvedAttrs, playerOverall } from "../lib/lol/players";
import { initControlledClub } from "../lib/lol/club-control";
import type { CareerLedger, Team } from "../lib/lol/types";

function makeTeam(name: string, region: string): Team {
  return {
    id: name.toLowerCase(),
    name,
    tag: name.slice(0, 3).toUpperCase(),
    region,
    color: "#ffffff",
    roster: [],
  };
}

describe("Paridade e justiça total (sem favorecimento oculto)", () => {
  it("winProbability é 50/50 exato entre times idênticos independente de região ou país-sede", () => {
    const p1 = winProbability(undefined, undefined, 50, 50, 75, 75, {
      isIntl: true,
      game: "lol",
      teamA: makeTeam("T1", "LCK"),
      teamB: makeTeam("Space", "CBLOL"),
      hostRegion: "LCK",
    });
    const p2 = winProbability(undefined, undefined, 50, 50, 75, 75, {
      isIntl: true,
      game: "lol",
      teamA: makeTeam("Space", "CBLOL"),
      teamB: makeTeam("T1", "LCK"),
      hostRegion: "CBLOL",
    });
    expect(p1).toBeCloseTo(0.5, 5);
    expect(p2).toBeCloseTo(0.5, 5);
  });

  it("ranking regional não dá vantagem eterna a LCK/LPL sobre CBLOL quando o desempenho é igual", () => {
    const ledgerCblolAhead: CareerLedger = {
      intlHistory: {
        lol: [
          {
            editionKey: "worlds-2026",
            champName: "Worlds",
            season: "2026",
            level: "major",
            at: "2026-11-01",
            regionScores: {
              CBLOL: { wins: 6, losses: 1, played: 7, coefPoints: 24, bestStage: "champion" },
              LCK: { wins: 5, losses: 2, played: 7, coefPoints: 18, bestStage: "runnerup" },
            },
          },
        ],
      },
    };
    const rows = getOfficialRegionRanking(ledgerCblolAhead, "lol");
    expect(rows[0].region).toBe("CBLOL");
    expect(rows[1].region).toBe("LCK");
  });

  it("orçamento base não favorece clubes pelo nome (só por mérito de 3+ títulos no save)", () => {
    const emptyCareer: CareerLedger = { lol: {}, cs2: {} };
    const t1Budget = getTeamBaseBudget(makeTeam("T1", "LCK"), "LCK", false, false, emptyCareer, "lol");
    const newClubBudget = getTeamBaseBudget(makeTeam("Space", "LCK"), "LCK", false, false, emptyCareer, "lol");
    expect(t1Budget).toBe(newClubBudget);

    const dynastyCareer: CareerLedger = {
      lol: {
        space: {
          name: "Space",
          tag: "SP",
          region: "CBLOL",
          points: 100,
          wins: 30,
          losses: 5,
          played: 35,
          titles: 3,
        },
      },
      cs2: {},
    };
    const dynastyBudget = getTeamBaseBudget(makeTeam("Space", "CBLOL"), "CBLOL", false, false, dynastyCareer, "lol");
    const regularBudget = getTeamBaseBudget(makeTeam("OtherClub", "CBLOL"), "CBLOL", false, false, dynastyCareer, "lol");
    expect(dynastyBudget - regularBudget).toBe(500);
  });

  it("novatos da base e intlExperience base não favorecem KR/CN sobre BR", () => {
    const baseAttrs = { mechanics: 75, gameIq: 75, clutch: 75 };
    const krAttrs = getResolvedAttrs(baseAttrs, "SamePlayer", "mid", "KR", 20);
    const brAttrs = getResolvedAttrs(baseAttrs, "SamePlayer", "mid", "BR", 20);
    expect(krAttrs.intlExperience).toBe(brAttrs.intlExperience);

    // Média de 30 novatos gerados em KR vs BR deve ficar na mesma faixa (sem +7 fixo para KR)
    let sumKr = 0;
    let sumBr = 0;
    for (let i = 0; i < 30; i++) {
      sumKr += playerOverall(generateAcademyRookie({ role: "mid", region: "LCK", seedKey: `s${i}` }));
      sumBr += playerOverall(generateAcademyRookie({ role: "mid", region: "CBLOL", seedKey: `s${i}` }));
    }
    expect(Math.abs(sumKr / 30 - sumBr / 30)).toBeLessThan(2.5);
  });

  it("preserva o caixa infinito do clube controlado pelo usuário", () => {
    const club = initControlledClub("lol", makeTeam("Space", "CBLOL"), false, { lol: {}, cs2: {} });
    expect(club.cash).toBe(999999999);
  });
});
