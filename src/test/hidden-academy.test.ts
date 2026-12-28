import { describe, expect, it } from "vitest";
import type { Championship, Player, Team } from "@/lib/lol/types";
import { makeCustomPlayer, pickStarters, playerOverall } from "@/lib/lol/players";
import {
  advanceChampionshipWithGlobalMarket,
  processCompletedSplitOffseason,
} from "@/lib/lol/promotion";
import {
  collectAcademyIgns,
  ensureTeamAcademy,
  runHiddenAcademySplit,
} from "@/lib/lol/academy";
import { isPlayerImport } from "@/lib/lol/transfers";

function makePlayer(
  ign: string,
  role: Player["role"],
  age: number,
  ovr: number,
  country: string,
  sub = false,
): Player {
  const base = makeCustomPlayer({ ign, role, overall: Math.min(99, ovr), age, country, sub });
  if (ovr > 99) {
    return {
      ...base,
      id: `p_${ign.toLowerCase()}_${role}`,
      custom: false,
      attrs: {
        mechanics: ovr,
        gameIq: ovr,
        clutch: ovr,
        consistency: ovr,
        aggression: ovr,
        adaptability: ovr,
        intlExperience: ovr,
        mentality: ovr,
      },
    };
  }
  return { ...base, id: `p_${ign.toLowerCase()}_${role}`, custom: false };
}

function makeTeam(id: string, name: string, tag: string, region: string, roster: Player[], game: "lol" | "cs2" = "lol"): Team {
  return {
    id,
    name,
    tag,
    region,
    game,
    culture: 72,
    budget: 2500,
    roster,
  };
}

function makeCompletedLeague(
  name: string,
  region: string,
  teams: Team[],
  season = "2026 Split 1",
  game: "lol" | "cs2" = "lol",
): Championship {
  return {
    id: `league-${region.toLowerCase()}`,
    name,
    game,
    region,
    season,
    teams,
    phases: [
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
          mode: "auto",
        },
        matches: [
          {
            id: "gf-1",
            round: 1,
            roundName: "Grande Final",
            bracketSide: "grand",
            bestOf: 5,
            teamAId: teams[0].id,
            teamBId: teams[1].id,
            winnerId: teams[0].id,
            scoreA: 3,
            scoreB: 1,
          },
        ],
      },
    ],
    updatedAt: Date.now(),
  };
}

describe("Hidden Academy project across all local LoL leagues", () => {
  it("creates 5 native Academy prospects per club in every region (CBLOL, LCK, LPL, LEC, LCS, LCP)", () => {
    const regions = [
      { reg: "CBLOL", country: "BR" },
      { reg: "LCK", country: "KR" },
      { reg: "LPL", country: "CN" },
      { reg: "LEC", country: "EU" },
      { reg: "LCS", country: "US" },
      { reg: "LCP", country: "TW" },
    ];

    for (const { reg, country } of regions) {
      const t = makeTeam(`t-${reg}`, `Club ${reg}`, reg.slice(0, 3), reg, [
        makePlayer(`${reg}Top`, "top", 22, 82, country),
        makePlayer(`${reg}Jg`, "jungle", 21, 82, country),
        makePlayer(`${reg}Mid`, "mid", 22, 82, country),
        makePlayer(`${reg}Adc`, "adc", 21, 82, country),
        makePlayer(`${reg}Sup`, "support", 23, 82, country),
      ]);
      const usedIgns = new Set((t.roster ?? []).map((p) => p.ign.toLowerCase()));
      const acad = ensureTeamAcademy({
        team: t,
        region: reg,
        leagueAvgOvr: 82,
        seedKey: "2026 Split 1",
        usedIgns,
      });

      expect(acad).toHaveLength(5);
      expect(new Set(acad.map((p) => p.role)).size).toBe(5);
      // Todos nativos da região (nunca estoura limite de imports ao subir!)
      for (const p of acad) {
        expect(isPlayerImport(p, reg)).toBe(false);
        expect(p.academyClubName).toBe(t.name);
      }
    }
  });

  it("grows Academy prospects each split and scales cleanly to high-OVR future eras (e.g. 2057 OVR 240+)", () => {
    const t1 = makeTeam("t1", "Space", "SP", "CBLOL", [
      makePlayer("EraTop", "top", 24, 240, "BR"),
      makePlayer("EraJg", "jungle", 23, 240, "BR"),
      makePlayer("EraMid", "mid", 22, 240, "BR"),
      makePlayer("EraAdc", "adc", 21, 240, "BR"),
      makePlayer("EraSup", "support", 24, 240, "BR"),
    ]);
    const t2 = makeTeam("t2", "KaBuM", "KBM", "CBLOL", [
      makePlayer("KTop", "top", 24, 235, "BR"),
      makePlayer("KJg", "jungle", 23, 235, "BR"),
      makePlayer("KMid", "mid", 22, 235, "BR"),
      makePlayer("KAdc", "adc", 21, 235, "BR"),
      makePlayer("KSup", "support", 24, 235, "BR"),
    ]);

    const usedIgns = new Set(
      [...t1.roster!, ...t2.roster!].map((p) => p.ign.toLowerCase()),
    );
    const split1 = runHiddenAcademySplit({
      teams: [t1, t2],
      region: "CBLOL",
      splitLabel: "2057 Split 1",
      usedIgns,
    });
    const firstMid = split1.teams[0].academyRoster!.find((p) => p.role === "mid")!;
    const ovr1 = playerOverall(firstMid);
    const age1 = firstMid.age!;
    expect(ovr1).toBeGreaterThan(170); // Calibrado para a era 2057 (não travado em 80!)

    const split2 = runHiddenAcademySplit({
      teams: split1.teams,
      region: "CBLOL",
      splitLabel: "2057 Split 2",
      usedIgns,
    });
    const secondMid = split2.teams[0].academyRoster!.find((p) => p.role === "mid")!;
    if (secondMid.id === firstMid.id) {
      expect(secondMid.age).toBe(age1 + 1);
      expect(playerOverall(secondMid)).toBeGreaterThan(ovr1);
      expect((secondMid.academySplits ?? 0)).toBeGreaterThan(firstMid.academySplits ?? 0);
    }
  });

  it("promotes the club's own grown Academy prospect when a legend retires and refills the Academy slot", () => {
    const t1 = makeTeam("t1", "PaiN Gaming", "PNG", "CBLOL", [
      makePlayer("LendaTop", "top", 32, 95, "BR"), // Vai aposentar aos 33!
      makePlayer("JgOne", "jungle", 21, 82, "BR"),
      makePlayer("MidOne", "mid", 22, 83, "BR"),
      makePlayer("AdcOne", "adc", 20, 82, "BR"),
      makePlayer("SupOne", "support", 23, 81, "BR"),
    ]);
    const t2 = makeTeam("t2", "LOUD", "LLL", "CBLOL", [
      makePlayer("TopTwo", "top", 22, 82, "BR"),
      makePlayer("JgTwo", "jungle", 21, 81, "BR"),
      makePlayer("MidTwo", "mid", 20, 82, "BR"),
      makePlayer("AdcTwo", "adc", 23, 81, "BR"),
      makePlayer("SupTwo", "support", 22, 80, "BR"),
    ]);

    const league = makeCompletedLeague("CBLOL", "CBLOL", [t1, t2], "2026 Split 1");

    // 1) Pré-popula Academy e roda 1 split concluído (Resetar ligas)
    const { championship: after, retired, retirementNews } = processCompletedSplitOffseason(league, [league]);

    const topRet = retired.find((r) => r.ign === "LendaTop");
    expect(topRet).toBeTruthy();
    expect(topRet?.replacementKind).toBe("academy");
    expect(topRet?.replacedByIgn).toBeTruthy();

    const painAfter = after.teams.find((t) => t.id === "t1")!;
    const promoted = pickStarters(painAfter.roster ?? []).find((p) => p.role === "top")!;
    expect(promoted.ign).toBe(topRet?.replacedByIgn);
    expect(promoted.academyClubName).toBe("PaiN Gaming");
    expect(promoted.teamHistory).toContain("Academy · PaiN Gaming");

    // Vaga do Academy foi reposta com um novo jovem (continua com 5 talentos)
    expect(painAfter.academyRoster).toHaveLength(5);
    expect(painAfter.academyRoster!.some((p) => p.ign === promoted.ign)).toBe(false);

    // Notícia de promoção do Academy registrada
    expect(
      retirementNews.some(
        (n) => n.kind === "promotion" && n.playerIgn === promoted.ign && n.headline.includes("ACADEMY"),
      ),
    ).toBe(true);
  });

  it("graduates 22+ Academy prospects into free agents and keeps CS2 strictly isolated", () => {
    const oldProspect = makePlayer("GradMid", "mid", 21, 80, "BR");
    oldProspect.academySplits = 4;
    oldProspect.academyClubName = "FURIA";
    const t1 = makeTeam("t1", "FURIA", "FUR", "CBLOL", [
      makePlayer("FTop", "top", 21, 82, "BR"),
      makePlayer("FJg", "jungle", 22, 82, "BR"),
      makePlayer("FMid", "mid", 21, 82, "BR"),
      makePlayer("FAdc", "adc", 20, 82, "BR"),
      makePlayer("FSup", "support", 23, 82, "BR"),
    ]);
    t1.academyRoster = [oldProspect];

    const usedIgns = new Set([...t1.roster!.map((p) => p.ign.toLowerCase()), "gradmid"]);
    const res = runHiddenAcademySplit({
      teams: [t1],
      region: "CBLOL",
      splitLabel: "2026 Split 2",
      usedIgns,
    });

    expect(res.graduatedFreeAgents.some((p) => p.ign === "GradMid")).toBe(true);
    expect(res.teams[0].academyRoster).toHaveLength(5);
    expect(res.teams[0].academyRoster!.some((p) => p.ign === "GradMid")).toBe(false);

    // CS2 não recebe projeto Academy de LoL
    const csTeam1 = makeTeam("cs1", "NAVI", "NAVI", "EU", [
      makePlayer("CsP1", "top", 21, 85, "EU"),
      makePlayer("CsP2", "jungle", 22, 85, "EU"),
      makePlayer("CsP3", "mid", 21, 85, "EU"),
      makePlayer("CsP4", "adc", 22, 85, "EU"),
      makePlayer("CsP5", "support", 23, 85, "EU"),
    ], "cs2");
    const csTeam2 = makeTeam("cs2", "FaZe", "FAZE", "EU", [
      makePlayer("FzP1", "top", 21, 85, "EU"),
      makePlayer("FzP2", "jungle", 22, 85, "EU"),
      makePlayer("FzP3", "mid", 21, 85, "EU"),
      makePlayer("FzP4", "adc", 22, 85, "EU"),
      makePlayer("FzP5", "support", 23, 85, "EU"),
    ], "cs2");
    const csLeague = makeCompletedLeague("ESL Pro League", "EU", [csTeam1, csTeam2], "2026", "cs2");
    const { next: csNext } = advanceChampionshipWithGlobalMarket(csLeague, undefined, [csLeague]);
    expect(csNext).toBeTruthy();
    expect(collectAcademyIgns(csNext!.teams).size).toBe(0);
  });
});
