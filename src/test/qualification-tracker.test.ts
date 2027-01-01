import { describe, expect, it } from "vitest";
import { computeChampionshipRanking } from "@/lib/lol/championship-standings";
import {
  computeBracketWorstFinishMap,
  computeQualificationStatuses,
  detectLeagueQualificationContext,
  SEASON_TOURNAMENT_ORDER,
} from "@/lib/lol/qualification-tracker";
import type { CareerLedger, Championship, Phase, Team } from "@/lib/lol/types";

function makeTeam(id: string, name: string, region = "CBLOL"): Team {
  return { id, name, tag: name.slice(0, 3).toUpperCase(), region };
}

function makeScreenshotDoubleElimPhase(): { teams: Team[]; phase: Phase } {
  const legacy = makeTeam("legacy", "Legacy BR");
  const faze = makeTeam("faze", "FaZe Brasil");
  const mbz = makeTeam("mbz", "Mercedes-Benz Esports");
  const imp = makeTeam("imp", "Imperial Esports");
  const fluxo = makeTeam("fluxo", "Fluxo W7M");
  const space = makeTeam("space", "Space");
  const los = makeTeam("los", "Los Grandes");
  const bd = makeTeam("bd", "Black Dragons");
  const mgs = makeTeam("mgs", "Magic Squad");
  const loud = makeTeam("loud", "LOUD");

  const phase: Phase = {
    id: "p-po",
    name: "Playoffs",
    kind: "bracket",
    config: {
      kind: "bracket",
      slots: 10,
      type: "double",
      defaultBestOf: 5,
      finalBestOf: 5,
      bracketReset: false,
    },
    matches: [
      // Upper finalizado até a Final Upper
      { id: "u-f", round: 3, slot: 0, bracketSide: "upper", teamAId: "faze", teamBId: "legacy", scoreA: 1, scoreB: 3, winnerId: "legacy", loserNextMatchId: "l-r6-0", bestOf: 5 },
      // Lower R2 (2 jogos abertos -> 2 eliminados: 9º-10º)
      { id: "l-r2-0", round: 1, slot: 0, bracketSide: "lower", teamAId: "los", teamBId: "bd", winnerId: null, bestOf: 5 },
      { id: "l-r2-1", round: 1, slot: 1, bracketSide: "lower", teamAId: "mgs", teamBId: "loud", winnerId: null, bestOf: 5 },
      // Lower R3 (2 jogos abertos -> 2 eliminados: 7º-8º)
      { id: "l-r3-0", round: 2, slot: 0, bracketSide: "lower", teamAId: null, teamBId: "fluxo", winnerId: null, bestOf: 5 },
      { id: "l-r3-1", round: 2, slot: 1, bracketSide: "lower", teamAId: null, teamBId: "space", winnerId: null, bestOf: 5 },
      // Lower R4 (2 jogos abertos -> 2 eliminados: 5º-6º)
      { id: "l-r4-0", round: 3, slot: 0, bracketSide: "lower", teamAId: "mbz", teamBId: null, winnerId: null, bestOf: 5 },
      { id: "l-r4-1", round: 3, slot: 1, bracketSide: "lower", teamAId: "imp", teamBId: null, winnerId: null, bestOf: 5 },
      // Lower R5 (1 jogo aberto -> 4º)
      { id: "l-r5-0", round: 4, slot: 0, bracketSide: "lower", teamAId: null, teamBId: null, winnerId: null, bestOf: 5 },
      // Lower R6 / Lower Final (1 jogo aberto -> 3º)
      { id: "l-r6-0", round: 5, slot: 0, bracketSide: "lower", teamAId: "faze", teamBId: null, winnerId: null, bestOf: 5 },
      // Grand Final (1 jogo aberto -> 2º)
      { id: "gf", round: 6, slot: 0, bracketSide: "grand", teamAId: "legacy", teamBId: null, winnerId: null, bestOf: 5 },
    ],
  };

  return {
    teams: [legacy, faze, mbz, imp, fluxo, space, los, bd, mgs, loud],
    phase,
  };
}

describe("qualification-tracker", () => {
  it("respeita exatamente a ordem oficial da temporada", () => {
    expect(SEASON_TOURNAMENT_ORDER).toEqual([
      "first-stand",
      "msi",
      "demacia-cup",
      "worlds",
      "major",
      "intercontinental",
    ]);
  });

  it("detecta automaticamente o próximo campeonato e quantas vagas a liga tem", () => {
    const cblol: Championship = {
      id: "cblol",
      name: "CBLOL",
      season: "2063 - 1",
      game: "lol",
      region: "CBLOL",
      teams: [makeTeam("t1", "LOUD")],
      phases: [],
    };
    const firstStandDone: Championship = {
      id: "fs",
      name: "First Stand Tournament",
      season: "2063",
      game: "lol",
      internationalLevel: "minor",
      teams: [],
      phases: [],
      history: [{ id: "h1", teamName: "LOUD", teamTag: "LLL", splitLabel: "2063", savedAt: "2063-03-20T00:00:00Z" }],
    };
    const msiDone: Championship = {
      id: "msi",
      name: "Mid-Season Invitational (MSI)",
      season: "2063",
      game: "lol",
      internationalLevel: "major",
      teams: [],
      phases: [],
      history: [{ id: "h2", teamName: "LOUD", teamTag: "LLL", splitLabel: "2063", savedAt: "2063-06-20T00:00:00Z" }],
    };

    const career: CareerLedger = {
      lol: {
        loud: { name: "LOUD", region: "CBLOL", points: 1500, wins: 50, losses: 10, played: 60, titles: 5 },
      },
    };

    // Só First Stand concluído -> aponta automaticamente para MSI
    const ctxMsi = detectLeagueQualificationContext({
      championship: cblol,
      allChampionships: [cblol, firstStandDone],
      career,
    });
    expect(ctxMsi?.region).toBe("CBLOL");
    expect(ctxMsi?.activeTarget.id).toBe("msi");
    expect(ctxMsi?.activeTarget.slots).toBeGreaterThanOrEqual(2);

    // First Stand + MSI concluídos -> aponta para Demacia Cup
    const ctxDemacia = detectLeagueQualificationContext({
      championship: cblol,
      allChampionships: [cblol, firstStandDone, msiDone],
      career,
    });
    expect(ctxDemacia?.activeTarget.id).toBe("demacia-cup");
    expect(ctxDemacia?.activeTarget.selection).toBe("worst");
  });

  it("calcula exatamente Top 2 / Top 3 / Top 6 / Top 8 / Top 10 na chave dupla e marca classificados", () => {
    const { teams, phase } = makeScreenshotDoubleElimPhase();
    const worstMap = computeBracketWorstFinishMap(phase);

    expect(worstMap.get("legacy")?.worstFinish).toBe(2);
    expect(worstMap.get("faze")?.worstFinish).toBe(3);
    expect(worstMap.get("mbz")?.worstFinish).toBe(6);
    expect(worstMap.get("imp")?.worstFinish).toBe(6);
    expect(worstMap.get("fluxo")?.worstFinish).toBe(8);
    expect(worstMap.get("space")?.worstFinish).toBe(8);
    expect(worstMap.get("los")?.worstFinish).toBe(10);
    expect(worstMap.get("bd")?.worstFinish).toBe(10);
    expect(worstMap.get("mgs")?.worstFinish).toBe(10);
    expect(worstMap.get("loud")?.worstFinish).toBe(10);

    const entries = computeChampionshipRanking(teams, [phase]);

    // Com 2 vagas (ex.: MSI): só Legacy BR já está classificado!
    const status2 = computeQualificationStatuses({
      entries,
      phases: [phase],
      target: {
        id: "msi",
        shortName: "MSI",
        fullName: "MSI",
        region: "CBLOL",
        regionRank: 1,
        slots: 2,
        selection: "best",
        color: "gold",
        completedThisYear: false,
        isAutoSelected: true,
      },
    });
    expect(status2.get("legacy")?.state).toBe("clinched");
    expect(status2.get("faze")?.state).toBe("in_contention");

    // Com 3 vagas (ex.: Worlds base): Legacy BR E FaZe Brasil já estão classificados!
    const status3 = computeQualificationStatuses({
      entries,
      phases: [phase],
      target: {
        id: "worlds",
        shortName: "Worlds",
        fullName: "Worlds",
        region: "CBLOL",
        regionRank: 3,
        slots: 3,
        selection: "best",
        color: "amber",
        completedThisYear: false,
        isAutoSelected: true,
      },
    });
    expect(status3.get("legacy")?.state).toBe("clinched");
    expect(status3.get("faze")?.state).toBe("clinched");
    expect(status3.get("mbz")?.state).toBe("in_contention");
  });

  it("na Demacia Cup, times vivos nos playoffs (Top 10 de 20) ficam Salvos e NUNCA 'Em disputa'", () => {
    const { teams: playoffTeams, phase } = makeScreenshotDoubleElimPhase();
    const eliminatedTeams = Array.from({ length: 10 }, (_, i) =>
      makeTeam(`elim-${i + 1}`, `Elim ${i + 1}`),
    );
    const all20 = [...playoffTeams, ...eliminatedTeams];
    const entries = computeChampionshipRanking(all20, [phase]);

    const statuses = computeQualificationStatuses({
      entries,
      phases: [phase],
      target: {
        id: "demacia-cup",
        shortName: "Demacia Cup",
        fullName: "Demacia Cup",
        region: "CBLOL",
        regionRank: 2,
        slots: 4,
        selection: "worst",
        color: "blue",
        completedThisYear: false,
        isAutoSelected: true,
      },
    });

    // Todos os 10 times vivos nos playoffs estão 100% salvos (nunca em disputa pela Demacia!)
    for (const pt of playoffTeams) {
      expect(statuses.get(pt.id)?.state).toBe("eliminated");
      expect(statuses.get(pt.id)?.label).toBe("Salvo");
    }

    // Com 5 vagas numa liga de 20 com grupos encerrados (faixa 15º–16º já desempatada),
    // exatamente os 5 piores (16º–20º) ficam marcados como classificados para a Demacia Cup!
    const synthetic20 = Array.from({ length: 20 }, (_, i) => {
      const pos = i + 1;
      const isElim = pos >= 11;
      const pairMin = pos % 2 === 1 ? pos : pos - 1;
      return {
        team: makeTeam(`t-${pos}`, `Team ${pos}`),
        position: pos,
        positionRange: isElim ? `${pairMin}º–${pairMin + 1}º` : `Top 10`,
        status: isElim ? ("eliminated" as const) : ("alive" as const),
        stagePhaseName: isElim ? "Grupos" : "Playoffs",
        stageDetail: isElim ? `${Math.ceil(pos / 2)}º em Grupo` : "Chave Inferior",
        wins: 20 - pos,
        losses: pos,
        gameDiff: 10 - pos,
        progressScore: 20 - pos,
      };
    });
    const statuses5 = computeQualificationStatuses({
      entries: synthetic20,
      phases: [phase],
      target: {
        id: "demacia-cup",
        shortName: "Demacia Cup",
        fullName: "Demacia Cup",
        region: "CBLOL",
        regionRank: 1,
        slots: 5,
        selection: "worst",
        color: "blue",
        completedThisYear: false,
        isAutoSelected: true,
      },
    });
    const clinchedIds = synthetic20
      .filter((e) => statuses5.get(e.team.id)?.state === "clinched")
      .map((e) => e.position);
    expect(clinchedIds).toEqual([16, 17, 18, 19, 20]);
    expect(statuses5.get("t-15")?.state).toBe("eliminated");
  });

  it("sincroniza MSI e Worlds exatamente com as vagas do Hall da Fama (incluindo 5 vagas MSI para Major dominante)", () => {
    const cblol: Championship = {
      id: "cblol",
      name: "CBLOL",
      season: "2063 - 2",
      game: "lol",
      region: "CBLOL",
      teams: [makeTeam("t1", "LOUD")],
      phases: [],
    };
    const superCareer: CareerLedger = {
      lol: {
        loud: { name: "LOUD", region: "CBLOL", points: 9000, wins: 200, losses: 20, played: 220, titles: 15 },
      },
      international: {
        lol: {
          CBLOL: { name: "CBLOL", wins: 80, losses: 10, played: 90, titles: 5, points: 400 },
        },
      },
      intlHistory: {
        lol: [
          {
            editionKey: "w1",
            champName: "Worlds",
            season: "2062",
            level: "major",
            at: "2062-11-01T00:00:00Z",
            regionScores: {
              CBLOL: { wins: 12, losses: 2, played: 14, coefPoints: 80, bestStage: "champion" },
            },
          },
          {
            editionKey: "m1",
            champName: "MSI",
            season: "2062",
            level: "major",
            at: "2062-06-01T00:00:00Z",
            regionScores: {
              CBLOL: { wins: 10, losses: 2, played: 12, coefPoints: 70, bestStage: "champion" },
            },
          },
          {
            editionKey: "w0",
            champName: "Worlds",
            season: "2061",
            level: "major",
            at: "2061-11-01T00:00:00Z",
            regionScores: {
              CBLOL: { wins: 10, losses: 3, played: 13, coefPoints: 65, bestStage: "champion" },
            },
          },
        ],
      },
    };
    const ctx = detectLeagueQualificationContext({
      championship: cblol,
      allChampionships: [cblol],
      career: superCareer,
    });
    const msiTarget = ctx?.allTargets.find((t) => t.id === "msi");
    expect(msiTarget?.slots).toBe(5);
    const majorTarget = ctx?.allTargets.find((t) => t.id === "major");
    expect(majorTarget?.slots).toBe(5);
  });

  it("ignora slots antigos/pré-preenchidos dos playoffs enquanto a fase de grupos ainda está aberta", () => {
    const legacy = makeTeam("legacy", "Legacy BR");
    const loud = makeTeam("loud", "LOUD");
    const imp = makeTeam("imp", "Imperial Esports");
    const oon = makeTeam("oon", "00NATION");
    const teams = [legacy, loud, imp, oon];

    const groupsPhase: Phase = {
      id: "p-groups",
      name: "Fase de Conferências",
      kind: "groups",
      config: {
        kind: "groups",
        groupCount: 1,
        qualifiersPerGroup: 2,
        bestOf: 3,
        doubleRoundRobin: false,
      },
      groups: [{ id: "g-b", name: "Grupo B", teamIds: ["legacy", "loud", "imp", "oon"] }],
      matches: [
        // Ainda faltam jogos -> grupo INCOMPLETO!
        { id: "g1", groupId: "g-b", round: 1, slot: 0, teamAId: "legacy", teamBId: "imp", scoreA: 2, scoreB: 0, winnerId: "legacy", bestOf: 3 },
        { id: "g2", groupId: "g-b", round: 1, slot: 1, teamAId: "loud", teamBId: "oon", scoreA: 2, scoreB: 0, winnerId: "loud", bestOf: 3 },
        { id: "g3", groupId: "g-b", round: 2, slot: 0, teamAId: "legacy", teamBId: "loud", winnerId: null, bestOf: 3 },
        { id: "g4", groupId: "g-b", round: 2, slot: 1, teamAId: "imp", teamBId: "oon", winnerId: null, bestOf: 3 },
      ],
    };

    const stalePlayoffs: Phase = {
      id: "p-po",
      name: "Playoffs das Conferências",
      kind: "bracket",
      config: {
        kind: "bracket",
        slots: 2,
        type: "single",
        defaultBestOf: 5,
        finalBestOf: 5,
        bracketReset: false,
      },
      matches: [
        // Slot antigo/sujo colocando Imperial nos playoffs com zero jogos disputados!
        { id: "po1", round: 0, slot: 0, bracketSide: "upper", teamAId: "imp", teamBId: "loud", winnerId: null, bestOf: 5 },
      ],
    };

    const ranked = computeChampionshipRanking(teams, [groupsPhase, stalePlayoffs]);
    const impRank = ranked.find((r) => r.team.id === "imp");
    expect(impRank?.stagePhaseName).toBe("Fase de Conferências");
    expect(impRank?.stageDetail).not.toMatch(/Oitavas|Classificado/i);

    const statuses = computeQualificationStatuses({
      entries: ranked,
      phases: [groupsPhase, stalePlayoffs],
      target: {
        id: "worlds",
        shortName: "Worlds",
        fullName: "Worlds",
        region: "CBLOL",
        regionRank: 1,
        slots: 9,
        selection: "best",
        color: "amber",
        completedThisYear: false,
        isAutoSelected: true,
      },
    });
    expect(statuses.get("imp")?.detail).not.toMatch(/garantido/i);
  });

  it("isola CS2 (não exibe qualificação de LoL em liga de CS2)", () => {
    const csLeague: Championship = {
      id: "cs-1",
      name: "ESL Pro League",
      season: "2027",
      game: "cs2",
      region: "EU",
      teams: [makeTeam("t1", "NAVI", "EU")],
      phases: [],
    };
    expect(
      detectLeagueQualificationContext({
        championship: csLeague,
        allChampionships: [csLeague],
      }),
    ).toBeNull();
  });
});
