import { describe, expect, it } from "vitest";
import {
  computeCblolDominanceProfile,
  generateCblolApplications,
} from "@/lib/lol/cblol-applicants";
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

describe("Expansão de investidores e pedidos de entrada no CBLOL", () => {
  it("quando o CBLOL domina há anos (títulos internacionais), dispara era de dinastia com 10 propostas e megacorporações entrando pesado", () => {
    const champ = makeCblolChamp();
    const dynastyCareer: CareerLedger = {
      lol: {
        space: {
          name: "Space",
          tag: "SPC",
          region: "CBLOL",
          points: 900,
          rating: 96,
          wins: 80,
          losses: 10,
          played: 90,
          titles: 8,
        },
      },
      cs2: {},
      seen: {},
      titles: [
        {
          champName: "Mundial (Worlds) 2026",
          label: "2026",
          teamName: "Space",
          teamTag: "SPC",
          at: "2026-10-20",
          game: "lol",
        },
        {
          champName: "MSI 2027",
          label: "2027",
          teamName: "Space",
          teamTag: "SPC",
          at: "2027-06-20",
          game: "lol",
        },
        {
          champName: "Mundial (Worlds) 2028",
          label: "2028",
          teamName: "paiN Gaming",
          teamTag: "PNG",
          at: "2028-10-20",
          game: "lol",
        },
      ],
    };

    const { dominance, applications } = generateCblolApplications({
      championship: champ,
      career: dynastyCareer,
      championships: [champ],
      splitKey: "cblol_2029|w0",
    });

    expect(dominance.eraTier).toBe("dynasty");
    expect(dominance.maxApplicantsPerSplit).toBe(10);
    expect(applications.length).toBe(10);

    const megacorps = applications.filter((a) => a.tier === "megacorp");
    const midCompanies = applications.filter((a) => a.tier === "mid_company");
    const otherEsports = applications.filter((a) => a.tier === "other_esports");
    const smallCompanies = applications.filter((a) => a.tier === "small_company");
    const brAcademy = applications.filter((a) => a.tier === "br_academy");

    expect(megacorps.length).toBe(3);
    expect(midCompanies.length).toBe(2);
    expect(otherEsports.length).toBe(2);
    expect(smallCompanies.length).toBe(1);
    expect(brAcademy.length).toBe(2);

    // Megacorps chegam muito mais pesadas financeiramente e no Draft que empresas menores
    const avgMegaBudget = megacorps.reduce((s, a) => s + a.startingBudgetK, 0) / megacorps.length;
    const avgSmallBudget = smallCompanies.reduce((s, a) => s + a.startingBudgetK, 0) / smallCompanies.length;
    expect(avgMegaBudget).toBeGreaterThanOrEqual(85_000);
    expect(avgMegaBudget).toBeGreaterThan(avgSmallBudget * 4);
    expect(megacorps.every((m) => m.monthlyRevenueM >= 18 && m.draftOvrBonus >= 3)).toBe(true);
  });

  it("nunca sugere time que já está no CBLOL, não gera duplicatas e escala de 6 para 10 conforme prestígio", () => {
    const champ = makeCblolChamp();
    const normalCareer: CareerLedger = { lol: {}, cs2: {}, seen: {} };

    const normalProfile = computeCblolDominanceProfile({
      career: normalCareer,
      championships: [champ],
    });
    expect(normalProfile.eraTier).toBe("normal");
    expect(normalProfile.maxApplicantsPerSplit).toBe(6);

    const { applications } = generateCblolApplications({
      championship: champ,
      career: normalCareer,
      championships: [champ],
      splitKey: "cblol_normal|w1",
    });

    expect(applications.length).toBe(6);
    const keys = applications.map((a) => a.key);
    expect(new Set(keys).size).toBe(applications.length);

    // Nenhum time já presente na liga (Space, paiN Gaming, LOUD, FURIA) aparece pedindo vaga
    const banned = ["space", "pain gaming", "loud", "furia"];
    for (const app of applications) {
      expect(banned).not.toContain(app.name.trim().toLowerCase());
    }
  });
});
