import { describe, expect, it } from "vitest";
import {
  expandLcsWithBrazilianGuests,
  resolveOfficialLeagueChampion,
} from "@/lib/lol/lcs-br-guests";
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

  it("se um time BR convidado vencer a final da LCS, o título oficial vai para o americano melhor colocado", () => {
    const tl = makeTeam("tl", "Team Liquid", "TL", "LCS");
    const c9 = makeTeam("c9", "Cloud9", "C9", "LCS");
    const intz: Team = {
      ...makeTeam("intz", "INTZ", "ITZ", "CBLOL"),
      guestInLeague: true,
      originRegion: "BR",
    };
    const liberty: Team = {
      ...makeTeam("lib", "Liberty", "LBR", "CBLOL"),
      guestInLeague: true,
      originRegion: "BR",
    };

    // Caso 1: INTZ (BR convidado) vence Team Liquid (NA) na final -> Team Liquid leva o título!
    const phasesBrVsNa: Championship["phases"] = [
      {
        id: "p1",
        name: "Playoffs",
        kind: "bracket",
        config: { kind: "bracket", slots: 2, type: "single", defaultBestOf: 5, finalBestOf: 5, bracketReset: false },
        matches: [
          { id: "f1", round: 0, slot: 0, teamAId: "intz", teamBId: "tl", scoreA: 3, scoreB: 2, winnerId: "intz", bestOf: 5 },
        ],
      },
    ];
    const res1 = resolveOfficialLeagueChampion([tl, intz], phasesBrVsNa, intz);
    expect(res1.guestWinner?.name).toBe("INTZ");
    expect(res1.officialChampion?.name).toBe("Team Liquid");

    // Caso 2: Final 100% BR convidado (INTZ vs Liberty) -> semifinalista NA melhor colocado (TL) leva o título!
    const phasesTwoGuests: Championship["phases"] = [
      {
        id: "p1",
        name: "Playoffs",
        kind: "bracket",
        config: { kind: "bracket", slots: 4, type: "single", defaultBestOf: 5, finalBestOf: 5, bracketReset: false },
        matches: [
          { id: "s1", round: 0, slot: 0, teamAId: "intz", teamBId: "tl", scoreA: 3, scoreB: 2, winnerId: "intz", bestOf: 5 },
          { id: "s2", round: 0, slot: 1, teamAId: "lib", teamBId: "c9", scoreA: 3, scoreB: 0, winnerId: "lib", bestOf: 5 },
          { id: "f1", round: 1, slot: 0, teamAId: "intz", teamBId: "lib", scoreA: 3, scoreB: 1, winnerId: "intz", bestOf: 5 },
        ],
      },
    ];
    const res2 = resolveOfficialLeagueChampion([tl, c9, intz, liberty], phasesTwoGuests, intz);
    expect(res2.guestWinner?.name).toBe("INTZ");
    expect(res2.officialChampion?.guestInLeague).toBeFalsy();
    expect(res2.officialChampion?.name).toBe("Team Liquid");

    // Caso 3: Final americana normal (C9 vence TL) -> C9 mantém o título!
    const res3 = resolveOfficialLeagueChampion([tl, c9], [
      {
        id: "p1",
        name: "Playoffs",
        kind: "bracket",
        config: { kind: "bracket", slots: 2, type: "single", defaultBestOf: 5, finalBestOf: 5, bracketReset: false },
        matches: [
          { id: "f1", round: 0, slot: 0, teamAId: "c9", teamBId: "tl", scoreA: 3, scoreB: 1, winnerId: "c9", bestOf: 5 },
        ],
      },
    ], c9);
    expect(res3.guestWinner).toBeNull();
    expect(res3.officialChampion?.name).toBe("Cloud9");
  });
});
