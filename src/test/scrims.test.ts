import { describe, expect, it } from "vitest";
import {
  buildTeamScrimProfile,
  evaluateScrimInvite,
  runChampionshipScrimBlock,
  runSingleScrimInvite,
} from "@/lib/lol/scrims";
import type { CareerLedger, Championship, Player, Team } from "@/lib/lol/types";

function makeRoster(prefix: string, base: number, age = 21): Player[] {
  const roles = ["top", "jungle", "mid", "adc", "support"] as const;
  return roles.map((role, idx) => ({
    id: `${prefix}-${role}-${idx}`,
    ign: `${prefix}_${role}`,
    role,
    age,
    pot: Math.min(99, base + 8),
    attrs: {
      mechanics: base,
      gameIq: base,
      clutch: base,
      consistency: base,
      aggression: base,
      adaptability: base,
      intlExperience: Math.max(30, base - 10),
      mentality: base,
    },
  }));
}

function makeTeam(id: string, name: string, tag: string, region: string, baseOvr: number): Team {
  return {
    id,
    game: "lol",
    name,
    tag,
    region,
    synergy: 10,
    culture: 60,
    manualRoster: true,
    roster: makeRoster(tag, baseOvr),
  };
}

function makeCareerWithHallOfFame(): CareerLedger {
  return {
    lol: {
      t1: { name: "T1", tag: "T1", region: "LCK", points: 900, wins: 80, losses: 10, played: 90, titles: 5, rating: 90 },
      blg: { name: "BLG", tag: "BLG", region: "LPL", points: 820, wins: 70, losses: 15, played: 85, titles: 3, rating: 88 },
      g2: { name: "G2", tag: "G2", region: "LEC", points: 500, wins: 50, losses: 25, played: 75, titles: 2, rating: 82 },
      tl: { name: "Team Liquid", tag: "TL", region: "LCS", points: 300, wins: 35, losses: 30, played: 65, titles: 1, rating: 76 },
      loud: { name: "LOUD", tag: "LLL", region: "CBLOL", points: 120, wins: 20, losses: 30, played: 50, titles: 1, rating: 72 },
      gam: { name: "GAM", tag: "GAM", region: "LCP", points: 60, wins: 10, losses: 35, played: 45, titles: 0, rating: 68 },
    },
    international: {
      lol: {
        LCK: { name: "LCK", points: 500, wins: 50, losses: 10, played: 60, titles: 4 },
        LPL: { name: "LPL", points: 420, wins: 45, losses: 15, played: 60, titles: 2 },
        LEC: { name: "LEC", points: 220, wins: 25, losses: 25, played: 50, titles: 0 },
        LCS: { name: "LCS", points: 120, wins: 15, losses: 30, played: 45, titles: 0 },
        CBLOL: { name: "CBLOL", points: 40, wins: 6, losses: 24, played: 30, titles: 0 },
        LCP: { name: "LCP", points: 20, wins: 3, losses: 27, played: 30, titles: 0 },
      },
    },
  };
}

describe("scrims & training system", () => {
  it("makes top Hall of Fame region teams reluctant to accept invites from weak regions with lower OVR", () => {
    const career = makeCareerWithHallOfFame();
    const t1 = makeTeam("t1", "T1", "T1", "LCK", 89);
    const gam = makeTeam("gam", "GAM", "GAM", "LCP", 72);
    const blg = makeTeam("blg", "BLG", "BLG", "LPL", 88);

    const worlds: Championship = {
      id: "worlds-2026",
      name: "Worlds 2026",
      game: "lol",
      internationalLevel: "major",
      teams: [t1, blg, gam],
      phases: [],
    };

    const pT1 = buildTeamScrimProfile(t1, { championship: worlds, career });
    const pBLG = buildTeamScrimProfile(blg, { championship: worlds, career });
    const pGAM = buildTeamScrimProfile(gam, { championship: worlds, career });

    const weakToStrong = evaluateScrimInvite(pGAM, pT1, { isInternational: true, phases: [] });
    const strongToStrong = evaluateScrimInvite(pBLG, pT1, { isInternational: true, phases: [] });

    expect(weakToStrong.acceptProbability).toBeLessThan(0.3);
    expect(weakToStrong.willAcceptHint).toBe("unlikely");
    expect(weakToStrong.declineReason).toMatch(/Hall da Fama/i);

    expect(strongToStrong.acceptProbability).toBeGreaterThan(0.8);
    expect(strongToStrong.willAcceptHint).toBe("likely");
  });

  it("evolves teams and logs scrim results when an invite is accepted", () => {
    const career = makeCareerWithHallOfFame();
    const t1 = makeTeam("t1", "T1", "T1", "LCK", 86);
    const blg = makeTeam("blg", "BLG", "BLG", "LPL", 86);

    const worlds: Championship = {
      id: "worlds-2026",
      name: "Worlds 2026",
      game: "lol",
      internationalLevel: "major",
      teams: [t1, blg],
      phases: [],
    };

    // Deterministic RNG returning 0.2 -> always accepts high-prob invite and triggers positive growth
    const res = runSingleScrimInvite({
      championship: worlds,
      career,
      division: 1,
      isInternational: true,
      inviterTeamId: t1.id,
      inviteeTeamId: blg.id,
      blockLabel: "Scrim Worlds",
      rng: () => 0.2,
    });

    expect(res.entry).not.toBeNull();
    expect(res.entry?.status).toBe("completed");
    expect((res.entry?.scoreInviter ?? 0) + (res.entry?.scoreInvitee ?? 0)).toBe(5);
    expect(res.entry!.inviter.ovrAfter).toBeGreaterThan(res.entry!.inviter.ovrBefore);
    expect(res.entry!.inviter.synergyDelta).toBeGreaterThan(0);
    expect(res.championship.scrimLog?.length).toBe(1);
  });

  it("records declined invites without mutating team rosters or synergy", () => {
    const career = makeCareerWithHallOfFame();
    const t1 = makeTeam("t1", "T1", "T1", "LCK", 90);
    const gam = makeTeam("gam", "GAM", "GAM", "LCP", 70);

    const worlds: Championship = {
      id: "worlds-2026",
      name: "Worlds 2026",
      game: "lol",
      internationalLevel: "major",
      teams: [t1, gam],
      phases: [],
    };

    // RNG 0.99 forces decline
    const res = runSingleScrimInvite({
      championship: worlds,
      career,
      division: 1,
      isInternational: true,
      inviterTeamId: gam.id,
      inviteeTeamId: t1.id,
      rng: () => 0.99,
    });

    expect(res.entry?.status).toBe("declined");
    expect(res.entry?.inviter.ovrAfter).toBe(res.entry?.inviter.ovrBefore);
    expect(res.entry?.invitee.synergyDelta).toBe(0);
    expect(res.championship.teams[0].synergy).toBe(10);
  });

  it("keeps local league scrims strictly inside the championship division pool", () => {
    const a1 = makeTeam("a1", "LOUD", "LLL", "CBLOL", 76);
    const a2 = makeTeam("a2", "paiN", "PNG", "CBLOL", 76);
    const b1 = makeTeam("b1", "Kabum", "KBM", "CBLOL", 70);
    const b2 = makeTeam("b2", "RED", "RED", "CBLOL", 70);

    const cblol: Championship = {
      id: "cblol-2026",
      name: "CBLOL",
      game: "lol",
      region: "CBLOL",
      internationalLevel: "none",
      teams: [a1, a2],
      phases: [],
      hasSecondDivision: true,
      serieB: { teams: [b1, b2], phases: [] },
    };

    // Cannot invite a Série B team from Série A
    const crossDiv = runSingleScrimInvite({
      championship: cblol,
      division: 1,
      isInternational: false,
      inviterTeamId: a1.id,
      inviteeTeamId: b1.id,
      rng: () => 0.2,
    });
    expect(crossDiv.entry).toBeNull();

    // Scrim block in Série A only involves Série A teams
    const blockA = runChampionshipScrimBlock({
      championship: cblol,
      division: 1,
      isInternational: false,
      rng: () => 0.2,
    });
    expect(blockA.entries.length).toBeGreaterThan(0);
    for (const e of blockA.entries) {
      expect(["a1", "a2"]).toContain(e.inviter.teamId);
      expect(["a1", "a2"]).toContain(e.invitee.teamId);
    }
  });
});
