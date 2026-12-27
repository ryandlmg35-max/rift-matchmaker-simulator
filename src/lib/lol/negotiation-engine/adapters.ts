/**
 * Adaptadores entre o núcleo puro de negociação (`negotiation-engine`) e os dois
 * modelos de dados paralelos do repositório:
 * 1. Modo Simulador (`Championship`, `Team`, `Player`, `CareerLedger`)
 * 2. Modo Carreira de Manager (`ManagerCareerState`, `CareerTeam`, `CareerPlayer`)
 *
 * Também contém funções puras de migração para saves antigos (sem React, sem localStorage).
 */

import {
  ATTR_CAP_SAVE_VERSION,
  effectiveRating,
  ensureRoster,
  getResolvedAttrs,
  migrateLegacyOvercapPlayers,
  pickStarters,
  playerOverall,
} from "../players";
import { getOfficialRegionRanking, inferTeamRegion, normalizeRegion } from "../international";
import type { CareerLedger, Championship, GameId, Player, PlayerRole, Team } from "../types";
import type {
  CareerPlayer,
  CareerTeam,
  LeagueId,
  ManagerCareerState,
} from "../manager-career";
import type {
  NegotiationClub,
  NegotiationPlayer,
  SquadRole,
  SwapCandidate,
} from "./types";
import { computeUnifiedFairSalaryK, computeUnifiedMarketValueK } from "./valuation";

const REGION_PRESTIGE_MAP: Record<string, number> = {
  LCK: 96,
  LPL: 94,
  LEC: 83,
  LCS: 80,
  CBLOL: 71,
  LCP: 69,
  PCS: 69,
};

const RANK_BASE_PRESTIGE = [96, 92, 85, 80, 74, 69];

const REGION_NATIVE_COUNTRIES: Record<string, string[]> = {
  LCK: ["KR"],
  LPL: ["CN", "TW", "HK"],
  LEC: ["EU", "DE", "FR", "ES", "PL", "DK", "SE", "GB", "BE", "NL", "TR", "CZ", "RO", "NO", "FI", "SI"],
  LCS: ["US", "CA", "AU"],
  CBLOL: ["BR"],
  LCP: ["TW", "VN", "JP", "TH", "PH", "SG", "HK"],
};

/** Converte aliases como "BR", "Brasil", "NA", "KR", "EMEA" para o código oficial da liga ("CBLOL", "LCS", "LCK", "LEC"). */
export function canonicalLeagueCode(regionRaw?: string, game: GameId = "lol"): string {
  const norm = normalizeRegion(regionRaw ?? "", game);
  if (norm && norm !== "INTERNACIONAL") return norm;
  const raw = (regionRaw ?? "CBLOL").trim().toUpperCase();
  if (!raw || raw === "BR" || raw === "BRASIL" || raw === "BRAZIL" || raw === "LTAS") return "CBLOL";
  if (raw === "NA" || raw === "LTA" || raw === "LTAN") return "LCS";
  if (raw === "EU" || raw === "EMEA" || raw === "EULCS") return "LEC";
  if (raw === "KR" || raw === "KOREA" || raw === "COREIA") return "LCK";
  if (raw === "CN" || raw === "CHINA") return "LPL";
  if (raw === "PCS" || raw === "VCS" || raw === "APAC" || raw === "PACIFICO") return "LCP";
  return raw;
}

function countRegionInternationalTitles(
  canonicalReg: string,
  career?: CareerLedger,
  championships?: Championship[],
  game: GameId = "lol",
): number {
  const seen = new Set<string>();
  let count = 0;

  const teamRegByName = new Map<string, string>();
  for (const [k, row] of Object.entries(career?.[game] ?? {})) {
    const r = normalizeRegion(row.region ?? "", game) || inferTeamRegion(row.name, row.region);
    if (r) teamRegByName.set(k.trim().toLowerCase(), canonicalLeagueCode(r, game));
  }
  for (const ch of championships ?? []) {
    if ((ch.game ?? "lol") !== game) continue;
    const chReg = normalizeRegion(ch.region || ch.name, game);
    if (!chReg || chReg === "INTERNACIONAL") continue;
    for (const t of [...ch.teams, ...(ch.serieB?.teams ?? [])]) {
      const k = t.name.trim().toLowerCase();
      if (!teamRegByName.has(k)) teamRegByName.set(k, chReg);
    }
  }

  const isIntlTitleName = (name?: string) =>
    /(worlds|mundial|msi|mid-season|first stand|intercontinental|global masters|rift masters|esports world cup)/i.test(
      name ?? "",
    );

  for (const t of career?.titles ?? []) {
    if ((t.game ?? "lol") !== game) continue;
    if (!isIntlTitleName(t.champName)) continue;
    const tName = t.teamName.trim().toLowerCase();
    const resolvedReg =
      teamRegByName.get(tName) ||
      canonicalLeagueCode(inferTeamRegion(t.teamName), game);
    if (resolvedReg !== canonicalReg) continue;
    const dedupeKey = `${(t.champName ?? "").trim().toLowerCase()}::${(t.label ?? "").trim().toLowerCase()}::${tName}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    count++;
  }

  for (const ch of championships ?? []) {
    if ((ch.game ?? "lol") !== game) continue;
    if (!ch.isInternational && !isIntlTitleName(ch.name)) continue;
    for (const h of ch.history ?? []) {
      const tName = h.teamName.trim().toLowerCase();
      const resolvedReg =
        teamRegByName.get(tName) ||
        canonicalLeagueCode(inferTeamRegion(h.teamName), game);
      if (resolvedReg !== canonicalReg) continue;
      const dedupeKey = `${ch.name.trim().toLowerCase()}::${(h.splitLabel ?? "").trim().toLowerCase()}::${tName}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      count++;
    }
  }

  return count;
}

export function normalizeLeaguePrestige(
  regionRaw?: string,
  isSerieB = false,
  career?: CareerLedger,
  game: GameId = "lol",
  championships?: Championship[],
): number {
  const key = canonicalLeagueCode(regionRaw, game);
  let base = REGION_PRESTIGE_MAP[key] ?? 68;

  // Lê o simulador inteiro: se já existe histórico/ranking internacional ou títulos,
  // o prestígio da liga acompanha a posição REAL no Ranking Global + títulos internacionais.
  if (career) {
    const hasIntlHistory = (career.intlHistory?.[game]?.length ?? 0) > 0;
    const hasIntlPoints = Object.values(career.international?.[game] ?? {}).some(
      (r) => (r.points ?? 0) > 0,
    );
    const intlTitles = countRegionInternationalTitles(key, career, championships, game);

    if (hasIntlHistory || hasIntlPoints) {
      const ranking = getOfficialRegionRanking(career, game);
      const entry = ranking.find((r) => r.region === key);
      if (entry) {
        const rankBase =
          RANK_BASE_PRESTIGE[Math.min(Math.max(0, entry.rank - 1), RANK_BASE_PRESTIGE.length - 1)] ?? 69;
        const titleBonus = Math.min(3, intlTitles);
        const momentumBonus =
          entry.momentumScore >= 40 ? 2 : entry.momentumScore >= 15 ? 1 : entry.momentumScore <= -15 ? -2 : 0;
        base = Math.max(58, Math.min(99, rankBase + titleBonus + momentumBonus));
      }
    } else if (intlTitles > 0) {
      base = Math.max(base, Math.min(98, base + Math.min(27, intlTitles * 7)));
    }
  }

  return isSerieB ? Math.max(42, base - 16) : base;
}

export function isImportInRegion(country?: string, regionRaw?: string): boolean {
  const c = (country ?? "").trim().toUpperCase();
  if (!c) return false;
  const reg = canonicalLeagueCode(regionRaw, "lol");
  const natives = REGION_NATIVE_COUNTRIES[reg];
  if (!natives) return false;
  return !natives.includes(c);
}

/** Mapeia papéis legados do Simulador ou Carreira para os 5 papéis unificados (FC 26). */
export function normalizeLegacyRole(
  role?: string,
  ovr = 75,
  isSub = false,
): SquadRole {
  if (role === "crucial" || role === "franchise" || role === "franchise_star") return "crucial";
  if (role === "important" || role === "starter") return "important";
  if (role === "rotation") return "rotation";
  if (role === "sporadic" || role === "sub") return "sporadic";
  if (role === "prospect") return "prospect";
  if (isSub) return "sporadic";
  return ovr >= 86 ? "crucial" : "important";
}

/** Calcula o teto de folha salarial por split derivado para um clube do Simulador. */
export function deriveSimulatorWageCapK(
  team: Team,
  regionRaw?: string,
  isSerieB = false,
  career?: CareerLedger,
  game: GameId = "lol",
  championships?: Championship[],
): number {
  if (typeof team.wageBudgetCapK === "number" && team.wageBudgetCapK > 0) {
    return Math.round(team.wageBudgetCapK);
  }
  const prestige = normalizeLeaguePrestige(team.region || regionRaw, isSerieB, career, game, championships);
  const roster = ensureRoster(team) ?? [];
  const currentPayroll = roster.reduce(
    (sum, p) =>
      sum +
      (typeof p.salary === "number" && p.salary > 0
        ? p.salary
        : computeUnifiedFairSalaryK({
            ovr: playerOverall(p),
            age: p.age ?? 22,
            potential: p.pot ?? Math.max(playerOverall(p) + 2, 75),
            role: p.role,
            leaguePrestige: prestige,
            mode: "simulator",
          })),
    0,
  );
  const baseBudget = team.budget && team.budget > 0 ? team.budget : prestige >= 90 ? 3200 : prestige >= 80 ? 2200 : 1200;
  // Teto salarial separado: pelo menos 1.25x a folha atual (para saves antigos nunca travarem do nada) ou 85% do teto anual
  return Math.max(Math.round(currentPayroll * 1.28), Math.round(baseBudget * 0.9), 900);
}

/** Calcula o teto de folha salarial por rodada derivado para um clube do Modo Carreira. */
export function deriveCareerWageCapPerRoundK(
  state: Pick<ManagerCareerState, "userLeague" | "userTeamId" | "teams" | "players" | "staff" | "wageBudgetPerRoundK">,
  teamId?: string,
): number {
  const isUser = !teamId || teamId === state.userTeamId;
  if (isUser && typeof state.wageBudgetPerRoundK === "number" && state.wageBudgetPerRoundK > 0) {
    return Math.round(state.wageBudgetPerRoundK);
  }
  const targetTeam = state.teams.find((t) => t.id === (teamId ?? state.userTeamId));
  const league = targetTeam?.league ?? state.userLeague;
  const prestige = normalizeLeaguePrestige(league, false);
  const teamPlayers = state.players.filter((p) => p.teamId === (teamId ?? state.userTeamId));
  const rosterPay = teamPlayers.reduce((sum, p) => sum + p.salaryPerRoundK, 0);
  const staffPay = isUser ? state.staff.reduce((sum, s) => sum + s.salaryPerRoundK, 0) : 25;
  const currentTotal = rosterPay + staffPay;
  const leagueFloor = prestige >= 90 ? 340 : prestige >= 80 ? 260 : 195;
  return Math.max(leagueFloor, Math.round(currentTotal * 1.32));
}

// ---------------------------------------------------------------------------
// 1. Adaptadores do Modo Simulador
// ---------------------------------------------------------------------------

export function toNegotiationPlayerFromSim(params: {
  player: Player;
  region?: string;
  isSerieB?: boolean;
  isFreeAgent?: boolean;
  lockedInWindow?: boolean;
  cooldownUntilStep?: number;
  fallbackSalaryK?: number;
  fallbackSplits?: number;
  career?: CareerLedger;
  game?: GameId;
  championships?: Championship[];
}): NegotiationPlayer {
  const {
    player,
    region = "CBLOL",
    isSerieB = false,
    isFreeAgent = false,
    lockedInWindow = false,
    cooldownUntilStep,
    fallbackSalaryK,
    fallbackSplits,
    career,
    game = "lol",
    championships,
  } = params;

  const ovr = Math.round(playerOverall(player));
  const attrs = getResolvedAttrs(player.attrs, player.ign, player.role, player.country, player.age);
  const age = player.age ?? 22;
  const potential = Math.max(ovr, Math.round(player.pot ?? (age <= 21 ? ovr + 6 : ovr + 1)));
  const splits = isFreeAgent
    ? 0
    : typeof player.contractSplits === "number"
      ? Math.max(0, Math.round(player.contractSplits))
      : (fallbackSplits ?? 2);

  const leaguePrestige = normalizeLeaguePrestige(region, isSerieB, career, game, championships);
  const currentSalaryK =
    typeof player.salary === "number" && player.salary > 0
      ? Math.round(player.salary)
      : (fallbackSalaryK ??
        computeUnifiedFairSalaryK({
          ovr,
          age,
          potential,
          role: player.role,
          leaguePrestige,
          mode: "simulator",
        }));

  return {
    id: player.id,
    ign: player.ign,
    real: player.real,
    role: player.role,
    country: player.country,
    age,
    ovr,
    potential,
    clutch: Math.round(attrs.clutch),
    mentality: Math.round(attrs.mentality),
    isSub: !!player.sub,
    contractSplits: splits,
    currentSalaryK,
    morale: player.morale ?? 75,
    releaseClauseK: player.releaseClauseK,
    untransferable: player.untransferable,
    transferListed: player.transferListed,
    recentlyJoined: player.recentlyJoined,
    oneClubPlayer: player.oneClubPlayer,
    transferRequested: player.transferRequested,
    lockedInWindow,
    cooldownUntilStep,
    activePromise: player.promisedRole
      ? {
          promisedRole: player.promisedRole,
          starterGuarantee: !!player.starterGuarantee,
          titleBonusK: player.titleBonusK ?? 0,
          promisedAtSplit: "Atual",
          splitsRemaining: Math.max(1, splits),
        }
      : undefined,
  };
}

export function toNegotiationClubFromSim(params: {
  team: Team;
  region?: string;
  isSerieB?: boolean;
  targetRole: PlayerRole;
  career?: CareerLedger;
  championships?: Championship[];
  game?: GameId;
  transferBudgetOverrideK?: number;
  wageBudgetCapOverrideK?: number;
  goldenRoadCount?: number;
  hostilityLevel?: number;
  isDirectRival?: boolean;
  isAi?: boolean;
  serieBFfpCapK?: number;
}): NegotiationClub {
  const {
    team,
    region: regionRaw = team.region || "CBLOL",
    isSerieB = false,
    targetRole,
    career,
    championships,
    game = "lol",
    transferBudgetOverrideK,
    wageBudgetCapOverrideK,
    goldenRoadCount = 0,
    hostilityLevel = 0,
    isDirectRival = false,
    isAi = false,
    serieBFfpCapK = 5000,
  } = params;

  const region = canonicalLeagueCode(regionRaw, game);
  const roster = team.roster && team.roster.length > 0 ? team.roster : (ensureRoster(team) ?? []);
  const starters = pickStarters(roster);
  const avgStarterOvr =
    starters.length > 0
      ? Math.round(starters.reduce((s, p) => s + playerOverall(p), 0) / starters.length)
      : 70;
  const strength = Math.round(effectiveRating(undefined, roster, team.synergy, team.culture));
  const leaguePrestige = normalizeLeaguePrestige(region, isSerieB, career, game, championships);
  const careerEntry = career?.[game]?.[team.name.trim().toLowerCase()];

  const currentInRole = starters.find((p) => p.role === targetRole);
  const currentImports = starters.filter((p) => isImportInRegion(p.country, region)).length;
  const importCapRaw = career?.riotGlobal?.importCap;
  const importCap = typeof importCapRaw === "number" && importCapRaw >= 0 ? importCapRaw : 2;
  const depthInTargetRole = roster.filter((p) => p.role === targetRole).length;

  const currentPayrollK = roster.reduce(
    (sum, p) =>
      sum +
      (typeof p.salary === "number" && p.salary > 0
        ? p.salary
        : computeUnifiedFairSalaryK({
            ovr: playerOverall(p),
            age: p.age ?? 22,
            potential: p.pot ?? Math.max(playerOverall(p) + 2, 75),
            role: p.role,
            leaguePrestige,
            mode: "simulator",
          })),
    0,
  );

  const rawTransferBudget =
    typeof transferBudgetOverrideK === "number"
      ? transferBudgetOverrideK
      : team.budget && team.budget > 0
        ? team.budget
        : leaguePrestige >= 90
          ? 3200
          : leaguePrestige >= 80
            ? 2200
            : 1200;

  // Respeita o teto FFP da Série B quando aplicável
  const transferBudgetK = isSerieB ? Math.min(rawTransferBudget, serieBFfpCapK) : rawTransferBudget;
  const wageBudgetCapK =
    typeof wageBudgetCapOverrideK === "number" && wageBudgetCapOverrideK > 0
      ? wageBudgetCapOverrideK
      : deriveSimulatorWageCapK(team, region, isSerieB, career, game, championships);

  const bannedMap = career?.riotGlobal?.bannedClubs ?? {};
  const underTransferBan = Boolean(bannedMap[team.name.trim().toLowerCase()]);

  return {
    id: team.id,
    name: team.name,
    tag: team.tag,
    region,
    leaguePrestige,
    strength,
    avgStarterOvr,
    culture: team.culture ?? 55,
    synergy: team.synergy ?? 15,
    titles: careerEntry?.titles ?? 0,
    isSerieB,
    goldenRoadCount,
    transferBudgetK: Math.max(0, Math.round(transferBudgetK)),
    wageBudgetCapK: Math.max(200, Math.round(wageBudgetCapK)),
    currentPayrollK: Math.round(currentPayrollK),
    currentImports,
    importCap,
    currentRoleStarterOvr: currentInRole ? Math.round(playerOverall(currentInRole)) : 0,
    currentRoleStarterIsImport: currentInRole ? isImportInRegion(currentInRole.country, region) : false,
    depthInTargetRole,
    underTransferBan,
    riotTaxMultiplier: career?.riotGlobal?.taxMultiplier ?? 1,
    hostilityLevel,
    isDirectRival,
    scoutRating: leaguePrestige >= 90 ? 84 : leaguePrestige >= 80 ? 78 : 70,
    managerReputation: Math.min(98, Math.max(40, 50 + (careerEntry?.titles ?? 0) * 6)),
    isAi,
  };
}

// ---------------------------------------------------------------------------
// 2. Adaptadores do Modo Carreira de Manager
// ---------------------------------------------------------------------------

export function toNegotiationPlayerFromCareer(params: {
  player: CareerPlayer;
  lockedInWindow?: boolean;
}): NegotiationPlayer {
  const { player, lockedInWindow = false } = params;
  const ovr = Math.round(player.overall);
  const age = player.age ?? 21;
  const potential = Math.max(ovr, Math.round(player.pot ?? (age <= 21 ? ovr + 6 : ovr + 1)));
  const isFree = player.league === "FREE_AGENT" || !player.teamId;

  return {
    id: player.id,
    ign: player.ign,
    real: player.real,
    role: player.role,
    country: player.country,
    age,
    ovr,
    potential,
    clutch: Math.round(player.attrs?.clutch ?? ovr),
    mentality: Math.round(player.attrs?.mentality ?? ovr),
    isSub: !!player.sub,
    contractSplits: isFree ? 0 : Math.max(0, Math.round(player.contractSplits)),
    currentSalaryK: Math.max(6, Math.round(player.salaryPerRoundK)),
    morale: player.morale ?? 75,
    releaseClauseK: player.releaseClauseK,
    untransferable: player.untransferable,
    transferListed: player.transferListed,
    recentlyJoined: player.recentlyJoined,
    oneClubPlayer: player.oneClubPlayer,
    transferRequested: player.transferRequested,
    lockedInWindow,
    cooldownUntilStep: player.refusalUntilStep,
    activePromise: player.promisedRole
      ? {
          promisedRole: player.promisedRole,
          starterGuarantee: !!player.starterGuarantee,
          titleBonusK: player.titleBonusK ?? 0,
          promisedAtSplit: "Atual",
          splitsRemaining: Math.max(1, player.contractSplits),
        }
      : undefined,
  };
}

export function toNegotiationClubFromCareer(params: {
  team: CareerTeam;
  state: ManagerCareerState;
  targetRole: PlayerRole;
  isDirectRival?: boolean;
}): NegotiationClub {
  const { team, state, targetRole, isDirectRival = false } = params;
  const isUser = team.id === state.userTeamId;
  const roster = state.players.filter((p) => p.teamId === team.id);
  const starters = pickStarters(roster) as CareerPlayer[];
  const avgStarterOvr =
    starters.length > 0
      ? Math.round(starters.reduce((s, p) => s + p.overall, 0) / starters.length)
      : 68;
  const leaguePrestige = normalizeLeaguePrestige(team.league, false);
  const currentInRole = starters.find((p) => p.role === targetRole);
  const currentImports = starters.filter((p) => isImportInRegion(p.country, team.league)).length;
  const depthInTargetRole = roster.filter((p) => p.role === targetRole).length;

  const rosterPay = roster.reduce((s, p) => s + p.salaryPerRoundK, 0);
  const staffPay = isUser ? state.staff.reduce((s, st) => s + st.salaryPerRoundK, 0) : 25;
  const currentPayrollK = rosterPay + staffPay;

  const leagueState = state.leagues[team.league];
  const leagueRank = leagueState ? Math.max(1, leagueState.standingsIds.indexOf(team.id) + 1) : 4;
  const leagueSize = leagueState ? Math.max(6, leagueState.standingsIds.length) : 8;

  const scoutStaff = isUser ? state.staff.find((s) => s.role === "scout") : undefined;
  const scoutRating = isUser ? (scoutStaff?.rating ?? 0) : 74;

  const transferBudgetK = isUser ? state.cashK : team.aiBudgetK;
  const wageBudgetCapK = deriveCareerWageCapPerRoundK(state, team.id);

  return {
    id: team.id,
    name: team.name,
    tag: team.tag,
    region: team.league,
    leaguePrestige,
    strength: Math.round(effectiveRating(team.elo, roster, team.synergy ?? 15, team.culture ?? 55)),
    avgStarterOvr,
    culture: team.culture ?? 55,
    synergy: team.synergy ?? 18,
    titles: isUser ? state.manager.titlesWon : 0,
    isSerieB: false,
    transferBudgetK: Math.max(0, Math.round(transferBudgetK)),
    wageBudgetCapK: Math.max(80, Math.round(wageBudgetCapK)),
    currentPayrollK: Math.round(currentPayrollK),
    currentImports,
    importCap: 2,
    currentRoleStarterOvr: currentInRole ? Math.round(currentInRole.overall) : 0,
    currentRoleStarterIsImport: currentInRole ? isImportInRegion(currentInRole.country, team.league) : false,
    depthInTargetRole,
    isDirectRival,
    scoutRating,
    managerReputation: isUser ? state.manager.reputation : 65,
    managerStyleBonus: isUser && state.manager.style === "scout" ? 10 : 0,
    leagueRank,
    leagueSize,
    isAi: !isUser,
  };
}

/** Constrói um SwapCandidate normalizado a partir de um Player (Simulador) ou CareerPlayer (Carreira). */
export function buildSwapCandidate(params: {
  player: Player | CareerPlayer;
  mode: "simulator" | "career";
  buyerRegion: string;
  sellerRegion: string;
  sellerLeaguePrestige: number;
}): SwapCandidate {
  const { player, mode, sellerRegion, sellerLeaguePrestige } = params;
  const ovr = "overall" in player ? Math.round(player.overall) : Math.round(playerOverall(player));
  const age = player.age ?? 22;
  const potential = Math.max(ovr, Math.round(player.pot ?? ovr + 2));
  const contractSplits = Math.max(1, Math.round(player.contractSplits ?? 2));
  const marketValueK = computeUnifiedMarketValueK({
    ovr,
    age,
    potential,
    role: player.role,
    contractSplits,
    leaguePrestige: sellerLeaguePrestige,
    isSub: !!player.sub,
    mode,
  });
  return {
    id: player.id,
    ign: player.ign,
    role: player.role,
    country: player.country,
    age,
    ovr,
    potential,
    contractSplits,
    marketValueK,
    isImportForSeller: isImportInRegion(player.country, sellerRegion),
    willingToJoinSeller: !(ovr >= 86 && sellerLeaguePrestige < 72),
  };
}

// ---------------------------------------------------------------------------
// 3. Migração Pura de Saves Antigos (Sem Quebrar Chaves nem manualRoster!)
// ---------------------------------------------------------------------------

/**
 * Migra um save antigo do Modo Simulador (`Championship`), preenchendo valores derivados
 * para campos novos de contrato/folha sem sobrescrever `manualRoster` nem tocar em CS2.
 */
export function migrateSimulatorChampionshipSave(championship: Championship): Championship {
  // Isolamento estrito por jogo: CS2 nunca é tocado por migrações de LoL!
  if ((championship.game ?? "lol") !== "lol") {
    return championship;
  }

  const migrateTeam = (team: Team, isSerieB: boolean): Team => {
    const region = team.region || championship.region || "CBLOL";
    const wageBudgetCapK = deriveSimulatorWageCapK(team, region, isSerieB);
    // Preserva elencos manualRoster intactos (incluindo elencos vazios intencionais!)
    if (!team.roster || team.roster.length === 0) {
      return team.wageBudgetCapK ? team : { ...team, wageBudgetCapK };
    }
    const nextRoster = team.roster.map((p) => {
      if (typeof p.morale === "number" && p.promisedRole) return p;
      const ovr = Math.round(playerOverall(p));
      return {
        ...p,
        morale: typeof p.morale === "number" ? p.morale : 75,
        promisedRole: p.promisedRole ?? normalizeLegacyRole(undefined, ovr, !!p.sub),
      };
    });
    return {
      ...team,
      wageBudgetCapK,
      roster: nextRoster,
    };
  };

  return {
    ...championship,
    teams: championship.teams.map((t) => migrateTeam(t, false)),
    serieB: championship.serieB
      ? {
          ...championship.serieB,
          teams: championship.serieB.teams.map((t) => migrateTeam(t, true)),
        }
      : championship.serieB,
  };
}

/**
 * Migra um save antigo do Modo Carreira (`ManagerCareerState`), derivando teto salarial
 * separado, papéis prometidos, janela ativa e campos de contrato ausentes sem perder dados.
 */
export function migrateManagerCareerSave(raw: ManagerCareerState): ManagerCareerState {
  const wageBudgetPerRoundK =
    typeof raw.wageBudgetPerRoundK === "number" && raw.wageBudgetPerRoundK > 0
      ? Math.round(raw.wageBudgetPerRoundK)
      : deriveCareerWageCapPerRoundK(raw);

  const needsCapMigration = (raw.attrCapVersion ?? 0) < ATTR_CAP_SAVE_VERSION;
  const capResult = needsCapMigration
    ? migrateLegacyOvercapPlayers(raw.players)
    : { players: raw.players, converted: false, maxAttrFound: 0 };

  const migratedPlayers: CareerPlayer[] = capResult.players.map((p) => {
    const ovr =
      capResult.converted || typeof p.overall !== "number"
        ? Math.round(playerOverall(p))
        : Math.min(99, Math.max(1, p.overall));
    const promisedRole = p.promisedRole ?? normalizeLegacyRole(undefined, ovr, !!p.sub);
    return {
      ...p,
      overall: ovr,
      morale: typeof p.morale === "number" ? p.morale : 75,
      contractSplits: typeof p.contractSplits === "number" ? p.contractSplits : p.teamId ? 2 : 0,
      promisedRole,
    };
  });

  return {
    ...raw,
    attrCapVersion: ATTR_CAP_SAVE_VERSION,
    wageBudgetPerRoundK,
    players: migratedPlayers,
    incomingOffers: raw.incomingOffers ?? [],
    worldTransfers: raw.worldTransfers ?? [],
    lockedPlayerIdsInWindow: raw.lockedPlayerIdsInWindow ?? [],
  };
}
