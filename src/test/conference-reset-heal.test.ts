import { describe, expect, it } from "vitest";
import {
  buildCrossConferenceMatches,
  buildFreshPhases,
  healOrphanedPhaseMatches,
  resetPhasesForActiveTeams,
} from "@/lib/lol/promotion";
import { buildPhaseMatches } from "@/lib/lol/generate";
import type { Championship, Group, GroupsConfig, Match, Phase, Team } from "@/lib/lol/types";

function makeTeam(id: string, name: string): Team {
  return {
    id,
    name,
    tag: id.slice(0, 3).toUpperCase(),
    region: "CBLOL",
    roster: [],
  };
}

function makeConferenceChamp(opts?: {
  replaceWithCorinthians?: boolean;
  allPlayed?: boolean;
  simOldResetBug?: boolean;
}): Championship {
  const northTeams = [
    makeTeam("t1", "Space"),
    makeTeam("t2", "Los Grandes"),
    makeTeam("t3", "paiN Gaming"),
    makeTeam("t4", "ODDIK"),
    makeTeam("t5", "Old Eliminated"),
  ];
  const southTeams = [
    makeTeam("t6", "LOUD"),
    makeTeam("t7", "FURIA"),
    makeTeam("t8", "RED Canids"),
    makeTeam("t9", "Fluxo"),
    makeTeam("t10", "Liberty"),
  ];
  const groupsConfig: GroupsConfig = {
    kind: "groups",
    groupCount: 2,
    doubleRoundRobin: true,
    bestOf: 3,
    qualifiersPerGroup: 3,
    format: "round-robin",
  };
  const groups: Group[] = [
    { id: "gA", name: "Grupo A", teamIds: northTeams.map((t) => t.id) },
    { id: "gB", name: "Grupo B", teamIds: southTeams.map((t) => t.id) },
  ];
  const allTeams = [...northTeams, ...southTeams];
  const intra = buildPhaseMatches(groupsConfig, allTeams.map((t) => t.id), groups);
  const maxRound = intra.reduce((m, x) => Math.max(m, x.round ?? 0), -1);
  const cross = buildCrossConferenceMatches(groups, 3, maxRound + 1);
  const matches: Match[] = [...intra, ...cross].map((m) =>
    opts?.allPlayed
      ? {
          ...m,
          winnerId: m.teamAId === "t5" ? m.teamBId : m.teamAId,
          scoreA: m.teamAId === "t5" ? 0 : 2,
          scoreB: m.teamAId === "t5" ? 2 : 0,
        }
      : m,
  );

  const playoffPhase: Phase = {
    id: "p2",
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
    matches: [
      {
        id: "po1",
        teamAId: "t1",
        teamBId: "t5",
        winnerId: opts?.allPlayed ? "t1" : null,
        bestOf: 5,
        round: 0,
        slot: 0,
      },
    ],
  };

  let teams = allTeams;
  let finalGroups = groups;
  let finalMatches = matches;
  let formerTeams: Team[] = [];

  if (opts?.replaceWithCorinthians) {
    const corinthians = makeTeam("cor", "Corinthians Esports");
    teams = allTeams.map((t) => (t.id === "t5" ? corinthians : t));
    formerTeams = [northTeams[4]];
    finalGroups = groups.map((g) => ({
      ...g,
      teamIds: g.teamIds.map((id) => (id === "t5" ? "cor" : id)),
    }));
    // Comportamento real da troca: partidas com winnerId mantêm o time antigo (t5)
    finalMatches = matches.map((m) =>
      m.winnerId
        ? m
        : {
            ...m,
            teamAId: m.teamAId === "t5" ? "cor" : m.teamAId,
            teamBId: m.teamBId === "t5" ? "cor" : m.teamBId,
          },
    );
    // Simula o bug antigo do reset: limpava winnerId mas deixava t5 preso nas partidas
    if (opts.simOldResetBug) {
      finalMatches = finalMatches.map((m) => ({
        ...m,
        winnerId: null,
        scoreA: undefined,
        scoreB: undefined,
      }));
    }
  }

  return {
    id: "cblol-1",
    name: "CBLOL",
    game: "lol",
    region: "CBLOL",
    conferencesEnabled: true,
    teams,
    formerTeams,
    phases: [
      {
        id: "p1",
        name: "Fase de Conferências (NFL)",
        kind: "groups",
        config: groupsConfig,
        groups: finalGroups,
        matches: finalMatches,
        seededTeamIds: teams.map((t) => t.id),
      },
      playoffPhase,
    ],
    updatedAt: 1,
  };
}

describe("Conference reset & orphan match auto-healing", () => {
  it("rebuilds schedule for newly accepted team on resetChampionship instead of keeping former team IDs", () => {
    const champ = makeConferenceChamp({ replaceWithCorinthians: true, allPlayed: true });

    // Antes do reset, t5 ainda estava nas partidas encerradas e cor tinha 0 partidas
    const corMatchesBefore = champ.phases[0].matches.filter(
      (m) => m.teamAId === "cor" || m.teamBId === "cor",
    );
    expect(corMatchesBefore.length).toBe(0);

    const resetPhases = resetPhasesForActiveTeams(
      champ.phases,
      champ.teams.map((t) => t.id),
      { conferencesEnabled: true },
    );

    const p0 = resetPhases[0];
    // Nenhum jogo pode apontar para o time demitido (t5)
    expect(p0.matches.some((m) => m.teamAId === "t5" || m.teamBId === "t5")).toBe(false);

    // Corinthians permanece no Grupo A e tem calendário completo (intra + inter-conferência)
    expect(p0.groups?.[0].teamIds).toContain("cor");
    expect(p0.groups?.[1].teamIds).not.toContain("cor");

    const corIntra = p0.matches.filter(
      (m) => m.groupId !== "cross-conference" && (m.teamAId === "cor" || m.teamBId === "cor"),
    );
    const corCross = p0.matches.filter(
      (m) => m.groupId === "cross-conference" && (m.teamAId === "cor" || m.teamBId === "cor"),
    );
    expect(corIntra.length).toBe(8); // 4 adversários × ida e volta
    expect(corCross.length).toBe(4); // 4 rodadas inter-conferência NFL

    // Playoffs também limpam o ID do time demitido
    expect(resetPhases[1].matches[0].teamBId).toBeNull();
  });

  it("auto-heals saves where a prior reset left unplayed matches stuck on a removed team", () => {
    const brokenSave = makeConferenceChamp({
      replaceWithCorinthians: true,
      allPlayed: true,
      simOldResetBug: true,
    });

    // Save quebrado: nenhuma partida tem winnerId, mas t5 está em todas e cor em 0
    expect(brokenSave.phases[0].matches.some((m) => m.teamAId === "t5" || m.teamBId === "t5")).toBe(true);
    expect(brokenSave.phases[0].matches.some((m) => m.teamAId === "cor" || m.teamBId === "cor")).toBe(false);

    const healed = healOrphanedPhaseMatches(brokenSave);
    expect(healed.phases[0].matches.some((m) => m.teamAId === "t5" || m.teamBId === "t5")).toBe(false);

    const corGames = healed.phases[0].matches.filter(
      (m) => m.teamAId === "cor" || m.teamBId === "cor",
    );
    expect(corGames.length).toBe(12); // 8 intra + 4 inter-conferência
  });

  it("does not overwrite completed mid-split results on load (newcomer never inherits old losses)", () => {
    const finishedSplit = makeConferenceChamp({
      replaceWithCorinthians: true,
      allPlayed: true,
      simOldResetBug: false,
    });

    const healed = healOrphanedPhaseMatches(finishedSplit);
    // Partidas já encerradas continuam intactas para não dar 0-18 ao Corinthians
    const corPlayed = healed.phases[0].matches.filter(
      (m) => !!m.winnerId && (m.teamAId === "cor" || m.teamBId === "cor"),
    );
    expect(corPlayed.length).toBe(0);
  });

  it("preserves NFL cross-conference matches when advancing to the next split via buildFreshPhases", () => {
    const champ = makeConferenceChamp({ replaceWithCorinthians: true, allPlayed: true });
    const nextPhases = buildFreshPhases(
      champ.phases,
      champ.teams.map((t) => t.id),
    );
    const p0 = nextPhases[0];
    expect(p0.matches.some((m) => m.groupId === "cross-conference")).toBe(true);
    expect(p0.matches.some((m) => m.teamAId === "cor" || m.teamBId === "cor")).toBe(true);
    expect(p0.matches.some((m) => m.teamAId === "t5" || m.teamBId === "t5")).toBe(false);
  });
});
