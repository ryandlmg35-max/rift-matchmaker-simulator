import { describe, expect, it } from "vitest";
import type { Championship, HeadCoach, Player, Team } from "@/lib/lol/types";
import {
  effectiveRating,
  evolveRoster,
  generateAcademyRookie,
  makeCustomPlayer,
  MAX_PLAYER_OVR,
  NEW_PLAYER_BASE_OVR,
  playerOverall,
} from "@/lib/lol/players";
import { createAcademyProspect, runHiddenAcademySplit } from "@/lib/lol/academy";
import {
  applyCoachMatchOutcome,
  coachDevelopmentBonus,
  coachOverall,
  deduplicateChampionshipCoaches,
  ensureTeamCoach,
  evolveTeamCoach,
  generateCoach,
} from "@/lib/lol/coaches";
import { simulateMapByPlayers } from "@/lib/lol/match-engine";

function makeBalancedRoster(prefix: string, ovr: number, age = 22): Player[] {
  return (["top", "jungle", "mid", "adc", "support"] as const).map((role) => ({
    ...makeCustomPlayer({ ign: `${prefix}_${role}`, role, overall: ovr, age, country: "BR" }),
    id: `${prefix}_${role}`,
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
  }));
}

function makeCoach(name: string, val: number, style: HeadCoach["style"] = "macro_master", age = 34): HeadCoach {
  return {
    id: `c_${name.toLowerCase()}`,
    name,
    country: "BR",
    age,
    style,
    attrs: {
      draft: val,
      macro: val,
      development: val,
      leadership: val,
    },
    wins: 0,
    losses: 0,
    titles: 0,
  };
}

describe("Base-100 new players & Head Coach system (as impactful as a player)", () => {
  it("starts all newly generated rookies and Academy prospects at minimum 100 OVR", () => {
    expect(NEW_PLAYER_BASE_OVR).toBe(100);
    const used = new Set<string>();
    const regions = ["CBLOL", "LCK", "LPL", "LEC", "LCS", "LCP"];

    for (const reg of regions) {
      const rookie = generateAcademyRookie({
        role: "mid",
        region: reg,
        seedKey: `base100:${reg}`,
        usedIgns: used,
      });
      // OVR efetivo exibido de todo novo jogador já começa >= 100 e <= 420
      expect(Math.round(playerOverall(rookie))).toBeGreaterThanOrEqual(100);
      expect(playerOverall(rookie)).toBeLessThanOrEqual(MAX_PLAYER_OVR);

      const prospect = createAcademyProspect({
        role: "adc",
        region: reg,
        teamName: `Club ${reg}`,
        seedKey: `acad100:${reg}`,
        leagueAvgOvr: 85,
        usedIgns: used,
      });
      expect(Math.round(playerOverall(prospect))).toBeGreaterThanOrEqual(100);
      expect(playerOverall(prospect)).toBeLessThanOrEqual(MAX_PLAYER_OVR);
    }
  });

  it("gives Head Coach the exact 1/6th weight of a starter in effectiveRating", () => {
    const roster = makeBalancedRoster("Eq", 200, 24);
    const weakCoach = makeCoach("WeakCoach", 120);
    const eliteCoach = makeCoach("EliteCoach", 360);

    const rWeak = effectiveRating(50, roster, 20, 50, weakCoach);
    const rElite = effectiveRating(50, roster, 20, 50, eliteCoach);

    // Diferença de 240 OVR no coach / 6 pilares * 0.97 = ~38.8 de rating efetivo (igual a trocar 1 titular de 120 por 360!)
    expect(rElite - rWeak).toBeCloseTo((240 / 6) * 0.97, 1);

    // Confere paridade exata contra melhorar 1 titular em +240 OVR (com o mesmo coach)
    const rosterUpgraded = roster.map((p, i) =>
      i === 0
        ? {
            ...p,
            attrs: {
              mechanics: 360,
              gameIq: 360,
              clutch: 360,
              consistency: 360,
              aggression: 360,
              adaptability: 360,
              intlExperience: 360,
              mentality: 360,
            },
          }
        : p,
    );
    const rosterBase120 = roster.map((p, i) =>
      i === 0
        ? {
            ...p,
            attrs: {
              mechanics: 120,
              gameIq: 120,
              clutch: 120,
              consistency: 120,
              aggression: 120,
              adaptability: 120,
              intlExperience: 120,
              mentality: 120,
            },
          }
        : p,
    );
    const playerDelta =
      effectiveRating(50, rosterUpgraded, 20, 50, weakCoach) -
      effectiveRating(50, rosterBase120, 20, 50, weakCoach);
    expect(rElite - rWeak).toBeCloseTo(playerDelta, 1);
  });

  it("lets an elite Head Coach visibly swing real simulated LoL matches between identical 5-man rosters", () => {
    const rosterA = makeBalancedRoster("TeamA", 200, 24);
    const rosterB = makeBalancedRoster("TeamB", 200, 24);
    const teamA: Team = {
      id: "ta",
      name: "Team Alpha",
      tag: "ALP",
      region: "CBLOL",
      game: "lol",
      synergy: 25,
      culture: 65,
      roster: rosterA,
      headCoach: makeCoach("GoatCoach", 390, "draft_genius"),
    };
    const teamB: Team = {
      id: "tb",
      name: "Team Beta",
      tag: "BET",
      region: "CBLOL",
      game: "lol",
      synergy: 25,
      culture: 65,
      roster: rosterB,
      headCoach: makeCoach("RookieCoach", 100, "macro_master"),
    };

    let winsA = 0;
    const runs = 60;
    for (let i = 0; i < runs; i++) {
      const outcome = simulateMapByPlayers({
        rosterA,
        rosterB,
        teamA,
        teamB,
        isPlayoff: true,
      });
      if (outcome.winner === "a") winsA++;
    }
    // Com elencos idênticos, o coach 390 OVR vence claramente a maioria dos jogos contra coach 100 OVR
    expect(winsA).toBeGreaterThan(runs * 0.62);
  });

  it("boosts player and hidden Academy development when a club has a talent_developer Head Coach", () => {
    const youthRoster = makeBalancedRoster("Kid", 110, 19);
    const devCoach = makeCoach("DevSensei", 240, "talent_developer");
    const devBonus = coachDevelopmentBonus(devCoach);
    expect(devBonus).toBeGreaterThanOrEqual(4);

    const noCoachEvo = evolveRoster(youthRoster, {
      splitLabel: "2026 Split 2",
      winRate: 0.5,
      allowRetirement: false,
      coachDevelopmentBonus: 0,
    }).roster[0];
    const withCoachEvo = evolveRoster(youthRoster, {
      splitLabel: "2026 Split 2",
      winRate: 0.5,
      allowRetirement: false,
      coachDevelopmentBonus: devBonus,
    }).roster[0];
    expect(playerOverall(withCoachEvo)).toBeGreaterThan(playerOverall(noCoachEvo));

    // Também acelera o Projeto Academy oculto
    const tBase: Team = {
      id: "tb1",
      name: "BaseClub",
      tag: "BAS",
      region: "CBLOL",
      game: "lol",
      culture: 60,
      roster: youthRoster,
      headCoach: makeCoach("PlainCoach", 100, "macro_master"),
    };
    const tDev: Team = {
      ...tBase,
      id: "tb2",
      headCoach: devCoach,
    };
    const resBase = runHiddenAcademySplit({
      teams: [tBase],
      region: "CBLOL",
      splitLabel: "2027 Split 1",
      usedIgns: new Set(),
    });
    const resDev = runHiddenAcademySplit({
      teams: [tDev],
      region: "CBLOL",
      splitLabel: "2027 Split 1",
      usedIgns: new Set(),
    });
    const avgBase =
      resBase.teams[0].academyRoster!.reduce((s, p) => s + playerOverall(p), 0) / 5;
    const avgDev =
      resDev.teams[0].academyRoster!.reduce((s, p) => s + playerOverall(p), 0) / 5;
    expect(avgDev).toBeGreaterThanOrEqual(avgBase);
  });

  it("derives real coaches, evolves them up to 420 cap, and retires them compulsorily at 55+", () => {
    const t1: Team = {
      id: "t1",
      name: "T1",
      tag: "T1",
      region: "LCK",
      game: "lol",
      roster: makeBalancedRoster("T1", 120, 22),
    };
    const coach = ensureTeamCoach(t1, "LCK");
    expect(coach.name).toBe("kkOma");
    expect(coachOverall(coach)).toBeGreaterThanOrEqual(100);

    const nearCapCoach = makeCoach("MaxCoach", 419, "clutch_motivator", 40);
    const afterFinal = applyCoachMatchOutcome(nearCapCoach, {
      won: true,
      isPlayoff: true,
      isIntl: true,
      isFinal: true,
    })!;
    expect(coachOverall(afterFinal)).toBeLessThanOrEqual(MAX_PLAYER_OVR);
    expect(afterFinal.wins).toBe(1);

    const retiringTeam: Team = {
      ...t1,
      headCoach: makeCoach("OldMaster", 220, "macro_master", 54),
    };
    const evo = evolveTeamCoach(retiringTeam, {
      splitLabel: "2040 Split 1",
      region: "LCK",
      champion: true,
      leagueAvgOvr: 200,
    });
    expect(evo.retiredCoach?.name).toBe("OldMaster");
    expect(evo.coach.name).not.toBe("OldMaster");
    expect(coachOverall(evo.coach)).toBeGreaterThanOrEqual(NEW_PLAYER_BASE_OVR);

    const gen = generateCoach({ region: "CBLOL", seedKey: "fair:1" });
    expect(coachOverall(gen)).toBeGreaterThanOrEqual(NEW_PLAYER_BASE_OVR);
    expect(coachOverall(gen)).toBeLessThanOrEqual(MAX_PLAYER_OVR);
  });

  it("evita colisões de substring em coaches reais e deduplica saves antigos preservando donos legítimos", () => {
    const al = ensureTeamCoach({ id: "al", name: "Anyone's Legend", tag: "AL", region: "LPL", game: "lol" }, "LPL");
    const imperial = ensureTeamCoach({ id: "imp", name: "Imperial Esports", tag: "IMP", region: "CBLOL", game: "lol" }, "CBLOL");
    const talon = ensureTeamCoach({ id: "psg", name: "PSG Talon", tag: "PSG", region: "LCP", game: "lol" }, "LCP");
    const vitality = ensureTeamCoach({ id: "vit", name: "Team Vitality", tag: "VIT", region: "LEC", game: "lol" }, "LEC");
    const dignitas = ensureTeamCoach({ id: "dig", name: "Dignitas", tag: "DIG", region: "LCS", game: "lol" }, "LCS");
    const nongshim = ensureTeamCoach({ id: "ns", name: "Nongshim RedForce", tag: "NS", region: "LCK", game: "lol" }, "LCK");

    expect(al.name).toBe("Tabe");
    expect(imperial.name).not.toBe("Tabe");
    expect(talon.name).toBe("CorGi");
    expect(vitality.name).toBe("Mac");
    expect(dignitas.name).toBe("Rigby");
    expect(nongshim.name).toBe("Chelly");

    // Simula save antigo corrompido com o mesmo coach `Tabe` clonado em 3 clubes diferentes + CS2 intocado
    const clonedTabe = makeCoach("Tabe", 220, "draft_genius", 34);
    const champs: Championship[] = [
      {
        id: "lpl",
        name: "LPL",
        game: "lol",
        region: "LPL",
        teams: [
          { id: "al1", name: "Anyone's Legend", tag: "AL", region: "LPL", game: "lol", headCoach: clonedTabe, coach: "Tabe" },
        ],
        phases: [],
      },
      {
        id: "cblol",
        name: "CBLOL",
        game: "lol",
        region: "CBLOL",
        teams: [
          { id: "imp1", name: "Imperial Esports", tag: "IMP", region: "CBLOL", game: "lol", headCoach: clonedTabe, coach: "Tabe" },
          { id: "cor1", name: "Corinthians Esports", tag: "COR", region: "CBLOL", game: "lol", headCoach: clonedTabe, coach: "Tabe" },
        ],
        phases: [],
      },
      {
        id: "cs2",
        name: "CS2 Major",
        game: "cs2",
        region: "Internacional",
        teams: [{ id: "cs1", name: "FURIA", tag: "FUR", region: "SA", game: "cs2", coach: "guerri" }],
        phases: [],
      },
    ];

    const cleaned = deduplicateChampionshipCoaches(champs);
    const alAfter = cleaned[0].teams[0].headCoach!;
    const impAfter = cleaned[1].teams[0].headCoach!;
    const corAfter = cleaned[1].teams[1].headCoach!;
    expect(alAfter.name).toBe("Tabe");
    expect(new Set([alAfter.name, impAfter.name, corAfter.name]).size).toBe(3);
    expect(cleaned[2].teams[0].coach).toBe("guerri");

    // 30 clubes gerados no mesmo pool -> 30 nomes únicos e estilos variados
    const used = new Set<string>();
    const generated = Array.from({ length: 30 }, (_, i) =>
      ensureTeamCoach(
        { id: `g-${i}`, name: `Org Custom ${i}`, tag: `O${i}`, region: "CBLOL", game: "lol" },
        "CBLOL",
        used,
      ),
    );
    expect(new Set(generated.map((c) => c.name.toLowerCase())).size).toBe(30);
    expect(new Set(generated.map((c) => c.style)).size).toBeGreaterThanOrEqual(4);
  });
});
