import { describe, expect, it } from "vitest";
import {
  computeCblolDominanceProfile,
  generateCblolApplications,
} from "@/lib/lol/cblol-applicants";
import { syncBrTier2WithCblol } from "@/lib/lol/br-tier2";
import type { CareerLedger, Championship } from "@/lib/lol/types";

function makeCblolChamp(): Championship {
  return {
    id: "cblol_2029",
    game: "lol",
    name: "CBLOL 2029",
    season: "Split 1",
    region: "CBLOL",
    teams: [
      { id: "t1", name: "Space", tag: "SPC", color: "#2563eb", region: "CBLOL" },
      { id: "t2", name: "paiN Gaming", tag: "PNG", color: "#e11d48", region: "CBLOL" },
      { id: "t3", name: "LOUD", tag: "LLL", color: "#16a34a", region: "CBLOL" },
      { id: "t4", name: "FURIA", tag: "FUR", color: "#000000", region: "CBLOL" },
    ],
    phases: [],
    updatedAt: 1,
  };
}

describe("Pedidos de entrada no CBLOL (somente Top 7 independente do Tier 2 BR)", () => {
  it("retorna exatamente os 7 clubes independentes do Tier 2 BR, sem empresas externas nem Academies", () => {
    const base = makeCblolChamp();
    const brTier2 = syncBrTier2WithCblol({ cblolChamp: base });
    const champ: Championship = { ...base, brTier2 };
    const career: CareerLedger = { lol: {}, cs2: {}, seen: {} };

    const { dominance, applications } = generateCblolApplications({
      championship: champ,
      career,
      championships: [champ],
      splitKey: "cblol_2029|w0",
    });

    expect(dominance.maxApplicantsPerSplit).toBe(7);
    expect(applications).toHaveLength(7);

    // Zero empresas externas (megacorp / mid_company / small_company) e zero Academies
    expect(applications.every((a) => a.tier === "br_academy")).toBe(true);
    expect(applications.every((a) => a.originLabel.startsWith("Top 7 Tier 2 BR"))).toBe(true);
    expect(applications.some((a) => /\b(academy|trainee)\b/i.test(a.name))).toBe(false);

    // Sem duplicatas e sem clubes já presentes no CBLOL
    const keys = applications.map((a) => a.key);
    expect(new Set(keys).size).toBe(7);
    const banned = ["space", "pain gaming", "loud", "furia"];
    for (const app of applications) {
      expect(banned).not.toContain(app.name.trim().toLowerCase());
    }
  });

  it("sem Tier 2 BR sincronizado, não inventa empresas nem pedidos externos", () => {
    const champ = makeCblolChamp();
    const normalCareer: CareerLedger = { lol: {}, cs2: {}, seen: {} };

    const normalProfile = computeCblolDominanceProfile({
      career: normalCareer,
      championships: [champ],
    });
    expect(normalProfile.maxApplicantsPerSplit).toBe(7);

    const { applications } = generateCblolApplications({
      championship: champ,
      career: normalCareer,
      championships: [champ],
      splitKey: "cblol_normal|w1",
    });
    expect(applications).toHaveLength(0);
  });
});
