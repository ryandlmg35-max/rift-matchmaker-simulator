import { describe, expect, it } from "vitest";
import {
  canonicalLeagueCode,
  isImportInRegion,
  normalizeLeaguePrestige,
  startNegotiation,
  submitOffer,
  toNegotiationClubFromSim,
  toNegotiationPlayerFromSim,
} from "@/lib/lol/negotiation-engine";
import type { CareerLedger, Player, PlayerRole, Team } from "@/lib/lol/types";

function makePlayer(id: string, ign: string, role: PlayerRole, ovr = 85, sub = false): Player {
  return {
    id,
    ign,
    real: ign,
    role,
    country: "CN",
    age: 22,
    sub,
    salary: 220,
    contractSplits: 2,
    attrs: {
      mechanics: ovr,
      gameIq: ovr,
      clutch: ovr,
    },
  };
}

function makeDominantCblolCareer(): CareerLedger {
  return {
    lol: {
      space: {
        name: "Space",
        tag: "SP",
        region: "CBLOL",
        points: 1800,
        rating: 96,
        titles: 8,
        played: 120,
        wins: 108,
        losses: 12,
      },
      "bilibili gaming": {
        name: "Bilibili Gaming",
        tag: "BLG",
        region: "LPL",
        points: 900,
        rating: 84,
        titles: 2,
        played: 90,
        wins: 62,
        losses: 28,
      },
    },
    international: {
      lol: {
        CBLOL: { name: "CBLOL", points: 920, wins: 54, losses: 10, played: 64, titles: 4 },
        LCK: { name: "LCK", points: 540, wins: 34, losses: 18, played: 52, titles: 1 },
        LPL: { name: "LPL", points: 410, wins: 25, losses: 20, played: 45, titles: 0 },
        LEC: { name: "LEC", points: 240, wins: 15, losses: 22, played: 37, titles: 0 },
        LCS: { name: "LCS", points: 160, wins: 10, losses: 24, played: 34, titles: 0 },
        LCP: { name: "LCP", points: 90, wins: 6, losses: 24, played: 30, titles: 0 },
      },
    },
    intlHistory: {
      lol: [
        {
          editionKey: "msi-2027",
          champName: "MSI 2027",
          season: "2027",
          level: "major",
          at: "2027-05-20T00:00:00.000Z",
          regionScores: {
            CBLOL: { coefPoints: 48, wins: 14, losses: 2, played: 16, bestStage: "champion" },
            LCK: { coefPoints: 30, wins: 10, losses: 5, played: 15, bestStage: "runnerup" },
            LPL: { coefPoints: 16, wins: 6, losses: 6, played: 12, bestStage: "playoffs" },
          },
        },
        {
          editionKey: "worlds-2027",
          champName: "Worlds 2027",
          season: "2027",
          level: "major",
          at: "2027-11-10T00:00:00.000Z",
          regionScores: {
            CBLOL: { coefPoints: 58, wins: 16, losses: 2, played: 18, bestStage: "champion" },
            LCK: { coefPoints: 34, wins: 11, losses: 5, played: 16, bestStage: "runnerup" },
            LPL: { coefPoints: 14, wins: 5, losses: 6, played: 11, bestStage: "playoffs" },
          },
        },
        {
          editionKey: "worlds-2028",
          champName: "Worlds 2028",
          season: "2028",
          level: "major",
          at: "2028-11-10T00:00:00.000Z",
          regionScores: {
            CBLOL: { coefPoints: 62, wins: 17, losses: 1, played: 18, bestStage: "champion" },
            LCK: { coefPoints: 32, wins: 10, losses: 5, played: 15, bestStage: "runnerup" },
            LPL: { coefPoints: 12, wins: 4, losses: 6, played: 10, bestStage: "playoffs" },
          },
        },
      ],
    },
    titles: [
      {
        game: "lol",
        teamName: "Space",
        teamTag: "SP",
        champName: "Worlds 2027",
        label: "2027",
        at: "2027-11-10T00:00:00.000Z",
      },
      {
        game: "lol",
        teamName: "Space",
        teamTag: "SP",
        champName: "MSI 2027",
        label: "2027",
        at: "2027-05-20T00:00:00.000Z",
      },
      {
        game: "lol",
        teamName: "Space",
        teamTag: "SP",
        champName: "Worlds 2028",
        label: "2028",
        at: "2028-11-10T00:00:00.000Z",
      },
    ],
  };
}

describe("Dynamic live league prestige in negotiations", () => {
  it("normalizes BR to CBLOL for region labels and import detection", () => {
    expect(canonicalLeagueCode("BR")).toBe("CBLOL");
    expect(canonicalLeagueCode("Brasil")).toBe("CBLOL");
    expect(isImportInRegion("BR", "BR")).toBe(false);
    expect(isImportInRegion("KR", "BR")).toBe(true);
  });

  it("gives top-1 CBLOL higher live prestige than #3 LPL and positive negotiation feedback", () => {
    const career = makeDominantCblolCareer();
    const cblolPrestige = normalizeLeaguePrestige("BR", false, career, "lol");
    const lplPrestige = normalizeLeaguePrestige("LPL", false, career, "lol");

    expect(cblolPrestige).toBeGreaterThanOrEqual(97);
    expect(cblolPrestige).toBeGreaterThan(lplPrestige);

    const targetPlayer = makePlayer("p-jejky", "Jejky", "mid", 86, false);
    const buyerTeam: Team = {
      id: "sp",
      name: "Space",
      tag: "SP",
      region: "BR",
      budget: 50000,
      culture: 92,
      synergy: 30,
      roster: [],
    };
    const sellerTeam: Team = {
      id: "blg",
      name: "Bilibili Gaming",
      tag: "BLG",
      region: "LPL",
      budget: 15000,
      culture: 78,
      synergy: 20,
      roster: [
        makePlayer("blg-top", "Bin", "top", 84),
        makePlayer("blg-jg", "Wei", "jungle", 83),
        targetPlayer,
        makePlayer("blg-mid2", "SubMid", "mid", 78, true),
        makePlayer("blg-adc", "Elk", "adc", 84),
        makePlayer("blg-sup", "ON", "support", 83),
      ],
    };

    const buyer = toNegotiationClubFromSim({
      team: buyerTeam,
      region: "BR",
      targetRole: "mid",
      career,
      game: "lol",
      goldenRoadCount: 2,
      transferBudgetOverrideK: 50000,
      wageBudgetCapOverrideK: 50000,
    });
    const seller = toNegotiationClubFromSim({
      team: sellerTeam,
      region: "LPL",
      targetRole: "mid",
      career,
      game: "lol",
    });
    const negPlayer = toNegotiationPlayerFromSim({
      player: targetPlayer,
      region: "LPL",
      career,
      game: "lol",
    });

    expect(buyer.region).toBe("CBLOL");
    expect(buyer.leaguePrestige).toBeGreaterThan(seller.leaguePrestige);

    let session = startNegotiation({
      mode: "simulator",
      seed: "dyn-prestige-test",
      player: negPlayer,
      buyer,
      seller,
      window: {
        phase: "offseason",
        deadlineUrgency: 0.2,
        currentStep: 1,
        splitLabel: "2028",
        strictMode: false,
      },
      isImportForBuyer: true,
    });

    const clubRes = submitOffer(session, {
      stage: "club",
      isImportForBuyer: true,
      clubOffer: {
        dealType: "permanent",
        feeK: Math.round(session.askingPriceK * 1.25),
        sellOnPct: 10,
        clubTitleBonusK: 0,
      },
    });
    expect(clubRes.session.stage).toBe("player");
    session = clubRes.session;

    const playerRes = submitOffer(session, {
      stage: "player",
      isImportForBuyer: true,
      playerOffer: {
        salaryK: Math.round(session.fairSalaryK * 1.15),
        signingBonusK: 100,
        splits: 3,
        promisedRole: "crucial",
        projectPitch: "worlds_title",
        starterGuarantee: true,
        titleBonusK: 80,
        agentFeePct: 10,
        releaseClauseTier: "standard",
      },
    });

    const prestigeReason = playerRes.evaluation.reasons.find((r) => r.label === "Prestígio da Liga");
    expect(prestigeReason).toBeDefined();
    expect(prestigeReason!.impact).toBe("positive");
    expect(prestigeReason!.points).toBeGreaterThan(0);
    expect(prestigeReason!.detail).toContain("O CBLOL oferece vitrine maior que a LPL");
  });

  it("keeps classic baseline prestige order on a brand-new save with no career history", () => {
    expect(normalizeLeaguePrestige("LCK")).toBeGreaterThan(normalizeLeaguePrestige("LPL"));
    expect(normalizeLeaguePrestige("LPL")).toBeGreaterThan(normalizeLeaguePrestige("CBLOL"));
    expect(normalizeLeaguePrestige("BR")).toBe(normalizeLeaguePrestige("CBLOL"));
  });
});
