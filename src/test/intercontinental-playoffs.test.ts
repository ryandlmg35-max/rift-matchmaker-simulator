import { describe, expect, it } from "vitest";
import {
  buildIntercontinentalPhases,
  populateIntercontinentalWorldPhase,
} from "@/lib/lol/circuit";
import type { Championship, Team } from "@/lib/lol/types";

function mkTeam(id: string, name: string, region: string): Team {
  return {
    id,
    name,
    tag: id.slice(0, 3).toUpperCase(),
    region,
    roster: [],
  };
}

describe("Copa Intercontinental continental playoffs", () => {
  it("builds full 8-team Americas bracket (4 CBLOL × 4 LCS), 12-team Asia, and 4-team Europe with zero cross-continent leakage", () => {
    const teams: Team[] = [
      // 4 CBLOL
      mkTeam("cb1", "Space", "CBLOL"),
      mkTeam("cb2", "Los Grandes", "CBLOL"),
      mkTeam("cb3", "paiN Gaming", "CBLOL"),
      mkTeam("cb4", "ODDIK", "CBLOL"),
      // 4 LCS
      mkTeam("na1", "FlyQuest", "LCS"),
      mkTeam("na2", "Team Liquid", "LCS"),
      mkTeam("na3", "Cloud9", "LCS"),
      mkTeam("na4", "100 Thieves", "LCS"),
      // 4 LCK + 4 LPL + 4 LCP (12 Ásia)
      mkTeam("kr1", "Gen.G", "LCK"),
      mkTeam("kr2", "T1", "LCK"),
      mkTeam("kr3", "HLE", "LCK"),
      mkTeam("kr4", "KT", "LCK"),
      mkTeam("cn1", "BLG", "LPL"),
      mkTeam("cn2", "TES", "LPL"),
      mkTeam("cn3", "WBG", "LPL"),
      mkTeam("cn4", "LNG", "LPL"),
      mkTeam("pc1", "PSG Talon", "LCP"),
      mkTeam("pc2", "GAM", "LCP"),
      mkTeam("pc3", "CTBC Flying Oyster", "LCP"),
      mkTeam("pc4", "SHG", "LCP"),
      // 4 LEC
      mkTeam("eu1", "G2 Esports", "LEC"),
      mkTeam("eu2", "Fnatic", "LEC"),
      mkTeam("eu3", "MDK", "LEC"),
      mkTeam("eu4", "Karmine Corp", "LEC"),
    ];

    const byId = new Map(teams.map((t) => [t.id, t]));
    const phases = buildIntercontinentalPhases(teams);
    expect(phases.length).toBe(4);

    // 1) Américas: 8 times -> 4 Quartas de Final, TODAS CBLOL × LCS!
    const am = phases[0];
    const amR0 = am.matches.filter((m) => (m.round ?? 0) === 0);
    expect(amR0.length).toBe(4);
    const amIds = new Set(amR0.flatMap((m) => [m.teamAId, m.teamBId]).filter(Boolean));
    expect(amIds.size).toBe(8);
    for (const m of amR0) {
      const regA = byId.get(m.teamAId!)?.region;
      const regB = byId.get(m.teamBId!)?.region;
      expect(regA).not.toBe(regB);
      expect(["CBLOL", "LCS"]).toContain(regA);
      expect(["CBLOL", "LCS"]).toContain(regB);
    }

    // 2) Ásia: todos os 12 times asiáticos incluídos, zero vazamento de Américas/Europa
    const asia = phases[1];
    const asiaIds = new Set(asia.matches.flatMap((m) => [m.teamAId, m.teamBId]).filter(Boolean));
    expect(asiaIds.size).toBe(12);
    for (const id of asiaIds) {
      expect(["LCK", "LPL", "LCP"]).toContain(byId.get(id!)?.region);
    }

    // 3) Europa: exatamente os 4 times da LEC, zero vazamento
    const eu = phases[2];
    const euR0 = eu.matches.filter((m) => (m.round ?? 0) === 0);
    expect(euR0.length).toBe(2);
    const euIds = new Set(euR0.flatMap((m) => [m.teamAId, m.teamBId]).filter(Boolean));
    expect(euIds.size).toBe(4);
    for (const id of euIds) {
      expect(byId.get(id!)?.region).toBe("LEC");
    }

    // 4) Simula as finais continentais (chave 8, chave 16 e chave 4) e verifica preenchimento do Mundial 6 Times
    const finishContinental = (p: (typeof phases)[number], champId: string, viceId: string) => ({
      ...p,
      matches: p.matches.map((m) =>
        m.bracketSide === "grand"
          ? { ...m, teamAId: champId, teamBId: viceId, winnerId: champId, scoreA: 3, scoreB: 1 }
          : m,
      ),
    });

    const champ: Championship = {
      id: "ic-1",
      name: "Copa Intercontinental 2026",
      game: "lol",
      region: "Internacional",
      teams,
      phases: [
        finishContinental(am, "cb1", "na1"),
        finishContinental(asia, "kr1", "cn1"),
        finishContinental(eu, "eu1", "eu2"),
        phases[3],
      ],
      updatedAt: 1,
    };

    const populated = populateIntercontinentalWorldPhase(champ);
    const world = populated.phases[3];
    const qf = world.matches.filter((m) => m.round === 0);
    const sf = world.matches.filter((m) => m.round === 1);
    expect(qf.every((m) => Boolean(m.teamAId && m.teamBId))).toBe(true);
    expect(sf.every((m) => Boolean(m.teamAId))).toBe(true);
  });

  it("handles 2 CBLOL + 2 LCS + 4 Asia (avoiding LCK×LCK in R1) + 4 LEC with unnormalized region aliases", () => {
    const teams: Team[] = [
      mkTeam("c1", "Space", "BR"),
      mkTeam("c2", "paiN", "Brasil"),
      mkTeam("l1", "FlyQuest", "NA"),
      mkTeam("l2", "TL", "América do Norte"),
      mkTeam("k1", "Gen.G", "KR"),
      mkTeam("k2", "T1", "LCK"),
      mkTeam("cn1", "BLG", "CN"),
      mkTeam("p1", "PSG Talon", "PCS"),
      mkTeam("e1", "G2", "EMEA"),
      mkTeam("e2", "FNC", "EU"),
      mkTeam("e3", "KC", "LEC"),
      mkTeam("e4", "BDS", "LEC"),
    ];
    const byId = new Map(teams.map((t) => [t.id, t]));
    const phases = buildIntercontinentalPhases(teams);

    // Américas: 2 semis, ambas BR/CBLOL × NA/LCS
    const amR0 = phases[0].matches.filter((m) => (m.round ?? 0) === 0);
    expect(amR0.length).toBe(2);
    for (const m of amR0) {
      const a = byId.get(m.teamAId!)!.id[0];
      const b = byId.get(m.teamBId!)!.id[0];
      expect(a).not.toBe(b);
    }

    // Ásia: 2 semis, nenhuma LCK × LCK na 1ª rodada
    const asiaR0 = phases[1].matches.filter((m) => (m.round ?? 0) === 0);
    expect(asiaR0.length).toBe(2);
    for (const m of asiaR0) {
      const isBothLck =
        (m.teamAId === "k1" || m.teamAId === "k2") && (m.teamBId === "k1" || m.teamBId === "k2");
      expect(isBothLck).toBe(false);
    }

    // Europa: 4 times da LEC/EMEA/EU
    const euIds = new Set(phases[2].matches.flatMap((m) => [m.teamAId, m.teamBId]).filter(Boolean));
    expect(euIds.size).toBe(4);
  });
});
