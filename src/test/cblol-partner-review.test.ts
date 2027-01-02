import { describe, expect, it } from "vitest";
import {
  evaluateDeservingGuestTeams,
  evaluateUnderperformingPartners,
} from "../lib/lol/cblol-partner-review";
import type { CareerLedger, Championship, Match, Team } from "../lib/lol/types";

const EMPTY_CAREER: CareerLedger = { lol: {}, cs2: {} };

function makeTeam(id: string, name: string, tag: string, isPartner = false): Team {
  return {
    id,
    name,
    tag,
    region: "BR",
    color: "#ffffff",
    isPartner,
    monthlyRevenueM: isPartner ? 17 : 8,
    roster: [],
  };
}

function makeMatches(teamAId: string, teamBId: string, winsA: number, winsB: number): Match[] {
  const list: Match[] = [];
  for (let i = 0; i < winsA; i++) {
    list.push({
      id: `m_${teamAId}_${teamBId}_a_${i}`,
      teamAId,
      teamBId,
      bestOf: 3,
      scoreA: 2,
      scoreB: 0,
      winnerId: teamAId,
    });
  }
  for (let i = 0; i < winsB; i++) {
    list.push({
      id: `m_${teamAId}_${teamBId}_b_${i}`,
      teamAId,
      teamBId,
      bestOf: 3,
      scoreA: 0,
      scoreB: 2,
      winnerId: teamBId,
    });
  }
  return list;
}

function makeChampionship(params: {
  teams: Team[];
  partnerTeamNames: string[];
  matches?: Match[];
  splitHistory?: Championship["splitHistory"];
}): Championship {
  return {
    id: "cblol_test",
    name: "CBLOL",
    game: "lol",
    region: "BR",
    season: "2026 Split 2",
    conferencesEnabled: true,
    partnerTeamNames: params.partnerTeamNames,
    teams: params.teams,
    phases: [
      {
        id: "p1",
        name: "Conferências",
        kind: "groups",
        config: {
          kind: "groups",
          groupCount: 1,
          doubleRoundRobin: true,
          qualifiersPerGroup: 5,
          bestOf: 3,
        },
        matches: params.matches ?? [],
        groups: [
          {
            id: "g_norte",
            name: "Conferência Norte",
            teamIds: params.teams.map((t) => t.id),
          },
        ],
      },
    ],
    splitHistory: params.splitHistory ?? [],
    updatedAt: Date.now(),
  };
}

describe("evaluateUnderperformingPartners", () => {
  it("não marca parceiras que estão jogando bem, medianas, em recuperação ou com poucos jogos", () => {
    const good = makeTeam("t_good", "Space", "SP", true);
    const mid = makeTeam("t_mid", "LOUD", "LLL", true);
    const recovering = makeTeam("t_rec", "paiN Gaming", "PNG", true);
    const tinySample = makeTeam("t_tiny", "FURIA", "FUR", true);
    const openBad = makeTeam("t_open", "Magic Squad", "MSQ", false);

    const champ = makeChampionship({
      teams: [good, mid, recovering, tinySample, openBad],
      partnerTeamNames: ["Space", "LOUD", "paiN Gaming", "FURIA"],
      matches: [
        ...makeMatches(good.id, openBad.id, 10, 2),
        ...makeMatches(mid.id, openBad.id, 5, 5),
        // Recovering partner: ruim no passado, mas 7V-2D (78%) no split atual!
        ...makeMatches(recovering.id, openBad.id, 7, 2),
        // Apenas 2 jogos disputados
        ...makeMatches(tinySample.id, openBad.id, 0, 2),
      ],
      splitHistory: [
        {
          splitLabel: "2026 Split 1",
          savedAt: new Date(Date.now() - 1000).toISOString(),
          records: {
            space: { w: 12, l: 2 },
            loud: { w: 7, l: 7 },
            "pain gaming": { w: 2, l: 12 },
            "magic squad": { w: 1, l: 13 },
          },
        },
        {
          splitLabel: "2025 Split 2",
          savedAt: new Date(Date.now() - 2000).toISOString(),
          records: {
            space: { w: 11, l: 3 },
            loud: { w: 6, l: 8 },
            "pain gaming": { w: 3, l: 11 },
            "magic squad": { w: 2, l: 12 },
          },
        },
      ],
    });

    const confMap = new Map(champ.teams.map((t) => [t.id, "Conferência Norte"]));
    const flagged = evaluateUnderperformingPartners({
      championship: champ,
      career: EMPTY_CAREER,
      conferenceOf: confMap,
    });

    expect(flagged).toHaveLength(0);
  });

  it("marca apenas parceiras realmente em má fase e ordena críticas antes de alertas", () => {
    const good = makeTeam("t_good", "Space", "SP", true);
    const critical = makeTeam("t_crit", "KaBuM! Esports", "KBM", true);
    const warning = makeTeam("t_warn", "Vivo Keyd Stars", "VKS", true);
    const nonPartnerTerrible = makeTeam("t_open", "Corinthians", "COR", false);

    const champ = makeChampionship({
      teams: [good, critical, warning, nonPartnerTerrible],
      partnerTeamNames: ["Space", "KaBuM! Esports", "Vivo Keyd Stars"],
      matches: [
        ...makeMatches(good.id, nonPartnerTerrible.id, 9, 1),
        ...makeMatches(critical.id, good.id, 2, 10),
        ...makeMatches(warning.id, good.id, 4, 6),
      ],
      splitHistory: [
        {
          splitLabel: "2026 Split 1",
          savedAt: new Date(Date.now() - 1000).toISOString(),
          records: {
            space: { w: 12, l: 2 },
            "kabum! esports": { w: 3, l: 11 },
            "vivo keyd stars": { w: 4, l: 8 },
            corinthians: { w: 0, l: 14 },
          },
        },
        {
          splitLabel: "2025 Split 2",
          savedAt: new Date(Date.now() - 2000).toISOString(),
          records: {
            space: { w: 11, l: 3 },
            "kabum! esports": { w: 4, l: 10 },
            "vivo keyd stars": { w: 6, l: 6 },
            corinthians: { w: 1, l: 13 },
          },
        },
      ],
    });

    const confMap = new Map(champ.teams.map((t) => [t.id, "Conferência Norte"]));
    const flagged = evaluateUnderperformingPartners({
      championship: champ,
      career: EMPTY_CAREER,
      conferenceOf: confMap,
    });

    expect(flagged.map((r) => r.team.name)).toEqual(["KaBuM! Esports", "Vivo Keyd Stars"]);
    expect(flagged[0].severity).toBe("critical");
    expect(flagged[0].winRatePct).toBeLessThan(36);
    expect(flagged[1].severity).toBe("warning");
    expect(flagged[1].winRatePct).toBeLessThan(43);
    // Não inclui Space (boa) nem Corinthians (não-parceira)
    expect(flagged.some((r) => r.team.name === "Space")).toBe(false);
    expect(flagged.some((r) => r.team.name === "Corinthians")).toBe(false);
  });
});

describe("evaluateDeservingGuestTeams", () => {
  it("marca apenas convidadas em grande fase, ordenando elite antes de forte e ignorando parceiras/ruins", () => {
    const alreadyPartner = makeTeam("t_partner", "LOUD", "LLL", true);
    const eliteGuest = makeTeam("t_elite", "Magic Squad", "MGS", false);
    const strongGuest = makeTeam("t_strong", "Corinthians", "COR", false);
    const badGuest = makeTeam("t_bad", "Sharks", "SHK", false);
    const tinyGuest = makeTeam("t_tiny", "ODDIK", "ODK", false);
    const slumpGuest = makeTeam("t_slump", "Legacy BR", "LGC", false);

    const champ = makeChampionship({
      teams: [alreadyPartner, eliteGuest, strongGuest, badGuest, tinyGuest, slumpGuest],
      partnerTeamNames: ["LOUD"],
      matches: [
        ...makeMatches(alreadyPartner.id, badGuest.id, 10, 1),
        ...makeMatches(eliteGuest.id, badGuest.id, 10, 2),
        ...makeMatches(strongGuest.id, badGuest.id, 7, 4),
        // poucos jogos
        ...makeMatches(tinyGuest.id, badGuest.id, 2, 0),
        // foi bem no passado mas está em má fase no split atual (2V-6D = 25%)
        ...makeMatches(slumpGuest.id, alreadyPartner.id, 2, 6),
      ],
      splitHistory: [
        {
          splitLabel: "2026 Split 1",
          savedAt: new Date(Date.now() - 1000).toISOString(),
          records: {
            loud: { w: 12, l: 2 },
            "magic squad": { w: 11, l: 3 },
            corinthians: { w: 8, l: 6 },
            sharks: { w: 2, l: 12 },
            "legacy br": { w: 11, l: 3 },
          },
        },
        {
          splitLabel: "2025 Split 2",
          savedAt: new Date(Date.now() - 2000).toISOString(),
          records: {
            loud: { w: 11, l: 3 },
            "magic squad": { w: 10, l: 4 },
            corinthians: { w: 7, l: 7 },
            sharks: { w: 3, l: 11 },
            "legacy br": { w: 10, l: 4 },
          },
        },
      ],
    });

    const confMap = new Map(champ.teams.map((t) => [t.id, "Conferência Norte"]));
    const deserving = evaluateDeservingGuestTeams({
      championship: champ,
      career: EMPTY_CAREER,
      conferenceOf: confMap,
    });

    expect(deserving.map((r) => r.team.name)).toEqual(["Magic Squad", "Corinthians"]);
    expect(deserving[0].tier).toBe("elite");
    expect(deserving[0].winRatePct).toBeGreaterThanOrEqual(62);
    expect(deserving[1].tier).toBe("strong");
    expect(deserving[1].winRatePct).toBeGreaterThanOrEqual(56);
    // Ignora parceira, ruim, amostra pequena e má fase atual
    expect(deserving.some((r) => r.team.name === "LOUD")).toBe(false);
    expect(deserving.some((r) => r.team.name === "Sharks")).toBe(false);
    expect(deserving.some((r) => r.team.name === "ODDIK")).toBe(false);
    expect(deserving.some((r) => r.team.name === "Legacy BR")).toBe(false);
  });
});
