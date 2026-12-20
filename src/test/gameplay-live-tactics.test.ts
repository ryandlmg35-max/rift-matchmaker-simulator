import { describe, expect, it } from "vitest";
import {
  TACTICAL_PROB_BOUNDS,
  applyLiveSubstitution,
  computeLiveMapWinProb,
  evaluateStaffTacticalCapabilities,
  simulateCareerLiveMap,
} from "@/lib/lol/gameplay";
import { makeCustomPlayer } from "@/lib/lol/players";
import type { Player } from "@/lib/lol/types";

function makeRoster(ovr: number, tag: string, withSub = false): Player[] {
  const roles = ["top", "jungle", "mid", "adc", "support"] as const;
  const list: Player[] = roles.map((role, i) => ({
    ...makeCustomPlayer({
      ign: `${tag}_${role}`,
      role,
      overall: ovr + (i === 2 ? 3 : 0),
      age: 21,
      country: "BR",
    }),
    sub: false,
  }));
  if (withSub) {
    list.push({
      ...makeCustomPlayer({
        ign: `${tag}_sub_mid`,
        role: "mid",
        overall: ovr + 8,
        age: 19,
        country: "BR",
      }),
      sub: true,
    });
  }
  return list;
}

describe("Melhoria #3: Decisões táticas na partida ao vivo da Carreira", () => {
  it("chamada tática altera a probabilidade do mapa dentro dos limites definidos", () => {
    const rosterA = makeRoster(78, "A");
    const rosterB = makeRoster(78, "B");
    const eliteStaff = evaluateStaffTacticalCapabilities([
      { role: "head_coach", rating: 88, name: "Coach" },
      { role: "analyst", rating: 85, name: "Analyst" },
      { role: "psychologist", rating: 84, name: "Psych" },
    ]);

    const neutral = computeLiveMapWinProb({
      strengthA: 78,
      strengthB: 78,
      rosterA,
      rosterB,
      tacticA: "neutral",
      tacticB: "scaling",
      userIsSideA: true,
      mentalFatigueUser: 10,
      staffCapabilities: eliteStaff,
      tacticsEnabled: true,
    });

    const earlyCounter = computeLiveMapWinProb({
      strengthA: 78,
      strengthB: 78,
      rosterA,
      rosterB,
      tacticA: "early",
      tacticB: "scaling",
      psychBonusA: 10,
      midDecisionUser: "objective_rush",
      userIsSideA: true,
      mentalFatigueUser: 10,
      staffCapabilities: eliteStaff,
      tacticsEnabled: true,
    });

    expect(earlyCounter.finalProbA).toBeGreaterThan(neutral.finalProbA);
    expect(earlyCounter.tacticalDeltaA).toBeLessThanOrEqual(TACTICAL_PROB_BOUNDS.maxDelta);
    expect(earlyCounter.tacticalDeltaA).toBeGreaterThanOrEqual(TACTICAL_PROB_BOUNDS.minDelta);
    expect(earlyCounter.finalProbA).toBeLessThanOrEqual(TACTICAL_PROB_BOUNDS.maxProb);
    expect(earlyCounter.finalProbA).toBeGreaterThanOrEqual(TACTICAL_PROB_BOUNDS.minProb);
  });

  it("desgaste mental alto penaliza chamadas agressivas e comissão técnica amplia opções/eficácia", () => {
    const rosterA = makeRoster(76, "A");
    const rosterB = makeRoster(76, "B");
    const noStaff = evaluateStaffTacticalCapabilities([]);
    const strongStaff = evaluateStaffTacticalCapabilities([
      { role: "head_coach", rating: 85, name: "HC" },
      { role: "psychologist", rating: 82, name: "PS" },
    ]);

    expect(strongStaff.tacticEfficiency).toBeGreaterThan(noStaff.tacticEfficiency);
    expect(strongStaff.unlockedTactics).toContain("mental");
    expect(noStaff.unlockedTactics).not.toContain("mental");
    expect(strongStaff.pauseUsesPerSeries).toBeGreaterThan(noStaff.pauseUsesPerSeries);

    const fresh = computeLiveMapWinProb({
      strengthA: 76,
      strengthB: 76,
      rosterA,
      rosterB,
      tacticA: "early",
      tacticB: "neutral",
      midDecisionUser: "objective_rush",
      userIsSideA: true,
      mentalFatigueUser: 15,
      staffCapabilities: strongStaff,
      tacticsEnabled: true,
    });
    const exhausted = computeLiveMapWinProb({
      strengthA: 76,
      strengthB: 76,
      rosterA,
      rosterB,
      tacticA: "early",
      tacticB: "neutral",
      midDecisionUser: "objective_rush",
      userIsSideA: true,
      mentalFatigueUser: 80,
      staffCapabilities: strongStaff,
      tacticsEnabled: true,
    });

    expect(exhausted.fatiguePenaltyUser).toBeGreaterThan(0);
    expect(exhausted.finalProbA).toBeLessThan(fresh.finalProbA);
  });

  it("substituição troca titular pelo reserva da mesma rota e simulação com mesma semente é determinística", () => {
    const rosterA = makeRoster(75, "A", true);
    const rosterB = makeRoster(75, "B");
    const subPlayer = rosterA.find((p) => p.sub)!;

    const swapped = applyLiveSubstitution(rosterA, subPlayer.id);
    expect(swapped.swappedInIgn).toBe(subPlayer.ign);
    expect(swapped.roster.find((p) => p.id === subPlayer.id)?.sub).toBe(false);
    expect(swapped.roster.filter((p) => !p.sub && p.role === "mid").length).toBe(1);

    const staffCaps = evaluateStaffTacticalCapabilities([
      { role: "head_coach", rating: 75, name: "HC" },
    ]);
    const params = {
      mapNumber: 1,
      teamATag: "AAA",
      teamBTag: "BBB",
      seedKey: "det-seed-42",
      strengthA: 76,
      strengthB: 75,
      rosterA: swapped.roster,
      rosterB,
      tacticA: "star" as const,
      tacticB: "early" as const,
      midDecisionUser: "safe_macro" as const,
      userIsSideA: true,
      mentalFatigueUser: 20,
      staffCapabilities: staffCaps,
      tacticsEnabled: true,
    };

    const run1 = simulateCareerLiveMap(params);
    const run2 = simulateCareerLiveMap(params);
    expect(run1).toEqual(run2);
  });

  it("desligar liveTacticalDecisions zera delta tático e mantém probabilidade base pura", () => {
    const rosterA = makeRoster(78, "A");
    const rosterB = makeRoster(78, "B");
    const staffCaps = evaluateStaffTacticalCapabilities([]);
    const res = computeLiveMapWinProb({
      strengthA: 78,
      strengthB: 78,
      rosterA,
      rosterB,
      tacticA: "early",
      tacticB: "scaling",
      midDecisionUser: "baron_gamble",
      userIsSideA: true,
      mentalFatigueUser: 90,
      staffCapabilities: staffCaps,
      tacticsEnabled: false,
    });
    expect(res.tacticalDeltaA).toBe(0);
    expect(res.finalProbA).toBe(res.baseProbA);
  });
});
