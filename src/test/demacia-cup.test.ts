import { describe, expect, it } from "vitest";
import {
  buildDemaciaCupPhases,
  ensureDefaultLoLInternationalChampionships,
  getDemaciaCupRegionQuotas,
  getDemaciaCupSlotsByRank,
  isDemaciaCupChampName,
  pickDemaciaCupTeams,
  rankLeagueTeamsWorstFirst,
} from "../lib/lol/circuit";
import { canonicalTournamentName } from "../lib/lol/international";
import type { CareerLedger, Championship, Match, Team } from "../lib/lol/types";

function makeTeam(id: string, name: string, region: string): Team {
  return {
    id,
    name,
    tag: name.slice(0, 3).toUpperCase(),
    region,
    game: "lol",
  };
}

/**
 * Cria uma liga local com `count` times onde `t0` é o campeão (melhor) e `t{count-1}` é o lanterna (pior),
 * com resultados reais na fase de grupos e mata-mata para os top 4.
 */
function makeCompletedLeague(region: string, count = 8): Championship {
  const teams: Team[] = Array.from({ length: count }, (_, i) =>
    makeTeam(`${region.toLowerCase()}-${i}`, `${region} Team ${i + 1}`, region),
  );

  // Fase de grupos: time de índice menor sempre vence o de índice maior (logo índice 0 = invicto, último = 0 vitórias)
  const groupMatches: Match[] = [];
  for (let i = 0; i < count; i++) {
    for (let j = i + 1; j < count; j++) {
      groupMatches.push({
        id: `${region}-g-${i}-${j}`,
        groupId: `${region}-grp-a`,
        teamAId: teams[i].id,
        teamBId: teams[j].id,
        scoreA: 2,
        scoreB: 0,
        winnerId: teams[i].id,
        bestOf: 3,
      });
    }
  }

  // Playoffs entre Top 4 (índices 0..3), com índice 0 campeão
  const playoffMatches: Match[] = [
    {
      id: `${region}-sf1`,
      round: 0,
      slot: 0,
      bracketSide: "upper",
      teamAId: teams[0].id,
      teamBId: teams[3].id,
      scoreA: 3,
      scoreB: 0,
      winnerId: teams[0].id,
      bestOf: 5,
    },
    {
      id: `${region}-sf2`,
      round: 0,
      slot: 1,
      bracketSide: "upper",
      teamAId: teams[1].id,
      teamBId: teams[2].id,
      scoreA: 3,
      scoreB: 1,
      winnerId: teams[1].id,
      bestOf: 5,
    },
    {
      id: `${region}-final`,
      round: 1,
      slot: 0,
      bracketSide: "grand",
      teamAId: teams[0].id,
      teamBId: teams[1].id,
      scoreA: 3,
      scoreB: 1,
      winnerId: teams[0].id,
      bestOf: 5,
    },
  ];

  return {
    id: `league-${region.toLowerCase()}`,
    name: `${region} 2026`,
    game: "lol",
    region,
    season: "2026",
    teams,
    phases: [
      {
        id: `${region}-p1`,
        name: "Fase de Grupos",
        kind: "groups",
        config: {
          kind: "groups",
          groupCount: 1,
          qualifiersPerGroup: 4,
          bestOf: 3,
          doubleRoundRobin: false,
        },
        groups: [
          {
            id: `${region}-grp-a`,
            name: "Grupo Único",
            teamIds: teams.map((t) => t.id),
          },
        ],
        matches: groupMatches,
      },
      {
        id: `${region}-p2`,
        name: "Playoffs",
        kind: "bracket",
        config: {
          kind: "bracket",
          slots: 4,
          type: "single",
          defaultBestOf: 5,
          finalBestOf: 5,
          bracketReset: false,
          mode: "auto",
        },
        matches: playoffMatches,
      },
    ],
  };
}

describe("Demacia Cup", () => {
  it("distribui vagas estritamente da melhor região do Hall da Fama (#1) até a pior (#6)", () => {
    expect([1, 2, 3, 4, 5, 6].map(getDemaciaCupSlotsByRank)).toEqual([5, 4, 3, 2, 1, 1]);

    const careerWithCblolOnTop: CareerLedger = {
      lol: {
        "cblol team 1": { name: "CBLOL Team 1", region: "CBLOL", points: 900, wins: 80, losses: 10, played: 90, titles: 12, rating: 99 },
        "lpl team 1": { name: "LPL Team 1", region: "LPL", points: 450, wins: 60, losses: 20, played: 80, titles: 5, rating: 90 },
        "lck team 1": { name: "LCK Team 1", region: "LCK", points: 300, wins: 50, losses: 25, played: 75, titles: 3, rating: 85 },
        "lec team 1": { name: "LEC Team 1", region: "LEC", points: 180, wins: 40, losses: 30, played: 70, titles: 2, rating: 80 },
        "lcs team 1": { name: "LCS Team 1", region: "LCS", points: 60, wins: 25, losses: 35, played: 60, titles: 0, rating: 72 },
        "lcp team 1": { name: "LCP Team 1", region: "LCP", points: 20, wins: 15, losses: 40, played: 55, titles: 0, rating: 65 },
      },
      international: {
        lol: {
          CBLOL: { name: "CBLOL", region: "CBLOL", points: 600, wins: 50, losses: 10, played: 60, titles: 8 },
          LPL: { name: "LPL", region: "LPL", points: 300, wins: 40, losses: 20, played: 60, titles: 3 },
          LCK: { name: "LCK", region: "LCK", points: 200, wins: 30, losses: 25, played: 55, titles: 2 },
          LEC: { name: "LEC", region: "LEC", points: 100, wins: 22, losses: 30, played: 52, titles: 1 },
          LCS: { name: "LCS", region: "LCS", points: 20, wins: 12, losses: 34, played: 46, titles: 0 },
          LCP: { name: "LCP", region: "LCP", points: 0, wins: 8, losses: 38, played: 46, titles: 0 },
        },
      },
    };

    const quotas = getDemaciaCupRegionQuotas(careerWithCblolOnTop);
    expect(quotas[0]).toEqual({ region: "CBLOL", rank: 1, quota: 5 });
    expect(quotas[1]).toEqual({ region: "LPL", rank: 2, quota: 4 });
    expect(quotas[2]).toEqual({ region: "LCK", rank: 3, quota: 3 });
    expect(quotas[3]).toEqual({ region: "LEC", rank: 4, quota: 2 });
    expect(quotas[4].quota).toBe(1);
    expect(quotas[5].quota).toBe(1);
    expect(quotas.reduce((acc, q) => acc + q.quota, 0)).toBe(16);
  });

  it("identifica automaticamente os piores times do split em cada liga local e puxa 16 equipes no total", () => {
    const career: CareerLedger = {
      lol: {
        "cblol team 1": { name: "CBLOL Team 1", region: "CBLOL", points: 800, wins: 70, losses: 10, played: 80, titles: 10, rating: 95 },
        "lpl team 1": { name: "LPL Team 1", region: "LPL", points: 500, wins: 55, losses: 15, played: 70, titles: 5, rating: 90 },
        "lck team 1": { name: "LCK Team 1", region: "LCK", points: 320, wins: 45, losses: 20, played: 65, titles: 3, rating: 86 },
        "lec team 1": { name: "LEC Team 1", region: "LEC", points: 180, wins: 35, losses: 25, played: 60, titles: 1, rating: 80 },
        "lcs team 1": { name: "LCS Team 1", region: "LCS", points: 40, wins: 20, losses: 30, played: 50, titles: 0, rating: 72 },
        "lcp team 1": { name: "LCP Team 1", region: "LCP", points: 10, wins: 10, losses: 35, played: 45, titles: 0, rating: 65 },
      },
      international: {
        lol: {
          CBLOL: { name: "CBLOL", region: "CBLOL", points: 600, wins: 50, losses: 10, played: 60, titles: 8 },
          LPL: { name: "LPL", region: "LPL", points: 300, wins: 40, losses: 20, played: 60, titles: 3 },
          LCK: { name: "LCK", region: "LCK", points: 200, wins: 30, losses: 25, played: 55, titles: 2 },
          LEC: { name: "LEC", region: "LEC", points: 100, wins: 22, losses: 30, played: 52, titles: 1 },
          LCS: { name: "LCS", region: "LCS", points: 20, wins: 12, losses: 34, played: 46, titles: 0 },
          LCP: { name: "LCP", region: "LCP", points: 0, wins: 8, losses: 38, played: 46, titles: 0 },
        },
      },
    };

    const leagues = [
      makeCompletedLeague("CBLOL", 10),
      makeCompletedLeague("LPL", 10),
      makeCompletedLeague("LCK", 10),
      makeCompletedLeague("LEC", 10),
      makeCompletedLeague("LCS", 8),
      makeCompletedLeague("LCP", 8),
    ];

    // Verifica que o lanterna (Team 10) é o primeiro da lista worst-first e o campeão (Team 1) é o último
    const worstCblol = rankLeagueTeamsWorstFirst(leagues[0], career);
    expect(worstCblol[0].name).toBe("CBLOL Team 10");
    expect(worstCblol[worstCblol.length - 1].name).toBe("CBLOL Team 1");

    const { teams, breakdown } = pickDemaciaCupTeams(leagues, career);
    expect(teams).toHaveLength(16);

    const cblolRow = breakdown.find((b) => b.region === "CBLOL")!;
    expect(cblolRow.quota).toBe(5);
    expect(cblolRow.pulled.map((t) => t.name)).toEqual([
      "CBLOL Team 10",
      "CBLOL Team 9",
      "CBLOL Team 8",
      "CBLOL Team 7",
      "CBLOL Team 6",
    ]);

    const lcpRow = breakdown.find((b) => b.region === "LCP")!;
    expect(lcpRow.quota).toBe(1);
    expect(lcpRow.pulled.map((t) => t.name)).toEqual(["LCP Team 8"]);

    // Nenhum campeão regional (Team 1) foi puxado
    expect(teams.some((t) => t.name.endsWith("Team 1"))).toBe(false);
  });

  it("cria e preenche automaticamente a Demacia Cup no ensureDefaultLoLInternationalChampionships sem vazar para CS2", () => {
    const leagues = [
      makeCompletedLeague("LCK", 10),
      makeCompletedLeague("LPL", 10),
      makeCompletedLeague("LEC", 10),
      makeCompletedLeague("LCS", 8),
      makeCompletedLeague("CBLOL", 10),
      makeCompletedLeague("LCP", 8),
    ];
    const cs2Champ: Championship = {
      id: "cs2-major",
      name: "PGL Major 2026",
      game: "cs2",
      region: "Internacional",
      teams: [makeTeam("cs-1", "FURIA CS", "SA")],
      phases: [],
    };

    const seeded = ensureDefaultLoLInternationalChampionships([...leagues, cs2Champ], undefined, 2026);
    const demacia = seeded.find((c) => isDemaciaCupChampName(c.name));
    expect(demacia).toBeDefined();
    expect(demacia?.game).toBe("lol");
    expect(demacia?.isInternational).toBe(true);
    expect(demacia?.teams).toHaveLength(16);
    expect(demacia?.phases).toHaveLength(2);
    expect(demacia?.phases[0].kind).toBe("groups");
    expect(demacia?.phases[0].groups).toHaveLength(4);
    expect(demacia?.phases[0].matches.length).toBeGreaterThan(0);
    expect(demacia?.phases[1].kind).toBe("bracket");

    // CS2 permanece intocado
    const cs2After = seeded.find((c) => c.id === "cs2-major");
    expect(cs2After?.teams).toHaveLength(1);
  });

  it("gera fases coerentes e nome canônico oficial da Demacia Cup", () => {
    expect(isDemaciaCupChampName("Demacia Cup 2026")).toBe(true);
    expect(canonicalTournamentName("Demacia Cup 2029")).toBe("Demacia Cup");

    const sixteen = Array.from({ length: 16 }, (_, i) => makeTeam(`t-${i}`, `Time ${i + 1}`, "CBLOL"));
    const phases = buildDemaciaCupPhases(sixteen);
    expect(phases[0].groups).toHaveLength(4);
    expect(phases[0].advanceCount).toBe(8);
    expect(phases[0].matches).toHaveLength(24); // 4 grupos × 6 jogos (round-robin simples de 4)
    expect(phases[1].kind).toBe("bracket");
  });
});
