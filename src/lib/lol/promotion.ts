import type {
  BestOf,
  CareerLedger,
  Championship,
  ChampionHistoryEntry,
  FranchiseGovernance,
  FranchiseMeritRecord,
  FranchisePressureState,
  GameId,
  Group,
  GroupsConfig,
  Match,
  MomentumEvent,
  Phase,
  PromotionRecord,
  RetiredPlayerRecord,
  SwissConfig,
  Team,
  TransferNews,
} from "./types";
import { buildPhaseMatches, generateGSLGroup, rankGroupStandings, uid } from "./generate";
import { regressMomentumForSplit, seasonRecords } from "./momentum";
import { ensureRoster, evolveRoster, pickStarters, playerOverall, synergyForNewSplit, updateCulture } from "./players";
import { REAL_ROSTERS } from "./real-rosters";
import {
  collectAcademyIgns,
  promoteAcademyProspectForRole,
  runHiddenAcademySplit,
} from "./academy";
import {
  coachDevelopmentBonus,
  evolveTeamCoach,
  runCoachOffseasonMarket,
} from "./coaches";
import { collectRetiredIgns, runAutonomousMarket, type ExternalLeagueUpdate } from "./transfers";

/** Prioridade de "decisão final" de um confronto (reset > grande final > última). */
const finalPriority = (m: Match) =>
  m.bracketSide === "reset" ? 4 : m.bracketSide === "grand" ? 3 : !m.nextMatchId ? 2 : 0;

/**
 * Campeão e vice de uma série: vencedor e perdedor da última partida
 * decisiva do mata-mata final. Retorna null se a série ainda não terminou.
 */
export function seriesFinalists(
  phases: Phase[],
): { championId: string; runnerUpId: string } | null {
  const finalPhase = [...phases].reverse().find((p) => p.kind === "bracket");
  if (!finalPhase) return null;
  const last = [...finalPhase.matches].sort(
    (a, b) => finalPriority(b) - finalPriority(a) || (b.round ?? 0) - (a.round ?? 0),
  )[0];
  if (!last?.winnerId) return null;
  const runnerUpId = last.winnerId === last.teamAId ? last.teamBId : last.teamAId;
  if (!runnerUpId) return null;
  return { championId: last.winnerId, runnerUpId };
}

/**
 * Dois piores times da temporada de uma série, em ordem (pior primeiro).
 * Usa a classificação da última fase de grupos (todos contra todos);
 * sem grupos, usa o retrospecto geral (vitórias) de todas as fases.
 */
/** Verifica se um clube possui vaga fixa (franquia protegida contra rebaixamento). */
export function isFranchiseTeam(
  team: Pick<Team, "id" | "name">,
  franchise?: FranchiseGovernance,
): boolean {
  if (!franchise?.enabled) return false;
  if (franchise.fixedTeamIds.includes(team.id)) return true;
  const norm = team.name.trim().toLowerCase();
  return franchise.fixedTeamNames.includes(norm);
}

/**
 * Avalia mérito esportivo ao fim de um split na liga com Franquias:
 * - Time Tier 2 (convidado) pegando Playoffs no lugar de time Fixo aumenta a pressão por justiça.
 * - Quando acumula pressão suficiente, gera uma demanda formal (`activeChallenge`) para trocar
 *   a vaga fixa do pior Fixo pelo melhor Convidado (Tier 2).
 */
export function evaluateFranchiseMerit(c: Championship): {
  championship: Championship;
  triggeredChallenge?: NonNullable<FranchisePressureState["activeChallenge"]>;
} {
  const franchise = c.franchise;
  if (!franchise?.enabled || c.teams.length < 4) return { championship: c };

  const finalists = seriesFinalists(c.phases);
  if (!finalists) return { championship: c };

  const splitKey = `${(c.season ?? "atual").trim().toLowerCase()}|${finalists.championId}|${finalists.runnerUpId}`;
  const prevPressure: FranchisePressureState = franchise.pressure ?? {
    level: 0,
    records: {},
    countedSplits: [],
  };
  if (prevPressure.countedSplits.includes(splitKey)) {
    return { championship: c };
  }

  // Descobre quem pegou Playoffs na Série A
  const bracketPhase = [...c.phases].reverse().find((p) => p.kind === "bracket" && p.matches.length > 0);
  const playoffIds = new Set<string>();
  if (bracketPhase) {
    for (const m of bracketPhase.matches) {
      if (m.teamAId) playoffIds.add(m.teamAId);
      if (m.teamBId) playoffIds.add(m.teamBId);
    }
  }
  if (playoffIds.size === 0) return { championship: c };

  const nextRecords: Record<string, FranchiseMeritRecord> = { ...prevPressure.records };
  let pressureDelta = 0;

  for (const t of c.teams) {
    const key = t.name.trim().toLowerCase();
    const cur: FranchiseMeritRecord = nextRecords[key] ?? {
      teamName: t.name,
      teamTag: t.tag,
      fixedMissedPlayoffs: 0,
      guestMadePlayoffs: 0,
      guestFinals: 0,
    };
    const isFixed = isFranchiseTeam(t, franchise);
    const inPlayoffs = playoffIds.has(t.id);
    const inFinals = t.id === finalists.championId || t.id === finalists.runnerUpId;

    if (isFixed) {
      if (!inPlayoffs) {
        cur.fixedMissedPlayoffs += 1;
        // Só pesa de verdade a partir do 2º split fora dos playoffs
        pressureDelta += cur.fixedMissedPlayoffs >= 2 ? 12 : 4;
      } else {
        cur.fixedMissedPlayoffs = Math.max(0, cur.fixedMissedPlayoffs - 1);
        pressureDelta -= 2;
      }
    } else {
      if (inPlayoffs) {
        cur.guestMadePlayoffs += 1;
        pressureDelta += cur.guestMadePlayoffs >= 2 ? 14 : 6;
        if (inFinals) {
          cur.guestFinals += 1;
          pressureDelta += 14;
        }
      }
    }
    nextRecords[key] = { ...cur, teamName: t.name, teamTag: t.tag };
  }

  const nextLevel = Math.max(0, Math.min(100, prevPressure.level + pressureDelta));
  const nextCountedSplits = [...prevPressure.countedSplits, splitKey].slice(-20);

  // Identifica o melhor Convidado (Tier 2) merecedor e o pior Fixo em crise na Série A atual
  const currentFixed = c.teams.filter((t) => isFranchiseTeam(t, franchise));
  const currentGuests = c.teams.filter((t) => !isFranchiseTeam(t, franchise));

  const worstFixed = currentFixed
    .map((t) => ({ team: t, rec: nextRecords[t.name.trim().toLowerCase()] }))
    .filter((x) => (x.rec?.fixedMissedPlayoffs ?? 0) >= 2)
    .sort((a, b) => (b.rec?.fixedMissedPlayoffs ?? 0) - (a.rec?.fixedMissedPlayoffs ?? 0))[0];

  const bestGuest = currentGuests
    .map((t) => ({ team: t, rec: nextRecords[t.name.trim().toLowerCase()] }))
    .filter((x) => (x.rec?.guestMadePlayoffs ?? 0) >= 2 || (x.rec?.guestFinals ?? 0) >= 1)
    .sort(
      (a, b) =>
        (b.rec?.guestMadePlayoffs ?? 0) * 2 +
        (b.rec?.guestFinals ?? 0) * 3 -
        ((a.rec?.guestMadePlayoffs ?? 0) * 2 + (a.rec?.guestFinals ?? 0) * 3),
    )[0];

  let activeChallenge = prevPressure.activeChallenge;
  let triggeredChallenge: NonNullable<FranchisePressureState["activeChallenge"]> | undefined;

  // Fallback determinístico só dispara após padrão acumulado (2+ splits), nunca em 1 split normal
  if (nextCountedSplits.length >= 2 && nextLevel >= 55 && worstFixed && bestGuest) {
    const gP = bestGuest.rec?.guestMadePlayoffs ?? 2;
    const gF = bestGuest.rec?.guestFinals ?? 0;
    const fM = worstFixed.rec?.fixedMissedPlayoffs ?? 2;
    const finalsTxt = gF > 0 ? ` (${gF}x Final)` : "";
    const challenge: NonNullable<FranchisePressureState["activeChallenge"]> = {
      objective: "swap_franchise_slot",
      headline: `Troca por Mérito: ${bestGuest.team.tag} ⇄ ${worstFixed.team.tag}`,
      challengerTeamName: bestGuest.team.name,
      challengerTeamTag: bestGuest.team.tag,
      underperformingFixedName: worstFixed.team.name,
      underperformingFixedTag: worstFixed.team.tag,
      reason: `${bestGuest.team.name} pegou Playoffs ${gP}x como Tier 2${finalsTxt} enquanto ${worstFixed.team.name} ficou fora dos Playoffs ${fM}x como Fixo.`,
      createdAt: new Date().toISOString(),
    };
    activeChallenge = challenge;
    triggeredChallenge = challenge;
  }

  return {
    championship: {
      ...c,
      franchise: {
        ...franchise,
        pressure: {
          level: nextLevel,
          statusNote:
            prevPressure.statusNote ??
            (nextCountedSplits.length < 2
              ? "Sistema recém-implantado — clubes observando os primeiros splits."
              : "Clima estável entre Franquias e Tier 2."),
          records: nextRecords,
          countedSplits: nextCountedSplits,
          activeChallenge,
        },
      },
    },
    triggeredChallenge,
  };
}

export function seriesBottomN(
  phases: Phase[],
  teams: Team[],
  count = 3,
  franchise?: FranchiseGovernance,
): Team[] {
  const eligibleTeams = franchise?.enabled
    ? teams.filter((t) => !isFranchiseTeam(t, franchise))
    : teams;
  const pool = eligibleTeams.length >= 1 ? eligibleTeams : teams;
  const targetCount = Math.min(count, pool.length);
  const byId = new Map(pool.map((t) => [t.id, t]));
  const allowedIds = new Set(pool.map((t) => t.id));

  // 1) Classificação da última fase de grupos round-robin.
  const groupsPhase = [...phases]
    .reverse()
    .find(
      (p) =>
        p.kind === "groups" &&
        (p.config as GroupsConfig).format !== "gsl" &&
        (p.groups?.length ?? 0) > 0,
    );
  if (groupsPhase?.groups) {
    const groupTeamIds = groupsPhase.groups
      .flatMap((g) => g.teamIds)
      .filter((id) => allowedIds.has(id));
    if (groupTeamIds.length >= targetCount) {
      const ranked = rankGroupStandings(groupTeamIds, groupsPhase.matches);
      const worst = ranked
        .slice(-targetCount)
        .reverse()
        .map((r) => byId.get(r.teamId))
        .filter((t): t is Team => !!t);
      if (worst.length === targetCount) return worst;
    }
  }

  // 2) Retrospecto geral de todas as fases (mesmo critério oficial de desempate).
  const allMatches = phases.flatMap((p) => p.matches);
  const ranked = rankGroupStandings(
    pool.map((t) => t.id),
    allMatches,
  );
  return ranked
    .slice(-targetCount)
    .reverse()
    .map((r) => byId.get(r.teamId))
    .filter((t): t is Team => !!t);
}

export function seriesBottomTwo(
  phases: Phase[],
  teams: Team[],
  franchise?: FranchiseGovernance,
): Team[] {
  return seriesBottomN(phases, teams, 2, franchise);
}

/**
 * Identifica rótulos genéricos de placeholder gerados automaticamente pelo sistema
 * (ex.: "Próximo Split", "Próximo Split (2)", "Próximo Split (4)", "Edição sem temporada")
 * que nunca devem ficar salvos no histórico de campeões nem no Hall da Fama.
 */
export function isAutoPlaceholderSplitLabel(label?: string | null): boolean {
  if (!label) return false;
  const norm = label
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s*\(serie b\)\s*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  return (
    /^proximo\s+split(?:\s*\(\d+\))?$/i.test(norm) ||
    /^edicao\s+sem\s+temporada(?:\s*\(\d+\))?$/i.test(norm)
  );
}

/** Remove do histórico de campeões quaisquer entradas salvas com rótulos automáticos de "Próximo Split". */
export function stripAutoPlaceholderHistoryEntries(
  history?: ChampionHistoryEntry[],
): ChampionHistoryEntry[] {
  if (!history || history.length === 0) return [];
  return history.filter((entry) => !isAutoPlaceholderSplitLabel(entry.splitLabel));
}

/**
 * Remove títulos salvos automaticamente com rótulos "Próximo Split" / "Próximo Split (N)"
 * do Hall da Fama (`career.titles`), ajustando a contagem `titles` dos clubes e limpando
 * chaves correspondentes em `career.seen`. Preserva 100% dos títulos reais salvos pelo usuário.
 */
export function stripAutoPlaceholderCareerTitles(ledger: CareerLedger): CareerLedger {
  const existingTitles = ledger.titles ?? [];
  const removed = existingTitles.filter((t) => isAutoPlaceholderSplitLabel(t.label));
  const seenEntries = Object.entries(ledger.seen ?? {});
  const badSeenKeys = seenEntries.filter(([k]) => {
    const norm = k
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
    return norm.includes("proximo split") || norm.includes("edicao sem temporada");
  });

  if (removed.length === 0 && badSeenKeys.length === 0) return ledger;

  const keptTitles = existingTitles.filter((t) => !isAutoPlaceholderSplitLabel(t.label));
  const nextLol = ledger.lol ? { ...ledger.lol } : undefined;
  const nextCs2 = ledger.cs2 ? { ...ledger.cs2 } : undefined;

  for (const t of removed) {
    const g = (t.game ?? "lol") as GameId;
    const bucket = g === "cs2" ? nextCs2 : nextLol;
    if (!bucket) continue;
    const key = t.teamName.trim().toLowerCase();
    const row = bucket[key];
    if (row && (row.titles ?? 0) > 0) {
      bucket[key] = { ...row, titles: Math.max(0, row.titles - 1) };
    }
  }

  let nextSeen = ledger.seen;
  if (badSeenKeys.length > 0 && ledger.seen) {
    nextSeen = { ...ledger.seen };
    for (const [k] of badSeenKeys) {
      delete nextSeen[k];
    }
  }

  return {
    ...ledger,
    lol: nextLol,
    cs2: nextCs2,
    titles: keptTitles,
    seen: nextSeen,
  };
}

/** Rótulo da próxima temporada ("2026 Split 1" → "2026 Split 2", "2061 - 1" → "2061 - 2", "2061 - 2" → "2062 - 1"). */
export function nextSeasonLabel(
  season?: string,
  history?: ChampionHistoryEntry[],
): string {
  const cleanSeason = (season ?? "").trim();
  const baseSource =
    cleanSeason && !isAutoPlaceholderSplitLabel(cleanSeason)
      ? cleanSeason
      : (stripAutoPlaceholderHistoryEntries(history)[0]?.splitLabel ?? "")
          .replace(/\s*\(Série B\)\s*$/i, "")
          .trim();

  if (!baseSource) return "";

  const yearDashSplit = baseSource.match(/^(\d{4})(\s*[-/]\s*)(\d+)$/);
  if (yearDashSplit) {
    const yr = Number(yearDashSplit[1]);
    const sep = yearDashSplit[2];
    const sp = Number(yearDashSplit[3]);
    return sp >= 2 ? `${yr + 1}${sep}1` : `${yr}${sep}${sp + 1}`;
  }

  const split = baseSource.match(/split\s*(\d+)/i);
  if (split) {
    const n = Number(split[1]) + 1;
    return baseSource.replace(/split\s*\d+/i, `Split ${n}`);
  }

  const pureYear = baseSource.match(/^(\d{4})$/);
  if (pureYear) {
    return `${Number(pureYear[1]) + 1}`;
  }

  // "Temporada (2)" → "Temporada (3)" (sem acumular sufixo a cada split).
  const paren = baseSource.match(/^(.*?)\s*\((\d+)\)\s*$/);
  if (paren) return `${paren[1]} (${Number(paren[2]) + 1})`;
  return `${baseSource} (2)`;
}

/** Limpa o campo `season` se estiver corrompido com "Próximo Split..." */
export function sanitizeChampionshipSeason(
  season?: string,
  history?: ChampionHistoryEntry[],
): string | undefined {
  const clean = (season ?? "").trim();
  if (clean && !isAutoPlaceholderSplitLabel(clean)) return clean;
  const inferred = nextSeasonLabel(undefined, history).trim();
  return inferred || undefined;
}

/**
 * Não salva campeões automaticamente antes do usuário confirmar em "Salvar no Histórico":
 * apenas higieniza eventuais registros automáticos legados com rótulo "Próximo Split".
 */
export function archiveCompletedChampions(c: Championship): Championship {
  const cleanedHistory = stripAutoPlaceholderHistoryEntries(c.history);
  const cleanedSerieBHistory = c.serieB
    ? stripAutoPlaceholderHistoryEntries(c.serieB.history)
    : undefined;
  return {
    ...c,
    season: sanitizeChampionshipSeason(c.season, cleanedHistory),
    history: cleanedHistory,
    serieB: c.serieB
      ? {
          ...c.serieB,
          history: cleanedSerieBHistory ?? [],
        }
      : undefined,
  };
}

/**
 * Copia a estrutura de fases de uma série para um novo split: mesmos nomes,
 * tipos e configurações; a primeira fase já vem semeada com os novos times e
 * as demais nascem limpas (preenchidas depois com "Puxar classificados").
 *
 * PRESERVA ESTRITAMENTE:
 * - O número e nomes originais de grupos (NUNCA altera grupo único de 1 para 2!)
 * - Configurações de chave (Bo1/Bo3/Bo5, slots, single/double elim)
 * - Flags de Play-in Internacional e vagas de avanço
 */
export function buildFreshPhases(sourcePhases: Phase[], teamIds: string[]): Phase[] {
  // Campeonatos de 3 Stages Suíços: ao resetar para um novo split/ano, mantém
  // #1–#8 esperando no Stage 3, #9–#16 esperando no Stage 2 e #17+ iniciando no Stage 1.
  const isThreeStageSwiss =
    sourcePhases.length >= 3 &&
    sourcePhases[0]?.kind === "swiss" &&
    sourcePhases[1]?.kind === "swiss" &&
    sourcePhases[2]?.kind === "swiss" &&
    teamIds.length >= 12;

  if (isThreeStageSwiss) {
    const total = teamIds.length;
    const topCount = total >= 24 ? 8 : Math.floor(total / 4);
    const midCount = total >= 24 ? 8 : Math.floor(total / 4);
    const topIds = teamIds.slice(0, topCount);
    const midIds = teamIds.slice(topCount, topCount + midCount);
    const stage1Ids = teamIds.slice(topCount + midCount);
    const stage1Advance = Math.max(2, Math.min(8, Math.floor(stage1Ids.length / 2)));
    const stage2Advance = Math.max(2, Math.min(8, Math.floor((midIds.length + stage1Advance) / 2)));
    const stage3Advance = Math.max(2, Math.min(8, Math.floor((topIds.length + stage2Advance) / 2)));

    return sourcePhases.map((p, i) => {
      const config = { ...p.config };
      if (i === 0) {
        return {
          id: uid(),
          name: p.name,
          kind: p.kind,
          config,
          matches: stage1Ids.length >= 2 ? buildPhaseMatches(config, stage1Ids, []) : [],
          internationalPlayIn: p.internationalPlayIn,
          advanceCount: stage1Advance,
          directTeamIds: undefined,
          banner: p.banner,
          seededTeamIds: stage1Ids,
        };
      }
      if (i === 1) {
        return {
          id: uid(),
          name: p.name,
          kind: p.kind,
          config,
          matches: [],
          internationalPlayIn: p.internationalPlayIn,
          advanceCount: stage2Advance,
          directTeamIds: midIds,
          banner: p.banner,
          seededTeamIds: [],
        };
      }
      if (i === 2) {
        return {
          id: uid(),
          name: p.name,
          kind: p.kind,
          config,
          matches: [],
          internationalPlayIn: p.internationalPlayIn,
          advanceCount: stage3Advance,
          directTeamIds: topIds,
          banner: p.banner,
          seededTeamIds: [],
        };
      }
      return {
        id: uid(),
        name: p.name,
        kind: p.kind,
        config,
        matches: [],
        internationalPlayIn: p.internationalPlayIn,
        advanceCount: p.advanceCount,
        directTeamIds: undefined,
        banner: p.banner,
        seededTeamIds: [],
      };
    });
  }

  return sourcePhases.map((p, i) => {
    const isFirst = i === 0;
    let config = { ...p.config };
    let groups: Group[] = [];

    if (config.kind === "groups") {
      // PRESERVA o número exato de grupos configurado pelo usuário!
      const groupCount = Math.max(1, config.groupCount || (p.groups?.length ?? 1));
      config = { ...config, groupCount };

      groups = Array.from({ length: groupCount }, (_, gi) => {
        const existingName = p.groups?.[gi]?.name;
        const defaultName = groupCount === 1 ? "Grupo Único" : `Grupo ${String.fromCharCode(65 + gi)}`;
        return {
          id: uid(),
          name: existingName || defaultName,
          teamIds: [] as string[],
        };
      });

      if (isFirst) {
        if (config.format === "gsl") {
          teamIds.forEach((tid, idx) => {
            const targetGroup = Math.floor(idx / 4);
            if (groups[targetGroup]) {
              groups[targetGroup].teamIds.push(tid);
            } else if (groups[groups.length - 1]) {
              groups[groups.length - 1].teamIds.push(tid);
            }
          });
        } else {
          // Distribuição serpentina entre os grupos existentes:
          let teamIndex = 0;
          for (let round = 0; teamIndex < teamIds.length; round++) {
            const order =
              round % 2 === 0
                ? Array.from({ length: groupCount }, (_, k) => k)
                : Array.from({ length: groupCount }, (_, k) => groupCount - 1 - k);
            for (const g of order) {
              if (teamIndex >= teamIds.length) break;
              groups[g]?.teamIds.push(teamIds[teamIndex]);
              teamIndex++;
            }
          }
        }
      }
    }

    let matches = isFirst ? buildPhaseMatches(config, teamIds, groups) : [];
    if (
      isFirst &&
      config.kind === "groups" &&
      config.format !== "gsl" &&
      groups.length === 2 &&
      p.matches.some((m) => m.groupId === "cross-conference")
    ) {
      const maxIntraRound = matches.reduce((m, x) => Math.max(m, x.round ?? 0), -1);
      matches = [
        ...matches,
        ...buildCrossConferenceMatches(groups, config.bestOf, maxIntraRound + 1),
      ];
    }
    return {
      id: uid(),
      name: p.name,
      kind: p.kind,
      config,
      groups: config.kind === "groups" ? groups : undefined,
      matches,
      internationalPlayIn: p.internationalPlayIn,
      advanceCount: teamIds.length === 0 && !p.internationalPlayIn ? undefined : p.advanceCount,
      directTeamIds: teamIds.length === 0 ? undefined : p.directTeamIds,
      banner: p.banner,
      seededTeamIds: isFirst ? teamIds : [],
    };
  });
}

/**
 * Gera confrontos inter-conferência no estilo NFL (até 4 rodadas cruzando Norte × Sul).
 */
export function buildCrossConferenceMatches(
  groups: Group[],
  bestOf: BestOf,
  startRound: number,
): Match[] {
  if (groups.length !== 2) return [];
  const northIds = groups[0]?.teamIds ?? [];
  const southIds = groups[1]?.teamIds ?? [];
  const pairs = Math.min(northIds.length, southIds.length);
  if (pairs === 0) return [];
  const crossRounds = Math.min(4, northIds.length, southIds.length);
  const crossMatches: Match[] = [];
  for (let k = 0; k < crossRounds; k++) {
    const rIdx = startRound + k;
    for (let i = 0; i < pairs; i++) {
      const a = northIds[i];
      const b = southIds[(i + k) % southIds.length];
      if (!a || !b || a === b) continue;
      crossMatches.push({
        id: uid(),
        teamAId: a,
        teamBId: b,
        winnerId: null,
        bestOf,
        round: rIdx,
        slot: i,
        groupId: "cross-conference",
        roundName: `Inter-Conferência R${k + 1}`,
      });
    }
  }
  return crossMatches;
}

function cleanPhaseGroupsForActiveTeams(groups: Group[], activeTeamIds: string[]): Group[] {
  const activeSet = new Set(activeTeamIds);
  const placed = new Set<string>();
  const cleaned = groups.map((g) => {
    const nextIds: string[] = [];
    for (const id of g.teamIds) {
      if (activeSet.has(id) && !placed.has(id)) {
        placed.add(id);
        nextIds.push(id);
      }
    }
    return { ...g, teamIds: nextIds };
  });

  if (cleaned.length === 0) return cleaned;

  for (const tid of activeTeamIds) {
    if (placed.has(tid)) continue;
    let smallestIdx = 0;
    for (let i = 1; i < cleaned.length; i++) {
      if (cleaned[i].teamIds.length < cleaned[smallestIdx].teamIds.length) {
        smallestIdx = i;
      }
    }
    cleaned[smallestIdx] = {
      ...cleaned[smallestIdx],
      teamIds: [...cleaned[smallestIdx].teamIds, tid],
    };
    placed.add(tid);
  }

  return cleaned;
}

/**
 * Sorteia aleatoriamente os times entre os grupos existentes de uma fase de grupos/conferências,
 * mantendo os nomes dos grupos, o balanceamento de vagas e regenerando os confrontos
 * (inclusive rodadas inter-conferência no estilo NFL quando aplicável).
 */
export function redrawPhaseGroups(
  phase: Phase,
  activeTeamIds: string[],
  opts?: { conferencesEnabled?: boolean; rng?: () => number },
): Phase {
  if (phase.kind !== "groups" || phase.config.kind !== "groups") return phase;
  const existingGroups = phase.groups ?? [];
  const groupCount = Math.max(1, phase.config.groupCount || existingGroups.length);
  if (groupCount < 2) return phase;

  const uniqueIds = Array.from(new Set(activeTeamIds.filter(Boolean)));
  if (uniqueIds.length < 2) return phase;

  const rng = opts?.rng ?? Math.random;
  const shuffleOnce = (arr: string[]): string[] => {
    const out = [...arr];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };

  const signatureOf = (groups: Group[]): string =>
    groups
      .map((g) => [...g.teamIds].sort().join(","))
      .join("|");

  const prevSig = existingGroups.length === groupCount ? signatureOf(existingGroups) : "";

  const distribute = (ids: string[]): Group[] => {
    const nextGroups: Group[] = Array.from({ length: groupCount }, (_, gi) => ({
      id: existingGroups[gi]?.id ?? uid(),
      name:
        existingGroups[gi]?.name ||
        `Grupo ${String.fromCharCode(65 + gi)}`,
      teamIds: [],
    }));

    if (phase.config.kind === "groups" && phase.config.format === "gsl") {
      ids.forEach((tid, idx) => {
        const target = Math.min(groupCount - 1, Math.floor(idx / 4));
        nextGroups[target].teamIds.push(tid);
      });
    } else {
      ids.forEach((tid, idx) => {
        nextGroups[idx % groupCount].teamIds.push(tid);
      });
    }
    return nextGroups;
  };

  let shuffled = shuffleOnce(uniqueIds);
  let nextGroups = distribute(shuffled);
  // Tenta evitar cair exatamente na mesma divisão de grupos anterior
  if (uniqueIds.length >= 4 && prevSig) {
    for (let attempt = 0; attempt < 6; attempt++) {
      if (signatureOf(nextGroups) !== prevSig) break;
      shuffled = shuffleOnce(uniqueIds);
      nextGroups = distribute(shuffled);
    }
  }

  const allGroupIds = nextGroups.flatMap((g) => g.teamIds);
  const hasCrossConf =
    phase.matches.some((m) => m.groupId === "cross-conference") ||
    (Boolean(opts?.conferencesEnabled) && nextGroups.length === 2);

  const intra = buildPhaseMatches(phase.config, allGroupIds, nextGroups);
  const maxIntraRound = intra.reduce((m, x) => Math.max(m, x.round ?? 0), -1);
  const cross =
    hasCrossConf && phase.config.format !== "gsl"
      ? buildCrossConferenceMatches(nextGroups, phase.config.bestOf, maxIntraRound + 1)
      : [];

  return {
    ...phase,
    groups: nextGroups,
    matches: [...intra, ...cross],
    seededTeamIds: allGroupIds,
  };
}

/**
 * Reseta fases de um campeonato preservando os grupos existentes, mas reconstruindo
 * partidas com os times ATIVOS para que times recém-aprovados (ex: expansão/conferências)
 * nunca fiquem 0-0 com partidas presas em IDs de ex-times (formerTeams).
 */
export function resetPhasesForActiveTeams(
  phases: Phase[],
  activeTeamIds: string[],
  opts?: { conferencesEnabled?: boolean },
): Phase[] {
  const activeSet = new Set(activeTeamIds);
  const isThreeStageSwiss =
    phases.length >= 3 &&
    phases[0]?.kind === "swiss" &&
    phases[1]?.kind === "swiss" &&
    phases[2]?.kind === "swiss" &&
    activeTeamIds.length >= 12;

  return phases.map((p, idx) => {
    // Fase 0 de Grupos / Conferências: mantém os grupos com times ativos e regenera o calendário
    if (idx === 0 && p.kind === "groups" && p.config.kind === "groups" && p.groups && p.groups.length > 0) {
      const cleanGroups = cleanPhaseGroupsForActiveTeams(p.groups, activeTeamIds);
      const allGroupIds = cleanGroups.flatMap((g) => g.teamIds);
      const hasCrossConf =
        p.matches.some((m) => m.groupId === "cross-conference") ||
        (Boolean(opts?.conferencesEnabled) && cleanGroups.length === 2);
      const intra = buildPhaseMatches(p.config, allGroupIds, cleanGroups);
      const maxIntraRound = intra.reduce((m, x) => Math.max(m, x.round ?? 0), -1);
      const cross =
        hasCrossConf && p.config.format !== "gsl"
          ? buildCrossConferenceMatches(cleanGroups, p.config.bestOf, maxIntraRound + 1)
          : [];
      return {
        ...p,
        groups: cleanGroups,
        matches: [...intra, ...cross],
        seededTeamIds: allGroupIds,
      };
    }

    // Fase 0 Suíça: se houver IDs obsoletos ou time ativo faltando, reconstrói a Rodada 1
    if (idx === 0 && p.kind === "swiss" && p.config.kind === "swiss" && activeTeamIds.length >= 2) {
      const reservedDirect = new Set(
        isThreeStageSwiss
          ? phases
              .slice(1)
              .flatMap((sp) => sp.directTeamIds ?? [])
              .filter((id) => activeSet.has(id))
          : [],
      );
      const stageIds = isThreeStageSwiss
        ? activeTeamIds.filter((id) => !reservedDirect.has(id))
        : activeTeamIds;
      return {
        ...p,
        matches: stageIds.length >= 2 ? buildPhaseMatches(p.config, stageIds, []) : [],
        seededTeamIds: stageIds,
      };
    }

    // Fase 0 Mata-Mata: se houver algum ID obsoleto, reconstrói com os times ativos
    if (idx === 0 && p.kind === "bracket" && p.config.kind === "bracket" && activeTeamIds.length >= 2) {
      const hasStaleOrMissing =
        p.matches.some(
          (m) =>
            (m.teamAId !== null && !activeSet.has(m.teamAId)) ||
            (m.teamBId !== null && !activeSet.has(m.teamBId)),
        ) ||
        activeTeamIds.some(
          (id) => !p.matches.some((m) => m.teamAId === id || m.teamBId === id),
        );
      if (hasStaleOrMissing) {
        return {
          ...p,
          matches: buildPhaseMatches(p.config, activeTeamIds, []),
          seededTeamIds: activeTeamIds,
        };
      }
    }

    const fedIds = new Set<string>();
    for (const m of p.matches) {
      if (m.nextMatchId) fedIds.add(m.nextMatchId);
      if (m.loserNextMatchId) fedIds.add(m.loserNextMatchId);
    }

    const sanitizeId = (id: string | null, matchId: string): string | null => {
      if (fedIds.has(matchId)) return null;
      if (!id) return null;
      return activeSet.has(id) ? id : null;
    };

    return {
      ...p,
      groups: p.groups?.map((g) => ({
        ...g,
        teamIds: g.teamIds.filter((id) => activeSet.has(id)),
      })),
      directTeamIds: p.directTeamIds?.filter((id) => activeSet.has(id)),
      seededTeamIds: p.seededTeamIds?.filter((id) => activeSet.has(id)),
      matches: p.matches.map((m) => ({
        ...m,
        winnerId: null,
        scoreA: undefined,
        scoreB: undefined,
        formEffect: undefined,
        teamAId: sanitizeId(m.teamAId, m.id),
        teamBId: sanitizeId(m.teamBId, m.id),
      })),
    };
  });
}

function healDivisionPhases(
  phases: Phase[],
  activeTeamIds: string[],
  conferencesEnabled?: boolean,
): { phases: Phase[]; changed: boolean } {
  if (phases.length === 0 || activeTeamIds.length < 2) {
    return { phases, changed: false };
  }
  const activeSet = new Set(activeTeamIds);
  let changed = false;

  const nextPhases = phases.map((p, idx) => {
    if (idx > 0) {
      const hasStaleUnplayed = p.matches.some(
        (m) =>
          !m.winnerId &&
          ((m.teamAId !== null && !activeSet.has(m.teamAId)) ||
            (m.teamBId !== null && !activeSet.has(m.teamBId))),
      );
      if (!hasStaleUnplayed) return p;
      changed = true;
      return {
        ...p,
        matches: p.matches.map((m) =>
          m.winnerId
            ? m
            : {
                ...m,
                teamAId: m.teamAId && activeSet.has(m.teamAId) ? m.teamAId : null,
                teamBId: m.teamBId && activeSet.has(m.teamBId) ? m.teamBId : null,
              },
        ),
      };
    }

    // Fase 0: garante grupos consistentes e remapeia partidas NÃO JOGADAS com IDs de ex-times
    let nextGroups = p.groups;
    let groupsChanged = false;
    if (p.kind === "groups" && p.groups && p.groups.length > 0) {
      const cleaned = cleanPhaseGroupsForActiveTeams(p.groups, activeTeamIds);
      const sameGroups =
        cleaned.length === p.groups.length &&
        cleaned.every(
          (g, gi) =>
            g.teamIds.length === p.groups![gi].teamIds.length &&
            g.teamIds.every((id, ti) => id === p.groups![gi].teamIds[ti]),
        );
      if (!sameGroups) {
        nextGroups = cleaned;
        groupsChanged = true;
      }
    }

    const hasAnyPlayed = p.matches.some((m) => !!m.winnerId);
    const unplayedStaleIds: string[] = [];
    const unplayedStaleGroup = new Map<string, string>();
    for (const m of p.matches) {
      if (m.winnerId) continue;
      for (const id of [m.teamAId, m.teamBId]) {
        if (id && !activeSet.has(id)) {
          if (!unplayedStaleIds.includes(id)) unplayedStaleIds.push(id);
          if (m.groupId && m.groupId !== "cross-conference" && !unplayedStaleGroup.has(id)) {
            unplayedStaleGroup.set(id, m.groupId);
          }
        }
      }
    }

    // Se NENHUM jogo foi simulado na fase 0 e há IDs obsoletos ou time ativo sem jogos, reconstrói limpo
    const activePlayedOrScheduled = new Set<string>();
    for (const m of p.matches) {
      if (m.teamAId && activeSet.has(m.teamAId)) activePlayedOrScheduled.add(m.teamAId);
      if (m.teamBId && activeSet.has(m.teamBId)) activePlayedOrScheduled.add(m.teamBId);
    }
    const orphanActiveIds = activeTeamIds.filter((id) => !activePlayedOrScheduled.has(id));

    if (
      !hasAnyPlayed &&
      p.kind === "groups" &&
      p.config.kind === "groups" &&
      nextGroups &&
      nextGroups.length > 0 &&
      (unplayedStaleIds.length > 0 || orphanActiveIds.length > 0 || groupsChanged)
    ) {
      changed = true;
      const rebuilt = resetPhasesForActiveTeams(
        [{ ...p, groups: nextGroups }],
        activeTeamIds,
        { conferencesEnabled },
      )[0];
      return rebuilt;
    }

    // Se já houve jogos simulados mas ainda há jogos em aberto com IDs obsoletos, remapeia 1-para-1
    if (unplayedStaleIds.length > 0 && orphanActiveIds.length > 0) {
      const remainingOrphans = [...orphanActiveIds];
      const staleToActive = new Map<string, string>();

      for (const staleId of unplayedStaleIds) {
        const preferredGroupId = unplayedStaleGroup.get(staleId);
        let pickedIdx = -1;
        if (preferredGroupId && nextGroups) {
          const targetGroup = nextGroups.find((g) => g.id === preferredGroupId);
          if (targetGroup) {
            pickedIdx = remainingOrphans.findIndex((oid) => targetGroup.teamIds.includes(oid));
          }
        }
        if (pickedIdx === -1 && remainingOrphans.length > 0) {
          pickedIdx = 0;
        }
        if (pickedIdx !== -1) {
          const [replacement] = remainingOrphans.splice(pickedIdx, 1);
          staleToActive.set(staleId, replacement);
        }
      }

      if (staleToActive.size > 0) {
        changed = true;
        const mapId = (id: string | null): string | null =>
          id && staleToActive.has(id) ? staleToActive.get(id)! : id;
        const nextMatches = p.matches.map((m) => {
          if (m.winnerId) return m;
          const a = mapId(m.teamAId);
          const b = mapId(m.teamBId);
          if (a && b && a === b) return m;
          return a === m.teamAId && b === m.teamBId ? m : { ...m, teamAId: a, teamBId: b };
        });
        return {
          ...p,
          groups: nextGroups,
          matches: nextMatches,
          seededTeamIds: p.seededTeamIds?.map((id) => staleToActive.get(id) ?? id),
        };
      }
    }

    if (groupsChanged) {
      changed = true;
      return { ...p, groups: nextGroups };
    }
    return p;
  });

  return { phases: changed ? nextPhases : phases, changed };
}

/**
 * Auto-cura saves existentes que ficaram com partidas em aberto apontando para ex-times
 * (por exemplo após um Reset antigo seguido de troca de vaga em Conferências).
 * Nunca altera resultados de partidas já encerradas (winnerId !== null).
 */
export function healOrphanedPhaseMatches(c: Championship): Championship {
  const main = healDivisionPhases(
    c.phases,
    c.teams.map((t) => t.id),
    c.conferencesEnabled,
  );
  const serieB = c.serieB
    ? healDivisionPhases(
        c.serieB.phases,
        c.serieB.teams.map((t) => t.id),
        false,
      )
    : null;

  if (!main.changed && !serieB?.changed) return c;
  return {
    ...c,
    phases: main.phases,
    serieB:
      c.serieB && serieB
        ? {
            ...c.serieB,
            phases: serieB.phases,
          }
        : c.serieB,
  };
}

/**
 * Chave do play-in de promoção: os 4 times se enfrentam em eliminação dupla
 * (formato GSL) até sobrarem 2. Rodada 1 sempre cruza as séries:
 * vice-campeão B × penúltimo A e campeão B × último A. Quem perde duas está
 * fora; sobrevivem o vencedor da "Final da Vaga 1" e o da "Decisão da Vaga 2".
 */
/**
 * Retorna TODOS os times Convidados (não-fixos) da Série A ordenados do PIOR
 * para o MELHOR na temporada — usado quando o sistema de Franquias está ativo
 * para que todos os K convidados disputem vaga contra o Top K da Série B.
 */
export function getFranchiseGuestTeams(
  phases: Phase[],
  teams: Team[],
  franchise?: FranchiseGovernance,
): Team[] {
  if (!franchise?.enabled) return [];
  const guests = teams.filter((t) => !isFranchiseTeam(t, franchise));
  if (guests.length === 0) return [];
  const byId = new Map(guests.map((t) => [t.id, t]));
  const allowedIds = new Set(guests.map((t) => t.id));

  const groupsPhase = [...phases]
    .reverse()
    .find(
      (p) =>
        p.kind === "groups" &&
        (p.config as GroupsConfig).format !== "gsl" &&
        (p.groups?.length ?? 0) > 0,
    );
  const rec = new Map<string, { w: number; l: number }>();
  for (const t of guests) rec.set(t.id, { w: 0, l: 0 });

  const source = groupsPhase ? [groupsPhase] : phases;
  for (const p of source) {
    for (const m of p.matches) {
      if (!m.winnerId || !m.teamAId || !m.teamBId || m.bye) continue;
      const loserId = m.winnerId === m.teamAId ? m.teamBId : m.teamAId;
      if (allowedIds.has(m.winnerId)) {
        const w = rec.get(m.winnerId);
        if (w) w.w += 1;
      }
      if (allowedIds.has(loserId)) {
        const l = rec.get(loserId);
        if (l) l.l += 1;
      }
    }
  }

  return Array.from(rec.entries())
    .map(([id, r]) => ({ id, ...r }))
    .sort((a, b) => a.w - b.w || b.l - a.l)
    .map((r) => byId.get(r.id))
    .filter((t): t is Team => !!t);
}

export const FRANCHISE_PROMO_SWISS_CONFIG: SwissConfig = {
  kind: "swiss",
  winsToAdvance: 3,
  lossesToEliminate: 3,
  defaultBestOf: 3,
};

/**
 * Monta a Rodada 1 da Fase Suíça do Play-In Tier 2 de Franquias (K Convidados A × Top K Série B):
 * 3 vitórias garante vaga na Série A · 3 derrotas manda para a Série B (Bo3).
 */
export function buildFranchisePromotionMatches(
  guestTeamsA: Team[],
  topTeamsB: Team[],
): Match[] {
  const count = Math.min(guestTeamsA.length, topTeamsB.length);
  const matches: Match[] = [];
  for (let i = 0; i < count; i++) {
    const teamB = topTeamsB[i]; // #1 B, #2 B, ..., #K B
    const teamA = guestTeamsA[i]; // Pior convidado A ... melhor convidado A
    matches.push({
      id: uid(),
      round: 0,
      slot: i,
      bestOf: FRANCHISE_PROMO_SWISS_CONFIG.defaultBestOf,
      teamAId: teamB.id,
      teamBId: teamA.id,
      winnerId: null,
      roundName: `Rodada 1 · 0-0`,
    });
  }
  return matches;
}

export function buildPromotionBracket(
  bottomA: Team[],
  finalistsB: { championId: string; runnerUpId: string },
): Match[] {
  const ultimo = bottomA[0];
  const penultimo = bottomA[1];
  const group: Group = {
    id: uid(),
    name: "Play-in Promoção",
    teamIds: [finalistsB.runnerUpId, finalistsB.championId, ultimo.id, penultimo.id],
  };
  const raw = generateGSLGroup(group, 5, 5, 5, 5);
  const nameFor = (m: Match): string => {
    const upper = (m.bracketSide ?? "upper") === "upper";
    const round = m.round ?? 0;
    if (upper && round === 0)
      return (m.slot ?? 0) === 0
        ? "Play-in · Rodada 1 · Vice B × Penúltimo A"
        : "Play-in · Rodada 1 · Campeão B × Último A";
    if (upper && round === 1) return "Play-in · Final da Vaga 1";
    if (!upper && round === 1) return "Play-in · Repescagem";
    return "Play-in · Decisão da Vaga 2";
  };
  return raw.map((m) => ({ ...m, groupId: undefined, roundName: nameFor(m) }));
}

/**
 * Resultado do play-in: os 2 sobreviventes (garantidos na Série A) e os 2
 * eliminados (vão para a Série B). Só retorna quando a chave está decidida.
 */
export function promotionOutcome(
  matches: Match[],
  swissConfig?: SwissConfig,
): { qualified: string[]; eliminated: string[] } | null {
  if (matches.length === 0) return null;

  // Formato Fase Suíça (Franquias K×K: 3V garante Série A, 3D manda pra Série B)
  if (swissConfig) {
    const teamIds = Array.from(
      new Set(
        matches
          .filter((m) => (m.round ?? 0) === 0)
          .flatMap((m) => [m.teamAId, m.teamBId])
          .filter((x): x is string => !!x),
      ),
    );
    if (teamIds.length < 2) return null;
    if (matches.some((m) => !m.bye && m.teamAId && m.teamBId && !m.winnerId)) return null;

    const rec = new Map(teamIds.map((id) => [id, { w: 0, l: 0 }]));
    for (const m of matches) {
      if (m.bye && m.winnerId) {
        const w = rec.get(m.winnerId);
        if (w) w.w += 1;
        continue;
      }
      if (!m.winnerId || !m.teamAId || !m.teamBId) continue;
      const loserId = m.winnerId === m.teamAId ? m.teamBId : m.teamAId;
      const w = rec.get(m.winnerId);
      const l = rec.get(loserId);
      if (w) w.w += 1;
      if (l) l.l += 1;
    }

    const qualified: string[] = [];
    const eliminated: string[] = [];
    for (const id of teamIds) {
      const r = rec.get(id)!;
      if (r.w >= swissConfig.winsToAdvance) qualified.push(id);
      else if (r.l >= swissConfig.lossesToEliminate) eliminated.push(id);
      else return null; // ainda há times ativos
    }
    return { qualified, eliminated };
  }

  // Fallback legado (séries diretas sem lower bracket)
  const hasLower = matches.some((m) => m.bracketSide === "lower");
  if (!hasLower) {
    if (matches.some((m) => !m.winnerId || !m.teamAId || !m.teamBId)) return null;
    const qualified: string[] = [];
    const eliminated: string[] = [];
    for (const m of matches) {
      if (!m.winnerId || !m.teamAId || !m.teamBId) return null;
      qualified.push(m.winnerId);
      eliminated.push(m.winnerId === m.teamAId ? m.teamBId : m.teamAId);
    }
    return { qualified, eliminated };
  }

  // Formato clássico GSL (4 times, eliminação dupla até sobrarem 2)
  const wm = matches.find((m) => (m.bracketSide ?? "upper") === "upper" && (m.round ?? 0) === 1);
  const dm = matches.find((m) => m.bracketSide === "lower" && (m.round ?? 0) === 2);
  const lm = matches.find((m) => m.bracketSide === "lower" && (m.round ?? 0) === 1);
  if (!wm?.winnerId || !dm?.winnerId || !lm) return null;
  const loserOf = (m: Match) => (m.winnerId === m.teamAId ? m.teamBId : m.teamAId);
  const dmLoser = loserOf(dm);
  const lmLoser = loserOf(lm);
  if (!dmLoser || !lmLoser) return null;
  return { qualified: [wm.winnerId, dm.winnerId], eliminated: [dmLoser, lmLoser] };
}

/**
 * Ranking completo da temporada de uma série (1º primeiro): ordem de
 * eliminação no mata-mata final (campeão, vice, semifinalistas...); times que
 * não entraram no mata-mata entram depois, pela classificação da fase de
 * grupos (ou pelo retrospecto geral, se não houver grupos).
 */
export function seriesRanking(
  phases: Phase[],
  teams: Team[],
  extraLookupTeams: Team[] = [],
): Team[] {
  const byId = new Map([...extraLookupTeams, ...teams].map((t) => [t.id, t]));
  const ranked: string[] = [];
  const seen = new Set<string>();
  const push = (id?: string | null) => {
    if (id && !seen.has(id) && byId.has(id)) {
      seen.add(id);
      ranked.push(id);
    }
  };

  const finalPhase = [...phases].reverse().find((p) => p.kind === "bracket");
  if (finalPhase) {
    const finalMatch = [...finalPhase.matches].sort(
      (a, b) => finalPriority(b) - finalPriority(a) || (b.round ?? 0) - (a.round ?? 0),
    )[0];
    if (finalMatch?.winnerId) {
      push(finalMatch.winnerId);
      push(finalMatch.winnerId === finalMatch.teamAId ? finalMatch.teamBId : finalMatch.teamAId);
    }
    // Profundidade da eliminação: rodada da última derrota de cada time.
    const lossDepth = new Map<string, number>();
    const lossOrder = new Map<string, number>();
    finalPhase.matches.forEach((m, idx) => {
      if (!m.winnerId || !m.teamAId || !m.teamBId) return;
      const loser = m.winnerId === m.teamAId ? m.teamBId : m.teamAId;
      if (loser === finalMatch?.winnerId) return;
      const depth = lossDepth.get(loser);
      if (depth === undefined || (m.round ?? 0) > depth) {
        lossDepth.set(loser, m.round ?? 0);
        lossOrder.set(loser, idx);
      }
    });
    Array.from(lossDepth.entries())
      .sort((a, b) => b[1] - a[1] || (lossOrder.get(b[0]) ?? 0) - (lossOrder.get(a[0]) ?? 0))
      .forEach(([id]) => push(id));
    // Times que apareceram no mata-mata mas nunca perderam (chave incompleta).
    finalPhase.matches.forEach((m) => {
      push(m.teamAId);
      push(m.teamBId);
    });
  }

  // Quem não entrou no mata-mata: classificação da última fase de grupos
  // (turno único) ou, sem grupos, retrospecto geral da temporada.
  const rest = teams.filter((t) => !seen.has(t.id));
  if (rest.length > 0) {
    const rec = new Map<string, { w: number; l: number }>();
    const ensure = (id: string) => {
      if (!rec.has(id)) rec.set(id, { w: 0, l: 0 });
      return rec.get(id)!;
    };
    const groupsPhase = [...phases]
      .reverse()
      .find(
        (p) =>
          p.kind === "groups" &&
          (p.config as GroupsConfig).format !== "gsl" &&
          (p.groups?.length ?? 0) > 0,
      );
    const scan = groupsPhase ? groupsPhase.matches : phases.flatMap((p) => p.matches);
    for (const m of scan) {
      if (!m.winnerId || !m.teamAId || !m.teamBId || m.bye) continue;
      const loserId = m.winnerId === m.teamAId ? m.teamBId : m.teamAId;
      ensure(m.winnerId).w += 1;
      ensure(loserId).l += 1;
    }
    rest
      .slice()
      .sort((a, b) => {
        const ra = rec.get(a.id) ?? { w: 0, l: 0 };
        const rb = rec.get(b.id) ?? { w: 0, l: 0 };
        return rb.w - ra.w || ra.l - rb.l;
      })
      .forEach((t) => push(t.id));
  }

  return ranked.map((id) => byId.get(id)).filter((t): t is Team => !!t);
}

/**
 * Monta o campeonato do próximo split aplicando a promoção/rebaixamento:
 * sobreviventes do play-in → Série A; eliminados → Série B; os demais ficam.
 * Preserva 100% das fases, formato, histórico de campeões e metadados.
 */
export function buildNextSplitChampionship(
  c: Championship,
  career?: CareerLedger,
  allChampionships?: Championship[],
): Championship | null {
  return buildNextSplitWithGlobalMarket(c, career, allChampionships).next;
}

export function buildNextSplitWithGlobalMarket(
  c: Championship,
  career?: CareerLedger,
  allChampionships?: Championship[],
): { next: Championship | null; externalUpdates: ExternalLeagueUpdate[] } {
  let teamA = c.teams;
  let teamB: Team[] | null = null;
  // Quem caiu da Série A para a Série B neste recesso (abala a cultura).
  let relegatedIds = new Set<string>();

  if (c.serieB) {
    if (c.promotion) {
      const outcome = promotionOutcome(c.promotion.matches, c.promotion.swissConfig);
      if (outcome && outcome.qualified.length > 0) {
        const participantIds = new Set(
          c.promotion.matches.flatMap((m) => [m.teamAId, m.teamBId]).filter((id): id is string => !!id),
        );
        const allTeams = [...c.teams, ...c.serieB.teams];
        const byId = new Map(allTeams.map((t) => [t.id, t]));
        teamA = [
          ...c.teams.filter((t) => !participantIds.has(t.id)),
          ...outcome.qualified.map((id) => byId.get(id)).filter((t): t is Team => !!t),
        ];
        teamB = [
          ...c.serieB.teams.filter((t) => !participantIds.has(t.id)),
          ...outcome.eliminated.map((id) => byId.get(id)).filter((t): t is Team => !!t),
        ];
        relegatedIds = new Set(outcome.eliminated.filter((id) => c.teams.some((t) => t.id === id)));
      } else {
        teamB = c.serieB.teams;
      }
    } else {
      teamB = c.serieB.teams;
    }
  }

  // ---------- RECESSO: os elencos EVOLUEM de verdade ----------
  const championId = seriesFinalists(c.phases)?.championId ?? null;
  const recordsA = seasonRecords(c.phases);
  const recordsB = seasonRecords(c.serieB?.phases ?? []);
  const nextLabel = nextSeasonLabel(c.season, c.history) || "Nova Temporada";
  const offseasonLog: MomentumEvent[] = [];
  const retirementNews: TransferNews[] = [];
  const newRetiredRecords: RetiredPlayerRecord[] = [];

  const usedCoachNames = new Set<string>(
    [...teamA, ...(teamB ?? [])]
      .map((t) => t.headCoach?.name?.trim().toLowerCase())
      .filter((x): x is string => Boolean(x)),
  );
  const usedIgns = new Set<string>(
    collectRetiredIgns([c, ...(allChampionships ?? [])], (c.game ?? "lol") as GameId),
  );
  const allScopeTeams = [
    ...teamA,
    ...(teamB ?? []),
    ...(allChampionships ?? []).flatMap((x) => [...x.teams, ...(x.serieB?.teams ?? [])]),
  ];
  for (const t of allScopeTeams) {
    for (const p of ensureRoster(t) ?? []) {
      usedIgns.add(p.ign.trim().toLowerCase());
    }
  }
  for (const k of collectAcademyIgns(allScopeTeams)) {
    usedIgns.add(k);
  }

  // Calcula o "teto" e a média da liga (OVR médio dos titulares da Série A)
  // e identifica quem chegou aos Playoffs neste split para premiar evolução e caixa!
  const teamAOvrs: number[] = [];
  const leagueCeilingOvr = teamA.reduce((maxOvr, t) => {
    const starters = pickStarters(ensureRoster(t) ?? []);
    if (starters.length === 0) return maxOvr;
    const avg = starters.reduce((s, p) => s + playerOverall(p), 0) / starters.length;
    teamAOvrs.push(avg);
    return Math.max(maxOvr, avg);
  }, 0);
  const leagueAvgOvr =
    teamAOvrs.length > 0 ? teamAOvrs.reduce((s, v) => s + v, 0) / teamAOvrs.length : 82;
  const eraBudgetScale = leagueAvgOvr > 95 ? 1 + (leagueAvgOvr - 95) * 0.014 : 1;

  // ---------- PROJETO ACADEMY OCULTO (SILENCIOSO EM TODAS AS LIGAS LOCAIS DE LOL) ----------
  const isLoLAcademyEnabled = (c.game ?? "lol") === "lol" && !c.isInternational;
  const graduatedAcademyFreeAgents: ReturnType<typeof runHiddenAcademySplit>["graduatedFreeAgents"] = [];
  if (isLoLAcademyEnabled) {
    const acadA = runHiddenAcademySplit({
      teams: teamA,
      region: c.region,
      splitLabel: nextLabel,
      usedIgns,
      leagueAvgOvr,
      leagueCeilingOvr: leagueCeilingOvr > 0 ? leagueCeilingOvr : undefined,
    });
    teamA = acadA.teams;
    graduatedAcademyFreeAgents.push(...acadA.graduatedFreeAgents);

    if (teamB && teamB.length > 0) {
      const acadB = runHiddenAcademySplit({
        teams: teamB,
        region: c.region,
        splitLabel: `${nextLabel}:B`,
        usedIgns,
        leagueAvgOvr: Math.max(72, leagueAvgOvr - 6),
        leagueCeilingOvr: leagueCeilingOvr > 0 ? leagueCeilingOvr : undefined,
      });
      teamB = acadB.teams;
      graduatedAcademyFreeAgents.push(...acadB.graduatedFreeAgents);
    }
  }

  const playoffTeamIds = new Set<string>();
  const lastBracket = [...c.phases].reverse().find((p) => p.kind === "bracket");
  if (lastBracket) {
    for (const m of lastBracket.matches) {
      if (m.teamAId) playoffTeamIds.add(m.teamAId);
      if (m.teamBId) playoffTeamIds.add(m.teamBId);
    }
  }
  const partnerSetNorm = new Set((c.partnerTeamNames ?? []).map((n) => n.trim().toLowerCase()));

  const evolveTeam = (t: Team, division: 1 | 2): Team => {
    const roster = ensureRoster(t);
    if (!roster || roster.length === 0) return t;
    const rec = (division === 1 ? recordsA : recordsB).get(t.id);
    const isPartnerTeam = Boolean(t.isPartner) || partnerSetNorm.has(t.name.trim().toLowerCase());
    const isSurvivalUrgency = division === 1 && Boolean(c.conferencesEnabled) && !isPartnerTeam;
    const madePlayoffs = division === 1 && playoffTeamIds.has(t.id);
    let workingAcademy = t.academyRoster ? [...t.academyRoster] : undefined;
    const ctx = {
      splitLabel: nextLabel,
      winRate: rec ? rec.winRate : null,
      champion: t.id === championId,
      relegated: relegatedIds.has(t.id),
      region: t.region || c.region,
      usedIgns,
      leagueCeilingOvr: leagueCeilingOvr > 0 ? leagueCeilingOvr : undefined,
      isSerieB: division === 2,
      isSurvivalUrgency,
      madePlayoffs,
      coachDevelopmentBonus: isLoLAcademyEnabled ? coachDevelopmentBonus(t.headCoach) : 0,
      peekAcademyOvr: isLoLAcademyEnabled
        ? (role: Team["roster"] extends (infer P)[] | undefined ? P extends { role: infer R } ? R : never : never) => {
            const cands = (workingAcademy ?? []).filter((p) => p.role === role);
            if (cands.length === 0) return null;
            return Math.max(...cands.map((p) => playerOverall(p)));
          }
        : undefined,
      promoteFromAcademy: isLoLAcademyEnabled
        ? (role: Team["roster"] extends (infer P)[] | undefined ? P extends { role: infer R } ? R : never : never) => {
            const res = promoteAcademyProspectForRole({
              academyRoster: workingAcademy,
              role,
              teamName: t.name,
              region: t.region || c.region,
              splitLabel: nextLabel,
              leagueAvgOvr: division === 2 ? Math.max(72, leagueAvgOvr - 6) : leagueAvgOvr,
              usedIgns,
            });
            workingAcademy = res.nextAcademy;
            return res.promoted;
          }
        : undefined,
    };
    const evolved = evolveRoster(roster, ctx);
    const nowIso = new Date().toISOString();

    for (const r of evolved.retired) {
      newRetiredRecords.push({
        id: uid(),
        ign: r.player.ign,
        real: r.player.real,
        role: r.player.role,
        country: r.player.country,
        age: r.age,
        finalOverall: r.finalOverall,
        teamId: t.id,
        teamName: t.name,
        teamTag: t.tag,
        splitLabel: c.season ?? nextLabel,
        retiredAt: nowIso,
        replacedByIgn: r.replacedByIgn,
        replacementKind: r.replacementKind,
      });

      const acad = r.promotedAcademyInfo;
      const tierLabel =
        acad?.tier === "prodigy"
          ? "o prodígio"
          : acad?.tier === "gem"
            ? "a joia"
            : "o talento";
      const subNote =
        r.replacementKind === "academy" && r.replacedByIgn && acad
          ? ` Projeto Academy promoveu ${tierLabel} ${r.replacedByIgn} (${acad.age}a, OVR ${acad.ovr} · ${acad.splits} split${acad.splits === 1 ? "" : "s"} na base).`
          : r.replacementKind === "sub"
            ? ` ${r.replacedByIgn} assume a titularidade.`
            : r.replacementKind === "rookie"
              ? ` Base promoveu ${r.replacedByIgn} para a rota ${r.player.role.toUpperCase()}.`
              : "";

      retirementNews.push({
        id: uid(),
        headline: `APOSENTADORIA: ${r.player.ign} (${r.age} anos, OVR ${r.finalOverall}) encerrou a carreira pela ${t.name}!${subNote}`,
        fromTeam: t.name,
        toTeam: "Aposentado",
        playerIgn: r.player.ign,
        role: r.player.role,
        kind: "retirement",
        date: nowIso,
      });

      if ((r.replacementKind === "rookie" || r.replacementKind === "academy") && r.replacedByIgn) {
        const prefix =
          acad?.tier === "prodigy"
            ? "🌟 PRODÍGIO DO ACADEMY"
            : acad?.tier === "gem"
              ? "💎 JOIA DO ACADEMY"
              : r.replacementKind === "academy"
                ? "ACADEMY"
                : "BASE";
        const detail = acad
          ? `${t.name} promoveu ${r.replacedByIgn} (${acad.age}a, OVR ${acad.ovr} · ${acad.splits} split${acad.splits === 1 ? "" : "s"} no Academy) para substituir ${r.player.ign}.`
          : `${t.name} promoveu o novato ${r.replacedByIgn} (${r.player.role.toUpperCase()}) para substituir ${r.player.ign}.`;
        retirementNews.push({
          id: uid(),
          headline: `${prefix}: ${detail}`,
          fromTeam: `Academy · ${t.name}`,
          toTeam: t.name,
          playerIgn: r.replacedByIgn,
          role: r.player.role,
          kind: "promotion",
          date: nowIso,
        });
      }

      offseasonLog.push({
        id: uid(),
        at: nowIso,
        division,
        teamId: t.id,
        title: "Aposentadoria 🎖️",
        detail: `${r.player.ign} (${r.age} anos · OVR ${r.finalOverall}) anunciou aposentadoria.${subNote}`,
        delta: 0,
      });
    }

    const nonRetireNotes = evolved.notes.filter((n) => !n.includes("se aposentou"));
    if (nonRetireNotes.length > 0) {
      const rose = nonRetireNotes.some((n) => n.includes("evoluiu"));
      offseasonLog.push({
        id: uid(),
        at: nowIso,
        division,
        teamId: t.id,
        title: ctx.champion
          ? "Recesso de campeão 🏆"
          : ctx.relegated
            ? "Rebaixamento corrói o vestiário 💧"
            : rose
              ? "Recesso: elenco evoluiu 📈"
              : "Recesso: elenco despencou 📉",
        detail: nonRetireNotes.join(" · "),
        delta: 0,
      });
    }
    // Receita real de split + premiação por vitórias/Playoffs (sem fundo oculto exclusivo para não-parceiros)
    let nextBudget = t.budget;
    if (division === 1) {
      const baseCur = t.budget ?? Math.round((isPartnerTeam ? 2600 : 1800) * eraBudgetScale);
      const quotaGain = Math.round(((t.monthlyRevenueM ?? (isPartnerTeam ? 17 : 8)) >= 15 ? 950 : 780) * eraBudgetScale);
      const winBonus = Math.round((rec?.w ?? 0) * 45 * eraBudgetScale);
      const playoffBonus = ctx.champion
        ? Math.round(900 * eraBudgetScale)
        : madePlayoffs
          ? Math.round(480 * eraBudgetScale)
          : 0;
      const budgetCap = Math.round(12500 * eraBudgetScale);
      nextBudget = Math.min(budgetCap, baseCur + quotaGain + winBonus + playoffBonus);
    }

    let nextHeadCoach = t.headCoach;
    if (isLoLAcademyEnabled) {
      const coachEvo = evolveTeamCoach(t, {
        splitLabel: nextLabel,
        region: t.region || c.region,
        winRate: rec ? rec.winRate : null,
        champion: t.id === championId,
        madePlayoffs,
        relegated: relegatedIds.has(t.id),
        leagueAvgOvr,
        usedCoachNames,
      });
      nextHeadCoach = coachEvo.coach;
      if (coachEvo.news) retirementNews.push(coachEvo.news);
    }

    return {
      ...t,
      roster: evolved.roster,
      academyRoster: isLoLAcademyEnabled ? workingAcademy : t.academyRoster,
      coach: isLoLAcademyEnabled && nextHeadCoach ? nextHeadCoach.name : t.coach,
      headCoach: isLoLAcademyEnabled ? nextHeadCoach : t.headCoach,
      players: t.players ? evolved.roster.filter((p) => !p.sub).map((p) => p.ign) : t.players,
      budget: nextBudget,
      synergy: synergyForNewSplit(t.synergy, true),
      culture: updateCulture(t.culture, ctx),
    };
  };

  teamA = teamA.map((t) => evolveTeam(t, 1));
  if (teamB) teamB = teamB.map((t) => evolveTeam(t, 2));

  if (isLoLAcademyEnabled) {
    const coachMktA = runCoachOffseasonMarket({
      teams: teamA,
      records: recordsA,
      region: c.region,
      splitLabel: nextLabel,
      controlledClubName: career?.controlledClub?.teamName,
      leagueAvgOvr,
    });
    teamA = coachMktA.teams;
    retirementNews.push(...coachMktA.news);
  }

  const mergedRetiredPlayers = [...newRetiredRecords, ...(c.retiredPlayers ?? [])].slice(0, 400);

  // ---------- JANELA DE TRANSFERÊNCIAS AUTÔNOMA ----------
  // Os times são 100% independentes: avaliam carências, orçamento da região,
  // dispensam atletas em declínio e contratam reforços sem precisar de aprovação.
  const marketResult = runAutonomousMarket({
    championship: {
      ...c,
      teams: teamA,
      retiredPlayers: mergedRetiredPlayers,
      serieB: teamB ? { ...(c.serieB ?? { history: [], phases: [], teams: [] }), teams: teamB } : undefined,
    },
    career,
    allChampionships,
    extraFreeAgents: graduatedAcademyFreeAgents,
  });

  teamA = marketResult.updatedTeams;
  if (teamB && marketResult.updatedSerieBTeams) {
    teamB = marketResult.updatedSerieBTeams;
  }

  // Converte as notícias de transferências para eventos narrativos do log
  for (const item of marketResult.news) {
    offseasonLog.push({
      id: item.id,
      at: item.date ?? new Date().toISOString(),
      division: 1,
      teamId: item.toTeam,
      title: "Mercado da Entressafra 🔄",
      detail: item.headline,
      delta: 0,
    });
  }

  return {
    next: {
      ...c,
      id: uid(),
      name: c.name,
      game: c.game,
      region: c.region,
      season: nextSeasonLabel(c.season, c.history) || undefined,
      logo: c.logo,
      accentColor: c.accentColor,
      countsTowardsRanking: c.countsTowardsRanking,
      internationalLevel: c.internationalLevel,
      isInternational: c.isInternational,
      circuitId: c.circuitId,
      format: c.format,
      formerTeams: c.formerTeams,
      hasSecondDivision: teamB !== null,
      teams: teamA,
      transferHistory: [...retirementNews, ...marketResult.news],
      retiredPlayers: mergedRetiredPlayers,
      phases: buildFreshPhases(
        c.phases,
        teamA.map((t) => t.id),
      ),
      serieB:
        teamB && c.serieB
          ? {
              ...c.serieB,
              teams: teamB,
              phases: buildFreshPhases(
                c.serieB.phases,
                teamB.map((t) => t.id),
              ),
              history: c.serieB.history ?? [],
            }
          : undefined,
      // PRESERVA TODO O HISTÓRICO DE CAMPEÕES ACUMULADO!
      history: c.history ?? [],
      momentum: regressMomentumForSplit(c.momentum),
      momentumLog: offseasonLog.length > 0 ? offseasonLog : undefined,
      promotion: undefined,
      updatedAt: Date.now(),
    },
    externalUpdates: marketResult.externalUpdates ?? [],
  };
}

/**
 * Avança o campeonato ATUAL para o próximo split/temporada no mesmo lugar,
 * mantendo o mesmo id, acumulando o campeão no histórico e evitando duplicar cards na tela inicial.
 */
export function advanceChampionshipWithGlobalMarket(
  c: Championship,
  career?: CareerLedger,
  allChampionships?: Championship[],
): { next: Championship | null; externalUpdates: ExternalLeagueUpdate[] } {
  const next = advanceChampionshipToNextSplitInternal(c, career, allChampionships);
  return next;
}

export function advanceChampionshipToNextSplit(
  c: Championship,
  career?: CareerLedger,
  allChampionships?: Championship[],
): Championship | null {
  return advanceChampionshipToNextSplitInternal(c, career, allChampionships).next;
}

function advanceChampionshipToNextSplitInternal(
  c: Championship,
  career?: CareerLedger,
  allChampionships?: Championship[],
): { next: Championship | null; externalUpdates: ExternalLeagueUpdate[] } {
  const result = buildNextSplitWithGlobalMarket(c, career, allChampionships);
  if (!result.next) return result;
  return {
    next: { ...result.next, id: c.id },
    externalUpdates: result.externalUpdates,
  };
}

/**
 * Processa o encerramento real de um split concluído (quando há campeão definido)
 * ao usar "Resetar ligas": envelhece todos os elencos (+1), roda aposentadorias
 * (promovendo reserva ou novato da base), preserva o mural permanente de aposentados
 * e avança o rótulo de temporada sem rodar transferências forçadas.
 */
export function processCompletedSplitOffseason(
  c: Championship,
  allChampionships?: Championship[],
): {
  championship: Championship;
  retired: RetiredPlayerRecord[];
  retirementNews: TransferNews[];
} {
  const game = (c.game ?? "lol") as GameId;
  const championId = seriesFinalists(c.phases)?.championId ?? null;
  const recordsA = seasonRecords(c.phases);
  const recordsB = seasonRecords(c.serieB?.phases ?? []);
  const nextLabel = nextSeasonLabel(c.season, c.history) || "Nova Temporada";
  const offseasonLog: MomentumEvent[] = [];
  const retirementNews: TransferNews[] = [];
  const newRetiredRecords: RetiredPlayerRecord[] = [];

  const usedCoachNames = new Set<string>(
    [...c.teams, ...(c.serieB?.teams ?? [])]
      .map((t) => t.headCoach?.name?.trim().toLowerCase())
      .filter((x): x is string => Boolean(x)),
  );
  const usedIgns = new Set<string>(
    collectRetiredIgns([c, ...(allChampionships ?? [])], game),
  );
  const allScopeTeams = [
    ...c.teams,
    ...(c.serieB?.teams ?? []),
    ...(allChampionships ?? []).flatMap((x) => [...x.teams, ...(x.serieB?.teams ?? [])]),
  ];
  for (const t of allScopeTeams) {
    for (const p of ensureRoster(t) ?? []) {
      usedIgns.add(p.ign.trim().toLowerCase());
    }
  }
  for (const k of collectAcademyIgns(allScopeTeams)) {
    usedIgns.add(k);
  }

  const teamAOvrs: number[] = [];
  const leagueCeilingOvr = c.teams.reduce((maxOvr, t) => {
    const starters = pickStarters(ensureRoster(t) ?? []);
    if (starters.length === 0) return maxOvr;
    const avg = starters.reduce((s, p) => s + playerOverall(p), 0) / starters.length;
    teamAOvrs.push(avg);
    return Math.max(maxOvr, avg);
  }, 0);
  const leagueAvgOvr =
    teamAOvrs.length > 0 ? teamAOvrs.reduce((s, v) => s + v, 0) / teamAOvrs.length : 82;

  // ---------- PROJETO ACADEMY OCULTO (SILENCIOSO EM TODAS AS LIGAS LOCAIS DE LOL) ----------
  const isLoLAcademyEnabled = game === "lol" && !c.isInternational;
  let teamsAWithAcademy = c.teams;
  let teamsBWithAcademy = c.serieB?.teams;
  if (isLoLAcademyEnabled) {
    teamsAWithAcademy = runHiddenAcademySplit({
      teams: c.teams,
      region: c.region,
      splitLabel: nextLabel,
      usedIgns,
      leagueAvgOvr,
      leagueCeilingOvr: leagueCeilingOvr > 0 ? leagueCeilingOvr : undefined,
    }).teams;
    if (teamsBWithAcademy && teamsBWithAcademy.length > 0) {
      teamsBWithAcademy = runHiddenAcademySplit({
        teams: teamsBWithAcademy,
        region: c.region,
        splitLabel: `${nextLabel}:B`,
        usedIgns,
        leagueAvgOvr: Math.max(72, leagueAvgOvr - 6),
        leagueCeilingOvr: leagueCeilingOvr > 0 ? leagueCeilingOvr : undefined,
      }).teams;
    }
  }

  const playoffTeamIds = new Set<string>();
  const lastBracket = [...c.phases].reverse().find((p) => p.kind === "bracket");
  if (lastBracket) {
    for (const m of lastBracket.matches) {
      if (m.teamAId) playoffTeamIds.add(m.teamAId);
      if (m.teamBId) playoffTeamIds.add(m.teamBId);
    }
  }

  const nowIso = new Date().toISOString();
  const evolveDivisionTeam = (t: Team, division: 1 | 2): Team => {
    const roster = ensureRoster(t);
    if (!roster || roster.length === 0) return t;
    const rec = (division === 1 ? recordsA : recordsB).get(t.id);
    const madePlayoffs = division === 1 && playoffTeamIds.has(t.id);
    let workingAcademy = t.academyRoster ? [...t.academyRoster] : undefined;
    const ctx = {
      splitLabel: nextLabel,
      winRate: rec ? rec.winRate : null,
      champion: division === 1 && t.id === championId,
      relegated: false,
      region: t.region || c.region,
      usedIgns,
      leagueCeilingOvr: leagueCeilingOvr > 0 ? leagueCeilingOvr : undefined,
      isSerieB: division === 2,
      madePlayoffs,
      peekAcademyOvr: isLoLAcademyEnabled
        ? (role: Team["roster"] extends (infer P)[] | undefined ? P extends { role: infer R } ? R : never : never) => {
            const cands = (workingAcademy ?? []).filter((p) => p.role === role);
            if (cands.length === 0) return null;
            return Math.max(...cands.map((p) => playerOverall(p)));
          }
        : undefined,
      promoteFromAcademy: isLoLAcademyEnabled
        ? (role: Team["roster"] extends (infer P)[] | undefined ? P extends { role: infer R } ? R : never : never) => {
            const res = promoteAcademyProspectForRole({
              academyRoster: workingAcademy,
              role,
              teamName: t.name,
              region: t.region || c.region,
              splitLabel: nextLabel,
              leagueAvgOvr: division === 2 ? Math.max(72, leagueAvgOvr - 6) : leagueAvgOvr,
              usedIgns,
            });
            workingAcademy = res.nextAcademy;
            return res.promoted;
          }
        : undefined,
    };
    const evolved = evolveRoster(roster, ctx);

    for (const r of evolved.retired) {
      newRetiredRecords.push({
        id: uid(),
        ign: r.player.ign,
        real: r.player.real,
        role: r.player.role,
        country: r.player.country,
        age: r.age,
        finalOverall: r.finalOverall,
        teamId: t.id,
        teamName: t.name,
        teamTag: t.tag,
        splitLabel: c.season ?? nextLabel,
        retiredAt: nowIso,
        replacedByIgn: r.replacedByIgn,
        replacementKind: r.replacementKind,
      });

      const acad = r.promotedAcademyInfo;
      const tierLabel =
        acad?.tier === "prodigy"
          ? "o prodígio"
          : acad?.tier === "gem"
            ? "a joia"
            : "o talento";
      const subNote =
        r.replacementKind === "academy" && r.replacedByIgn && acad
          ? ` Projeto Academy promoveu ${tierLabel} ${r.replacedByIgn} (${acad.age}a, OVR ${acad.ovr} · ${acad.splits} split${acad.splits === 1 ? "" : "s"} na base).`
          : r.replacementKind === "sub"
            ? ` ${r.replacedByIgn} assume a titularidade.`
            : r.replacementKind === "rookie"
              ? ` Base promoveu ${r.replacedByIgn} para a rota ${r.player.role.toUpperCase()}.`
              : "";

      retirementNews.push({
        id: uid(),
        headline: `APOSENTADORIA: ${r.player.ign} (${r.age} anos, OVR ${r.finalOverall}) encerrou a carreira pela ${t.name}!${subNote}`,
        fromTeam: t.name,
        toTeam: "Aposentado",
        playerIgn: r.player.ign,
        role: r.player.role,
        kind: "retirement",
        date: nowIso,
      });

      if ((r.replacementKind === "rookie" || r.replacementKind === "academy") && r.replacedByIgn) {
        const prefix =
          acad?.tier === "prodigy"
            ? "🌟 PRODÍGIO DO ACADEMY"
            : acad?.tier === "gem"
              ? "💎 JOIA DO ACADEMY"
              : r.replacementKind === "academy"
                ? "ACADEMY"
                : "BASE";
        const detail = acad
          ? `${t.name} promoveu ${r.replacedByIgn} (${acad.age}a, OVR ${acad.ovr} · ${acad.splits} split${acad.splits === 1 ? "" : "s"} no Academy) para substituir ${r.player.ign}.`
          : `${t.name} promoveu o novato ${r.replacedByIgn} (${r.player.role.toUpperCase()}) para substituir ${r.player.ign}.`;
        retirementNews.push({
          id: uid(),
          headline: `${prefix}: ${detail}`,
          fromTeam: `Academy · ${t.name}`,
          toTeam: t.name,
          playerIgn: r.replacedByIgn,
          role: r.player.role,
          kind: "promotion",
          date: nowIso,
        });
      }

      offseasonLog.push({
        id: uid(),
        at: nowIso,
        division,
        teamId: t.id,
        title: "Aposentadoria 🎖️",
        detail: `${r.player.ign} (${r.age} anos · OVR ${r.finalOverall}) anunciou aposentadoria.${subNote}`,
        delta: 0,
      });
    }

    let nextHeadCoach = t.headCoach;
    if (isLoLAcademyEnabled) {
      const coachEvo = evolveTeamCoach(t, {
        splitLabel: nextLabel,
        region: t.region || c.region,
        winRate: rec ? rec.winRate : null,
        champion: division === 1 && t.id === championId,
        madePlayoffs,
        relegated: false,
        leagueAvgOvr,
        usedCoachNames,
      });
      nextHeadCoach = coachEvo.coach;
      if (coachEvo.news) retirementNews.push(coachEvo.news);
    }

    return {
      ...t,
      roster: evolved.roster,
      academyRoster: isLoLAcademyEnabled ? workingAcademy : t.academyRoster,
      coach: isLoLAcademyEnabled && nextHeadCoach ? nextHeadCoach.name : t.coach,
      headCoach: isLoLAcademyEnabled ? nextHeadCoach : t.headCoach,
      players: t.players ? evolved.roster.filter((p) => !p.sub).map((p) => p.ign) : t.players,
      synergy: synergyForNewSplit(t.synergy, true),
      culture: updateCulture(t.culture, ctx),
    };
  };

  const nextTeamsA = teamsAWithAcademy.map((t) => evolveDivisionTeam(t, 1));
  const nextSerieB = c.serieB
    ? {
        ...c.serieB,
        teams: (teamsBWithAcademy ?? c.serieB.teams).map((t) => evolveDivisionTeam(t, 2)),
      }
    : undefined;

  const mergedRetiredPlayers = [...newRetiredRecords, ...(c.retiredPlayers ?? [])].slice(0, 400);
  const mergedTransfers =
    retirementNews.length > 0
      ? [...retirementNews, ...(c.transferHistory ?? [])].slice(0, 60)
      : c.transferHistory;
  const mergedLog =
    offseasonLog.length > 0
      ? [...offseasonLog, ...(c.momentumLog ?? [])].slice(0, 40)
      : c.momentumLog;

  return {
    championship: {
      ...c,
      season: nextSeasonLabel(c.season, c.history) || sanitizeChampionshipSeason(c.season, c.history),
      teams: nextTeamsA,
      serieB: nextSerieB,
      retiredPlayers: mergedRetiredPlayers,
      transferHistory: mergedTransfers,
      momentum: regressMomentumForSplit(c.momentum),
      momentumLog: mergedLog,
      updatedAt: Date.now(),
    },
    retired: newRetiredRecords,
    retirementNews,
  };
}

// ============================================================================
// Histórico permanente + cálculo retroativo de Acessos (Subiu) e Rebaixamentos (Caiu)
// ============================================================================

function normTeamName(s?: string): string {
  return (s ?? "").trim().toLowerCase();
}

function normLeagueBase(name?: string): string {
  return (name ?? "")
    .replace(/\b20\d{2}\b/g, "")
    .replace(/\bsplit\s*\d+\b/gi, "")
    .replace(/\b(winter|spring|summer|fall|stage)\s*\d*\b/gi, "")
    .replace(/[-–—·_/()]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function normSplitKey(s?: string): string {
  return (s ?? "atual")
    .replace(/\s*\(série\s*[ab]\)\s*/gi, "")
    .replace(/[-–—·_/]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function makeMovementDedupKey(
  game: GameId,
  champName: string,
  splitLabel: string,
  teamName: string,
  kind: "promoted" | "relegated",
): string {
  return `${game}|${normLeagueBase(champName)}|${normSplitKey(splitLabel)}|${normTeamName(teamName)}|${kind}`;
}

/**
 * Registra eventos de acesso (Série B → A) e rebaixamento (Série A → B) no CareerLedger
 * de forma idempotente (nunca duplica o mesmo time no mesmo split) e sincroniza os totais
 * no registro permanente do clube.
 */
export function recordPromotionEventsInCareer(
  career: CareerLedger,
  events: PromotionRecord[],
): CareerLedger {
  if (events.length === 0) return career;
  const existing = career.promotionHistory ?? [];
  const seenKeys = new Set<string>();
  for (const e of existing) {
    seenKeys.add(e.id);
    seenKeys.add(makeMovementDedupKey(e.game, e.champName, e.splitLabel, e.teamName, e.kind));
  }

  const added: PromotionRecord[] = [];
  for (const e of events) {
    const dk = makeMovementDedupKey(e.game, e.champName, e.splitLabel, e.teamName, e.kind);
    if (seenKeys.has(e.id) || seenKeys.has(dk)) continue;
    seenKeys.add(e.id);
    seenKeys.add(dk);
    added.push(e);
  }
  if (added.length === 0) return career;

  const nextHistory = [...existing, ...added];
  const nextLol = { ...(career.lol ?? {}) };
  const nextCs2 = { ...(career.cs2 ?? {}) };

  for (const e of added) {
    const bucket = e.game === "cs2" ? nextCs2 : nextLol;
    const key = normTeamName(e.teamName);
    if (!key) continue;
    const prevTeam = bucket[key];
    if (prevTeam) {
      bucket[key] = {
        ...prevTeam,
        promotions: (prevTeam.promotions ?? 0) + (e.kind === "promoted" ? 1 : 0),
        relegations: (prevTeam.relegations ?? 0) + (e.kind === "relegated" ? 1 : 0),
      };
    } else {
      bucket[key] = {
        name: e.teamName,
        tag: e.teamTag,
        points: 0,
        wins: 0,
        losses: 0,
        played: 0,
        titles: 0,
        rating: 50,
        promotions: e.kind === "promoted" ? 1 : 0,
        relegations: e.kind === "relegated" ? 1 : 0,
      };
    }
  }

  return {
    ...career,
    lol: nextLol,
    cs2: nextCs2,
    promotionHistory: nextHistory,
  };
}

/**
 * Calcula quantas vezes um clube subiu (Série B → A) e caiu (Série A → B),
 * combinando o histórico permanente (`career.promotionHistory`) com varredura retroativa
 * de todos os splits, históricos de Série B, promoções ativas, paraquedas e logs salvos.
 */
export function computeTeamDivisionMovements(
  team: Pick<Team, "id" | "name" | "tag">,
  game: GameId,
  career: CareerLedger | undefined,
  championships: Championship[],
): {
  promotions: number;
  relegations: number;
  events: PromotionRecord[];
} {
  const targetName = normTeamName(team.name);
  const targetTag = normTeamName(team.tag);
  const isTarget = (name?: string, tag?: string): boolean => {
    const n = normTeamName(name);
    if (n && n === targetName) return true;
    const t = normTeamName(tag);
    return targetTag !== "" && t !== "" && t === targetTag;
  };

  const eventMap = new Map<string, PromotionRecord>();
  const addEvent = (rec: PromotionRecord) => {
    const dk = makeMovementDedupKey(rec.game, rec.champName, rec.splitLabel, team.name, rec.kind);
    if (!eventMap.has(dk)) {
      eventMap.set(dk, rec);
    }
  };

  // 1) Histórico permanente já gravado no CareerLedger
  for (const e of career?.promotionHistory ?? []) {
    if ((e.game ?? "lol") !== game) continue;
    if (isTarget(e.teamName, e.teamTag)) {
      addEvent(e);
    }
  }

  const gameChamps = championships.filter((c) => (c.game ?? "lol") === game);

  // 2) Promoção/rebaixamento explícita em qualquer campeonato salvo (direto ou play-in)
  for (const c of gameChamps) {
    if (!c.serieB) continue;
    const splitLabel = c.season || "Split Atual";
    const allPool = [...c.teams, ...c.serieB.teams, ...(c.formerTeams ?? [])];
    const byId = new Map(allPool.map((t) => [t.id, t]));

    if (c.promotion) {
      const directPromIds = [
        ...(c.promotion.directPromotedIds ?? []),
        ...(c.promotion.directPromotedId ? [c.promotion.directPromotedId] : []),
      ];
      for (const id of directPromIds) {
        const found = byId.get(id);
        if (found && isTarget(found.name, found.tag)) {
          addEvent({
            id: `retro-dp-${c.id}-${splitLabel}-${targetName}`,
            game,
            champName: c.name,
            splitLabel,
            teamName: found.name,
            teamTag: found.tag,
            kind: "promoted",
            at: c.updatedAt ? new Date(c.updatedAt).toISOString() : "",
          });
        }
      }

      const directRelIds = [
        ...(c.promotion.directRelegatedIds ?? []),
        ...(c.promotion.directRelegatedId ? [c.promotion.directRelegatedId] : []),
      ];
      for (const id of directRelIds) {
        const found = byId.get(id);
        if (found && isTarget(found.name, found.tag)) {
          addEvent({
            id: `retro-dr-${c.id}-${splitLabel}-${targetName}`,
            game,
            champName: c.name,
            splitLabel,
            teamName: found.name,
            teamTag: found.tag,
            kind: "relegated",
            at: c.updatedAt ? new Date(c.updatedAt).toISOString() : "",
          });
        }
      }

      if (c.promotion.matches.length > 0) {
        const playedInAIds = new Set(
          c.phases
            .flatMap((p) => p.matches.flatMap((m) => [m.teamAId, m.teamBId]))
            .filter((id): id is string => !!id),
        );
        const playedInBIds = new Set(
          c.serieB.phases
            .flatMap((p) => p.matches.flatMap((m) => [m.teamAId, m.teamBId]))
            .filter((id): id is string => !!id),
        );
        const outcome = promotionOutcome(c.promotion.matches, c.promotion.swissConfig);
        if (outcome) {
          for (const id of outcome.qualified) {
            const found = byId.get(id);
            if (!found || !isTarget(found.name, found.tag)) continue;
            const wasInB = playedInBIds.has(id) || c.serieB.teams.some((b) => b.id === id);
            if (wasInB) {
              addEvent({
                id: `retro-pq-${c.id}-${splitLabel}-${targetName}`,
                game,
                champName: c.name,
                splitLabel,
                teamName: found.name,
                teamTag: found.tag,
                kind: "promoted",
                at: c.updatedAt ? new Date(c.updatedAt).toISOString() : "",
              });
            }
          }
          for (const id of outcome.eliminated) {
            const found = byId.get(id);
            if (!found || !isTarget(found.name, found.tag)) continue;
            const wasInA = playedInAIds.has(id) || c.teams.some((a) => a.id === id);
            if (wasInA) {
              addEvent({
                id: `retro-pe-${c.id}-${splitLabel}-${targetName}`,
                game,
                champName: c.name,
                splitLabel,
                teamName: found.name,
                teamTag: found.tag,
                kind: "relegated",
                at: c.updatedAt ? new Date(c.updatedAt).toISOString() : "",
              });
            }
          }
        }
      }
    }

    // 2b) Troca pós-split já aplicada na tabela atual (jogou na A e agora está na B, ou vice-versa)
    const playedInAIdsNow = new Set(
      c.phases
        .flatMap((p) => p.matches.flatMap((m) => [m.teamAId, m.teamBId]))
        .filter((id): id is string => !!id),
    );
    const playedInBIdsNow = new Set(
      c.serieB.phases
        .flatMap((p) => p.matches.flatMap((m) => [m.teamAId, m.teamBId]))
        .filter((id): id is string => !!id),
    );
    const inANow = c.teams.find((t) => isTarget(t.name, t.tag));
    const inBNow = c.serieB.teams.find((t) => isTarget(t.name, t.tag));
    if (inBNow && playedInAIdsNow.has(inBNow.id)) {
      addEvent({
        id: `retro-swap-rel-${c.id}-${splitLabel}-${targetName}`,
        game,
        champName: c.name,
        splitLabel,
        teamName: inBNow.name,
        teamTag: inBNow.tag,
        kind: "relegated",
        at: c.updatedAt ? new Date(c.updatedAt).toISOString() : "",
      });
    }
    if (inANow && playedInBIdsNow.has(inANow.id)) {
      addEvent({
        id: `retro-swap-pro-${c.id}-${splitLabel}-${targetName}`,
        game,
        champName: c.name,
        splitLabel,
        teamName: inANow.name,
        teamTag: inANow.tag,
        kind: "promoted",
        at: c.updatedAt ? new Date(c.updatedAt).toISOString() : "",
      });
    }

    // 3) Campeões da Série B no histórico do campeonato (todo campeão da Série B garantiu acesso)
    for (const h of c.serieB.history ?? []) {
      if (isTarget(h.teamName, h.teamTag)) {
        addEvent({
          id: `retro-sbchamp-${c.id}-${h.splitLabel}-${targetName}`,
          game,
          champName: c.name,
          splitLabel: h.splitLabel || splitLabel,
          teamName: h.teamName,
          teamTag: h.teamTag,
          kind: "promoted",
          at: h.savedAt || "",
        });
      }
    }

    // 4) Time atualmente na Série B com paraquedas ativo (caiu da Série A no último split)
    if (inBNow?.parachuteActive) {
      addEvent({
        id: `retro-para-${c.id}-${splitLabel}-${targetName}`,
        game,
        champName: c.name,
        splitLabel,
        teamName: inBNow.name,
        teamTag: inBNow.tag,
        kind: "relegated",
        at: c.updatedAt ? new Date(c.updatedAt).toISOString() : "",
      });
    }

    // 5) Momentum log com registro explícito de rebaixamento
    for (const ev of c.momentumLog ?? []) {
      if (!/rebaixamento/i.test(ev.title)) continue;
      const found = byId.get(ev.teamId);
      if (found && isTarget(found.name, found.tag)) {
        addEvent({
          id: `retro-mom-${c.id}-${splitLabel}-${targetName}`,
          game,
          champName: c.name,
          splitLabel,
          teamName: found.name,
          teamTag: found.tag,
          kind: "relegated",
          at: ev.at || "",
        });
      }
    }

    // 6) Notícias de mercado de saída na queda (transferHistory)
    for (const tr of c.transferHistory ?? []) {
      if (!/rebaixamento/i.test(tr.headline)) continue;
      if (isTarget(tr.fromTeam)) {
        addEvent({
          id: `retro-tr-${c.id}-${splitLabel}-${targetName}`,
          game,
          champName: c.name,
          splitLabel,
          teamName: tr.fromTeam || team.name,
          teamTag: team.tag,
          kind: "relegated",
          at: tr.date || "",
        });
      }
    }
  }

  // 7) Comparação cronológica entre edições salvas da mesma liga (ex: Split 1 → Split 2)
  const byLeague = new Map<string, Championship[]>();
  for (const c of gameChamps) {
    if (!c.serieB) continue;
    const base = normLeagueBase(c.name) || c.id;
    const list = byLeague.get(base) ?? [];
    list.push(c);
    byLeague.set(base, list);
  }
  for (const list of byLeague.values()) {
    if (list.length < 2) continue;
    const sorted = [...list].sort((a, b) => {
      const sa = (a.season ?? "").localeCompare(b.season ?? "", undefined, { numeric: true });
      if (sa !== 0) return sa;
      return (a.updatedAt ?? 0) - (b.updatedAt ?? 0);
    });
    for (let i = 1; i < sorted.length; i++) {
      const prev = sorted[i - 1];
      const curr = sorted[i];
      const splitLabel = curr.season || prev.season || `Split ${i + 1}`;
      const wasInA = prev.teams.some((t) => isTarget(t.name, t.tag));
      const wasInB = (prev.serieB?.teams ?? []).some((t) => isTarget(t.name, t.tag));
      const isInA = curr.teams.some((t) => isTarget(t.name, t.tag));
      const isInB = (curr.serieB?.teams ?? []).some((t) => isTarget(t.name, t.tag));

      if (wasInA && isInB) {
        addEvent({
          id: `retro-diff-rel-${prev.id}-${curr.id}-${targetName}`,
          game,
          champName: curr.name,
          splitLabel,
          teamName: team.name,
          teamTag: team.tag,
          kind: "relegated",
          at: curr.updatedAt ? new Date(curr.updatedAt).toISOString() : "",
        });
      } else if (wasInB && isInA) {
        addEvent({
          id: `retro-diff-pro-${prev.id}-${curr.id}-${targetName}`,
          game,
          champName: curr.name,
          splitLabel,
          teamName: team.name,
          teamTag: team.tag,
          kind: "promoted",
          at: curr.updatedAt ? new Date(curr.updatedAt).toISOString() : "",
        });
      }
    }
  }

  // 8) Inferência histórica exata para splits antigos sobrescritos por advanceToNextSplit:
  //    - Clube original da Série A (REAL_ROSTERS top-N ou campeão histórico da Série A)
  //      que hoje está na Série B ou já venceu a Série B K vezes -> caiu no mínimo K (se na A) ou K+1 (se na B).
  //    - Clube que começou na Série B e venceu a Série B K vezes -> se está na A com K>=2 caiu no mínimo K-1;
  //      se está na B com K>=1 caiu no mínimo K.
  //    - Clube não-original da Série A que hoje está na Série A sem acesso registrado -> subiu no mínimo 1x.
  for (const c of gameChamps) {
    if (!c.serieB) continue;
    const isInANow = c.teams.some((t) => isTarget(t.name, t.tag));
    const isInBNow = c.serieB.teams.some((t) => isTarget(t.name, t.tag));
    if (!isInANow && !isInBNow) continue;

    const leagueBase = normLeagueBase(c.name);
    const leagueEvents = Array.from(eventMap.values()).filter(
      (e) => normLeagueBase(e.champName) === leagueBase,
    );
    const promCount = leagueEvents.filter((e) => e.kind === "promoted").length;
    const relCount = leagueEvents.filter((e) => e.kind === "relegated").length;

    const regionKey = (c.region ?? "").trim().toUpperCase();
    const rosterPool =
      REAL_ROSTERS[regionKey] ??
      REAL_ROSTERS[leagueBase.toUpperCase()] ??
      undefined;
    const foundingSerieA = rosterPool
      ? rosterPool.slice(0, Math.max(8, c.teams.length)).map((t) => normTeamName(t.name))
      : [];

    const wasSerieAChamp =
      (c.history ?? []).some((h) => isTarget(h.teamName, h.teamTag)) ||
      (career?.titles ?? []).some(
        (t) =>
          (t.game ?? "lol") === game &&
          !/série\s*b/i.test(t.champName) &&
          normLeagueBase(t.champName) === leagueBase &&
          isTarget(t.teamName, t.teamTag),
      );
    const isOriginalSerieA =
      wasSerieAChamp ||
      (foundingSerieA.length > 0 && foundingSerieA.includes(targetName));

    // Verifica se o último título de Série B foi justamente neste split antes da troca de divisão
    const curSplitNorm = normSplitKey(c.season || "Split Atual");
    const wonCurrentSplitB =
      isInBNow &&
      !c.promotion &&
      (c.serieB.history ?? []).some(
        (h) => isTarget(h.teamName, h.teamTag) && normSplitKey(h.splitLabel) === curSplitNorm,
      );
    const effectiveCompletedProms = wonCurrentSplitB ? Math.max(0, promCount - 1) : promCount;

    let minRelegations = relCount;
    let minPromotions = promCount;

    if (isOriginalSerieA) {
      if (isInBNow) {
        minRelegations = Math.max(minRelegations, effectiveCompletedProms + 1);
      } else if (isInANow && effectiveCompletedProms > 0) {
        minRelegations = Math.max(minRelegations, effectiveCompletedProms);
      }
    } else {
      if (isInBNow && effectiveCompletedProms > 0) {
        minRelegations = Math.max(minRelegations, effectiveCompletedProms);
      } else if (isInANow && effectiveCompletedProms >= 2) {
        minRelegations = Math.max(minRelegations, effectiveCompletedProms - 1);
      }
      if (isInANow && foundingSerieA.length > 0 && promCount === 0) {
        minPromotions = 1;
      }
    }

    const missingRel = Math.max(0, minRelegations - relCount);
    for (let i = 1; i <= missingRel; i++) {
      const label = missingRel === 1 ? "Temporada anterior" : `Temporada anterior (${i})`;
      addEvent({
        id: `retro-inf-rel-${c.id}-${i}-${targetName}`,
        game,
        champName: c.name,
        splitLabel: label,
        teamName: team.name,
        teamTag: team.tag,
        kind: "relegated",
        at: "",
      });
    }

    const missingPro = Math.max(0, minPromotions - promCount);
    for (let i = 1; i <= missingPro; i++) {
      const label = missingPro === 1 ? "Temporada anterior" : `Temporada anterior (${i})`;
      addEvent({
        id: `retro-inf-pro-${c.id}-${i}-${targetName}`,
        game,
        champName: c.name,
        splitLabel: label,
        teamName: team.name,
        teamTag: team.tag,
        kind: "promoted",
        at: "",
      });
    }
  }

  const events = Array.from(eventMap.values()).sort((a, b) =>
    (b.at || "").localeCompare(a.at || ""),
  );
  const careerEntry = career?.[game]?.[targetName];
  const promotions = Math.max(
    events.filter((e) => e.kind === "promoted").length,
    careerEntry?.promotions ?? 0,
  );
  const relegations = Math.max(
    events.filter((e) => e.kind === "relegated").length,
    careerEntry?.relegations ?? 0,
  );

  return { promotions, relegations, events };
}
