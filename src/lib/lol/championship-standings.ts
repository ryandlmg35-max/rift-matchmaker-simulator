import {
  automaticPlayInAdvanceCount,
  getQualifiers,
  isPhaseComplete,
  rankGroupStandings,
  type StandingsRow,
} from "./generate";
import { isPlayInPhase } from "./international";
import type { GroupsConfig, Match, Phase, PlayoffsConfig, SwissConfig, Team } from "./types";

export type RankingStatus = "champion" | "runnerUp" | "alive" | "eliminated";

export interface ChampionshipRankEntry {
  team: Team;
  /** Posição final ou atual (1 = Campeão, N = pior colocado). Para times vivos, indica o teto ou ordem atual. */
  position: number;
  /** Faixa quando há eliminação simultânea na mesma rodada (ex.: "5º–8º"), ou null para posição exata. */
  positionRange: string | null;
  status: RankingStatus;
  /** Nome da fase em que foi eliminado / está disputando. */
  stagePhaseName: string;
  /** Descrição curta da colocação/rodada (ex.: "Campeão", "Quartas de Final", "1V-3D", "3º Grupo A"). */
  stageDetail: string;
  wins: number;
  losses: number;
  gameDiff: number;
  /** Pontuação crescente da pior colocação (menor) até o campeão (maior). */
  progressScore: number;
}

const BRACKET_SIDE_WEIGHT: Record<NonNullable<Match["bracketSide"]>, number> = {
  upper: 10_000,
  lower: 50_000,
  grand: 90_000,
  reset: 100_000,
};

function lossMatchScore(m: Match): number {
  const side = m.bracketSide ?? "upper";
  return BRACKET_SIDE_WEIGHT[side] + (m.round ?? 0) * 100;
}

function finalMatchScore(m: Match): number {
  const side = m.bracketSide ?? "upper";
  return BRACKET_SIDE_WEIGHT[side] + (m.round ?? 0) * 100 + (m.slot ?? 0);
}

function phaseParticipantIds(phase: Phase): Set<string> {
  const ids = new Set<string>();
  for (const id of phase.seededTeamIds ?? []) if (id) ids.add(id);
  for (const id of phase.directTeamIds ?? []) if (id) ids.add(id);
  for (const g of phase.groups ?? []) {
    for (const id of g.teamIds) if (id) ids.add(id);
  }
  for (const m of phase.matches) {
    if (m.teamAId) ids.add(m.teamAId);
    if (m.teamBId) ids.add(m.teamBId);
    if (m.winnerId) ids.add(m.winnerId);
  }
  return ids;
}

function computeOverallRecords(phases: Phase[]): Map<string, { w: number; l: number; gameDiff: number }> {
  const map = new Map<string, { w: number; l: number; gameDiff: number }>();
  const ensure = (id: string) => {
    let row = map.get(id);
    if (!row) {
      row = { w: 0, l: 0, gameDiff: 0 };
      map.set(id, row);
    }
    return row;
  };

  for (const p of phases) {
    if (p.skipped) continue;
    for (const m of p.matches) {
      if (m.bye || !m.winnerId || !m.teamAId || !m.teamBId) continue;
      const wId = m.winnerId;
      const lId = wId === m.teamAId ? m.teamBId : m.teamAId;
      const hasScore =
        typeof m.scoreA === "number" &&
        typeof m.scoreB === "number" &&
        (m.scoreA > 0 || m.scoreB > 0);
      const diff = hasScore ? Math.max(1, Math.abs((m.scoreA ?? 0) - (m.scoreB ?? 0))) : 1;
      const wRow = ensure(wId);
      wRow.w += 1;
      wRow.gameDiff += diff;
      const lRow = ensure(lId);
      lRow.l += 1;
      lRow.gameDiff -= diff;
    }
  }
  return map;
}

function computeSwissStats(
  phase: Phase,
  participants: Set<string>,
): Map<string, { w: number; l: number; gameDiff: number }> {
  const stats = new Map<string, { w: number; l: number; gameDiff: number }>();
  for (const id of participants) stats.set(id, { w: 0, l: 0, gameDiff: 0 });
  const ensure = (id: string) => {
    let s = stats.get(id);
    if (!s) {
      s = { w: 0, l: 0, gameDiff: 0 };
      stats.set(id, s);
    }
    return s;
  };

  for (const m of phase.matches) {
    if (m.bye && m.winnerId) {
      ensure(m.winnerId).w += 1;
      continue;
    }
    if (!m.winnerId || !m.teamAId || !m.teamBId) continue;
    const wId = m.winnerId;
    const lId = wId === m.teamAId ? m.teamBId : m.teamAId;
    const hasScore =
      typeof m.scoreA === "number" &&
      typeof m.scoreB === "number" &&
      (m.scoreA > 0 || m.scoreB > 0);
    const diff = hasScore ? Math.max(1, Math.abs((m.scoreA ?? 0) - (m.scoreB ?? 0))) : 1;
    const wRow = ensure(wId);
    wRow.w += 1;
    wRow.gameDiff += diff;
    const lRow = ensure(lId);
    lRow.l += 1;
    lRow.gameDiff -= diff;
  }
  return stats;
}

function inferBracketStageLabel(phase: Phase, match: Match): string {
  if (match.roundName && match.roundName.trim()) return match.roundName.trim();
  const visible = phase.matches.filter((m) => !m.bye);
  const side = match.bracketSide ?? "upper";
  if (side === "reset") return "Reset da Chave";
  if (side === "grand") return "Grande Final";

  const hasLower = visible.some((m) => m.bracketSide === "lower");
  const hasGrand = visible.some((m) => m.bracketSide === "grand");
  const rounds = Array.from(
    new Set(visible.filter((m) => (m.bracketSide ?? "upper") === side).map((m) => m.round ?? 0)),
  ).sort((a, b) => a - b);
  const total = rounds.length;
  const r = match.round ?? 0;
  const rem = total - rounds.indexOf(r);

  if (side === "lower") {
    if (rem === 1) return "Final Inferior";
    if (rem === 2) return "Semi Inferior";
    return `Chave Inferior R${r + 1}`;
  }

  if (!hasLower && !hasGrand) {
    if (rem === 1) return "Grande Final";
    if (rem === 2) return "Semifinal";
    if (rem === 3) return "Quartas de Final";
    if (rem === 4) return "Oitavas de Final";
  } else {
    if (rem === 1) return hasLower ? "Final Superior" : "Semifinal";
    if (rem === 2) return hasLower ? "Semi Superior" : "Quartas de Final";
    if (rem === 3) return hasLower ? "Quartas Superior" : "Oitavas de Final";
  }
  return `Rodada ${r + 1}`;
}

function resolveBracketFinalDecision(phase: Phase): {
  championId: string;
  runnerUpId: string;
  decidedMatch: Match;
} | null {
  if (phase.kind !== "bracket") return null;
  const cfg = phase.config as PlayoffsConfig | undefined;
  if (cfg?.noGrandFinal) return null;

  const grandMatch = phase.matches.find((m) => m.bracketSide === "grand");
  const resetMatch = phase.matches.find((m) => m.bracketSide === "reset");

  // Se houve reset da chave e já terminou, o campeão sai dele.
  if (resetMatch?.winnerId && resetMatch.teamAId && resetMatch.teamBId) {
    const runnerUpId =
      resetMatch.winnerId === resetMatch.teamAId ? resetMatch.teamBId : resetMatch.teamAId;
    return { championId: resetMatch.winnerId, runnerUpId, decidedMatch: resetMatch };
  }

  // Se a Grande Final já terminou e o Reset NÃO foi ativado para ambos os finalistas, já tem campeão.
  if (grandMatch?.winnerId && grandMatch.teamAId && grandMatch.teamBId) {
    const resetTriggered =
      !!resetMatch &&
      !resetMatch.bye &&
      !!resetMatch.teamAId &&
      !!resetMatch.teamBId &&
      grandMatch.winnerId === grandMatch.teamBId;
    if (resetTriggered) return null;
    const runnerUpId =
      grandMatch.winnerId === grandMatch.teamAId ? grandMatch.teamBId : grandMatch.teamAId;
    return { championId: grandMatch.winnerId, runnerUpId, decidedMatch: grandMatch };
  }

  // Em chave dupla (quando existe Grande Final), nunca tratar a Final Superior como final do torneio!
  if (grandMatch) return null;

  // Eliminação simples: partida final (!nextMatchId e não lower/reset)
  const finalMatch = phase.matches
    .filter(
      (m) =>
        !m.bye &&
        m.winnerId &&
        m.teamAId &&
        m.teamBId &&
        m.bracketSide !== "lower" &&
        !m.nextMatchId,
    )
    .sort((a, b) => finalMatchScore(b) - finalMatchScore(a))[0];

  if (!finalMatch?.winnerId || !finalMatch.teamAId || !finalMatch.teamBId) return null;
  const runnerUpId =
    finalMatch.winnerId === finalMatch.teamAId ? finalMatch.teamBId : finalMatch.teamAId;
  return { championId: finalMatch.winnerId, runnerUpId, decidedMatch: finalMatch };
}

function getEffectiveQualifierLimit(phase: Phase, participantCount: number): number | undefined {
  const isPlayIn = !!phase.internationalPlayIn || isPlayInPhase(phase);
  const rawLimit =
    phase.advanceCount ?? (isPlayIn ? automaticPlayInAdvanceCount(participantCount) : undefined);
  if (isPlayIn && participantCount >= 2) {
    return Math.max(
      1,
      Math.min(rawLimit ?? automaticPlayInAdvanceCount(participantCount), participantCount - 1),
    );
  }
  return rawLimit;
}

interface InternalEval {
  team: Team;
  status: RankingStatus;
  phaseIdx: number;
  withinPhaseScore: number;
  tieTierKey: string;
  stagePhaseName: string;
  stageDetail: string;
  wins: number;
  losses: number;
  gameDiff: number;
}

interface GroupTeamMeta {
  groupName: string;
  row: StandingsRow;
  rankInGroup: number;
  groupSize: number;
  groupComplete: boolean;
  mathematicallyEliminated: boolean;
  mathematicallyQualified: boolean;
}

export interface GroupMathematicalStatus {
  groupComplete: boolean;
  eliminated: Set<string>;
  qualified: Set<string>;
  remainingByTeam: Map<string, number>;
  maxWinsByTeam: Map<string, number>;
}

/**
 * Avalia matematicamente, dentro de um grupo round-robin, quais times já estão
 * eliminados (não alcançam o Top Q em nenhum cenário restante) e quais já estão
 * garantidos no Top Q — inclusive quando o grupo acabou antes dos demais grupos
 * ou quando faltam rodadas mas o time não alcança mais a zona de classificação.
 *
 * Para grupos com confrontos inter-conferência (`cross-conference`), `groupMatches`
 * inclui todas as partidas em que ao menos um time do grupo participa: os jogos
 * abertos totais entram no cálculo real de `rem` / `maxWins`, e apenas jogos
 * intra-grupo entram na prova de vitórias forçadas entre rivais.
 */
export function evaluateGroupMathematicalStatus(
  teamIds: string[],
  rows: StandingsRow[],
  groupMatches: Match[],
  qualifiersPerGroup: number,
): GroupMathematicalStatus {
  const eliminated = new Set<string>();
  const qualified = new Set<string>();
  const remainingByTeam = new Map<string, number>();
  const maxWinsByTeam = new Map<string, number>();
  const n = teamIds.length;
  if (n === 0) {
    return { groupComplete: true, eliminated, qualified, remainingByTeam, maxWinsByTeam };
  }

  const q = Math.max(1, Math.min(n - 1, qualifiersPerGroup));
  const teamSet = new Set(teamIds);
  const openMatches = groupMatches.filter(
    (m) => !m.winnerId && !m.bye && !!m.teamAId && !!m.teamBId,
  );

  const winsByTeam = new Map<string, number>();
  for (const id of teamIds) {
    winsByTeam.set(id, 0);
    remainingByTeam.set(id, 0);
  }
  for (const r of rows) winsByTeam.set(r.teamId, r.w);
  for (const m of openMatches) {
    if (m.teamAId && teamSet.has(m.teamAId)) {
      remainingByTeam.set(m.teamAId, (remainingByTeam.get(m.teamAId) ?? 0) + 1);
    }
    if (m.teamBId && teamSet.has(m.teamBId)) {
      remainingByTeam.set(m.teamBId, (remainingByTeam.get(m.teamBId) ?? 0) + 1);
    }
  }
  for (const id of teamIds) {
    maxWinsByTeam.set(id, (winsByTeam.get(id) ?? 0) + (remainingByTeam.get(id) ?? 0));
  }

  // Se todas as partidas deste grupo já terminaram, a tabela final do grupo já decide
  if (openMatches.length === 0 && groupMatches.length > 0) {
    rows.forEach((row, idx) => {
      if (idx + 1 > q) eliminated.add(row.teamId);
      else qualified.add(row.teamId);
    });
    return { groupComplete: true, eliminated, qualified, remainingByTeam, maxWinsByTeam };
  }

  // Sem jogos disputados ainda: ninguém está eliminado
  const hasPlayed = groupMatches.some((m) => !!m.winnerId && !m.bye);
  if (!hasPlayed) {
    return { groupComplete: false, eliminated, qualified, remainingByTeam, maxWinsByTeam };
  }

  // Mapeia confronto direto (H2H) já disputado e jogos ainda abertos entre pares
  const h2hWins = new Map<string, number>();
  const h2hOpen = new Map<string, number>();
  const pairKey = (a: string, b: string) => `${a}|${b}`;
  for (const m of groupMatches) {
    if (m.bye || !m.teamAId || !m.teamBId) continue;
    if (m.winnerId) {
      const lId = m.winnerId === m.teamAId ? m.teamBId : m.teamAId;
      const k = pairKey(m.winnerId, lId);
      h2hWins.set(k, (h2hWins.get(k) ?? 0) + 1);
    } else {
      const kAB = pairKey(m.teamAId, m.teamBId);
      const kBA = pairKey(m.teamBId, m.teamAId);
      h2hOpen.set(kAB, (h2hOpen.get(kAB) ?? 0) + 1);
      h2hOpen.set(kBA, (h2hOpen.get(kBA) ?? 0) + 1);
    }
  }

  // Retorna true se `rivalId` já vence `tid` mesmo em empate no máximo possível de vitórias de `tid`
  // (considerando que `tid` venceria eventuais confrontos restantes contra `rivalId`).
  const isAheadEvenAtTie = (
    rivalId: string,
    tid: string,
    rivalWins: number,
    tidMaxWins: number,
  ): boolean => {
    if (rivalWins > tidMaxWins) return true;
    if (rivalWins < tidMaxWins) return false;
    const rivalH2H = h2hWins.get(pairKey(rivalId, tid)) ?? 0;
    const tidBestH2H =
      (h2hWins.get(pairKey(tid, rivalId)) ?? 0) + (h2hOpen.get(pairKey(tid, rivalId)) ?? 0);
    return rivalH2H > tidBestH2H;
  };

  for (const tid of teamIds) {
    const curW = winsByTeam.get(tid) ?? 0;
    const maxW = maxWinsByTeam.get(tid) ?? curW;
    const others = teamIds.filter((id) => id !== tid);

    // Partidas abertas entre dois rivais do mesmo grupo (cada uma obriga +1V a um dos dois)
    const otherIntraOpen = openMatches.filter(
      (m) =>
        m.teamAId &&
        m.teamBId &&
        m.teamAId !== tid &&
        m.teamBId !== tid &&
        teamSet.has(m.teamAId) &&
        teamSet.has(m.teamBId),
    );

    // --- 1. Eliminação matemática ---
    if (otherIntraOpen.length <= 10) {
      // Enumeração exata (<= 1024 estados): verifica se existe AO MENOS 1 combinação
      // de resultados dos rivais em que < q rivais terminam à frente de `tid` (incluindo H2H garantido).
      let canSurvive = false;
      const totalStates = 1 << otherIntraOpen.length;
      for (let mask = 0; mask < totalStates; mask++) {
        const extra = new Map<string, number>();
        for (let bit = 0; bit < otherIntraOpen.length; bit++) {
          const m = otherIntraOpen[bit];
          const wId = (mask & (1 << bit)) === 0 ? m.teamAId! : m.teamBId!;
          extra.set(wId, (extra.get(wId) ?? 0) + 1);
        }
        let forcedAhead = 0;
        for (const o of others) {
          const ow = (winsByTeam.get(o) ?? 0) + (extra.get(o) ?? 0);
          if (isAheadEvenAtTie(o, tid, ow, maxW)) forcedAhead++;
        }
        if (forcedAhead < q) {
          canSurvive = true;
          break;
        }
      }
      if (!canSurvive) {
        eliminated.add(tid);
      }
    } else {
      // Grupos grandes (ex.: conferências de 10 times):
      // 1) Rivais que já possuem > maxW OU == maxW com H2H definitivo a favor sobre `tid`.
      let forcedAhead = 0;
      const tiedAtMax = new Set<string>();
      for (const o of others) {
        const ow = winsByTeam.get(o) ?? 0;
        if (isAheadEvenAtTie(o, tid, ow, maxW)) forcedAhead++;
        else if (ow === maxW) tiedAtMax.add(o);
      }
      // 2) Confrontos diretos disjuntos entre rivais empatados exatamente em `maxW`:
      //    cada par (u, v) garante que pelo menos 1 deles sobe para `maxW + 1`.
      if (forcedAhead < q && tiedAtMax.size >= 2) {
        const used = new Set<string>();
        for (const m of otherIntraOpen) {
          const a = m.teamAId!;
          const b = m.teamBId!;
          if (tiedAtMax.has(a) && tiedAtMax.has(b) && !used.has(a) && !used.has(b)) {
            used.add(a);
            used.add(b);
            forcedAhead++;
            if (forcedAhead >= q) break;
          }
        }
      }
      if (forcedAhead >= q) {
        eliminated.add(tid);
      }
    }

    // --- 2. Classificação matemática garantida ---
    if (!eliminated.has(tid)) {
      let rivalsThatCanCatch = 0;
      for (const o of others) {
        const oMaxW = maxWinsByTeam.get(o) ?? 0;
        if (oMaxW > curW) {
          rivalsThatCanCatch++;
        } else if (oMaxW === curW) {
          // Se `tid` já garantiu o H2H mesmo se `o` vencer eventuais jogos restantes entre ambos, `o` não passa `tid`
          const tidH2H = h2hWins.get(pairKey(tid, o)) ?? 0;
          const oBestH2H =
            (h2hWins.get(pairKey(o, tid)) ?? 0) + (h2hOpen.get(pairKey(o, tid)) ?? 0);
          if (!(tidH2H > oBestH2H)) rivalsThatCanCatch++;
        }
      }
      if (rivalsThatCanCatch < q) {
        qualified.add(tid);
      }
    }
  }

  return { groupComplete: false, eliminated, qualified, remainingByTeam, maxWinsByTeam };
}

/**
 * Calcula a classificação completa do campeonato em tempo real, do pior colocado
 * (eliminado mais cedo) até o campeão, incluindo times ainda vivos.
 */
export function computeChampionshipRanking(
  teams: Team[],
  phases: Phase[],
): ChampionshipRankEntry[] {
  if (teams.length === 0) return [];

  const activePhases = phases.filter((p) => !p.skipped);
  const overall = computeOverallRecords(activePhases);
  const phaseParticipants = activePhases.map((p) => phaseParticipantIds(p));

  const hasAnyPhaseMatchesStarted = (phaseIdx: number): boolean =>
    activePhases[phaseIdx]?.matches.some((m) => !!m.winnerId && !m.bye) ?? false;

  // Ignora fases futuras ainda não iniciadas quando uma fase anterior (ex.: Grupos) ainda está aberta,
  // evitando que slots antigos/pré-preenchidos nos playoffs mostrem times como "Classificado / Vivo" antes da hora.
  const isPhaseActuallyActive = (phaseIdx: number): boolean => {
    if (phaseIdx <= 0) return true;
    if (hasAnyPhaseMatchesStarted(phaseIdx)) return true;
    for (let j = 0; j < phaseIdx; j++) {
      if (!isPhaseComplete(activePhases[j])) return false;
    }
    return true;
  };

  const appearsInLaterPhase = (teamId: string, phaseIdx: number): boolean => {
    for (let j = phaseIdx + 1; j < activePhases.length; j++) {
      if (isPhaseActuallyActive(j) && phaseParticipants[j].has(teamId)) return true;
    }
    return false;
  };

  const lastPhase = activePhases[activePhases.length - 1];
  const lastPhaseIdx = activePhases.length - 1;

  // Caso especial: liga apenas de grupos (sem mata-mata final) já concluída
  const isPureGroupsLeague =
    activePhases.length > 0 &&
    !activePhases.some((p) => p.kind === "bracket") &&
    lastPhase?.kind === "groups" &&
    (lastPhase.config as GroupsConfig).format !== "gsl";

  const finalDecision =
    lastPhase?.kind === "bracket" ? resolveBracketFinalDecision(lastPhase) : null;

  // Pré-computa classificações de grupo, suíço e bracket por fase
  const swissStatsByPhase = activePhases.map((p, idx) =>
    p.kind === "swiss" ? computeSwissStats(p, phaseParticipants[idx]) : null,
  );
  const groupRowsByPhase = activePhases.map((p, phaseIdx) => {
    if (p.kind !== "groups" || !p.groups) return null;
    const cfg = p.config as GroupsConfig;
    const isGsl = cfg.format === "gsl";
    const limit = getEffectiveQualifierLimit(p, phaseParticipants[phaseIdx].size);
    const qualPerGroup =
      cfg.qualifiersPerGroup && cfg.qualifiersPerGroup > 0
        ? cfg.qualifiersPerGroup
        : Math.max(1, Math.floor((limit ?? p.groups.length) / Math.max(1, p.groups.length)));
    const byTeam = new Map<string, GroupTeamMeta>();
    for (const g of p.groups) {
      const teamSet = new Set(g.teamIds);
      const groupMatches = p.matches.filter(
        (m) =>
          m.groupId === g.id ||
          (m.groupId === "cross-conference" &&
            ((m.teamAId && teamSet.has(m.teamAId)) || (m.teamBId && teamSet.has(m.teamBId)))),
      );
      const rows = rankGroupStandings(g.teamIds, groupMatches);
      const mathStatus = isGsl
        ? { groupComplete: false, eliminated: new Set<string>(), qualified: new Set<string>() }
        : evaluateGroupMathematicalStatus(g.teamIds, rows, groupMatches, qualPerGroup);
      rows.forEach((row, idx) => {
        byTeam.set(row.teamId, {
          groupName: g.name,
          row,
          rankInGroup: idx + 1,
          groupSize: rows.length,
          groupComplete: mathStatus.groupComplete,
          mathematicallyEliminated: mathStatus.eliminated.has(row.teamId),
          mathematicallyQualified: mathStatus.qualified.has(row.teamId),
        });
      });
    }
    return byTeam;
  });

  const qualifiersByPhase = activePhases.map((p, idx) => {
    const limit = getEffectiveQualifierLimit(p, phaseParticipants[idx].size);
    return new Set(getQualifiers(p, limit));
  });

  const evals: InternalEval[] = teams.map((team) => {
    const rec = overall.get(team.id) ?? { w: 0, l: 0, gameDiff: 0 };

    if (activePhases.length === 0) {
      return {
        team,
        status: "alive",
        phaseIdx: 0,
        withinPhaseScore: 0,
        tieTierKey: "init",
        stagePhaseName: "Aguardando",
        stageDetail: "Em disputa",
        wins: rec.w,
        losses: rec.l,
        gameDiff: rec.gameDiff,
      };
    }

    // 1. Campeão e Vice em mata-mata final decidido
    if (finalDecision) {
      if (team.id === finalDecision.championId) {
        return {
          team,
          status: "champion",
          phaseIdx: lastPhaseIdx,
          withinPhaseScore: 1_000_000,
          tieTierKey: "champion",
          stagePhaseName: lastPhase.name,
          stageDetail: "Campeão",
          wins: rec.w,
          losses: rec.l,
          gameDiff: rec.gameDiff,
        };
      }
      if (team.id === finalDecision.runnerUpId) {
        return {
          team,
          status: "runnerUp",
          phaseIdx: lastPhaseIdx,
          withinPhaseScore: 900_000,
          tieTierKey: "runnerUp",
          stagePhaseName: lastPhase.name,
          stageDetail: "Vice-Campeão",
          wins: rec.w,
          losses: rec.l,
          gameDiff: rec.gameDiff,
        };
      }
    }

    // 2. Liga pura de grupos concluída
    if (isPureGroupsLeague && lastPhase && isPhaseComplete(lastPhase)) {
      const allGroupRows = rankGroupStandings(
        teams.map((t) => t.id),
        lastPhase.matches,
      );
      const idx = allGroupRows.findIndex((r) => r.teamId === team.id);
      const total = allGroupRows.length;
      const gInfo = groupRowsByPhase[lastPhaseIdx]?.get(team.id);
      const posFromBottom = idx >= 0 ? total - idx : 0;
      const status: RankingStatus =
        idx === 0 ? "champion" : idx === 1 ? "runnerUp" : "eliminated";
      const detail =
        idx === 0
          ? "Campeão"
          : idx === 1
            ? "Vice-Campeão"
            : gInfo
              ? `${gInfo.rankInGroup}º em ${gInfo.groupName}`
              : `${idx + 1}º lugar`;
      return {
        team,
        status,
        phaseIdx: lastPhaseIdx,
        withinPhaseScore: posFromBottom * 1000,
        tieTierKey: `league-${idx}`,
        stagePhaseName: lastPhase.name,
        stageDetail: detail,
        wins: rec.w,
        losses: rec.l,
        gameDiff: rec.gameDiff,
      };
    }

    // 3. Descobre a última fase ATIVA em que este time atuou
    let latestPhaseIdx = -1;
    for (let i = activePhases.length - 1; i >= 0; i--) {
      if (isPhaseActuallyActive(i) && phaseParticipants[i].has(team.id)) {
        latestPhaseIdx = i;
        break;
      }
    }

    if (latestPhaseIdx < 0) {
      return {
        team,
        status: "alive",
        phaseIdx: activePhases.length,
        withinPhaseScore: 0,
        tieTierKey: "waiting",
        stagePhaseName: lastPhase?.name ?? "Torneio",
        stageDetail: "Aguardando estreia",
        wins: rec.w,
        losses: rec.l,
        gameDiff: rec.gameDiff,
      };
    }

    const phase = activePhases[latestPhaseIdx];
    const phaseComplete = isPhaseComplete(phase);
    const hasLaterPhase = latestPhaseIdx < activePhases.length - 1;
    const laterStarted = hasLaterPhase && hasAnyPhaseMatchesStarted(latestPhaseIdx + 1);

    // 3a. Bracket (ou grupos GSL)
    const isBracketLike =
      phase.kind === "bracket" ||
      (phase.kind === "groups" && (phase.config as GroupsConfig).format === "gsl");

    if (isBracketLike) {
      const hasOpenMatch = phase.matches.some(
        (m) => !m.bye && !m.winnerId && (m.teamAId === team.id || m.teamBId === team.id),
      );
      const losses = phase.matches
        .filter(
          (m) =>
            !m.bye &&
            m.winnerId &&
            m.winnerId !== team.id &&
            (m.teamAId === team.id || m.teamBId === team.id),
        )
        .sort((a, b) => lossMatchScore(b) - lossMatchScore(a));
      const lastLoss = losses[0];
      const loserTarget = lastLoss?.loserNextMatchId
        ? phase.matches.find((m) => m.id === lastLoss.loserNextMatchId)
        : undefined;
      const droppedToOpenLower =
        !!loserTarget && !loserTarget.bye && !loserTarget.winnerId;

      if (
        lastLoss &&
        !hasOpenMatch &&
        !droppedToOpenLower &&
        !appearsInLaterPhase(team.id, latestPhaseIdx)
      ) {
        const label =
          phase.kind === "bracket"
            ? inferBracketStageLabel(phase, lastLoss)
            : lastLoss.bracketSide === "lower" && !lastLoss.nextMatchId
              ? "3º no Grupo (Decider)"
              : "4º no Grupo (GSL)";
        return {
          team,
          status: "eliminated",
          phaseIdx: latestPhaseIdx,
          withinPhaseScore: lossMatchScore(lastLoss),
          tieTierKey: `br-${latestPhaseIdx}-${lossMatchScore(lastLoss)}`,
          stagePhaseName: phase.name,
          stageDetail: label,
          wins: rec.w,
          losses: rec.l,
          gameDiff: rec.gameDiff,
        };
      }

      if (
        (phaseComplete || laterStarted) &&
        hasLaterPhase &&
        !qualifiersByPhase[latestPhaseIdx].has(team.id) &&
        !appearsInLaterPhase(team.id, latestPhaseIdx)
      ) {
        return {
          team,
          status: "eliminated",
          phaseIdx: latestPhaseIdx,
          withinPhaseScore: lastLoss ? lossMatchScore(lastLoss) : 0,
          tieTierKey: `br-out-${latestPhaseIdx}`,
          stagePhaseName: phase.name,
          stageDetail: "Não classificou",
          wins: rec.w,
          losses: rec.l,
          gameDiff: rec.gameDiff,
        };
      }

      return {
        team,
        status: "alive",
        phaseIdx: latestPhaseIdx,
        withinPhaseScore: 500_000,
        tieTierKey: `alive-${latestPhaseIdx}`,
        stagePhaseName: phase.name,
        stageDetail: hasOpenMatch ? "Em jogo" : "Classificado / Vivo",
        wins: rec.w,
        losses: rec.l,
        gameDiff: rec.gameDiff,
      };
    }

    // 3b. Fase Suíça
    if (phase.kind === "swiss") {
      const cfg = phase.config as SwissConfig;
      const st = swissStatsByPhase[latestPhaseIdx]?.get(team.id) ?? { w: 0, l: 0, gameDiff: 0 };
      const eliminatedByLosses = st.l >= cfg.lossesToEliminate;
      const swissActuallyDone =
        laterStarted ||
        (phaseComplete &&
          Array.from(swissStatsByPhase[latestPhaseIdx]?.values() ?? []).every(
            (x) => x.w >= cfg.winsToAdvance || x.l >= cfg.lossesToEliminate,
          ));
      const eliminatedAtPhaseEnd =
        swissActuallyDone &&
        hasLaterPhase &&
        !qualifiersByPhase[latestPhaseIdx].has(team.id);

      if ((eliminatedByLosses || eliminatedAtPhaseEnd) && !appearsInLaterPhase(team.id, latestPhaseIdx)) {
        const score = st.w * 1000 - st.l * 100 + st.gameDiff;
        return {
          team,
          status: "eliminated",
          phaseIdx: latestPhaseIdx,
          withinPhaseScore: score,
          tieTierKey: `sw-${latestPhaseIdx}-${st.w}-${st.l}`,
          stagePhaseName: phase.name,
          stageDetail: `${st.w}V-${st.l}D`,
          wins: rec.w,
          losses: rec.l,
          gameDiff: rec.gameDiff,
        };
      }

      const qualifiedAlready = st.w >= cfg.winsToAdvance && st.l < cfg.lossesToEliminate;
      return {
        team,
        status: "alive",
        phaseIdx: latestPhaseIdx,
        withinPhaseScore: 500_000 + st.w * 1000 - st.l * 100 + st.gameDiff,
        tieTierKey: `alive-sw-${latestPhaseIdx}`,
        stagePhaseName: phase.name,
        stageDetail: qualifiedAlready ? `Avançou (${st.w}V-${st.l}D)` : `Em disputa (${st.w}V-${st.l}D)`,
        wins: rec.w,
        losses: rec.l,
        gameDiff: rec.gameDiff,
      };
    }

    // 3c. Grupos (round-robin)
    const gInfo = groupRowsByPhase[latestPhaseIdx]?.get(team.id);
    const eliminatedByPhaseEnd =
      (phaseComplete || laterStarted) &&
      hasLaterPhase &&
      !qualifiersByPhase[latestPhaseIdx].has(team.id);
    const eliminatedEarlyInGroup =
      hasLaterPhase && !!gInfo?.mathematicallyEliminated;

    if (
      (eliminatedByPhaseEnd || eliminatedEarlyInGroup) &&
      !appearsInLaterPhase(team.id, latestPhaseIdx)
    ) {
      // Pior colocado no grupo tem rankInGroup maior -> score menor
      const score = gInfo
        ? (gInfo.groupSize - gInfo.rankInGroup) * 1000 + gInfo.row.w * 50 + gInfo.row.gameDiff
        : 0;
      const tier = gInfo ? `grp-${latestPhaseIdx}-${gInfo.rankInGroup}` : `grp-${latestPhaseIdx}`;
      const detail = gInfo
        ? gInfo.groupComplete || phaseComplete || laterStarted
          ? `${gInfo.rankInGroup}º em ${gInfo.groupName}`
          : `${gInfo.rankInGroup}º em ${gInfo.groupName} (elim. matemática)`
        : "Eliminado nos grupos";
      return {
        team,
        status: "eliminated",
        phaseIdx: latestPhaseIdx,
        withinPhaseScore: score,
        tieTierKey: tier,
        stagePhaseName: phase.name,
        stageDetail: detail,
        wins: rec.w,
        losses: rec.l,
        gameDiff: rec.gameDiff,
      };
    }

    const aliveDetail = gInfo
      ? gInfo.mathematicallyQualified
        ? `${gInfo.rankInGroup}º em ${gInfo.groupName} (classificado)`
        : `${gInfo.rankInGroup}º em ${gInfo.groupName} (vivo)`
      : "Em disputa";

    return {
      team,
      status: "alive",
      phaseIdx: latestPhaseIdx,
      withinPhaseScore: gInfo ? 500_000 + (gInfo.groupSize - gInfo.rankInGroup) * 1000 + gInfo.row.gameDiff : 500_000,
      tieTierKey: `alive-grp-${latestPhaseIdx}`,
      stagePhaseName: phase.name,
      stageDetail: aliveDetail,
      wins: rec.w,
      losses: rec.l,
      gameDiff: rec.gameDiff,
    };
  });

  // Ordenação do PIOR (índice 0) até o CAMPEÃO (último índice):
  // Ordem de grupos: eliminated -> alive -> runnerUp -> champion
  const statusRank: Record<RankingStatus, number> = {
    eliminated: 0,
    alive: 1,
    runnerUp: 2,
    champion: 3,
  };

  evals.sort((a, b) => {
    if (statusRank[a.status] !== statusRank[b.status]) {
      return statusRank[a.status] - statusRank[b.status];
    }
    if (a.phaseIdx !== b.phaseIdx) {
      return a.phaseIdx - b.phaseIdx;
    }
    if (a.withinPhaseScore !== b.withinPhaseScore) {
      return a.withinPhaseScore - b.withinPhaseScore;
    }
    if (a.wins - a.losses !== b.wins - b.losses) {
      return a.wins - a.losses - (b.wins - b.losses);
    }
    if (a.gameDiff !== b.gameDiff) {
      return a.gameDiff - b.gameDiff;
    }
    if (a.wins !== b.wins) {
      return a.wins - b.wins;
    }
    return a.team.name.localeCompare(b.team.name);
  });

  const totalTeams = evals.length;

  // Calcula faixas para times eliminados no mesmo degrau (ex.: 5º–8º nas Quartas)
  const eliminatedCount = evals.filter((e) => e.status === "eliminated").length;
  const tierBounds = new Map<string, { minPos: number; maxPos: number }>();

  evals.forEach((e, idx) => {
    const position = totalTeams - idx;
    if (e.status !== "eliminated") return;
    const prev = tierBounds.get(e.tieTierKey);
    if (!prev) {
      tierBounds.set(e.tieTierKey, { minPos: position, maxPos: position });
    } else {
      tierBounds.set(e.tieTierKey, {
        minPos: Math.min(prev.minPos, position),
        maxPos: Math.max(prev.maxPos, position),
      });
    }
  });

  return evals.map((e, idx) => {
    const position = totalTeams - idx;
    let positionRange: string | null = null;
    if (e.status === "eliminated") {
      const bounds = tierBounds.get(e.tieTierKey);
      if (bounds && bounds.maxPos > bounds.minPos) {
        positionRange = `${bounds.minPos}º–${bounds.maxPos}º`;
      }
    } else if (e.status === "alive") {
      const aliveCap = totalTeams - eliminatedCount;
      positionRange = aliveCap > 1 ? `Top ${aliveCap}` : null;
    }

    return {
      team: e.team,
      position,
      positionRange,
      status: e.status,
      stagePhaseName: e.stagePhaseName,
      stageDetail: e.stageDetail,
      wins: e.wins,
      losses: e.losses,
      gameDiff: e.gameDiff,
      progressScore: idx,
    };
  });
}
