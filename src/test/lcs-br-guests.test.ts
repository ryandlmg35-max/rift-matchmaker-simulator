import { describe, expect, it } from "vitest";
import { expandLcsWithBrazilianGuests } from "@/lib/lol/lcs-br-guests";
import { generateCblolApplications } from "@/lib/lol/cblol-applicants";
import { buildTeamFlagLookup, resolveTeamFlag } from "@/lib/lol/team-flag";
import type { Championship, Team } from "@/lib/lol/types";

function makeTeam(id: string, name: string, tag: string, region: string): Team {
  return {
    id,
    name,
    tag,
    region,
    roster: [
      { id: `${id}-t`, ign: `${tag}Top`, role: "top", country: region === "LCS" ? "US" : "BR", age: 21, attrs: { mechanics: 78, gameIq: 78, clutch: 76 } },
      { id: `${id}-j`, ign: `${tag}Jg`, role: "jungle", country: region === "LCS" ? "US" : "BR", age: 21, attrs: { mechanics: 78, gameIq: 78, clutch: 76 } },
      { id: `${id}-m`, ign: `${tag}Mid`, role: "mid", country: region === "LCS" ? "US" : "BR", age: 21, attrs: { mechanics: 78, gameIq: 78, clutch: 76 } },
      { id: `${id}-a`, ign: `${tag}Adc`, role: "adc", country: region === "LCS" ? "US" : "BR", age: 21, attrs: { mechanics: 78, gameIq: 78, clutch: 76 } },
      { id: `${id}-s`, ign: `${tag}Sup`, role: "support", country: region === "LCS" ? "US" : "BR", age: 21, attrs: { mechanics: 78, gameIq: 78, clutch: 76 } },
    ],
  };
}

describe("LCS Brazilian guest teams", () => {
  it("expande LCS para 12 com times BR fora do CBLOL, mantém bandeira/jogadores BR e continua pedindo vaga no CBLOL", () => {
    const lcsTeams = Array.from({ length: 8 }, (_, i) =>
      makeTeam(`na-${i}`, `NA Team ${i + 1}`, `NA${i + 1}`, "LCS"),
    );
    const lcs: Championship = {
      id: "lcs-1",
      name: "LCS",
      season: "2063 - 1",
      game: "lol",
      region: "LCS",
      teams: lcsTeams,
      phases: [
        {
          id: "p-reg",
          name: "Temporada Regular",
          kind: "groups",
          config: {
            kind: "groups",
            groupCount: 1,
            qualifiersPerGroup: 6,
            bestOf: 3,
            doubleRoundRobin: false,
          },
          groups: [{ id: "g1", name: "Temporada Regular", teamIds: lcsTeams.map((t) => t.id) }],
          matches: [],
        },
      ],
    };

    const cblol: Championship = {
      id: "cblol-1",
      name: "CBLOL",
      season: "2063 - 1",
      game: "lol",
      region: "CBLOL",
      teams: [
        makeTeam("br-1", "LOUD", "LLL", "CBLOL"),
        makeTeam("br-2", "paiN Gaming", "PNG", "CBLOL"),
      ],
      formerTeams: [makeTeam("br-former", "INTZ", "ITZ", "CBLOL")],
      phases: [],
    };

    const expanded = expandLcsWithBrazilianGuests({
      lcsChamp: lcs,
      allChampionships: [lcs, cblol],
      targetTotal: 12,
    });

    expect(expanded.updated.teams).toHaveLength(12);
    expect(expanded.addedTeams).toHaveLength(4);
    expect(expanded.rebuiltSchedule).toBe(true);
    // 12 times round-robin simples -> 66 partidas
    expect(expanded.updated.phases[0].matches).toHaveLength(66);

    // Não pode puxar quem já está no CBLOL
    const addedNames = new Set(expanded.addedTeams.map((t) => t.name.toLowerCase()));
    expect(addedNames.has("loud")).toBe(false);
    expect(addedNames.has("pain gaming")).toBe(false);
    expect(addedNames.has("intz")).toBe(true);

    // Todos os convidados mantêm identidade BR (region CBLOL, originRegion BR, jogadores BR)
    for (const gt of expanded.addedTeams) {
      expect(gt.guestInLeague).toBe(true);
      expect(gt.originRegion).toBe("BR");
      expect(gt.region).toBe("CBLOL");
      const starters = (gt.roster ?? []).filter((p) => !p.sub);
      expect(starters.length).toBeGreaterThanOrEqual(5);
      for (const p of starters) {
        expect(p.country).toBe("BR");
      }
    }

    // Bandeira no lookup precisa ser BR (nunca US) mesmo jogando na LCS!
    const flagLookup = buildTeamFlagLookup({
      championships: [expanded.updated, cblol],
      game: "lol",
    });
    for (const gt of expanded.addedTeams) {
      expect(resolveTeamFlag(gt.name, flagLookup, gt.originRegion ?? gt.region)).toBe("BR");
    }

    // Os convidados BR na LCS continuam mandando pedido para entrar no CBLOL!
    const apps = generateCblolApplications({
      championship: cblol,
      career: {},
      championships: [cblol, expanded.updated],
      splitKey: "test-split",
    });
    const lcsGuestApps = apps.applications.filter(
      (a) => a.originLabel === "Convidado BR na LCS",
    );
    expect(lcsGuestApps.length).toBeGreaterThan(0);
    expect(addedNames.has(lcsGuestApps[0].name.toLowerCase())).toBe(true);
  });

  it("não reconstrói o calendário se a fase de grupos já tiver jogos disputados", () => {
    const lcsTeams = Array.from({ length: 8 }, (_, i) =>
      makeTeam(`na-${i}`, `NA Team ${i + 1}`, `NA${i + 1}`, "LCS"),
    );
    const lcs: Championship = {
      id: "lcs-2",
      name: "LCS",
      season: "2063 - 1",
      game: "lol",
      region: "LCS",
      teams: lcsTeams,
      phases: [
        {
          id: "p-reg",
          name: "Temporada Regular",
          kind: "groups",
          config: {
            kind: "groups",
            groupCount: 1,
            qualifiersPerGroup: 6,
            bestOf: 3,
            doubleRoundRobin: false,
          },
          groups: [{ id: "g1", name: "Temporada Regular", teamIds: lcsTeams.map((t) => t.id) }],
          matches: [
            {
              id: "m1",
              groupId: "g1",
              round: 1,
              slot: 0,
              teamAId: "na-0",
              teamBId: "na-1",
              scoreA: 2,
              scoreB: 0,
              winnerId: "na-0",
              bestOf: 3,
            },
          ],
        },
      ],
    };

    const expanded = expandLcsWithBrazilianGuests({
      lcsChamp: lcs,
      allChampionships: [lcs],
      targetTotal: 10,
    });
    expect(expanded.updated.teams).toHaveLength(10);
    expect(expanded.addedTeams).toHaveLength(2);
    expect(expanded.rebuiltSchedule).toBe(false);
    expect(expanded.updated.phases[0].matches).toHaveLength(1);
    expect(expanded.updated.phases[0].matches[0].winnerId).toBe("na-0");
  });
});
