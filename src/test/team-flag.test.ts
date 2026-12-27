import { describe, expect, it } from "vitest";
import { buildTeamFlagLookup, resolveRegionToFlagCode, resolveTeamFlag } from "../lib/lol/team-flag";
import { OFFICIAL_REGION_LOGOS } from "../lib/lol/official-logos";
import type { CareerLedger, Championship } from "../lib/lol/types";

describe("team-flag & CBLOL logo", () => {
  it("usa a nova logo local do CBLOL", () => {
    expect(OFFICIAL_REGION_LOGOS.CBLOL).toBe("/logos/cblol-logo.png");
  });

  it("resolve códigos de regiões e países corretamente", () => {
    expect(resolveRegionToFlagCode("CBLOL")).toBe("BR");
    expect(resolveRegionToFlagCode("BR")).toBe("BR");
    expect(resolveRegionToFlagCode("LCK")).toBe("KR");
    expect(resolveRegionToFlagCode("LPL")).toBe("CN");
    expect(resolveRegionToFlagCode("LEC")).toBe("EU");
    expect(resolveRegionToFlagCode("LCS")).toBe("US");
    expect(resolveRegionToFlagCode("LCP")).toBe("PCS");
    expect(resolveRegionToFlagCode("PCS")).toBe("PCS");
    expect(resolveRegionToFlagCode("VN")).toBe("VN");
    expect(resolveRegionToFlagCode("Internacional")).toBeNull();
  });

  it("prioriza a liga doméstica do clube e faz fallback para career", () => {
    const cblol: Championship = {
      id: "cblol",
      name: "CBLOL",
      game: "lol",
      region: "BR",
      teams: [{ id: "sp", name: "Space", tag: "SP", region: "BR", color: "#fff" }],
      phases: [],
    };
    const worlds: Championship = {
      id: "worlds",
      name: "Worlds",
      game: "lol",
      region: "Internacional",
      isInternational: true,
      teams: [
        { id: "sp_w", name: "Space", tag: "SP", region: "Internacional", color: "#fff" },
        { id: "t1_w", name: "T1", tag: "T1", region: "KR", color: "#fff" },
      ],
      phases: [],
    };
    const career: CareerLedger = {
      lol: {
        "g2 esports": {
          name: "G2 Esports",
          tag: "G2",
          region: "LEC",
          points: 50,
          wins: 10,
          losses: 2,
          played: 12,
          titles: 1,
        },
      },
      cs2: {},
    };

    const lookup = buildTeamFlagLookup({ championships: [worlds, cblol], career, game: "lol" });
    expect(resolveTeamFlag("Space", lookup)).toBe("BR");
    expect(resolveTeamFlag("T1", lookup)).toBe("KR");
    expect(resolveTeamFlag("G2 Esports", lookup)).toBe("EU");
  });
});
