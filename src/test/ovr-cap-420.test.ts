import { describe, expect, it } from "vitest";
import type { Player, Team } from "@/lib/lol/types";
import {
  applyPlayerDeltas,
  capPlayerToMaxOvr,
  clampPlayerAttr,
  evolveRoster,
  MAX_PLAYER_OVR,
  playerOverall,
} from "@/lib/lol/players";
import { runHiddenAcademySplit } from "@/lib/lol/academy";

function makeHighOvrPlayer(ign: string, attrVal: number, age = 22): Player {
  return {
    id: `p_${ign.toLowerCase()}`,
    ign,
    role: "mid",
    country: "BR",
    age,
    attrs: {
      mechanics: attrVal,
      gameIq: attrVal,
      clutch: attrVal,
      consistency: attrVal,
      aggression: attrVal,
      adaptability: attrVal,
      intlExperience: attrVal,
      mentality: attrVal,
    },
  };
}

describe("MAX_PLAYER_OVR (420) cap", () => {
  it("caps playerOverall and clampPlayerAttr strictly at 420", () => {
    expect(MAX_PLAYER_OVR).toBe(420);
    expect(clampPlayerAttr(500)).toBe(420);
    expect(clampPlayerAttr(420)).toBe(420);
    expect(clampPlayerAttr(315)).toBe(315);
    expect(clampPlayerAttr(-5)).toBe(1);

    const bloated = makeHighOvrPlayer("UltraGoat", 650, 24);
    expect(playerOverall(bloated)).toBeLessThanOrEqual(420);

    const capped = capPlayerToMaxOvr(bloated);
    expect(capped.attrs.mechanics).toBe(420);
    expect(capped.attrs.gameIq).toBe(420);
    expect(capped.attrs.clutch).toBe(420);
    expect(capped.attrs.consistency).toBe(420);
    expect(capped.attrs.aggression).toBe(420);
    expect(capped.attrs.adaptability).toBe(420);
    expect(capped.attrs.intlExperience).toBe(420);
    expect(capped.attrs.mentality).toBe(420);
    expect(playerOverall(capped)).toBe(420);
  });

  it("never lets applyPlayerDeltas or evolveRoster push any attribute or OVR above 420", () => {
    const nearCap = makeHighOvrPlayer("Legend418", 418, 20);
    const afterDeltas = applyPlayerDeltas([nearCap], {
      [nearCap.id]: {
        mechanics: 15,
        gameIq: 15,
        clutch: 15,
        consistency: 15,
        aggression: 15,
        adaptability: 15,
        intlExperience: 15,
        mentality: 15,
      },
    })![0];

    expect(afterDeltas.attrs.mechanics).toBe(420);
    expect(afterDeltas.attrs.gameIq).toBe(420);
    expect(afterDeltas.attrs.clutch).toBe(420);
    expect(playerOverall(afterDeltas)).toBeLessThanOrEqual(420);

    const evolved = evolveRoster([afterDeltas], {
      splitLabel: "2065 Split 1",
      champion: true,
      madePlayoffs: true,
      winRate: 0.95,
      leagueCeilingOvr: 420,
      isSerieB: true,
      allowRetirement: false,
    }).roster[0];

    expect(evolved.attrs.mechanics).toBeLessThanOrEqual(420);
    expect(evolved.attrs.gameIq).toBeLessThanOrEqual(420);
    expect(evolved.attrs.clutch).toBeLessThanOrEqual(420);
    expect(playerOverall(evolved)).toBeLessThanOrEqual(420);
  });

  it("caps hidden Academy prospects at 420 even in a max-OVR era", () => {
    const roster: Player[] = (["top", "jungle", "mid", "adc", "support"] as const).map((role, idx) => ({
      ...makeHighOvrPlayer(`Max${idx}`, 420, 23),
      role,
    }));
    const team: Team = {
      id: "t-max",
      name: "Space",
      tag: "SP",
      region: "CBLOL",
      game: "lol",
      culture: 100,
      roster,
    };
    const usedIgns = new Set(roster.map((p) => p.ign.toLowerCase()));
    let current = [team];
    for (let s = 1; s <= 4; s++) {
      current = runHiddenAcademySplit({
        teams: current,
        region: "CBLOL",
        splitLabel: `2070 Split ${s}`,
        usedIgns,
        leagueAvgOvr: 420,
        leagueCeilingOvr: 420,
      }).teams;
    }
    for (const p of current[0].academyRoster ?? []) {
      expect(playerOverall(p)).toBeLessThanOrEqual(420);
      expect(p.attrs.mechanics).toBeLessThanOrEqual(420);
      expect(p.attrs.gameIq).toBeLessThanOrEqual(420);
    }
  });
});
