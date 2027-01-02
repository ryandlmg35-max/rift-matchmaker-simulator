import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type {
  BallonDorEdition,
  CareerLedger,
  CareerTeam,
  Championship,
  ChampionHistoryEntry,
  GameId,
  GroupsConfig,
  HeadCoach,
  InternationalLevel,
  IntlEditionRecord,
  IntlRegionPerf,
  Match,
  MomentumEvent,
  MomentumState,
  Phase,
  Player,
  PlayoffsConfig,
  PromotionRecord,
  RiotDecree,
  RiotGlobalState,
  ScrimLogEntry,
  SerieB,
  SwissConfig,
  Team,
} from "./types";
import { runChampionshipScrimBlock, runSingleScrimInvite } from "./scrims";
import {
  automaticPlayInAdvanceCount,
  adaptPlayoffConfig,
  buildPhaseMatches,
  createGroupsForTeams,
  generateSwissRound1,
  groupMatchRounds,
  isPhaseComplete,
  getQualifiers,
  propagateBracketWinner,
  renameDecider,
  resolveByes,
  syncSwiss,
  uid,
} from "./generate";
import { toast } from "sonner";
import { installSaveStorage } from "../cloud/storage";
import { isCloudSyncActive } from "../cloud/sync";
import {
  buildSimulatorUniverseContext,
  isGeminiEnabled,
  runRiotGlobalCouncilAI,
} from "./ai-brain";
import { electMatchMvp } from "./mvp";
import { getCachedSeriesReport } from "./match-engine";
import {
  addClubCashDelta,
  applyControlledMatchOutcome,
  applyControlledPlacementReward,
  applyControlledSplitSponsor,
  initControlledClub,
  normClubKey,
} from "./club-control";
import {
  canonicalTournamentName,
  ensureInternationalHost,
  extractSeasonFromChampName,
  getOfficialRegionRanking,
  inferTeamRegion,
  isPlayInPhase,
  normalizeRegion,
  phaseTeamIdsInOrder,
  planInternationalField,
  playInStructure,
} from "./international";
import { planPhaseAdvance } from "./advance";
export { propagateBracketWinner };
import { buildCs2InitialCareer, buildCs2SeedChampionships, getCs2TeamRoster } from "./cs2-seed";
import { getCs2OfficialLogo, getCs2TournamentLogo } from "./cs2-logos";
import { detectLeaguePreset, getOfficialLogo } from "./official-logos";
import {
  ANNUAL_CIRCUIT,
  advanceInternationalEdition,
  buildCopaGlobalClubCupPhases,
  buildDemaciaCupPhases,
  buildIntercontinentalPhases,
  buildThreeStageSwissPhases,
  classifyIntercontinentalContinent,
  ensureDefaultLoLInternationalChampionships,
  isCopaGlobalChampName,
  isDemaciaCupChampName,
  isIntercontinentalChampName,
  isThreeStageSwissFormat,
  pickDemaciaCupTeams,
  pickInternationalTeams,
  populateIntercontinentalWorldPhase,
  resolveIntercontinentalRegion,
} from "./circuit";
import { compressExistingLogo, deepCompressLogos, getStorageUsage } from "./image";
import {
  applyMatchEffects,
  revertMatchEffects,
  seasonRecords,
  simulateForMatch,
} from "./momentum";
import {
  appendPlayerTeamHistory,
  applyPlayerDeltas,
  capPlayerToMaxOvr,
  clampPlayerAttr,
  effectiveRating,
  ensureRoster,
  generateAcademyRookie,
  isGenericRoster,
  isLegacyUglyNumberedNick,
  matchPlayerDeltas,
  mergePlayerTeamHistory,
  pickAuthenticProNick,
  pickStarters,
  playerOverall,
  revertPlayerDeltas,
  stripDerivedRoster,
} from "./players";
import {
  applyClubPointsDelta,
  decayClubPoints,
  recalibrateZeroedClubRankingV3,
} from "./club-ranking";
import { classifyLoLIntlTournament, extractSeasonYear, playerGoatKey } from "./goats";
import { computeChampionshipRanking } from "./championship-standings";
import {
  expandLcsWithBrazilianGuests,
  isLcsChampionship,
  resolveOfficialLeagueChampion,
} from "./lcs-br-guests";
import {
  advanceBrTier2ToNextSplit,
  applyTier2PromotionSwap,
  evacuateBrazilianGuestsFromLcs,
  isCblolChampionship,
  syncBrTier2WithCblol,
} from "./br-tier2";
import {
  computeBallonDorEdition,
  detectLatestCompletedYear,
  isYearEndFinalChampionship,
} from "./ballon-dor";
import {
  applyCoachMatchOutcome,
  capCoachToMaxOvr,
  deduplicateChampionshipCoaches,
  ensureTeamCoach,
  generateCoach,
} from "./coaches";
import {
  advanceChampionshipWithGlobalMarket,
  buildFranchisePromotionMatches,
  buildNextSplitWithGlobalMarket,
  archiveCompletedChampions,
  buildPromotionBracket,
  evaluateFranchiseMerit,
  FRANCHISE_PROMO_SWISS_CONFIG,
  getFranchiseGuestTeams,
  healOrphanedPhaseMatches,
  isAutoPlaceholderSplitLabel,
  processCompletedSplitOffseason,
  promotionOutcome,
  recordPromotionEventsInCareer,
  redrawPhaseGroups,
  resetPhasesForActiveTeams,
  sanitizeChampionshipSeason,
  seriesBottomN,
  seriesBottomTwo,
  seriesFinalists,
  seriesRanking,
  stripAutoPlaceholderCareerTitles,
  stripAutoPlaceholderHistoryEntries,
} from "./promotion";
import {
  GLOBAL_FREE_AGENT_POOL,
  LEGACY_FICTIONAL_FREE_AGENTS,
  applyExternalUpdatesToChampionships,
  collectRetiredIgns,
  enforceImportCapOnChampionship,
  getLocalIdentityStatus,
  getTeamBaseBudget,
  isLegacyClonedPlayer,
  processRelegationMarketReactions,
  runGlobalTransferWindow as executeGlobalTransferWindow,
  runImmediateDonationRebuild,
  runMidSplitMarketTick,
  SERIE_B_FFP_CAP_K,
  type ExternalLeagueUpdate,
} from "./transfers";
import { migrateSimulatorChampionshipSave } from "./negotiation-engine";
import {
  LOL_STARTER_SEED_FLAG,
  ensureStarterLoLChampionship,
  readSimulatorGameplayFlags,
} from "./gameplay";
import {
  buildFairRiotEcosystemReport,
  enforceFairRiotDecree,
} from "./riot-global-rules";

const STORAGE_KEY = "lol-esports-sim:v2";
const CS2_SEED_FLAG = "lol-esports-sim:cs2-seeded-v3";
const LOL_INTL_SEED_FLAG = "lol-esports-sim:lol-intl-seeded-v1";
const CAREER_KEY = "lol-esports-sim:career:v1";
const CAREER_SEED_FLAG = "lol-esports-sim:career-seeded:v1";

export type Division = 1 | 2;

const normKey = (s: string) => s.trim().toLowerCase();

function emptyLedger(): CareerLedger {
  return { lol: {}, cs2: {}, seen: {} };
}

function loadCareer(): CareerLedger {
  if (typeof window === "undefined") return emptyLedger();
  try {
    const raw = window.localStorage.getItem(CAREER_KEY);
    if (!raw) return emptyLedger();
    return pruneSeen(
      normalizeCareerLedger({ ...emptyLedger(), ...(JSON.parse(raw) as CareerLedger) }),
    );
  } catch {
    return emptyLedger();
  }
}

/**
 * Multiplicador de pontos de carreira baseado no prestígio do campeonato.
 * Major (Worlds/MSI): 2x · Secundário / Minor (First Stand, Rift Rivals, etc.): 1.35x · Liga local: 1x.
 */
export function careerMultiplier(c: Championship): number {
  if (c.internationalLevel === "major") return 2;
  if (c.internationalLevel === "minor") return 1.35;
  if (c.isInternational === true) return 1.35;
  return 1;
}

/**
 * Um campeonato é "internacional" se marcado como tal OU se tiver times
 * de 2+ regiões distintas (auto-detecção para dados antigos).
 */
export function isInternationalChamp(c: Championship): boolean {
  if (c.internationalLevel === "major" || c.internationalLevel === "minor") return true;
  if (c.isInternational === true) return true;
  if (c.internationalLevel === "none" || c.isInternational === false) return false;
  // Auto-detecção: times de 2+ regiões diferentes
  const regions = new Set(
    c.teams.map((t) => t.region?.trim().toUpperCase()).filter((r): r is string => !!r),
  );
  return regions.size > 1;
}

/**
 * Detecta o nível de prestígio pelo nome (usado na seed).
 * Worlds/MSI/Mundial = Major; Torneios Secundários / 2+ regiões = Minor; senão = None.
 */
export function detectInternationalLevel(c: Championship): InternationalLevel {
  if (c.internationalLevel) return c.internationalLevel;
  const name = c.name.toLowerCase();
  if (/copa do mundo|world cup|seleções|selecoes/i.test(name)) return "minor";
  if (/worlds?|mundial|msi/i.test(name)) return "major";
  if (
    c.isInternational === true ||
    /first\s*stand|kickoff|demacia|rift\s*rivals|supercopa|global\s*masters|desafiante/i.test(name) ||
    isInternationalChamp(c)
  ) {
    return "minor";
  }
  return "none";
}

const STAGE_ORDER: Record<IntlRegionPerf["bestStage"], number> = {
  groups: 1,
  playoffs: 2,
  runnerup: 3,
  champion: 4,
};

function intlEditionKey(c: Championship): { editionKey: string; champName: string; season: string; level: "major" | "minor" } {
  const champName = canonicalTournamentName(c.name);
  const rawSeason = (c.season ?? "").trim() || "Atual";
  const season = extractSeasonFromChampName(c.name, rawSeason);
  const level: "major" | "minor" = detectInternationalLevel(c) === "major" ? "major" : "minor";
  return {
    editionKey: `${normKey(champName)}|${normKey(season)}`,
    champName,
    season,
    level,
  };
}

function upsertIntlEditionPerf(
  ledger: CareerLedger,
  c: Championship,
  region: string,
  delta: {
    wins?: number;
    losses?: number;
    played?: number;
    coefPoints?: number;
    stage?: IntlRegionPerf["bestStage"];
    setChampion?: boolean;
    setRunnerUp?: boolean;
  },
): CareerLedger {
  const reg = normalizeRegion(region);
  if (!reg) return ledger;
  const game = (c.game ?? "lol") as "lol" | "cs2";
  const meta = intlEditionKey(c);
  const prevList = [...(ledger.intlHistory?.[game] ?? [])];
  const idx = prevList.findIndex((ed) => ed.editionKey === meta.editionKey);
  const existing: IntlEditionRecord =
    idx >= 0
      ? {
          ...prevList[idx],
          regionScores: { ...prevList[idx].regionScores },
        }
      : {
          editionKey: meta.editionKey,
          champName: meta.champName,
          season: meta.season,
          level: meta.level,
          at: new Date().toISOString(),
          regionScores: {},
        };

  const prevPerf: IntlRegionPerf = existing.regionScores[reg] ?? {
    wins: 0,
    losses: 0,
    played: 0,
    coefPoints: 0,
    bestStage: "groups",
  };
  const nextStage =
    delta.stage && STAGE_ORDER[delta.stage] > STAGE_ORDER[prevPerf.bestStage]
      ? delta.stage
      : prevPerf.bestStage;

  existing.regionScores[reg] = {
    wins: prevPerf.wins + (delta.wins ?? 0),
    losses: prevPerf.losses + (delta.losses ?? 0),
    played: prevPerf.played + (delta.played ?? 0),
    coefPoints: prevPerf.coefPoints + (delta.coefPoints ?? 0),
    bestStage: nextStage,
  };
  if (delta.setChampion) existing.championRegion = reg;
  if (delta.setRunnerUp) existing.runnerUpRegion = reg;

  if (idx >= 0) {
    prevList[idx] = existing;
  } else {
    prevList.push(existing);
  }
  const trimmed = prevList.slice(-12);
  return {
    ...ledger,
    intlHistory: {
      ...(ledger.intlHistory ?? {}),
      [game]: trimmed,
    },
  };
}

/**
 * Credita um resultado de partida no ranking de carreira PERMANENTE.
 * Idempotente: a MESMA partida nunca credita duas vezes — a chave é do
 * confronto, não do vencedor. Antes a chave levava o vencedor, então trocar
 * o resultado de uma partida credita o novo vencedor DE NOVO e o ranking
 * inflava sem limite. Limpar o placar NÃO devolve o que já foi creditado —
 * carreira é carreira.
 */
function upsertIntlPlayerRecord(
  ledger: CareerLedger,
  seed: {
    ign: string;
    real?: string;
    country?: string;
    role: Match["mvp"] extends { role: infer R } | undefined ? R : never;
    teamName: string;
    teamTag?: string;
    peakOverall?: number;
  },
  year: string,
  delta: {
    worldsTitles?: number;
    msiTitles?: number;
    minorIntlTitles?: number;
    majorFinals?: number;
    intlMvps?: number;
    intlPlayoffMvps?: number;
  },
): CareerLedger {
  const key = playerGoatKey(seed.ign);
  if (!key) return ledger;
  const map = { ...(ledger.intlPlayers ?? {}) };
  const prev = map[key];
  const years = Array.from(new Set([...(prev?.years ?? []), year]));
  map[key] = {
    ign: prev?.ign ?? seed.ign,
    real: seed.real ?? prev?.real,
    country: seed.country ?? prev?.country,
    role: prev?.role ?? seed.role,
    teamName: seed.teamName || prev?.teamName || "—",
    teamTag: seed.teamTag ?? prev?.teamTag,
    worldsTitles: (prev?.worldsTitles ?? 0) + (delta.worldsTitles ?? 0),
    msiTitles: (prev?.msiTitles ?? 0) + (delta.msiTitles ?? 0),
    minorIntlTitles: (prev?.minorIntlTitles ?? 0) + (delta.minorIntlTitles ?? 0),
    majorFinals: (prev?.majorFinals ?? 0) + (delta.majorFinals ?? 0),
    intlPlayoffs: prev?.intlPlayoffs ?? 0,
    intlMvps: (prev?.intlMvps ?? 0) + (delta.intlMvps ?? 0),
    intlPlayoffMvps: (prev?.intlPlayoffMvps ?? 0) + (delta.intlPlayoffMvps ?? 0),
    years,
    peakOverall:
      seed.peakOverall && (!prev?.peakOverall || seed.peakOverall > prev.peakOverall)
        ? seed.peakOverall
        : prev?.peakOverall,
    retired: prev?.retired,
  };
  return { ...ledger, intlPlayers: map };
}

/**
 * Grava o snapshot de V-D do split atual no `splitHistory` do campeonato antes
 * de zerar ou avançar de temporada (mantém até 12 splits para a janela de 4 splits do CBLOL).
 */
function appendSplitHistorySnapshot(c: Championship): Championship["splitHistory"] {
  const splitRecords: Record<
    string,
    {
      w: number;
      l: number;
      pos?: number;
      posRange?: string | null;
      stage?: string;
      total?: number;
      gameDiff?: number;
    }
  > = {};
  const teamById = new Map<string, Team>();
  for (const t of [...c.teams, ...(c.formerTeams ?? []), ...(c.serieB?.teams ?? [])]) {
    if (!teamById.has(t.id)) teamById.set(t.id, t);
  }
  const archivedMatches: NonNullable<Championship["splitHistory"]>[number]["matches"] = [];
  for (const p of c.phases) {
    if (p.skipped) continue;
    for (const m of p.matches) {
      if (!m.winnerId || !m.teamAId || !m.teamBId || m.bye) continue;
      const tA = teamById.get(m.teamAId);
      const tB = teamById.get(m.teamBId);
      const wName = tA?.name.trim().toLowerCase();
      const lId = m.winnerId === m.teamAId ? m.teamBId : m.teamAId;
      const lName = teamById.get(lId)?.name.trim().toLowerCase();
      const winTeamName = teamById.get(m.winnerId)?.name.trim().toLowerCase();
      if (winTeamName) {
        splitRecords[winTeamName] = splitRecords[winTeamName] ?? { w: 0, l: 0 };
        splitRecords[winTeamName].w += 1;
      }
      if (lName) {
        splitRecords[lName] = splitRecords[lName] ?? { w: 0, l: 0 };
        splitRecords[lName].l += 1;
      }
      if (tA && tB) {
        const winIsA = m.winnerId === m.teamAId;
        archivedMatches.push({
          phase: p.name,
          round: m.round,
          bestOf: m.bestOf,
          teamA: tA.name,
          teamB: tB.name,
          scoreA: typeof m.scoreA === "number" ? m.scoreA : winIsA ? 1 : 0,
          scoreB: typeof m.scoreB === "number" ? m.scoreB : winIsA ? 0 : 1,
          winner: winIsA ? "A" : "B",
          ...(m.mvp?.playerName ? { mvp: m.mvp.playerName } : {}),
        });
      }
      void wName;
    }
  }
  if (Object.keys(splitRecords).length === 0) return c.splitHistory;

  // Anexa colocação exata e saldo de mapas calculados pelo ranking oficial do campeonato
  const rankedParticipants = new Map<string, Team>();
  for (const t of c.teams) rankedParticipants.set(t.id, t);
  for (const ft of c.formerTeams ?? []) {
    if (!rankedParticipants.has(ft.id)) rankedParticipants.set(ft.id, ft);
  }
  const ranked = computeChampionshipRanking(Array.from(rankedParticipants.values()), c.phases);
  const totalTeams = ranked.length;
  for (const entry of ranked) {
    const k = entry.team.name.trim().toLowerCase();
    const row = splitRecords[k];
    if (!row) continue;
    row.pos = entry.position;
    row.posRange = entry.positionRange;
    row.stage = entry.stageDetail;
    row.total = totalTeams;
    row.gameDiff = entry.gameDiff;
  }

  const splitLabel = c.season || `Split ${(c.history?.length ?? 0) + 1}`;
  const prevHistory = c.splitHistory ?? [];
  const nextList = [
    {
      splitLabel,
      savedAt: new Date().toISOString(),
      records: splitRecords,
      ...(archivedMatches.length > 0 ? { matches: archivedMatches } : {}),
    },
    ...prevHistory,
  ].slice(0, 20);
  // Mantém a lista de confrontos apenas nos 4 splits mais recentes para economizar cota do navegador
  return nextList.map((entry, idx) => {
    if (idx < 4 || !entry.matches) return entry;
    const { matches: _dropMatches, ...light } = entry;
    return light;
  });
}

export function creditMatch(
  ledger: CareerLedger,
  c: Championship,
  match: Pick<Match, "id" | "teamAId" | "teamBId" | "bye" | "mvp">,
  winnerId: string,
  isPlayoff: boolean,
  isIntlPlayIn = false,
): CareerLedger {
  if ((c.countsTowardsRanking ?? true) === false) return ledger;
  // Copa do Mundo de Seleções não pontua no ranking de clubes nem nas vagas internacionais
  if (isWorldCupChamp(c)) return ledger;
  if (!match.teamAId || !match.teamBId || match.bye) return ledger;
  const key = `m:${c.id}:${match.id}`;
  if (ledger.seen?.[key]) return ledger;
  const pool = [...c.teams, ...(c.formerTeams ?? [])];
  const a = pool.find((t) => t.id === match.teamAId);
  const b = pool.find((t) => t.id === match.teamBId);
  if (!a || !b) return ledger;
  const winner = winnerId === match.teamAId ? a : b;
  const loser = winnerId === match.teamAId ? b : a;
  const game = (c.game ?? "lol") as "lol" | "cs2";
  const next: CareerLedger = {
    ...ledger,
    lol: ledger.lol ?? {},
    cs2: ledger.cs2 ?? {},
    seen: { ...(ledger.seen ?? {}), [key]: true },
  };
  const table = { ...(next[game] ?? {}) };
  const ensure = (t: Team): CareerTeam => {
    const fallbackReg = t.region || c.region || inferTeamRegion(t.name);
    return (
      table[normKey(t.name)] ?? {
        name: t.name,
        tag: t.tag,
        logo: t.logo,
        region: fallbackReg,
        points: 0,
        wins: 0,
        losses: 0,
        played: 0,
        titles: 0,
      }
    );
  };
  const w = { ...ensure(winner) };
  if (!w.region) w.region = winner.region || c.region || inferTeamRegion(winner.name);

  // ---------- IDENTIFICAÇÃO DINÂMICA DAS 2 MELHORES REGIÕES ----------
  // Baseado no Coeficiente de Momento atual da carreira (muda conforme desempenho recente).
  const currentRanking = getOfficialRegionRanking(ledger, game);
  const top2Regions = new Set(currentRanking.slice(0, 2).map((r) => r.region));

  const winnerRegionNorm = normalizeRegion(winner.region || w.region || inferTeamRegion(winner.name));
  const loserRegionNorm = normalizeRegion(loser.region || c.region || inferTeamRegion(loser.name));
  // Bônus especial ao derrotar uma das duas melhores regiões do momento:
  const beatTopRegion =
    !!loserRegionNorm &&
    top2Regions.has(loserRegionNorm) &&
    winnerRegionNorm !== loserRegionNorm;

  const isIntl = isInternationalChamp(c);

  let winPoints: number;
  let lossPoints: number;

  if (isIntl) {
    // Torneios internacionais valem EXATAMENTE O TRIPLO (3x) das ligas locais:
    // Vitória: +12 (Grupos/Suíço/Play-In) · +18 (Playoffs) · +6 bônus contra região Top-2
    // Derrota: -12 (Grupos/Suíço) · -9 (Playoffs/Play-In)
    const baseWin = isIntlPlayIn ? 12 : isPlayoff ? 18 : 12;
    winPoints = baseWin + (beatTopRegion ? 6 : 0);
    lossPoints = isIntlPlayIn || isPlayoff ? 9 : 12;
  } else {
    // Ligas locais contam normalmente (peso 1x) e sem teto artificial;
    // quem joga mal perde pontos de verdade (-4 em grupos / -3 em playoffs).
    winPoints = isPlayoff ? 6 : 4;
    lossPoints = isPlayoff ? 3 : 4;
  }

  w.points = applyClubPointsDelta(w.points, winPoints);
  w.wins += 1;
  w.played += 1;
  w.tag = w.tag ?? winner.tag;
  w.logo = w.logo ?? winner.logo;
  w.region = w.region ?? winner.region;
  const l = { ...ensure(loser) };
  l.points = applyClubPointsDelta(l.points, -lossPoints);
  l.losses += 1;
  l.played += 1;
  l.tag = l.tag ?? loser.tag;
  l.logo = l.logo ?? loser.logo;
  l.region = l.region ?? (loser.region || c.region || inferTeamRegion(loser.name));

  // ---------- RATING ELO (nível real do time) ----------
  // K maior em campeonatos de prestígio = rating mexe mais rápido.
  const K =
    c.internationalLevel === "major"
      ? 10
      : c.internationalLevel === "minor" || c.isInternational
        ? 8
        : 5;
  const ratingW = w.rating ?? 50;
  const ratingL = l.rating ?? 50;
  const expectedW = 1 / (1 + Math.pow(10, (ratingL - ratingW) / 25));
  const expectedL = 1 - expectedW;
  w.rating = Math.max(15, Math.min(85, ratingW + K * (1 - expectedW)));
  l.rating = Math.max(15, Math.min(85, ratingL + K * (0 - expectedL)));

  table[normKey(winner.name)] = w;
  table[normKey(loser.name)] = l;
  next[game] = table;

  // ---------- Desempenho INTERNACIONAL das regiões ----------
  let result = next;
  if (isInternationalChamp(c)) {
    const intlTable = { ...(result.international?.[game] ?? {}) };
    const creditIntl = (
      region: string | undefined,
      points: number,
      wins: number,
      losses: number,
    ) => {
      const reg = normalizeRegion(region ?? "");
      if (!reg || reg === "OUTROS") return;
      const cur: CareerTeam = intlTable[reg] ?? {
        name: reg,
        points: 0,
        wins: 0,
        losses: 0,
        played: 0,
        titles: 0,
      };
      cur.points += points;
      cur.wins += wins;
      cur.losses += losses;
      cur.played += 1;
      intlTable[reg] = { ...cur };
    };
    creditIntl(winnerRegionNorm, winPoints, 1, 0);
    creditIntl(loserRegionNorm, -lossPoints, 0, 1);
    result.international = { ...result.international, [game]: intlTable };

    // Atualiza o histórico por edição (Coeficiente de Momento)
    const isMajor = detectInternationalLevel(c) === "major";
    const winCoef =
      (isIntlPlayIn
        ? isMajor
          ? 8
          : 5
        : isPlayoff
          ? isMajor
            ? 16
            : 10
          : isMajor
            ? 10
            : 6) + (beatTopRegion ? (isMajor ? 6 : 4) : 0);
    const lossCoef = isIntlPlayIn ? (isMajor ? -2 : -1) : isMajor ? -4 : -2;
    const stage: IntlRegionPerf["bestStage"] = !isIntlPlayIn && isPlayoff ? "playoffs" : "groups";
    if (winnerRegionNorm && winnerRegionNorm !== "OUTROS") {
      result = upsertIntlEditionPerf(result, c, winnerRegionNorm, {
        wins: 1,
        played: 1,
        coefPoints: winCoef,
        stage,
      });
    }
    if (loserRegionNorm && loserRegionNorm !== "OUTROS") {
      result = upsertIntlEditionPerf(result, c, loserRegionNorm, {
        losses: 1,
        played: 1,
        coefPoints: lossCoef,
        stage,
      });
    }

    if (game === "lol" && match.mvp && classifyLoLIntlTournament(c.name)) {
      const mvpKey = playerGoatKey(match.mvp.playerName);
      const seenMvpKey = `intlmvp:${match.id}:${mvpKey}`;
      if (!result.seen?.[seenMvpKey]) {
        const mvpTeam = pool.find((t) => t.id === match.mvp?.teamId);
        const mvpPlayer = mvpTeam?.roster?.find(
          (p) => playerGoatKey(p.ign) === mvpKey || p.id === match.mvp?.playerId,
        );
        const year = extractSeasonYear(c.season, c.name);
        result = upsertIntlPlayerRecord(
          {
            ...result,
            seen: { ...(result.seen ?? {}), [seenMvpKey]: true },
          },
          {
            ign: match.mvp.playerName,
            real: mvpPlayer?.real,
            country: mvpPlayer?.country,
            role: match.mvp.role,
            teamName: mvpTeam?.name ?? winner.name,
            teamTag: mvpTeam?.tag ?? winner.tag,
            peakOverall: mvpPlayer ? playerOverall(mvpPlayer) : undefined,
          },
          year,
          {
            intlMvps: 1,
            intlPlayoffMvps: isPlayoff ? 1 : 0,
          },
        );
      }
    }
  }
  return result;
}

/** Credita um bônus (título/vice) no ranking de carreira permanente. */
function creditBonus(
  ledger: CareerLedger,
  c: Championship,
  kind: "title" | "runnerup",
  label: string,
  team: Team | { name: string; tag?: string; logo?: string; region?: string },
): CareerLedger {
  if ((c.countsTowardsRanking ?? true) === false) return ledger;
  const canonicalName = canonicalTournamentName(c.name);
  const canonicalLabel =
    /^(atual|campeão)$/i.test(label.trim()) && c.season
      ? c.season.trim()
      : extractSeasonFromChampName(c.name, label.trim());
  const key = `${kind}:${normKey(canonicalName)}|${normKey(canonicalLabel)}|${normKey(team.name)}`;
  if (ledger.seen?.[key]) return ledger;
  const game = (c.game ?? "lol") as "lol" | "cs2";
  const next: CareerLedger = {
    ...ledger,
    lol: ledger.lol ?? {},
    cs2: ledger.cs2 ?? {},
    international: ledger.international ?? {},
    seen: { ...(ledger.seen ?? {}), [key]: true },
  };
  const table = { ...(next[game] ?? {}) };
  const entry: CareerTeam = {
    ...(table[normKey(team.name)] ?? {
      name: team.name,
      tag: team.tag,
      logo: team.logo,
      region: team.region,
      points: 0,
      wins: 0,
      losses: 0,
      played: 0,
      titles: 0,
    }),
  };
  const isIntl = isInternationalChamp(c);
  const champRegionNorm = normalizeRegion(c.region || team.region || inferTeamRegion(team.name));

  if (kind === "title") {
    // Decaimento anti-acúmulo ao fim de cada campeonato (impede clubes antigos de travar o topo):
    // - Torneio internacional: TODOS os clubes do mundo perdem 28% dos pontos acumulados.
    // - Liga local: clubes daquela região perdem 28% dos pontos acumulados antes do bônus de título.
    if (!isWorldCupChamp(c)) {
      const decayFactor = 0.72;
      for (const [k, row] of Object.entries(table)) {
        if (isIntl) {
          table[k] = { ...row, points: decayClubPoints(row.points, decayFactor) };
        } else if (champRegionNorm && champRegionNorm !== "OUTROS") {
          const rowReg = normalizeRegion(row.region || inferTeamRegion(row.name));
          if (rowReg === champRegionNorm) {
            table[k] = { ...row, points: decayClubPoints(row.points, decayFactor) };
          }
        }
      }
      // Atualiza `entry` com os pontos já decaídos antes de somar o título
      const decayedSelf = table[normKey(team.name)];
      if (decayedSelf) {
        entry.points = decayedSelf.points;
      }
    }

    // Internacional vale o triplo (3x) do título local: +45 pts vs +15 pts
    const creditPts = isIntl ? 45 : 15;
    entry.points = applyClubPointsDelta(entry.points, creditPts);
    entry.titles += 1;
    // Registra na lista de títulos (alimento do pódio permanente).
    next.titles = [
      ...(next.titles ?? []),
      {
        champName: canonicalName,
        label: canonicalLabel || "Campeão",
        teamName: team.name,
        teamTag: team.tag,
        teamLogo: team.logo,
        at: new Date().toISOString(),
        game,
        points: creditPts,
      },
    ];
  } else {
    // Vice-campeão: internacional vale o triplo (3x) do local: +24 pts vs +8 pts
    const creditPts = isIntl ? 24 : 8;
    entry.points = applyClubPointsDelta(entry.points, creditPts);
  }
  // Seleções da Copa do Mundo vão apenas para o Pódio (next.titles), nunca para o ranking de clubes
  if (!isWorldCupChamp(c)) {
    entry.tag = entry.tag ?? team.tag;
    entry.logo = entry.logo ?? team.logo;
    entry.region = entry.region ?? (team.region || c.region || inferTeamRegion(team.name));
    table[normKey(team.name)] = entry;
    next[game] = table;
  }

  // ---------- Desempenho INTERNACIONAL da região ----------
  let result = next;
  if (isInternationalChamp(c)) {
    const region = normalizeRegion(team.region || entry.region || inferTeamRegion(team.name));
    if (region && region !== "OUTROS") {
      const intlTable = { ...(result.international?.[game] ?? {}) };
      const intl: CareerTeam = {
        ...(intlTable[region] ?? {
          name: region,
          points: 0,
          wins: 0,
          losses: 0,
          played: 0,
          titles: 0,
        }),
      };
      intl.points += Math.round((kind === "title" ? 20 : 10) * careerMultiplier(c));
      intl.played += 1;
      if (kind === "title") intl.titles += 1;
      intlTable[region] = intl;
      result.international = { ...result.international, [game]: intlTable };

      const isMajor = detectInternationalLevel(c) === "major";
      const bonusCoef =
        kind === "title" ? (isMajor ? 50 : 28) : (isMajor ? 28 : 16);
      result = upsertIntlEditionPerf(result, c, region, {
        coefPoints: bonusCoef,
        stage: kind === "title" ? "champion" : "runnerup",
        setChampion: kind === "title",
        setRunnerUp: kind === "runnerup",
      });
    }

    const intlTier = game === "lol" ? classifyLoLIntlTournament(c.name) : null;
    const rosterTeam = "roster" in team && Array.isArray(team.roster) ? (team as Team) : undefined;
    if (intlTier && rosterTeam && (rosterTeam.roster?.length ?? 0) > 0) {
      const year = extractSeasonYear(canonicalLabel, c.name);
      const starters = pickStarters(rosterTeam.roster ?? []);
      for (const p of starters) {
        const pKey = playerGoatKey(p.ign);
        const seenPKey = `intlplayer:${c.id}:${kind}:${pKey}`;
        if (result.seen?.[seenPKey]) continue;
        result = upsertIntlPlayerRecord(
          {
            ...result,
            seen: { ...(result.seen ?? {}), [seenPKey]: true },
          },
          {
            ign: p.ign,
            real: p.real,
            country: p.country,
            role: p.role,
            teamName: rosterTeam.name,
            teamTag: rosterTeam.tag,
            peakOverall: playerOverall(p),
          },
          year,
          kind === "title"
            ? {
                worldsTitles: intlTier === "worlds" ? 1 : 0,
                msiTitles: intlTier === "msi" ? 1 : 0,
                minorIntlTitles: intlTier === "minor" ? 1 : 0,
              }
            : {
                majorFinals: intlTier === "worlds" || intlTier === "msi" ? 1 : 0,
              },
        );
      }
    }
  }
  return result;
}

/**
 * O mapa `seen` cresce 1 chave por partida jogada e nunca era podado —
 * 5000 partidas ≈ 113 KB só de chaves dentro do mesmo localStorage que já
 * lota por causa das logos. Mantém só as chaves de partida mais recentes;
 * as de título (poucas) nunca são podadas.
 */
const SEEN_MATCH_LIMIT = 4000;

function pruneSeen(ledger: CareerLedger, limit = SEEN_MATCH_LIMIT): CareerLedger {
  const seen = ledger.seen ?? {};
  const matchKeys = Object.keys(seen).filter((k) => k.startsWith("m:"));
  if (matchKeys.length <= limit) return ledger;
  const keep = new Set(matchKeys.slice(matchKeys.length - limit));
  const nextSeen: Record<string, true> = {};
  for (const [k, v] of Object.entries(seen)) {
    if (!k.startsWith("m:") || keep.has(k)) nextSeen[k] = v;
  }
  return { ...ledger, seen: nextSeen };
}

/**
 * Deduplicação NUCLEAR do ranking de carreira: para cada combinação
 * campeonato+time, mantém APENAS UM título (o mais recente). Remove qualquer
 * duplicata — placeholder, rótulo diferente, chave repetida, sobreposição.
 */
function normalizeCareerLedger(ledger: CareerLedger): CareerLedger {
  const rawTitles = ledger.titles ?? [];
  // Normaliza nomes de campeonatos e labels de edições para agrupar no torneio histórico canônico
  const titles = rawTitles.map((t) => ({
    ...t,
    champName: canonicalTournamentName(t.champName),
    label: extractSeasonFromChampName(t.champName, t.label),
  }));

  // Agrupa por JOGO + campeonato + split/edição + time e mantém só o mais
  // recente de cada grupo. Sem o split na chave, títulos de splits diferentes
  // colapsavam em um (−20 pts cada) e times homônimos de LoL/CS2 se
  // contaminavam.
  const best = new Map<string, { index: number; at: string }>();
  titles.forEach((t, i) => {
    const pair = `${t.game ?? "lol"}|${normKey(t.champName)}|${normKey(t.label)}|${normKey(t.teamName)}`;
    const cur = best.get(pair);
    if (!cur || t.at > cur.at) {
      best.set(pair, { index: i, at: t.at });
    }
  });

  const keepIndices = new Set(Array.from(best.values()).map((v) => v.index));
  const kept: typeof titles = [];
  const removed: typeof titles = [];
  titles.forEach((t, i) => {
    if (keepIndices.has(i)) kept.push(t);
    else removed.push(t);
  });

  const next: CareerLedger = { ...ledger, titles: kept };
  if (removed.length === 0) return next;

  // RECALCULA títulos/points do zero a partir do array limpo.
  for (const game of ["lol", "cs2"] as const) {
    const table = { ...(next[game] ?? {}) };
    for (const row of Object.values(table)) {
      if (row.titles === 0) continue;
      // Só títulos DESTE jogo (legado sem game conta como "lol").
      const mine = (t: (typeof titles)[number]) =>
        normKey(t.teamName) === normKey(row.name) && (t.game ?? "lol") === game;
      const uniqueTitles = kept.filter(mine).length;
      if (uniqueTitles < row.titles) {
        // Perde os pontos QUEM SÃO os títulos removidos (com multiplicador
        // real da hora do crédito — não um −20 fixo).
        const pointsLost = removed.filter(mine).reduce((sum, t) => sum + (t.points ?? 20), 0);
        table[normKey(row.name)] = {
          ...row,
          titles: uniqueTitles,
          points: applyClubPointsDelta(row.points, -pointsLost),
        };
      }
    }
    next[game] = table;
  }

  // Recalcula internacional por região
  for (const game of ["lol", "cs2"] as const) {
    const intlTable = next.international?.[game];
    if (!intlTable) continue;
    const cleanIntl = { ...intlTable };
    for (const [region, row] of Object.entries(cleanIntl)) {
      if (row.titles === 0) continue;
      const mine = (t: (typeof titles)[number]) => {
        if ((t.game ?? "lol") !== game) return false;
        const teamRow = next[game]?.[normKey(t.teamName)];
        return teamRow?.region?.trim().toUpperCase() === region;
      };
      const uniqueTitles = kept.filter(mine).length;
      if (uniqueTitles < row.titles) {
        const pointsLost = removed.filter(mine).reduce((sum, t) => sum + (t.points ?? 20), 0);
        cleanIntl[region] = {
          ...row,
          titles: uniqueTitles,
          points: Math.max(0, row.points - pointsLost),
        };
      }
    }
    next.international = { ...next.international, [game]: cleanIntl };
  }

  // Garante que todo time cadastrado no ranking tenha região oficial preenchida
  for (const game of ["lol", "cs2"] as const) {
    const table = { ...(next[game] ?? {}) };
    let changed = false;
    for (const [key, row] of Object.entries(table)) {
      if (!row.region || normalizeRegion(row.region) === "OUTROS") {
        const inferred = inferTeamRegion(row.name);
        if (inferred) {
          table[key] = { ...row, region: inferred };
          changed = true;
        }
      }
    }
    if (changed) next[game] = table;
  }

  return next;
}

/** Prioridade da partida decisiva (reset > grande final > última). */
const decisivePriority = (m: Match) =>
  m.bracketSide === "reset" ? 4 : m.bracketSide === "grand" ? 3 : !m.nextMatchId ? 2 : 0;

/**
 * Migra os campeonatos atuais para o ranking de carreira na primeira
 * execução (idempotente — créditos repetidos são ignorados pelas chaves).
 */
function seedCareer(championships: Championship[]): CareerLedger {
  let ledger = loadCareer();
  for (const c of championships) {
    if ((c.countsTowardsRanking ?? true) === false) continue;
    for (const p of c.phases) {
      const isPlayoff = p.kind === "bracket";
      for (const m of p.matches) {
        if (m.winnerId) ledger = creditMatch(ledger, c, m, m.winnerId, isPlayoff);
      }
    }
    const pool = [...c.teams, ...(c.formerTeams ?? [])];
    for (const e of stripAutoPlaceholderHistoryEntries(c.history)) {
      ledger = creditBonus(ledger, c, "title", e.splitLabel, {
        name: e.teamName,
        tag: e.teamTag,
        logo: e.teamLogo,
      });
    }
    const finalPhase = [...c.phases].reverse().find((p) => p.kind === "bracket");
    if (finalPhase) {
      const last = [...finalPhase.matches].sort(
        (a, b) => decisivePriority(b) - decisivePriority(a) || (b.round ?? 0) - (a.round ?? 0),
      )[0];
      if (last?.winnerId && last.teamAId && last.teamBId) {
        const seasonLabel = sanitizeChampionshipSeason(c.season, c.history) || "Atual";
        const runnerUpId = last.winnerId === last.teamAId ? last.teamBId : last.teamAId;
        const runnerUp = pool.find((t) => t.id === runnerUpId);
        if (runnerUp) {
          ledger = creditBonus(ledger, c, "runnerup", seasonLabel, runnerUp);
        }
      }
    }
  }
  return ledger;
}

/**
 * Migra saves antigos para o novo histórico por edição (`intlHistory`)
 * sem alterar os pontos permanentes nem as chaves `seen`.
 */
function backfillIntlHistory(ledger: CareerLedger, championships: Championship[]): CareerLedger {
  if (ledger.intlHistory && Object.keys(ledger.intlHistory).length > 0) return ledger;
  let next: CareerLedger = { ...ledger, intlHistory: { ...(ledger.intlHistory ?? {}) } };
  const intlChamps = [...championships]
    .filter((c) => isInternationalChamp(c) && (c.countsTowardsRanking ?? true) !== false)
    .sort((a, b) => (a.updatedAt ?? 0) - (b.updatedAt ?? 0));

  for (const c of intlChamps) {
    const pool = [...c.teams, ...(c.formerTeams ?? [])];
    const isMajor = detectInternationalLevel(c) === "major";
    for (const p of c.phases) {
      if (p.internationalPlayIn) continue;
      const isPlayoff = p.kind === "bracket";
      for (const m of p.matches) {
        if (!m.winnerId || !m.teamAId || !m.teamBId || m.bye) continue;
        const winner = pool.find((t) => t.id === m.winnerId);
        const loserId = m.winnerId === m.teamAId ? m.teamBId : m.teamAId;
        const loser = pool.find((t) => t.id === loserId);
        if (!winner || !loser) continue;
        const wReg = normalizeRegion(winner.region || inferTeamRegion(winner.name));
        const lReg = normalizeRegion(loser.region || inferTeamRegion(loser.name));
        const stage: IntlRegionPerf["bestStage"] = isPlayoff ? "playoffs" : "groups";
        if (wReg && wReg !== "OUTROS") {
          next = upsertIntlEditionPerf(next, c, wReg, {
            wins: 1,
            played: 1,
            coefPoints: isPlayoff ? (isMajor ? 16 : 10) : isMajor ? 10 : 6,
            stage,
          });
        }
        if (lReg && lReg !== "OUTROS") {
          next = upsertIntlEditionPerf(next, c, lReg, {
            losses: 1,
            played: 1,
            coefPoints: isMajor ? -4 : -2,
            stage,
          });
        }
      }
    }
    const finalPhase = [...c.phases].reverse().find((p) => p.kind === "bracket");
    if (finalPhase) {
      const last = [...finalPhase.matches].sort(
        (a, b) => decisivePriority(b) - decisivePriority(a) || (b.round ?? 0) - (a.round ?? 0),
      )[0];
      if (last?.winnerId && last.teamAId && last.teamBId) {
        const champ = pool.find((t) => t.id === last.winnerId);
        const runner = pool.find((t) => t.id === (last.winnerId === last.teamAId ? last.teamBId : last.teamAId));
        if (champ) {
          const cReg = normalizeRegion(champ.region || inferTeamRegion(champ.name));
          if (cReg && cReg !== "OUTROS") {
            next = upsertIntlEditionPerf(next, c, cReg, {
              coefPoints: isMajor ? 50 : 28,
              stage: "champion",
              setChampion: true,
            });
          }
        }
        if (runner) {
          const rReg = normalizeRegion(runner.region || inferTeamRegion(runner.name));
          if (rReg && rReg !== "OUTROS") {
            next = upsertIntlEditionPerf(next, c, rReg, {
              coefPoints: isMajor ? 28 : 16,
              stage: "runnerup",
              setRunnerUp: true,
            });
          }
        }
      }
    }
  }
  return next;
}

/** Campos legados da implementação antiga de divisões (tag no time/fase). */
interface LegacyDivisionFields {
  division?: unknown;
}

/**
 * Migra um campeonato do modelo antigo (times/fases marcados com
 * `division: 2`) para o novo modelo, em que a Série B é um bloco
 * totalmente separado (`serieB.teams` / `serieB.phases`).
 */
function sanitizePlayInPhase(phase: Phase): Phase {
  if (!phase.internationalPlayIn && !isPlayInPhase(phase)) return phase;
  const entrants = phaseTeamIdsInOrder(phase);
  if (entrants.length < 2) return phase;

  const properAdvance = automaticPlayInAdvanceCount(entrants.length);
  // Se o advanceCount for >= total de participantes, ninguém seria eliminado!
  const invalidAdvance = !phase.advanceCount || phase.advanceCount >= entrants.length;
  const advanceCount = invalidAdvance ? properAdvance : phase.advanceCount;

  let config = phase.config;
  const groups = phase.groups;

  if (phase.kind === "groups" && groups && groups.length > 0) {
    const groupCfg = config as GroupsConfig;
    const perGroup = Math.max(1, Math.round((advanceCount ?? 0) / groups.length));
    const allQualifyInGroup = groups.some(
      (g) => (groupCfg.qualifiersPerGroup ?? 0) >= g.teamIds.length,
    );
    if (invalidAdvance || allQualifyInGroup) {
      config = {
        ...groupCfg,
        qualifiersPerGroup: perGroup,
      };
    }
  }

  return {
    ...phase,
    advanceCount,
    config,
    groups,
  };
}

function sanitizePhases(phases: Phase[]): Phase[] {
  return phases.map(sanitizePlayInPhase);
}

/**
 * Migra um campeonato do modelo antigo (times/fases marcados com
 * `division: 2`) para o novo modelo, em que a Série B é um bloco
 * totalmente separado (`serieB.teams` / `serieB.phases`), e sanitiza
 * configurações de play-in internacional inválidas.
 */
function migrateChampionship(c: Championship): Championship {
  let base: Championship = c;
  if (!c.serieB) {
    const teams = c.teams as (Team & LegacyDivisionFields)[];
    const phases = c.phases as (Phase & LegacyDivisionFields)[];
    const strip = <T extends LegacyDivisionFields>(x: T): T => {
      const copy: T = { ...x };
      delete copy.division;
      return copy;
    };
    const bTeams = teams.filter((t) => t.division === 2).map(strip);
    const bPhases = phases.filter((p) => p.division === 2).map(strip);
    if (bTeams.length === 0 && bPhases.length === 0) {
      base = {
        ...c,
        teams: teams.map(strip),
        phases: phases.map(strip),
      };
    } else {
      base = {
        ...c,
        hasSecondDivision: c.hasSecondDivision ?? true,
        teams: teams.filter((t) => t.division !== 2).map(strip),
        phases: phases.filter((p) => p.division !== 2).map(strip),
        serieB: { teams: bTeams, phases: bPhases, history: [] },
      };
    }
  }

  return {
    ...base,
    phases: sanitizePhases(base.phases),
    serieB: base.serieB ? { ...base.serieB, phases: sanitizePhases(base.serieB.phases) } : undefined,
  };
}

/** Em qual série (1 = A, 2 = B) está a fase com este id. */
function phaseDivision(c: Championship, phaseId: string): Division {
  return c.serieB?.phases.some((p) => p.id === phaseId) ? 2 : 1;
}

/** Times da série indicada. */
function divisionTeams(c: Championship, division: Division): Team[] {
  return division === 2 ? (c.serieB?.teams ?? []) : c.teams;
}

/** Fases da série indicada. */
function divisionPhases(c: Championship, division: Division): Phase[] {
  return division === 2 ? (c.serieB?.phases ?? []) : c.phases;
}

/** Garante que `serieB` existe. */
function ensureSerieB(c: Championship): SerieB {
  return c.serieB ?? { teams: [], phases: [], history: [] };
}

/** Monta uma fase completa (grupos + confrontos) para um campo de times. */
function phaseWithTeams(
  phase: Phase,
  teamIds: string[],
  assignments?: Record<string, number>,
  /** Vagas RESERVADAS para os classificados do play-in (evento principal). */
  reservedSlots = 0,
): Phase {
  const config = adaptPlayoffConfig(phase.config, teamIds.length + reservedSlots);
  const groups = config.kind === "groups" ? createGroupsForTeams(config, teamIds, assignments) : [];
  return {
    ...phase,
    config,
    groups: config.kind === "groups" ? groups : undefined,
    matches: buildPhaseMatches(config, teamIds, groups, reservedSlots),
    seededTeamIds: teamIds,
  };
}

function clearPhaseParticipants(phase: Phase): Phase {
  return {
    ...phase,
    groups: phase.config.kind === "groups" ? [] : undefined,
    matches: [],
    seededTeamIds: [],
    directTeamIds: undefined,
    advanceCount: undefined,
  };
}

/** Aplica `fn` sobre a lista de fases da série indicada. */
function mapDivisionPhases(
  c: Championship,
  division: Division,
  fn: (phases: Phase[]) => Phase[],
): Championship {
  if (division === 2) {
    const serieB = ensureSerieB(c);
    return { ...c, serieB: { ...serieB, phases: fn(serieB.phases) } };
  }
  return { ...c, phases: fn(c.phases) };
}

export interface LiveLocalSimState {
  active: boolean;
  paused: boolean;
  game: GameId;
  speed: 1 | 2;
  roundTick: number;
  activeLeagueNames: string[];
  completed: boolean;
  splitLabel?: string;
}

interface StoreCtx {
  championships: Championship[];
  hydrated: boolean;
  career: CareerLedger;
  liveLocalSim: LiveLocalSimState;
  startLiveLocalGroupsSim: (game: GameId, splitLabel?: string) => void;
  togglePauseLiveLocalSim: () => void;
  setLiveLocalSimSpeed: (speed: 1 | 2) => void;
  stopLiveLocalSim: () => void;
  dismissLiveLocalSimBanner: () => void;
  /** Comprime todas as logos antigas (data URLs grandes) e retorna KB salvos. */
  optimizeStorage: () => Promise<number>;
  getChampionship: (id: string) => Championship | undefined;
  updateChampionship: (id: string, updater: (c: Championship) => Championship) => void;
  addChampionship: (c: Championship) => void;
  removeChampionship: (id: string) => void;
  setMatchResult: (
    championshipId: string,
    phaseId: string,
    matchId: string,
    winnerId: string | null,
    score?: { a: number; b: number },
  ) => void;
  batchSetMatchResults: (
    championshipId: string,
    phaseId: string,
    results: Array<{
      matchId: string;
      winnerId: string;
      score: { a: number; b: number };
    }>,
  ) => void;
  resetPhase: (championshipId: string, phaseId: string) => void;
  /** Zera TODOS os resultados do campeonato (fases, Série B e play-in). */
  resetChampionship: (championshipId: string) => void;
  advanceToPhase: (championshipId: string, targetPhaseId: string, force?: boolean) => void;
  /** Preenche a primeira fase (vazia) de uma série com os times da própria série. */
  seedPhaseTeams: (championshipId: string, phaseId: string) => void;
  /** Sincroniza os elencos de um campeonato (ex.: internacional / 3 stages) a partir das ligas regionais ativas. */
  syncChampionshipRosters: (championshipId: string) => number;
  /** Roda um bloco completo de treinos (scrims) entre os times do campeonato/divisão. */
  runScrimBlock: (
    championshipId: string,
    division: Division,
    blockLabel?: string,
  ) => ScrimLogEntry[];
  /** Envia um convite individual de treino de um time para outro do mesmo campeonato/divisão. */
  inviteScrim: (
    championshipId: string,
    division: Division,
    inviterTeamId: string,
    inviteeTeamId: string,
    blockLabel?: string,
  ) => ScrimLogEntry | null;
  /** Ativa/desativa treinos automáticos entre rodadas simuladas. */
  toggleAutoScrims: (championshipId: string, enabled: boolean) => void;
  /** Limpa o histórico do log de treinos de um campeonato. */
  clearScrimLog: (championshipId: string) => void;
  updateTeam: (championshipId: string, team: Team) => void;
  /** Atualiza o elenco de um time em todos os campeonatos do mesmo jogo (contratação/demissão manual). */
  controlTeamRoster: (
    game: GameId,
    teamName: string,
    nextRoster: Player[],
    opts?: { removePlayerIgnFromOthers?: string },
  ) => void;
  /** Assume o controle exclusivo de um único clube (não permite controlar outro até sair). */
  claimControlledClub: (game: GameId, team: Team, isSerieB?: boolean) => boolean;
  releaseControlledClub: () => void;
  adjustControlledCash: (delta: number, label: string) => void;
  /** Doa dinheiro ($k) do caixa do clube controlado para qualquer clube da Série B. */
  donateToSerieBTeam: (params: {
    targetTeamName: string;
    amountK: number;
    game?: GameId;
    championshipId?: string;
  }) => boolean;
  applyClubDilemmaEffect: (params: {
    championshipId: string;
    teamId: string;
    teamName: string;
    game: GameId;
    cultureDelta: number;
    synergyDelta: number;
    formDelta: number;
    cashDeltaK: number;
    label: string;
  }) => void;
  recordClubRaid: (params: {
    victimTeamName: string;
    playerIgn: string;
    playerOvr: number;
    statement?: string;
    counterTarget?: { playerIgn: string; role: Player["role"]; offerK: number };
  }) => number;
  executePlayerTrade: (params: {
    game: GameId;
    myTeamName: string;
    rivalTeamName: string;
    myPlayerIgn: string;
    rivalPlayerIgn: string;
    /** Positivo = eu pago ao rival; negativo = rival me paga na volta */
    cashPaidByMeK: number;
  }) => boolean;
  respondClubOffer: (offerId: string, accept: boolean) => void;
  /** Conclui uma venda negociada de jogador do clube controlado (proposta recebida ou venda ativa). */
  completePlayerSale: (params: {
    playerIgn: string;
    buyerTeamName: string;
    amountK: number;
    sellOnPct?: number;
    bonusK?: number;
    offerId?: string;
  }) => boolean;
  dismissClubAlert: (alertId: string) => void;
  /** Contrata ou troca o Head Coach de um clube de LoL, sincronizando em todas as ligas. */
  hireClubCoach: (params: {
    teamName: string;
    coach: HeadCoach;
    fromTeamName?: string | null;
    costK?: number;
    game?: GameId;
  }) => boolean;
  assignSlotTeam: (
    championshipId: string,
    phaseId: string,
    matchId: string,
    slot: "A" | "B",
    newTeamId: string,
  ) => void;
  /**
   * Re-sorteia os confrontos da Rodada 1 de uma fase suíça (mantém o mesmo
   * campo de times, descarta resultados da fase). Só age em fases suíças.
   */
  redrawSwiss: (championshipId: string, phaseId: string) => void;
  /** Sorteia novamente os grupos/conferências de uma fase de grupos, regenerando os confrontos. */
  redrawGroups: (championshipId: string, phaseId: string) => void;
  /** Adiciona times à série indicada (1 = A, 2 = B). */
  addTeamsToDivision: (championshipId: string, teams: Team[], division: Division) => void;
  /**
   * Monta a Série B de uma vez: adiciona os times enviados (sem duplicar quem
   * já existe na A ou na B) e, se a Série B ainda não tem fases, cria
   * "Fase de Grupos" + "Playoffs" prontas.
   */
  setupSerieB: (championshipId: string, teams: Team[]) => void;
  /**
   * Apaga TODA a Série B: times, fases, resultados e histórico próprios dela.
   * A Série A não é afetada em nada.
   */
  clearSerieB: (championshipId: string) => void;
  /** Gera o play-in de promoção/rebaixamento (2 últimos de A × 2 finalistas de B). */
  setupPromotion: (championshipId: string) => void;
  /** Registra resultado de um confronto do play-in de promoção. */
  setPromotionResult: (
    championshipId: string,
    matchId: string,
    winnerId: string | null,
    score?: { a: number; b: number },
  ) => void;
  /**
   * Cria o campeonato do próximo split com a promoção/rebaixamento aplicado
   * (vencedores do play-in na Série A, perdedores na B). Retorna o id novo.
   */
  createNextSplit: (championshipId: string) => string | null;
  /**
   * Avança a liga atual para o próximo split/temporada no mesmo campeonato,
   * preservando 100% das fases, formato, histórico e metadados.
   */
  advanceToNextSplit: (championshipId: string) => boolean;
  /** Roda uma janela de transferências GLOBAL independente em todas as ligas locais de um jogo (simuladas ou não). */
  runGlobalTransferWindow: (game: GameId) => number;
  /**
   * Avança campeonato internacional (Worlds, MSI, etc.) para nova edição:
   * arquiva campeão, remove times antigos, puxa os novos classificados das ligas locais
   * e remonta o formato preservando todo o histórico acumulado.
   */
  /**
   * Arquiva o campeão da edição atual, avança a temporada e limpa os times/fases
   * para o usuário puxar os classificados manualmente via UI.
   * Retorna true se bem-sucedido.
   */
  advanceInternationalEdition: (championshipId: string) => boolean;
  /** Puxa o Top 32 do Ranking Global de Clubes para a Copa Global de Clubes (3 Stages Suíços + Playoffs). */
  seedCopaGlobalFromRanking: (championshipId: string) => number;
  /** Puxa os 6 campeões continentais (LCK, LPL, LCP, CBLOL, LCS, LEC) para a Copa Intercontinental. */
  seedIntercontinentalFromChampions: (championshipId: string) => number;
  /** Identifica e puxa automaticamente os piores times do split de cada liga local para a Demacia Cup (seguindo vagas do Hall da Fama). */
  seedDemaciaCupFromWorstTeams: (championshipId: string) => { count: number; summary: string };
  /** Converte o CBLOL para o formato de 2 Conferências (Norte × Sul), encerrando a Série B e o rebaixamento. */
  convertCblolToConferences: (championshipId: string, partnerTeamNames?: string[]) => void;
  /** Encerra o modo de Conferências mantendo todos os times, elencos e partidas intactos. */
  disableConferences: (championshipId: string) => void;
  /** Alterna um clube entre Equipe Parceira (200M/ano · vaga protegida) e Equipe Aberta. */
  togglePartnerTeam: (championshipId: string, teamName: string) => void;
  /** Substitui uma Equipe Aberta (não-parceira) por qualquer clube do mundo (naturalizado brasileiro com mín. 3 BR). */
  /** Expande a LCS para 10 ou 12 times convidando clubes brasileiros fora do CBLOL (legado). */
  inviteBrazilianGuestsToLcs: (
    lcsChampionshipId: string,
    targetTotal?: 10 | 12,
  ) => { added: number; total: number; names: string[] };
  /** Sincroniza o Tier 2 BR oculto (evacua convidados BR da LCS e traz todos os times BR fora do CBLOL). */
  syncBrTier2: (
    cblolChampionshipId: string,
    options?: { forceRefresh?: boolean; evacuateLcs?: boolean },
  ) => { total: number; evacuated: number; currentRound: number; totalRounds: number };
  replaceNonPartnerWithGlobalApplicant: (
    championshipId: string,
    outTeamId: string,
    applicant: {
      name: string;
      tag: string;
      logo?: string;
      color?: string;
      roster?: Team["roster"];
      startingBudgetK?: number;
      startingCulture?: number;
      monthlyRevenueM?: number;
      draftOvrBonus?: number;
    },
  ) => boolean;
  /** Aplica um decreto oficial da Riot Global (regras de import, patch de meta, taxa de luxo ou multa em clube). */
  applyRiotDecree: (
    decree: Omit<RiotDecree, "id" | "createdAt">,
    game: GameId,
    opts?: { showPopup?: boolean },
  ) => void;
  /** Comunicado oficial pendente na tela quando a Riot Global age sozinha. */
  pendingRiotAnnouncement: RiotDecree | null;
  dismissRiotAnnouncement: () => void;
  /** Cerimônia Bola de Ouro atualmente aberta na tela (evento de fim de ano do LoL). */
  activeBallonDorGala: BallonDorEdition | null;
  openBallonDorGala: (edition: BallonDorEdition) => void;
  closeBallonDorGala: () => void;
  triggerBallonDorCeremony: (
    year?: string,
    opts?: { force?: boolean; openModal?: boolean },
  ) => BallonDorEdition | null;
  exportChampionship: (id: string) => string;
  importChampionship: (json: string) => { ok: boolean; error?: string };
  saveChampionToHistory: (
    championshipId: string,
    entry: Omit<ChampionHistoryEntry, "id" | "savedAt">,
    division: Division,
  ) => void;
  resetCareer: (options?: {
    game?: "lol" | "cs2" | "all";
    clearChampionshipHistory?: boolean;
  }) => void;
}

const Ctx = createContext<StoreCtx | null>(null);

/**
 * Migração de elenco: todo time carregado ganha `roster` estruturado — casa
 * com o banco real (lol.fandom.com) pelo nome; se não achar, monta a partir
 * da escalação textual legada. É isso que ativa o sistema de evolução nos
 * campeonatos salvos antes do recurso existir.
 */
function ensureTeamRosters(c: Championship): Championship {
  // Backfill leve e sem custo extra de storage: resgata passagens ainda visíveis
  // em transferHistory e MVPs de partidas antes que transferHistory seja podado.
  const historyByIgn = new Map<string, string[]>();
  const addHist = (ignRaw: string | undefined, clubRaw: string | undefined) => {
    const k = ignRaw?.trim().toLowerCase();
    const club = clubRaw?.trim();
    if (!k || !club) return;
    const arr = historyByIgn.get(k);
    if (arr) {
      if (!arr.includes(club)) arr.push(club);
    } else {
      historyByIgn.set(k, [club]);
    }
  };
  const trList = c.transferHistory ?? [];
  for (let i = trList.length - 1; i >= 0; i--) {
    const tr = trList[i];
    if (tr.fromTeam) addHist(tr.playerIgn, tr.fromTeam);
    if (tr.toTeam) addHist(tr.playerIgn, tr.toTeam);
  }
  const allTeamById = new Map<string, Team>();
  for (const t of [...c.teams, ...(c.serieB?.teams ?? []), ...(c.formerTeams ?? [])]) {
    allTeamById.set(t.id, t);
  }
  for (const p of [...c.phases, ...(c.serieB?.phases ?? [])]) {
    for (const m of p.matches) {
      if (m.mvp?.playerName && m.mvp.teamId) {
        const mvpTeam = allTeamById.get(m.mvp.teamId);
        if (mvpTeam?.name) addHist(m.mvp.playerName, mvpTeam.name);
      }
    }
  }

  const capList = (list?: Player[], teamName?: string): Player[] | undefined => {
    if (!list) return list;
    let changed = false;
    const mapped = list.map((p) => {
      let cur = capPlayerToMaxOvr(p);
      const rescued = historyByIgn.get(cur.ign.trim().toLowerCase());
      if (rescued && rescued.length > 0) {
        const withHist = appendPlayerTeamHistory(cur, ...rescued, teamName);
        if (withHist !== cur) cur = withHist;
      }
      if (cur !== p) changed = true;
      return cur;
    });
    return changed ? mapped : list;
  };
  const usedCoachNames = new Set<string>(
    [...c.teams, ...(c.serieB?.teams ?? [])]
      .map((t) => t.headCoach?.name?.trim().toLowerCase())
      .filter((x): x is string => Boolean(x)),
  );
  const fix = (t: Team): Team => {
    const isLoL = (c.game ?? "lol") === "lol";
    const resolveCoach = (baseTeam: Team): HeadCoach | undefined =>
      isLoL
        ? baseTeam.headCoach
          ? capCoachToMaxOvr(baseTeam.headCoach)
          : ensureTeamCoach(baseTeam, c.region, usedCoachNames)
        : baseTeam.headCoach;
    if (t.manualRoster) {
      const nextR = capList(t.roster, t.name);
      const nextA = capList(t.academyRoster);
      const nextCoach = resolveCoach({ ...t, roster: nextR });
      return {
        ...t,
        game: c.game ?? "lol",
        roster: nextR,
        academyRoster: nextA,
        headCoach: nextCoach,
        coach: isLoL && nextCoach ? nextCoach.name : t.coach,
      };
    }
    if (c.game === "cs2") {
      return { ...t, game: "cs2", roster: capList(t.roster?.length ? t.roster : getCs2TeamRoster(t.name, t.tag) ?? ensureRoster(t), t.name) };
    }
    if (t.roster && t.roster.length > 0 && !isGenericRoster(t.roster, t.name, t.tag)) {
      const nextR = capList(t.roster, t.name);
      const nextA = capList(t.academyRoster);
      const nextCoach = resolveCoach({ ...t, roster: nextR });
      return nextR !== t.roster || nextA !== t.academyRoster || nextCoach !== t.headCoach
        ? { ...t, roster: nextR, academyRoster: nextA, headCoach: nextCoach, coach: nextCoach?.name ?? t.coach }
        : t;
    }
    const derivedR = capList(ensureRoster(t), t.name);
    const nextCoach = resolveCoach({ ...t, roster: derivedR });
    return {
      ...t,
      roster: derivedR,
      academyRoster: capList(t.academyRoster),
      headCoach: nextCoach,
      coach: nextCoach?.name ?? t.coach,
    };
  };
  return {
    ...c,
    teams: c.teams.map(fix),
    formerTeams: c.formerTeams?.map(fix),
    serieB: c.serieB ? { ...c.serieB, teams: c.serieB.teams.map(fix) } : c.serieB,
  };
}

/**
 * Hidrata elencos de times recém-criados ou importados (ex.: via Ranking Global)
 * copiando o elenco REAL atual do mesmo clube nas ligas regionais ativas —
 * evitando que times customizados ou com contratações ganhem jogadores aleatórios fracos.
 */
function hydrateTeamsFromLiveLeagues(
  c: Championship,
  existing: Championship[],
  forceFromDomestic = false,
): { championship: Championship; updatedCount: number } {
  const gameKey = c.game ?? "lol";
  const byName = new Map<string, { team: Team; score: number }>();

  const consider = (team: Team, baseScore: number) => {
    if (!team.name || !team.roster || team.roster.length === 0) return;
    const key = normKey(team.name);
    const isReal = !isGenericRoster(team.roster, team.name, team.tag);
    if (!isReal) return;
    const score = baseScore + (team.manualRoster ? 15 : 0);
    const cur = byName.get(key);
    if (!cur || score > cur.score) {
      byName.set(key, { team, score });
    }
  };

  for (const ch of existing) {
    if (ch.id === c.id || (ch.game ?? "lol") !== gameKey || isWorldCupChamp(ch)) continue;
    const isDomestic = !isInternationalChamp(ch);
    if (forceFromDomestic && !isDomestic) continue;
    const base = isDomestic ? 100 : 20;
    for (const t of ch.teams) consider(t, base + 10);
    for (const t of ch.serieB?.teams ?? []) consider(t, base + 5);
    for (const t of ch.formerTeams ?? []) consider(t, base);
  }

  if (byName.size === 0) return { championship: c, updatedCount: 0 };

  let updatedCount = 0;
  const hydrateTeam = (t: Team): Team => {
    if (!t.name) return t;
    const ref = byName.get(normKey(t.name))?.team;
    if (!ref || !ref.roster || ref.roster.length === 0) return t;
    const hasRealRoster =
      (t.roster?.length ?? 0) > 0 && !isGenericRoster(t.roster, t.name, t.tag);
    if (!forceFromDomestic && (t.manualRoster || hasRealRoster)) {
      return t;
    }
    const sameRoster =
      (t.roster?.length ?? 0) === ref.roster.length &&
      ref.roster.every(
        (p, idx) =>
          t.roster?.[idx]?.ign === p.ign &&
          t.roster?.[idx]?.role === p.role &&
          t.roster?.[idx]?.attrs?.mechanics === p.attrs.mechanics &&
          t.roster?.[idx]?.attrs?.gameIq === p.attrs.gameIq,
      );
    if (sameRoster) return t;
    updatedCount++;
    return {
      ...t,
      roster: ref.roster.map((p) => ({
        ...p,
        attrs: { ...p.attrs },
      })),
      manualRoster: ref.manualRoster ?? t.manualRoster,
      coach: ref.coach ?? t.coach,
      color: t.color || ref.color,
      logo: t.logo || ref.logo,
      region: t.region || ref.region,
    };
  };

  const nextTeams = c.teams.map(hydrateTeam);
  const nextSerieB = c.serieB
    ? { ...c.serieB, teams: c.serieB.teams.map(hydrateTeam) }
    : c.serieB;

  if (updatedCount === 0) return { championship: c, updatedCount: 0 };
  return {
    championship: {
      ...c,
      teams: nextTeams,
      serieB: nextSerieB,
    },
    updatedCount,
  };
}

/**
 * Serialização ENXUTA (só no caminho de save — o estado em memória nunca é
 * tocado): poda elencos idênticos ao que a derivação produziria. O load()
 * já regenera via ensureTeamRosters, então nada se perde e a cota do
 * navegador respira: ~1KB × time × campeonato.
 */
function prunePhaseForStorage(p: Phase): Phase {
  return {
    ...p,
    matches: p.matches.map((m) => {
      if (!m.formEffect?.playerDeltas) return m;
      const { playerDeltas: _drop, ...restEffect } = m.formEffect;
      return { ...m, formEffect: restEffect };
    }),
  };
}

function storableChampionship(c: Championship): Championship {
  const cleanLogo = (teamName: string, logo?: string) => {
    if (logo && logo.startsWith("data:") && logo.length > 4000) {
      return getOfficialLogo(teamName, c.game ?? "lol") ?? logo;
    }
    return logo;
  };
  const isIntlOrCs2 = isInternationalChamp(c) || (c.game ?? "lol") !== "lol";
  const stripForStore = (t: Team): Team => {
    const base = stripDerivedRoster(t);
    if (isIntlOrCs2 && base.academyRoster) {
      const { academyRoster: _dropAcad, ...rest } = base;
      return rest;
    }
    return base;
  };
  const out: Championship = {
    ...c,
    teams: c.teams.map(stripForStore),
    phases: c.phases.map(prunePhaseForStorage),
    momentumLog: c.momentumLog ? c.momentumLog.slice(0, 30) : undefined,
    scrimLog: c.scrimLog ? c.scrimLog.slice(0, 60) : undefined,
    transferHistory: c.transferHistory ? c.transferHistory.slice(0, 35) : undefined,
    retiredPlayers: c.retiredPlayers ? c.retiredPlayers.slice(0, 400) : undefined,
    brTier2:
      !isIntlOrCs2 && c.brTier2
        ? {
            ...c.brTier2,
            recentMatches: c.brTier2.recentMatches.slice(0, 40),
          }
        : undefined,
    history: c.history?.map((h) => ({ ...h, teamLogo: cleanLogo(h.teamName, h.teamLogo) })),
  };
  if (c.formerTeams && c.formerTeams.length > 0) {
    const refIds = new Set<string>();
    for (const p of [...c.phases, ...(c.serieB?.phases ?? [])]) {
      for (const m of p.matches) {
        if (m.teamAId) refIds.add(m.teamAId);
        if (m.teamBId) refIds.add(m.teamBId);
      }
    }
    const keptFormer = c.formerTeams
      .filter((t) => refIds.has(t.id))
      .slice(-20)
      .map((t) => {
        const { roster: _dropRoster, academyRoster: _dropAcad, ...light } = t;
        return { ...light, logo: cleanLogo(t.name, t.logo) };
      });
    out.formerTeams = keptFormer.length > 0 ? keptFormer : undefined;
  }
  if (c.serieB) {
    out.serieB = {
      ...c.serieB,
      teams: c.serieB.teams.map(stripForStore),
      phases: c.serieB.phases.map(prunePhaseForStorage),
      history: c.serieB.history?.map((h) => ({ ...h, teamLogo: cleanLogo(h.teamName, h.teamLogo) })),
    };
  }
  return out;
}

const storableList = (list: Championship[]): Championship[] => list.map(storableChampionship);

/** Mensagem padrão do erro de cota, com medição real do uso. */
function quotaMessage(detail: string): string {
  const usage = getStorageUsage();
  return (
    `Não foi possível salvar os dados do navegador (armazenamento cheio: ` +
    `${usage.usedKB} de ~${usage.limitKB} KB). A cópia local não foi atualizada. ` +
    `Confira a confirmação de salvamento na nuvem antes de fechar a página; ` +
    `se estiver desconectado, exporte um backup. Detalhe: ${detail}`
  );
}

/** Aplica uma transformação de elenco nos times vivos (Série A + Série B). */
function mapLiveRosters(
  c: Championship,
  fn: (roster: Team["roster"]) => Team["roster"],
): Championship {
  return {
    ...c,
    teams: c.teams.map((t) => ({ ...t, roster: fn(t.roster) })),
    serieB: c.serieB
      ? { ...c.serieB, teams: c.serieB.teams.map((t) => ({ ...t, roster: fn(t.roster) })) }
      : c.serieB,
  };
}

/**
 * Reverte os efeitos de TODAS as partidas de uma fase: a evolução dos
 * jogadores (deltas de clutch no elenco) e a forma/momentum gerada por elas.
 *
 * Usado pelo reset de UMA fase e pelo reset do campeonato inteiro — os dois
 * precisam devolver o estado ao que era ANTES das partidas. Sem isso a
 * evolução ficava órfã no elenco (+1 de clutch que nunca maisvoltava) e o
 * momentum acumulava em cima de um resultado que já não existia.
 */
function revertPhaseEffects(
  c: Championship,
  phase: Phase,
  momentum: Record<string, MomentumState>,
  log: MomentumEvent[],
): {
  championship: Championship;
  momentum: Record<string, MomentumState>;
  log: MomentumEvent[];
} {
  const updated = c;
  let currentMomentum = momentum;
  let currentLog = log;
  for (const m of phase.matches) {
    if (!m.formEffect) continue;
    // NUNCA reverte playerDeltas: toda evolução conquistada pelos jogadores é permanente!
    const reverted = revertMatchEffects({
      momentum: currentMomentum,
      log: currentLog,
      formEffect: m.formEffect,
      match: { ...m, winnerId: null },
    });
    currentMomentum = reverted.momentum;
    currentLog = reverted.log;
  }
  return { championship: updated, momentum: currentMomentum, log: currentLog };
}

/**
 * Propaga a evolução de elencos, sinergia e cultura dos times de `source`
 * para todos os outros campeonatos do mesmo jogo (assim o que o time evolui
 * no MSI/Worlds fica salvo na liga local e vice-versa!).
 */
function isWorldCupChamp(c: Championship): boolean {
  return (
    /copa do mundo|world cup|seleções|selecoes/i.test(c.name ?? "") ||
    c.logo === "/logos/world-cup-lol.jpg"
  );
}

function clampAttr0100(v: number): number {
  return Math.max(0, Math.min(100, Math.round(v)));
}

function applyWorldCupFinalClubBonus(
  list: Championship[],
  worldCupChamp: Championship,
  championNation: Team,
  runnerUpNation?: Team,
): Championship[] {
  const champStarterKeys = new Set(
    (championNation.roster ?? [])
      .filter((p) => !p.sub)
      .map((p) => `${normKey(p.ign)}|${p.role}`),
  );
  const runnerStarterKeys = new Set(
    (runnerUpNation?.roster ?? [])
      .filter((p) => !p.sub)
      .map((p) => `${normKey(p.ign)}|${p.role}`),
  );

  const boostPlayer = (p: Player): Player => {
    const key = `${normKey(p.ign)}|${p.role}`;
    if (champStarterKeys.has(key)) {
      return {
        ...p,
        attrs: {
          ...p.attrs,
          mechanics: clampPlayerAttr(p.attrs.mechanics + 1),
          clutch: clampPlayerAttr(p.attrs.clutch + 2),
          mentality: clampPlayerAttr((p.attrs.mentality ?? 65) + 1),
          intlExperience: clampPlayerAttr((p.attrs.intlExperience ?? 50) + 2),
        },
      };
    }
    if (runnerStarterKeys.has(key)) {
      return {
        ...p,
        attrs: {
          ...p.attrs,
          clutch: clampPlayerAttr(p.attrs.clutch + 1),
          intlExperience: clampPlayerAttr((p.attrs.intlExperience ?? 50) + 1),
        },
      };
    }
    return p;
  };

  const patchClub = (t: Team): Team => {
    const roster = t.roster ?? [];
    let champCount = 0;
    let runnerCount = 0;
    const nextRoster = roster.map((p) => {
      const key = `${normKey(p.ign)}|${p.role}`;
      if (champStarterKeys.has(key)) champCount += 1;
      else if (runnerStarterKeys.has(key)) runnerCount += 1;
      return boostPlayer(p);
    });
    if (champCount === 0 && runnerCount === 0) return t;
    const currentBudget = t.budget ?? 1000;
    const budgetBonus = champCount * 250 + runnerCount * 120;
    const cultureBonus = champCount * 4 + runnerCount * 2;
    return {
      ...t,
      roster: nextRoster,
      budget: currentBudget + budgetBonus,
      culture: clampAttr0100((t.culture ?? 50) + cultureBonus),
    };
  };

  return list.map((c) => {
    if (c.id === worldCupChamp.id || (c.game ?? "lol") !== (worldCupChamp.game ?? "lol")) return c;
    if (isWorldCupChamp(c)) return c;
    return {
      ...c,
      teams: c.teams.map(patchClub),
      serieB: c.serieB ? { ...c.serieB, teams: c.serieB.teams.map(patchClub) } : undefined,
    };
  });
}

function syncTeamRostersAcrossChampionships(
  list: Championship[],
  source: Championship,
): Championship[] {
  const game = source.game ?? "lol";

  // Em torneios internacionais ou Copa do Mundo, os elencos são snapshots travados:
  // sincroniza apenas a evolução de atributos (mechanics, clutch, intlExperience, etc.)
  // de volta para o clube atual do jogador — NUNCA sobrescreve quem joga em qual time!
  if (isWorldCupChamp(source) || isInternationalChamp(source)) {
    const playerByKey = new Map<string, Player>();
    for (const t of source.teams) {
      for (const p of t.roster ?? []) {
        playerByKey.set(`${normKey(p.ign)}|${p.role}`, p);
      }
    }
    if (playerByKey.size === 0) return list;

    const patchClubRoster = (t: Team): Team => {
      if (!t.roster || t.roster.length === 0) return t;
      let changed = false;
      const nextRoster = t.roster.map((p) => {
        const ref = playerByKey.get(`${normKey(p.ign)}|${p.role}`);
        if (!ref) return p;
        changed = true;
        const mergedHist = mergePlayerTeamHistory(p.teamHistory, ref.teamHistory);
        return {
          ...p,
          attrs: ref.attrs,
          ...(mergedHist ? { teamHistory: mergedHist } : {}),
        };
      });
      return changed ? { ...t, roster: nextRoster } : t;
    };

    return list.map((c) => {
      if (c.id === source.id || (c.game ?? "lol") !== game || isWorldCupChamp(c) || isInternationalChamp(c)) {
        return c;
      }
      return {
        ...c,
        teams: c.teams.map(patchClubRoster),
        serieB: c.serieB ? { ...c.serieB, teams: c.serieB.teams.map(patchClubRoster) } : undefined,
      };
    });
  }

  const byName = new Map<string, Team>();
  for (const t of [...source.teams, ...(source.serieB?.teams ?? [])]) {
    if (t.name && t.roster && t.roster.length > 0) {
      byName.set(normKey(t.name), t);
    }
  }
  if (byName.size === 0) return list;

  const patchTeam = (t: Team): Team => {
    const ref = t.name ? byName.get(normKey(t.name)) : undefined;
    if (!ref || !ref.roster) return t;
    const oldHistoryByIgn = new Map<string, string[] | undefined>();
    for (const oldP of t.roster ?? []) {
      if (oldP.teamHistory && oldP.teamHistory.length > 0) {
        oldHistoryByIgn.set(normKey(oldP.ign), oldP.teamHistory);
      }
    }
    const mergedRoster =
      oldHistoryByIgn.size > 0
        ? ref.roster.map((p) => {
            const oldHist = oldHistoryByIgn.get(normKey(p.ign));
            if (!oldHist) return p;
            const merged = mergePlayerTeamHistory(oldHist, p.teamHistory);
            return merged ? { ...p, teamHistory: merged } : p;
          })
        : ref.roster;
    return {
      ...t,
      roster: mergedRoster,
      academyRoster: ref.academyRoster ?? t.academyRoster,
      headCoach: ref.headCoach ?? t.headCoach,
      coach: ref.headCoach?.name ?? ref.coach ?? t.coach,
      synergy: ref.synergy ?? t.synergy,
      culture: ref.culture ?? t.culture,
    };
  };

  return list.map((c) => {
    if (c.id === source.id || (c.game ?? "lol") !== game || isInternationalChamp(c)) return c;
    const touchesA = c.teams.some((t) => t.name && byName.has(normKey(t.name)));
    const touchesB = c.serieB?.teams.some((t) => t.name && byName.has(normKey(t.name))) ?? false;
    if (!touchesA && !touchesB) return c;
    return deduplicateChampionshipRosters({
      ...c,
      teams: touchesA ? c.teams.map(patchTeam) : c.teams,
      serieB:
        touchesB && c.serieB
          ? { ...c.serieB, teams: c.serieB.teams.map(patchTeam) }
          : c.serieB,
    });
  });
}

/**
 * Garante que nenhum jogador (mesmo IGN) apareça duplicado em dois times
 * diferentes dentro do mesmo campeonato (Série A + Série B).
 */
export function deduplicateChampionshipRosters(c: Championship): Championship {
  const allTeams = [...c.teams, ...(c.serieB?.teams ?? [])];
  if (allTeams.length < 2) return c;

  // Mapeia o destino mais recente no transferHistory (se o jogador se transferiu, o novo time tem prioridade)
  const latestDestByIgn = new Map<string, string>();
  for (const item of c.transferHistory ?? []) {
    const key = normKey(item.playerIgn);
    if (key && item.toTeam && !latestDestByIgn.has(key)) {
      latestDestByIgn.set(key, normKey(item.toTeam));
    }
  }

  // Descobre quem fica com cada IGN duplicado
  const ownerByIgn = new Map<string, string>();
  const usedIgns = new Set<string>();
  const ignCounts = new Map<string, number>();

  for (const t of allTeams) {
    for (const p of t.roster ?? []) {
      const k = normKey(p.ign);
      usedIgns.add(k);
      ignCounts.set(k, (ignCounts.get(k) ?? 0) + 1);
    }
  }

  const hasDuplicates = Array.from(ignCounts.values()).some((n) => n > 1);
  if (!hasDuplicates) return c;

  for (const [k, count] of ignCounts.entries()) {
    if (count <= 1) continue;
    const preferredTeamName = latestDestByIgn.get(k);
    let chosenTeamId: string | null = null;
    if (preferredTeamName) {
      const match = allTeams.find(
        (t) =>
          normKey(t.name) === preferredTeamName &&
          (t.roster ?? []).some((p) => normKey(p.ign) === k),
      );
      if (match) chosenTeamId = match.id;
    }
    if (!chosenTeamId) {
      // Prefere o time onde ele é titular; senão, o primeiro time encontrado
      const starterTeam = allTeams.find((t) =>
        (t.roster ?? []).some((p) => normKey(p.ign) === k && !p.sub),
      );
      const anyTeam = allTeams.find((t) =>
        (t.roster ?? []).some((p) => normKey(p.ign) === k),
      );
      chosenTeamId = starterTeam?.id ?? anyTeam?.id ?? null;
    }
    if (chosenTeamId) ownerByIgn.set(k, chosenTeamId);
  }

  const fixTeam = (t: Team): Team => {
    if (!t.roster || t.roster.length === 0) return t;
    const seenInTeam = new Set<string>();
    const kept: Player[] = [];
    const removedStarterRoles: { role: Player["role"]; country?: string }[] = [];

    for (const p of t.roster) {
      const k = normKey(p.ign);
      const ownerId = ownerByIgn.get(k);
      if (seenInTeam.has(k) || (ownerId && ownerId !== t.id)) {
        if (!p.sub) removedStarterRoles.push({ role: p.role, country: p.country });
        continue;
      }
      seenInTeam.add(k);
      kept.push(p);
    }

    if (removedStarterRoles.length === 0 && kept.length === t.roster.length) return t;

    for (const missing of removedStarterRoles) {
      const hasStarter = kept.some((p) => !p.sub && p.role === missing.role);
      if (!hasStarter) {
        const subIdx = kept.findIndex((p) => p.sub && p.role === missing.role);
        if (subIdx >= 0) {
          kept[subIdx] = { ...kept[subIdx], sub: false };
        } else {
          kept.push(
            generateAcademyRookie({
              role: missing.role,
              region: t.region || c.region,
              fallbackCountry: missing.country,
              seedKey: `dedup:${c.id}:${t.id}:${missing.role}`,
              usedIgns,
            }),
          );
        }
      }
    }

    return { ...t, roster: kept };
  };

  return {
    ...c,
    teams: c.teams.map(fixTeam),
    serieB: c.serieB ? { ...c.serieB, teams: c.serieB.teams.map(fixTeam) } : undefined,
  };
}

const ALL_STARTER_ROLES: Player["role"][] = ["top", "jungle", "mid", "adc", "support"];

/**
 * Garante que um time nunca fique com menos de 5 titulares (1 por rota).
 * Promove reserva da posição quando existir ou sobe talento da base regional.
 */
function fillMissingStarterRoles(
  t: Team,
  champRegion: string | undefined,
  usedIgns: Set<string>,
  seedPrefix: string,
): Team {
  const base = t.roster && t.roster.length > 0 ? t.roster : (ensureRoster(t) ?? []);
  const next = [...base];
  let changed = !t.roster || t.roster.length === 0;

  for (const role of ALL_STARTER_ROLES) {
    const hasStarter = next.some((p) => !p.sub && p.role === role);
    if (hasStarter) continue;

    const subIdx = next.findIndex((p) => p.sub && p.role === role);
    if (subIdx >= 0) {
      next[subIdx] = { ...next[subIdx], sub: false };
      changed = true;
      continue;
    }

    const rookie = generateAcademyRookie({
      role,
      region: t.region || champRegion,
      seedKey: `${seedPrefix}:${t.id}:${role}`,
      usedIgns,
    });
    usedIgns.add(normKey(rookie.ign));
    next.push(
      appendPlayerTeamHistory({ ...rookie, sub: false }, `Academy · ${t.name}`, t.name),
    );
    changed = true;
  }

  if (!changed) return t;
  return {
    ...t,
    roster: next,
    manualRoster: true,
    players: next.filter((p) => !p.sub).map((p) => p.ign),
  };
}

/**
 * Garante que nenhum time da IA em um campeonato jogue incompleto (com 3 ou 4 jogadores).
 */
export function ensureCompleteChampionshipRosters(
  c: Championship,
  controlledClubName?: string,
): Championship {
  const skipKey = controlledClubName ? normKey(controlledClubName) : "";
  const allTeams = [...c.teams, ...(c.serieB?.teams ?? [])];
  const usedIgns = new Set<string>();
  for (const t of allTeams) {
    for (const p of t.roster ?? []) usedIgns.add(normKey(p.ign));
  }

  let anyChanged = false;
  const fix = (t: Team): Team => {
    if (skipKey && normKey(t.name) === skipKey) return t;
    const fixed = fillMissingStarterRoles(t, c.region, usedIgns, `fill:${c.id}`);
    if (fixed !== t) anyChanged = true;
    return fixed;
  };

  const teams = c.teams.map(fix);
  const serieBTeams = c.serieB ? c.serieB.teams.map(fix) : undefined;
  if (!anyChanged) return c;

  return {
    ...c,
    teams,
    serieB: c.serieB && serieBTeams ? { ...c.serieB, teams: serieBTeams } : c.serieB,
  };
}

function isBrokenCs2LogoUrl(url?: string): boolean {
  return !url || url.includes("wsrv.nl/?url=liquipedia.net");
}

function patchTeamLogo(t: Team, game?: "lol" | "cs2"): Team {
  const effectiveGame = game ?? t.game ?? "lol";
  if (effectiveGame === "cs2") {
    const needsGame = t.game !== "cs2";
    const needsLogo = isBrokenCs2LogoUrl(t.logo);
    const official = needsLogo ? getCs2OfficialLogo(t.name, t.tag) : undefined;
    if (!needsGame && !official) return t;
    return {
      ...t,
      game: "cs2",
      ...(official ? { logo: official } : {}),
    };
  }
  if (t.logo) return t;
  const official = getOfficialLogo(t.name, t.tag);
  return official ? { ...t, logo: official } : t;
}

function patchChampionshipLogo(c: Championship): Championship {
  if ((c.game ?? "lol") === "cs2") {
    if (c.logo && !isBrokenCs2LogoUrl(c.logo)) return c;
    const cs2Logo = getCs2TournamentLogo(c.name);
    return cs2Logo ? { ...c, logo: cs2Logo } : c;
  }
  const detected = detectLeaguePreset(c.name);
  // Atualiza automaticamente saves antigos que ainda apontavam para a logo antiga da CBLOL ou do Major/Demacia Cup
  if (
    detected?.id === "CBLOL" &&
    (!c.logo || c.logo.includes("CBLOL_2021_Logo"))
  ) {
    return { ...c, logo: detected.logo };
  }
  if (
    (detected?.id === "Major" ||
      detected?.id === "DemaciaCup" ||
      detected?.id === "FirstStand" ||
      detected?.id === "Intercontinental") &&
    c.logo !== detected.logo
  ) {
    return { ...c, logo: detected.logo };
  }
  if (c.logo) return c;
  return detected ? { ...c, logo: detected.logo } : c;
}

function ensureTeamLogos(c: Championship): Championship {
  const game = (c.game ?? "lol") as "lol" | "cs2";
  const withChampLogo = patchChampionshipLogo(c);
  const patch = (t: Team) => patchTeamLogo(t, game);
  return {
    ...withChampLogo,
    teams: withChampLogo.teams.map(patch),
    formerTeams: withChampLogo.formerTeams?.map(patch),
    serieB: withChampLogo.serieB
      ? { ...withChampLogo.serieB, teams: withChampLogo.serieB.teams.map(patch) }
      : withChampLogo.serieB,
  };
}

/**
 * Higieniza saves antigos que tinham jogadores fictícios clonados entre várias ligas
 * (ex.: "Aegis" Support KR 86 OVR aparecendo em SK Gaming, LCS, LCK, etc., ou Zephyr/Predator).
 * Restaura o titular real da equipe para aquela rota e corrige os MVPs de partidas passadas.
 */
function sanitizeLegacyClonedRosters(list: Championship[]): Championship[] {
  const globalSeenInDomestic = new Set<string>();
  const retiredIgns = collectRetiredIgns(list, "lol");

  return list.map((c) => {
    if ((c.game ?? "lol") !== "lol") return c;
    const isIntl = isInternationalChamp(c);
    const replacedByTeamAndOldIgn = new Map<string, string>();
    const replacedByTeamAndRole = new Map<string, string>();

    const cleanTeam = (t: Team): Team => {
      if (!t.roster || t.roster.length === 0) return t;
      const authenticRoster = ensureRoster({ ...t, roster: undefined, players: undefined }) ?? [];
      let changed = false;
      const usedInTeam = new Set(
        t.roster
          .filter((p) => !isLegacyClonedPlayer(p, t.name))
          .map((p) => p.ign.trim().toLowerCase()),
      );

      const nextRoster = t.roster.map((p) => {
        const key = p.ign.trim().toLowerCase();
        const isClonedFictional = isLegacyClonedPlayer(p, t.name);
        const isDuplicateAcrossLeagues = !isIntl && !p.sub && globalSeenInDomestic.has(key);

        if (!isClonedFictional && !isDuplicateAcrossLeagues) {
          if (!isIntl && !p.sub) globalSeenInDomestic.add(key);
          usedInTeam.add(key);
          return p;
        }

        changed = true;
        // 1. Tenta restaurar o titular real do time naquela rota (do banco real-rosters.ts)
        const authenticCandidate = authenticRoster.find(
          (ap) =>
            ap.role === p.role &&
            !usedInTeam.has(ap.ign.trim().toLowerCase()) &&
            !retiredIgns.has(ap.ign.trim().toLowerCase()) &&
            (isIntl || !globalSeenInDomestic.has(ap.ign.trim().toLowerCase())) &&
            !isLegacyClonedPlayer(ap, t.name),
        );

        let replacement = authenticCandidate;
        if (!replacement) {
          // 2. Fallback: escolhe um pro player real único do pool global
          const fa = GLOBAL_FREE_AGENT_POOL.find(
            (cand) =>
              cand.role === p.role &&
              !usedInTeam.has(cand.ign.trim().toLowerCase()) &&
              !retiredIgns.has(cand.ign.trim().toLowerCase()) &&
              !globalSeenInDomestic.has(cand.ign.trim().toLowerCase()),
          );
          if (fa) {
            replacement = {
              ...p,
              id: uid(),
              ign: fa.ign,
              country: fa.country,
              attrs: { ...fa.attrs },
              pot: fa.pot,
              age: fa.age,
            };
          }
        }

        if (!replacement) return p;

        const newKey = replacement.ign.trim().toLowerCase();
        usedInTeam.add(newKey);
        if (!isIntl && !p.sub) globalSeenInDomestic.add(newKey);
        replacedByTeamAndOldIgn.set(`${t.id}:${key}`, replacement.ign);
        replacedByTeamAndRole.set(`${t.id}:${p.role}`, replacement.ign);
        return {
          ...replacement,
          sub: p.sub,
        };
      });

      return changed ? { ...t, roster: nextRoster } : t;
    };

    const nextTeams = c.teams.map(cleanTeam);
    const nextSerieBTeams = c.serieB?.teams.map(cleanTeam);

    const fixPhases = (phases: Phase[]): Phase[] =>
      phases.map((ph) => ({
        ...ph,
        matches: ph.matches.map((m) => {
          if (!m.mvp) return m;
          const mvpIgnKey = m.mvp.playerName.trim().toLowerCase();
          const directReplacement = replacedByTeamAndOldIgn.get(`${m.mvp.teamId}:${mvpIgnKey}`);
          const isFakeMvp =
            LEGACY_FICTIONAL_FREE_AGENTS.has(mvpIgnKey) ||
            (mvpIgnKey === "aegis" && m.mvp.role === "support");
          const roleReplacement = isFakeMvp
            ? replacedByTeamAndRole.get(`${m.mvp.teamId}:${m.mvp.role}`)
            : undefined;
          const finalName = directReplacement ?? roleReplacement;
          if (!finalName) return m;
          return {
            ...m,
            mvp: {
              ...m.mvp,
              playerName: finalName,
            },
          };
        }),
      }));

    const nextTransferHistory = c.transferHistory?.filter((item) => {
      const k = (item.playerName ?? item.playerIgn).trim().toLowerCase();
      if (LEGACY_FICTIONAL_FREE_AGENTS.has(k)) return false;
      if (k === "aegis" && item.role === "support") return false;
      return true;
    });

    return {
      ...c,
      teams: nextTeams,
      phases: fixPhases(c.phases),
      transferHistory: nextTransferHistory,
      serieB: c.serieB
        ? {
            ...c.serieB,
            teams: nextSerieBTeams ?? c.serieB.teams,
            phases: fixPhases(c.serieB.phases),
          }
        : c.serieB,
    };
  });
}

function normalizeHistorySplitKey(label: string): string {
  return label
    .replace(/\s*\(Série B\)\s*$/i, "")
    .replace(/[·\-_/]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function deduplicateHistoryList(
  entries: Championship["history"],
): Championship["history"] {
  if (!entries || entries.length <= 1) return entries;
  const seen = new Set<string>();
  const out: NonNullable<Championship["history"]> = [];
  for (const e of entries) {
    const splitKey = normalizeHistorySplitKey(e.splitLabel || "");
    const teamKey = e.teamName.trim().toLowerCase();
    const composite = `${teamKey}:::${splitKey}`;
    // Evita duplicar exatamente o mesmo time no mesmo split
    if (seen.has(composite)) {
      continue;
    }
    seen.add(composite);
    out.push(e);
  }
  return out;
}

function load(): Championship[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const migrated = parsed.map((rawChamp) => {
      const c = rawChamp as Championship;
      try {
        const base = ensureInternationalHost(
          ensureTeamLogos(ensureTeamRosters(migrateChampionship({ ...c, game: c.game ?? "lol" }))),
        );
        const isCopaGlobal = isCopaGlobalChampName(base.name);
        const migratedName =
          isCopaGlobal && /copa global de clubes/i.test(base.name)
            ? base.name.replace(/copa global de clubes/i, "Rift Masters")
            : base.name;
        const migratedPhases =
          isCopaGlobal &&
          base.teams.length === 0 &&
          base.phases.some((p) => p.kind === "groups")
            ? buildCopaGlobalClubCupPhases([])
            : base.phases;
        const cleanHistory = stripAutoPlaceholderHistoryEntries(deduplicateHistoryList(base.history));
        const cleanSerieBHistory = base.serieB
          ? stripAutoPlaceholderHistoryEntries(deduplicateHistoryList(base.serieB.history))
          : undefined;
        return migrateSimulatorChampionshipSave({
          ...base,
          name: migratedName,
          season: sanitizeChampionshipSeason(base.season, cleanHistory),
          phases: migratedPhases,
          history: cleanHistory,
          serieB: base.serieB
            ? { ...base.serieB, history: cleanSerieBHistory ?? [] }
            : base.serieB,
        });
      } catch {
        return { ...c, game: c.game ?? "lol" };
      }
    });
    try {
      const savedCareer = loadCareer();
      const controlledName = savedCareer.controlledClub?.teamName;
      return deduplicateChampionshipCoaches(
        sanitizeLegacyClonedRosters(migrated)
          .map(deduplicateChampionshipRosters)
          .map((c) => ensureCompleteChampionshipRosters(c, controlledName)),
      );
    } catch {
      return migrated;
    }
  } catch {
    return [];
  }
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [championships, setChampionships] = useState<Championship[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);
  // Ranking de carreira: créditos PERMANENTES (nunca recalculados).
  const [career, setCareer] = useState<CareerLedger>(() => emptyLedger());
  const championshipsRef = useRef<Championship[]>([]);
  const careerRef = useRef<CareerLedger>(career);
  const triggerRiotRef = useRef<
    (triggerReason: string, game: GameId, opts?: { force?: boolean }) => void
  >(() => {});
  /** Recuperação automática de cota: só tenta comprimir 1x por episódio. */
  const storageRecoveryRef = useRef(false);
  const careerRecoveryRef = useRef(false);
  const [activeBallonDorGala, setActiveBallonDorGala] = useState<BallonDorEdition | null>(null);
  const ballonDorTimerRef = useRef<number | null>(null);
  const scheduleYearEndBallonDorRef = useRef<(year: string) => void>(() => {});
  useEffect(() => {
    championshipsRef.current = championships;
  }, [championships]);
  useEffect(() => {
    careerRef.current = career;
  }, [career]);
  useEffect(() => {
    return () => {
      if (ballonDorTimerRef.current != null) {
        window.clearTimeout(ballonDorTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    installSaveStorage();
    const initial = load();
    let next = initial;
    try {
      if (!window.localStorage.getItem(CS2_SEED_FLAG)) {
        const existingCs2 = initial.filter((c) => c.game === "cs2");
        const hasPlayedCs2 = existingCs2.some((c) =>
          c.phases.some((p) => p.matches.some((m) => !!m.winnerId)),
        );
        if (existingCs2.length === 0 || !hasPlayedCs2) {
          const nonCs2 = initial.filter((c) => c.game !== "cs2");
          next = [...nonCs2, ...buildCs2SeedChampionships()];
        } else {
          next = initial.map((c) => (c.game === "cs2" ? ensureTeamRosters(c) : c));
        }
        window.localStorage.setItem(CS2_SEED_FLAG, "1");
      }
    } catch {
      /* ignore */
    }
    try {
      const hasAnyLolIntl = next.some(
        (c) => (c.game ?? "lol") === "lol" && isInternationalChamp(c),
      );
      // Limpa eventuais títulos pré-2026 da vida real que foram injetados na versão anterior
      const cleanSeedDates = (iso?: string) =>
        !!iso && /^20(1[1-9]|2[0-5])-.*T12:00:00\.000Z$/.test(iso);
      next = next.map((c) => {
        if ((c.game ?? "lol") !== "lol" || !isInternationalChamp(c)) return c;
        const filteredHist = (c.history ?? []).filter((h) => !cleanSeedDates(h.savedAt));
        return filteredHist.length !== (c.history ?? []).length
          ? { ...c, history: filteredHist }
          : c;
      });
      if (!window.localStorage.getItem(LOL_INTL_SEED_FLAG) || !hasAnyLolIntl) {
        next = ensureDefaultLoLInternationalChampionships(next, careerRef.current);
        window.localStorage.setItem(LOL_INTL_SEED_FLAG, "1");
      } else {
        next = ensureDefaultLoLInternationalChampionships(next, careerRef.current);
      }

      // Melhoria #8: Primeira experiência guiada — em armazenamento limpo, entrega o CBLOL pronto para jogar
      // sem nunca sobrescrever saves existentes, manualRoster ou dados de CS2.
      if (!window.localStorage.getItem(LOL_STARTER_SEED_FLAG)) {
        const flags = readSimulatorGameplayFlags();
        const seeded = ensureStarterLoLChampionship(next, flags.guidedOnboarding);
        if (seeded.added) {
          next = seeded.championships;
        }
        window.localStorage.setItem(LOL_STARTER_SEED_FLAG, "1");
      }

      // Mapa auxiliar nome do time -> região canônica (para enriquecer times customizados na Intercontinental)
      const localTeamRegionByName = new Map<string, string>();
      for (const lc of next) {
        if ((lc.game ?? "lol") !== "lol" || isInternationalChamp(lc)) continue;
        const leagueReg = normalizeRegion(lc.region || lc.name, "lol");
        if (!leagueReg) continue;
        for (const t of [...lc.teams, ...(lc.serieB?.teams ?? [])]) {
          const k = t.name.trim().toLowerCase();
          if (!localTeamRegionByName.has(k)) localTeamRegionByName.set(k, leagueReg);
        }
      }

      // Auto-correção para Rift Masters se todos os 32 times caíram no Stage 1 sem jogos disputados
      // + Auto-aplicação de play-ins de promoção/rebaixamento já concluídos
      // + Garante receita fixa ajustada (200M/ano ≈ 17M/mês Série A/Parceira · 5M paraquedas · 2M Série B)
      next = next.map((c) => {
        let updated = c;
        if (updated.franchise?.enabled) {
          updated = { ...updated, franchise: undefined };
        }
        // Auto-cura partidas em aberto presas em IDs de ex-times (ex: após reset antigo + troca de vaga)
        updated = healOrphanedPhaseMatches(updated);
        // Auto-atualiza edições vazias/quebradas da Copa Intercontinental para os 3 Playoffs Continentais + Mundial 6 Times
        // (respeitando todos os times puxados por continente) e auto-cura Semifinais do Mundial!
        if (isIntercontinentalChampName(updated.name)) {
          const enrichedTeams = updated.teams.map((t) => {
            if (classifyIntercontinentalContinent(t) !== "other") {
              const canon = resolveIntercontinentalRegion(t);
              return canon && canon !== t.region ? { ...t, region: canon } : t;
            }
            const inferredFromLeague = localTeamRegionByName.get(t.name.trim().toLowerCase());
            return inferredFromLeague ? { ...t, region: inferredFromLeague } : t;
          });
          const hasAnyPlayed = updated.phases.some((p) => p.matches.some((m) => !!m.winnerId));
          if (!hasAnyPlayed && enrichedTeams.length >= 2) {
            const byId = new Map(enrichedTeams.map((t) => [t.id, t]));
            const expectedContinents = ["americas", "asia", "europe"] as const;
            const placedIds = new Set<string>();
            let hasMismatch = updated.phases.length < 4;
            if (!hasMismatch) {
              for (let pi = 0; pi < 3; pi++) {
                const ph = updated.phases[pi];
                const phIds = new Set<string>();
                for (const m of ph.matches) {
                  if (m.teamAId) phIds.add(m.teamAId);
                  if (m.teamBId) phIds.add(m.teamBId);
                }
                for (const tid of phIds) {
                  placedIds.add(tid);
                  const teamObj = byId.get(tid);
                  const cont = teamObj ? classifyIntercontinentalContinent(teamObj) : "other";
                  if (cont !== "other" && cont !== expectedContinents[pi]) {
                    hasMismatch = true;
                  }
                }
              }
              if (placedIds.size !== enrichedTeams.length) {
                hasMismatch = true;
              }
            }
            if (hasMismatch) {
              updated = {
                ...updated,
                teams: enrichedTeams,
                phases: buildIntercontinentalPhases(enrichedTeams, careerRef.current),
              };
            }
          } else if (updated.phases.length >= 4) {
            updated = populateIntercontinentalWorldPhase(
              { ...updated, teams: enrichedTeams },
              careerRef.current,
            );
          }
        }
        const needsRevInit =
          updated.teams.some(
            (t) =>
              t.monthlyRevenueM === undefined ||
              t.monthlyRevenueM > 50 ||
              (updated.conferencesEnabled && !t.isPartner && t.monthlyRevenueM < 8),
          ) ||
          (updated.serieB?.teams.some((t) => t.monthlyRevenueM === undefined || t.monthlyRevenueM > 50) ?? false);
        if (needsRevInit) {
          updated = {
            ...updated,
            teams: updated.teams.map((t) => ({
              ...t,
              monthlyRevenueM: updated.conferencesEnabled ? (t.isPartner ? 17 : 8) : 17,
              parachuteActive: false,
            })),
            serieB: updated.serieB
              ? {
                  ...updated.serieB,
                  teams: updated.serieB.teams.map((t) => ({
                    ...t,
                    monthlyRevenueM: t.parachuteActive ? 5 : 2,
                    parachuteActive: t.parachuteActive ?? false,
                  })),
                }
              : updated.serieB,
          };
        }
        if (updated.serieB && updated.promotion) {
          const outcome = promotionOutcome(updated.promotion.matches, updated.promotion.swissConfig);
          if (outcome && outcome.qualified.length > 0) {
            const needsSwap =
              outcome.qualified.some((id) => !updated.teams.some((t) => t.id === id)) ||
              outcome.eliminated.some((id) => !updated.serieB!.teams.some((t) => t.id === id));
            if (needsSwap) {
              const participantIds = new Set(
                updated.promotion.matches
                  .flatMap((m) => [m.teamAId, m.teamBId])
                  .filter((id): id is string => !!id),
              );
              const byId = new Map([...updated.teams, ...updated.serieB.teams].map((t) => [t.id, t]));
              updated = {
                ...updated,
                teams: [
                  ...updated.teams.filter((t) => !participantIds.has(t.id)),
                  ...outcome.qualified.map((id) => byId.get(id)).filter((t): t is Team => !!t),
                ],
                serieB: {
                  ...updated.serieB,
                  teams: [
                    ...updated.serieB.teams.filter((t) => !participantIds.has(t.id)),
                    ...outcome.eliminated.map((id) => byId.get(id)).filter((t): t is Team => !!t),
                  ],
                },
              };
            }
          }
        }
        const isThreeStage =
          isCopaGlobalChampName(updated.name) || isThreeStageSwissFormat(updated.phases);
        if (!isThreeStage || updated.teams.length < 12 || updated.phases.length < 3) return updated;
        const p0 = updated.phases[0];
        const p1 = updated.phases[1];
        const p2 = updated.phases[2];
        const hasPlayed = updated.phases.some((p) => p.matches.some((m) => !!m.winnerId));
        const stage1Teams = new Set(
          p0.matches.flatMap((m) => [m.teamAId, m.teamBId]).filter((x): x is string => !!x),
        );
        const missingDirectSeeds =
          (p1?.directTeamIds?.length ?? 0) === 0 || (p2?.directTeamIds?.length ?? 0) === 0;
        if (!hasPlayed && (stage1Teams.size > 16 || (stage1Teams.size >= updated.teams.length && missingDirectSeeds))) {
          const gameKey = (updated.game ?? "lol") as "lol" | "cs2";
          if (isCopaGlobalChampName(updated.name) && !isThreeStageSwissFormat(updated.phases)) {
            const ledger = careerRef.current[gameKey] ?? {};
            const sortedByRank = [...updated.teams].sort((a, b) => {
              const la = ledger[a.name.trim().toLowerCase()];
              const lb = ledger[b.name.trim().toLowerCase()];
              return (
                (lb?.points ?? 0) - (la?.points ?? 0) ||
                (lb?.rating ?? 50) - (la?.rating ?? 50) ||
                (lb?.titles ?? 0) - (la?.titles ?? 0) ||
                a.name.localeCompare(b.name)
              );
            });
            return {
              ...updated,
              teams: sortedByRank,
              phases: buildCopaGlobalClubCupPhases(sortedByRank),
            };
          }
          const builtThree = buildThreeStageSwissPhases(
            updated.phases,
            updated.teams,
            careerRef.current,
            gameKey,
          );
          return {
            ...updated,
            teams: builtThree.sortedTeams,
            phases: builtThree.phases,
          };
        }
        return updated;
      });
    } catch {
      /* ignore */
    }
    // Limpeza automática de nicks antigos com número colado (ex.: NOCTIS3, VALKYR10, RIVENGE7, NYX4, GUIGO2):
    // substitui de forma consistente em todos os campeonatos por nicks reais de pro-player da região, preservando 100% dos atributos.
    try {
      const usedIgns = new Set<string>();
      for (const c of initial) {
        for (const t of [...c.teams, ...(c.serieB?.teams ?? [])]) {
          for (const p of t.roster ?? []) {
            if (!isLegacyUglyNumberedNick(p.ign)) {
              usedIgns.add(p.ign.trim().toLowerCase());
            }
          }
        }
      }
      const renameMap = new Map<string, string>();
      const resolveCleanIgn = (p: Player, teamRegion?: string): string => {
        if (!isLegacyUglyNumberedNick(p.ign)) return p.ign;
        const key = `${p.ign.trim().toLowerCase()}|${p.role}`;
        const existing = renameMap.get(key);
        if (existing) return existing;
        const fresh = pickAuthenticProNick({
          region: teamRegion,
          fallbackCountry: p.country,
          seedKey: `${p.id}:${p.ign}:${p.role}`,
          usedIgns,
        });
        renameMap.set(key, fresh);
        return fresh;
      };
      const cleanTeamRoster = (t: Team, fallbackRegion?: string): Team => {
        if (!t.roster || !t.roster.some((p) => isLegacyUglyNumberedNick(p.ign))) return t;
        const nextRoster = t.roster.map((p) => {
          const nextIgn = resolveCleanIgn(p, t.region || fallbackRegion);
          return nextIgn === p.ign ? p : { ...p, ign: nextIgn };
        });
        return {
          ...t,
          roster: nextRoster,
          players: nextRoster.filter((p) => !p.sub).map((p) => p.ign),
        };
      };
      for (let idx = 0; idx < initial.length; idx++) {
        const c = initial[idx];
        const hasUgly = [...c.teams, ...(c.serieB?.teams ?? [])].some((t) =>
          t.roster?.some((p) => isLegacyUglyNumberedNick(p.ign)),
        );
        if (!hasUgly) continue;
        initial[idx] = {
          ...c,
          teams: c.teams.map((t) => cleanTeamRoster(t, c.region)),
          serieB: c.serieB
            ? { ...c.serieB, teams: c.serieB.teams.map((t) => cleanTeamRoster(t, c.region)) }
            : c.serieB,
        };
      }
    } catch {
      /* ignore */
    }
    // Primeira execução: migra os campeonatos atuais para a carreira
    // (idempotente pelas chaves de crédito — roda 1x só).
    try {
      const seedCs2IfEmpty = (ledger: CareerLedger): CareerLedger => {
        const initCs2 = buildCs2InitialCareer();
        const existingCs2 = ledger.cs2 ?? {};
        const mergedCs2: Record<string, CareerTeam> = { ...existingCs2 };
        let changed = false;
        for (const [key, team] of Object.entries(initCs2.teams)) {
          if (!mergedCs2[key]) {
            mergedCs2[key] = team;
            changed = true;
          }
        }
        // Repara logos faltantes ou quebradas (proxy Liquipedia) exclusivamente no bucket CS2
        for (const [key, cur] of Object.entries(mergedCs2)) {
          if (isBrokenCs2LogoUrl(cur.logo)) {
            const fixedLogo = getCs2OfficialLogo(cur.name, cur.tag);
            if (fixedLogo && fixedLogo !== cur.logo) {
              mergedCs2[key] = { ...cur, logo: fixedLogo };
              changed = true;
            }
          }
        }
        const existingTitles = ledger.titles ?? [];
        const hasCs2Titles = existingTitles.some((t) => t.game === "cs2");
        let patchedTitles = existingTitles;
        if (hasCs2Titles) {
          let titleLogoFixed = false;
          patchedTitles = existingTitles.map((t) => {
            if (t.game !== "cs2" || !isBrokenCs2LogoUrl(t.teamLogo)) return t;
            const fixedLogo = getCs2OfficialLogo(t.teamName, t.teamTag);
            if (!fixedLogo || fixedLogo === t.teamLogo) return t;
            titleLogoFixed = true;
            return { ...t, teamLogo: fixedLogo };
          });
          if (titleLogoFixed) changed = true;
        }
        if (!changed && hasCs2Titles && Object.keys(existingCs2).length > 0) return ledger;
        return {
          ...ledger,
          cs2: mergedCs2,
          titles: hasCs2Titles ? patchedTitles : [...initCs2.titles, ...existingTitles],
        };
      };
      // Remove títulos "da vida real" semeados antigamente: o histórico de
      // campeões vem apenas do próprio save (career.titles).
      const stripRealLifeSeedTitles = (ledger: CareerLedger): CareerLedger => {
        const isSeededRl = (t: NonNullable<CareerLedger["titles"]>[number]) =>
          (t.game ?? "lol") === "lol" &&
          t.points === undefined &&
          /^20(1[1-9]|2[0-5])-.*T12:00:00\.000Z$/.test(t.at || "");
        const prevTitles = ledger.titles ?? [];
        const cleaned = prevTitles.filter((t) => !isSeededRl(t));
        return cleaned.length !== prevTitles.length ? { ...ledger, titles: cleaned } : ledger;
      };
      const recalibrateClubRankingV2 = (ledger: CareerLedger): CareerLedger => {
        if ((ledger.rankingModelVersion ?? 1) >= 2) return ledger;
        const recalibrateBucket = (bucket?: Record<string, CareerTeam>) => {
          if (!bucket) return bucket;
          const entries = Object.entries(bucket);
          const maxPts = entries.reduce((m, [, t]) => Math.max(m, t.points ?? 0), 0);
          const out: Record<string, CareerTeam> = {};
          for (const [k, t] of entries) {
            // Substitui pontos antigos acumulados infinitamente por uma base limpa (0..150)
            // guiada pelo nível atual real (rating ELO) + pequena fração limitada do histórico
            const eloBase = Math.round(Math.max(0, ((t.rating ?? 50) - 35) * 2.4));
            const legacyShare = maxPts > 0 ? Math.round((Math.max(0, t.points ?? 0) / maxPts) * 30) : 0;
            out[k] = {
              ...t,
              points: Math.max(0, eloBase + legacyShare),
            };
          }
          return out;
        };
        return {
          ...ledger,
          lol: recalibrateBucket(ledger.lol),
          cs2: recalibrateBucket(ledger.cs2),
          rankingModelVersion: 2,
        };
      };
      if (!window.localStorage.getItem(CAREER_SEED_FLAG)) {
        setCareer(
          stripAutoPlaceholderCareerTitles(
            recalibrateZeroedClubRankingV3(
              recalibrateClubRankingV2(stripRealLifeSeedTitles(seedCs2IfEmpty(seedCareer(next)))),
            ),
          ),
        );
        window.localStorage.setItem(CAREER_SEED_FLAG, "1");
      } else {
        setCareer(
          stripAutoPlaceholderCareerTitles(
            recalibrateZeroedClubRankingV3(
              recalibrateClubRankingV2(
                stripRealLifeSeedTitles(seedCs2IfEmpty(backfillIntlHistory(loadCareer(), next))),
              ),
            ),
          ),
        );
      }
    } catch {
      /* ignore */
    }
    try {
      const savedCareer = loadCareer();
      const controlledName = savedCareer.controlledClub?.teamName;
      next = next
        .map((c) => ensureCompleteChampionshipRosters(c, controlledName))
        .map((c) => enforceImportCapOnChampionship(c, savedCareer, controlledName));
    } catch {
      /* ignore */
    }
    championshipsRef.current = next;
    setChampionships(next);
    setHydrated(true);
  }, []);

  const pendingSaveRef = useRef<Championship[] | null>(null);
  const pendingCareerSaveRef = useRef<CareerLedger | null>(null);

  useEffect(() => {
    const handleBeforeUnload = () => {
      if (pendingSaveRef.current) {
        try {
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(storableList(pendingSaveRef.current)));
        } catch {
          /* ignore */
        }
      }
      if (pendingCareerSaveRef.current) {
        try {
          window.localStorage.setItem(CAREER_KEY, JSON.stringify(pruneSeen(pendingCareerSaveRef.current)));
        } catch {
          /* ignore */
        }
      }
    };
    if (typeof window !== "undefined") {
      window.addEventListener("beforeunload", handleBeforeUnload);
      return () => window.removeEventListener("beforeunload", handleBeforeUnload);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    pendingSaveRef.current = championships;
    let idleId: number | null = null;
    const flushWrite = () => {
      try {
        // Serialização enxuta: poda elencos regeneráveis antes de escrever.
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(storableList(championships)));
        pendingSaveRef.current = null;
        // Limpa só o erro DESTE escopo; preserva o da carreira (outro efeito).
        setStorageError((prev) => (prev?.startsWith("Ranking") ? prev : null));
        storageRecoveryRef.current = false;
      } catch (err) {
        // Se está logado na nuvem, o patchStorage já enviou o save para o Supabase antes da cota local falhar!
        if (isCloudSyncActive()) {
          pendingSaveRef.current = null;
          setStorageError((prev) => (prev?.startsWith("Ranking") ? prev : null));
          if (!storageRecoveryRef.current) {
            storageRecoveryRef.current = true;
            const snapshot = championships;
            void deepCompressLogos(snapshot).then(({ value, saved }) => {
              if (saved > 0 && championshipsRef.current === snapshot) {
                setChampionships(value);
              }
            });
          }
          return;
        }
        const detail = err instanceof Error ? err.message : String(err);
        const msg = quotaMessage(detail);
        if (storageRecoveryRef.current) {
          setStorageError(msg);
          return;
        }
        storageRecoveryRef.current = true;
        const snapshot = championships;
        void deepCompressLogos(snapshot).then(({ value, saved }) => {
          if (saved > 0 && championshipsRef.current === snapshot) {
            setChampionships(value);
          } else {
            setStorageError(msg);
          }
        });
      }
    };
    const timer = setTimeout(() => {
      const ric = (
        window as unknown as {
          requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
        }
      ).requestIdleCallback;
      if (typeof ric === "function") {
        idleId = ric(flushWrite, { timeout: 1500 });
      } else {
        flushWrite();
      }
    }, 2400);

    return () => {
      clearTimeout(timer);
      const cic = (window as unknown as { cancelIdleCallback?: (id: number) => void })
        .cancelIdleCallback;
      if (idleId !== null && typeof cic === "function") cic(idleId);
    };
  }, [championships, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    pendingCareerSaveRef.current = career;
    let idleId: number | null = null;
    const flushCareer = () => {
      try {
        window.localStorage.setItem(CAREER_KEY, JSON.stringify(pruneSeen(career)));
        pendingCareerSaveRef.current = null;
        careerRecoveryRef.current = false;
        setStorageError((prev) => (prev?.startsWith("Ranking") ? null : prev));
      } catch (err) {
        if (isCloudSyncActive()) {
          pendingCareerSaveRef.current = null;
          setStorageError((prev) => (prev?.startsWith("Ranking") ? null : prev));
          return;
        }
        // Ranking PERMANENTE — perda silenciosa seria pior que qualquer banner.
        const detail = err instanceof Error ? err.message : String(err);
        const usage = getStorageUsage();
        const msg =
          `Ranking de carreira não coube no armazenamento (${usage.usedKB} de ` +
          `~${usage.limitKB} KB). Detalhe: ${detail}`;
        if (careerRecoveryRef.current) {
          setStorageError(msg);
          return;
        }
        careerRecoveryRef.current = true;
        const snapshot = career;
        void deepCompressLogos(snapshot).then(({ value, saved }) => {
          if (saved > 0 && careerRef.current === snapshot) {
            setCareer(value);
          } else {
            setStorageError(msg);
          }
        });
      }
    };
    const timer = setTimeout(() => {
      const ric = (
        window as unknown as {
          requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
        }
      ).requestIdleCallback;
      if (typeof ric === "function") {
        idleId = ric(flushCareer, { timeout: 1500 });
      } else {
        flushCareer();
      }
    }, 2000);
    return () => {
      clearTimeout(timer);
      const cic = (window as unknown as { cancelIdleCallback?: (id: number) => void })
        .cancelIdleCallback;
      if (idleId !== null && typeof cic === "function") cic(idleId);
    };
  }, [career, hydrated]);

  const updateChampionship = useCallback(
    (id: string, updater: (c: Championship) => Championship) =>
      setChampionships((prev) =>
        prev.map((c) => (c.id === id ? { ...updater(c), updatedAt: Date.now() } : c)),
      ),
    [],
  );

  const addChampionship = useCallback((c: Championship) => {
    // Campeonato novo herda primeiro o elenco REAL das ligas regionais ativas
    // (preservando contratações e times customizados) antes de recorrer ao ensureTeamRosters.
    setChampionships((prev) => {
      const hydrated = hydrateTeamsFromLiveLeagues(c, prev, false).championship;
      return [
        ...prev,
        {
          ...ensureInternationalHost(ensureTeamLogos(ensureTeamRosters(hydrated)), careerRef.current),
          updatedAt: Date.now(),
        },
      ];
    });
  }, []);

  const syncChampionshipRosters = useCallback((championshipId: string): number => {
    let totalUpdated = 0;
    setChampionships((prev) =>
      prev.map((c) => {
        if (c.id !== championshipId) return c;
        const { championship: hydrated, updatedCount } = hydrateTeamsFromLiveLeagues(c, prev, true);
        totalUpdated = updatedCount;
        if (updatedCount === 0) return c;
        return {
          ...hydrated,
          updatedAt: Date.now(),
        };
      }),
    );
    return totalUpdated;
  }, []);

  const removeChampionship = useCallback((id: string) => {
    setChampionships((prev) => prev.filter((c) => c.id !== id));
  }, []);

  const setMatchResult: StoreCtx["setMatchResult"] = useCallback(
    (championshipId, phaseId, matchId, winnerId, score) => {
      // ---------- RANKING DE CARREIRA (permanente) ----------
      // Credita os pontos assim que o resultado é registrado. Resetar/remover
      // depois NÃO retira o que já foi ganho.
      const champ = championshipsRef.current.find((x) => x.id === championshipId);
      if (champ && winnerId) {
        const division = phaseDivision(champ, phaseId);
        if (division === 1) {
          const phase = champ.phases.find((p) => p.id === phaseId);
          const target = phase?.matches.find((m) => m.id === matchId);
          // O PLAY-IN INTERNACIONAL (Worlds/MSI) NÃO vale nada no Hall da
          // Fama: nem pontos, nem ELO, nem histórico. Ele existe só para
          // classificar para o evento principal.
          const isIntlPlayIn = !!phase?.internationalPlayIn;
          if (phase && target && target.teamAId && target.teamBId && !target.bye) {
            const isPlayoff = phase.kind === "bracket";
            setCareer((prev) => {
              let next = creditMatch(prev, champ, target, winnerId, isPlayoff, isIntlPlayIn);
              next = applyControlledMatchOutcome(
                next,
                champ,
                target,
                winnerId,
                championshipsRef.current,
              );
              return next;
            });
            // Se for a partida decisiva da Série A: título + vice na carreira (nunca no play-in).
            const lastBracket = !isIntlPlayIn
              ? [...champ.phases].reverse().find((p) => p.kind === "bracket")
              : undefined;
            if (lastBracket && lastBracket.id === phaseId) {
              const decisive = [...lastBracket.matches].sort(
                (a, b) =>
                  decisivePriority(b) - decisivePriority(a) || (b.round ?? 0) - (a.round ?? 0),
              )[0];
              if (decisive?.id === matchId) {
                const pool = [...champ.teams, ...(champ.formerTeams ?? [])];
                const champion = pool.find((t) => t.id === winnerId);
                const loserId = winnerId === target.teamAId ? target.teamBId : target.teamAId;
                const runnerUp = pool.find((t) => t.id === loserId);
                const label = sanitizeChampionshipSeason(champ.season, champ.history) || "Atual";
                setCareer((prev) => {
                  let next = prev;
                  // NÃO credita título automático no Hall da Fama antes do usuário confirmar em "Salvar no Histórico"
                  if (champion) {
                    next = applyControlledPlacementReward(next, champ, "title", champion.name);
                  }
                  if (runnerUp) {
                    next = creditBonus(next, champ, "runnerup", label, runnerUp);
                    next = applyControlledPlacementReward(next, champ, "runnerup", runnerUp.name);
                  }
                  return next;
                });
                if (isYearEndFinalChampionship(champ)) {
                  const seasonYr = extractSeasonYear(label, champ.name);
                  scheduleYearEndBallonDorRef.current(seasonYr);
                }
              }
            }
          }
        }
      }

      setChampionships((prev) => {
        const pendingExternalUpdates: ExternalLeagueUpdate[] = [];
        const nextList = prev.map((c) => {
          if (c.id !== championshipId) return c;
          const division = phaseDivision(c, phaseId);

          // Resultado anterior (para reverter momentum ao trocar/limpar).
          const oldMatch = divisionPhases(c, division)
            .flatMap((p) => p.matches)
            .find((m) => m.id === matchId);
          const prevEffect = oldMatch?.formEffect;
          const hadResult = !!oldMatch?.winnerId;

          // Aproveitamento PRÉ-partida (o estado antigo ainda não tem o resultado).
          const records = seasonRecords(divisionPhases(c, division));
          const allTeams = [...c.teams, ...(c.serieB?.teams ?? [])];
          const nameOf = (id: string) => allTeams.find((t) => t.id === id)?.name ?? "time";

          let updated = mapDivisionPhases(c, division, (phases) =>
            phases.map((p) => {
              if (p.id !== phaseId) return p;
              let matches = p.matches.map((m) => {
                if (m.id !== matchId) return m;
                let mvp = m.mvp;
                  if (winnerId) {
                    const cachedMvp = getCachedSeriesReport(matchId)?.mvp;
                    if (cachedMvp && cachedMvp.teamId === winnerId) {
                      mvp = cachedMvp;
                    } else {
                      const winnerTeam = allTeams.find((t) => t.id === winnerId);
                      if (winnerTeam) {
                        mvp = electMatchMvp({
                          winnerTeam,
                          scoreA: score?.a,
                          scoreB: score?.b,
                          isWinnerA: winnerId === m.teamAId,
                          game: c.game ?? "lol",
                          isPlayoff: p.kind === "bracket",
                        });
                      }
                    }
                  } else {
                  mvp = undefined;
                }
                return { ...m, winnerId, scoreA: score?.a, scoreB: score?.b, mvp };
              });
              const src = matches.find((m) => m.id === matchId);
              if (src && (src.nextMatchId || src.loserNextMatchId)) {
                matches = propagateBracketWinner(matches, matchId);
              }
              const isGslGroupPhase =
                p.kind === "groups" && (p.config as GroupsConfig).format === "gsl";
              if (
                (p.kind === "bracket" && matches.some((m) => m.bye)) ||
                (isGslGroupPhase &&
                  matches.some(
                    (m) => m.bye || (!m.teamAId && !!m.teamBId) || (!!m.teamAId && !m.teamBId),
                  ))
              ) {
                matches = resolveByes(matches);
              }
              if (p.kind === "swiss" && src) {
                matches = syncSwiss(matches, p.config as SwissConfig, src.round ?? 0);
              }
              return { ...p, matches };
            }),
          );

          // Copa Intercontinental: ao fechar as Classificatórias Continentais (Fase 1),
          // monta automaticamente a Fase 2 (Mundial de 6 equipes: Quartas -> Semis com Top 2 Campeões -> Final MD5)!
          if (division === 1 && isIntercontinentalChampName(updated.name)) {
            updated = populateIntercontinentalWorldPhase(updated, careerRef.current);
          }

          // Psicologia DETERMINÍSTICA do time (substitui os Math.random da
          // antiga simulação): clutch médio dos titulares + cultura decide se
          // o gigante derrubado acorda ou tilta e que tipo de crise vem.
          // Definidos DEPOIS de `updated` porque leem os elencos já
          // revertidos — antes isso vivia em TDZ e quebrava se a ordem
          // mudasse.
          const liveTeams = [...updated.teams, ...(updated.serieB?.teams ?? [])];
          const teamOf = (id: string) => liveTeams.find((t) => t.id === id);
          const psychOf = (id: string): { clutch: number; culture: number } => {
            const team = teamOf(id);
            if (!team) return { clutch: 60, culture: 50 };
            const starters = pickStarters(ensureRoster(team) ?? []);
            const clutch = starters.length
              ? starters.reduce((s, p) => s + p.attrs.clutch, 0) / starters.length
              : 60;
            return { clutch, culture: team.culture ?? 50 };
          };
          // FORÇA REAL do time: mesma métrica da `winProbability` (ELO da
          // carreira + elenco + sinergia + cultura). É ela que define quem é
          // o favorito na narrativa de upset.
          const careerGame = (c.game ?? "lol") as "lol" | "cs2";
          const strengthOf = (id: string): number => {
            const team = teamOf(id);
            if (!team) return 50;
            const ledgerRating = team.name
              ? (careerRef.current[careerGame]?.[team.name.trim().toLowerCase()]?.rating ?? 50)
              : 50;
            return effectiveRating(
              ledgerRating,
              ensureRoster(team),
              team.synergy,
              team.culture,
              careerGame === "lol" ? team.headCoach : undefined,
            );
          };

          // ---------- MOMENTUM ----------
          if (hadResult && prevEffect) {
            // Placar trocado ou limpo: desfaz apenas o efeito temporário de momentum (NUNCA a evolução dos jogadores).
            const reverted = revertMatchEffects({
              momentum: updated.momentum ?? {},
              log: updated.momentumLog ?? [],
              formEffect: prevEffect,
              match: { ...oldMatch!, winnerId: null },
            });
            updated = { ...updated, momentum: reverted.momentum, momentumLog: reverted.log };
          }
          const newMatch = divisionPhases(updated, division)
            .flatMap((p) => p.matches)
            .find((m) => m.id === matchId);
          if (winnerId && newMatch?.teamAId && newMatch.teamBId && !newMatch.bye) {
            const recordsPre = hadResult
              ? seasonRecords(
                  divisionPhases(updated, division).map((p) => ({
                    ...p,
                    matches: p.matches.filter((m) => m.id !== matchId),
                  })),
                )
              : records;
            const effect = applyMatchEffects({
              momentum: updated.momentum ?? {},
              log: updated.momentumLog ?? [],
              records: recordsPre,
              match: newMatch,
              division,
              teamName: nameOf,
              psychology: psychOf,
              strength: strengthOf,
            });

            // ---------- EVOLUÇÃO DE JOGADORES (playoffs) ----------
            // Série de playoff mexe no elenco: vencedor fecha série (clutch+1,
            // jovem cresce mecânica), perdedor perde clutch. Fica no
            // formEffect — limpar o placar desfaz tudo.
            const loserTeamId = winnerId === newMatch.teamAId ? newMatch.teamBId : newMatch.teamAId;
            const livePool = [...updated.teams, ...(updated.serieB?.teams ?? [])];
            const winnerTeam = livePool.find((t) => t.id === winnerId);
            const loserTeam = livePool.find((t) => t.id === loserTeamId);
            const isPlayoff = divisionPhases(updated, division).some(
              (p) => p.id === phaseId && p.kind === "bracket",
            );
            const isIntl =
              updated.internationalLevel === "minor" ||
              updated.internationalLevel === "major" ||
              /world|msi|global master|supercopa|desafiante|rift|kickoff|first stand/i.test(
                updated.name ?? "",
              );
            const isFinal =
              newMatch.bracketSide === "grand" ||
              (newMatch.roundName && /grande final|final/i.test(newMatch.roundName));
            const playerDeltas = matchPlayerDeltas({
              winnerRoster: winnerTeam ? ensureRoster(winnerTeam) : undefined,
              loserRoster: loserTeam ? ensureRoster(loserTeam) : undefined,
              isPlayoff,
              isIntl,
              isFinal: !!isFinal,
              isSerieB: division === 2,
            });
            if (Object.keys(playerDeltas).length > 0) {
              updated = mapLiveRosters(updated, (roster) =>
                applyPlayerDeltas(roster, playerDeltas),
              );
            }
            if ((updated.game ?? "lol") === "lol") {
              const patchCoach = (t: Team): Team => {
                if (t.id === winnerId) {
                  const nextCoach = applyCoachMatchOutcome(ensureTeamCoach(t, updated.region), {
                    won: true,
                    isPlayoff,
                    isIntl,
                    isFinal: !!isFinal,
                  });
                  return nextCoach ? { ...t, headCoach: nextCoach, coach: nextCoach.name } : t;
                }
                if (t.id === loserTeamId) {
                  const nextCoach = applyCoachMatchOutcome(ensureTeamCoach(t, updated.region), {
                    won: false,
                    isPlayoff,
                    isIntl,
                    isFinal: !!isFinal,
                  });
                  return nextCoach ? { ...t, headCoach: nextCoach, coach: nextCoach.name } : t;
                }
                return t;
              };
              updated = {
                ...updated,
                teams: updated.teams.map(patchCoach),
                serieB: updated.serieB
                  ? { ...updated.serieB, teams: updated.serieB.teams.map(patchCoach) }
                  : updated.serieB,
              };
            }

            updated = mapDivisionPhases(updated, division, (phases) =>
              phases.map((p) => ({
                ...p,
                matches: p.matches.map((m) =>
                  m.id === matchId
                    ? {
                        ...m,
                        formEffect: {
                          ...effect.formEffect,
                          ...(Object.keys(playerDeltas).length > 0 ? { playerDeltas } : {}),
                        },
                      }
                    : m,
                ),
              })),
            );
            updated = {
              ...updated,
              momentum: effect.momentum,
              momentumLog: effect.log,
            };

            // ---------- JANELA DE TRANSFERÊNCIAS LIVRE DURANTE O SPLIT (APENAS LIGAS LOCAIS) ----------
            // Em ligas locais, os times avaliam desempenho e orçamento após os jogos e contratam,
            // trocam ou dispensam jogadores sozinhos, sem precisar clicar ou aprovar nada.
            // Em campeonatos internacionais, os elencos ficam 100% travados.
            if (!hadResult && !isInternationalChamp(updated)) {
              const marketTick = runMidSplitMarketTick({
                championship: updated,
                career: careerRef.current,
                loserTeamId,
                division,
                allChampionships: prev,
              });
              if (marketTick.news.length > 0) {
                updated = {
                  ...updated,
                  teams: marketTick.teams,
                  serieB:
                    marketTick.serieBTeams && updated.serieB
                      ? { ...updated.serieB, teams: marketTick.serieBTeams }
                      : updated.serieB,
                  transferHistory: [...marketTick.news, ...(updated.transferHistory ?? [])].slice(0, 40),
                };
                if (marketTick.externalUpdates.length > 0) {
                  pendingExternalUpdates.push(...marketTick.externalUpdates);
                }
              }
            }
          }
          if (isCblolChampionship(updated) && winnerId) {
            updated = {
              ...updated,
              brTier2: syncBrTier2WithCblol({
                cblolChamp: updated,
                allChampionships: prev,
              }),
            };
          }
          return updated;
        });
        const withExternal = applyExternalUpdatesToChampionships(nextList, pendingExternalUpdates);
        const targetChamp = withExternal.find((x) => x.id === championshipId);
        let synced = targetChamp ? syncTeamRostersAcrossChampionships(withExternal, targetChamp) : withExternal;
        if (targetChamp && isWorldCupChamp(targetChamp) && winnerId) {
          const lastBracket = [...targetChamp.phases].reverse().find((p) => p.kind === "bracket");
          const decisive = lastBracket
            ? [...lastBracket.matches].sort(
                (a, b) => decisivePriority(b) - decisivePriority(a) || (b.round ?? 0) - (a.round ?? 0),
              )[0]
            : null;
          if (decisive?.id === matchId && decisive.teamAId && decisive.teamBId) {
            const championNation = targetChamp.teams.find((t) => t.id === winnerId);
            const runnerId = winnerId === decisive.teamAId ? decisive.teamBId : decisive.teamAId;
            const runnerNation = targetChamp.teams.find((t) => t.id === runnerId);
            if (championNation) {
              synced = applyWorldCupFinalClubBonus(synced, targetChamp, championNation, runnerNation);
            }
          }
        }
        return synced;
      });

      if (winnerId) {
        matchTickCounterRef.current += 1;
        if (matchTickCounterRef.current >= 28) {
          matchTickCounterRef.current = 0;
          triggerRiotRef.current(
            "Revisão periódica de meio de temporada após dezenas de partidas simuladas",
            (champ?.game ?? "lol") as GameId,
          );
        }
      }
    },
    [],
  );

  const batchSetMatchResults: StoreCtx["batchSetMatchResults"] = useCallback(
    (championshipId, phaseId, results) => {
      if (!results || results.length === 0) return;

      const champ = championshipsRef.current.find((x) => x.id === championshipId);
      if (champ) {
        const division = phaseDivision(champ, phaseId);
        if (division === 1) {
          const phase = champ.phases.find((p) => p.id === phaseId);
          const isIntlPlayIn = !!phase?.internationalPlayIn;
          if (phase) {
            const isPlayoff = phase.kind === "bracket";
            const lastBracket = !isIntlPlayIn
              ? [...champ.phases].reverse().find((p) => p.kind === "bracket")
              : undefined;
            const decisive =
              lastBracket && lastBracket.id === phaseId
                ? [...lastBracket.matches].sort(
                    (a, b) =>
                      decisivePriority(b) - decisivePriority(a) || (b.round ?? 0) - (a.round ?? 0),
                  )[0]
                : null;

            setCareer((prev) => {
              let nextCareer = prev;
              for (const res of results) {
                const target = phase.matches.find((m) => m.id === res.matchId);
                if (target && target.teamAId && target.teamBId && !target.bye && res.winnerId) {
                  nextCareer = creditMatch(
                    nextCareer,
                    champ,
                    target,
                    res.winnerId,
                    isPlayoff,
                    isIntlPlayIn,
                  );
                  nextCareer = applyControlledMatchOutcome(
                    nextCareer,
                    champ,
                    target,
                    res.winnerId,
                    championshipsRef.current,
                  );
                  if (decisive?.id === res.matchId) {
                    const pool = [...champ.teams, ...(champ.formerTeams ?? [])];
                    const champion = pool.find((t) => t.id === res.winnerId);
                    const loserId = res.winnerId === target.teamAId ? target.teamBId : target.teamAId;
                    const runnerUp = pool.find((t) => t.id === loserId);
                    const label = sanitizeChampionshipSeason(champ.season, champ.history) || "Atual";
                    // NÃO credita título automático no Hall da Fama antes do usuário confirmar em "Salvar no Histórico"
                    if (champion) {
                      nextCareer = applyControlledPlacementReward(
                        nextCareer,
                        champ,
                        "title",
                        champion.name,
                      );
                    }
                    if (runnerUp) {
                      nextCareer = creditBonus(nextCareer, champ, "runnerup", label, runnerUp);
                      nextCareer = applyControlledPlacementReward(
                        nextCareer,
                        champ,
                        "runnerup",
                        runnerUp.name,
                      );
                    }
                    if (isYearEndFinalChampionship(champ)) {
                      const seasonYr = extractSeasonYear(label, champ.name);
                      scheduleYearEndBallonDorRef.current(seasonYr);
                    }
                  }
                }
              }
              return nextCareer;
            });
          }
        }
      }

      setChampionships((prev) => {
        const pendingExternalUpdates: ExternalLeagueUpdate[] = [];
        const nextList = prev.map((c) => {
          if (c.id !== championshipId) return c;
          const division = phaseDivision(c, phaseId);
          let updated = c;

          const isPlayoff = divisionPhases(updated, division).some(
            (p) => p.id === phaseId && p.kind === "bracket",
          );
          const isIntl =
            updated.internationalLevel === "minor" ||
            updated.internationalLevel === "major" ||
            /world|msi|global master|supercopa|desafiante|rift|kickoff|first stand/i.test(
              updated.name ?? "",
            );
          const careerGame = (updated.game ?? "lol") as "lol" | "cs2";

          for (const res of results) {
            const { matchId, winnerId, score } = res;
            const allTeams = [...updated.teams, ...(updated.serieB?.teams ?? [])];
            const nameOf = (id: string) => allTeams.find((t) => t.id === id)?.name ?? "time";
            const teamOf = (id: string) => allTeams.find((t) => t.id === id);
            const psychOf = (id: string): { clutch: number; culture: number } => {
              const team = teamOf(id);
              if (!team) return { clutch: 60, culture: 50 };
              const starters = pickStarters(ensureRoster(team) ?? []);
              const clutch = starters.length
                ? starters.reduce((s, p) => s + p.attrs.clutch, 0) / starters.length
                : 60;
              return { clutch, culture: team.culture ?? 50 };
            };
            const strengthOf = (id: string): number => {
              const team = teamOf(id);
              if (!team) return 50;
              const ledgerRating = team.name
                ? (careerRef.current[careerGame]?.[team.name.trim().toLowerCase()]?.rating ?? 50)
                : 50;
              return effectiveRating(
              ledgerRating,
              ensureRoster(team),
              team.synergy,
              team.culture,
              careerGame === "lol" ? team.headCoach : undefined,
            );
            };

            const oldMatch = divisionPhases(updated, division)
              .flatMap((p) => p.matches)
              .find((m) => m.id === matchId);
            const prevEffect = oldMatch?.formEffect;
            const hadResult = !!oldMatch?.winnerId;

            if (hadResult && prevEffect) {
              const reverted = revertMatchEffects({
                momentum: updated.momentum ?? {},
                log: updated.momentumLog ?? [],
                formEffect: prevEffect,
                match: { ...oldMatch!, winnerId: null },
              });
              updated = { ...updated, momentum: reverted.momentum, momentumLog: reverted.log };
            }

            const records = seasonRecords(divisionPhases(updated, division));

            updated = mapDivisionPhases(updated, division, (phases) =>
              phases.map((p) => {
                if (p.id !== phaseId) return p;
                let matches = p.matches.map((m) => {
                  if (m.id !== matchId) return m;
                  let mvp = m.mvp;
                  if (winnerId) {
                    const cachedMvp = getCachedSeriesReport(matchId)?.mvp;
                    if (cachedMvp && cachedMvp.teamId === winnerId) {
                      mvp = cachedMvp;
                    } else {
                      const winnerTeam = allTeams.find((t) => t.id === winnerId);
                      if (winnerTeam) {
                        mvp = electMatchMvp({
                          winnerTeam,
                          scoreA: score?.a,
                          scoreB: score?.b,
                          isWinnerA: winnerId === m.teamAId,
                          game: updated.game ?? "lol",
                          isPlayoff: p.kind === "bracket",
                        });
                      }
                    }
                  } else {
                    mvp = undefined;
                  }
                  return { ...m, winnerId, scoreA: score?.a, scoreB: score?.b, mvp };
                });
                const src = matches.find((m) => m.id === matchId);
                if (src && (src.nextMatchId || src.loserNextMatchId)) {
                  matches = propagateBracketWinner(matches, matchId);
                }
                const isGslGroupPhase =
                  p.kind === "groups" && (p.config as GroupsConfig).format === "gsl";
                if (
                  (p.kind === "bracket" && matches.some((m) => m.bye)) ||
                  (isGslGroupPhase &&
                    matches.some(
                      (m) => m.bye || (!m.teamAId && !!m.teamBId) || (!!m.teamAId && !m.teamBId),
                    ))
                ) {
                  matches = resolveByes(matches);
                }
                if (p.kind === "swiss" && src) {
                  matches = syncSwiss(matches, p.config as SwissConfig, src.round ?? 0);
                }
                return { ...p, matches };
              }),
            );

            if (division === 1 && isIntercontinentalChampName(updated.name)) {
              updated = populateIntercontinentalWorldPhase(updated, careerRef.current);
            }

            const newMatch = divisionPhases(updated, division)
              .flatMap((p) => p.matches)
              .find((m) => m.id === matchId);

            if (winnerId && newMatch?.teamAId && newMatch.teamBId && !newMatch.bye) {
              const effect = applyMatchEffects({
                momentum: updated.momentum ?? {},
                log: updated.momentumLog ?? [],
                records,
                match: newMatch,
                division,
                teamName: nameOf,
                psychology: psychOf,
                strength: strengthOf,
              });

              const loserTeamId = winnerId === newMatch.teamAId ? newMatch.teamBId : newMatch.teamAId;
              const livePool = [...updated.teams, ...(updated.serieB?.teams ?? [])];
              const winnerTeam = livePool.find((t) => t.id === winnerId);
              const loserTeam = livePool.find((t) => t.id === loserTeamId);
              const isFinal =
                newMatch.bracketSide === "grand" ||
                (newMatch.roundName && /grande final|final/i.test(newMatch.roundName));
              const playerDeltas = matchPlayerDeltas({
                winnerRoster: winnerTeam ? ensureRoster(winnerTeam) : undefined,
                loserRoster: loserTeam ? ensureRoster(loserTeam) : undefined,
                isPlayoff,
                isIntl,
                isFinal: !!isFinal,
                isSerieB: division === 2,
              });
              if (Object.keys(playerDeltas).length > 0) {
                updated = mapLiveRosters(updated, (roster) =>
                  applyPlayerDeltas(roster, playerDeltas),
                );
              }

              updated = mapDivisionPhases(updated, division, (phases) =>
                phases.map((p) => ({
                  ...p,
                  matches: p.matches.map((m) =>
                    m.id === matchId
                      ? {
                          ...m,
                          formEffect: {
                            ...effect.formEffect,
                            ...(Object.keys(playerDeltas).length > 0 ? { playerDeltas } : {}),
                          },
                        }
                      : m,
                  ),
                })),
              );
              updated = {
                ...updated,
                momentum: effect.momentum,
                momentumLog: effect.log,
              };

              if (!hadResult && !isInternationalChamp(updated)) {
                const marketTick = runMidSplitMarketTick({
                  championship: updated,
                  career: careerRef.current,
                  loserTeamId,
                  division,
                  allChampionships: prev,
                });
                if (marketTick.news.length > 0) {
                  updated = {
                    ...updated,
                    teams: marketTick.teams,
                    serieB:
                      marketTick.serieBTeams && updated.serieB
                        ? { ...updated.serieB, teams: marketTick.serieBTeams }
                        : updated.serieB,
                    transferHistory: [...marketTick.news, ...(updated.transferHistory ?? [])].slice(0, 40),
                  };
                  if (marketTick.externalUpdates.length > 0) {
                    pendingExternalUpdates.push(...marketTick.externalUpdates);
                  }
                }
              }
            }
          }
          // Treino automático discreto entre rodadas simuladas (quando habilitado)
          if (updated.autoScrims !== false && results.length >= 2) {
            const isIntl = isInternationalChamp(updated);
            const activePhaseName = divisionPhases(updated, division).find(
              (p) => p.id === phaseId,
            )?.name;
            const poolCount = divisionTeams(updated, division).length;
            if (poolCount >= 2) {
              const scrimRes = runChampionshipScrimBlock({
                championship: updated,
                career: careerRef.current,
                division,
                isInternational: isIntl,
                blockLabel: activePhaseName ? `Treino · ${activePhaseName}` : "Treino da rodada",
                maxSessions: Math.min(3, Math.max(1, Math.floor(poolCount / 2))),
              });
              updated = scrimRes.championship;
            }
          }
          if (isCblolChampionship(updated)) {
            updated = {
              ...updated,
              brTier2: syncBrTier2WithCblol({
                cblolChamp: updated,
                allChampionships: prev,
              }),
            };
          }
          return updated;
        });

        const withExternal = applyExternalUpdatesToChampionships(nextList, pendingExternalUpdates);
        const targetChamp = withExternal.find((x) => x.id === championshipId);
        let synced = targetChamp ? syncTeamRostersAcrossChampionships(withExternal, targetChamp) : withExternal;
        if (targetChamp && isWorldCupChamp(targetChamp)) {
          const lastBracket = [...targetChamp.phases].reverse().find((p) => p.kind === "bracket");
          const decisive = lastBracket
            ? [...lastBracket.matches].sort(
                (a, b) => decisivePriority(b) - decisivePriority(a) || (b.round ?? 0) - (a.round ?? 0),
              )[0]
            : null;
          const finalRes = decisive ? results.find((r) => r.matchId === decisive.id) : undefined;
          if (decisive && finalRes?.winnerId && decisive.teamAId && decisive.teamBId) {
            const championNation = targetChamp.teams.find((t) => t.id === finalRes.winnerId);
            const runnerId =
              finalRes.winnerId === decisive.teamAId ? decisive.teamBId : decisive.teamAId;
            const runnerNation = targetChamp.teams.find((t) => t.id === runnerId);
            if (championNation) {
              synced = applyWorldCupFinalClubBonus(synced, targetChamp, championNation, runnerNation);
            }
          }
        }
        return synced;
      });

      matchTickCounterRef.current += results.length;
      if (matchTickCounterRef.current >= 28) {
        matchTickCounterRef.current = 0;
        triggerRiotRef.current(
          "Revisão periódica de meio de temporada após dezenas de partidas simuladas",
          (champ?.game ?? "lol") as GameId,
        );
      }
    },
    [],
  );

  const resetPhase = useCallback((championshipId: string, phaseId: string) => {
    const champ = championshipsRef.current.find((x) => x.id === championshipId);
    if (champ) {
      const targetPhase = [
        ...champ.phases,
        ...(champ.serieB?.phases ?? []),
      ].find((p) => p.id === phaseId);
      if (targetPhase) {
        const matchKeysToClear = new Set(targetPhase.matches.map((m) => `m:${championshipId}:${m.id}`));
        setCareer((prev) => {
          if (!prev.seen) return prev;
          const nextSeen: Record<string, true> = {};
          for (const [k, v] of Object.entries(prev.seen)) {
            if (!matchKeysToClear.has(k)) nextSeen[k] = v;
          }
          return { ...prev, seen: nextSeen };
        });
      }
    }

    setChampionships((prev) =>
      prev.map((c) => {
        if (c.id !== championshipId) return c;
        const division = phaseDivision(c, phaseId);
        const target = divisionPhases(c, division).find((p) => p.id === phaseId);
        if (!target) return c;

        const reverted = revertPhaseEffects(c, target, c.momentum ?? {}, c.momentumLog ?? []);
        const updated = reverted.championship;
        const momentum = reverted.momentum;
        const log = reverted.log;

        const cleared = mapDivisionPhases(updated, division, (phases) =>
          phases.map((p) => {
            if (p.id !== phaseId) return p;
            const fedIds = new Set<string>();
            for (const m of p.matches) {
              if (m.nextMatchId) fedIds.add(m.nextMatchId);
              if (m.loserNextMatchId) fedIds.add(m.loserNextMatchId);
            }
            const matches = p.matches.map((m) => {
              const isSeeded = !fedIds.has(m.id);
              return {
                ...m,
                winnerId: null,
                scoreA: undefined,
                scoreB: undefined,
                formEffect: undefined,
                teamAId: isSeeded ? m.teamAId : null,
                teamBId: isSeeded ? m.teamBId : null,
              };
            });
            return { ...p, matches };
          }),
        );

        return { ...cleared, momentum, momentumLog: log };
      }),
    );
  }, []);

  /**
   * Zera SÓ O PLACAR de um campeonato: limpa os resultados de todas as fases
   * (Série A e Série B) para recomeçar a simulação. ELO dos times e evolução
   * dos jogadores NUNCA são perdidos, o campeão é arquivado se já concluído,
   * e as partidas voltam a valer ELO/pontos para a nova rodada!
   */
  const resetChampionship = useCallback((championshipId: string) => {
    setCareer((prev) => {
      if (!prev.seen) return prev;
      const prefix = `m:${championshipId}:`;
      const nextSeen: Record<string, true> = {};
      for (const [k, v] of Object.entries(prev.seen)) {
        if (!k.startsWith(prefix)) nextSeen[k] = v;
      }
      return { ...prev, seen: nextSeen };
    });

    let retiredToastInfo: { champName: string; names: string[]; count: number } | null = null;
    setChampionships((prev) => {
      let syncedSource: Championship | null = null;
      const mapped = prev.map((c) => {
        if (c.id !== championshipId) return c;

        // Arquiva o campeão antes de zerar os placares, caso a edição estivesse concluída!
        const meritRes = evaluateFranchiseMerit(c);
        if (meritRes.triggeredChallenge) {
          toast.warning("🔥 Pressão por Justiça na Liga!", {
            description: meritRes.triggeredChallenge.reason,
            duration: 8000,
          });
        }
        let updated = archiveCompletedChampions(meritRes.championship);
        // Salva o snapshot real de V-D deste split ANTES de limpar os placares!
        const nextSplitHistory = appendSplitHistorySnapshot(updated);
        updated = { ...updated, splitHistory: nextSplitHistory };

        const isLocal = !isInternationalChamp(updated) && !isWorldCupChamp(updated);
        const hasCompletedSplit =
          isLocal &&
          Boolean(
            seriesFinalists(updated.phases)?.championId ||
              seriesFinalists(updated.serieB?.phases ?? [])?.championId,
          );

        let momentum = updated.momentum ?? {};
        let log = updated.momentumLog ?? [];

        if (hasCompletedSplit) {
          // Split local concluído: envelhece elencos (+1 ano), processa aposentadorias
          // (promovendo reservas/novatos da base) e preserva evolução conquistada no split.
          const offseason = processCompletedSplitOffseason(updated, prev);
          updated = offseason.championship;
          momentum = updated.momentum ?? {};
          log = updated.momentumLog ?? [];
          if (offseason.retired.length > 0) {
            retiredToastInfo = {
              champName: updated.name,
              count: offseason.retired.length,
              names: offseason.retired
                .slice(0, 4)
                .map((r) => `${r.ign} (${r.age}a)`),
            };
          }
          syncedSource = updated;
        } else {
          // Split em andamento ou torneio internacional: reverte os deltas das partidas zeradas
          const revertAll = (phases: Phase[]) => {
            for (const p of phases) {
              const r = revertPhaseEffects(updated, p, momentum, log);
              updated = r.championship;
              momentum = r.momentum;
              log = r.log;
            }
          };
          revertAll(updated.phases);
          if (updated.serieB) revertAll(updated.serieB.phases);
        }

        const activeMainIds = updated.teams.map((t) => t.id);
        const activeSerieBIds = updated.serieB ? updated.serieB.teams.map((t) => t.id) : [];

        return {
          ...updated,
          phases:
            isIntercontinentalChampName(updated.name) && updated.teams.length >= 2
              ? buildIntercontinentalPhases(updated.teams, careerRef.current)
              : resetPhasesForActiveTeams(updated.phases, activeMainIds, {
                  conferencesEnabled: updated.conferencesEnabled,
                }),
          serieB: updated.serieB
            ? {
                ...updated.serieB,
                phases: resetPhasesForActiveTeams(updated.serieB.phases, activeSerieBIds, {
                  conferencesEnabled: false,
                }),
              }
            : updated.serieB,
          momentum,
          momentumLog: log,
        };
      });

      if (!syncedSource) return mapped;
      const sourceChamp = syncedSource as Championship;
      const globalRetired = collectRetiredIgns(mapped, (sourceChamp.game ?? "lol") as GameId);
      const controlledName = careerRef.current.controlledClub?.teamName;
      return syncTeamRostersAcrossChampionships(mapped, sourceChamp)
        .map((item) => ensureCompleteChampionshipRosters(item, controlledName))
        .map((item) =>
          enforceImportCapOnChampionship(item, careerRef.current, controlledName, globalRetired),
        );
    });
    if (retiredToastInfo) {
      const info = retiredToastInfo as { champName: string; names: string[]; count: number };
      const extra = info.count > info.names.length ? ` e +${info.count - info.names.length}` : "";
      toast.message(`🎖️ Aposentadorias (${info.champName})`, {
        description: `${info.names.join(", ")}${extra} encerraram a carreira e foram substituídos.`,
        duration: 7500,
      });
    }
  }, []);

  const advanceToPhase = useCallback((championshipId: string, targetPhaseId: string, force?: boolean) => {
    setChampionships((prev) =>
      prev.map((c) => {
        if (c.id !== championshipId) return c;
        const division = phaseDivision(c, targetPhaseId);
        const pool = divisionPhases(c, division);
        const idx = pool.findIndex((p) => p.id === targetPhaseId);
        if (idx <= 0) return c;
        // Classificados vêm SEMPRE da fase anterior da MESMA série —
        // as divisões nunca se misturam.
        const previous = pool[idx - 1];
        const target = pool[idx];
        // A decisão (puxar classificado / respeitar vaga reservada / não
        // apagar resultado) vive em `planPhaseAdvance` — puro e testado.
        const advance = planPhaseAdvance({
          previous,
          target,
          divisionTeamIds: new Set(divisionTeams(c, division).map((team) => team.id)),
          force,
        });
        if (!advance) {
          toast.error("Não foi possível puxar os classificados", {
            description: "Verifique se todos os confrontos da fase anterior foram finalizados.",
          });
          return c;
        }
        toast.success(
          `✅ ${advance.teamIds.length} classificado(s) puxado(s) para ${target.name}!`,
        );
        const club = careerRef.current.controlledClub;
        if (
          club &&
          (c.game ?? "lol") === club.game &&
          target.kind === "bracket" &&
          !target.internationalPlayIn
        ) {
          const allT = divisionTeams(c, division);
          const myTeam = allT.find((t) => normClubKey(t.name) === normClubKey(club.teamName));
          if (myTeam && advance.teamIds.includes(myTeam.id)) {
            setCareer((prev) =>
              applyControlledPlacementReward(prev, c, "playoffs", myTeam.name),
            );
          }
        }
        return mapDivisionPhases(c, division, (phases) =>
          phases.map((p) =>
            p.id === targetPhaseId
              ? advance.kind === "fill"
                ? {
                    ...p,
                    matches: advance.matches,
                    // O classificado entra na lista de semeados: a fase passa a
                    // "conhecer" ele (a UI deixa de pedir a semeadura de novo).
                    seededTeamIds: Array.from(
                      new Set([...(p.seededTeamIds ?? []), ...advance.qualified]),
                    ),
                  }
                : phaseWithTeams(p, advance.teamIds)
              : p,
          ),
        );
      }),
    );
  }, []);

  const seedPhaseTeams = useCallback(
    (championshipId: string, phaseId: string) => {
      setChampionships((prev) =>
        prev.map((c) => {
          if (c.id !== championshipId) return c;
          const division = phaseDivision(c, phaseId);
          const pool = divisionPhases(c, division);
          const idx = pool.findIndex((p) => p.id === phaseId);
          if (idx !== 0) return c; // só a primeira fase da série é semeada com os times
          const phase = pool[idx];
          const divisionPool = divisionTeams(c, division);
          const plan = planInternationalField({
            teams: divisionPool,
            phases: pool,
            game: c.game ?? "lol",
            career,
            fallbackRegion: c.region,
            championshipName: c.name,
          });

          if (plan.active) {
            // Formato do play-in internacional: GRUPO (Worlds/MSI de verdade)
            // ou confronto único de Classificação quando é só uma vaga.
            const structure = playInStructure(plan.playInSlots, plan.qualifiersToMain);
            // Semeia o play-in e já coloca os diretos na fase principal.
            // Isso também conserta campeonatos antigos que tinham todos no play-in.
            return mapDivisionPhases(c, division, (phases) =>
              phases.map((p, phaseIndex) => {
                if (phaseIndex === plan.playInPhaseIndex) {
                  // Play-in internacional (Worlds/MSI): NÃO vale pontos no
                  // Hall da Fama — só classifica para o evento principal.
                  if (plan.playInTeamIds.length === 0) {
                    // Nenhum inscrito: fase dispensada (conta como concluída).
                    return {
                      ...p,
                      groups: p.config.kind === "groups" ? [] : undefined,
                      matches: [],
                      seededTeamIds: [],
                      directTeamIds: undefined,
                      advanceCount: 0,
                      internationalPlayIn: true,
                      skipped: true,
                    };
                  }
                  const playInPhase: Phase = {
                    ...p,
                    kind: structure.kind === "groups" ? "groups" : "bracket",
                    config: structure.config,
                  };
                  const seeded = phaseWithTeams(playInPhase, plan.playInTeamIds);
                  return {
                    ...seeded,
                    matches: structure.deciderLabel
                      ? renameDecider(seeded.matches, structure.deciderLabel)
                      : seeded.matches,
                    advanceCount: plan.qualifiersToMain,
                    internationalPlayIn: true,
                    skipped: false,
                  };
                }
                if (phaseIndex === plan.mainPhaseIndex) {
                  // A fase principal começa JUNTO com o play-in: os diretos
                  // entram nas vagas fixas e as vagas do play-in ficam
                  // RESERVADAS (TBD) até o classificado aparecer.
                  const reserved = plan.qualifiersToMain;
                  return {
                    ...phaseWithTeams(p, plan.directTeamIds, undefined, reserved),
                    directTeamIds: plan.directTeamIds,
                    internationalPlayIn: false,
                    skipped: false,
                  };
                }
                return phaseIndex > plan.mainPhaseIndex ? clearPhaseParticipants(p) : p;
              }),
            );
          }

          // Copa Intercontinental: reconstrói os 3 Playoffs Continentais + Mundial de 6 Times
          if (division === 1 && isIntercontinentalChampName(c.name) && divisionPool.length >= 2) {
            return {
              ...c,
              phases: buildIntercontinentalPhases(divisionPool, career),
            };
          }

          // Qualquer campeonato de 3 Stages Suíços (Rift Masters, CS2 Major ou manual):
          // #17–#32 começam no Stage 1, #9–#16 aguardam no Stage 2 e #1–#8 aguardam no Stage 3.
          const isThreeStage =
            division === 1 &&
            (isCopaGlobalChampName(c.name) || isThreeStageSwissFormat(c.phases)) &&
            divisionPool.length >= 12;
          if (isThreeStage) {
            const gameKey = (c.game ?? "lol") as "lol" | "cs2";
            if (isCopaGlobalChampName(c.name) && !isThreeStageSwissFormat(c.phases)) {
              const ledger = career[gameKey] ?? {};
              const sortedByRank = [...divisionPool].sort((a, b) => {
                const la = ledger[a.name.trim().toLowerCase()];
                const lb = ledger[b.name.trim().toLowerCase()];
                return (
                  (lb?.points ?? 0) - (la?.points ?? 0) ||
                  (lb?.rating ?? 50) - (la?.rating ?? 50) ||
                  (lb?.titles ?? 0) - (la?.titles ?? 0) ||
                  a.name.localeCompare(b.name)
                );
              });
              return {
                ...c,
                teams: sortedByRank,
                phases: buildCopaGlobalClubCupPhases(sortedByRank),
                updatedAt: Date.now(),
              };
            }
            const builtThree = buildThreeStageSwissPhases(
              c.phases,
              divisionPool,
              career,
              gameKey,
            );
            return {
              ...c,
              teams: builtThree.sortedTeams,
              phases: builtThree.phases,
              updatedAt: Date.now(),
            };
          }

          const teamIds = divisionPool.map((t) => t.id);
          return mapDivisionPhases(c, division, (phases) =>
            phases.map((p, phaseIndex) => {
              if (p.id === phaseId) {
                return {
                  ...phaseWithTeams(p, teamIds),
                  advanceCount: undefined,
                  directTeamIds: undefined,
                };
              }
              return phaseIndex > 0 ? clearPhaseParticipants(p) : p;
            }),
          );
        }),
      );
    },
    [career],
  );

  /**
   * Re-sorteia a Rodada 1 de uma fase suíça: mantém o MESMO campo de times
   * (o que já estava dentro dos confrontos, ou os times da série se vazia),
   * gera confrontos novos embaralhados e descarta qualquer rodada/resulta
   * do anterior — serves para quando o sorteio inicial veio na ordem de cadastro.
   */
  const redrawSwiss: StoreCtx["redrawSwiss"] = useCallback((championshipId, phaseId) => {
    setChampionships((prev) =>
      prev.map((c) => {
        if (c.id !== championshipId) return c;
        const division = phaseDivision(c, phaseId);
        const pool = divisionPhases(c, division);
        const phaseIdx = pool.findIndex((p) => p.id === phaseId);
        const phase = pool[phaseIdx];
        if (!phase || phase.config.kind !== "swiss") return c;
        const cfg = phase.config as SwissConfig;

        // Se existe fase anterior (ex: Play-In), descarta QUALQUER time eliminado nela!
        const prevPhase = phaseIdx > 0 ? pool[phaseIdx - 1] : undefined;
        const eliminatedInPrev = new Set<string>();
        if (prevPhase) {
          const prevIds = Array.from(
            new Set([
              ...phaseTeamIdsInOrder(prevPhase),
              ...prevPhase.matches.flatMap((m) => [m.teamAId, m.teamBId]).filter((x): x is string => !!x),
              ...(prevPhase.groups ?? []).flatMap((g) => g.teamIds),
            ]),
          );
          const prevIsPlayIn = !!prevPhase.internationalPlayIn || isPlayInPhase(prevPhase);
          const rawPrevLimit =
            prevPhase.advanceCount ??
            (prevIsPlayIn ? automaticPlayInAdvanceCount(prevIds.length) : undefined);
          const prevLimit =
            prevIsPlayIn && prevIds.length >= 2
              ? Math.max(
                  1,
                  Math.min(
                    rawPrevLimit ?? automaticPlayInAdvanceCount(prevIds.length),
                    prevIds.length - 1,
                  ),
                )
              : rawPrevLimit;
          const prevQual = isPhaseComplete(prevPhase) ? new Set(getQualifiers(prevPhase, prevLimit)) : new Set<string>();
          for (const id of prevIds) {
            if (!prevQual.has(id)) eliminatedInPrev.add(id);
          }
        }

        const field = Array.from(
          new Set(
            phase.matches
              .filter((m) => (m.round ?? 0) === 0)
              .flatMap((m) => [m.teamAId, m.teamBId])
              .filter((x): x is string => !!x && !eliminatedInPrev.has(x)),
          ),
        );
        const fallbackIds = (
          (phase.seededTeamIds && phase.seededTeamIds.length >= 2
            ? phase.seededTeamIds
            : phase.directTeamIds) ?? divisionTeams(c, division).map((t) => t.id)
        ).filter((id) => !eliminatedInPrev.has(id));
        const teamIds = field.length >= 2 ? field : fallbackIds;
        if (teamIds.length < 2) return c;
        return mapDivisionPhases(c, division, (phases) =>
          phases.map((p) =>
            p.id === phaseId
              ? { ...p, matches: generateSwissRound1(teamIds, cfg.defaultBestOf) }
              : p,
          ),
        );
      }),
    );
  }, []);

  /**
   * Sorteia aleatoriamente os times entre os grupos/conferências de uma fase de grupos,
   * evitando repetir a divisão anterior e regenerando confrontos intra e inter-conferência.
   */
  const redrawGroups: StoreCtx["redrawGroups"] = useCallback((championshipId, phaseId) => {
    setChampionships((prev) =>
      prev.map((c) => {
        if (c.id !== championshipId) return c;
        const division = phaseDivision(c, phaseId);
        const pool = divisionPhases(c, division);
        const phase = pool.find((p) => p.id === phaseId);
        if (!phase || phase.kind !== "groups" || phase.config.kind !== "groups") return c;
        const activeIds = divisionTeams(c, division).map((t) => t.id);
        const groupIds = (phase.groups ?? []).flatMap((g) => g.teamIds);
        const activeSet = new Set(activeIds);
        const targetIds =
          activeIds.length >= 2
            ? activeIds
            : groupIds.filter((id) => activeSet.size === 0 || activeSet.has(id));
        if (targetIds.length < 2) return c;

        return {
          ...mapDivisionPhases(c, division, (phases) =>
            phases.map((p) =>
              p.id === phaseId
                ? redrawPhaseGroups(p, targetIds, {
                    conferencesEnabled: division === 1 ? c.conferencesEnabled : false,
                  })
                : p,
            ),
          ),
          updatedAt: Date.now(),
        };
      }),
    );
  }, []);

  const updateTeam = useCallback((championshipId: string, incoming: Team) => {
    // Time nomeado e ainda sem elenco ganha o banco real (casa pelo nome) —
    // digitar "T1" já traz o elenco real da T1. Elenco existente nunca é
    // sobrescrito (as edições do usuário mandam).
    const team: Team =
      !incoming.roster?.length && incoming.name.trim()
        ? { ...incoming, roster: ensureRoster(incoming) }
        : incoming;
    setChampionships((prev) =>
      prev.map((c) => {
        if (c.id !== championshipId) return c;
        if (c.teams.some((t) => t.id === team.id)) {
          return { ...c, teams: c.teams.map((t) => (t.id === team.id ? team : t)) };
        }
        if (c.serieB?.teams.some((t) => t.id === team.id)) {
          return {
            ...c,
            serieB: {
              ...c.serieB,
              teams: c.serieB.teams.map((t) => (t.id === team.id ? team : t)),
            },
          };
        }
        return c;
      }),
    );
  }, []);

  const controlTeamRoster = useCallback<StoreCtx["controlTeamRoster"]>(
    (game, teamName, nextRoster, opts) => {
      const targetKey = normKey(teamName);
      const removeKey = opts?.removePlayerIgnFromOthers?.trim().toLowerCase() || "";
      const starterIgns = nextRoster.filter((p) => !p.sub).map((p) => p.ign);

      setChampionships((prev) => {
        // Descobre clubes anteriores do jogador contratado (e preserva seu teamHistory acumulado)
        const prevClubsForMoved: string[] = [];
        let prevHistForMoved: string[] | undefined;
        if (removeKey) {
          for (const ch of prev) {
            if ((ch.game ?? "lol") !== game) continue;
            for (const tm of [...ch.teams, ...(ch.serieB?.teams ?? [])]) {
              const found = (tm.roster ?? []).find(
                (p) => p.ign.trim().toLowerCase() === removeKey,
              );
              if (found) {
                if (normKey(tm.name) !== targetKey) prevClubsForMoved.push(tm.name);
                prevHistForMoved = mergePlayerTeamHistory(prevHistForMoved, found.teamHistory);
              }
            }
          }
        }

        const rosterWithHistory =
          removeKey
            ? nextRoster.map((p) =>
                p.ign.trim().toLowerCase() === removeKey
                  ? appendPlayerTeamHistory(
                      {
                        ...p,
                        teamHistory: mergePlayerTeamHistory(prevHistForMoved, p.teamHistory),
                      },
                      ...prevClubsForMoved,
                      teamName,
                    )
                  : p,
              )
            : nextRoster;

        return prev.map((c) => {
          if ((c.game ?? "lol") !== game) return c;
          const allTeams = [...c.teams, ...(c.serieB?.teams ?? [])];
          const usedIgns = new Set<string>();
          for (const teamItem of allTeams) {
            for (const p of teamItem.roster ?? []) usedIgns.add(normKey(p.ign));
          }
          for (const p of rosterWithHistory) usedIgns.add(normKey(p.ign));

          const patchTeams = (teams: Team[]) =>
            teams.map((t) => {
              if (normKey(t.name) === targetKey) {
                const nextStarters = rosterWithHistory.filter((p) => !p.sub);
                const prevStarters = (t.roster ?? []).filter((p) => !p.sub);
                const teamReg = t.region || c.region;
                const prevId = getLocalIdentityStatus(prevStarters, teamReg);
                const nextId = getLocalIdentityStatus(nextStarters, teamReg);
                const culturePenalty =
                  nextId.importsCount > prevId.importsCount && nextId.cultureDelta < 0
                    ? nextId.cultureDelta
                    : 0;
                return {
                  ...t,
                  roster: rosterWithHistory,
                  manualRoster: true,
                  players: starterIgns.length > 0 ? starterIgns : rosterWithHistory.map((p) => p.ign),
                  synergy: Math.max(0, (t.synergy ?? 15) - 5),
                  culture: Math.max(10, Math.min(100, (t.culture ?? 50) + culturePenalty)),
                };
              }
              if (removeKey && t.roster?.some((p) => p.ign.trim().toLowerCase() === removeKey)) {
                const filtered = t.roster.filter((p) => p.ign.trim().toLowerCase() !== removeKey);
                const patchedSeller: Team = {
                  ...t,
                  roster: filtered,
                  players: filtered.filter((p) => !p.sub).map((p) => p.ign),
                };
                return fillMissingStarterRoles(patchedSeller, c.region, usedIgns, `hire:${c.id}`);
              }
              return t;
            });

          return {
            ...c,
            teams: patchTeams(c.teams),
            serieB: c.serieB ? { ...c.serieB, teams: patchTeams(c.serieB.teams) } : undefined,
            updatedAt: Date.now(),
          };
        });
      });

      // Se um clube escalou 4+ estrangeiros (imports) titulares, a Riot pode intervir sozinha
      const matchChamp = championshipsRef.current.find(
        (c) =>
          (c.game ?? "lol") === game &&
          [...c.teams, ...(c.serieB?.teams ?? [])].some((t) => normKey(t.name) === targetKey),
      );
      const matchTeam = matchChamp
        ? [...matchChamp.teams, ...(matchChamp.serieB?.teams ?? [])].find(
            (t) => normKey(t.name) === targetKey,
          )
        : undefined;
      const teamRegion = matchTeam?.region || matchChamp?.region;
      const idStatus = getLocalIdentityStatus(
        nextRoster.filter((p) => !p.sub),
        teamRegion,
      );
      if (idStatus.importsCount >= 4) {
        triggerRiotRef.current(
          `Clube ${teamName} montou escalação com ${idStatus.importsCount}/5 estrangeiros (imports) titulares`,
          game,
          { force: true },
        );
      }
    },
    [],
  );

  const claimControlledClub = useCallback<StoreCtx["claimControlledClub"]>(
    (game, team, isSerieB = false) => {
      let claimed = false;
      setCareer((prev) => {
        if (prev.controlledClub) return prev;
        claimed = true;
        return {
          ...prev,
          controlledClub: initControlledClub(game, team, isSerieB, prev),
        };
      });
      return claimed;
    },
    [],
  );

  const releaseControlledClub = useCallback(() => {
    setCareer((prev) => {
      if (!prev.controlledClub) return prev;
      const { controlledClub: _removed, ...rest } = prev;
      return rest;
    });
  }, []);

  const adjustControlledCash = useCallback<StoreCtx["adjustControlledCash"]>((delta, label) => {
    setCareer((prev) => {
      if (!prev.controlledClub) return prev;
      return {
        ...prev,
        controlledClub: addClubCashDelta(prev.controlledClub, delta, label),
      };
    });
  }, []);

  const donateToSerieBTeam = useCallback<StoreCtx["donateToSerieBTeam"]>(
    ({ targetTeamName, amountK, game, championshipId }) => {
      const club = careerRef.current.controlledClub;
      const amount = Math.round(amountK);
      if (!club || !Number.isFinite(amount) || amount <= 0) return false;
      if (club.cash < amount) {
        toast.error("Caixa insuficiente para essa doação.");
        return false;
      }
      const targetKey = normClubKey(targetTeamName);
      if (!targetKey || targetKey === normClubKey(club.teamName)) return false;
      const targetGame = game ?? club.game;

      // Confirma que o alvo existe na Série B de pelo menos um campeonato do mesmo jogo
      let resolvedName = targetTeamName.trim();
      const existsInSerieB = championshipsRef.current.some(
        (c) =>
          (c.game ?? "lol") === targetGame &&
          c.serieB?.teams.some((t) => {
            if (normClubKey(t.name) === targetKey) {
              resolvedName = t.name;
              return true;
            }
            return false;
          }),
      );
      if (!existsInSerieB) {
        toast.error("Time não encontrado na Série B.");
        return false;
      }

      setCareer((prev) => {
        if (!prev.controlledClub || prev.controlledClub.cash < amount) return prev;
        return {
          ...prev,
          controlledClub: addClubCashDelta(
            prev.controlledClub,
            -amount,
            `Doação para ${resolvedName} (Série B)`,
          ),
        };
      });

      // Fair Play Financeiro (FFP — Decreto Riot Global #2):
      // Aporte efetivo na Série B limitado a $5.000k ($5M); 50% do excedente vira
      // Fundo de Solidariedade distribuído igualmente entre os clubes da Série A da liga.
      const serieBCreditK = Math.min(amount, SERIE_B_FFP_CAP_K);
      const ffpExcessK = Math.max(0, amount - SERIE_B_FFP_CAP_K);
      const solidarityPoolK = Math.round(ffpExcessK * 0.5);
      const donorKey = normClubKey(club.teamName);
      let solidarityPerSerieAK = 0;

      const credited = championshipsRef.current.map((c) => {
        if ((c.game ?? "lol") !== targetGame || !c.serieB) return c;
        const hasTarget = c.serieB.teams.some((t) => normClubKey(t.name) === targetKey);
        if (!hasTarget) return c;

        const nextSerieBTeams = c.serieB.teams.map((t) => {
          if (normClubKey(t.name) !== targetKey) return t;
          const currentBudget = getTeamBaseBudget(
            t,
            c.region,
            false,
            true,
            careerRef.current,
            targetGame,
          );
          return {
            ...t,
            budget: currentBudget + serieBCreditK,
            culture: Math.min(95, (t.culture ?? 50) + 3),
          };
        });

        let nextSerieATeams = c.teams;
        const extraNews = [];
        if (solidarityPoolK > 0) {
          const eligibleA = c.teams.filter((t) => normClubKey(t.name) !== donorKey);
          if (eligibleA.length > 0) {
            const share = Math.max(1, Math.round(solidarityPoolK / eligibleA.length));
            solidarityPerSerieAK = share;
            nextSerieATeams = c.teams.map((t) => {
              if (normClubKey(t.name) === donorKey) return t;
              const curBudgetA = getTeamBaseBudget(
                t,
                c.region,
                false,
                false,
                careerRef.current,
                targetGame,
              );
              return { ...t, budget: curBudgetA + share };
            });
            extraNews.push({
              id: uid(),
              headline: `⚖️ FAIR PLAY FINANCEIRO (FFP): Aporte de $${amount.toLocaleString("pt-BR")}k passou do teto de $${SERIE_B_FFP_CAP_K.toLocaleString("pt-BR")}k na Série B — cada clube da Série A recebeu +$${share.toLocaleString("pt-BR")}k de Fundo de Solidariedade!`,
              fromTeam: "Riot Global (FFP)",
              toTeam: "Clubes da Série A",
              playerIgn: "Fundo FFP",
              role: "mid" as const,
              kind: "signing" as const,
              value: solidarityPoolK,
              date: new Date().toISOString(),
            });
          }
        }

        const donationNews = {
          id: uid(),
          headline:
            ffpExcessK > 0
              ? `💸 APORTE SOLIDÁRIO (FFP): ${club.teamName} doou $${amount.toLocaleString("pt-BR")}k — ${resolvedName} (Série B) recebeu o teto de $${serieBCreditK.toLocaleString("pt-BR")}k.`
              : `💸 APORTE SOLIDÁRIO: ${club.teamName} doou $${serieBCreditK.toLocaleString("pt-BR")}k para o orçamento de contratações da ${resolvedName} (Série B)!`,
          fromTeam: club.teamName,
          toTeam: resolvedName,
          playerIgn: "Aporte Financeiro",
          role: "mid" as const,
          kind: "signing" as const,
          value: serieBCreditK,
          date: new Date().toISOString(),
        };
        return {
          ...c,
          teams: nextSerieATeams,
          serieB: { ...c.serieB, teams: nextSerieBTeams },
          transferHistory: [donationNews, ...extraNews, ...(c.transferHistory ?? [])].slice(0, 40),
          updatedAt: Date.now(),
        };
      });

      const rebuild = runImmediateDonationRebuild({
        championships: credited,
        championshipId,
        targetTeamName: resolvedName,
        amountK: serieBCreditK,
        game: targetGame,
        career: careerRef.current,
        controlledTeamName: club.teamName,
      });
      const finalChamps = rebuild.updatedChampionships.map((item) =>
        ensureCompleteChampionshipRosters(item, club.teamName),
      );
      championshipsRef.current = finalChamps;
      setChampionships(finalChamps);

      const ffpNote =
        solidarityPerSerieAK > 0
          ? ` (FFP: teto $${serieBCreditK.toLocaleString("pt-BR")}k na B · +$${solidarityPerSerieAK.toLocaleString("pt-BR")}k p/ cada clube da Série A)`
          : "";

      toast.success(`💸 Doação enviada para ${resolvedName}!`, {
        description:
          rebuild.signedNames.length > 0
            ? `$${amount.toLocaleString("pt-BR")}k enviados${ffpNote} · Reforma: ${rebuild.signedNames.join(", ")}.`
            : `$${serieBCreditK.toLocaleString("pt-BR")}k creditados na ${resolvedName}${ffpNote}.`,
        duration: 7000,
      });
      return true;
    },
    [],
  );

  const dismissClubAlert = useCallback<StoreCtx["dismissClubAlert"]>((alertId) => {
    setCareer((prev) => {
      if (!prev.controlledClub) return prev;
      return {
        ...prev,
        controlledClub: {
          ...prev.controlledClub,
          alerts: prev.controlledClub.alerts.filter((a) => a.id !== alertId),
        },
      };
    });
  }, []);

  const completePlayerSale = useCallback<StoreCtx["completePlayerSale"]>((params) => {
    const club = careerRef.current.controlledClub;
    if (!club) return false;
    const { playerIgn, buyerTeamName, amountK, sellOnPct = 0, bonusK = 0, offerId } = params;
    const game = club.game;
    const myKey = normClubKey(club.teamName);
    const buyerKey = normClubKey(buyerTeamName);
    const pKey = normClubKey(playerIgn);

    setChampionships((prev) => {
      let soldPlayer: Player | undefined;
      for (const c of prev) {
        if ((c.game ?? "lol") !== game) continue;
        for (const t of [...c.teams, ...(c.serieB?.teams ?? [])]) {
          if (normClubKey(t.name) === myKey) {
            const found = (t.roster ?? ensureRoster(t) ?? []).find(
              (p) => normClubKey(p.ign) === pKey,
            );
            if (found) {
              soldPlayer = { ...found };
              break;
            }
          }
        }
        if (soldPlayer) break;
      }

      const clauseBits: string[] = [];
      if (sellOnPct > 0) clauseBits.push(`${sellOnPct}% revenda`);
      if (bonusK > 0) clauseBits.push(`+$${bonusK}k bônus`);
      const clauseSuffix = clauseBits.length > 0 ? ` (${clauseBits.join(" · ")})` : "";

      return prev.map((c) => {
        if ((c.game ?? "lol") !== game) return c;
        const patchList = (teams: Team[]) =>
          teams.map((t) => {
            if (normClubKey(t.name) === myKey) {
              const baseRoster = t.roster ?? ensureRoster(t) ?? [];
              const nextRoster = baseRoster.filter((p) => normClubKey(p.ign) !== pKey);
              return {
                ...t,
                roster: nextRoster,
                manualRoster: true,
                players: nextRoster.filter((p) => !p.sub).map((p) => p.ign),
              };
            }
            if (normClubKey(t.name) === buyerKey && soldPlayer) {
              const cur = [...(t.roster ?? ensureRoster(t) ?? [])];
              if (!cur.some((p) => normClubKey(p.ign) === pKey)) {
                const existingStarterIdx = cur.findIndex(
                  (p) => !p.sub && p.role === soldPlayer!.role,
                );
                const soldOvr = playerOverall(soldPlayer);
                const shouldStart =
                  existingStarterIdx === -1 ||
                  soldOvr >= playerOverall(cur[existingStarterIdx]);
                if (shouldStart && existingStarterIdx >= 0) {
                  cur[existingStarterIdx] = { ...cur[existingStarterIdx], sub: true };
                }
                const joined: Player = appendPlayerTeamHistory(
                  {
                    ...soldPlayer,
                    id: uid(),
                    sub: !shouldStart,
                    contractSplits: 2,
                  },
                  club.teamName,
                  buyerTeamName,
                );
                const nextRoster = [...cur, joined];
                return {
                  ...t,
                  roster: nextRoster,
                  manualRoster: true,
                  players: nextRoster.filter((p) => !p.sub).map((p) => p.ign),
                };
              }
            }
            return t;
          });
        const involves = [...c.teams, ...(c.serieB?.teams ?? [])].some(
          (t) => normClubKey(t.name) === myKey || normClubKey(t.name) === buyerKey,
        );
        const newsItem =
          involves && soldPlayer
            ? {
                id: uid(),
                headline: `💼 VENDA NEGOCIADA: ${club.teamName} vendeu ${soldPlayer.ign} para ${buyerTeamName} por $${amountK}k${clauseSuffix}!`,
                fromTeam: club.teamName,
                toTeam: buyerTeamName,
                playerIgn: soldPlayer.ign,
                role: soldPlayer.role,
                kind: "signing" as const,
                date: new Date().toISOString(),
              }
            : null;
        return {
          ...c,
          teams: patchList(c.teams),
          serieB: c.serieB ? { ...c.serieB, teams: patchList(c.serieB.teams) } : undefined,
          transferHistory: newsItem
            ? [newsItem, ...(c.transferHistory ?? [])].slice(0, 40)
            : c.transferHistory,
          updatedAt: Date.now(),
        };
      });
    });

    const clauseDesc = [
      sellOnPct > 0 ? `${sellOnPct}% revenda` : "",
      bonusK > 0 ? `+$${bonusK}k metas` : "",
    ]
      .filter(Boolean)
      .join(" · ");

    setCareer((prev) => {
      if (!prev.controlledClub) return prev;
      let updatedClub = {
        ...prev.controlledClub,
        offers: offerId
          ? prev.controlledClub.offers.filter((o) => o.id !== offerId)
          : prev.controlledClub.offers.filter((o) => normClubKey(o.playerIgn) !== pKey),
      };
      updatedClub = addClubCashDelta(
        updatedClub,
        amountK,
        `Venda negociada: ${playerIgn} → ${buyerTeamName}${clauseDesc ? ` (${clauseDesc})` : ""}`,
      );
      return { ...prev, controlledClub: updatedClub };
    });

    toast.success(`💼 ${playerIgn} vendido para ${buyerTeamName} por $${amountK}k!`, {
      description: clauseDesc ? `Cláusulas fechadas: ${clauseDesc}.` : "Valor creditado no caixa do clube.",
    });
    return true;
  }, []);

  const respondClubOffer = useCallback<StoreCtx["respondClubOffer"]>(
    (offerId, accept) => {
      const club = careerRef.current.controlledClub;
      if (!club) return;
      const offer = club.offers.find((o) => o.id === offerId);
      if (!offer) return;

      const game = club.game;
      const myKey = normClubKey(club.teamName);
      const pKey = normClubKey(offer.playerIgn);

      if (accept) {
        const buyerKey = normClubKey(offer.fromTeamName);
        setChampionships((prev) => {
          // 1) Localiza o objeto completo do jogador vendido ANTES de iterar os times/ligas
          // (evita falhar quando o time comprador aparece antes do vendedor no array ou em outra liga)
          let soldPlayer: Player | undefined;
          for (const c of prev) {
            if ((c.game ?? "lol") !== game) continue;
            for (const t of [...c.teams, ...(c.serieB?.teams ?? [])]) {
              if (normClubKey(t.name) === myKey) {
                const found = (t.roster ?? ensureRoster(t) ?? []).find(
                  (p) => normClubKey(p.ign) === pKey,
                );
                if (found) {
                  soldPlayer = { ...found };
                  break;
                }
              }
            }
            if (soldPlayer) break;
          }

          return prev.map((c) => {
            if ((c.game ?? "lol") !== game) return c;
            const patchList = (teams: Team[]) =>
              teams.map((t) => {
                if (normClubKey(t.name) === myKey) {
                  const baseRoster = t.roster ?? ensureRoster(t) ?? [];
                  const nextRoster = baseRoster.filter((p) => normClubKey(p.ign) !== pKey);
                  return {
                    ...t,
                    roster: nextRoster,
                    manualRoster: true,
                    players: nextRoster.filter((p) => !p.sub).map((p) => p.ign),
                  };
                }
                if (normClubKey(t.name) === buyerKey && soldPlayer) {
                  const cur = [...(t.roster ?? ensureRoster(t) ?? [])];
                  if (!cur.some((p) => normClubKey(p.ign) === pKey)) {
                    const existingStarterIdx = cur.findIndex(
                      (p) => !p.sub && p.role === soldPlayer!.role,
                    );
                    const soldOvr = playerOverall(soldPlayer);
                    const shouldStart =
                      existingStarterIdx === -1 ||
                      soldOvr >= playerOverall(cur[existingStarterIdx]);
                    if (shouldStart && existingStarterIdx >= 0) {
                      cur[existingStarterIdx] = { ...cur[existingStarterIdx], sub: true };
                    }
                    const joined: Player = appendPlayerTeamHistory(
                      {
                        ...soldPlayer,
                        id: uid(),
                        sub: !shouldStart,
                        contractSplits: 2,
                      },
                      club.teamName,
                      offer.fromTeamName,
                    );
                    const nextRoster = [...cur, joined];
                    return {
                      ...t,
                      roster: nextRoster,
                      manualRoster: true,
                      players: nextRoster.filter((p) => !p.sub).map((p) => p.ign),
                    };
                  }
                }
                return t;
              });
            return {
              ...c,
              teams: patchList(c.teams),
              serieB: c.serieB ? { ...c.serieB, teams: patchList(c.serieB.teams) } : undefined,
              updatedAt: Date.now(),
            };
          });
        });

        setCareer((prev) => {
          if (!prev.controlledClub) return prev;
          let updatedClub = {
            ...prev.controlledClub,
            offers: prev.controlledClub.offers.filter((o) => o.id !== offerId),
          };
          updatedClub = addClubCashDelta(
            updatedClub,
            offer.amount,
            `Venda de ${offer.playerIgn} → ${offer.fromTeamName}`,
          );
          return { ...prev, controlledClub: updatedClub };
        });
      } else {
        // Recusar proposta: jogador pode ficar insatisfeito se era clube maior ou estrela
        const willBeUnhappy = offer.isBiggerClub || Math.random() < 0.45;
        if (willBeUnhappy) {
          setChampionships((prev) =>
            prev.map((c) => {
              if ((c.game ?? "lol") !== game) return c;
              const dropCulture = (teams: Team[]) =>
                teams.map((t) =>
                  normClubKey(t.name) === myKey
                    ? { ...t, culture: Math.max(15, (t.culture ?? 50) - 4) }
                    : t,
                );
              return {
                ...c,
                teams: dropCulture(c.teams),
                serieB: c.serieB ? { ...c.serieB, teams: dropCulture(c.serieB.teams) } : undefined,
              };
            }),
          );
        }

        setCareer((prev) => {
          if (!prev.controlledClub) return prev;
          const nextAlerts = willBeUnhappy
            ? [
                {
                  id: uid(),
                  kind: "rejected_offer" as const,
                  playerIgn: offer.playerIgn,
                  title: `${offer.playerIgn} frustrado`,
                  message: `${offer.playerIgn} queria ouvir a proposta de ${offer.fromTeamName} ($${offer.amount}k) e o vestiário sentiu a recusa.`,
                  createdAt: new Date().toISOString(),
                },
                ...prev.controlledClub.alerts,
              ].slice(0, 6)
            : prev.controlledClub.alerts;

          return {
            ...prev,
            controlledClub: {
              ...prev.controlledClub,
              offers: prev.controlledClub.offers.filter((o) => o.id !== offerId),
              alerts: nextAlerts,
            },
          };
        });
      }
    },
    [],
  );

  const assignSlotTeam: StoreCtx["assignSlotTeam"] = useCallback(
    (championshipId, phaseId, matchId, slot, newTeamId) => {
      setChampionships((prev) =>
        prev.map((c) => {
          if (c.id !== championshipId) return c;
          const division = phaseDivision(c, phaseId);
          return mapDivisionPhases(c, division, (phases) =>
            phases.map((p) => {
              if (p.id !== phaseId) return p;
              const matches = p.matches.map((m) => ({ ...m }));
              const target = matches.find((m) => m.id === matchId);
              if (!target) return p;
              const oldTeamId = slot === "A" ? target.teamAId : target.teamBId;
              if (oldTeamId === newTeamId) return p;
              // find where the new team currently sits (same round if bracket)
              const donor = matches.find(
                (m) =>
                  m.id !== matchId &&
                  (p.kind !== "bracket" || (m.round ?? 0) === (target.round ?? 0)) &&
                  (m.teamAId === newTeamId || m.teamBId === newTeamId),
              );
              // also handle new team being in the other slot of the same match
              if (target.teamAId === newTeamId || target.teamBId === newTeamId) {
                if (target.teamAId === newTeamId) target.teamAId = oldTeamId ?? null;
                if (target.teamBId === newTeamId) target.teamBId = oldTeamId ?? null;
              } else if (donor) {
                if (donor.teamAId === newTeamId) donor.teamAId = oldTeamId ?? null;
                else if (donor.teamBId === newTeamId) donor.teamBId = oldTeamId ?? null;
                donor.winnerId = null;
                donor.scoreA = undefined;
                donor.scoreB = undefined;
              }
              if (slot === "A") target.teamAId = newTeamId;
              else target.teamBId = newTeamId;
              target.winnerId = null;
              target.scoreA = undefined;
              target.scoreB = undefined;
              return { ...p, matches };
            }),
          );
        }),
      );
    },
    [],
  );

  const addTeamsToDivision = useCallback(
    (championshipId: string, teams: Team[], division: Division) => {
      setChampionships((prev) =>
        prev.map((c) => {
          if (c.id !== championshipId) return c;
          if (division === 2) {
            const serieB = ensureSerieB(c);
            return { ...c, serieB: { ...serieB, teams: [...serieB.teams, ...teams] } };
          }
          const nextTeams = [...c.teams, ...teams];
          if (
            isIntercontinentalChampName(c.name) &&
            nextTeams.length >= 2 &&
            !c.phases.some((p) => p.matches.some((m) => !!m.winnerId))
          ) {
            return {
              ...c,
              teams: nextTeams,
              phases: buildIntercontinentalPhases(nextTeams, careerRef.current),
            };
          }
          return { ...c, teams: nextTeams };
        }),
      );
    },
    [],
  );

  const setupSerieB: StoreCtx["setupSerieB"] = useCallback((championshipId, teams) => {
    if (teams.length === 0) return;
    setChampionships((prev) =>
      prev.map((c) => {
        if (c.id !== championshipId) return c;
        const norm = (s: string) =>
          s
            .trim()
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "");
        const existing = new Set([...c.teams, ...(c.serieB?.teams ?? [])].map((t) => norm(t.name)));
        const newTeams = teams.filter((t) => !existing.has(norm(t.name)));
        if (newTeams.length === 0) return c;

        const serieB = c.serieB ?? { teams: [], phases: [] };
        // Se a Série B ainda não tem fases, cria a estrutura padrão
        // (Grupos turno único Bo1 · top 4 → Playoffs 4 vagas).
        const phases: Phase[] =
          serieB.phases.length > 0
            ? serieB.phases
            : [
                {
                  id: uid(),
                  name: "Fase de Grupos",
                  kind: "groups",
                  config: {
                    kind: "groups",
                    groupCount: 1,
                    doubleRoundRobin: false,
                    bestOf: 1,
                    qualifiersPerGroup: 4,
                  } as GroupsConfig,
                  matches: [],
                },
                {
                  id: uid(),
                  name: "Playoffs",
                  kind: "bracket",
                  config: {
                    kind: "bracket",
                    slots: 4,
                    type: "single",
                    defaultBestOf: 3,
                    finalBestOf: 5,
                    bracketReset: false,
                    mode: "auto",
                  } as PlayoffsConfig,
                  matches: [],
                },
              ];

        return {
          ...c,
          hasSecondDivision: true,
          serieB: {
            ...serieB,
            teams: [...serieB.teams, ...newTeams],
            phases,
          },
        };
      }),
    );
  }, []);

  const clearSerieB: StoreCtx["clearSerieB"] = useCallback((championshipId) => {
    setChampionships((prev) =>
      prev.map((c) => {
        if (c.id !== championshipId) return c;
        if (!c.serieB) return c;
        // Arquiva os times da Série B: a história deles (confrontos, ranking)
        // não desaparece por a liga ter sido apagada.
        const archived = [
          ...(c.formerTeams ?? []).filter((t) => !c.serieB!.teams.some((x) => x.id === t.id)),
          ...c.serieB.teams,
        ];
        return { ...c, formerTeams: archived, serieB: undefined };
      }),
    );
  }, []);

  const setupPromotion: StoreCtx["setupPromotion"] = useCallback((championshipId) => {
    setChampionships((prev) =>
      prev.map((rawChamp) => {
        if (rawChamp.id !== championshipId || rawChamp.promotion || !rawChamp.serieB) return rawChamp;
        const meritRes = evaluateFranchiseMerit(rawChamp);
        const c = meritRes.championship;
        if (!c.serieB) return c;
        if (meritRes.triggeredChallenge) {
          toast.warning("🔥 Pressão por Justiça na Liga!", {
            description: meritRes.triggeredChallenge.reason,
            duration: 8000,
          });
        }

        // Novo formato direto: os 3 últimos da Série A caem direto para a Série B,
        // e os 3 primeiros da Série B sobem direto para a Série A!
        const bottom3A = seriesBottomN(c.phases, c.teams, 3);
        const top3B = seriesRanking(c.serieB.phases, c.serieB.teams).slice(0, bottom3A.length);
        const swapCount = Math.min(bottom3A.length, top3B.length);
        if (swapCount === 0) return c;

        const relegated = bottom3A.slice(0, swapCount).map((t) => ({
          ...t,
          monthlyRevenueM: 5,
          parachuteActive: true,
        }));
        const promoted = top3B.slice(0, swapCount).map((t) => ({
          ...t,
          monthlyRevenueM: 17,
          parachuteActive: false,
        }));
        const relegatedIds = new Set(relegated.map((t) => t.id));
        const promotedIds = new Set(promoted.map((t) => t.id));

        let nextTeamsA: Team[] = [
          ...c.teams
            .filter((t) => !relegatedIds.has(t.id))
            .map((t) => ({ ...t, monthlyRevenueM: 17, parachuteActive: false })),
          ...promoted.filter((t) => !c.teams.some((a) => a.id === t.id)),
        ];
        let nextTeamsB: Team[] = [
          // Paraquedas vale só 1 split: quem já estava na Série B e não subiu volta para a cota de 2M/mês (~24M/ano)
          ...c.serieB.teams
            .filter((t) => !promotedIds.has(t.id))
            .map((t) => ({
              ...t,
              monthlyRevenueM: 2,
              parachuteActive: false,
            })),
          ...relegated.filter((t) => !c.serieB!.teams.some((b) => b.id === t.id)),
        ];

        const relReaction = processRelegationMarketReactions({
          teamsA: nextTeamsA,
          teamsB: nextTeamsB,
          relegatedTeamIds: relegated.map((t) => t.id),
          region: c.region || "CBLOL",
          game: (c.game ?? "lol") as GameId,
          career: careerRef.current,
          controlledTeamName: careerRef.current.controlledClub?.teamName,
          retiredIgns: collectRetiredIgns(prev, (c.game ?? "lol") as GameId),
        });
        nextTeamsA = relReaction.teamsA;
        nextTeamsB = relReaction.teamsB;

        toast.success(`⬆️⬇️ Promoção & Rebaixamento (${swapCount} sobem · ${swapCount} descem)!`, {
          description: `Subiram: ${promoted.map((t) => t.name).join(", ")} · Caíram: ${relegated.map((t) => t.name).join(", ")}`,
          duration: 7500,
        });

        const nowIso = new Date().toISOString();
        const splitLabel = c.season || "Split Atual";
        const gameKey = (c.game ?? "lol") as GameId;
        const moveEvents: PromotionRecord[] = [
          ...promoted.map((t) => ({
            id: `move-${c.id}-${splitLabel}-${t.name.trim().toLowerCase()}-promoted`,
            game: gameKey,
            champName: c.name,
            splitLabel,
            teamName: t.name,
            teamTag: t.tag,
            kind: "promoted" as const,
            at: nowIso,
          })),
          ...relegated.map((t) => ({
            id: `move-${c.id}-${splitLabel}-${t.name.trim().toLowerCase()}-relegated`,
            game: gameKey,
            champName: c.name,
            splitLabel,
            teamName: t.name,
            teamTag: t.tag,
            kind: "relegated" as const,
            at: nowIso,
          })),
        ];
        setCareer((prevCareer) => recordPromotionEventsInCareer(prevCareer, moveEvents));

        return {
          ...c,
          teams: nextTeamsA,
          serieB: { ...c.serieB, teams: nextTeamsB },
          transferHistory:
            relReaction.news.length > 0
              ? [...relReaction.news, ...(c.transferHistory ?? [])].slice(0, 40)
              : c.transferHistory,
          promotion: {
            format: "direct",
            matches: [],
            directPromotedIds: promoted.map((t) => t.id),
            directRelegatedIds: relegated.map((t) => t.id),
          },
        };
      }),
    );
  }, []);

  const setPromotionResult: StoreCtx["setPromotionResult"] = useCallback(
    (championshipId, matchId, winnerId, score) => {
      setChampionships((prev) =>
        prev.map((c) => {
          if (c.id !== championshipId || !c.promotion) return c;
          const oldMatch = c.promotion.matches.find((m) => m.id === matchId);
          const hadResult = !!oldMatch?.winnerId;
          const prevEffect = oldMatch?.formEffect;

          let matches = c.promotion.matches.map((m) =>
            m.id === matchId ? { ...m, winnerId, scoreA: score?.a, scoreB: score?.b } : m,
          );
          // Avança a chave: Fase Suíça (Franquias) ou eliminação dupla GSL (clássico).
          const src = matches.find((m) => m.id === matchId);
          if (c.promotion.format === "swiss" && c.promotion.swissConfig) {
            const editedRound = hadResult ? (src?.round ?? 0) : undefined;
            matches = syncSwiss(matches, c.promotion.swissConfig, editedRound);
          } else if (src && (src.nextMatchId || src.loserNextMatchId)) {
            matches = propagateBracketWinner(matches, matchId);
          }

          let momentum = c.momentum ?? {};
          let log = c.momentumLog ?? [];
          if (hadResult && prevEffect) {
            const reverted = revertMatchEffects({
              momentum,
              log,
              formEffect: prevEffect,
              match: { ...oldMatch!, winnerId: null },
            });
            momentum = reverted.momentum;
            log = reverted.log;
          }
          let updatedChamp = c;
          const newMatch = matches.find((m) => m.id === matchId);
          if (winnerId && newMatch?.teamAId && newMatch.teamBId && !newMatch.bye) {
            // Cada time carrega o aproveitamento da sua série de origem.
            const recA = seasonRecords(c.phases);
            const recB = seasonRecords(c.serieB?.phases ?? []);
            const records = new Map([...recA, ...recB]);
            const allTeams = [...c.teams, ...(c.serieB?.teams ?? [])];
            const teamOf = (id: string) => allTeams.find((t) => t.id === id);
            const careerGame = (c.game ?? "lol") as "lol" | "cs2";
            const effect = applyMatchEffects({
              momentum,
              log,
              records,
              match: newMatch,
              division: "play-in",
              teamName: (id) => teamOf(id)?.name ?? "time",
              psychology: (id) => {
                const team = teamOf(id);
                if (!team) return { clutch: 60, culture: 50 };
                const starters = pickStarters(ensureRoster(team) ?? []);
                const clutch = starters.length
                  ? starters.reduce((s, p) => s + p.attrs.clutch, 0) / starters.length
                  : 60;
                return { clutch, culture: team.culture ?? 50 };
              },
              strength: (id) => {
                const team = teamOf(id);
                if (!team) return 50;
                const ledgerRating = team.name
                  ? (careerRef.current[careerGame]?.[team.name.trim().toLowerCase()]?.rating ?? 50)
                  : 50;
                return effectiveRating(
                  ledgerRating,
                  ensureRoster(team),
                  team.synergy,
                  team.culture,
                );
              },
            });
            matches = matches.map((m) =>
              m.id === matchId ? { ...m, formEffect: effect.formEffect } : m,
            );
            momentum = effect.momentum;
            log = effect.log;

            // Evolução de jogadores nas séries do Play-In (sparring contra times da Série A + peso de playoff)!
            if (!hadResult) {
              const loserTeamId = winnerId === newMatch.teamAId ? newMatch.teamBId : newMatch.teamAId;
              const winnerTeam = teamOf(winnerId);
              const loserTeam = teamOf(loserTeamId);
              const playerDeltas = matchPlayerDeltas({
                winnerRoster: winnerTeam ? ensureRoster(winnerTeam) : undefined,
                loserRoster: loserTeam ? ensureRoster(loserTeam) : undefined,
                isPlayoff: true,
                isIntl: false,
                isFinal: false,
              });
              if (Object.keys(playerDeltas).length > 0) {
                updatedChamp = mapLiveRosters(updatedChamp, (roster) =>
                  applyPlayerDeltas(roster, playerDeltas),
                );
              }
            }
          }
          // Aplica promoção e rebaixamento AUTOMATICAMENTE assim que o play-in termina!
          let nextTeamsA = updatedChamp.teams;
          let nextSerieB = updatedChamp.serieB;
          if (updatedChamp.serieB) {
            const outcome = promotionOutcome(matches, c.promotion.swissConfig);
            if (outcome && outcome.qualified.length > 0) {
              const participantIds = new Set(
                matches
                  .flatMap((m) => [m.teamAId, m.teamBId])
                  .filter((id): id is string => !!id),
              );
              const allPool = [...updatedChamp.teams, ...updatedChamp.serieB.teams];
              const byId = new Map(allPool.map((t) => [t.id, t]));
              const qualifiedTeams = outcome.qualified
                .map((id) => byId.get(id))
                .filter((t): t is Team => !!t);
              const eliminatedTeams = outcome.eliminated
                .map((id) => byId.get(id))
                .filter((t): t is Team => !!t);

              const changed =
                qualifiedTeams.some((t) => !updatedChamp.teams.some((a) => a.id === t.id)) ||
                eliminatedTeams.some((t) => !updatedChamp.serieB!.teams.some((b) => b.id === t.id));

              const newlyRelegatedIds = eliminatedTeams
                .filter((t) => updatedChamp.teams.some((a) => a.id === t.id))
                .map((t) => t.id);

              nextTeamsA = [
                ...updatedChamp.teams.filter((t) => !participantIds.has(t.id)),
                ...qualifiedTeams,
              ];
              let nextTeamsBList = [
                ...updatedChamp.serieB.teams.filter((t) => !participantIds.has(t.id)),
                ...eliminatedTeams,
              ];

              const curSerieB = updatedChamp.serieB;
              if (newlyRelegatedIds.length > 0) {
                const relReaction = processRelegationMarketReactions({
                  teamsA: nextTeamsA,
                  teamsB: nextTeamsBList,
                  relegatedTeamIds: newlyRelegatedIds,
                  region: updatedChamp.region || "CBLOL",
                  game: (updatedChamp.game ?? "lol") as GameId,
                  career: careerRef.current,
                  controlledTeamName: careerRef.current.controlledClub?.teamName,
                  retiredIgns: collectRetiredIgns(prev, (updatedChamp.game ?? "lol") as GameId),
                });
                nextTeamsA = relReaction.teamsA;
                nextTeamsBList = relReaction.teamsB;
                if (relReaction.news.length > 0) {
                  updatedChamp = {
                    ...updatedChamp,
                    transferHistory: [...relReaction.news, ...(updatedChamp.transferHistory ?? [])].slice(0, 40),
                  };
                }
              }

              nextSerieB = {
                ...curSerieB,
                teams: nextTeamsBList,
              };

              if (changed) {
                const nowIso = new Date().toISOString();
                const splitLabel = updatedChamp.season || "Split Atual";
                const gameKey = (updatedChamp.game ?? "lol") as GameId;
                const newlyPromoted = qualifiedTeams.filter((t) =>
                  updatedChamp.serieB!.teams.some((b) => b.id === t.id),
                );
                const newlyRelegated = eliminatedTeams.filter((t) =>
                  updatedChamp.teams.some((a) => a.id === t.id),
                );
                const moveEvents: PromotionRecord[] = [
                  ...newlyPromoted.map((t) => ({
                    id: `move-${updatedChamp.id}-${splitLabel}-${t.name.trim().toLowerCase()}-promoted`,
                    game: gameKey,
                    champName: updatedChamp.name,
                    splitLabel,
                    teamName: t.name,
                    teamTag: t.tag,
                    kind: "promoted" as const,
                    at: nowIso,
                  })),
                  ...newlyRelegated.map((t) => ({
                    id: `move-${updatedChamp.id}-${splitLabel}-${t.name.trim().toLowerCase()}-relegated`,
                    game: gameKey,
                    champName: updatedChamp.name,
                    splitLabel,
                    teamName: t.name,
                    teamTag: t.tag,
                    kind: "relegated" as const,
                    at: nowIso,
                  })),
                ];
                if (moveEvents.length > 0) {
                  setCareer((prevCareer) => recordPromotionEventsInCareer(prevCareer, moveEvents));
                }
                toast.success("⬆️⬇️ Promoção & Rebaixamento aplicados!", {
                  description: `Série A: ${qualifiedTeams.map((t) => t.name).join(" & ")} · Série B: ${eliminatedTeams.map((t) => t.name).join(" & ")}`,
                  duration: 6500,
                });
              }
            }
          }

          return {
            ...updatedChamp,
            teams: nextTeamsA,
            serieB: nextSerieB,
            promotion: { ...c.promotion, matches },
            momentum,
            momentumLog: log,
          };
        }),
      );
    },
    [],
  );

  const advanceToNextSplit: StoreCtx["advanceToNextSplit"] = useCallback((championshipId) => {
    let ok = false;
    let retiredToast: { champName: string; names: string[]; count: number } | null = null;
    setCareer((prev) => {
      if (!prev.seen) return prev;
      const prefix = `m:${championshipId}:`;
      const nextSeen: Record<string, true> = {};
      for (const [k, v] of Object.entries(prev.seen)) {
        if (!k.startsWith(prefix)) nextSeen[k] = v;
      }
      return { ...prev, seen: nextSeen };
    });
    setChampionships((prev) => {
      const c = prev.find((x) => x.id === championshipId);
      if (!c) return prev;
      const meritRes = evaluateFranchiseMerit(c);
      if (meritRes.triggeredChallenge) {
        toast.warning("🔥 Pressão por Justiça na Liga!", {
          description: meritRes.triggeredChallenge.reason,
          duration: 8000,
        });
      }
      const archived = archiveCompletedChampions(meritRes.championship);
      const nextSplitHistory = appendSplitHistorySnapshot(archived);

      const archivedWithSplitLog: Championship = {
        ...archived,
        splitHistory: nextSplitHistory,
      };
      const prevRetiredIds = new Set((c.retiredPlayers ?? []).map((r) => r.id));
      const { next: rawNext, externalUpdates } = advanceChampionshipWithGlobalMarket(
        archivedWithSplitLog,
        careerRef.current,
        prev,
      );
      if (!rawNext) return prev;
      let next: Championship = { ...rawNext, splitHistory: nextSplitHistory };
      if (isCblolChampionship(next)) {
        const nextBrTier2 = advanceBrTier2ToNextSplit({
          cblolChamp: { ...next, brTier2: archivedWithSplitLog.brTier2 },
          nextSplitLabel: next.season ?? "Split",
          allChampionships: prev,
        });
        next = { ...next, brTier2: nextBrTier2 };
      }
      const newlyRetired = (next.retiredPlayers ?? []).filter((r) => !prevRetiredIds.has(r.id));
      if (newlyRetired.length > 0) {
        retiredToast = {
          champName: next.name,
          count: newlyRetired.length,
          names: newlyRetired.slice(0, 4).map((r) => `${r.ign} (${r.age}a)`),
        };
      }
      ok = true;
      setCareer((prevCareer) => {
        const sponsored = applyControlledSplitSponsor(
          prevCareer,
          (next.game ?? "lol") as GameId,
          `${next.id}:${next.season ?? Date.now()}`,
        );
        // Embargos e licenças emergenciais da Riot expiram na virada de split
        if (
          (sponsored.riotGlobal?.bannedClubs &&
            Object.keys(sponsored.riotGlobal.bannedClubs).length > 0) ||
          (sponsored.riotGlobal?.emergencyExemptions &&
            Object.keys(sponsored.riotGlobal.emergencyExemptions).length > 0)
        ) {
          return {
            ...sponsored,
            riotGlobal: {
              ...sponsored.riotGlobal,
              bannedClubs: {},
              emergencyExemptions: {},
            },
          };
        }
        return sponsored;
      });
      let nextList = prev.map((item) => (item.id === championshipId ? next : item));
      if (externalUpdates.length > 0) {
        nextList = applyExternalUpdatesToChampionships(nextList, externalUpdates);
      }
      const globalRetired = collectRetiredIgns(nextList, (next.game ?? "lol") as GameId);
      return syncTeamRostersAcrossChampionships(nextList, next)
        .map((item) =>
          ensureCompleteChampionshipRosters(item, careerRef.current.controlledClub?.teamName),
        )
        .map((item) =>
          enforceImportCapOnChampionship(
            item,
            careerRef.current,
            careerRef.current.controlledClub?.teamName,
            globalRetired,
          ),
        );
    });
    if (retiredToast) {
      const info = retiredToast as { champName: string; names: string[]; count: number };
      const extra = info.count > info.names.length ? ` e +${info.count - info.names.length}` : "";
      toast.message(`🎖️ Aposentadorias (${info.champName})`, {
        description: `${info.names.join(", ")}${extra} encerraram a carreira e abriram espaço para novos talentos.`,
        duration: 7500,
      });
    }
    if (ok) {
      const targetChamp = championshipsRef.current.find((x) => x.id === championshipId);
      triggerRiotRef.current(
        "Virada de split — revisão oficial das regras e meta da nova temporada",
        (targetChamp?.game ?? "lol") as GameId,
      );
    }
    return ok;
  }, []);

  const runGlobalTransferWindowCallback: StoreCtx["runGlobalTransferWindow"] = useCallback((game) => {
    const res = executeGlobalTransferWindow({
      championships,
      game,
      career: careerRef.current,
    });
    const controlledName = careerRef.current.controlledClub?.teamName;
    const globalRetired = collectRetiredIgns(res.updatedChampionships, game);
    setChampionships(
      res.updatedChampionships
        .map((item) => ensureCompleteChampionshipRosters(item, controlledName))
        .map((item) =>
          enforceImportCapOnChampionship(item, careerRef.current, controlledName, globalRetired),
        ),
    );
    return res.totalMoves;
  }, [championships]);

  const advanceInternationalEditionCallback: StoreCtx["advanceInternationalEdition"] = useCallback((championshipId) => {
    let ok = false;
    setChampionships((prev) => {
      const c = prev.find((x) => x.id === championshipId);
      if (!c) return prev;
      const nextBase = advanceInternationalEdition(c);
      let next = nextBase;
      if ((c.game ?? "lol") === "lol" && isDemaciaCupChampName(nextBase.name)) {
        const { teams: demaciaTeams } = pickDemaciaCupTeams(prev, careerRef.current);
        if (demaciaTeams.length >= 2) {
          next = ensureTeamLogos(
            ensureTeamRosters({
              ...nextBase,
              teams: demaciaTeams,
              phases: buildDemaciaCupPhases(demaciaTeams),
              internationalLevel: "minor",
              isInternational: true,
            }),
          );
        }
      }
      ok = true;
      return prev.map((item) => (item.id === championshipId ? next : item));
    });
    return ok;
  }, []);

  const createNextSplit: StoreCtx["createNextSplit"] = useCallback((championshipId) => {
    let newId: string | null = null;
    setChampionships((prev) => {
      const c = prev.find((x) => x.id === championshipId);
      if (!c) return prev;
      // O campeão ainda pode estar apenas nos resultados da edição atual.
      // Arquive-o antes de recriar as fases, para que resetar/zerar o split
      // nunca apague título ou pontos do ranking global.
      const archived = archiveCompletedChampions(c);
      const { next: rawNext, externalUpdates } = buildNextSplitWithGlobalMarket(archived, careerRef.current, prev);
      if (!rawNext) return prev;
      const next: Championship = isCblolChampionship(rawNext)
        ? {
            ...rawNext,
            brTier2: advanceBrTier2ToNextSplit({
              cblolChamp: { ...rawNext, brTier2: archived.brTier2 },
              nextSplitLabel: rawNext.season ?? "Split",
              allChampionships: prev,
            }),
          }
        : rawNext;
      newId = next.id;
      setCareer((prevCareer) => {
        const sponsored = applyControlledSplitSponsor(
          prevCareer,
          (next.game ?? "lol") as GameId,
          `${next.id}:${next.season ?? Date.now()}`,
        );
        // Embargos e licenças emergenciais da Riot expiram na virada de split
        if (
          (sponsored.riotGlobal?.bannedClubs &&
            Object.keys(sponsored.riotGlobal.bannedClubs).length > 0) ||
          (sponsored.riotGlobal?.emergencyExemptions &&
            Object.keys(sponsored.riotGlobal.emergencyExemptions).length > 0)
        ) {
          return {
            ...sponsored,
            riotGlobal: {
              ...sponsored.riotGlobal,
              bannedClubs: {},
              emergencyExemptions: {},
            },
          };
        }
        return sponsored;
      });
      return applyExternalUpdatesToChampionships(
        prev.map((item) => (item.id === championshipId ? archived : item)).concat(next),
        externalUpdates,
      );
    });
    return newId;
  }, []);

  /**
   * Comprime TODAS as logos antigas (data URLs > 20KB) de todos os
   * campeonatos. Retorna quantos KB foram economizados.
   */
  const optimizeStorage = useCallback(async (): Promise<number> => {
    let bytesSaved = 0;

    const compressTeam = async (team: Team): Promise<Team> => {
      if (team.logo && team.logo.startsWith("data:") && team.logo.length > 20000) {
        const original = team.logo.length;
        const compressed = await compressExistingLogo(team.logo);
        bytesSaved += original - compressed.length;
        return { ...team, logo: compressed };
      }
      return team;
    };

    const optimized: Championship[] = [];
    for (const c of championshipsRef.current) {
      const champ = { ...c };

      // Logo do campeonato
      if (champ.logo && champ.logo.startsWith("data:") && champ.logo.length > 20000) {
        const original = champ.logo.length;
        const compressed = await compressExistingLogo(champ.logo);
        champ.logo = compressed;
        bytesSaved += original - compressed.length;
      }

      // Times
      champ.teams = await Promise.all(champ.teams.map(compressTeam));

      // Times arquivados
      if (champ.formerTeams) {
        champ.formerTeams = await Promise.all(champ.formerTeams.map(compressTeam));
      }

      // Série B
      if (champ.serieB?.teams) {
        const serieBTeams = await Promise.all(champ.serieB.teams.map(compressTeam));
        champ.serieB = { ...champ.serieB, teams: serieBTeams };
      }

      // Histórico (logos nos campeões salvos)
      if (champ.history) {
        const history = [];
        for (const e of champ.history) {
          if (e.teamLogo && e.teamLogo.startsWith("data:") && e.teamLogo.length > 20000) {
            const original = e.teamLogo.length;
            const compressed = await compressExistingLogo(e.teamLogo);
            bytesSaved += original - compressed.length;
            history.push({ ...e, teamLogo: compressed });
          } else {
            history.push(e);
          }
        }
        champ.history = history;
      }

      optimized.push(champ);
    }

    setChampionships(optimized);
    return Math.round(bytesSaved / 1024);
  }, []);

  const saveChampionToHistory = useCallback(
    (
      championshipId: string,
      entry: Omit<ChampionHistoryEntry, "id" | "savedAt">,
      division: Division,
    ) => {
      // Proteção: um clube convidado (ex.: time BR jogando de favor na LCS) nunca rouba o título oficial.
      // Redireciona automaticamente para o clube nativo melhor colocado!
      const targetChampForTitle = championshipsRef.current.find((c) => c.id === championshipId);
      let effectiveEntry = entry;
      if (targetChampForTitle && division === 1) {
        const poolTeams = [...targetChampForTitle.teams, ...(targetChampForTitle.formerTeams ?? [])];
        const passedTeam = poolTeams.find(
          (t) => t.name.trim().toLowerCase() === entry.teamName.trim().toLowerCase(),
        );
        if (passedTeam?.guestInLeague) {
          const { officialChampion } = resolveOfficialLeagueChampion(
            poolTeams,
            targetChampForTitle.phases,
            passedTeam,
          );
          if (officialChampion && !officialChampion.guestInLeague) {
            effectiveEntry = {
              ...entry,
              teamName: officialChampion.name,
              teamTag: officialChampion.tag,
              teamLogo: officialChampion.logo,
            };
            toast.info(`🏆 Título oficial mantido com ${officialChampion.name}`, {
              description: `${passedTeam.name} é convidado na liga e não leva o troféu oficial — a conquista foi creditada ao clube nativo melhor colocado.`,
              duration: 7000,
            });
          }
        }
      }

      const newEntry: ChampionHistoryEntry = {
        ...effectiveEntry,
        id: Math.random().toString(36).slice(2, 10),
        savedAt: new Date().toISOString(),
      };
      const targetSplitKey = normalizeHistorySplitKey(effectiveEntry.splitLabel || "");
      const targetTeamKey = effectiveEntry.teamName.trim().toLowerCase();
      const upsertHistory = (list: ChampionHistoryEntry[] = []) => {
        const cleaned = stripAutoPlaceholderHistoryEntries(list);
        const existsIdx = cleaned.findIndex((h) => {
          const k = normalizeHistorySplitKey(h.splitLabel || "");
          return (
            k !== "" &&
            k === targetSplitKey &&
            h.teamName.trim().toLowerCase() === targetTeamKey
          );
        });
        if (existsIdx >= 0) {
          return cleaned.map((h, i) => (i === existsIdx ? { ...h, ...newEntry, id: h.id } : h));
        }
        return [newEntry, ...cleaned];
      };

      // Garante crédito na carreira caso a final ainda não tenha sido creditada para esta edição/temporada
      const targetChamp = championshipsRef.current.find((c) => c.id === championshipId);
      if (targetChamp && division === 1) {
        const autoLabel = sanitizeChampionshipSeason(targetChamp.season, targetChamp.history) || "Atual";
        const effectiveLabel = (effectiveEntry.splitLabel || autoLabel).trim() || autoLabel;
        const effectiveKey = `title:${normKey(canonicalTournamentName(targetChamp.name))}|${normKey(effectiveLabel)}|${normKey(effectiveEntry.teamName)}`;
        setCareer((prev) => {
          if (prev.seen?.[effectiveKey]) return prev;
          return creditBonus(prev, targetChamp, "title", effectiveLabel, {
            name: effectiveEntry.teamName,
            tag: effectiveEntry.teamTag,
            logo: effectiveEntry.teamLogo,
          });
        });
        if (isYearEndFinalChampionship(targetChamp)) {
          const seasonYr = extractSeasonYear(effectiveLabel, targetChamp.name);
          scheduleYearEndBallonDorRef.current(seasonYr);
        }
      }

      const cleanSavedSeason = (entry.splitLabel ?? "")
        .replace(/\s*\(Série B\)\s*$/i, "")
        .trim();

      setChampionships((prev) =>
        prev.map((c) => {
          if (c.id !== championshipId) return c;
          if (division === 2) {
            const serieB = ensureSerieB(c);
            return {
              ...c,
              serieB: { ...serieB, history: upsertHistory(serieB.history) },
            };
          }
          return {
            ...c,
            season:
              cleanSavedSeason && !isAutoPlaceholderSplitLabel(cleanSavedSeason)
                ? cleanSavedSeason
                : sanitizeChampionshipSeason(c.season, c.history),
            history: upsertHistory(c.history),
          };
        }),
      );
    },
    [],
  );

  const resetCareer = useCallback(
    (options?: { game?: "lol" | "cs2" | "all"; clearChampionshipHistory?: boolean }) => {
      const targetGame = options?.game ?? "all";
      const clearHistory = options?.clearChampionshipHistory ?? false;

      setCareer((prev) => {
        let next: CareerLedger;
        if (targetGame === "all") {
          next = emptyLedger();
        } else {
          next = {
            ...prev,
            [targetGame]: {},
            titles: (prev.titles ?? []).filter((t) => t.game !== targetGame),
            international: {
              ...(prev.international ?? {}),
              [targetGame]: {},
            },
            intlHistory: {
              ...(prev.intlHistory ?? {}),
              [targetGame]: [],
            },
            ...(targetGame === "lol" ? { intlPlayers: {}, ballonDorHistory: [] } : {}),
            seen: {},
          };
        }
        try {
          window.localStorage.setItem(CAREER_KEY, JSON.stringify(next));
          window.localStorage.setItem(CAREER_SEED_FLAG, "1");
        } catch {
          /* ignore */
        }
        return next;
      });

      if (clearHistory) {
        setChampionships((prev) =>
          prev.map((c) => {
            if (targetGame !== "all" && (c.game ?? "lol") !== targetGame) return c;
            return {
              ...c,
              history: [],
              serieB: c.serieB ? { ...c.serieB, history: [] } : c.serieB,
            };
          }),
        );
      }
    },
    [],
  );

  const openBallonDorGala = useCallback((edition: BallonDorEdition) => {
    setActiveBallonDorGala(edition);
  }, []);

  const hireClubCoach = useCallback<StoreCtx["hireClubCoach"]>((params) => {
    const targetGame = params.game ?? "lol";
    if (targetGame !== "lol") return false;
    const targetKey = params.teamName.trim().toLowerCase();
    const fromKey = params.fromTeamName?.trim().toLowerCase() ?? "";
    const costK = Math.max(0, Math.round(params.costK ?? 0));

    // Debita do caixa se for o clube controlado pelo usuário
    const ctrl = careerRef.current.controlledClub;
    if (ctrl && ctrl.game === "lol" && normClubKey(ctrl.teamName) === targetKey && costK > 0) {
      if (ctrl.cash < costK) {
        toast.error(`Caixa insuficiente para contratar Coach ${params.coach.name} (custo: $${costK}k).`);
        return false;
      }
      setCareer((prev) => {
        if (!prev.controlledClub) return prev;
        return {
          ...prev,
          controlledClub: addClubCashDelta(
            prev.controlledClub,
            -costK,
            `Contratação de Head Coach: ${params.coach.name}`,
          ),
        };
      });
    }

    const existingHist = params.coach.teamHistory ?? [];
    const hiredCoach: HeadCoach = capCoachToMaxOvr({
      ...params.coach,
      contractSplits: 3,
      teamHistory: existingHist.includes(params.teamName)
        ? existingHist
        : [...existingHist, params.teamName],
    });

    setChampionships((prev) =>
      prev.map((c) => {
        if ((c.game ?? "lol") !== "lol" || isInternationalChamp(c)) return c;
        const patch = (t: Team): Team => {
          const k = t.name.trim().toLowerCase();
          if (k === targetKey) {
            return {
              ...t,
              coach: hiredCoach.name,
              headCoach: hiredCoach,
            };
          }
          if (fromKey && k === fromKey) {
            const replacement = generateCoach({
              region: t.region || c.region,
              seedKey: `poached-coach:${t.name}:${Date.now()}`,
              baseOverall: Math.max(100, Math.round(t.headCoach ? t.headCoach.attrs.macro * 0.92 : 100)),
              teamName: t.name,
            });
            return {
              ...t,
              coach: replacement.name,
              headCoach: replacement,
            };
          }
          return t;
        };
        const touches = (list: Team[]) =>
          list.some((t) => {
            const k = t.name.trim().toLowerCase();
            return k === targetKey || (!!fromKey && k === fromKey);
          });
        const hitA = touches(c.teams);
        const hitB = c.serieB ? touches(c.serieB.teams) : false;
        if (!hitA && !hitB) return c;
        return {
          ...c,
          teams: hitA ? c.teams.map(patch) : c.teams,
          serieB: hitB && c.serieB ? { ...c.serieB, teams: c.serieB.teams.map(patch) } : c.serieB,
        };
      }),
    );

    toast.success(`📋 Coach ${hiredCoach.name} assumiu o comando de ${params.teamName}!`);
    return true;
  }, []);

  const closeBallonDorGala = useCallback(() => {
    setActiveBallonDorGala(null);
  }, []);

  const triggerBallonDorCeremony = useCallback(
    (year?: string, opts?: { force?: boolean; openModal?: boolean }): BallonDorEdition | null => {
      const targetYear =
        year?.trim() ||
        detectLatestCompletedYear(championshipsRef.current, careerRef.current) ||
        "2026";
      const existingHistory = careerRef.current.ballonDorHistory ?? [];
      const existing = existingHistory.find(
        (e) => e.game === "lol" && e.year === targetYear,
      );
      if (existing && !opts?.force) {
        if (opts?.openModal !== false) setActiveBallonDorGala(existing);
        return existing;
      }

      const historyWithoutTarget = existingHistory.filter(
        (e) => !(e.game === "lol" && e.year === targetYear),
      );
      const edition = computeBallonDorEdition({
        year: targetYear,
        championships: championshipsRef.current,
        career: careerRef.current,
        existingHistory: historyWithoutTarget,
      });
      if (!edition) {
        toast.info("Ainda não há dados suficientes de ligas LoL para realizar a Bola de Ouro.");
        return null;
      }

      setCareer((prev) => {
        const prevHist = prev.ballonDorHistory ?? [];
        const filtered = prevHist.filter(
          (e) => !(e.game === "lol" && e.year === edition.year),
        );
        const nextHistory = [edition, ...filtered]
          .sort((a, b) => b.year.localeCompare(a.year))
          .slice(0, 100);
        return {
          ...prev,
          ballonDorHistory: nextHistory,
        };
      });

      if (opts?.openModal !== false) {
        setActiveBallonDorGala(edition);
      }
      return edition;
    },
    [],
  );

  useEffect(() => {
    scheduleYearEndBallonDorRef.current = (year: string) => {
      const alreadyDone = (careerRef.current.ballonDorHistory ?? []).some(
        (e) => e.game === "lol" && e.year === year,
      );
      if (alreadyDone) return;
      if (ballonDorTimerRef.current != null) {
        window.clearTimeout(ballonDorTimerRef.current);
      }
      ballonDorTimerRef.current = window.setTimeout(() => {
        ballonDorTimerRef.current = null;
        const stillNotDone = !(careerRef.current.ballonDorHistory ?? []).some(
          (e) => e.game === "lol" && e.year === year,
        );
        if (!stillNotDone) return;
        triggerBallonDorCeremony(year, { force: false, openModal: true });
      }, 850);
    };
  }, [triggerBallonDorCeremony]);

  // ---------- SIMULAÇÃO AO VIVO DE GRUPOS (TODAS AS LIGAS LOCAIS RODADA POR RODADA) ----------
  const [liveLocalSim, setLiveLocalSim] = useState<LiveLocalSimState>({
    active: false,
    paused: false,
    game: "lol",
    speed: 1,
    roundTick: 0,
    activeLeagueNames: [],
    completed: false,
  });

  const isLocalLeagueForLiveSim = useCallback((c: Championship, game: GameId): boolean => {
    if ((c.game ?? "lol") !== game) return false;
    if (isWorldCupChamp(c)) return false;
    if (isInternationalChamp(c)) return false;
    if (/internacional|international|global|world|mundial/i.test(c.region ?? "")) return false;
    if (
      /worlds|msi|first stand|rift rivals|esports world cup|ewc|major|iem|blast|esl pro league|pgl/i.test(
        c.name ?? "",
      )
    ) {
      return false;
    }
    return true;
  }, []);

  const getNextOpenGroupRound = useCallback((phase: Phase): { openTotal: number; roundMatches: Match[] } => {
    if (phase.kind !== "groups") return { openTotal: 0, roundMatches: [] };
    const open = phase.matches.filter(
      (m) => !m.winnerId && !m.bye && Boolean(m.teamAId) && Boolean(m.teamBId),
    );
    if (open.length === 0) return { openTotal: 0, roundMatches: [] };
    const isGsl = (phase.config as GroupsConfig).format === "gsl";
    const roundMap = isGsl
      ? new Map(phase.matches.map((m) => [m.id, m.round ?? 0]))
      : groupMatchRounds(phase);
    let minRound = Infinity;
    for (const m of open) {
      const r = roundMap.get(m.id) ?? m.round ?? 0;
      if (r < minRound) minRound = r;
    }
    const roundMatches = open.filter((m) => (roundMap.get(m.id) ?? m.round ?? 0) === minRound);
    return { openTotal: open.length, roundMatches };
  }, []);

  const isCblolLeague = useCallback((c: Championship): boolean => {
    return /\bcblol\b/i.test(c.name ?? "") || /\bcblol\b/i.test(c.region ?? "");
  }, []);

  const isGrandFinalBracketMatch = useCallback((phase: Phase, m: Match): boolean => {
    if (m.bracketSide === "grand" || m.bracketSide === "reset") return true;
    if (m.roundName && /^\s*(grande\s+final|grand\s+final|final)\s*$/i.test(m.roundName)) {
      return true;
    }
    const decisive = [...phase.matches].sort(
      (a, b) => decisivePriority(b) - decisivePriority(a) || (b.round ?? 0) - (a.round ?? 0),
    )[0];
    return decisive?.id === m.id;
  }, []);

  const getNextOpenBracketRound = useCallback(
    (phase: Phase): { playableNow: Match[]; nonFinalRemainingTotal: number; needsAdvance: boolean } => {
      if (phase.kind !== "bracket") {
        return { playableNow: [], nonFinalRemainingTotal: 0, needsAdvance: false };
      }
      const hasAnyTeam = phase.matches.some((m) => Boolean(m.teamAId) || Boolean(m.teamBId));
      if (!hasAnyTeam) {
        return { playableNow: [], nonFinalRemainingTotal: 1, needsAdvance: true };
      }
      const openMatches = phase.matches.filter((m) => !m.winnerId && !m.bye);
      if (openMatches.length === 0) {
        return { playableNow: [], nonFinalRemainingTotal: 0, needsAdvance: false };
      }
      const readyNow = openMatches.filter((m) => Boolean(m.teamAId) && Boolean(m.teamBId));
      if (readyNow.length === 0) {
        return { playableNow: [], nonFinalRemainingTotal: 0, needsAdvance: false };
      }
      const minRound = Math.min(...readyNow.map((m) => m.round ?? 0));
      const playableNow = readyNow.filter((m) => (m.round ?? 0) === minRound);
      return {
        playableNow,
        nonFinalRemainingTotal: openMatches.length,
        needsAdvance: false,
      };
    },
    [],
  );

  const findActiveLocalLeagues = useCallback(
    (list: Championship[], game: GameId): string[] => {
      const names: string[] = [];
      for (const c of list) {
        if (!isLocalLeagueForLiveSim(c, game)) continue;
        const cblol = isCblolLeague(c);
        const allPhases = [...c.phases, ...(c.serieB?.phases ?? [])];
        const hasOpenGroup = allPhases
          .filter((p) => p.kind === "groups")
          .some((p) => getNextOpenGroupRound(p).openTotal > 0);
        const hasOpenPlayoff =
          !cblol &&
          allPhases
            .filter((p) => p.kind === "bracket")
            .some((p) => {
              const info = getNextOpenBracketRound(p);
              return info.nonFinalRemainingTotal > 0 || info.needsAdvance;
            });
        if (hasOpenGroup || hasOpenPlayoff) names.push(c.name);
      }
      return names;
    },
    [getNextOpenBracketRound, getNextOpenGroupRound, isCblolLeague, isLocalLeagueForLiveSim],
  );

  const startLiveLocalGroupsSim = useCallback(
    (game: GameId, splitLabel?: string) => {
      const cleanLabel = splitLabel?.trim() || undefined;
      const activeNames = findActiveLocalLeagues(championshipsRef.current, game);
      if (activeNames.length === 0) {
        toast.info("Todas as ligas locais já estão concluídas!");
        setLiveLocalSim((prev) => ({
          ...prev,
          active: false,
          paused: false,
          activeLeagueNames: [],
          completed: false,
          splitLabel: cleanLabel,
        }));
        return;
      }
      setLiveLocalSim((prev) => ({
        active: true,
        paused: false,
        game,
        speed: prev.speed,
        roundTick: 0,
        activeLeagueNames: activeNames,
        completed: false,
        splitLabel: cleanLabel,
      }));
      toast.message("🔴 Simulação Ao Vivo iniciada!", {
        description: `CBLOL: só Grupos · Demais ligas: até a Final${cleanLabel ? ` (salvando como ${cleanLabel})` : ""}.`,
        duration: 5500,
      });
    },
    [findActiveLocalLeagues],
  );

  const togglePauseLiveLocalSim = useCallback(() => {
    setLiveLocalSim((prev) => (prev.active ? { ...prev, paused: !prev.paused } : prev));
  }, []);

  const setLiveLocalSimSpeed = useCallback((speed: 1 | 2) => {
    setLiveLocalSim((prev) => ({ ...prev, speed }));
  }, []);

  const stopLiveLocalSim = useCallback(() => {
    setLiveLocalSim((prev) => ({
      ...prev,
      active: false,
      paused: false,
      activeLeagueNames: [],
      completed: false,
    }));
  }, []);

  const dismissLiveLocalSimBanner = useCallback(() => {
    setLiveLocalSim((prev) => ({ ...prev, completed: false }));
  }, []);

  const seedCopaGlobalFromRanking = useCallback<StoreCtx["seedCopaGlobalFromRanking"]>(
    (championshipId) => {
      const def = ANNUAL_CIRCUIT.find((e) => e.id === "global-open-64");
      if (!def) return 0;
      const top32 = pickInternationalTeams(championshipsRef.current, def, careerRef.current);
      if (top32.length < 4) return 0;
      const nextPhases = buildCopaGlobalClubCupPhases(top32);
      setChampionships((prev) =>
        prev.map((c) => {
          if (c.id !== championshipId) return c;
          return ensureTeamLogos(
            ensureTeamRosters({
              ...c,
              teams: top32,
              phases: nextPhases,
              internationalLevel: "minor",
              isInternational: true,
              updatedAt: Date.now(),
            }),
          );
        }),
      );
      return top32.length;
    },
    [],
  );

  const seedIntercontinentalFromChampions = useCallback<StoreCtx["seedIntercontinentalFromChampions"]>(
    (championshipId) => {
      const lolLocalChamps = championshipsRef.current.filter(
        (c) => (c.game ?? "lol") === "lol" && !isInternationalChamp(c) && c.teams.length > 0,
      );
      const careerTable = careerRef.current.lol ?? {};
      const qualified: Team[] = [];
      const seenNames = new Set<string>();

      const sortByRanking = (list: Team[]) =>
        [...list].sort((a, b) => {
          const ca = careerTable[a.name.trim().toLowerCase()];
          const cb = careerTable[b.name.trim().toLowerCase()];
          return (cb?.points ?? 0) - (ca?.points ?? 0) || (cb?.rating ?? 50) - (ca?.rating ?? 50);
        });

      const pickRegionTop = (reg: string, count: number) => {
        const league = lolLocalChamps.find((c) => normalizeRegion(c.region || c.name) === reg);
        if (!league) return;

        const pickedForReg: Team[] = [];
        const addIfNew = (t?: Team) => {
          if (!t || pickedForReg.length >= count) return;
          const k = t.name.trim().toLowerCase();
          if (seenNames.has(k)) return;
          seenNames.add(k);
          pickedForReg.push({ ...t, id: uid(), region: reg });
        };

        // 1) Finalistas reais do split atual (Campeão e Vice!)
        const fin = seriesFinalists(league.phases);
        if (fin?.championId) addIfNew(league.teams.find((t) => t.id === fin.championId));
        if (count > 1 && fin?.runnerUpId) addIfNew(league.teams.find((t) => t.id === fin.runnerUpId));

        // 2) Último campeão salvo no histórico da liga
        if (pickedForReg.length === 0 && league.history && league.history.length > 0) {
          const latest = league.history[0];
          const normLatest = latest.teamName.trim().toLowerCase();
          addIfNew(
            [...league.teams, ...(league.serieB?.teams ?? [])].find(
              (t) => t.name.trim().toLowerCase() === normLatest,
            ),
          );
        }

        // 3) Classificação atual da fase / Ranking Global como complemento
        if (pickedForReg.length < count) {
          const ranked = seriesRanking(league.phases, league.teams, [
            ...(league.serieB?.teams ?? []),
            ...(league.formerTeams ?? []),
          ]);
          for (const t of ranked) addIfNew(t);
        }
        if (pickedForReg.length < count) {
          for (const t of sortByRanking(league.teams)) addIfNew(t);
        }

        qualified.push(...pickedForReg);
      };

      // 1) Américas (4 times -> 2 vagas): Top 2 do CBLOL + Top 2 da LCS
      pickRegionTop("CBLOL", 2);
      pickRegionTop("LCS", 2);
      // 2) Ásia (4 times -> 2 vagas): Campeão da LCK, LPL e LCP + 2º da melhor liga asiática no ranking!
      const asiaRankingOrder = getOfficialRegionRanking(careerRef.current, "lol")
        .map((r) => r.region)
        .filter((r) => r === "LCK" || r === "LPL" || r === "LCP");
      const topAsiaReg = asiaRankingOrder[0] ?? "LCK";
      pickRegionTop("LCK", topAsiaReg === "LCK" ? 2 : 1);
      pickRegionTop("LPL", topAsiaReg === "LPL" ? 2 : 1);
      pickRegionTop("LCP", topAsiaReg === "LCP" ? 2 : 1);
      // 3) Europa (4 times -> 2 vagas): Top 4 da LEC disputando o Playoff Europeu!
      pickRegionTop("LEC", 4);

      if (qualified.length < 4) return 0;
      const nextPhases = buildIntercontinentalPhases(qualified, careerRef.current);

      setChampionships((prev) =>
        prev.map((c) => {
          if (c.id !== championshipId) return c;
          return ensureTeamLogos(
            ensureTeamRosters({
              ...c,
              teams: qualified,
              phases: nextPhases,
              internationalLevel: "major",
              isInternational: true,
              scheduledMonth: 12,
              updatedAt: Date.now(),
            }),
          );
        }),
      );
      return qualified.length;
    },
    [],
  );

  const seedDemaciaCupFromWorstTeams = useCallback<StoreCtx["seedDemaciaCupFromWorstTeams"]>(
    (championshipId) => {
      const { teams: worstTeams, breakdown } = pickDemaciaCupTeams(
        championshipsRef.current,
        careerRef.current,
      );
      if (worstTeams.length < 2) {
        return { count: 0, summary: "" };
      }
      const nextPhases = buildDemaciaCupPhases(worstTeams);
      setChampionships((prev) =>
        prev.map((c) => {
          if (c.id !== championshipId) return c;
          return ensureTeamLogos(
            ensureTeamRosters({
              ...c,
              teams: worstTeams,
              phases: nextPhases,
              internationalLevel: "minor",
              isInternational: true,
              scheduledMonth: c.scheduledMonth ?? 11,
              updatedAt: Date.now(),
            }),
          );
        }),
      );
      const summary = breakdown
        .filter((b) => b.pulled.length > 0)
        .map((b) => `#${b.rank} ${b.region} (${b.pulled.length})`)
        .join(" · ");
      return { count: worstTeams.length, summary };
    },
    [],
  );

  const convertCblolToConferences = useCallback<StoreCtx["convertCblolToConferences"]>(
    (championshipId, partnerNamesInput) => {
      setChampionships((prev) =>
        prev.map((c) => {
          if (c.id !== championshipId) return c;
          // Unifica Série A + Série B em uma única liga (até 20 times, sem duplicatas)
          const merged: Team[] = [];
          const seen = new Set<string>();
          for (const t of [...c.teams, ...(c.serieB?.teams ?? [])]) {
            const k = t.name.trim().toLowerCase();
            if (seen.has(k)) continue;
            seen.add(k);
            merged.push({ ...t, region: c.region || "CBLOL" });
            if (merged.length >= 20) break;
          }
          if (merged.length < 4) return c;

          const defaultPartners = (
            partnerNamesInput && partnerNamesInput.length > 0
              ? partnerNamesInput
              : c.teams.slice(0, Math.min(8, c.teams.length)).map((t) => t.name)
          ).map((n) => n.trim().toLowerCase());
          const partnerSet = new Set(defaultPartners);

          const unifiedTeams: Team[] = merged.map((t) => {
            const isPartner = partnerSet.has(t.name.trim().toLowerCase());
            return {
              ...t,
              isPartner,
              monthlyRevenueM: isPartner ? 17 : 8,
              parachuteActive: false,
            };
          });

          // Divide em 2 Conferências equilibradas (Norte × Sul) via snake draft por força/ordem
          const northIds: string[] = [];
          const southIds: string[] = [];
          unifiedTeams.forEach((t, idx) => {
            const pair = Math.floor(idx / 2);
            const goNorth = pair % 2 === 0 ? idx % 2 === 0 : idx % 2 === 1;
            if (goNorth) northIds.push(t.id);
            else southIds.push(t.id);
          });

          const existingGroupPhase = c.phases.find((p) => p.kind === "groups");
          const existingBestOf =
            existingGroupPhase?.config.kind === "groups" ? existingGroupPhase.config.bestOf : 3;
          const groupsConfig: GroupsConfig = {
            kind: "groups",
            groupCount: 2,
            doubleRoundRobin: false,
            bestOf: existingBestOf,
            qualifiersPerGroup: Math.min(4, Math.floor(Math.min(northIds.length, southIds.length) / 2) || 2),
            format: "round-robin",
          };
          const confGroups = [
            { id: uid(), name: "Conferência Norte", teamIds: northIds },
            { id: uid(), name: "Conferência Sul", teamIds: southIds },
          ];
          const intraMatches = buildPhaseMatches(
            groupsConfig,
            unifiedTeams.map((t) => t.id),
            confGroups,
          );
          // Sistema NFL: além dos jogos intra-conferência, cada time da Conferência Norte
          // enfrenta até 4 adversários da Conferência Sul (jogos Inter-Conferência)!
          const maxIntraRound = intraMatches.reduce((m, x) => Math.max(m, x.round ?? 0), -1);
          const crossRounds = Math.min(4, northIds.length, southIds.length);
          const crossMatches: Match[] = [];
          for (let k = 0; k < crossRounds; k++) {
            const rIdx = maxIntraRound + 1 + k;
            const pairs = Math.min(northIds.length, southIds.length);
            for (let i = 0; i < pairs; i++) {
              crossMatches.push({
                id: uid(),
                teamAId: northIds[i],
                teamBId: southIds[(i + k) % southIds.length],
                winnerId: null,
                bestOf: existingBestOf,
                round: rIdx,
                slot: i,
                groupId: "cross-conference",
                roundName: `Inter-Conferência R${k + 1}`,
              });
            }
          }

          const groupPhase: Phase = {
            id: existingGroupPhase?.id ?? uid(),
            name: "Fase de Conferências (NFL)",
            kind: "groups",
            config: groupsConfig,
            groups: confGroups,
            matches: [...intraMatches, ...crossMatches],
            seededTeamIds: unifiedTeams.map((t) => t.id),
          };

          const playoffSlots = groupsConfig.qualifiersPerGroup * 2;
          const existingPlayoffPhase = c.phases.find((p) => p.kind === "bracket");
          const playoffConfig: PlayoffsConfig = {
            kind: "bracket",
            slots: playoffSlots,
            type: "single",
            defaultBestOf: 5,
            finalBestOf: 5,
            bracketReset: false,
            mode: "auto",
          };
          const playoffPhase: Phase = {
            id: existingPlayoffPhase?.id ?? uid(),
            name: "Playoffs das Conferências",
            kind: "bracket",
            config: playoffConfig,
            matches: buildPhaseMatches(playoffConfig, [], []),
            seededTeamIds: [],
          };

          const updated: Championship = {
            ...c,
            teams: unifiedTeams,
            phases: [groupPhase, playoffPhase],
            hasSecondDivision: false,
            serieB: undefined,
            promotion: undefined,
            franchise: undefined,
            conferencesEnabled: true,
            partnerTeamNames: Array.from(partnerSet),
            updatedAt: Date.now(),
          };
          return ensureCompleteChampionshipRosters(
            enforceImportCapOnChampionship(updated, careerRef.current, careerRef.current.controlledClub?.teamName),
            careerRef.current.controlledClub?.teamName,
          );
        }),
      );
      toast.success("🏛️ Conferências Norte × Sul ativadas!", {
        description: "Série B e rebaixamento encerrados. Todos os clubes unificados em 2 Conferências com Equipes Parceiras e Vagas Abertas Globais.",
        duration: 6000,
      });
    },
    [],
  );

  const disableConferences = useCallback<StoreCtx["disableConferences"]>(
    (championshipId) => {
      setChampionships((prev) =>
        prev.map((c) => {
          if (c.id !== championshipId) return c;
          const nextTeams = c.teams.map((t) => ({
            ...t,
            isPartner: false,
          }));
          const nextPhases = c.phases.map((p) => {
            if (/conferências|conferencias/i.test(p.name)) {
              return {
                ...p,
                name: p.kind === "bracket" ? "Playoffs" : "Fase de Grupos",
              };
            }
            return p;
          });
          return {
            ...c,
            teams: nextTeams,
            phases: nextPhases,
            conferencesEnabled: false,
            partnerTeamNames: undefined,
            updatedAt: Date.now(),
          };
        }),
      );
      toast.success("Conferências encerradas!", {
        description:
          "Todos os times, elencos, histórico e partidas foram mantidos. Use 'Editar' se quiser ajustar os grupos ou a quantidade de times.",
        duration: 6000,
      });
    },
    [],
  );

  const togglePartnerTeam = useCallback<StoreCtx["togglePartnerTeam"]>(
    (championshipId, teamName) => {
      const targetKey = teamName.trim().toLowerCase();
      setChampionships((prev) =>
        prev.map((c) => {
          if (c.id !== championshipId) return c;
          const currentSet = new Set((c.partnerTeamNames ?? []).map((n) => n.trim().toLowerCase()));
          if (currentSet.has(targetKey)) currentSet.delete(targetKey);
          else currentSet.add(targetKey);
          const nextPartnerNames = Array.from(currentSet);
          return {
            ...c,
            partnerTeamNames: nextPartnerNames,
            teams: c.teams.map((t) => {
              const isP = currentSet.has(t.name.trim().toLowerCase());
              return {
                ...t,
                isPartner: isP,
                monthlyRevenueM: isP ? 17 : 8,
              };
            }),
            updatedAt: Date.now(),
          };
        }),
      );
    },
    [],
  );

  const syncBrTier2 = useCallback<StoreCtx["syncBrTier2"]>(
    (cblolChampionshipId, options) => {
      const evacuateLcs = options?.evacuateLcs !== false;
      const forceRefresh = options?.forceRefresh !== false;
      let evacuatedCount = 0;
      let totalCount = 0;
      let currentRound = 0;
      let totalRounds = 18;

      setChampionships((prev) => {
        const target = prev.find((c) => c.id === cblolChampionshipId);
        if (!target || !isCblolChampionship(target)) return prev;

        let workingList = prev;
        let evacuatedTeams: Team[] = [];
        if (evacuateLcs) {
          const ev = evacuateBrazilianGuestsFromLcs(prev);
          workingList = ev.updatedChampionships;
          evacuatedTeams = ev.evacuatedTeams;
          evacuatedCount = evacuatedTeams.length;
        }

        const nextList = workingList.map((c) => {
          if (c.id !== cblolChampionshipId) return c;
          const nextTier2 = syncBrTier2WithCblol({
            cblolChamp: c,
            evacuatedLcsGuests: evacuatedTeams,
            allChampionships: workingList,
            forceRefreshRosterList: forceRefresh,
          });
          totalCount = nextTier2.teams.length;
          currentRound = nextTier2.currentRound;
          totalRounds = nextTier2.totalRounds;
          return {
            ...c,
            brTier2: nextTier2,
          };
        });
        return nextList;
      });

      if (evacuatedCount > 0) {
        toast.success(`🇧🇷 ${evacuatedCount} time(s) BR retirado(s) da LCS e movido(s) ao Tier 2 BR!`, {
          description: `Agora todos jogam no Tier 2 BR oculto durante o split do CBLOL (sem título oficial).`,
          duration: 6000,
        });
      }

      return { total: totalCount, evacuated: evacuatedCount, currentRound, totalRounds };
    },
    [],
  );

  const inviteBrazilianGuestsToLcs = useCallback<StoreCtx["inviteBrazilianGuestsToLcs"]>(
    (lcsChampionshipId, targetTotal = 12) => {
      const target = championshipsRef.current.find((c) => c.id === lcsChampionshipId);
      if (!target || !isLcsChampionship(target)) {
        return { added: 0, total: target?.teams.length ?? 0, names: [] };
      }

      const res = expandLcsWithBrazilianGuests({
        lcsChamp: target,
        allChampionships: championshipsRef.current,
        career: careerRef.current,
        targetTotal,
      });

      if (res.addedTeams.length === 0) {
        toast.info("A LCS já atingiu o limite selecionado de equipes.");
        return { added: 0, total: target.teams.length, names: [] };
      }

      setChampionships((prev) =>
        prev.map((c) => (c.id === lcsChampionshipId ? res.updated : c)),
      );

      const names = res.addedTeams.map((t) => t.name);
      toast.success(`🇧🇷 ${res.addedTeams.length} time(s) BR convidado(s) para a LCS!`, {
        description: res.rebuiltSchedule
          ? `Agora com ${res.updated.teams.length} times (${names.join(", ")}). Bandeira e jogadores BR mantidos · calendário atualizado!`
          : `Agora com ${res.updated.teams.length} times (${names.join(", ")}). Bandeira e jogadores BR mantidos · entram no calendário no próximo split.`,
        duration: 7500,
      });
      return { added: res.addedTeams.length, total: res.updated.teams.length, names };
    },
    [],
  );

  const replaceNonPartnerWithGlobalApplicant = useCallback<
    StoreCtx["replaceNonPartnerWithGlobalApplicant"]
  >((championshipId, outTeamId, applicant) => {
    const champ = championshipsRef.current.find((c) => c.id === championshipId);
    if (!champ) return false;
    const outTeam = champ.teams.find((t) => t.id === outTeamId);
    if (!outTeam) return false;
    const partnerSet = new Set((champ.partnerTeamNames ?? []).map((n) => n.trim().toLowerCase()));
    if (partnerSet.has(outTeam.name.trim().toLowerCase())) {
      toast.error(`${outTeam.name} é Equipe Parceira e tem vaga protegida!`);
      return false;
    }

    // Draft de Expansão Automático: puxa até 3 jogadores fortes SEM CLUBE (de formerTeams / reservas sobrando)
    // sem nunca mexer em titulares de nenhum clube da liga, para o novo clube chegar competitivo!
    const activeStarterIgns = new Set<string>();
    const retiredIgns = collectRetiredIgns(championshipsRef.current, (champ.game ?? "lol") as GameId);
    const allLeagueOvrs: number[] = [];
    const freePool: Player[] = [];
    const seenFree = new Set<string>();

    for (const ch of championshipsRef.current) {
      if ((ch.game ?? "lol") !== (champ.game ?? "lol")) continue;
      for (const t of [...ch.teams, ...(ch.serieB?.teams ?? [])]) {
        for (const p of t.roster ?? []) {
          if (!p.sub) activeStarterIgns.add(p.ign.trim().toLowerCase());
        }
      }
    }
    for (const t of champ.teams) {
      for (const p of pickStarters(t.roster ?? [])) {
        allLeagueOvrs.push(playerOverall(p));
      }
    }
    const leagueAvgOvr =
      allLeagueOvrs.length > 0
        ? allLeagueOvrs.reduce((s, v) => s + v, 0) / allLeagueOvrs.length
        : 80;

    // 1) Jogadores sem clube ativo vindos de formerTeams (times que saíram da liga) ou reservas sobrando
    for (const ch of championshipsRef.current) {
      if ((ch.game ?? "lol") !== (champ.game ?? "lol")) continue;
      for (const ft of ch.formerTeams ?? []) {
        for (const p of ft.roster ?? []) {
          const k = p.ign.trim().toLowerCase();
          if (!activeStarterIgns.has(k) && !retiredIgns.has(k) && !seenFree.has(k)) {
            seenFree.add(k);
            freePool.push(p);
          }
        }
      }
    }
    freePool.sort((a, b) => playerOverall(b) - playerOverall(a));

    const rolesOrder: Player["role"][] = ["top", "jungle", "mid", "adc", "support"];
    const acceptedNameKey = applicant.name.trim().toLowerCase();
    const tier2Entry = champ.brTier2?.teams.find(
      (e) => e.team.name.trim().toLowerCase() === acceptedNameKey,
    );
    const sourceRoster: Player[] = (
      tier2Entry?.team.roster?.length ? tier2Entry.team.roster : applicant.roster ?? []
    ).map((p) => ({ ...p }));
    const isFullTier2Promotion = Boolean(
      tier2Entry &&
        rolesOrder.every((role) => sourceRoster.some((p) => p.role === role && !p.sub)),
    );

    const newTeamCleanName = applicant.name.trim();
    const draftedPlayers: Player[] = [];
    const mergedRoster: Player[] = [];
    let draftedNamesText = "";

    if (isFullTier2Promotion) {
      // Subida do Tier 2 BR: preserva 100% do elenco real evoluído (mesmo OVR, atributos, reservas e história)!
      const usedRoles = new Set<Player["role"]>();
      for (const p of sourceRoster) {
        if (!p.sub && !usedRoles.has(p.role)) {
          usedRoles.add(p.role);
          mergedRoster.push(appendPlayerTeamHistory({ ...p, sub: false }, newTeamCleanName));
        } else {
          mergedRoster.push(appendPlayerTeamHistory({ ...p }, newTeamCleanName));
        }
      }
      const promotedAvgOvr = Math.round(
        mergedRoster
          .filter((p) => !p.sub)
          .reduce((s, p) => s + playerOverall(p), 0) /
          Math.max(1, mergedRoster.filter((p) => !p.sub).length),
      );
      draftedNamesText = `elenco integral preservado (OVR ${promotedAvgOvr})`;
    } else {
      const baseRoster = sourceRoster;
      const draftedRoles = new Set<Player["role"]>();
      const usedDraftIgns = new Set<string>([
        ...activeStarterIgns,
        ...retiredIgns,
        ...baseRoster.map((p) => p.ign.trim().toLowerCase()),
      ]);

      // Seleciona reforços fortes sem clube (sempre priorizando brasileiros para respeitar o teto de 2 imports)
      const draftBonus = Math.max(0, Math.min(6, applicant.draftOvrBonus ?? 0));
      const maxDraftPicks = draftBonus >= 4 ? 4 : 3;
      let importsPicked = 0;
      for (const cand of freePool) {
        if (draftedPlayers.length >= maxDraftPicks) break;
        if (draftedRoles.has(cand.role)) continue;
        const isBr = (cand.country ?? "BR").toUpperCase() === "BR";
        if (!isBr && importsPicked >= 1) continue;
        if (!isBr) importsPicked++;
        draftedRoles.add(cand.role);
        usedDraftIgns.add(cand.ign.trim().toLowerCase());
        draftedPlayers.push({
          ...cand,
          id: uid(),
          sub: false,
          contractSplits: 2,
        });
      }

      // Respeita o teto real de OVR da era (até 420 — nunca trava em 97!)
      const targetDraftOvr = Math.min(
        420,
        Math.max(78, Math.round(leagueAvgOvr - 3 + draftBonus)),
      );
      for (const role of rolesOrder) {
        if (draftedPlayers.length >= maxDraftPicks) break;
        if (draftedRoles.has(role)) continue;
        const freeStar = generateAcademyRookie({
          role,
          region: champ.region || "CBLOL",
          fallbackCountry: "BR",
          seedKey: `expdraft:${applicant.name}:${role}:${Date.now()}`,
          baseOverall: targetDraftOvr,
          usedIgns: usedDraftIgns,
        });
        const boost = Math.max(0, targetDraftOvr - Math.round(playerOverall(freeStar)));
        const calibrated: Player =
          boost > 0
            ? {
                ...freeStar,
                attrs: {
                  ...freeStar.attrs,
                  mechanics: clampPlayerAttr(freeStar.attrs.mechanics + boost),
                  gameIq: clampPlayerAttr(freeStar.attrs.gameIq + boost),
                  clutch: clampPlayerAttr(freeStar.attrs.clutch + boost),
                  consistency: clampPlayerAttr((freeStar.attrs.consistency ?? 70) + boost),
                  adaptability: clampPlayerAttr((freeStar.attrs.adaptability ?? 70) + boost),
                  mentality: clampPlayerAttr((freeStar.attrs.mentality ?? 70) + boost),
                },
              }
            : freeStar;
        draftedRoles.add(role);
        draftedPlayers.push({ ...calibrated, sub: false, contractSplits: 2 });
      }

      mergedRoster.push(...draftedPlayers.map((p) => appendPlayerTeamHistory(p, newTeamCleanName)));
      for (const role of rolesOrder) {
        if (draftedRoles.has(role)) continue;
        const existingRolePlayer = baseRoster.find((p) => p.role === role);
        if (existingRolePlayer) {
          mergedRoster.push(
            appendPlayerTeamHistory(
              { ...existingRolePlayer, sub: false },
              outTeam.name,
              newTeamCleanName,
            ),
          );
        } else {
          const fill = generateAcademyRookie({
            role,
            region: champ.region || "CBLOL",
            fallbackCountry: "BR",
            seedKey: `expfill:${applicant.name}:${role}:${Date.now()}`,
            baseOverall: Math.max(72, targetDraftOvr - 4),
            usedIgns: usedDraftIgns,
          });
          mergedRoster.push(
            appendPlayerTeamHistory(
              { ...fill, sub: false, contractSplits: 2 },
              `Academy · ${newTeamCleanName}`,
              newTeamCleanName,
            ),
          );
        }
      }

      draftedNamesText = draftedPlayers
        .map((p) => `${p.ign} (${Math.round(playerOverall(p))})`)
        .join(", ");
    }

    const monthlyRevM = Math.max(8, Math.round(applicant.monthlyRevenueM ?? 8));
    const annualRevM = monthlyRevM * 12;
    const newTeamId = uid();
    const newTeam: Team = {
      id: newTeamId,
      game: champ.game ?? "lol",
      name: newTeamCleanName,
      tag: applicant.tag.trim().toUpperCase(),
      region: champ.region || "CBLOL", // Torna-se oficialmente brasileira!
      guestInLeague: false,
      originRegion: undefined,
      logo: tier2Entry?.team.logo || applicant.logo || getOfficialLogo(applicant.name, applicant.tag),
      color: tier2Entry?.team.color || applicant.color || outTeam.color,
      roster: mergedRoster,
      manualRoster: true,
      headCoach: tier2Entry?.team.headCoach,
      coach: tier2Entry?.team.coach ?? tier2Entry?.team.headCoach?.name,
      isPartner: false,
      joinedAtSplitCount: champ.splitHistory?.length ?? 0,
      monthlyRevenueM: monthlyRevM,
      parachuteActive: false,
      budget: tier2Entry?.team.budget
        ? tier2Entry.team.budget
        : Math.max(
            applicant.startingBudgetK && applicant.startingBudgetK > 0
              ? applicant.startingBudgetK
              : 1600,
            Math.round(2400 * (leagueAvgOvr > 95 ? 1 + (leagueAvgOvr - 95) * 0.014 : 1)),
          ),
      culture: tier2Entry?.team.culture ?? Math.max(applicant.startingCulture ?? 62, 62),
      synergy: tier2Entry?.team.synergy ?? ((applicant.draftOvrBonus ?? 0) >= 4 ? 22 : 18),
    };

    const newsItem = {
      id: uid(),
      headline: isFullTier2Promotion
        ? `🇧🇷 ACESSO DO TIER 2 BR: ${newTeam.name} subiu ao CBLOL no lugar de ${outTeam.name} mantendo ${draftedNamesText}!`
        : `🇧🇷 EXPANSÃO CBLOL: ${newTeam.name} assumiu a vaga de ${outTeam.name} (caixa $${(newTeam.budget! / 1000).toFixed(1)}M · aporte $${annualRevM}M/ano) e contratou ${draftedNamesText}!`,
      fromTeam: outTeam.name,
      toTeam: newTeam.name,
      playerIgn: (isFullTier2Promotion ? mergedRoster[0] : draftedPlayers[0])?.ign || "Vaga Aberta",
      role: (isFullTier2Promotion ? mergedRoster[0] : draftedPlayers[0])?.role ?? ("mid" as const),
      kind: "signing" as const,
      date: new Date().toISOString(),
    };

    const swapId = (id: string | null): string | null => (id === outTeamId ? newTeamId : id);
    const hadFinishedMatches = champ.phases[0]?.matches.some(
      (m) => !!m.winnerId && (m.teamAId === outTeamId || m.teamBId === outTeamId),
    );

    setChampionships((prev) =>
      prev.map((c) => {
        // Se o clube BR aceito estava jogando de favor na LCS, libera a vaga de convidado lá
        // (arquivando em formerTeams para preservar histórico de partidas já disputadas na LCS).
        if (c.id !== championshipId && isLcsChampionship(c)) {
          const guestMatch = c.teams.find(
            (t) => t.guestInLeague && t.name.trim().toLowerCase() === acceptedNameKey,
          );
          if (guestMatch) {
            const nextFormer = [
              ...(c.formerTeams ?? []).filter((ft) => ft.id !== guestMatch.id),
              guestMatch,
            ];
            return {
              ...c,
              teams: c.teams.filter((t) => t.id !== guestMatch.id),
              formerTeams: nextFormer,
              updatedAt: Date.now(),
            };
          }
        }
        if (c.id !== championshipId) return c;
        const nextPhases = c.phases.map((p, phaseIdx) => {
          let nextGroups = p.groups?.map((g) => ({
            ...g,
            teamIds: g.teamIds.map((id) => (id === outTeamId ? newTeamId : id)),
          }));
          if (
            phaseIdx === 0 &&
            nextGroups &&
            nextGroups.length > 0 &&
            !nextGroups.some((g) => g.teamIds.includes(newTeamId))
          ) {
            let smallestIdx = 0;
            for (let i = 1; i < nextGroups.length; i++) {
              if (nextGroups[i].teamIds.length < nextGroups[smallestIdx].teamIds.length) {
                smallestIdx = i;
              }
            }
            nextGroups = nextGroups.map((g, gi) =>
              gi === smallestIdx ? { ...g, teamIds: [...g.teamIds, newTeamId] } : g,
            );
          }
          return {
            ...p,
            groups: nextGroups,
            seededTeamIds: p.seededTeamIds?.map((id) => (id === outTeamId ? newTeamId : id)),
            directTeamIds: p.directTeamIds?.map((id) => (id === outTeamId ? newTeamId : id)),
            matches: p.matches.map((m) =>
              m.winnerId
                ? m
                : {
                    ...m,
                    teamAId: swapId(m.teamAId),
                    teamBId: swapId(m.teamBId),
                  },
            ),
          };
        });
        const activeIds = new Set([
          ...c.teams.map((t) => (t.id === outTeamId ? newTeamId : t.id)),
          ...(c.serieB?.teams ?? []).map((t) => t.id),
        ]);
        const safeFormer = [
          ...(c.formerTeams ?? []).filter((ft) => !activeIds.has(ft.id)),
          outTeam,
        ];
        const nextBrTier2 = c.brTier2
          ? applyTier2PromotionSwap({
              brTier2: c.brTier2,
              promotedTeamName: applicant.name,
              outTeam,
            })
          : undefined;
        const nextChamp: Championship = {
          ...c,
          teams: c.teams.map((t) => (t.id === outTeamId ? newTeam : t)),
          phases: nextPhases,
          formerTeams: safeFormer,
          brTier2: nextBrTier2,
          transferHistory: [newsItem, ...(c.transferHistory ?? [])].slice(0, 40),
          updatedAt: Date.now(),
        };
        const withRoster = ensureCompleteChampionshipRosters(
          ensureTeamLogos(ensureTeamRosters(nextChamp)),
          careerRef.current.controlledClub?.teamName,
        );
        // Aplica imediatamente a regra obrigatória: máx 2 imports + mín 3 brasileiros titulares!
        return enforceImportCapOnChampionship(
          withRoster,
          careerRef.current,
          careerRef.current.controlledClub?.teamName,
        );
      }),
    );

    toast.success(`🇧🇷 ${newTeam.name} entrou no CBLOL (Draft de Expansão)!`, {
      description: hadFinishedMatches
        ? `${outTeam.name} desceu para o Tier 2 BR · Aporte $${annualRevM}M/ano · Draftou: ${draftedNamesText}. Jogos já encerrados permanecem com o clube anterior.`
        : `${outTeam.name} desceu para o Tier 2 BR · Aporte $${annualRevM}M/ano · Draftou: ${draftedNamesText}.`,
      duration: 7500,
    });
    return true;
  }, []);

  const [pendingRiotAnnouncement, setPendingRiotAnnouncement] = useState<RiotDecree | null>(null);
  const riotLastRunRef = useRef<number>(0);
  const riotBusyRef = useRef<boolean>(false);
  const matchTickCounterRef = useRef<number>(0);

  const dismissRiotAnnouncement = useCallback(() => {
    setPendingRiotAnnouncement(null);
  }, []);

  const applyRiotDecree = useCallback<StoreCtx["applyRiotDecree"]>(
    (decreeInput, game, opts) => {
      const fullDecree: RiotDecree = {
        ...decreeInput,
        id: uid(),
        createdAt: new Date().toISOString(),
      };

      // Atualiza as regras globais da Riot no CareerLedger
      setCareer((prev) => {
        const cur: RiotGlobalState = prev.riotGlobal ?? {
          importCap: null,
          metaMode: "normal",
          taxMultiplier: 1,
          decrees: [],
        };
        let nextState: RiotGlobalState = {
          ...cur,
          decrees: [fullDecree, ...cur.decrees].slice(0, 20),
        };
        if (fullDecree.actionType === "set_import_cap") {
          nextState.importCap = fullDecree.importCap ?? null;
        } else if (fullDecree.actionType === "meta_patch" && fullDecree.metaMode) {
          nextState.metaMode = fullDecree.metaMode;
        } else if (fullDecree.actionType === "luxury_tax" && typeof fullDecree.taxMultiplier === "number") {
          nextState.taxMultiplier = Math.max(0.7, Math.min(2.5, fullDecree.taxMultiplier));
        } else if (fullDecree.actionType === "transfer_ban" && fullDecree.targetClubName) {
          const tKey = fullDecree.targetClubName.trim().toLowerCase();
          nextState.bannedClubs = {
            ...(cur.bannedClubs ?? {}),
            [tKey]: fullDecree.title,
          };
        } else if (fullDecree.actionType === "lift_transfer_ban" && fullDecree.targetClubName) {
          const tKey = fullDecree.targetClubName.trim().toLowerCase();
          const nextBans = { ...(cur.bannedClubs ?? {}) };
          delete nextBans[tKey];
          const nextExempt = { ...(cur.emergencyExemptions ?? {}) };
          delete nextExempt[tKey];
          nextState.bannedClubs = nextBans;
          nextState.emergencyExemptions = nextExempt;
        } else if (fullDecree.actionType === "emergency_roster_exemption" && fullDecree.targetClubName) {
          const tKey = fullDecree.targetClubName.trim().toLowerCase();
          nextState.emergencyExemptions = {
            ...(cur.emergencyExemptions ?? {}),
            [tKey]: fullDecree.title,
          };
        } else if (fullDecree.actionType === "repeal_sanction" && fullDecree.targetClubName) {
          const tKey = fullDecree.targetClubName.trim().toLowerCase();
          const nextBans = { ...(cur.bannedClubs ?? {}) };
          delete nextBans[tKey];
          const nextExempt = { ...(cur.emergencyExemptions ?? {}) };
          delete nextExempt[tKey];
          nextState.bannedClubs = nextBans;
          nextState.emergencyExemptions = nextExempt;
        }

        // Perda de pontos no Ranking Global (sem tocar em ELO/atributos!)
        let nextGameTable = prev[game];
        if (fullDecree.actionType === "points_deduction" && fullDecree.targetClubName) {
          const tKey = fullDecree.targetClubName.trim().toLowerCase();
          const pts = Math.max(100, Math.min(350, Math.round(fullDecree.pointsDeducted ?? 180)));
          const existing = nextGameTable?.[tKey];
          if (existing) {
            nextGameTable = {
              ...(nextGameTable ?? {}),
              [tKey]: {
                ...existing,
                points: applyClubPointsDelta(existing.points, -pts),
              },
            };
          }
        }

        // Se a Riot multou, deduziu pontos ou estornou sanção do clube controlado pelo usuário, aplica no caixa!
        let nextControlled = prev.controlledClub;
        const fineAmount =
          fullDecree.actionType === "fine_club"
            ? Math.max(600, fullDecree.fineK ?? 1000)
            : fullDecree.actionType === "points_deduction"
              ? Math.max(400, fullDecree.fineK ?? 500)
              : 0;
        const refundAmount =
          fullDecree.actionType === "repeal_sanction"
            ? Math.max(0, Math.min(3000, Math.round(fullDecree.refundK ?? 0)))
            : 0;
        if (
          fineAmount > 0 &&
          fullDecree.targetClubName &&
          nextControlled &&
          nextControlled.game === game &&
          normKey(nextControlled.teamName) === normKey(fullDecree.targetClubName)
        ) {
          nextControlled = addClubCashDelta(
            nextControlled,
            -fineAmount,
            `⚖️ Sanção Riot Global: ${fullDecree.title}`,
          );
        } else if (
          refundAmount > 0 &&
          fullDecree.targetClubName &&
          nextControlled &&
          nextControlled.game === game &&
          normKey(nextControlled.teamName) === normKey(fullDecree.targetClubName)
        ) {
          nextControlled = addClubCashDelta(
            nextControlled,
            refundAmount,
            `⚖️ Estorno Riot Global: ${fullDecree.title}`,
          );
        }

        return {
          ...prev,
          [game]: nextGameTable,
          controlledClub: nextControlled,
          riotGlobal: nextState,
        };
      });

      // Suspensão competitiva REAL de jogador: afasta o titular para o banco (sem nerfar OVR/atributos)
      // e promove o reserva da função (ou novato da base) para jogar no lugar!
      if (fullDecree.actionType === "suspend_star" && fullDecree.targetClubName) {
        const targetKey = normKey(fullDecree.targetClubName);
        const targetIgnKey = fullDecree.targetPlayerIgn?.trim().toLowerCase() || "";
        setChampionships((prev) =>
          prev.map((c) => {
            if ((c.game ?? "lol") !== game) return c;
            const usedIgns = new Set<string>();
            for (const tm of [...c.teams, ...(c.serieB?.teams ?? [])]) {
              for (const pl of tm.roster ?? []) usedIgns.add(normKey(pl.ign));
            }
            const patch = (teams: Team[]) =>
              teams.map((t) => {
                if (normKey(t.name) !== targetKey) return t;
                const baseRoster = ensureRoster(t) ?? [];
                const starters = pickStarters(baseRoster);
                const chosen =
                  (targetIgnKey
                    ? baseRoster.find((p) => !p.sub && p.ign.trim().toLowerCase() === targetIgnKey)
                    : undefined) ??
                  [...starters].sort((a, b) => playerOverall(b) - playerOverall(a))[0];
                if (!chosen) return t;

                let nextRoster = baseRoster.map((p) =>
                  p.id === chosen.id ? { ...p, sub: true } : p,
                );
                const existingSubIdx = nextRoster.findIndex(
                  (p) => p.id !== chosen.id && p.sub && p.role === chosen.role,
                );
                if (existingSubIdx >= 0) {
                  nextRoster[existingSubIdx] = { ...nextRoster[existingSubIdx], sub: false };
                } else {
                  const emergencyRookie = generateAcademyRookie({
                    role: chosen.role,
                    region: t.region || c.region,
                    fallbackCountry: chosen.country,
                    seedKey: `riot-ban:${c.id}:${t.id}:${chosen.id}:${Date.now()}`,
                    usedIgns,
                  });
                  nextRoster = [...nextRoster, emergencyRookie];
                }
                return {
                  ...t,
                  roster: nextRoster,
                  manualRoster: true,
                  players: nextRoster.filter((p) => !p.sub).map((p) => p.ign),
                };
              });

            return {
              ...c,
              teams: patch(c.teams),
              serieB: c.serieB ? { ...c.serieB, teams: patch(c.serieB.teams) } : c.serieB,
            };
          }),
        );
      }

      if (opts?.showPopup && fullDecree.actionType !== "status_quo") {
        setPendingRiotAnnouncement(fullDecree);
      } else {
        toast.message(`⚖️ Decreto Oficial da Riot: ${fullDecree.title}`, {
          description: fullDecree.summaryEffect,
          duration: 7000,
        });
      }
    },
    [],
  );

  const maybeTriggerAutonomousRiotCouncil = useCallback(
    (triggerReason: string, game: GameId, opts?: { force?: boolean }) => {
      if (typeof window === "undefined") return;
      if (!isGeminiEnabled() || riotBusyRef.current) return;
      const now = Date.now();
      const cooldownMs = opts?.force ? 20_000 : 45_000;
      if (now - riotLastRunRef.current < cooldownMs) return;

      riotBusyRef.current = true;
      riotLastRunRef.current = now;

      window.setTimeout(() => {
        void (async () => {
          try {
            const curChamps = championshipsRef.current;
            const curCareer = careerRef.current;
            const currentRules: RiotGlobalState = curCareer.riotGlobal ?? {
              importCap: null,
              metaMode: "normal",
              taxMultiplier: 1,
              decrees: [],
            };

            const ecosystemReport = buildFairRiotEcosystemReport({
              championships: curChamps,
              career: curCareer,
              game,
              triggerReason,
            });

            const universeContext = buildSimulatorUniverseContext({
              championships: curChamps,
              career: curCareer,
              game,
            });

            const rawDecree = await runRiotGlobalCouncilAI({
              game,
              currentRules,
              ecosystemReport,
              universeContext,
            });
            const decree = enforceFairRiotDecree({
              decree: rawDecree,
              currentRules,
              championships: curChamps,
              career: curCareer,
              game,
            });

            // Se a Riot concluiu que tudo está normal, não interrompe o usuário
            if (decree.actionType !== "status_quo") {
              applyRiotDecree(decree, game, { showPopup: true });
            }
          } catch (err) {
            console.warn("[RiotGlobal] Erro na avaliação autônoma:", err);
          } finally {
            riotBusyRef.current = false;
          }
        })();
      }, 700);
    },
    [applyRiotDecree],
  );

  useEffect(() => {
    triggerRiotRef.current = maybeTriggerAutonomousRiotCouncil;
  }, [maybeTriggerAutonomousRiotCouncil]);

  const applyClubDilemmaEffect = useCallback<StoreCtx["applyClubDilemmaEffect"]>(
    ({
      championshipId,
      teamId,
      teamName,
      game,
      cultureDelta,
      synergyDelta,
      formDelta,
      cashDeltaK,
      label,
    }) => {
      const targetKey = normKey(teamName);
      setChampionships((prev) =>
        prev.map((c) => {
          if ((c.game ?? "lol") !== game) return c;
          const patchTeam = (t: Team): Team => {
            if (normKey(t.name) !== targetKey) return t;
            return {
              ...t,
              culture: Math.max(10, Math.min(100, Math.round((t.culture ?? 50) + cultureDelta))),
              synergy: Math.max(0, Math.min(50, Math.round((t.synergy ?? 15) + synergyDelta))),
            };
          };
          let nextChamp: Championship = {
            ...c,
            teams: c.teams.map(patchTeam),
            serieB: c.serieB ? { ...c.serieB, teams: c.serieB.teams.map(patchTeam) } : c.serieB,
          };
          if (c.id === championshipId && formDelta !== 0) {
            const cur = nextChamp.momentum?.[teamId] ?? { form: 50, streak: 0 };
            const baseForm = Number.isFinite(cur.form) ? cur.form : 50;
            nextChamp = {
              ...nextChamp,
              momentum: {
                ...(nextChamp.momentum ?? {}),
                [teamId]: {
                  ...cur,
                  form: Math.max(0, Math.min(100, Math.round(baseForm + formDelta))),
                  lastDelta: formDelta,
                },
              },
            };
          }
          return nextChamp;
        }),
      );

      if (cashDeltaK !== 0) {
        const controlled = careerRef.current.controlledClub;
        if (controlled && controlled.game === game && normKey(controlled.teamName) === targetKey) {
          adjustControlledCash(cashDeltaK, label);
        }
      }
    },
    [adjustControlledCash],
  );

  const recordClubRaid = useCallback<StoreCtx["recordClubRaid"]>(
    ({ victimTeamName, playerIgn, playerOvr, statement, counterTarget }) => {
      const victimKey = normKey(victimTeamName);
      const prevEntry = careerRef.current.controlledClub?.hostility?.[victimKey];
      const nextLevel = Math.min(4, (prevEntry?.level ?? 0) + (playerOvr >= 82 ? 1 : 1));
      const now = new Date().toISOString();

      setCareer((prev) => {
        const club = prev.controlledClub;
        if (!club) return prev;
        const curHostility = club.hostility ?? {};
        const cur = curHostility[victimKey];
        const raidedPlayers = Array.from(new Set([...(cur?.raidedPlayers ?? []), playerIgn]));
        const computedLevel = Math.min(4, (cur?.level ?? 0) + 1);

        const defaultMsg =
          computedLevel >= 3
            ? `⛔ EMBARGO & INIMIGO MORTAL: ${victimTeamName} rompeu relações com a ${club.teamName} após você levar ${playerIgn} (${raidedPlayers.length} jogadores roubados)!`
            : computedLevel === 2
              ? `🔥 GUERRA DE DIRETORIAS: ${victimTeamName} está furiosa após você tirar ${playerIgn}! Multas subiram +150% e eles prometeram revidar.`
              : `😠 DIRETORIA IRRITADA: ${victimTeamName} não gostou nada de perder ${playerIgn} para a ${club.teamName}. Próximas multas +60%!`;

        const nextAlerts = [
          {
            id: uid(),
            kind: "rival_raid" as const,
            playerIgn,
            title:
              computedLevel >= 2
                ? `🔥 Guerra aberta com ${victimTeamName}!`
                : `😠 ${victimTeamName} irritada no mercado`,
            message: statement || defaultMsg,
            createdAt: now,
          },
          ...(club.alerts ?? []),
        ].slice(0, 8);

        let nextOffers = club.offers ?? [];
        if (computedLevel >= 2 && counterTarget) {
          const alreadyHas = nextOffers.some(
            (o) =>
              normKey(o.fromTeamName) === victimKey &&
              normKey(o.playerIgn) === normKey(counterTarget.playerIgn),
          );
          if (!alreadyHas) {
            nextOffers = [
              {
                id: uid(),
                fromTeamName: victimTeamName,
                fromRegion: "RIVAL",
                playerIgn: counterTarget.playerIgn,
                playerRole: counterTarget.role,
                amount: counterTarget.offerK,
                isBiggerClub: true,
                createdAt: now,
              },
              ...nextOffers,
            ].slice(0, 8);
          }
        }

        return {
          ...prev,
          controlledClub: {
            ...club,
            alerts: nextAlerts,
            offers: nextOffers,
            hostility: {
              ...curHostility,
              [victimKey]: {
                teamName: victimTeamName,
                level: computedLevel,
                raidedPlayers,
                lastStatement: statement || cur?.lastStatement || defaultMsg,
                updatedAt: now,
              },
            },
          },
        };
      });

      if (nextLevel >= 2) {
        triggerRiotRef.current(
          `Guerra de mercado aberta: assédio agressivo de jogadores contra ${victimTeamName} (nível ${nextLevel})`,
          careerRef.current.controlledClub?.game ?? "lol",
          { force: true },
        );
      }

      return nextLevel;
    },
    [],
  );

  const executePlayerTrade = useCallback<StoreCtx["executePlayerTrade"]>(
    ({ game, myTeamName, rivalTeamName, myPlayerIgn, rivalPlayerIgn, cashPaidByMeK }) => {
      const myKey = normKey(myTeamName);
      const rivalKey = normKey(rivalTeamName);
      const myIgnKey = myPlayerIgn.trim().toLowerCase();
      const rivalIgnKey = rivalPlayerIgn.trim().toLowerCase();
      if (!myKey || !rivalKey || myKey === rivalKey || !myIgnKey || !rivalIgnKey) return false;

      // Localiza os objetos completos dos dois jogadores no estado atual
      let myPlayerObj: Player | null = null;
      let rivalPlayerObj: Player | null = null;
      for (const c of championshipsRef.current) {
        if ((c.game ?? "lol") !== game) continue;
        for (const t of [...c.teams, ...(c.serieB?.teams ?? [])]) {
          const tk = normKey(t.name);
          if (tk === myKey && !myPlayerObj) {
            myPlayerObj =
              (t.roster ?? []).find((p) => p.ign.trim().toLowerCase() === myIgnKey) ?? null;
          }
          if (tk === rivalKey && !rivalPlayerObj) {
            rivalPlayerObj =
              (t.roster ?? []).find((p) => p.ign.trim().toLowerCase() === rivalIgnKey) ?? null;
          }
        }
      }
      if (!myPlayerObj || !rivalPlayerObj) return false;

      const sentToRival: Player = appendPlayerTeamHistory(
        { ...myPlayerObj, id: myPlayerObj.id || uid() },
        myTeamName,
        rivalTeamName,
      );
      const sentToMe: Player = appendPlayerTeamHistory(
        { ...rivalPlayerObj, id: rivalPlayerObj.id || uid() },
        rivalTeamName,
        myTeamName,
      );
      const now = new Date().toISOString();

      setChampionships((prev) =>
        prev.map((c) => {
          if ((c.game ?? "lol") !== game) return c;
          const allTeams = [...c.teams, ...(c.serieB?.teams ?? [])];
          const usedIgns = new Set<string>();
          for (const tm of allTeams) {
            for (const p of tm.roster ?? []) usedIgns.add(normKey(p.ign));
          }

          const patchList = (list: Team[]): Team[] =>
            list.map((t) => {
              const tk = normKey(t.name);
              if (tk === myKey) {
                const withoutMine = (t.roster ?? []).filter(
                  (p) => p.ign.trim().toLowerCase() !== myIgnKey && p.ign.trim().toLowerCase() !== rivalIgnKey,
                );
                const hasStarterInRole = withoutMine.some((p) => !p.sub && p.role === sentToMe.role);
                const incoming: Player = { ...sentToMe, sub: hasStarterInRole };
                const nextRoster = [...withoutMine, incoming];
                const patched: Team = {
                  ...t,
                  roster: nextRoster,
                  manualRoster: true,
                  players: nextRoster.filter((p) => !p.sub).map((p) => p.ign),
                  synergy: Math.max(0, (t.synergy ?? 15) - 3),
                };
                return fillMissingStarterRoles(patched, c.region, usedIgns, `trade-my:${c.id}`);
              }
              if (tk === rivalKey) {
                const withoutRival = (t.roster ?? []).filter(
                  (p) => p.ign.trim().toLowerCase() !== rivalIgnKey && p.ign.trim().toLowerCase() !== myIgnKey,
                );
                const hasStarterInRole = withoutRival.some((p) => !p.sub && p.role === sentToRival.role);
                const incoming: Player = { ...sentToRival, sub: hasStarterInRole };
                const nextRoster = [...withoutRival, incoming];
                const patched: Team = {
                  ...t,
                  roster: nextRoster,
                  players: nextRoster.filter((p) => !p.sub).map((p) => p.ign),
                  synergy: Math.max(0, (t.synergy ?? 15) - 3),
                };
                return fillMissingStarterRoles(patched, c.region, usedIgns, `trade-rival:${c.id}`);
              }
              return t;
            });

          const touchesChamp = allTeams.some((t) => normKey(t.name) === myKey || normKey(t.name) === rivalKey);
          if (!touchesChamp) return c;

          const cashNote =
            cashPaidByMeK > 0
              ? ` + $${cashPaidByMeK}k`
              : cashPaidByMeK < 0
                ? ` (recebendo $${Math.abs(cashPaidByMeK)}k)`
                : "";
          const newsItem = {
            id: uid(),
            headline: `🔄 TROCA OFICIAL: ${myTeamName} envia ${sentToRival.ign}${cashNote} para ${rivalTeamName} por ${sentToMe.ign}!`,
            fromTeam: rivalTeamName,
            toTeam: myTeamName,
            playerIgn: sentToMe.ign,
            role: sentToMe.role,
            kind: "trade" as const,
            value: Math.abs(cashPaidByMeK),
            date: now,
          };

          return deduplicateChampionshipRosters({
            ...c,
            teams: patchList(c.teams),
            serieB: c.serieB ? { ...c.serieB, teams: patchList(c.serieB.teams) } : c.serieB,
            transferHistory: [newsItem, ...(c.transferHistory ?? [])].slice(0, 60),
          });
        }),
      );

      if (cashPaidByMeK !== 0) {
        adjustControlledCash(
          -cashPaidByMeK,
          `Troca: ${sentToRival.ign} ⇄ ${sentToMe.ign} (${rivalTeamName})`,
        );
      }

      return true;
    },
    [adjustControlledCash],
  );

  useEffect(() => {
    if (!liveLocalSim.active || liveLocalSim.paused) return;
    const intervalMs = liveLocalSim.speed === 2 ? 900 : 1800;

    const runOneRoundTick = () => {
      const list = championshipsRef.current;
      const simulatedLeagues: string[] = [];
      let totalRemainingAfter = 0;

      for (const c of list) {
        if (!isLocalLeagueForLiveSim(c, liveLocalSim.game)) continue;
        const cblol = isCblolLeague(c);

        const divisions: Array<{ division: Division; teams: Team[]; phases: Phase[] }> = [
          { division: 1, teams: c.teams, phases: c.phases },
        ];
        if (c.serieB) {
          divisions.push({ division: 2, teams: c.serieB.teams, phases: c.serieB.phases });
        }

        let leagueSimulatedThisTick = false;

        for (const div of divisions) {
          const groupPhases = div.phases.filter((p) => p.kind === "groups");
          const bracketPhases = cblol ? [] : div.phases.filter((p) => p.kind === "bracket");
          let divActedThisTick = false;

          // 1. Fase de Grupos (todas as ligas locais, incluindo CBLOL)
          for (const phase of groupPhases) {
            const { openTotal, roundMatches } = getNextOpenGroupRound(phase);
            if (openTotal === 0) continue;

            if (divActedThisTick) {
              totalRemainingAfter += openTotal;
              continue;
            }

            divActedThisTick = true;
            leagueSimulatedThisTick = true;

            const careerTable = careerRef.current[c.game ?? "lol"];
            const batch: Array<{ matchId: string; winnerId: string; score: { a: number; b: number } }> = [];
            for (const m of roundMatches) {
              if (!m.teamAId || !m.teamBId) continue;
              const score = simulateForMatch(c, m, careerTable);
              batch.push({
                matchId: m.id,
                winnerId: score.a > score.b ? m.teamAId : m.teamBId,
                score,
              });
            }

            if (batch.length > 0) {
              batchSetMatchResults(c.id, phase.id, batch);
            }
            const remainingInPhase = Math.max(0, openTotal - batch.length);
            totalRemainingAfter += remainingInPhase;
          }

          // Se é não-CBLOL e ainda tem playoffs pela frente depois dos grupos, mantém rodando
          if (divActedThisTick && bracketPhases.length > 0) {
            totalRemainingAfter += 1;
            continue;
          }

          // 2. Playoffs até a Grande Final (somente ligas locais que NÃO sejam CBLOL)
          if (!cblol && !divActedThisTick) {
            for (const phase of bracketPhases) {
              const info = getNextOpenBracketRound(phase);
              if (info.needsAdvance) {
                const idx = div.phases.findIndex((p) => p.id === phase.id);
                const prevPhase = idx > 0 ? div.phases[idx - 1] : null;
                if (!prevPhase || isPhaseComplete(prevPhase)) {
                  advanceToPhase(c.id, phase.id);
                  divActedThisTick = true;
                  leagueSimulatedThisTick = true;
                  totalRemainingAfter += 1;
                  break;
                }
                continue;
              }

              if (info.playableNow.length === 0) continue;

              divActedThisTick = true;
              leagueSimulatedThisTick = true;

              const careerTable = careerRef.current[c.game ?? "lol"];
              const batch: Array<{ matchId: string; winnerId: string; score: { a: number; b: number } }> = [];
              for (const m of info.playableNow) {
                if (!m.teamAId || !m.teamBId) continue;
                const score = simulateForMatch(c, m, careerTable);
                batch.push({
                  matchId: m.id,
                  winnerId: score.a > score.b ? m.teamAId : m.teamBId,
                  score,
                });
              }

              if (batch.length > 0) {
                batchSetMatchResults(c.id, phase.id, batch);

                // Se resolveu a Grande Final de uma liga não-CBLOL, salva o campeão automaticamente no histórico!
                const isLastBracket = phase.id === bracketPhases[bracketPhases.length - 1]?.id;
                if (isLastBracket) {
                  for (const res of batch) {
                    const m = info.playableNow.find((x) => x.id === res.matchId);
                    if (!m || !isGrandFinalBracketMatch(phase, m)) continue;
                    // Se existe partida de bracket reset pendente e o campeão da lower ganhou o jogo 1, aguarda o reset
                    const hasReset = phase.matches.some((x) => x.bracketSide === "reset");
                    if (m.bracketSide === "grand" && hasReset && res.winnerId === m.teamBId) {
                      continue;
                    }
                    const champTeam = div.teams.find((t) => t.id === res.winnerId);
                    if (champTeam) {
                      const splitToSave =
                        liveLocalSim.splitLabel?.trim() ||
                        sanitizeChampionshipSeason(c.season, c.history) ||
                        `Split ${(c.history?.length ?? 0) + 1}`;
                      saveChampionToHistory(
                        c.id,
                        {
                          teamName: champTeam.name,
                          teamTag: champTeam.tag,
                          teamLogo: champTeam.logo,
                          splitLabel: splitToSave,
                        },
                        div.division,
                      );
                    }
                  }
                }
              }
              const remainingNonFinal = Math.max(0, info.nonFinalRemainingTotal - batch.length);
              totalRemainingAfter += remainingNonFinal;
              break;
            }
          }
        }

        if (leagueSimulatedThisTick) {
          simulatedLeagues.push(c.name);
        }
      }

      if (simulatedLeagues.length > 0 && liveLocalSim.game === "lol") {
        // Garante que o Tier 2 BR oculto acompanhe em tempo real cada rodada do split das ligas
        // (mesmo se o CBLOL já tiver concluído/pulado parte da fase de grupos ou iniciado sem agenda).
        setChampionships((prev) => {
          let changed = false;
          const mapped = prev.map((c) => {
            if (!isCblolChampionship(c)) return c;
            const nextTier2 = syncBrTier2WithCblol({
              cblolChamp: c,
              allChampionships: prev,
            });
            if (
              c.brTier2 &&
              c.brTier2.currentRound === nextTier2.currentRound &&
              c.brTier2.splitLabel === nextTier2.splitLabel &&
              c.brTier2.teams.length === nextTier2.teams.length
            ) {
              return c;
            }
            changed = true;
            return { ...c, brTier2: nextTier2 };
          });
          return changed ? mapped : prev;
        });
      }

      if (simulatedLeagues.length === 0 || totalRemainingAfter === 0) {
        setLiveLocalSim((prev) => ({
          ...prev,
          active: false,
          paused: false,
          roundTick: simulatedLeagues.length > 0 ? prev.roundTick + 1 : prev.roundTick,
          activeLeagueNames: [],
          completed: true,
        }));
        toast.success("🏆 Simulação das ligas concluída!", {
          description: liveLocalSim.splitLabel
            ? `CBLOL concluiu os grupos (Playoffs livres) · Demais ligas finalizadas e campeões salvos (${liveLocalSim.splitLabel})!`
            : "CBLOL concluiu os grupos (Playoffs livres) · Demais ligas finalizadas e campeões salvos!",
          duration: 8500,
        });
        triggerRiotRef.current(
          "Fim da simulação das ligas locais — revisão geral do equilíbrio da temporada",
          liveLocalSim.game,
        );
      } else {
        setLiveLocalSim((prev) => ({
          ...prev,
          roundTick: prev.roundTick + 1,
          activeLeagueNames: simulatedLeagues,
        }));
      }
    };

    const timer = window.setInterval(runOneRoundTick, intervalMs);
    return () => window.clearInterval(timer);
  }, [
    liveLocalSim.active,
    liveLocalSim.paused,
    liveLocalSim.speed,
    liveLocalSim.game,
    liveLocalSim.splitLabel,
    advanceToPhase,
    batchSetMatchResults,
    getNextOpenBracketRound,
    getNextOpenGroupRound,
    isCblolLeague,
    isGrandFinalBracketMatch,
    isLocalLeagueForLiveSim,
    saveChampionToHistory,
  ]);

  const runScrimBlock: StoreCtx["runScrimBlock"] = useCallback(
    (championshipId, division, blockLabel) => {
      const current = championshipsRef.current.find((c) => c.id === championshipId);
      if (!current) return [];
      const isIntl = isInternationalChamp(current);
      const res = runChampionshipScrimBlock({
        championship: current,
        career: careerRef.current,
        division,
        isInternational: isIntl,
        blockLabel,
      });
      if (res.entries.length > 0) {
        setChampionships((prev) => {
          const nextList = prev.map((c) => (c.id === championshipId ? res.championship : c));
          return syncTeamRostersAcrossChampionships(nextList, res.championship);
        });
      }
      return res.entries;
    },
    [],
  );

  const inviteScrim: StoreCtx["inviteScrim"] = useCallback(
    (championshipId, division, inviterTeamId, inviteeTeamId, blockLabel) => {
      const current = championshipsRef.current.find((c) => c.id === championshipId);
      if (!current) return null;
      const isIntl = isInternationalChamp(current);
      const res = runSingleScrimInvite({
        championship: current,
        career: careerRef.current,
        division,
        isInternational: isIntl,
        inviterTeamId,
        inviteeTeamId,
        blockLabel,
      });
      if (res.entry) {
        setChampionships((prev) => {
          const nextList = prev.map((c) => (c.id === championshipId ? res.championship : c));
          return syncTeamRostersAcrossChampionships(nextList, res.championship);
        });
      }
      return res.entry;
    },
    [],
  );

  const toggleAutoScrims: StoreCtx["toggleAutoScrims"] = useCallback((championshipId, enabled) => {
    setChampionships((prev) =>
      prev.map((c) => (c.id === championshipId ? { ...c, autoScrims: enabled } : c)),
    );
  }, []);

  const clearScrimLog: StoreCtx["clearScrimLog"] = useCallback((championshipId) => {
    setChampionships((prev) =>
      prev.map((c) => (c.id === championshipId ? { ...c, scrimLog: [] } : c)),
    );
  }, []);

  const value = useMemo<StoreCtx>(
    () => ({
      championships,
      hydrated,
      career,
      liveLocalSim,
      startLiveLocalGroupsSim,
      togglePauseLiveLocalSim,
      setLiveLocalSimSpeed,
      stopLiveLocalSim,
      dismissLiveLocalSimBanner,
      optimizeStorage,
      getChampionship: (id) => championships.find((c) => c.id === id),
      updateChampionship,
      addChampionship,
      removeChampionship,
      setMatchResult,
      batchSetMatchResults,
      resetPhase,
      resetChampionship,
      advanceToPhase,
      seedPhaseTeams,
      syncChampionshipRosters,
      runScrimBlock,
      inviteScrim,
      toggleAutoScrims,
      clearScrimLog,
      redrawSwiss,
      redrawGroups,
      updateTeam,
      controlTeamRoster,
      claimControlledClub,
      releaseControlledClub,
      adjustControlledCash,
      donateToSerieBTeam,
      applyClubDilemmaEffect,
      recordClubRaid,
      executePlayerTrade,
      respondClubOffer,
      completePlayerSale,
      dismissClubAlert,
      hireClubCoach,
      assignSlotTeam,
      addTeamsToDivision,
      setupSerieB,
      clearSerieB,
      setupPromotion,
      setPromotionResult,
      createNextSplit,
      advanceToNextSplit,
      advanceInternationalEdition: advanceInternationalEditionCallback,
      seedCopaGlobalFromRanking,
      seedIntercontinentalFromChampions,
      seedDemaciaCupFromWorstTeams,
      convertCblolToConferences,
      disableConferences,
      togglePartnerTeam,
      inviteBrazilianGuestsToLcs,
      syncBrTier2,
      replaceNonPartnerWithGlobalApplicant,
      applyRiotDecree,
      pendingRiotAnnouncement,
      dismissRiotAnnouncement,
      activeBallonDorGala,
      openBallonDorGala,
      closeBallonDorGala,
      triggerBallonDorCeremony,
      runGlobalTransferWindow: runGlobalTransferWindowCallback,
      exportChampionship: (id) => {
        const c = championships.find((x) => x.id === id);
        // Exporta a versão ENXUTA (mesma que vai para o localStorage) para o
        // backup ter o mesmo tamanho do que está salvo.
        return c ? JSON.stringify(storableChampionship(c), null, 2) : "";
      },
      importChampionship: (json) => {
        let parsed: unknown;
        try {
          parsed = JSON.parse(json);
        } catch (err) {
          const detail = err instanceof Error ? err.message : String(err);
          return { ok: false, error: `JSON inválido: ${detail}` };
        }
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          return { ok: false, error: "O conteúdo não tem o formato de um campeonato." };
        }
        const raw = parsed as Partial<Championship>;
        if (!raw.name || !Array.isArray(raw.teams) || !Array.isArray(raw.phases)) {
          return {
            ok: false,
            error: "Faltam campos obrigatórios no arquivo (name, teams, phases).",
          };
        }
        const c = migrateChampionship({
          ...(raw as Championship),
          id: uid(),
          game: raw.game ?? "lol",
        });
        setChampionships((prev) => [...prev, ensureTeamLogos(ensureTeamRosters(c))]);
        return { ok: true };
      },
      saveChampionToHistory,
      resetCareer,
    }),
    [
      championships,
      hydrated,
      career,
      liveLocalSim,
      startLiveLocalGroupsSim,
      togglePauseLiveLocalSim,
      setLiveLocalSimSpeed,
      stopLiveLocalSim,
      dismissLiveLocalSimBanner,
      optimizeStorage,
      updateChampionship,
      addChampionship,
      removeChampionship,
      setMatchResult,
      batchSetMatchResults,
      resetPhase,
      resetChampionship,
      advanceToPhase,
      seedPhaseTeams,
      syncChampionshipRosters,
      runScrimBlock,
      inviteScrim,
      toggleAutoScrims,
      clearScrimLog,
      redrawSwiss,
      redrawGroups,
      updateTeam,
      controlTeamRoster,
      claimControlledClub,
      releaseControlledClub,
      adjustControlledCash,
      donateToSerieBTeam,
      applyClubDilemmaEffect,
      recordClubRaid,
      executePlayerTrade,
      respondClubOffer,
      completePlayerSale,
      dismissClubAlert,
      hireClubCoach,
      assignSlotTeam,
      addTeamsToDivision,
      setupSerieB,
      clearSerieB,
      setupPromotion,
      setPromotionResult,
      createNextSplit,
      advanceToNextSplit,
      advanceInternationalEditionCallback,
      seedCopaGlobalFromRanking,
      seedIntercontinentalFromChampions,
      seedDemaciaCupFromWorstTeams,
      convertCblolToConferences,
      disableConferences,
      togglePartnerTeam,
      inviteBrazilianGuestsToLcs,
      syncBrTier2,
      replaceNonPartnerWithGlobalApplicant,
      applyRiotDecree,
      pendingRiotAnnouncement,
      dismissRiotAnnouncement,
      activeBallonDorGala,
      openBallonDorGala,
      closeBallonDorGala,
      triggerBallonDorCeremony,
      runGlobalTransferWindowCallback,
      saveChampionToHistory,
      resetCareer,
    ],
  );

  // Medição real do uso — só calculada quando há erro (evita varrer o
  // localStorage a cada render).
  const usage = storageError ? getStorageUsage() : null;

  return (
    <Ctx.Provider value={value}>
      {storageError ? (
        <div className="sticky top-0 z-[999] border-b-2 border-blood bg-blood px-4 py-2 text-center">
          <div className="text-[11px] font-bold uppercase tracking-widest text-white">
            ⚠️ {storageError}
          </div>
          {usage ? (
            <div className="mt-1 text-[10px] font-bold uppercase tracking-widest text-white/80">
              armazenamento: {usage.usedKB} / ~{usage.limitKB} KB ({Math.round(usage.pct)}%)
            </div>
          ) : null}
          <button
            type="button"
            onClick={async () => {
              const saved = await optimizeStorage();
              const after = getStorageUsage();
              setStorageError(null);
              alert(
                saved > 0
                  ? `Otimizado! Economizou ${saved} KB. Uso atual: ${after.usedKB} de ~${after.limitKB} KB.`
                  : `Nada para comprimir — os dados já estão leves (${after.usedKB} KB). Tente remover campeonatos antigos.`,
              );
            }}
            className="mt-1 border-2 border-white/60 bg-white/10 px-4 py-1.5 text-[11px] font-bold uppercase tracking-widest text-white hover:bg-white hover:text-blood"
          >
            🔧 Otimizar armazenamento (comprimir logos)
          </button>
        </div>
      ) : null}
      {children}
    </Ctx.Provider>
  );
}

export function useStore() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useStore must be used inside StoreProvider");
  return ctx;
}
