import { describe, expect, it } from "vitest";
import { buildCs2InitialCareer, buildCs2SeedChampionships, getCs2TeamRoster } from "@/lib/lol/cs2-seed";
import { computeRegionSlots, getOfficialRegionRanking, normalizeRegion, phaseTeamIdsInOrder, regionProfile } from "@/lib/lol/international";
import { ensureRoster } from "@/lib/lol/players";
import { getCs2OfficialLogo } from "@/lib/lol/cs2-logos";
import { getOfficialLogo } from "@/lib/lol/official-logos";

describe("Circuito CS2 importado", () => {
  it("resolve os escudos de CS2 por nome ou sigla exatos antes de nomes parecidos de LoL", () => {
    expect(getCs2OfficialLogo("9 Pandas", "9P")).toContain("9Pandas_Fearless_allmode.png");
    expect(getCs2OfficialLogo("Talon", "TLN")).toContain("Talon_Esports_2019_allmode.png");
    expect(getCs2OfficialLogo("Rare Atom", "RA")).toContain("Rare_Atom_full_allmode.png");
    expect(getCs2OfficialLogo("KRÜ", "KRU")).toContain("KRU_Esports_full_darkmode.png");
  });

  it("não associa os novos escudos de CS2 a nomes compostos ou times de LoL", () => {
    expect(getCs2OfficialLogo("9 Pandas Academy")).toBeUndefined();
    expect(getOfficialLogo("9 Pandas", "9P")).toBeUndefined();
    expect(getOfficialLogo("PSG Talon", "PSG")).toContain("PSG_Talonlogo_std.png");
  });

  it("inclui os novos escudos no ranking e nos campeonatos iniciais de CS2", () => {
    expect(buildCs2InitialCareer().teams["9 pandas"].logo).toContain("9Pandas_Fearless_allmode.png");
    const ence = buildCs2SeedChampionships()[0].teams.find(t => t.name === "ENCE");
    expect(ence?.logo).toContain("ENCE_2020_full_darkmode.png");
  });

  it("mantém as cinco regiões de CS2 separadas das seis ligas de LoL", () => {
    expect(getOfficialRegionRanking({}, "cs2").map(r => r.region).sort()).toEqual(["ASIA", "CIS", "EU", "NA", "SA"]);
    expect(getOfficialRegionRanking({}, "lol").map(r => r.region).sort()).toEqual(["CBLOL", "LCK", "LCP", "LCS", "LEC", "LPL"]);
    expect(normalizeRegion("BR", "cs2")).toBe("SA");
    expect(normalizeRegion("BR", "lol")).toBe("CBLOL");
  });

  it("não converte regiões de CS2 em ligas de LoL nas vagas e perfis", () => {
    const slots = computeRegionSlots({}, "cs2", ["EU", "NA", "BR"]);
    expect([...slots.keys()].sort()).toEqual(["ASIA", "CIS", "EU", "NA", "SA"]);
    expect(regionProfile("EU", {}, "cs2").region).toBe("EU");
  });

  it("isola os pontos do ranking mesmo quando a organização joga os dois jogos", () => {
    const ledger = {
      lol: { furia: { name: "FURIA", region: "BR", points: 77, titles: 2, played: 3, wins: 3, losses: 0 } },
      cs2: { furia: { name: "FURIA", region: "BR", points: 123, titles: 1, played: 2, wins: 2, losses: 0 } },
    };
    expect(getOfficialRegionRanking(ledger, "cs2").find(r => r.region === "SA")?.points).toBe(123);
    expect(getOfficialRegionRanking(ledger, "lol").find(r => r.region === "CBLOL")?.points).toBe(77);
  });

  it("inclui 104 equipes no ranking inicial", () => {
    expect(Object.keys(buildCs2InitialCareer().teams)).toHaveLength(104);
  });

  it("distribui 32 equipes dos Majors em três estágios suíços", () => {
    const majors = buildCs2SeedChampionships().filter(c => /Major/.test(c.name));
    expect(majors).toHaveLength(2);
    for (const c of majors) {
      expect(c.teams).toHaveLength(32);
      expect(c.phases.map(p => p.kind)).toEqual(["swiss", "swiss", "swiss", "bracket"]);
      expect(phaseTeamIdsInOrder(c.phases[0])).toHaveLength(16);
      expect(c.phases[1].directTeamIds).toEqual(c.teams.slice(8, 16).map(t => t.id));
      expect(c.phases[2].directTeamIds).toEqual(c.teams.slice(0, 8).map(t => t.id));
      for (const phase of c.phases.slice(0, 3)) {
        expect(phase.advanceCount).toBe(8);
        expect(phase.config).toMatchObject({ defaultBestOf: 1, deciderBestOf: 3, winsToAdvance: 3, lossesToEliminate: 3 });
      }
    }
  });

  it("usa o elenco de CS2 da FURIA", () => {
    expect(getCs2TeamRoster("FURIA")?.map(p => p.ign)).toEqual(["YEKINDAR", "yuurih", "KSCERATO", "molodoy", "FalleN"]);
    const furia = buildCs2SeedChampionships()[0].teams.find(t => t.name === "FURIA");
    expect(furia).toBeDefined();
    if (!furia) throw new Error("FURIA ausente");
    expect(ensureRoster(furia)).toBe(furia.roster);
  });

  it("classifica dois times por grupo no IEM Rio e quatro na liga sul-americana", () => {
    const circuit = buildCs2SeedChampionships();
    expect(circuit.find(c => c.name === "IEM Rio 2026")?.phases[0].config).toMatchObject({ groupCount: 2, qualifiersPerGroup: 2 });
    expect(circuit.find(c => c.name === "Liga Sul-Americana CS2")?.phases[0].config).toMatchObject({ groupCount: 1, qualifiersPerGroup: 4 });
  });
});