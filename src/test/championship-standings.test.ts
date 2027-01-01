import { describe, expect, it } from "vitest";
import {
  computeChampionshipRanking,
  evaluateGroupMathematicalStatus,
} from "../lib/lol/championship-standings";
import { rankGroupStandings } from "../lib/lol/generate";
import type { Match, Phase, Team } from "../lib/lol/types";

function makeTeams(count: number): Team[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `t${i + 1}`,
    name: `Time ${i + 1}`,
    tag: `T${i + 1}`,
    region: "BR",
    color: "#ffffff",
  }));
}

describe("computeChampionshipRanking", () => {
  it("ordena do pior eliminado até o campeão em mata-mata simples", () => {
    const teams = makeTeams(4);
    const phases: Phase[] = [
      {
        id: "p1",
        name: "Playoffs",
        kind: "bracket",
        config: {
          kind: "bracket",
          slots: 4,
          type: "single",
          defaultBestOf: 5,
          finalBestOf: 5,
          bracketReset: false,
        },
        matches: [
          {
            id: "sf1",
            teamAId: "t1",
            teamBId: "t4",
            winnerId: "t1",
            scoreA: 3,
            scoreB: 0,
            bestOf: 5,
            round: 0,
            slot: 0,
            nextMatchId: "gf",
            roundName: "Semifinal",
          },
          {
            id: "sf2",
            teamAId: "t2",
            teamBId: "t3",
            winnerId: "t2",
            scoreA: 3,
            scoreB: 2,
            bestOf: 5,
            round: 0,
            slot: 1,
            nextMatchId: "gf",
            roundName: "Semifinal",
          },
          {
            id: "gf",
            teamAId: "t1",
            teamBId: "t2",
            winnerId: "t1",
            scoreA: 3,
            scoreB: 1,
            bestOf: 5,
            round: 1,
            slot: 0,
            nextMatchId: null,
            roundName: "Grande Final",
          },
        ],
      },
    ];

    const ranked = computeChampionshipRanking(teams, phases);
    expect(ranked.map((r) => [r.position, r.team.id, r.status])).toEqual([
      [4, "t4", "eliminated"],
      [3, "t3", "eliminated"],
      [2, "t2", "runnerUp"],
      [1, "t1", "champion"],
    ]);
    expect(ranked[0].positionRange).toBe("3º–4º");
    expect(ranked[1].positionRange).toBe("3º–4º");
    expect(ranked[3].stageDetail).toBe("Campeão");
  });

  it("mantém time da Upper que caiu pra Lower como vivo e elimina apenas quem cai na Lower", () => {
    const teams = makeTeams(4);
    const phases: Phase[] = [
      {
        id: "p1",
        name: "Playoffs",
        kind: "bracket",
        config: {
          kind: "bracket",
          slots: 4,
          type: "double",
          defaultBestOf: 5,
          finalBestOf: 5,
          bracketReset: false,
        },
        matches: [
          {
            id: "ub1",
            teamAId: "t1",
            teamBId: "t4",
            winnerId: "t1",
            scoreA: 3,
            scoreB: 0,
            bestOf: 5,
            round: 0,
            slot: 0,
            bracketSide: "upper",
            nextMatchId: "ubf",
            loserNextMatchId: "lb1",
          },
          {
            id: "ub2",
            teamAId: "t2",
            teamBId: "t3",
            winnerId: "t2",
            scoreA: 3,
            scoreB: 1,
            bestOf: 5,
            round: 0,
            slot: 1,
            bracketSide: "upper",
            nextMatchId: "ubf",
            loserNextMatchId: "lb1",
          },
          {
            id: "ubf",
            teamAId: "t1",
            teamBId: "t2",
            winnerId: null,
            bestOf: 5,
            round: 1,
            slot: 0,
            bracketSide: "upper",
            nextMatchId: "gf",
            loserNextMatchId: "lbf",
          },
          {
            id: "lb1",
            teamAId: "t4",
            teamBId: "t3",
            winnerId: "t3",
            scoreA: 1,
            scoreB: 3,
            bestOf: 5,
            round: 0,
            slot: 0,
            bracketSide: "lower",
            nextMatchId: "lbf",
          },
          {
            id: "lbf",
            teamAId: "t3",
            teamBId: null,
            winnerId: null,
            bestOf: 5,
            round: 1,
            slot: 0,
            bracketSide: "lower",
            nextMatchId: "gf",
          },
          {
            id: "gf",
            teamAId: null,
            teamBId: null,
            winnerId: null,
            bestOf: 5,
            round: 2,
            slot: 0,
            bracketSide: "grand",
            nextMatchId: null,
          },
        ],
      },
    ];

    const ranked = computeChampionshipRanking(teams, phases);
    expect(ranked[0]).toMatchObject({
      position: 4,
      status: "eliminated",
      team: expect.objectContaining({ id: "t4" }),
    });
    expect(ranked.slice(1).every((r) => r.status === "alive")).toBe(true);
    expect(ranked[1].positionRange).toBe("Top 3");
  });

  it("elimina times 0-3 e 1-3 no Suíço e preserva times diretos da fase seguinte vivos", () => {
    const teams = makeTeams(5);
    const phases: Phase[] = [
      {
        id: "swiss",
        name: "Fase Suíça",
        kind: "swiss",
        config: {
          kind: "swiss",
          winsToAdvance: 3,
          lossesToEliminate: 3,
          defaultBestOf: 1,
        },
        seededTeamIds: ["t1", "t2", "t3", "t4"],
        matches: [
          // t4 perde 3 (0-3), t3 ganha 1 e perde 3 (1-3), t1 ganha 3 (3-0), t2 ganha 2 e perde 1 (2-1)
          { id: "m1", teamAId: "t1", teamBId: "t4", winnerId: "t1", scoreA: 1, scoreB: 0, bestOf: 1 },
          { id: "m2", teamAId: "t2", teamBId: "t4", winnerId: "t2", scoreA: 1, scoreB: 0, bestOf: 1 },
          { id: "m3", teamAId: "t3", teamBId: "t4", winnerId: "t3", scoreA: 1, scoreB: 0, bestOf: 1 },
          { id: "m4", teamAId: "t1", teamBId: "t3", winnerId: "t1", scoreA: 1, scoreB: 0, bestOf: 1 },
          { id: "m5", teamAId: "t2", teamBId: "t3", winnerId: "t2", scoreA: 1, scoreB: 0, bestOf: 1 },
          { id: "m6", teamAId: "t1", teamBId: "t2", winnerId: "t1", scoreA: 1, scoreB: 0, bestOf: 1 },
          { id: "m7", teamAId: "t1", teamBId: "t3", winnerId: "t1", scoreA: 1, scoreB: 0, bestOf: 1 },
        ],
      },
      {
        id: "playoffs",
        name: "Playoffs",
        kind: "bracket",
        directTeamIds: ["t5"],
        config: {
          kind: "bracket",
          slots: 4,
          type: "single",
          defaultBestOf: 5,
          finalBestOf: 5,
          bracketReset: false,
        },
        matches: [],
      },
    ];

    const ranked = computeChampionshipRanking(teams, phases);
    expect(ranked[0]).toMatchObject({
      position: 5,
      status: "eliminated",
      stageDetail: "0V-3D",
      team: expect.objectContaining({ id: "t4" }),
    });
    expect(ranked[1]).toMatchObject({
      position: 4,
      status: "eliminated",
      stageDetail: "1V-3D",
      team: expect.objectContaining({ id: "t3" }),
    });
    // t5 (directTeamIds esperando nos playoffs), t2 (2-1) e t1 (3-0) seguem vivos
    expect(ranked.slice(2).every((r) => r.status === "alive")).toBe(true);
  });

  it("marca lanternas da fase de grupos como eliminados matematicamente antes mesmo do grupo/fase acabar", () => {
    // 2 grupos de 4 (Top 2 de cada grupo avançam aos playoffs):
    // Grupo A após Rodada 2 (falta Rodada 3): t1 2-0, t2 2-0, t3 0-2, t4 0-2 -> t3 e t4 já estão eliminados matematicamente!
    // Grupo B ainda 0 jogos disputados -> todos vivos.
    const teams = makeTeams(8);
    const phases: Phase[] = [
      {
        id: "groups",
        name: "Fase de Grupos",
        kind: "groups",
        config: {
          kind: "groups",
          groupCount: 2,
          qualifiersPerGroup: 2,
          bestOf: 3,
          doubleRoundRobin: false,
        },
        groups: [
          { id: "ga", name: "Grupo A", teamIds: ["t1", "t2", "t3", "t4"] },
          { id: "gb", name: "Grupo B", teamIds: ["t5", "t6", "t7", "t8"] },
        ],
        matches: [
          // Grupo A - R1 & R2 concluídas: t1 e t2 venceram t3 e t4
          { id: "ga-1", groupId: "ga", teamAId: "t1", teamBId: "t3", winnerId: "t1", scoreA: 2, scoreB: 0, bestOf: 3 },
          { id: "ga-2", groupId: "ga", teamAId: "t2", teamBId: "t4", winnerId: "t2", scoreA: 2, scoreB: 0, bestOf: 3 },
          { id: "ga-3", groupId: "ga", teamAId: "t1", teamBId: "t4", winnerId: "t1", scoreA: 2, scoreB: 0, bestOf: 3 },
          { id: "ga-4", groupId: "ga", teamAId: "t2", teamBId: "t3", winnerId: "t2", scoreA: 2, scoreB: 1, bestOf: 3 },
          // Grupo A - R3 ainda em aberto!
          { id: "ga-5", groupId: "ga", teamAId: "t1", teamBId: "t2", winnerId: null, bestOf: 3 },
          { id: "ga-6", groupId: "ga", teamAId: "t3", teamBId: "t4", winnerId: null, bestOf: 3 },
          // Grupo B - todo em aberto
          { id: "gb-1", groupId: "gb", teamAId: "t5", teamBId: "t6", winnerId: null, bestOf: 3 },
          { id: "gb-2", groupId: "gb", teamAId: "t7", teamBId: "t8", winnerId: null, bestOf: 3 },
          { id: "gb-3", groupId: "gb", teamAId: "t5", teamBId: "t7", winnerId: null, bestOf: 3 },
          { id: "gb-4", groupId: "gb", teamAId: "t6", teamBId: "t8", winnerId: null, bestOf: 3 },
          { id: "gb-5", groupId: "gb", teamAId: "t5", teamBId: "t8", winnerId: null, bestOf: 3 },
          { id: "gb-6", groupId: "gb", teamAId: "t6", teamBId: "t7", winnerId: null, bestOf: 3 },
        ],
      },
      {
        id: "playoffs",
        name: "Playoffs",
        kind: "bracket",
        config: {
          kind: "bracket",
          slots: 4,
          type: "single",
          defaultBestOf: 5,
          finalBestOf: 5,
          bracketReset: false,
        },
        matches: [],
      },
    ];

    const ranked = computeChampionshipRanking(teams, phases);
    const byId = new Map(ranked.map((r) => [r.team.id, r]));

    expect(byId.get("t3")?.status).toBe("eliminated");
    expect(byId.get("t4")?.status).toBe("eliminated");
    expect(byId.get("t1")?.status).toBe("alive");
    expect(byId.get("t1")?.stageDetail).toContain("classificado");
    expect(byId.get("t2")?.status).toBe("alive");
    expect(byId.get("t2")?.stageDetail).toContain("classificado");
    // Grupo B segue todo vivo
    for (const id of ["t5", "t6", "t7", "t8"]) {
      expect(byId.get(id)?.status).toBe("alive");
    }
  });

  it("detecta eliminação matemática por confronto direto obrigatório entre rivais (2-0, 1-1, 1-1, 0-2)", () => {
    const teams = makeTeams(4);
    const phases: Phase[] = [
      {
        id: "groups",
        name: "Fase de Grupos",
        kind: "groups",
        config: {
          kind: "groups",
          groupCount: 1,
          qualifiersPerGroup: 2,
          bestOf: 3,
          doubleRoundRobin: false,
        },
        groups: [{ id: "ga", name: "Grupo A", teamIds: ["t1", "t2", "t3", "t4"] }],
        matches: [
          // R1 & R2: t1 2-0, t2 1-1, t3 1-1, t4 0-2
          { id: "m1", groupId: "ga", teamAId: "t1", teamBId: "t2", winnerId: "t1", scoreA: 2, scoreB: 0, bestOf: 3 },
          { id: "m2", groupId: "ga", teamAId: "t3", teamBId: "t4", winnerId: "t3", scoreA: 2, scoreB: 0, bestOf: 3 },
          { id: "m3", groupId: "ga", teamAId: "t1", teamBId: "t3", winnerId: "t1", scoreA: 2, scoreB: 0, bestOf: 3 },
          { id: "m4", groupId: "ga", teamAId: "t2", teamBId: "t4", winnerId: "t2", scoreA: 2, scoreB: 0, bestOf: 3 },
          // R3 em aberto: t2 (1-1) vs t3 (1-1) garante que um deles vai a 2-1, eliminando t4 (máx 1-2)!
          { id: "m5", groupId: "ga", teamAId: "t1", teamBId: "t4", winnerId: null, bestOf: 3 },
          { id: "m6", groupId: "ga", teamAId: "t2", teamBId: "t3", winnerId: null, bestOf: 3 },
        ],
      },
      {
        id: "playoffs",
        name: "Playoffs",
        kind: "bracket",
        config: {
          kind: "bracket",
          slots: 2,
          type: "single",
          defaultBestOf: 5,
          finalBestOf: 5,
          bracketReset: false,
        },
        matches: [],
      },
    ];

    const ranked = computeChampionshipRanking(teams, phases);
    const byId = new Map(ranked.map((r) => [r.team.id, r]));
    expect(byId.get("t4")?.status).toBe("eliminated");
    expect(byId.get("t1")?.status).toBe("alive");
    expect(byId.get("t2")?.status).toBe("alive");
    expect(byId.get("t3")?.status).toBe("alive");
  });

  it("identifica eliminação e classificação matemática em conferência de 10 times faltando 4 rodadas (Top 5)", () => {
    // Reproduz o cenário do Grupo B com 14 jogos disputados e 4 restantes (R15..R18):
    // #1 13-1, #2 11-3, #3 10-4, #4 9-5, #5 8-6, #6 7-7, #7 7-7, #8 4-10, #9 1-13, #10 0-14
    const teamIds = Array.from({ length: 10 }, (_, i) => `b${i + 1}`);
    const wins = [13, 11, 10, 9, 8, 7, 7, 4, 1, 0];
    const matches: Match[] = [];
    let mid = 0;

    // Cria 14 partidas decididas por time (em jogos cross-conference/fictícios) e 4 em aberto cada
    for (let i = 0; i < 10; i++) {
      for (let w = 0; w < wins[i]; w++) {
        matches.push({
          id: `w-${mid++}`,
          groupId: "cross-conference",
          teamAId: teamIds[i],
          teamBId: `ext-${i}-${w}`,
          winnerId: teamIds[i],
          scoreA: 2,
          scoreB: 0,
          bestOf: 3,
        });
      }
      for (let l = 0; l < 14 - wins[i]; l++) {
        matches.push({
          id: `l-${mid++}`,
          groupId: "cross-conference",
          teamAId: teamIds[i],
          teamBId: `extl-${i}-${l}`,
          winnerId: `extl-${i}-${l}`,
          scoreA: 0,
          scoreB: 2,
          bestOf: 3,
        });
      }
    }
    // 4 rodadas restantes intra-grupo (20 jogos abertos) -> aciona caminho para grupos grandes (> 10)
    const pairs: Array<[number, number]> = [
      [0, 1], [2, 3], [4, 5], [6, 7], [8, 9],
      [0, 2], [1, 3], [4, 6], [5, 8], [7, 9],
      [0, 3], [1, 4], [2, 6], [5, 7], [8, 9],
      [0, 9], [1, 8], [2, 7], [3, 6], [4, 5],
    ];
    for (const [a, b] of pairs) {
      matches.push({
        id: `open-${mid++}`,
        groupId: "gb",
        teamAId: teamIds[a],
        teamBId: teamIds[b],
        winnerId: null,
        bestOf: 3,
      });
    }

    const rows = rankGroupStandings(teamIds, matches);
    const status = evaluateGroupMathematicalStatus(teamIds, rows, matches, 5);

    // #9 (1-13, máx 5V) e #10 (0-14, máx 4V) são eliminados matematicamente
    expect(status.eliminated.has("b9")).toBe(true);
    expect(status.eliminated.has("b10")).toBe(true);
    expect(status.maxWinsByTeam.get("b9")).toBe(5);
    expect(status.maxWinsByTeam.get("b10")).toBe(4);
    expect(status.remainingByTeam.get("b9")).toBe(4);
    // #1 (13-1) já está matematicamente classificado
    expect(status.qualified.has("b1")).toBe(true);
    // #5 (8-6) e #6 (7-7) ainda seguem vivos
    expect(status.eliminated.has("b5")).toBe(false);
    expect(status.eliminated.has("b6")).toBe(false);
  });

  it("detecta eliminação em grupo grande por confronto direto entre dois rivais empatados em maxW", () => {
    const teamIds = Array.from({ length: 10 }, (_, i) => `a${i + 1}`);
    // Top 5: a1..a4 têm 10V (>8), a5 e a6 têm 8V (=maxW de a8) e jogam entre si!
    // a8 tem 4V + 4 jogos = maxW 8 -> garantidamente 5 rivais terminam > 8 (a1..a4 + vencedor de a5×a6)!
    const wins = [12, 11, 10, 10, 8, 8, 6, 4, 2, 0];
    const matches: Match[] = [];
    let mid = 0;
    for (let i = 0; i < 10; i++) {
      for (let w = 0; w < wins[i]; w++) {
        matches.push({
          id: `gw-${mid++}`,
          groupId: "cross-conference",
          teamAId: teamIds[i],
          teamBId: `xw-${i}-${w}`,
          winnerId: teamIds[i],
          scoreA: 2,
          scoreB: 0,
          bestOf: 3,
        });
      }
    }
    const pairs: Array<[number, number]> = [
      [4, 5], // a5 (8V) × a6 (8V) -> força um deles a 9V!
      [0, 1], [2, 3], [6, 7], [8, 9],
      [0, 2], [1, 3], [4, 6], [5, 8], [7, 9],
      [0, 3], [1, 4], [2, 6], [5, 7], [8, 9],
      [0, 9], [1, 8], [2, 7], [3, 6], [4, 8],
    ];
    for (const [a, b] of pairs) {
      matches.push({
        id: `go-${mid++}`,
        groupId: "ga",
        teamAId: teamIds[a],
        teamBId: teamIds[b],
        winnerId: null,
        bestOf: 3,
      });
    }
    // Completa exatamente 4 jogos abertos para a8 (id index 7)
    const rows = rankGroupStandings(teamIds, matches);
    const status = evaluateGroupMathematicalStatus(teamIds, rows, matches, 5);
    expect(status.maxWinsByTeam.get("a8")).toBe(8);
    expect(status.eliminated.has("a8")).toBe(true);
  });

  it("elimina matematicamente quem só empata com o 5º colocado mas perdeu o confronto direto (H2H)", () => {
    const teamIds = ["loud", "nerd", "faze", "mgs", "pain", "bd", "odk", "imp", "rbr", "oon"];
    const wins = [13, 12, 11, 10, 9, 8, 7, 6, 3, 1];
    const matches: Match[] = [];
    let mid = 1;
    // Registra o confronto direto já vencido pela PaiN sobre a Red Bull
    matches.push({
      id: `h2h-pain-rbr`,
      groupId: "gb",
      teamAId: "pain",
      teamBId: "rbr",
      winnerId: "pain",
      scoreA: 2,
      scoreB: 0,
      bestOf: 3,
    });
    for (let i = 0; i < teamIds.length; i++) {
      const already = i === 4 ? 1 : 0; // pain já tem 1 vitória acima
      for (let w = already; w < wins[i]; w++) {
        matches.push({
          id: `hw-${mid++}`,
          groupId: "cross-conference",
          teamAId: teamIds[i],
          teamBId: `ext-${i}-${w}`,
          winnerId: teamIds[i],
          scoreA: 2,
          scoreB: 0,
          bestOf: 3,
        });
      }
    }
    // Red Bull tem exatamente 6 jogos restantes (máximo 9V), nenhum contra a PaiN
    for (let k = 0; k < 6; k++) {
      matches.push({
        id: `ho-rbr-${k}`,
        groupId: "cross-conference",
        teamAId: "rbr",
        teamBId: `opp-${k}`,
        winnerId: null,
        bestOf: 3,
      });
    }
    // E mais 11 jogos abertos entre os outros times (para testar tanto caminho >10 quanto <=10)
    for (let k = 0; k < 11; k++) {
      matches.push({
        id: `ho-oth-${k}`,
        groupId: "gb",
        teamAId: teamIds[k % 4],
        teamBId: teamIds[5 + (k % 3)],
        winnerId: null,
        bestOf: 3,
      });
    }
    const rows = rankGroupStandings(teamIds, matches);
    const status = evaluateGroupMathematicalStatus(teamIds, rows, matches, 5);
    expect(status.maxWinsByTeam.get("rbr")).toBe(9);
    expect(status.eliminated.has("rbr")).toBe(true);
  });
});
