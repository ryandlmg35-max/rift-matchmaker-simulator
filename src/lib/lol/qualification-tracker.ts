import type { ChampionshipRankEntry } from "./championship-standings";
import { isPhaseComplete } from "./generate";
import {
  getChampionshipRegionNorm,
  getDemaciaCupSlotsByRank,
} from "./circuit";
import {
  computeRegionSlots,
  getMsiChampionBonusRegion,
  getOfficialRegionRanking,
} from "./international";
import type { CareerLedger, Championship, Match, Phase } from "./types";

export type SeasonTournamentId =
  | "first-stand"
  | "msi"
  | "demacia-cup"
  | "worlds"
  | "major"
  | "intercontinental";

export const SEASON_TOURNAMENT_ORDER: SeasonTournamentId[] = [
  "first-stand",
  "msi",
  "demacia-cup",
  "worlds",
  "major",
  "intercontinental",
];

export interface SeasonTournamentMeta {
  id: SeasonTournamentId;
  shortName: string;
  fullName: string;
  month: number;
  selection: "best" | "worst";
  color: "cyan" | "gold" | "blue" | "amber" | "orange" | "purple";
  match: (name: string) => boolean;
}

export const SEASON_TOURNAMENTS: SeasonTournamentMeta[] = [
  {
    id: "first-stand",
    shortName: "First Stand",
    fullName: "First Stand Tournament",
    month: 3,
    selection: "best",
    color: "cyan",
    match: (n) => /first\s*stand|kickoff/i.test(n),
  },
  {
    id: "msi",
    shortName: "MSI",
    fullName: "Mid-Season Invitational (MSI)",
    month: 6,
    selection: "best",
    color: "gold",
    match: (n) => /\bmsi\b|mid[-\s]?season/i.test(n),
  },
  {
    id: "demacia-cup",
    shortName: "Demacia Cup",
    fullName: "Demacia Cup",
    month: 7,
    selection: "worst",
    color: "blue",
    match: (n) => /\bdemacia(\s+cup)?\b/i.test(n),
  },
  {
    id: "worlds",
    shortName: "Worlds",
    fullName: "World Championship (Worlds)",
    month: 10,
    selection: "best",
    color: "amber",
    match: (n) => /\bworlds?\b|mundial/i.test(n) && !/intercontinental|copa do mundo|world cup/i.test(n),
  },
  {
    id: "major",
    shortName: "Major",
    fullName: "Major",
    month: 11,
    selection: "best",
    color: "orange",
    match: (n) => /\bmajor\b/i.test(n) && !/worlds?|msi|first\s*stand|intercontinental/i.test(n),
  },
  {
    id: "intercontinental",
    shortName: "Intercontinental",
    fullName: "Copa Intercontinental",
    month: 12,
    selection: "best",
    color: "purple",
    match: (n) => /intercontinental/i.test(n) && !/supercopa/i.test(n),
  },
];

export interface LeagueQualificationTarget {
  id: SeasonTournamentId;
  shortName: string;
  fullName: string;
  region: string;
  regionRank: number;
  slots: number;
  bonusNote?: string;
  selection: "best" | "worst";
  color: SeasonTournamentMeta["color"];
  completedThisYear: boolean;
  isAutoSelected: boolean;
}

export interface LeagueQualificationContext {
  region: string;
  regionRank: number;
  seasonYear: string | null;
  activeTarget: LeagueQualificationTarget;
  allTargets: LeagueQualificationTarget[];
  detectionReason: string;
}

export interface TeamQualificationStatus {
  state: "clinched" | "in_contention" | "eliminated";
  label: string;
  detail: string;
  guaranteedTop?: number;
}

function isLoLLocalLeague(c: Championship): boolean {
  if ((c.game ?? "lol") !== "lol") return false;
  if (c.isInternational === true) return false;
  if (c.internationalLevel === "major" || c.internationalLevel === "minor") return false;
  if (/copa do mundo|world cup|seleções|selecoes/i.test(c.name ?? "")) return false;
  if (
    /worlds?|mundial|msi|first\s*stand|intercontinental|demacia|rift\s*rivals|supercopa|global\s*masters|rift\s*masters|desafiantes|\bmajor\b/i.test(
      c.name ?? "",
    )
  ) {
    return false;
  }
  const regs = new Set(
    c.teams.map((t) => (t.region ?? "").trim().toUpperCase()).filter(Boolean),
  );
  if (regs.size > 2) return false;
  return true;
}

function extractYear(raw?: string | null): string | null {
  if (!raw) return null;
  const m = raw.match(/\b(20\d{2})\b/);
  return m ? m[1] : null;
}

function extractSplitNum(raw?: string | null): number | null {
  if (!raw) return null;
  const m = raw.match(/(?:split\s*|-\s*)([1-4])\b/i);
  return m ? Number(m[1]) : null;
}

function isChampFinishedForYear(c: Championship, year: string | null): boolean {
  if (year) {
    const hasHistoryForYear = (c.history ?? []).some(
      (h) => extractYear(h.splitLabel) === year || extractYear(h.savedAt) === year,
    );
    if (hasHistoryForYear) return true;
  }
  const cYear = extractYear(c.season) ?? extractYear(c.name);
  if (year && cYear && cYear !== year) return false;
  const lastActive = [...c.phases].reverse().find((p) => !p.skipped && p.matches.length > 0);
  if (!lastActive) return false;
  if (lastActive.kind === "bracket") {
    const grand = lastActive.matches.find((m) => m.bracketSide === "grand");
    if (grand?.winnerId) return true;
    const real = lastActive.matches.filter((m) => !m.bye);
    if (real.length > 0 && real.every((m) => Boolean(m.winnerId))) return true;
  }
  return false;
}

function computeSlotsForTournament(params: {
  id: SeasonTournamentId;
  region: string;
  regionRank: number;
  allChampionships: Championship[];
  career?: CareerLedger;
}): { slots: number; bonusNote?: string } {
  const { id, region, regionRank, allChampionships, career } = params;
  const slotTable = computeRegionSlots(career, "lol", [region]);
  const entry = slotTable.get(region);

  if (id === "first-stand") {
    return { slots: 1, bonusNote: "Campeão local" };
  }
  if (id === "msi") {
    const msiSlots = entry?.msi ?? (regionRank <= 4 ? 2 : 1);
    return {
      slots: msiSlots,
      bonusNote: regionRank <= 2 ? `Rank #${regionRank} (Top 2 Major)` : `Rank #${regionRank}`,
    };
  }
  if (id === "demacia-cup") {
    return {
      slots: getDemaciaCupSlotsByRank(regionRank),
      bonusNote: `Piores do split (Rank #${regionRank})`,
    };
  }
  if (id === "worlds") {
    const base = entry?.worlds ?? (regionRank <= 2 ? 4 : regionRank <= 4 ? 3 : 2);
    const msiBonus = getMsiChampionBonusRegion(career, allChampionships, "lol");
    if (msiBonus && msiBonus.region === region) {
      return { slots: base + 1, bonusNote: `${base} base + 1 bônus campeão MSI` };
    }
    return {
      slots: base,
      bonusNote: regionRank <= 2 ? `Rank #${regionRank} (Top 2 Major)` : `Rank #${regionRank}`,
    };
  }
  if (id === "major") {
    const msiSlots = entry?.msi ?? (regionRank <= 4 ? 2 : 1);
    const slots = regionRank <= 2 ? Math.max(3, msiSlots) : regionRank <= 4 ? 2 : 1;
    return {
      slots,
      bonusNote: regionRank <= 2 ? `Rank #${regionRank} (Top 2 Major)` : `Rank #${regionRank}`,
    };
  }
  // Copa Intercontinental: playoffs continentais (Américas: CBLOL 4 + LCS 4; Europa: LEC 4; Ásia: 2–3)
  if (region === "CBLOL" || region === "LCS" || region === "LEC") {
    return { slots: 4, bonusNote: "Playoff Continental" };
  }
  return { slots: regionRank <= 2 ? 3 : 2, bonusNote: "Playoff da Ásia" };
}

/**
 * Detecta automaticamente a liga, o próximo campeonato da ordem oficial da temporada
 * (First Stand → MSI → Demacia Cup → Worlds → Major → Copa Intercontinental)
 * e quantas vagas a liga possui segundo o Hall da Fama.
 */
export function detectLeagueQualificationContext(params: {
  championship: Championship;
  allChampionships: Championship[];
  career?: CareerLedger;
  overrideTournamentId?: SeasonTournamentId | null;
}): LeagueQualificationContext | null {
  const { championship, allChampionships, career, overrideTournamentId } = params;
  if (!isLoLLocalLeague(championship)) return null;

  const region = getChampionshipRegionNorm(championship);
  const officialRanking = getOfficialRegionRanking(career, "lol");
  const rankEntry = officialRanking.find((r) => r.region === region);
  const regionRank = rankEntry?.rank ?? 6;
  const seasonYear = extractYear(championship.season) ?? extractYear(championship.name);
  const splitNum = extractSplitNum(championship.season);

  const lolChamps = allChampionships.filter((c) => (c.game ?? "lol") === "lol");

  const completionById = new Map<SeasonTournamentId, boolean>();
  for (const meta of SEASON_TOURNAMENTS) {
    const matched = lolChamps.find((c) => meta.match(c.name ?? ""));
    const done = matched ? isChampFinishedForYear(matched, seasonYear) : false;
    completionById.set(meta.id, done);
  }

  // Ordem automática: primeiro torneio ainda não concluído na temporada
  let autoId: SeasonTournamentId | null = null;
  let detectionReason = "";

  // Se é claramente Split 2+ e o usuário ainda não rodou First Stand, respeita progressão do split
  const firstUnfinished = SEASON_TOURNAMENTS.find((m) => !completionById.get(m.id));
  if (firstUnfinished) {
    autoId = firstUnfinished.id;
    const completedNames = SEASON_TOURNAMENTS.filter((m) => completionById.get(m.id)).map(
      (m) => m.shortName,
    );
    if (completedNames.length > 0) {
      detectionReason = `Detectado após ${completedNames[completedNames.length - 1]}`;
    } else if (splitNum === 2) {
      autoId = completionById.get("msi") ? "demacia-cup" : "msi";
      detectionReason = "Baseado no Split 2 da temporada";
    } else if (splitNum && splitNum >= 3) {
      autoId = completionById.get("worlds")
        ? completionById.get("major")
          ? "intercontinental"
          : "major"
        : "worlds";
      detectionReason = `Baseado no Split ${splitNum} da temporada`;
    } else {
      detectionReason = "Próximo da ordem oficial da temporada";
    }
  } else {
    autoId = "intercontinental";
    detectionReason = "Todos os torneios anteriores já concluídos nesta temporada";
  }

  const allTargets: LeagueQualificationTarget[] = SEASON_TOURNAMENTS.map((meta) => {
    const { slots, bonusNote } = computeSlotsForTournament({
      id: meta.id,
      region,
      regionRank,
      allChampionships,
      career,
    });
    return {
      id: meta.id,
      shortName: meta.shortName,
      fullName: meta.fullName,
      region,
      regionRank,
      slots,
      bonusNote,
      selection: meta.selection,
      color: meta.color,
      completedThisYear: Boolean(completionById.get(meta.id)),
      isAutoSelected: meta.id === autoId,
    };
  });

  const selectedId = overrideTournamentId ?? autoId;
  const activeTarget = allTargets.find((t) => t.id === selectedId) ?? allTargets[0];

  return {
    region,
    regionRank,
    seasonYear,
    activeTarget,
    allTargets,
    detectionReason:
      overrideTournamentId && overrideTournamentId !== autoId
        ? "Seleção manual"
        : detectionReason,
  };
}

/**
 * Calcula exatamente a pior colocação possível (guaranteed Top N) para cada time VIVO
 * em uma chave eliminatória simples ou dupla — usando a contagem de jogos eliminatórios
 * restantes em rounds >= round atual.
 */
export function computeBracketWorstFinishMap(
  phase: Phase,
): Map<string, { worstFinish: number; stageHint: string; bracketSide: "grand" | "upper" | "lower" }> {
  const out = new Map<
    string,
    { worstFinish: number; stageHint: string; bracketSide: "grand" | "upper" | "lower" }
  >();
  if (phase.kind !== "bracket") return out;

  const visible = phase.matches.filter((m) => !m.bye);
  const hasLower = visible.some((m) => m.bracketSide === "lower");
  const matchById = new Map<string, Match>(phase.matches.map((m) => [m.id, m]));

  // Quantos confrontos eliminatórios pendentes existem em cada rodada de eliminação
  const openGrandCount = visible.filter(
    (m) => m.bracketSide === "grand" && !m.winnerId,
  ).length;
  const grandExists = visible.some((m) => m.bracketSide === "grand");

  const undecidedLowerByRound = new Map<number, number>();
  const undecidedUpperByRound = new Map<number, number>();
  const lowerRoundsSet = new Set<number>();
  const upperRoundsSet = new Set<number>();

  for (const m of visible) {
    const side = m.bracketSide ?? "upper";
    const r = m.round ?? 0;
    if (side === "lower") {
      lowerRoundsSet.add(r);
      if (!m.winnerId) {
        undecidedLowerByRound.set(r, (undecidedLowerByRound.get(r) ?? 0) + 1);
      }
    } else if (side === "upper") {
      upperRoundsSet.add(r);
      if (!m.winnerId) {
        undecidedUpperByRound.set(r, (undecidedUpperByRound.get(r) ?? 0) + 1);
      }
    }
  }

  const lowerWorstAtRound = (lr: number): number => {
    let remainingElims = grandExists ? openGrandCount : 0;
    for (const [r, cnt] of undecidedLowerByRound.entries()) {
      if (r >= lr) remainingElims += cnt;
    }
    return Math.max(1, 1 + remainingElims);
  };

  const singleWorstAtRound = (ur: number): number => {
    let remainingElims = grandExists ? openGrandCount : 0;
    for (const [r, cnt] of undecidedUpperByRound.entries()) {
      if (r >= ur) remainingElims += cnt;
    }
    return Math.max(1, 1 + remainingElims);
  };

  // Para cada time vivo, encontra sua partida aberta MAIS PROFUNDA (ou a partida pendente em que aguarda)
  const sideWeight = (s: "grand" | "upper" | "lower") =>
    s === "grand" ? 3 : s === "upper" ? 2 : 1;

  const updateTeam = (
    teamId: string | null | undefined,
    worstFinish: number,
    stageHint: string,
    bracketSide: "grand" | "upper" | "lower",
  ) => {
    if (!teamId) return;
    const prev = out.get(teamId);
    if (
      !prev ||
      worstFinish < prev.worstFinish ||
      (worstFinish === prev.worstFinish && sideWeight(bracketSide) > sideWeight(prev.bracketSide))
    ) {
      out.set(teamId, { worstFinish, stageHint, bracketSide });
    }
  };

  // Verifica quem já está eliminado por derrota em lower/grand/single
  const lostFinal = new Set<string>();
  const eliminatedInBracket = new Set<string>();
  for (const m of visible) {
    if (!m.winnerId || !m.teamAId || !m.teamBId) continue;
    const loserId = m.winnerId === m.teamAId ? m.teamBId : m.teamAId;
    const side = m.bracketSide ?? "upper";
    if (!hasLower || side === "lower" || side === "grand" || side === "reset") {
      eliminatedInBracket.add(loserId);
      if (side === "grand") lostFinal.add(loserId);
    }
  }

  const maxUpperRound = upperRoundsSet.size > 0 ? Math.max(...upperRoundsSet) : 0;
  const maxLowerRound = lowerRoundsSet.size > 0 ? Math.max(...lowerRoundsSet) : 0;

  for (const m of visible) {
    if (m.winnerId) continue;
    const side = m.bracketSide ?? "upper";
    const r = m.round ?? 0;

    if (side === "grand" || side === "reset") {
      const worst = 2;
      const hint = "Grande Final";
      if (m.teamAId && !eliminatedInBracket.has(m.teamAId)) {
        updateTeam(m.teamAId, worst, hint, "grand");
      }
      if (m.teamBId && !eliminatedInBracket.has(m.teamBId)) {
        updateTeam(m.teamBId, worst, hint, "grand");
      }
      continue;
    }

    if (hasLower && side === "lower") {
      const worst = lowerWorstAtRound(r);
      const hint =
        m.roundName?.trim() ||
        (r === maxLowerRound ? "Final Chave Inferior" : `Chave Inferior R${r + 1}`);
      if (m.teamAId && !eliminatedInBracket.has(m.teamAId)) {
        updateTeam(m.teamAId, worst, hint, "lower");
      }
      if (m.teamBId && !eliminatedInBracket.has(m.teamBId)) {
        updateTeam(m.teamBId, worst, hint, "lower");
      }
      continue;
    }

    // Upper bracket (em chave simples ou dupla)
    if (!hasLower) {
      const worst = singleWorstAtRound(r);
      const rem = maxUpperRound - r;
      const hint =
        m.roundName?.trim() ||
        (rem === 0
          ? "Grande Final"
          : rem === 1
            ? "Semifinal"
            : rem === 2
              ? "Quartas de Final"
              : `Rodada ${r + 1}`);
      if (m.teamAId && !eliminatedInBracket.has(m.teamAId)) {
        updateTeam(m.teamAId, worst, hint, "upper");
      }
      if (m.teamBId && !eliminatedInBracket.has(m.teamBId)) {
        updateTeam(m.teamBId, worst, hint, "upper");
      }
    } else {
      // Em chave dupla, perder aqui cai para loserNextMatchId na chave inferior
      const dropMatch = m.loserNextMatchId ? matchById.get(m.loserNextMatchId) : undefined;
      const worst = dropMatch && dropMatch.bracketSide === "lower"
        ? lowerWorstAtRound(dropMatch.round ?? 0)
        : dropMatch && dropMatch.bracketSide === "grand"
          ? 2
          : lowerWorstAtRound(maxLowerRound);
      const hint =
        m.roundName?.trim() ||
        (r === maxUpperRound ? "Final Chave Superior" : `Chave Superior R${r + 1}`);
      if (m.teamAId && !eliminatedInBracket.has(m.teamAId)) {
        updateTeam(m.teamAId, worst, hint, "upper");
      }
      if (m.teamBId && !eliminatedInBracket.has(m.teamBId)) {
        updateTeam(m.teamBId, worst, hint, "upper");
      }
    }
  }

  return out;
}

/**
 * Avalia quais equipes já garantiram vaga matematicamente no campeonato-alvo
 * ao longo dos playoffs (ou no fechamento da liga).
 */
export function computeQualificationStatuses(params: {
  entries: ChampionshipRankEntry[];
  phases: Phase[];
  target: LeagueQualificationTarget;
}): Map<string, TeamQualificationStatus> {
  const { entries, phases, target } = params;
  const result = new Map<string, TeamQualificationStatus>();
  if (entries.length === 0 || target.slots <= 0) return result;

  const activePhases = phases.filter((p) => !p.skipped);
  const lastPhase = activePhases[activePhases.length - 1];
  const lastBracketActive =
    !!lastPhase &&
    lastPhase.kind === "bracket" &&
    (lastPhase.matches.some((m) => !m.bye && Boolean(m.winnerId)) ||
      activePhases.slice(0, -1).every((p) => isPhaseComplete(p)));
  const bracketInfo = lastBracketActive
    ? computeBracketWorstFinishMap(lastPhase)
    : new Map<string, { worstFinish: number; stageHint: string; bracketSide: "grand" | "upper" | "lower" }>();

  const totalTeams = entries.length;
  const quota = Math.min(target.slots, totalTeams);

  // Calcula faixa [minPos, maxPos] para cada entrada eliminada
  const parseBounds = (entry: ChampionshipRankEntry): { minPos: number; maxPos: number } => {
    if (entry.positionRange) {
      const m = entry.positionRange.match(/(\d+)\D+(\d+)/);
      if (m) return { minPos: Number(m[1]), maxPos: Number(m[2]) };
    }
    return { minPos: entry.position, maxPos: entry.position };
  };

  for (const entry of entries) {
    const id = entry.team.id;

    if (target.selection === "worst") {
      // Demacia Cup: puxa os `quota` piores colocados da liga
      const cutoff = totalTeams - quota + 1;
      const aliveTeamsCount = entries.filter((e) => e.status === "alive").length;
      const clinchedWorstCount = entries.filter((e) => {
        if (e.status !== "eliminated") return false;
        const stillHasGroupGames = /elim\.\s*matem/i.test(e.stageDetail);
        if (stillHasGroupGames) return parseBounds(e).minPos >= cutoff;
        return e.position >= cutoff;
      }).length;

      if (entry.status === "eliminated") {
        const { minPos, maxPos } = parseBounds(entry);
        const stillHasGroupGames = /elim\.\s*matem/i.test(entry.stageDetail);
        // Se a fase do eliminado já acabou (ex.: grupos encerrados e playoffs rolando),
        // o critério de desempate entre faixas (ex.: 15º vs 16º) já é definitivo -> usa position >= cutoff!
        const isDefiniteWorst = stillHasGroupGames
          ? minPos >= cutoff
          : entry.position >= cutoff;
        if (isDefiniteWorst) {
          result.set(id, {
            state: "clinched",
            label: `→ ${target.shortName}`,
            detail: "Entre os piores do split",
          });
          continue;
        }
        if (!stillHasGroupGames || maxPos < cutoff) {
          result.set(id, {
            state: "eliminated",
            label: "Salvo",
            detail: "Fora da zona da Demacia Cup",
          });
          continue;
        }
        result.set(id, {
          state: "in_contention",
          label: `Risco (${target.shortName})`,
          detail: `Faixa ${minPos}º–${maxPos}º · corte ${cutoff}º`,
        });
        continue;
      }

      if (entry.status === "champion" || entry.status === "runnerUp") {
        if (entry.position < cutoff) {
          result.set(id, {
            state: "eliminated",
            label: "Salvo",
            detail: "Fora da zona da Demacia Cup",
          });
          continue;
        }
      }

      // Time ainda VIVO (ex.: nos playoffs!):
      // Se já existem times suficientes abaixo dele OU sua pior colocação possível já é melhor que o corte,
      // ele está 100% SALVO da Demacia Cup — nunca deve aparecer como "Em disputa"!
      const bInfo = bracketInfo.get(id);
      if (
        (bInfo && bInfo.worstFinish < cutoff) ||
        aliveTeamsCount < cutoff ||
        clinchedWorstCount >= quota
      ) {
        result.set(id, {
          state: "eliminated",
          label: "Salvo",
          detail: bInfo ? `Top ${bInfo.worstFinish} garantido (salvo)` : "Fora da zona da Demacia Cup",
        });
        continue;
      }

      result.set(id, {
        state: "in_contention",
        label: `Risco (${target.shortName})`,
        detail: bInfo ? `Risco (${target.shortName})` : `Em risco · corte ${cutoff}º`,
      });
      continue;
    }

    // Torneios por mérito (First Stand, MSI, Worlds, Major, Intercontinental)
    if (entry.status === "champion") {
      result.set(id, {
        state: "clinched",
        label: `Classificado → ${target.shortName}`,
        detail: "Campeão da liga",
        guaranteedTop: 1,
      });
      continue;
    }

    if (entry.status === "runnerUp") {
      if (quota >= 2) {
        result.set(id, {
          state: "clinched",
          label: `Classificado → ${target.shortName}`,
          detail: "Vice-campeão garantido",
          guaranteedTop: 2,
        });
      } else {
        result.set(id, {
          state: "eliminated",
          label: "Fora",
          detail: `Precisava do Top ${quota}`,
        });
      }
      continue;
    }

    if (entry.status === "eliminated") {
      const { minPos, maxPos } = parseBounds(entry);
      if (maxPos <= quota) {
        result.set(id, {
          state: "clinched",
          label: `Classificado → ${target.shortName}`,
          detail: `Garantido no Top ${quota}`,
          guaranteedTop: maxPos,
        });
      } else if (minPos > quota) {
        result.set(id, {
          state: "eliminated",
          label: "Fora",
          detail: `Eliminado fora do Top ${quota}`,
        });
      } else {
        result.set(id, {
          state: "in_contention",
          label: "Em disputa",
          detail: `Aguarda desempate no Top ${quota}`,
        });
      }
      continue;
    }

    // Time ainda VIVO
    const bInfo = bracketInfo.get(id);
    if (bInfo && bInfo.worstFinish <= quota) {
      result.set(id, {
        state: "clinched",
        label: `Classificado → ${target.shortName}`,
        detail: `Top ${bInfo.worstFinish} garantido (${bInfo.stageHint})`,
        guaranteedTop: bInfo.worstFinish,
      });
    } else if (bInfo) {
      result.set(id, {
        state: "in_contention",
        label: `Na briga (${target.shortName})`,
        detail: `Top ${bInfo.worstFinish} garantido · busca Top ${quota}`,
        guaranteedTop: bInfo.worstFinish,
      });
    } else {
      result.set(id, {
        state: "in_contention",
        label: `Na briga (${target.shortName})`,
        detail: `Busca Top ${quota}`,
      });
    }
  }

  return result;
}
