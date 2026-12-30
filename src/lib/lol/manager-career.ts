import { REAL_ROSTERS } from "./real-rosters";
import {
  playerFromScout,
  playerOverall,
  makeCustomPlayer,
  pickStarters,
  effectiveRating,
  clampAttr,
  clampPlayerAttr,
  hashStr,
  evolveRoster,
  shouldPlayerRetire,
} from "./players";
import { getOfficialLogo } from "./official-logos";
import { uid } from "./generate";
import { electMatchMvp } from "./mvp";
import type { BestOf, Match, Player, PlayerRole, Team } from "./types";
import {
  advanceNegotiation,
  buildSwapCandidate,
  computeUnifiedFairSalaryK,
  computeUnifiedMarketValueK,
  deriveCareerWageCapPerRoundK,
  evaluateContractPromises,
  evaluateSellRound,
  isImportInRegion,
  migrateManagerCareerSave,
  negotiateAiTransfer,
  normalizeLeaguePrestige,
  normalizeLegacyRole,
  startNegotiation,
  submitOffer,
  toNegotiationClubFromCareer,
  toNegotiationPlayerFromCareer,
  type NegotiationSession,
  type SellCounterInput,
  type SellRoundResult,
  type SquadRole,
  type TransferDealType,
  type WindowContext,
} from "./negotiation-engine";
import {
  advanceOngoingStorylines,
  buildEndOfSeasonRecapAndUpdateLegacy,
  computeStartingCashK,
  createInitialBoardState,
  createInitialLegacyState,
  evaluateEndOfSplitBoard,
  evaluateRoundBoardPressure,
  evaluateSquadLifeEvent,
  generateClubJobOffers,
  generateInteractivePressSession,
  isFeatureEnabled,
  pickLivingText,
  recordCareerDecision,
  resolveDifficultyContext,
  resolveGameplayFlags,
  resolvePressQuestionAnswer,
  statusForPressure,
  type BoardState,
  type CareerGameMode,
  type ClubJobOffer,
  type DifficultyLevel,
  type GameplayFeatureFlagKey,
  type GameplayFeatureFlags,
  type InteractivePressSession,
  type LegacyState,
  type NarrativeMood,
  type OngoingStoryline,
  type PressMemoryEntry,
  type PressPersonalityHint,
  type SquadLifeEvent,
} from "./gameplay";

export const MANAGER_STORAGE_KEY = "esports-manager-career-v1";

export type LeagueId = "LCK" | "LPL" | "LEC" | "LCS" | "CBLOL" | "LCP";

export const ALL_LEAGUES: LeagueId[] = ["LCK", "LPL", "LEC", "LCS", "CBLOL", "LCP"];

export const LEAGUE_META: Record<
  LeagueId,
  {
    name: string;
    fullName: string;
    prestige: number; // 0-100 prestígio competitivo global
    baseCashK: number; // caixa inicial padrão em $k
    matchdayIncomeK: number; // receita base de patrocínio/transmissão por rodada em $k
    prizePoolK: { champion: number; runnerUp: number; top4: number; playoff: number };
    regionCountries: string[];
    intlSlots: number;
  }
> = {
  LCK: {
    name: "LCK",
    fullName: "League of Legends Champions Korea",
    prestige: 96,
    baseCashK: 2600,
    matchdayIncomeK: 135,
    prizePoolK: { champion: 1400, runnerUp: 800, top4: 420, playoff: 200 },
    regionCountries: ["KR"],
    intlSlots: 2,
  },
  LPL: {
    name: "LPL",
    fullName: "League of Legends Pro League",
    prestige: 94,
    baseCashK: 2800,
    matchdayIncomeK: 145,
    prizePoolK: { champion: 1500, runnerUp: 850, top4: 450, playoff: 220 },
    regionCountries: ["CN", "TW", "HK", "KR"],
    intlSlots: 2,
  },
  LEC: {
    name: "LEC",
    fullName: "LoL EMEA Championship",
    prestige: 83,
    baseCashK: 2100,
    matchdayIncomeK: 105,
    prizePoolK: { champion: 950, runnerUp: 520, top4: 280, playoff: 130 },
    regionCountries: ["DE", "FR", "ES", "PL", "DK", "SE", "GB", "BE", "NL", "TR", "CZ", "RO", "NO", "FI"],
    intlSlots: 2,
  },
  LCS: {
    name: "LCS",
    fullName: "League Championship Series",
    prestige: 80,
    baseCashK: 2250,
    matchdayIncomeK: 110,
    prizePoolK: { champion: 950, runnerUp: 520, top4: 270, playoff: 120 },
    regionCountries: ["US", "CA", "AU"],
    intlSlots: 2,
  },
  CBLOL: {
    name: "CBLOL",
    fullName: "Campeonato Brasileiro de LoL",
    prestige: 71,
    baseCashK: 1650,
    matchdayIncomeK: 82,
    prizePoolK: { champion: 650, runnerUp: 350, top4: 180, playoff: 85 },
    regionCountries: ["BR", "AR", "CL", "PE", "UY"],
    intlSlots: 1,
  },
  LCP: {
    name: "LCP",
    fullName: "LoL Championship Pacific",
    prestige: 69,
    baseCashK: 1600,
    matchdayIncomeK: 78,
    prizePoolK: { champion: 620, runnerUp: 330, top4: 170, playoff: 80 },
    regionCountries: ["TW", "VN", "JP", "AU", "TH", "PH", "SG", "HK"],
    intlSlots: 1,
  },
};

export type ManagerStyle = "tactical" | "scout" | "tycoon" | "locker_room";

export const MANAGER_STYLES: Record<
  ManagerStyle,
  {
    label: string;
    subtitle: string;
    perk: string;
  }
> = {
  tactical: {
    label: "Estrategista Tático",
    subtitle: "Foco em draft, leitura de mapa e preparação de séries",
    perk: "+2.5 de força efetiva em jogo e +4 de sinergia inicial",
  },
  scout: {
    label: "Olheiro Visionário",
    subtitle: "Especialista em mercado global e convencimento de talentos",
    perk: "+14% de aceitação em propostas e leitura exata de mercado",
  },
  tycoon: {
    label: "Magnata Corporativo",
    subtitle: "Gestão agressiva de marca, receita e grandes contratos",
    perk: "+35% de caixa inicial e +22% de receita comercial por rodada",
  },
  locker_room: {
    label: "Lenda do Vestiário",
    subtitle: "Gestão humana que blinda o elenco sob pressão",
    perk: "+12 cultura inicial e -40% impacto negativo em crises/demissões",
  },
};

export type StaffRole = "head_coach" | "analyst" | "psychologist" | "scout" | "commercial";

export const STAFF_ROLE_META: Record<
  StaffRole,
  {
    label: string;
    description: string;
    impactSummary: string;
  }
> = {
  head_coach: {
    label: "Técnico Principal",
    description: "Comanda o draft, macrogame e entrosamento diário.",
    impactSummary: "Aumenta força tática em partidas (+0.08 por pt acima de 60) e acelera sinergia.",
  },
  analyst: {
    label: "Analista de Desempenho",
    description: "Estuda adversários, tendências de meta e evolução individual.",
    impactSummary: "Melhora consistência nas séries e aumenta chance de evolução dos jogadores.",
  },
  psychologist: {
    label: "Psicólogo Esportivo",
    description: "Gerencia pressão, clima de vestiário e controle emocional.",
    impactSummary: "Recupera moral após derrotas/demissões e protege cultura do elenco.",
  },
  scout: {
    label: "Olheiro Chefe",
    description: "Negocia com agentes e avalia jogadores ao redor do mundo.",
    impactSummary: "Aumenta probabilidade de jogadores aceitarem suas propostas.",
  },
  commercial: {
    label: "Diretor Comercial",
    description: "Atrai patrocinadores, ativações de marca e acordos de mídia.",
    impactSummary: "Multiplica a receita por rodada e bônus de visibilidade nos playoffs.",
  },
};

export interface StaffMember {
  id: string;
  name: string;
  role: StaffRole;
  country: string;
  age: number;
  rating: number; // 55 - 97
  salaryPerRoundK: number;
  hireFeeK: number;
  specialty: string;
  morale: number;
}

export interface CareerPlayer extends Player {
  teamId: string | null; // null = Free Agent
  teamName: string | null;
  league: LeagueId | "FREE_AGENT";
  overall: number;
  marketValueK: number;
  salaryPerRoundK: number;
  contractSplits: number;
  morale: number; // 0-100
  refusalUntilStep?: number;
  rejectionCount?: number;
  wins: number;
  losses: number;
  mvps: number;
}

export interface CareerTeam extends Team {
  league: LeagueId;
  elo: number;
  fanSupport: number; // 0-100
  isUserTeam?: boolean;
  /** Dinheiro em caixa apenas para exibição/referência da IA (usuário usa career.cashK). */
  aiBudgetK: number;
}

export interface CareerMatch {
  id: string;
  round: number;
  stage: "regular" | "playoff" | "international";
  label?: string;
  bestOf: BestOf;
  teamAId: string | null;
  teamBId: string | null;
  scoreA?: number;
  scoreB?: number;
  winnerId?: string | null;
  loserId?: string | null;
  mvpIgn?: string;
  mvpRole?: PlayerRole;
  nextMatchId?: string;
  nextSlot?: "A" | "B";
  isFinal?: boolean;
}

export interface FinanceTransaction {
  id: string;
  step: number;
  splitLabel: string;
  type: "income" | "expense" | "prize" | "transfer";
  title: string;
  amountK: number; // positivo = entrada, negativo = saída
}

export interface ClubEvent {
  id: string;
  step: number;
  splitLabel: string;
  category: "match" | "transfer" | "staff" | "morale" | "finance" | "trophy";
  headline: string;
  detail: string;
  impactTags: string[];
}

export interface ManagerProfile {
  name: string;
  country: string;
  age: number;
  style: ManagerStyle;
  reputation: number; // 15-100
  titlesWon: number;
  intlTitlesWon: number;
  playoffsReached: number;
  matchesCoached: number;
  matchesWon: number;
}

export interface LeagueSeasonState {
  league: LeagueId;
  stage: "regular" | "playoffs" | "completed";
  currentRound: number;
  totalRegularRounds: number;
  regularMatches: CareerMatch[];
  playoffMatches: CareerMatch[];
  championId?: string | null;
  runnerUpId?: string | null;
  standingsIds: string[]; // cached sorted teamIds
}

export interface InternationalState {
  name: "MSI" | "Worlds";
  active: boolean;
  completed: boolean;
  qualifiedTeamIds: string[];
  matches: CareerMatch[];
  championId?: string | null;
  runnerUpId?: string | null;
}

export interface CareerTitleRecord {
  id: string;
  seasonYear: number;
  splitNumber: 1 | 2;
  tournament: string;
  championTeamId: string;
  championName: string;
  championTag: string;
  runnerUpName: string;
  userPlacement: string;
}

export type SponsorTier = "safe" | "balanced" | "aggressive";

export interface SponsorContract {
  id: string;
  tier: SponsorTier;
  brandName: string;
  tagline: string;
  signingBonusK: number;
  perRoundBonusK: number;
  goalLabel: string;
  goalType: "regular_top6" | "playoffs_top4" | "finalist_top2";
  rewardBonusK: number;
  penaltyK: number;
  sector?: string;
  perRoundIncomeK?: number;
  status: "pending" | "active" | "fulfilled" | "failed";
}

export interface IncomingTransferOffer {
  id: string;
  playerId: string;
  playerIgn: string;
  playerRole: PlayerRole;
  playerOvr: number;
  fromTeamId: string;
  fromTeamName: string;
  fromTeamTag: string;
  fromLeague: LeagueId;
  offeredFeeK: number;
  offeredSalaryK: number;
  /** Duração negociada do contrato no clube comprador (1 a 4 splits). */
  offeredSplits?: 1 | 2 | 3 | 4;
  sellOnPct?: 0 | 10 | 15 | 20;
  performanceBonusK?: number;
  counterRound?: number;
  patience?: number;
  reason: string;
  playerDesire: "eager" | "open" | "loyal";
  createdAtStep: number;
  expiresAtStep: number;
}

export interface WorldTransferRecord {
  id: string;
  step: number;
  splitLabel: string;
  playerIgn: string;
  playerRole: PlayerRole;
  playerOvr: number;
  fromTeamName: string;
  fromLeague: LeagueId | "FREE_AGENT";
  toTeamName: string;
  toTeamTag: string;
  toLeague: LeagueId;
  feeK: number;
}

export interface ManagerCareerState {
  id: string;
  createdAt: number;
  updatedAt: number;
  seasonYear: number;
  splitNumber: 1 | 2; // Split 1 -> MSI, Split 2 -> Worlds
  step: number; // contador global de rodadas/eventos para cooldowns
  manager: ManagerProfile;
  userTeamId: string;
  userLeague: LeagueId;
  cashK: number; // orçamento de transferências disponível do usuário em $k
  /** Orçamento separado de folha salarial por rodada em $k (bolso independente do caixa). */
  wageBudgetPerRoundK?: number;
  /** IDs de jogadores transferidos/trocados na janela atual (travados até o próximo split). */
  lockedPlayerIdsInWindow?: string[];
  fanApproval: number; // 0-100 aprovação da torcida/diretoria
  teams: CareerTeam[];
  players: CareerPlayer[];
  staff: StaffMember[]; // funcionários contratados pelo usuário
  staffMarket: StaffMember[]; // candidatos disponíveis
  leagues: Record<LeagueId, LeagueSeasonState>;
  international: InternationalState | null;
  transactions: FinanceTransaction[];
  events: ClubEvent[];
  history: CareerTitleRecord[];
  sponsorOffers?: SponsorContract[];
  activeSponsor?: SponsorContract | null;
  incomingOffers?: IncomingTransferOffer[];
  worldTransfers?: WorldTransferRecord[];
  /** Chaves de ligar/desligar cada melhoria de jogabilidade. */
  featureFlags?: GameplayFeatureFlags;
  /** Melhoria #1: metas da diretoria, medidor de pressão, aviso/ultimato, demissão e propostas de clubes. */
  boardState?: BoardState;
  /** Melhoria #2: memória de declarações na imprensa, calor de rivalidades e coletiva pendente. */
  pressMemory?: PressMemoryEntry[];
  rivalryHeatByTeam?: Record<string, number>;
  sponsorMood?: number;
  pendingPressSession?: InteractivePressSession | null;
  /** Melhoria #4: dificuldade e modo de jogo (Padrão / Sandbox / Hardcore). */
  difficulty?: DifficultyLevel;
  gameMode?: CareerGameMode;
  /** Melhoria #5: histórico de templates usados (anti-repetição) e arcos narrativos multi-split. */
  recentNarrativeIds?: string[];
  activeStorylines?: OngoingStoryline[];
  /** Melhoria #6: eventos causais de vestiário (conflito, mentoria, burnout, lesão, saudade, pedido de saída). */
  activeSquadEvents?: SquadLifeEvent[];
  resolvedSquadEvents?: SquadLifeEvent[];
  /** Melhoria #7: metas multi-split, conquistas, Hall da Fama e resumos de fim de temporada. */
  legacyState?: LegacyState;
}

export function generateSponsorOffers(league: LeagueId, seed = 1): SponsorContract[] {
  const baseMatch = LEAGUE_META[league].matchdayIncomeK;
  const brands = [
    {
      tier: "safe" as const,
      names: ["HyperX Gaming", "RedBull Regional", "Logitech G Pro"],
      tagline: "Cota garantida com meta acessível para manter o caixa estável.",
      signingMult: 1.8,
      roundMult: 0.14,
      goalLabel: "Terminar no Top 6 da Fase Regular",
      goalType: "regular_top6" as const,
      rewardMult: 1.6,
      penaltyMult: 0,
    },
    {
      tier: "balanced" as const,
      names: ["Mastercard Esports", "Secretlab Pro", "Alienware Official"],
      tagline: "Equilíbrio entre receita recorrente e bônus de classificação aos Playoffs.",
      signingMult: 2.5,
      roundMult: 0.25,
      goalLabel: "Classificar para os Playoffs (Top 4)",
      goalType: "playoffs_top4" as const,
      rewardMult: 3.4,
      penaltyMult: 0.9,
    },
    {
      tier: "aggressive" as const,
      names: ["Mercedes-Benz Global", "Aramco Masters", "Samsung Galaxy"],
      tagline: "Investimento pesado para clubes que miram a Grande Final e títulos.",
      signingMult: 3.6,
      roundMult: 0.42,
      goalLabel: "Chegar à Grande Final da Liga (Top 2)",
      goalType: "finalist_top2" as const,
      rewardMult: 6.5,
      penaltyMult: 2.2,
    },
  ];

  return brands.map((b, i) => {
    const brandName = b.names[(seed + i) % b.names.length];
    return {
      id: uid(),
      tier: b.tier,
      brandName,
      tagline: b.tagline,
      signingBonusK: Math.round((baseMatch * b.signingMult) / 5) * 5,
      perRoundBonusK: Math.max(8, Math.round(baseMatch * b.roundMult)),
      goalLabel: b.goalLabel,
      goalType: b.goalType,
      rewardBonusK: Math.round((baseMatch * b.rewardMult) / 10) * 10,
      penaltyK: Math.round((baseMatch * b.penaltyMult) / 5) * 5,
      status: "pending" as const,
    };
  });
}

// ---------------------------------------------------------------------------
// Persistência 100% isolada do simulador normal
// ---------------------------------------------------------------------------

export function loadManagerCareer(): ManagerCareerState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(MANAGER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ManagerCareerState;
    if (!parsed || !parsed.manager || !parsed.userTeamId || !Array.isArray(parsed.teams)) {
      return null;
    }
    if (!parsed.sponsorOffers || parsed.sponsorOffers.length === 0) {
      parsed.sponsorOffers = generateSponsorOffers(parsed.userLeague, parsed.step ?? 1);
    }
    if (!parsed.incomingOffers) parsed.incomingOffers = [];
    if (!parsed.worldTransfers) parsed.worldTransfers = [];
    return migrateGameplayCareerSave(migrateManagerCareerSave(parsed));
  } catch {
    return null;
  }
}

export function saveManagerCareer(state: ManagerCareerState | null): void {
  if (typeof window === "undefined") return;
  try {
    if (!state) {
      window.localStorage.removeItem(MANAGER_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(MANAGER_STORAGE_KEY, JSON.stringify({ ...state, updatedAt: Date.now() }));
  } catch {
    /* ignore storage quota edge */
  }
}

// ---------------------------------------------------------------------------
// Economia, valoração e geração de elenco/staff
// ---------------------------------------------------------------------------

export function formatMoneyK(k: number): string {
  const abs = Math.abs(Math.round(k));
  const sign = k < 0 ? "-" : "";
  if (abs >= 1000) {
    return `${sign}$${(abs / 1000).toFixed(2)}M`;
  }
  return `${sign}$${abs.toLocaleString("en-US")}k`;
}

export function computePlayerMarketValueK(
  ovr: number,
  age = 21,
  league: LeagueId | "FREE_AGENT" = "LCS",
  contractSplits = 2,
  potential?: number,
  role: PlayerRole = "mid",
): number {
  if (league === "FREE_AGENT" || contractSplits <= 0) return 0;
  return computeUnifiedMarketValueK({
    ovr,
    age,
    potential: potential ?? Math.max(ovr, age <= 21 ? ovr + 5 : ovr + 1),
    role,
    contractSplits,
    leaguePrestige: normalizeLeaguePrestige(league, false),
    mode: "career",
  });
}

export function computeFairSalaryK(
  ovr: number,
  league: LeagueId | "FREE_AGENT" = "LCS",
  age = 21,
  role: PlayerRole = "mid",
): number {
  return computeUnifiedFairSalaryK({
    ovr,
    age,
    potential: Math.max(ovr, age <= 21 ? ovr + 4 : ovr + 1),
    role,
    leaguePrestige: league === "FREE_AGENT" ? 72 : normalizeLeaguePrestige(league, false),
    mode: "career",
  });
}

function buildFreeAgentPool(existingIgns: Set<string>): CareerPlayer[] {
  const specs: Array<{ ign: string; role: PlayerRole; country: string; ovr: number; age: number }> = [
    { ign: "Rascal", role: "top", country: "KR", ovr: 81, age: 26 },
    { ign: "Tay", role: "top", country: "BR", ovr: 76, age: 27 },
    { ign: "Wunder", role: "top", country: "DK", ovr: 80, age: 25 },
    { ign: "Licorice", role: "top", country: "US", ovr: 78, age: 26 },
    { ign: "Croco", role: "jungle", country: "KR", ovr: 81, age: 24 },
    { ign: "Ranger", role: "jungle", country: "BR", ovr: 77, age: 25 },
    { ign: "Markoon", role: "jungle", country: "NL", ovr: 79, age: 22 },
    { ign: "Spica", role: "jungle", country: "US", ovr: 79, age: 23 },
    { ign: "Fate", role: "mid", country: "KR", ovr: 82, age: 24 },
    { ign: "Hauz", role: "mid", country: "BR", ovr: 77, age: 23 },
    { ign: "Abbedagge", role: "mid", country: "DE", ovr: 79, age: 25 },
    { ign: "Angel", role: "mid", country: "CN", ovr: 82, age: 24 },
    { ign: "Netuno", role: "adc", country: "BR", ovr: 79, age: 21 },
    { ign: "Teddy", role: "adc", country: "KR", ovr: 84, age: 26 },
    { ign: "Zven", role: "adc", country: "DK", ovr: 80, age: 27 },
    { ign: "Crownie", role: "adc", country: "SI", ovr: 81, age: 25 },
    { ign: "Effort", role: "support", country: "KR", ovr: 80, age: 23 },
    { ign: "Damage", role: "support", country: "BR", ovr: 77, age: 25 },
    { ign: "Trymbi", role: "support", country: "PL", ovr: 82, age: 24 },
    { ign: "Koala", role: "support", country: "TW", ovr: 78, age: 23 },
  ];

  return specs
    .filter((s) => !existingIgns.has(s.ign.toLowerCase()))
    .map((s) => {
      const p = makeCustomPlayer({
        ign: s.ign,
        role: s.role,
        overall: s.ovr,
        age: s.age,
        country: s.country,
      });
      const ovr = Math.round(playerOverall(p));
      return {
        ...p,
        teamId: null,
        teamName: null,
        league: "FREE_AGENT" as const,
        overall: ovr,
        marketValueK: 0,
        salaryPerRoundK: computeFairSalaryK(ovr, "CBLOL"),
        contractSplits: 0,
        morale: 75,
        wins: 0,
        losses: 0,
        mvps: 0,
      };
    });
}

const STAFF_NAMES_BY_COUNTRY: Array<{ name: string; country: string; specialty: string }> = [
  { name: "Kim 'kkOma' Jeong-gyun", country: "KR", specialty: "Draft & Gestão de Campeões" },
  { name: "Yang 'Daeny' Dae-in", country: "KR", specialty: "Macro & Adaptação em BO5" },
  { name: "Dylan Falco", country: "CA", specialty: "Planejamento Estratégico" },
  { name: "Rodrigo 'Kalec' Rodrigues", country: "BR", specialty: "Desenvolvimento de Jovens" },
  { name: "Gabriel 'Turtle' Peixoto", country: "BR", specialty: "Controle de Tempo & Objetivos" },
  { name: "Fabian 'GrabbZ' Lohmann", country: "DE", specialty: "Vestiário & Mentalidade" },
  { name: "Jake 'Spawn' Tiberi", country: "AU", specialty: "Disciplina & Estrutura" },
  { name: "Ken 'Kenma' Pham", country: "US", specialty: "Scouting de Dados" },
  { name: "Chen 'Homme' Sung-young", country: "CN", specialty: "Sinergia de Equipe" },
  { name: "Lucas 'Dionrray' Barbosa", country: "BR", specialty: "Preparação de Playoffs" },
  { name: "Dr. Helena Vasconcelos", country: "BR", specialty: "Psicologia de Alta Pressão" },
  { name: "Dr. Min-jun Park", country: "KR", specialty: "Prevenção de Tilt & Foco" },
  { name: "Dra. Claire Moreau", country: "FR", specialty: "Coesão de Vestiário" },
  { name: "Rafael 'RafaScouts' Costa", country: "BR", specialty: "Negociação Sul-Americana" },
  { name: "Seung-ho 'Eagle' Choi", country: "KR", specialty: "Rede de Agentes LCK/LPL" },
  { name: "Marcus 'DealMaker' Vance", country: "US", specialty: "Redução de Multas" },
  { name: "Camila Mendonça", country: "BR", specialty: "Patrocínios Master & Mídia" },
  { name: "Hana Takahashi", country: "JP", specialty: "Expansão Comercial Global" },
  { name: "Henrik 'DataMind' Lind", country: "DK", specialty: "Analytics & Matchups" },
  { name: "Mateus 'Stat' Oliveira", country: "BR", specialty: "Leitura de Rotas & Draft" },
];

export function generateStaffMarket(seedOffset = 1): StaffMember[] {
  const roles: StaffRole[] = ["head_coach", "analyst", "psychologist", "scout", "commercial"];
  const list: StaffMember[] = [];
  let idx = 0;

  for (const role of roles) {
    // 3 candidatos por cargo (Regional, Veterano, Elite)
    const tiers = [
      { min: 62, max: 70, age: 27 },
      { min: 73, max: 82, age: 32 },
      { min: 85, max: 94, age: 36 },
    ];
    for (let t = 0; t < tiers.length; t++) {
      const profile = STAFF_NAMES_BY_COUNTRY[(idx + seedOffset) % STAFF_NAMES_BY_COUNTRY.length];
      idx++;
      const h = hashStr(`staff:${role}:${t}:${seedOffset}:${profile.name}`);
      const rating = tiers[t].min + (h % (tiers[t].max - tiers[t].min + 1));
      const salaryPerRoundK = Math.round(4 + Math.pow(Math.max(0, rating - 55), 1.35) * 0.34);
      const hireFeeK = salaryPerRoundK * (t === 2 ? 5 : t === 1 ? 4 : 3);
      list.push({
        id: uid(),
        name:
          role === "psychologist" && !profile.name.startsWith("Dr")
            ? `Dr(a). ${profile.name.replace(/'[^']+'\s*/, "")}`
            : profile.name,
        role,
        country: profile.country,
        age: tiers[t].age + (h % 6),
        rating,
        salaryPerRoundK,
        hireFeeK,
        specialty: profile.specialty,
        morale: 80,
      });
    }
  }
  return list;
}

function starterStaffForLeague(league: LeagueId): StaffMember[] {
  const baseRating = league === "LCK" || league === "LPL" ? 76 : league === "LEC" || league === "LCS" ? 71 : 66;
  return [
    {
      id: uid(),
      name: league === "CBLOL" ? "Lucas 'Mentor' Prado" : "Coach Principal Interno",
      role: "head_coach",
      country: LEAGUE_META[league].regionCountries[0] ?? "US",
      age: 31,
      rating: baseRating,
      salaryPerRoundK: 11,
      hireFeeK: 35,
      specialty: "Rotação & Draft Padrão",
      morale: 76,
    },
    {
      id: uid(),
      name: "Analista da Comissão",
      role: "analyst",
      country: LEAGUE_META[league].regionCountries[0] ?? "US",
      age: 26,
      rating: baseRating - 2,
      salaryPerRoundK: 8,
      hireFeeK: 25,
      specialty: "Revisão de VODs",
      morale: 75,
    },
  ];
}

// ---------------------------------------------------------------------------
// Calendário da Liga e Geração de Partidas
// ---------------------------------------------------------------------------

function generateDoubleRoundRobin(teamIds: string[], bestOf: BestOf): CareerMatch[] {
  if (teamIds.length < 2) return [];
  const ids = [...teamIds];
  if (ids.length % 2 === 1) ids.push("__BYE__");
  const n = ids.length;
  const roundsFirstHalf = n - 1;
  const matches: CareerMatch[] = [];

  // Garante um número equilibrado de rodadas (máx 10-14 rodadas)
  const arr = [...ids];
  const singleLeg: Array<{ round: number; a: string; b: string }> = [];

  for (let r = 0; r < roundsFirstHalf; r++) {
    for (let i = 0; i < n / 2; i++) {
      const a = arr[i];
      const b = arr[n - 1 - i];
      if (a !== "__BYE__" && b !== "__BYE__") {
        singleLeg.push({
          round: r + 1,
          a: r % 2 === 0 ? a : b,
          b: r % 2 === 0 ? b : a,
        });
      }
    }
    const fixed = arr[0];
    const rest = arr.slice(1);
    const last = rest.pop()!;
    arr.splice(0, arr.length, fixed, last, ...rest);
  }

  for (const m of singleLeg) {
    matches.push({
      id: uid(),
      round: m.round,
      stage: "regular",
      label: `Rodada ${m.round}`,
      bestOf,
      teamAId: m.a,
      teamBId: m.b,
    });
  }

  // Se a liga tiver <= 8 times, faz 2º turno para dar pelo menos 10-14 jogos por split
  if (teamIds.length <= 9) {
    for (const m of singleLeg) {
      matches.push({
        id: uid(),
        round: m.round + roundsFirstHalf,
        stage: "regular",
        label: `Rodada ${m.round + roundsFirstHalf}`,
        bestOf,
        teamAId: m.b,
        teamBId: m.a,
      });
    }
  }

  return matches;
}

function buildPlayoffsForLeague(sortedIds: string[]): CareerMatch[] {
  // Top 4 Playoffs (Semifinais BO5 + Grande Final BO5)
  const top = sortedIds.slice(0, Math.min(4, sortedIds.length));
  if (top.length < 2) return [];
  if (top.length < 4) {
    return [
      {
        id: uid(),
        round: 1,
        stage: "playoff",
        label: "Grande Final",
        bestOf: 5,
        teamAId: top[0],
        teamBId: top[1],
        isFinal: true,
      },
    ];
  }
  const finalId = uid();
  return [
    {
      id: uid(),
      round: 1,
      stage: "playoff",
      label: "Semifinal 1",
      bestOf: 5,
      teamAId: top[0],
      teamBId: top[3],
      nextMatchId: finalId,
      nextSlot: "A",
    },
    {
      id: uid(),
      round: 1,
      stage: "playoff",
      label: "Semifinal 2",
      bestOf: 5,
      teamAId: top[1],
      teamBId: top[2],
      nextMatchId: finalId,
      nextSlot: "B",
    },
    {
      id: finalId,
      round: 2,
      stage: "playoff",
      label: "Grande Final",
      bestOf: 5,
      teamAId: null,
      teamBId: null,
      isFinal: true,
    },
  ];
}

export function computeLeagueStandings(
  teamIds: string[],
  matches: CareerMatch[],
  teamsMap: Map<string, CareerTeam>,
  playersMap: Map<string, CareerPlayer[]>,
): Array<{ teamId: string; wins: number; losses: number; form: ("W" | "L")[]; ovr: number }> {
  const stats = new Map<string, { wins: number; losses: number; form: ("W" | "L")[] }>();
  for (const id of teamIds) stats.set(id, { wins: 0, losses: 0, form: [] });

  for (const m of matches) {
    if (m.stage !== "regular" || !m.winnerId || !m.loserId) continue;
    const w = stats.get(m.winnerId);
    const l = stats.get(m.loserId);
    if (w) {
      w.wins++;
      w.form.push("W");
    }
    if (l) {
      l.losses++;
      l.form.push("L");
    }
  }

  return teamIds
    .map((id) => {
      const s = stats.get(id) ?? { wins: 0, losses: 0, form: [] };
      const team = teamsMap.get(id);
      const roster = playersMap.get(id) ?? [];
      const ovr = team ? teamCurrentStrength(team, roster) : 65;
      return {
        teamId: id,
        wins: s.wins,
        losses: s.losses,
        form: s.form.slice(-5),
        ovr,
      };
    })
    .sort((a, b) => b.wins - a.wins || a.losses - b.losses || b.ovr - a.ovr);
}

// ---------------------------------------------------------------------------
// Inicialização de Nova Carreira
// ---------------------------------------------------------------------------

export interface NewCareerConfig {
  managerName: string;
  managerCountry: string;
  managerAge: number;
  managerStyle: ManagerStyle;
  mode: "existing" | "custom";
  /** Quando mode === "existing", nome e liga do time real escolhido. */
  existingTeamName?: string;
  existingLeague?: LeagueId;
  /** Quando mode === "custom", dados do clube criado pelo usuário. */
  customTeamName?: string;
  customTeamTag?: string;
  customTeamColor?: string;
  customLeague?: LeagueId;
  /** Melhoria #4: dificuldade e modo de jogo escolhidos no assistente. */
  difficulty?: DifficultyLevel;
  gameMode?: CareerGameMode;
}

export function getRealTeamsCatalog(): Array<{
  name: string;
  tag: string;
  league: LeagueId;
  logo?: string;
  ovr: number;
  players: Array<{ ign: string; role: PlayerRole; country: string; ovr: number; sub?: boolean }>;
}> {
  const out: ReturnType<typeof getRealTeamsCatalog> = [];
  for (const league of ALL_LEAGUES) {
    const list = REAL_ROSTERS[league] ?? [];
    for (const st of list) {
      const converted = st.players.map((sp) => {
        const p = playerFromScout(sp);
        return {
          ign: p.ign,
          role: p.role,
          country: p.country ?? "KR",
          ovr: Math.round(playerOverall(p)),
          sub: p.sub,
        };
      });
      const starters = (["top", "jungle", "mid", "adc", "support"] as PlayerRole[])
        .map((r) => converted.find((x) => x.role === r && !x.sub) ?? converted.find((x) => x.role === r))
        .filter(Boolean);
      const avgOvr =
        starters.length > 0
          ? Math.round(starters.reduce((acc, x) => acc + (x?.ovr ?? 68), 0) / starters.length)
          : 68;
      const tag = st.name
        .replace(/[^A-Za-z0-9]/g, "")
        .slice(0, 3)
        .toUpperCase();
      out.push({
        name: st.name,
        tag,
        league,
        logo: getOfficialLogo(st.name, tag),
        ovr: avgOvr,
        players: converted,
      });
    }
  }
  return out;
}

function makeTeamTag(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return words
      .map((w) => w[0])
      .join("")
      .slice(0, 4)
      .toUpperCase();
  }
  return name.replace(/[^A-Za-z0-9]/g, "").slice(0, 3).toUpperCase() || "CLB";
}

export function createNewManagerCareer(cfg: NewCareerConfig): ManagerCareerState {
  const teams: CareerTeam[] = [];
  const players: CareerPlayer[] = [];
  const existingIgns = new Set<string>();

  const targetLeague: LeagueId =
    cfg.mode === "existing" ? cfg.existingLeague ?? "CBLOL" : cfg.customLeague ?? "CBLOL";

  const colorPalette = ["#e11d48", "#2563eb", "#16a34a", "#d97706", "#9333ea", "#0891b2", "#dc2626"];

  // 1. Popula todas as 6 ligas reais do mundo
  for (const league of ALL_LEAGUES) {
    const scoutTeams = REAL_ROSTERS[league] ?? [];
    for (let i = 0; i < scoutTeams.length; i++) {
      const st = scoutTeams[i];
      const tId = uid();
      const tag = makeTeamTag(st.name);
      const leaguePrestige = LEAGUE_META[league].prestige;
      const convertedPlayers: CareerPlayer[] = st.players.map((sp) => {
        const base = playerFromScout(sp);
        existingIgns.add(base.ign.toLowerCase());
        const ovr = Math.round(playerOverall(base));
        return {
          ...base,
          teamId: tId,
          teamName: st.name,
          league,
          overall: ovr,
          marketValueK: computePlayerMarketValueK(ovr, base.age, league),
          salaryPerRoundK: computeFairSalaryK(ovr, league),
          contractSplits: 2 + (hashStr(base.ign) % 3),
          morale: 74 + (hashStr(base.ign) % 12),
          wins: 0,
          losses: 0,
          mvps: 0,
        };
      });
      players.push(...convertedPlayers);

      const starters = convertedPlayers.filter((p) => !p.sub).slice(0, 5);
      const avgOvr = starters.length
        ? Math.round(starters.reduce((s, p) => s + p.overall, 0) / starters.length)
        : 70;
      const elo = Math.round(leaguePrestige * 0.45 + avgOvr * 0.55);

      teams.push({
        id: tId,
        name: st.name,
        tag,
        region: league,
        league,
        logo: getOfficialLogo(st.name, tag),
        color: colorPalette[(i + league.length) % colorPalette.length],
        synergy: cfg.managerStyle === "tactical" ? 22 : 18,
        culture: 55,
        elo,
        fanSupport: Math.min(95, Math.max(40, Math.round(elo - 12))),
        aiBudgetK: LEAGUE_META[league].baseCashK + avgOvr * 10,
      });
    }
  }

  // 2. Define ou cria o time do usuário
  let userTeamId = "";
  if (cfg.mode === "existing") {
    const found = teams.find(
      (t) => t.league === targetLeague && t.name.toLowerCase() === (cfg.existingTeamName ?? "").toLowerCase(),
    );
    const fallback = found ?? teams.find((t) => t.league === targetLeague) ?? teams[0];
    fallback.isUserTeam = true;
    userTeamId = fallback.id;
    if (cfg.managerStyle === "tactical") fallback.synergy = Math.min(50, (fallback.synergy ?? 18) + 4);
    if (cfg.managerStyle === "locker_room") fallback.culture = Math.min(100, (fallback.culture ?? 55) + 12);
  } else {
    // Time customizado entra na liga escolhida (substituindo o time de menor elo para manter tamanho ideal da liga)
    const leagueTeams = teams.filter((t) => t.league === targetLeague).sort((a, b) => a.elo - b.elo);
    if (leagueTeams.length >= 10) {
      const removed = leagueTeams[0];
      const idx = teams.findIndex((t) => t.id === removed.id);
      if (idx >= 0) teams.splice(idx, 1);
      // Jogadores do time removido viram Free Agents!
      for (const p of players) {
        if (p.teamId === removed.id) {
          p.teamId = null;
          p.teamName = null;
          p.league = "FREE_AGENT";
          p.marketValueK = 0;
          p.contractSplits = 0;
        }
      }
    }

    const customName = (cfg.customTeamName ?? "New Legacy Esports").trim();
    const customTag = (cfg.customTeamTag ?? makeTeamTag(customName)).toUpperCase().slice(0, 4);
    const newTeamId = uid();
    const leagueBaseOvr = targetLeague === "LCK" || targetLeague === "LPL" ? 73 : targetLeague === "LEC" || targetLeague === "LCS" ? 70 : 67;
    const starterSpecs: Array<{ role: PlayerRole; suffix: string; ovr: number; age: number }> = [
      { role: "top", suffix: "Kuro", ovr: leagueBaseOvr, age: 20 },
      { role: "jungle", suffix: "Blitz", ovr: leagueBaseOvr + 1, age: 19 },
      { role: "mid", suffix: "Zenith", ovr: leagueBaseOvr + 3, age: 20 },
      { role: "adc", suffix: "Vortex", ovr: leagueBaseOvr + 1, age: 21 },
      { role: "support", suffix: "Shield", ovr: leagueBaseOvr - 1, age: 22 },
    ];
    const country = LEAGUE_META[targetLeague].regionCountries[0] ?? cfg.managerCountry;
    for (const sp of starterSpecs) {
      const ign = `${customTag}_${sp.suffix}`;
      existingIgns.add(ign.toLowerCase());
      const p = makeCustomPlayer({
        ign,
        role: sp.role,
        overall: sp.ovr,
        age: sp.age,
        country,
      });
      const ovr = Math.round(playerOverall(p));
      players.push({
        ...p,
        teamId: newTeamId,
        teamName: customName,
        league: targetLeague,
        overall: ovr,
        marketValueK: computePlayerMarketValueK(ovr, sp.age, targetLeague),
        salaryPerRoundK: computeFairSalaryK(ovr, targetLeague),
        contractSplits: 2,
        morale: 78,
        wins: 0,
        losses: 0,
        mvps: 0,
      });
    }

    const newTeam: CareerTeam = {
      id: newTeamId,
      name: customName,
      tag: customTag,
      region: targetLeague,
      league: targetLeague,
      color: cfg.customTeamColor ?? "#d97706",
      synergy: cfg.managerStyle === "tactical" ? 16 : 12,
      culture: cfg.managerStyle === "locker_room" ? 68 : 56,
      elo: leagueBaseOvr,
      fanSupport: 48,
      isUserTeam: true,
      aiBudgetK: LEAGUE_META[targetLeague].baseCashK,
    };
    teams.push(newTeam);
    userTeamId = newTeamId;
  }

  // 3. Adiciona Pool de Free Agents globais
  players.push(...buildFreeAgentPool(existingIgns));

  // 4. Dinheiro inicial calibrado pela liga, estilo, dificuldade e modo (Sandbox = caixa livre)
  const initialFlags = resolveGameplayFlags();
  const difficulty: DifficultyLevel = cfg.difficulty ?? "normal";
  const gameMode: CareerGameMode = cfg.gameMode ?? "standard";
  const diffCtx = resolveDifficultyContext({
    difficulty,
    gameMode,
    difficultyFeatureEnabled: isFeatureEnabled(initialFlags, "difficultyModes"),
    boardPressureFeatureEnabled: isFeatureEnabled(initialFlags, "boardPressure"),
  });
  const baseCash = LEAGUE_META[targetLeague].baseCashK;
  const startingCashK = computeStartingCashK({
    leagueBaseCashK: baseCash,
    managerStyle: cfg.managerStyle,
    difficulty,
    gameMode,
    difficultyFeatureEnabled: isFeatureEnabled(initialFlags, "difficultyModes"),
  });

  // Ajusta orçamento dos rivais conforme dificuldade escolhida
  for (const t of teams) {
    if (!t.isUserTeam) {
      t.aiBudgetK = Math.round(t.aiBudgetK * diffCtx.modifiers.rivalBudgetMultiplier);
    }
  }

  // 5. Inicializa calendário das 6 ligas
  const leagues = {} as Record<LeagueId, LeagueSeasonState>;
  for (const league of ALL_LEAGUES) {
    const lTeams = teams.filter((t) => t.league === league);
    const lIds = lTeams.map((t) => t.id);
    const regMatches = generateDoubleRoundRobin(lIds, league === "LCK" || league === "LPL" ? 3 : 1);
    const totalRounds = regMatches.reduce((mx, m) => Math.max(mx, m.round), 0);
    leagues[league] = {
      league,
      stage: "regular",
      currentRound: 1,
      totalRegularRounds: totalRounds,
      regularMatches: regMatches,
      playoffMatches: [],
      standingsIds: lIds,
    };
  }

  const userTeam = teams.find((t) => t.id === userTeamId)!;

  return {
    id: uid(),
    createdAt: Date.now(),
    updatedAt: Date.now(),
    seasonYear: 2026,
    splitNumber: 1,
    step: 1,
    manager: {
      name: cfg.managerName.trim() || "Manager",
      country: cfg.managerCountry || "BR",
      age: cfg.managerAge || 29,
      style: cfg.managerStyle,
      reputation: cfg.mode === "existing" ? Math.round(userTeam.elo * 0.65) : 45,
      titlesWon: 0,
      intlTitlesWon: 0,
      playoffsReached: 0,
      matchesCoached: 0,
      matchesWon: 0,
    },
    userTeamId,
    userLeague: targetLeague,
    cashK: startingCashK,
    wageBudgetPerRoundK: Math.max(
      240,
      Math.round(
        players
          .filter((p) => p.teamId === userTeamId)
          .reduce((s, p) => s + p.salaryPerRoundK, 0) * 1.45 + 60,
      ),
    ),
    lockedPlayerIdsInWindow: [],
    fanApproval: userTeam.fanSupport,
    teams,
    players,
    staff: starterStaffForLeague(targetLeague),
    staffMarket: generateStaffMarket(1),
    leagues,
    international: null,
    transactions: [
      {
        id: uid(),
        step: 1,
        splitLabel: "2026 Split 1",
        type: "income",
        title: `Orçamento inicial do clube (${userTeam.tag})`,
        amountK: startingCashK,
      },
    ],
    events: [
      {
        id: uid(),
        step: 1,
        splitLabel: "2026 Split 1",
        category: "staff",
        headline: `${cfg.managerName || "Novo Manager"} assume o comando da ${userTeam.name}`,
        detail: `Diretoria liberou ${formatMoneyK(startingCashK)} em caixa para o Split 1 da ${targetLeague}.`,
        impactTags: [`Caixa ${formatMoneyK(startingCashK)}`, `Torcida ${userTeam.fanSupport}%`],
      },
    ],
    history: [],
    sponsorOffers: generateSponsorOffers(targetLeague, 1),
    activeSponsor: null,
    incomingOffers: [],
    worldTransfers: [],
    featureFlags: initialFlags,
    difficulty,
    gameMode,
    boardState: createInitialBoardState({
      teamOvr: Math.round(userTeam.elo),
      leagueSize: leagues[targetLeague].standingsIds.length,
      leagueName: targetLeague,
      leaguePrestige: LEAGUE_META[targetLeague].prestige,
      managerStyle: cfg.managerStyle,
      splitStartCashK: startingCashK,
      youthStartersCount: players.filter(
        (p) => p.teamId === userTeamId && !p.sub && (p.age ?? 22) <= 21,
      ).length,
      strictnessMultiplier: diffCtx.modifiers.boardStrictnessMultiplier,
      seedKey: `${userTeam.id}_2026_1`,
    }),
  };
}

function buildJobOfferCandidates(state: ManagerCareerState) {
  return state.teams.map((t) => {
    const roster = state.players.filter((p) => p.teamId === t.id && !p.sub);
    const avgOvr =
      roster.length > 0
        ? Math.round(roster.reduce((s, p) => s + p.overall, 0) / roster.length)
        : Math.round(t.elo);
    return {
      id: t.id,
      name: t.name,
      tag: t.tag,
      league: t.league,
      ovr: avgOvr,
      leaguePrestige: LEAGUE_META[t.league].prestige,
      baseCashK: LEAGUE_META[t.league].baseCashK,
    };
  });
}

export function migrateGameplayCareerSave(state: ManagerCareerState): ManagerCareerState {
  const flags = resolveGameplayFlags(state.featureFlags);
  let boardState = state.boardState;
  if (!boardState) {
    const userTeam = state.teams.find((t) => t.id === state.userTeamId);
    const leagueSize = state.leagues[state.userLeague]?.standingsIds?.length ?? 8;
    const youthCount = state.players.filter(
      (p) => p.teamId === state.userTeamId && !p.sub && (p.age ?? 22) <= 21,
    ).length;
    boardState = createInitialBoardState({
      teamOvr: Math.round(userTeam?.elo ?? 72),
      leagueSize,
      leagueName: state.userLeague,
      leaguePrestige: LEAGUE_META[state.userLeague].prestige,
      managerStyle: state.manager.style,
      splitStartCashK: state.cashK,
      youthStartersCount: youthCount,
      seedKey: `${state.userTeamId}_${state.seasonYear}_${state.splitNumber}`,
    });
  }
  return {
    ...state,
    featureFlags: flags,
    difficulty: state.difficulty ?? "normal",
    gameMode: state.gameMode ?? "standard",
    boardState,
    pressMemory: state.pressMemory ?? [],
    rivalryHeatByTeam: state.rivalryHeatByTeam ?? {},
    sponsorMood: typeof state.sponsorMood === "number" ? state.sponsorMood : 60,
    pendingPressSession: state.pendingPressSession ?? null,
    recentNarrativeIds: state.recentNarrativeIds ?? [],
    activeStorylines: state.activeStorylines ?? [],
    activeSquadEvents: state.activeSquadEvents ?? [],
    resolvedSquadEvents: state.resolvedSquadEvents ?? [],
    legacyState:
      state.legacyState ??
      createInitialLegacyState({
        existingTitles: state.manager.titlesWon,
        existingPlayoffs: state.manager.playoffsReached,
        existingReputation: state.manager.reputation,
        existingIntlTitles: state.manager.intlTitlesWon,
      }),
  };
}

export function dismissLatestSeasonRecap(
  state: ManagerCareerState,
): ManagerCareerState {
  if (!state.legacyState) return state;
  return {
    ...state,
    legacyState: {
      ...state.legacyState,
      latestUnreadRecapId: null,
    },
  };
}

export function resolveCareerSquadEvent(
  state: ManagerCareerState,
  eventId: string,
  choiceId: string,
): ManagerCareerState {
  const migrated = migrateGameplayCareerSave(state);
  const activeList = migrated.activeSquadEvents ?? [];
  const ev = activeList.find((e) => e.id === eventId);
  if (!ev) return state;
  const choice = ev.choices.find((c) => c.id === choiceId);
  if (!choice) return state;

  const { effects } = choice;
  const targetPlayer = migrated.players.find((p) => p.id === ev.playerId);

  const nextPlayers = migrated.players.map((p) => {
    if (p.teamId !== migrated.userTeamId) return p;
    let nextP = { ...p };
    if (p.id === ev.playerId) {
      nextP.morale = clampAttr(p.morale + effects.playerMoraleDelta, 10, 100);
      if (effects.clearTransferRequest) nextP.transferRequested = false;
      if (effects.setTransferRequest) nextP.transferRequested = true;
      if (effects.promotePlayerToStarter) nextP.sub = false;
      if (effects.youngOvrBoost && effects.youngOvrBoost > 0) {
        nextP.attrs = {
          ...p.attrs,
          mechanics: clampPlayerAttr(p.attrs.mechanics + effects.youngOvrBoost),
          gameIq: clampPlayerAttr(p.attrs.gameIq + effects.youngOvrBoost),
        };
        nextP.overall = Math.round(playerOverall(nextP));
      }
    } else if (ev.secondaryPlayerId && p.id === ev.secondaryPlayerId) {
      nextP.morale = clampAttr(
        p.morale + (effects.secondaryMoraleDelta ?? effects.squadMoraleDelta),
        10,
        100,
      );
    } else {
      nextP.morale = clampAttr(p.morale + effects.squadMoraleDelta, 10, 100);
      // Se promoveu o jogador do evento para titular, coloca o titular anterior da mesma rota no banco
      if (
        effects.promotePlayerToStarter &&
        targetPlayer &&
        !p.sub &&
        p.role === targetPlayer.role
      ) {
        nextP.sub = true;
      }
    }
    return nextP;
  });

  const nextTeams = migrated.teams.map((t) =>
    t.id === migrated.userTeamId
      ? {
          ...t,
          culture: clampAttr((t.culture ?? 60) + effects.cultureDelta, 15, 100),
          synergy: clampAttr((t.synergy ?? 18) + effects.synergyDelta, 0, 50),
        }
      : t,
  );

  let nextBoard = migrated.boardState;
  if (
    nextBoard &&
    effects.boardPressureDelta !== 0 &&
    getCareerDifficultyContext(migrated).boardPressureEnabled
  ) {
    const nextPressure = clampAttr(
      nextBoard.pressure + effects.boardPressureDelta,
      0,
      100,
    );
    nextBoard = {
      ...nextBoard,
      pressure: nextPressure,
      status: statusForPressure(nextPressure, Boolean(nextBoard.ultimatum), nextBoard.fired),
    };
  }

  const resolvedEv: SquadLifeEvent = {
    ...ev,
    resolvedChoiceId: choice.id,
    resolvedSummary: `${choice.label} (${choice.tradeoffTag})`,
  };
  const nextActive = activeList.filter((e) => e.id !== eventId);
  const nextResolved = [resolvedEv, ...(migrated.resolvedSquadEvents ?? [])].slice(0, 30);
  const splitLabel = `${migrated.seasonYear} Split ${migrated.splitNumber}`;

  const nextTransactions =
    effects.cashDeltaK !== 0
      ? [
          {
            id: uid(),
            step: migrated.step,
            splitLabel,
            type: (effects.cashDeltaK > 0 ? "income" : "expense") as "income" | "expense",
            title: `Vestiário: ${choice.label} (${ev.playerIgn})`,
            amountK: effects.cashDeltaK,
          },
          ...migrated.transactions,
        ].slice(0, 80)
      : migrated.transactions;

  return {
    ...migrated,
    cashK: migrated.cashK + effects.cashDeltaK,
    teams: nextTeams,
    players: nextPlayers,
    boardState: nextBoard,
    activeSquadEvents: nextActive,
    resolvedSquadEvents: nextResolved,
    legacyState: recordCareerDecision(migrated.legacyState!, {
      id: `dec_sq_${migrated.step}_${ev.id}`,
      step: migrated.step,
      splitLabel,
      category: "squad",
      title: `Vestiário (${ev.playerIgn}): ${choice.label}`,
      detail: ev.cause,
      impactScore: ev.kind === "transfer_request" ? 82 : ev.kind === "conflict" ? 72 : 58,
      outcomeSummary: choice.tradeoffTag,
    }),
    transactions: nextTransactions,
    events: [
      {
        id: uid(),
        step: migrated.step,
        splitLabel,
        category: "morale" as const,
        headline: `Vestiário (${ev.playerIgn}): ${choice.label}`,
        detail: `${ev.cause} Decisão tomada: ${choice.description}`,
        impactTags: [choice.tradeoffTag],
      },
      ...migrated.events,
    ].slice(0, 60),
  };
}

export function getCareerDifficultyContext(state: ManagerCareerState) {
  const flags = resolveGameplayFlags(state.featureFlags);
  return resolveDifficultyContext({
    difficulty: state.difficulty,
    gameMode: state.gameMode,
    difficultyFeatureEnabled: isFeatureEnabled(flags, "difficultyModes"),
    boardPressureFeatureEnabled: isFeatureEnabled(flags, "boardPressure"),
  });
}

function inferDominantSquadPersonality(roster: CareerPlayer[]): PressPersonalityHint {
  if (roster.length === 0) return "competitor";
  const avgAge = roster.reduce((s, p) => s + (p.age ?? 22), 0) / roster.length;
  const avgOvr = roster.reduce((s, p) => s + p.overall, 0) / roster.length;
  const avgMorale = roster.reduce((s, p) => s + p.morale, 0) / roster.length;
  if (avgAge <= 20.5) return "prodigy";
  if (avgAge >= 25.5) return "veteran";
  if (avgOvr >= 80) return "competitor";
  if (avgMorale >= 78) return "loyal";
  return "mercenary";
}

export function answerCareerPressQuestion(
  state: ManagerCareerState,
  questionId: string,
  optionId: string,
): ManagerCareerState {
  const migrated = migrateGameplayCareerSave(state);
  const session = migrated.pendingPressSession;
  if (!session) return state;

  const res = resolvePressQuestionAnswer(session, questionId, optionId);
  if (!res) return state;

  const { effects } = res.chosenOption;
  const nextPlayers = migrated.players.map((p) =>
    p.teamId === migrated.userTeamId
      ? { ...p, morale: clampAttr(p.morale + effects.moraleDelta, 10, 100) }
      : p,
  );
  const nextFanApproval = clampAttr(migrated.fanApproval + effects.fanDelta, 0, 100);
  const nextSponsorMood = clampAttr((migrated.sponsorMood ?? 60) + effects.sponsorMoodDelta, 0, 100);
  const oppKey = session.opponentTag;
  const nextRivalryHeat = {
    ...(migrated.rivalryHeatByTeam ?? {}),
    [oppKey]: clampAttr((migrated.rivalryHeatByTeam?.[oppKey] ?? 20) + effects.rivalryDelta, 0, 100),
  };

  let nextBoard = migrated.boardState;
  if (nextBoard && effects.boardPressureDelta !== 0 && isFeatureEnabled(migrated.featureFlags, "boardPressure")) {
    const nextPressure = clampAttr(nextBoard.pressure + effects.boardPressureDelta, 0, 100);
    nextBoard = {
      ...nextBoard,
      pressure: nextPressure,
      status: statusForPressure(nextPressure, Boolean(nextBoard.ultimatum), nextBoard.fired),
      lastEvaluationSummary: `Coletiva (${res.chosenOption.toneLabel}): pressão ${effects.boardPressureDelta > 0 ? "+" : ""}${effects.boardPressureDelta} (atual ${nextPressure}/100).`,
    };
  }

  const prevMemory = migrated.pressMemory ?? [];
  const updatedMemory = [
    res.memoryEntry,
    ...prevMemory.map((m) =>
      res.citedMemoryId && m.id === res.citedMemoryId
        ? { ...m, citedCount: m.citedCount + 1 }
        : m,
    ),
  ].slice(0, 30);

  const impactTags: string[] = [];
  if (effects.moraleDelta !== 0) impactTags.push(`Moral ${effects.moraleDelta > 0 ? "+" : ""}${effects.moraleDelta}`);
  if (effects.fanDelta !== 0) impactTags.push(`Torcida ${effects.fanDelta > 0 ? "+" : ""}${effects.fanDelta}`);
  if (effects.boardPressureDelta !== 0) impactTags.push(`Pressão ${effects.boardPressureDelta > 0 ? "+" : ""}${effects.boardPressureDelta}`);
  if (effects.rivalryDelta !== 0) impactTags.push(`Rivalidade ${oppKey} ${effects.rivalryDelta > 0 ? "+" : ""}${effects.rivalryDelta}`);
  if (effects.sponsorMoodDelta !== 0) impactTags.push(`Patrocinadores ${effects.sponsorMoodDelta > 0 ? "+" : ""}${effects.sponsorMoodDelta}`);

  return {
    ...migrated,
    fanApproval: nextFanApproval,
    sponsorMood: nextSponsorMood,
    rivalryHeatByTeam: nextRivalryHeat,
    players: nextPlayers,
    boardState: nextBoard,
    pressMemory: updatedMemory,
    pendingPressSession: res.session,
    legacyState: recordCareerDecision(migrated.legacyState!, {
      id: `dec_press_${migrated.step}_${questionId}`,
      step: migrated.step,
      splitLabel: session.splitLabel,
      category: "press",
      title: `Coletiva (${res.chosenOption.toneLabel}) vs ${session.opponentTag}`,
      detail: res.chosenOption.quote,
      impactScore:
        res.chosenOption.tone === "provoke_rival" || res.citedMemoryId ? 68 : 42,
      outcomeSummary: impactTags.join(" · ") || "Impacto moderado",
    }),
    events: [
      {
        id: uid(),
        step: migrated.step,
        splitLabel: session.splitLabel,
        category: "morale" as const,
        headline: `Coletiva (${res.chosenOption.toneLabel}): "${res.chosenOption.quote.slice(0, 88)}${res.chosenOption.quote.length > 88 ? "..." : ""}"`,
        detail: `Declaração após ${session.teamName} vs ${session.opponentName} (${session.scoreLine}).`,
        impactTags,
      },
      ...migrated.events,
    ].slice(0, 60),
  };
}

export function closeCareerPressSession(state: ManagerCareerState): ManagerCareerState {
  return {
    ...state,
    pendingPressSession: null,
  };
}

export function setCareerFeatureFlag(
  state: ManagerCareerState,
  key: GameplayFeatureFlagKey,
  enabled: boolean,
): ManagerCareerState {
  const nextFlags = resolveGameplayFlags({
    ...state.featureFlags,
    [key]: enabled,
  });
  return {
    ...state,
    featureFlags: nextFlags,
  };
}

export function acceptClubJobOffer(
  state: ManagerCareerState,
  offerId: string,
): ManagerCareerState {
  const migrated = migrateGameplayCareerSave(state);
  const offer: ClubJobOffer | undefined = migrated.boardState?.jobOffers.find(
    (o) => o.id === offerId,
  );
  if (!offer) return state;

  const targetTeam = migrated.teams.find((t) => t.id === offer.teamId);
  if (!targetTeam) return state;

  const splitLabel = `${migrated.seasonYear} Split ${migrated.splitNumber}`;
  const nextTeams = migrated.teams.map((t) => ({
    ...t,
    isUserTeam: t.id === targetTeam.id,
  }));

  const targetRoster = migrated.players.filter((p) => p.teamId === targetTeam.id);
  const newWageCap = Math.max(
    240,
    Math.round(targetRoster.reduce((s, p) => s + p.salaryPerRoundK, 0) * 1.4 + 60),
  );
  const newCashK = offer.startingCashK;
  const youthCount = targetRoster.filter((p) => !p.sub && (p.age ?? 22) <= 21).length;
  const nextBoard = createInitialBoardState({
    teamOvr: offer.teamOvr,
    leagueSize: migrated.leagues[targetTeam.league]?.standingsIds?.length ?? 8,
    leagueName: targetTeam.league,
    leaguePrestige: LEAGUE_META[targetTeam.league].prestige,
    managerStyle: migrated.manager.style,
    splitStartCashK: newCashK,
    youthStartersCount: youthCount,
    seedKey: `${targetTeam.id}_${migrated.seasonYear}_${migrated.splitNumber}_${migrated.step + 1}`,
  });

  return {
    ...migrated,
    step: migrated.step + 1,
    userTeamId: targetTeam.id,
    userLeague: targetTeam.league,
    cashK: newCashK,
    wageBudgetPerRoundK: newWageCap,
    fanApproval: targetTeam.fanSupport,
    teams: nextTeams,
    staff: starterStaffForLeague(targetTeam.league),
    sponsorOffers: generateSponsorOffers(targetTeam.league, migrated.step + 1),
    activeSponsor: null,
    incomingOffers: [],
    boardState: nextBoard,
    transactions: [
      {
        id: uid(),
        step: migrated.step + 1,
        splitLabel,
        type: "income" as const,
        title: `Novo ciclo na ${targetTeam.name} (${targetTeam.league})`,
        amountK: newCashK,
      },
      ...migrated.transactions,
    ].slice(0, 80),
    events: [
      {
        id: uid(),
        step: migrated.step + 1,
        splitLabel,
        category: "staff" as const,
        headline: `${migrated.manager.name} assina contrato com a ${targetTeam.name} (${targetTeam.league})`,
        detail: `Nova meta da diretoria: ${offer.boardExpectation}. Orçamento inicial: ${formatMoneyK(newCashK)}.`,
        impactTags: [targetTeam.league, `OVR ${offer.teamOvr}`, `Caixa ${formatMoneyK(newCashK)}`],
      },
      ...migrated.events,
    ].slice(0, 60),
  };
}

// ---------------------------------------------------------------------------
// Força do Time, Bônus de Staff e Simulação de Partidas
// ---------------------------------------------------------------------------

export function getTeamRoster(players: CareerPlayer[], teamId: string): CareerPlayer[] {
  return players.filter((p) => p.teamId === teamId);
}

export function teamCurrentStrength(
  team: CareerTeam,
  roster: CareerPlayer[],
  staff?: StaffMember[],
  manager?: ManagerProfile,
): number {
  const base = effectiveRating(team.elo, roster, team.synergy ?? 15, team.culture ?? 50);
  let bonus = 0;

  // Moral média dos titulares pesa no desempenho real
  const starters = pickStarters(roster) as CareerPlayer[];
  if (starters.length > 0) {
    const avgMorale = starters.reduce((s, p) => s + (p.morale ?? 75), 0) / starters.length;
    bonus += (avgMorale - 70) * 0.08; // ±2.4 pts
  }

  if (team.isUserTeam && staff) {
    const coach = staff.find((s) => s.role === "head_coach");
    const analyst = staff.find((s) => s.role === "analyst");
    const psych = staff.find((s) => s.role === "psychologist");
    if (coach) bonus += (coach.rating - 60) * 0.1;
    else bonus -= 2.5; // sem técnico principal sofre no draft!
    if (analyst) bonus += (analyst.rating - 60) * 0.05;
    if (psych) bonus += (psych.rating - 60) * 0.04;
  } else if (!team.isUserTeam) {
    // Equipes da IA também possuem comissão técnica proporcional à estrutura/cultura do clube (paridade justa)
    const aiStaffRating = clampAttr(Math.round(58 + ((team.culture ?? 60) - 50) * 0.45), 55, 84);
    bonus += (aiStaffRating - 60) * 0.19;
  }

  if (team.isUserTeam && manager?.style === "tactical") {
    bonus += 2.5;
  }

  return clampAttr(Math.round(base + bonus), 20, 98);
}

export function getUserPayrollPerRoundK(state: ManagerCareerState): number {
  const rosterPay = getTeamRoster(state.players, state.userTeamId).reduce(
    (s, p) =>
      s +
      (p.loanInfo
        ? Math.round((p.salaryPerRoundK * p.loanInfo.wageSplitPct) / 100)
        : p.salaryPerRoundK),
    0,
  );
  const staffPay = state.staff.reduce((s, st) => s + st.salaryPerRoundK, 0);
  return rosterPay + staffPay;
}

/** Teto separado de folha salarial por rodada do clube do usuário (bolso independente do caixa). */
export function getUserWageBudgetPerRoundK(state: ManagerCareerState): number {
  return deriveCareerWageCapPerRoundK(state, state.userTeamId);
}

/**
 * Slider de realocação estilo EA SPORTS FC 26:
 * Move recursos entre Orçamento de Transferências (`cashK`) e Orçamento de Salários (`wageBudgetPerRoundK`).
 * Conversão: $10k de caixa de transferências ↔ $1k/rodada de espaço na folha salarial.
 */
export function reallocateCareerBudget(
  state: ManagerCareerState,
  wageDeltaPerRoundK: number,
): ManagerCareerState {
  const delta = Math.round(wageDeltaPerRoundK);
  if (delta === 0) return state;
  const currentCap = getUserWageBudgetPerRoundK(state);
  const currentPayroll = getUserPayrollPerRoundK(state);
  const cashCostK = delta * 10;

  if (delta > 0 && state.cashK < cashCostK) return state;
  if (delta < 0 && currentCap + delta < currentPayroll) return state;

  return {
    ...state,
    cashK: state.cashK - cashCostK,
    wageBudgetPerRoundK: Math.max(currentPayroll, currentCap + delta),
  };
}

/** Calcula o contexto de janela de transferências atual no Modo Carreira. */
export function getCareerWindowContext(state: ManagerCareerState): WindowContext {
  const ls = state.leagues[state.userLeague];
  const splitLabel = `${state.seasonYear} Split ${state.splitNumber}`;
  if (!ls || ls.stage === "completed" || ls.currentRound <= 1) {
    return {
      phase: "offseason",
      deadlineUrgency: 0.15,
      currentStep: state.step,
      splitLabel,
      strictMode: true,
    };
  }
  if (ls.stage === "playoffs") {
    return {
      phase: "closed",
      deadlineUrgency: 1,
      currentStep: state.step,
      splitLabel,
      strictMode: true,
    };
  }
  const progress = ls.currentRound / Math.max(1, ls.totalRegularRounds);
  // Meio do split tem janela aberta até ~75% da temporada regular; últimas rodadas da janela = Deadline!
  if (progress > 0.78) {
    return {
      phase: "closed",
      deadlineUrgency: 1,
      currentStep: state.step,
      splitLabel,
      strictMode: true,
    };
  }
  const deadlineUrgency = progress >= 0.65 ? 0.85 : progress >= 0.5 ? 0.55 : 0.25;
  return {
    phase: "mid_split",
    deadlineUrgency,
    currentStep: state.step,
    splitLabel,
    strictMode: true,
  };
}

export function getUserSponsorIncomePerRoundK(state: ManagerCareerState): number {
  const base = LEAGUE_META[state.userLeague].matchdayIncomeK;
  const fanMult = 0.72 + (state.fanApproval / 100) * 0.56; // ~0.72x a 1.28x
  const commercial = state.staff.find((s) => s.role === "commercial");
  const commMult = commercial ? 1 + (commercial.rating - 50) * 0.0085 : 1;
  const tycoonMult = state.manager.style === "tycoon" ? 1.22 : 1;
  const repMult = 0.9 + (state.manager.reputation / 100) * 0.25;
  const sponsorBonus =
    state.activeSponsor && state.activeSponsor.status === "active"
      ? state.activeSponsor.perRoundBonusK
      : 0;
  const diffMult = getCareerDifficultyContext(state).modifiers.sponsorIncomeMultiplier;
  return Math.round((base * fanMult * commMult * tycoonMult * repMult + sponsorBonus) * diffMult);
}

function simulateSeriesScore(
  ratingA: number,
  ratingB: number,
  bestOf: BestOf,
): { a: number; b: number } {
  const winsNeeded = Math.ceil(bestOf / 2);
  const diff = ratingA - ratingB;
  const pWinA = clampAttr(1 / (1 + Math.pow(10, -diff / 14)), 0.12, 0.88);
  let a = 0;
  let b = 0;
  while (a < winsNeeded && b < winsNeeded) {
    if (Math.random() < pWinA) a++;
    else b++;
  }
  return { a, b };
}

// ---------------------------------------------------------------------------
// Negociação Realista de Transferências
// ---------------------------------------------------------------------------

export interface TransferEvaluationReason {
  label: string;
  impact: "positive" | "neutral" | "negative";
  points: number;
  detail: string;
}

export interface TransferEvaluationResult {
  canAfford: boolean;
  inCooldown: boolean;
  clubAccepted: boolean;
  playerAccepted: boolean;
  overallChancePct: number;
  expectedSalaryK: number;
  minClubFeeK: number;
  reasons: TransferEvaluationReason[];
  headline: string;
  quote: string;
  counterSuggestion?: {
    feeK: number;
    salaryK: number;
  };
}

export function startCareerNegotiation(
  state: ManagerCareerState,
  playerId: string,
  dealType: TransferDealType = "permanent",
  seedOverride?: string | number,
): NegotiationSession {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) throw new Error("Jogador não encontrado");
  const userTeam = state.teams.find((t) => t.id === state.userTeamId)!;
  const sellerTeam = player.teamId ? state.teams.find((t) => t.id === player.teamId) ?? null : null;
  const lockedSet = new Set(state.lockedPlayerIdsInWindow ?? []);

  const negPlayer = toNegotiationPlayerFromCareer({
    player,
    lockedInWindow: lockedSet.has(player.id),
  });
  const buyerClub = toNegotiationClubFromCareer({
    team: userTeam,
    state,
    targetRole: player.role,
  });
  const sellerClub = sellerTeam
    ? toNegotiationClubFromCareer({
        team: sellerTeam,
        state,
        targetRole: player.role,
        isDirectRival: false,
      })
    : null;
  const window = getCareerWindowContext(state);
  const isImp = isImportInRegion(player.country, userTeam.league);

  return startNegotiation({
    mode: "career",
    seed: seedOverride ?? `career:${state.id}:${state.step}:${userTeam.id}:${player.id}`,
    player: negPlayer,
    buyer: buyerClub,
    seller: sellerClub,
    window,
    dealType,
    isImportForBuyer: isImp,
  });
}

export function listSwapCandidatesForCareer(
  state: ManagerCareerState,
  sellerTeamId: string | null,
): ReturnType<typeof buildSwapCandidate>[] {
  if (!sellerTeamId) return [];
  const sellerTeam = state.teams.find((t) => t.id === sellerTeamId);
  if (!sellerTeam) return [];
  const lockedSet = new Set(state.lockedPlayerIdsInWindow ?? []);
  const userRoster = getTeamRoster(state.players, state.userTeamId).filter(
    (p) => !lockedSet.has(p.id) && !p.loanInfo,
  );
  if (userRoster.length <= 5) return []; // não permite ficar abaixo de 5 jogadores sem reposição
  return userRoster.map((p) =>
    buildSwapCandidate({
      player: p,
      mode: "career",
      buyerRegion: state.userLeague,
      sellerRegion: sellerTeam.league,
      sellerLeaguePrestige: normalizeLeaguePrestige(sellerTeam.league, false),
    }),
  );
}

/**
 * Conclui (ou registra cooldown de falha) de uma sessão completa do motor unificado no Modo Carreira.
 * Suporta compra definitiva, empréstimo com opção de compra, pré-contrato, troca (travando AMBOS na janela),
 * luvas, comissão do agente, bônus por título, cláusula de rescisão do jogador e promessas contratuais.
 */
export function completeCareerNegotiation(
  state: ManagerCareerState,
  session: NegotiationSession,
): ManagerCareerState {
  const player = state.players.find((p) => p.id === session.player.id);
  if (!player) return state;
  const splitLabel = `${state.seasonYear} Split ${state.splitNumber}`;
  const userTeam = state.teams.find((t) => t.id === state.userTeamId)!;

  // Falha / walkout -> grava cooldown por alvo no jogador!
  if (session.stage === "failed" || !session.agreedPlayerTerms) {
    const cooldownUntil = session.cooldownUntilStep ?? state.step + 3;
    const nextPlayers = state.players.map((p) =>
      p.id === player.id
        ? {
            ...p,
            rejectionCount: (p.rejectionCount ?? 0) + 1,
            refusalUntilStep: cooldownUntil,
          }
        : p,
    );
    return {
      ...state,
      players: nextPlayers,
      events: [
        {
          id: uid(),
          step: state.step,
          splitLabel,
          category: "transfer" as const,
          headline: session.lastEvaluation?.headline ?? `Negociação por ${player.ign} encerrada`,
          detail: session.lastEvaluation?.quote ?? "As partes não chegaram a um acordo.",
          impactTags: [`Cooldown até rod. ${cooldownUntil}`],
        },
        ...state.events,
      ].slice(0, 60),
    };
  }

  const clubTerms = session.agreedClubTerms;
  const playerTerms = session.agreedPlayerTerms;
  const isLoan = clubTerms?.dealType === "loan";
  const isPreContract = clubTerms?.dealType === "pre_contract";
  const swapPlayer = clubTerms?.swapPlayer ?? null;

  const clubFeeK = clubTerms?.feeK ?? 0;
  const totalOutK = clubFeeK + playerTerms.signingBonusK + playerTerms.agentFeeK;
  const shouldBeSub =
    playerTerms.promisedRole === "sporadic" ||
    playerTerms.promisedRole === "prospect";
  const currentTeamPlayers = state.players.filter((p) => p.teamId === state.userTeamId);
  const currentStarterSameRole = currentTeamPlayers.find(
    (p) => p.role === player.role && !p.sub && p.id !== swapPlayer?.id,
  );

  // Pré-contrato: agenda chegada gratuita sem mover imediatamente (trava na janela!)
  if (isPreContract) {
    const nextPlayers = state.players.map((p) =>
      p.id === player.id
        ? {
            ...p,
            preContractToTeamName: userTeam.name,
            promisedRole: playerTerms.promisedRole,
            starterGuarantee: playerTerms.starterGuarantee,
            titleBonusK: playerTerms.titleBonusK,
          }
        : p,
    );
    const locked = [...new Set([...(state.lockedPlayerIdsInWindow ?? []), player.id])];
    return {
      ...state,
      cashK: state.cashK - (playerTerms.signingBonusK + playerTerms.agentFeeK),
      lockedPlayerIdsInWindow: locked,
      players: nextPlayers,
      transactions: [
        {
          id: uid(),
          step: state.step,
          splitLabel,
          type: "transfer" as const,
          title: `Pré-Contrato: ${player.ign} (luvas + agente)`,
          amountK: -(playerTerms.signingBonusK + playerTerms.agentFeeK),
        },
        ...state.transactions,
      ].slice(0, 80),
      events: [
        {
          id: uid(),
          step: state.step,
          splitLabel,
          category: "transfer" as const,
          headline: `📝 Pré-Contrato Assinado: ${player.ign} reforçará a ${userTeam.tag} no próximo split!`,
          detail: `Chegada gratuita acertada por ${playerTerms.splits} split(s) · salário ${formatMoneyK(playerTerms.salaryK)}/rod.`,
          impactTags: ["Pré-Contrato", `${playerTerms.splits} splits`],
        },
        ...state.events,
      ].slice(0, 60),
    };
  }

  const sellerTeamId = player.teamId;
  const sellerTeamName = player.teamName;
  const sellerLeague = player.league;

  const nextPlayers = state.players.map((p) => {
    if (p.id === player.id) {
      return {
        ...p,
        teamId: userTeam.id,
        teamName: userTeam.name,
        league: state.userLeague,
        sub: shouldBeSub,
        salaryPerRoundK: playerTerms.salaryK,
        marketValueK: computePlayerMarketValueK(p.overall, p.age, state.userLeague, playerTerms.splits, p.pot, p.role),
        contractSplits: isLoan ? (clubTerms?.loan?.durationSplits ?? 1) : playerTerms.splits,
        morale: playerTerms.promisedRole === "crucial" ? 92 : 84,
        rejectionCount: 0,
        refusalUntilStep: undefined,
        recentlyJoined: true,
        transferRequested: false,
        promisedRole: playerTerms.promisedRole,
        starterGuarantee: playerTerms.starterGuarantee,
        titleBonusK: playerTerms.titleBonusK,
        releaseClauseK: playerTerms.playerReleaseClauseK,
        sellOnPct: clubTerms?.sellOnPct ?? 0,
        sellOnClubName: clubTerms?.sellOnPct ? (sellerTeamName ?? undefined) : undefined,
        loanInfo: isLoan && sellerTeamName
          ? {
              fromTeamName: sellerTeamName,
              remainingSplits: clubTerms?.loan?.durationSplits ?? 1,
              wageSplitPct: clubTerms?.loan?.wageSplitPct ?? 80,
              optionBuyFeeK: clubTerms?.loan?.optionBuyFeeK,
              obligationToBuy: clubTerms?.loan?.obligationToBuy,
            }
          : undefined,
      };
    }
    // Se houve troca, transfere o jogador trocado para o clube vendedor (atualização conjunta!)
    if (swapPlayer && p.id === swapPlayer.id && sellerTeamId && sellerTeamName && sellerLeague !== "FREE_AGENT") {
      return {
        ...p,
        teamId: sellerTeamId,
        teamName: sellerTeamName,
        league: sellerLeague,
        sub: false,
        recentlyJoined: true,
        marketValueK: computePlayerMarketValueK(p.overall, p.age, sellerLeague, Math.max(1, p.contractSplits), p.pot, p.role),
      };
    }
    if (!shouldBeSub && currentStarterSameRole && p.id === currentStarterSameRole.id) {
      return {
        ...p,
        sub: true,
        morale: clampAttr(p.morale - 14, 15, 100),
      };
    }
    return p;
  });

  // Trava o jogador contratado E o jogador trocado durante toda a janela (AGENTS.md)
  const locked = [
    ...new Set([
      ...(state.lockedPlayerIdsInWindow ?? []),
      player.id,
      ...(swapPlayer ? [swapPlayer.id] : []),
    ]),
  ];

  const isUpgrade =
    !currentStarterSameRole || player.overall > currentStarterSameRole.overall + 2;
  const cultureDelta = isUpgrade ? 4 : -1;
  const fanDelta = player.overall >= 82 ? 7 : isUpgrade ? 4 : 1;
  const synergyDelta = shouldBeSub ? 0 : -4;

  const nextTeams = state.teams.map((t) => {
    if (t.id === userTeam.id) {
      return {
        ...t,
        synergy: clampAttr((t.synergy ?? 18) + synergyDelta, 0, 50),
        culture: clampAttr((t.culture ?? 55) + cultureDelta, 0, 100),
      };
    }
    if (sellerTeamId && t.id === sellerTeamId) {
      return {
        ...t,
        aiBudgetK: t.aiBudgetK + clubFeeK,
        synergy: clampAttr((t.synergy ?? 18) - 4, 0, 50),
      };
    }
    return t;
  });

  const worldRecord: WorldTransferRecord = {
    id: uid(),
    step: state.step,
    splitLabel,
    playerIgn: player.ign,
    playerRole: player.role,
    playerOvr: player.overall,
    fromTeamName: sellerTeamName ?? "Agente Livre",
    fromLeague: sellerLeague,
    toTeamName: userTeam.name,
    toTeamTag: userTeam.tag,
    toLeague: state.userLeague,
    feeK: clubFeeK,
  };

  return {
    ...state,
    cashK: state.cashK - totalOutK,
    lockedPlayerIdsInWindow: locked,
    fanApproval: clampAttr(state.fanApproval + fanDelta, 0, 100),
    teams: nextTeams,
    players: nextPlayers,
    worldTransfers: [worldRecord, ...(state.worldTransfers ?? [])].slice(0, 60),
    transactions: [
      {
        id: uid(),
        step: state.step,
        splitLabel,
        type: "transfer" as const,
        title: isLoan
          ? `Empréstimo: ${player.ign} (${player.role.toUpperCase()})`
          : `Contratação: ${player.ign}${swapPlayer ? ` (+ troca ${swapPlayer.ign})` : ""}`,
        amountK: -totalOutK,
      },
      ...state.transactions,
    ].slice(0, 80),
    events: [
      {
        id: uid(),
        step: state.step,
        splitLabel,
        category: "transfer" as const,
        headline: isLoan
          ? `${userTeam.tag} anuncia empréstimo de ${player.ign} (${player.overall} OVR)!`
          : `${userTeam.tag} anuncia contratação de ${player.ign} (${player.overall} OVR)!`,
        detail: `${session.lastEvaluation?.quote ?? ""} Salário: ${formatMoneyK(playerTerms.salaryK)}/rodada · ${playerTerms.splits} split(s) · comissão agente ${formatMoneyK(playerTerms.agentFeeK)}.`,
        impactTags: [
          `Caixa -${formatMoneyK(totalOutK)}`,
          clubTerms?.viaReleaseClause ? "Multa Rescisória" : isLoan ? "Empréstimo" : `${playerTerms.splits} splits`,
          synergyDelta < 0 ? `Sinergia ${synergyDelta}` : "Banco reforçado",
        ],
      },
      ...state.events,
    ].slice(0, 60),
  };
}

export function evaluateTransferOffer(params: {
  state: ManagerCareerState;
  player: CareerPlayer;
  offeredFeeK: number;
  offeredSalaryK: number;
  promisedRole: "franchise_star" | "starter" | "sub" | SquadRole;
}): TransferEvaluationResult {
  const { state, player, offeredFeeK, offeredSalaryK, promisedRole } = params;
  const session = startCareerNegotiation(state, player.id, "permanent");
  const isImp = isImportInRegion(player.country, state.userLeague);
  const inCooldown = !!(player.refusalUntilStep && state.step < player.refusalUntilStep);

  let working = session;
  let clubAccepted = session.isFreeAgent;
  let clubEval: ReturnType<typeof submitOffer>["evaluation"] | undefined;

  if (!session.isFreeAgent) {
    const clubRes = submitOffer(working, {
      stage: "club",
      isImportForBuyer: isImp,
      clubOffer: {
        dealType: "permanent",
        feeK: offeredFeeK,
        sellOnPct: 0,
        clubTitleBonusK: 0,
      },
    });
    working = clubRes.session;
    clubEval = clubRes.evaluation;
    clubAccepted = working.stage === "player";
  }

  const mappedRole = normalizeLegacyRole(promisedRole, player.overall, false);
  const playerOffer = {
    salaryK: offeredSalaryK,
    signingBonusK: Math.round(offeredSalaryK * 0.5),
    splits: 3 as const,
    promisedRole: mappedRole,
    projectPitch: (session.buyer.strength >= 82 ? "worlds_title" : "local_dominance") as "worlds_title" | "local_dominance",
    starterGuarantee: mappedRole === "crucial" || mappedRole === "important",
    titleBonusK: 0,
    agentFeePct: 8,
    releaseClauseTier: "standard" as const,
  };

  // Mesmo se o clube recusou, fazemos preview do jogador sobre uma cópia em stage="player" para mostrar motivos completos
  const previewPlayerSession: NegotiationSession = clubAccepted
    ? working
    : {
        ...working,
        stage: "player",
        agreedClubTerms: {
          dealType: "permanent",
          feeK: offeredFeeK,
          sellOnPct: 0,
          clubTitleBonusK: 0,
          viaReleaseClause: false,
        },
      };
  const playerRes = submitOffer(previewPlayerSession, {
    stage: "player",
    isImportForBuyer: isImp,
    playerOffer,
  });

  const canAfford =
    state.cashK >= offeredFeeK + playerOffer.signingBonusK &&
    getUserPayrollPerRoundK(state) + offeredSalaryK <= getUserWageBudgetPerRoundK(state);
  const playerAccepted = playerRes.evaluation.decision === "accept";

  const combinedReasons: TransferEvaluationReason[] = [
    ...(clubEval && !clubAccepted ? clubEval.reasons : []),
    ...playerRes.evaluation.reasons,
  ];
  const primaryEval = !clubAccepted && clubEval ? clubEval : playerRes.evaluation;

  return {
    canAfford,
    inCooldown,
    clubAccepted,
    playerAccepted,
    overallChancePct: primaryEval.score,
    expectedSalaryK: session.fairSalaryK,
    minClubFeeK: session.askingPriceK,
    reasons: combinedReasons,
    headline: primaryEval.headline,
    quote: primaryEval.quote,
    counterSuggestion: {
      feeK: clubEval?.clubCounter?.feeK ?? session.askingPriceK,
      salaryK: playerRes.evaluation.playerCounter?.salaryK ?? session.fairSalaryK,
    },
  };
}

// ---------------------------------------------------------------------------
// Ações de Gestão do Clube (Transferir, Demitir, Escalar, Staff)
// ---------------------------------------------------------------------------

export function executeTransferAttempt(
  state: ManagerCareerState,
  params: {
    playerId: string;
    offeredFeeK: number;
    offeredSalaryK: number;
    promisedRole: "franchise_star" | "starter" | "sub" | SquadRole;
  },
): { nextState: ManagerCareerState; evalResult: TransferEvaluationResult } {
  const player = state.players.find((p) => p.id === params.playerId);
  if (!player) {
    throw new Error("Jogador não encontrado");
  }
  const evalResult = evaluateTransferOffer({
    state,
    player,
    offeredFeeK: params.offeredFeeK,
    offeredSalaryK: params.offeredSalaryK,
    promisedRole: params.promisedRole,
  });

  if (!evalResult.canAfford || evalResult.inCooldown) {
    return { nextState: state, evalResult };
  }

  let session = startCareerNegotiation(state, params.playerId, "permanent");
  const isImp = isImportInRegion(player.country, state.userLeague);
  if (session.stage === "club") {
    session = submitOffer(session, {
      stage: "club",
      isImportForBuyer: isImp,
      clubOffer: {
        dealType: "permanent",
        feeK: params.offeredFeeK,
        sellOnPct: 0,
        clubTitleBonusK: 0,
      },
    }).session;
  }
  if (session.stage === "player") {
    const mappedRole = normalizeLegacyRole(params.promisedRole, player.overall, false);
    session = submitOffer(session, {
      stage: "player",
      isImportForBuyer: isImp,
      playerOffer: {
        salaryK: params.offeredSalaryK,
        signingBonusK: Math.round(params.offeredSalaryK * 0.5),
        splits: 3,
        promisedRole: mappedRole,
        projectPitch: session.buyer.strength >= 82 ? "worlds_title" : "local_dominance",
        starterGuarantee: mappedRole === "crucial" || mappedRole === "important",
        titleBonusK: 0,
        agentFeePct: 8,
        releaseClauseTier: "standard",
      },
    }).session;
  }

  const nextState = completeCareerNegotiation(state, session);
  return { nextState, evalResult };
}

export function firePlayer(state: ManagerCareerState, playerId: string): ManagerCareerState {
  const player = state.players.find((p) => p.id === playerId && p.teamId === state.userTeamId);
  if (!player) return state;

  const roster = getTeamRoster(state.players, state.userTeamId);
  if (roster.length <= 5) {
    // Não permite ficar com menos de 5 jogadores no clube
    return {
      ...state,
      events: [
        {
          id: uid(),
          step: state.step,
          splitLabel: `${state.seasonYear} Split ${state.splitNumber}`,
          category: "morale" as const,
          headline: `Não foi possível dispensar ${player.ign}`,
          detail: "A liga exige no mínimo 5 jogadores no elenco. Contrate um substituto antes de demitir.",
          impactTags: ["Mínimo 5 jogadores"],
        },
        ...state.events,
      ].slice(0, 60),
    };
  }

  const severanceK = player.salaryPerRoundK * 2;
  const lockerRoomShield = state.manager.style === "locker_room" ? 0.6 : 1;
  const psych = state.staff.find((s) => s.role === "psychologist");
  const psychShield = psych ? 0.8 : 1;
  const wasPopularStarter = !player.sub && player.overall >= 76;
  const cultureDrop = Math.round((wasPopularStarter ? 7 : 3) * lockerRoomShield * psychShield);
  const fanDrop = wasPopularStarter ? 6 : 2;
  const synergyDrop = player.sub ? 0 : 3;

  const splitLabel = `${state.seasonYear} Split ${state.splitNumber}`;

  // Se era titular, promove automaticamente outro da mesma role se houver reserva
  let promotedOne = false;
  const nextPlayers = state.players.map((p) => {
    if (p.id === player.id) {
      return {
        ...p,
        teamId: null,
        teamName: null,
        league: "FREE_AGENT" as const,
        marketValueK: 0,
        contractSplits: 0,
        sub: false,
        morale: 60,
      };
    }
    if (p.teamId === state.userTeamId) {
      if (!player.sub && !promotedOne && p.role === player.role && p.sub) {
        promotedOne = true;
        return { ...p, sub: false, morale: clampAttr(p.morale + 8, 0, 100) };
      }
      return { ...p, morale: clampAttr(p.morale - Math.round(cultureDrop * 0.7), 10, 100) };
    }
    return p;
  });

  const nextTeams = state.teams.map((t) =>
    t.id === state.userTeamId
      ? {
          ...t,
          culture: clampAttr((t.culture ?? 55) - cultureDrop, 0, 100),
          synergy: clampAttr((t.synergy ?? 18) - synergyDrop, 0, 50),
        }
      : t,
  );

  return {
    ...state,
    cashK: state.cashK - severanceK,
    fanApproval: clampAttr(state.fanApproval - fanDrop, 0, 100),
    teams: nextTeams,
    players: nextPlayers,
    transactions: [
      {
        id: uid(),
        step: state.step,
        splitLabel,
        type: "expense" as const,
        title: `Rescisão de contrato: ${player.ign}`,
        amountK: -severanceK,
      },
      ...state.transactions,
    ].slice(0, 80),
    events: [
      {
        id: uid(),
        step: state.step,
        splitLabel,
        category: "morale" as const,
        headline: `${player.ign} foi dispensado do elenco`,
        detail: `Multa rescisória paga (${formatMoneyK(severanceK)}). Folha salarial reduzida em ${formatMoneyK(player.salaryPerRoundK)}/rodada.`,
        impactTags: [
          `Cultura -${cultureDrop}`,
          `Torcida -${fanDrop}`,
          `Folha -${formatMoneyK(player.salaryPerRoundK)}`,
        ],
      },
      ...state.events,
    ].slice(0, 60),
  };
}

export function toggleStarterStatus(state: ManagerCareerState, playerId: string): ManagerCareerState {
  const target = state.players.find((p) => p.id === playerId && p.teamId === state.userTeamId);
  if (!target) return state;

  const sameRolePlayers = state.players.filter(
    (p) => p.teamId === state.userTeamId && p.role === target.role,
  );
  if (sameRolePlayers.length <= 1 && !target.sub) return state; // único da função não vira reserva vazio

  const becomingStarter = !!target.sub;
  const nextPlayers = state.players.map((p) => {
    if (p.teamId !== state.userTeamId || p.role !== target.role) return p;
    if (p.id === target.id) {
      return {
        ...p,
        sub: !becomingStarter,
        morale: clampAttr(p.morale + (becomingStarter ? 9 : -10), 10, 100),
      };
    }
    if (becomingStarter && !p.sub) {
      return { ...p, sub: true, morale: clampAttr(p.morale - 10, 10, 100) };
    }
    return p;
  });

  const nextTeams = state.teams.map((t) =>
    t.id === state.userTeamId
      ? { ...t, synergy: clampAttr((t.synergy ?? 18) - 2, 0, 50) }
      : t,
  );

  return {
    ...state,
    teams: nextTeams,
    players: nextPlayers,
    events: [
      {
        id: uid(),
        step: state.step,
        splitLabel: `${state.seasonYear} Split ${state.splitNumber}`,
        category: "morale" as const,
        headline: becomingStarter
          ? `${target.ign} promovido a titular (${target.role.toUpperCase()})`
          : `${target.ign} movido para a reserva`,
        detail: "Mudança na escalação principal altera o entrosamento imediato do time.",
        impactTags: ["Sinergia -2"],
      },
      ...state.events,
    ].slice(0, 60),
  };
}

export function hireStaffMember(state: ManagerCareerState, staffId: string): ManagerCareerState {
  const candidate = state.staffMarket.find((s) => s.id === staffId);
  if (!candidate || state.cashK < candidate.hireFeeK) return state;

  const existingSameRole = state.staff.find((s) => s.role === candidate.role);
  const severanceK = existingSameRole ? existingSameRole.salaryPerRoundK : 0;
  const totalCost = candidate.hireFeeK + severanceK;
  if (state.cashK < totalCost) return state;

  const nextStaff = [...state.staff.filter((s) => s.role !== candidate.role), candidate];
  const nextMarket = state.staffMarket.filter((s) => s.id !== candidate.id);
  const splitLabel = `${state.seasonYear} Split ${state.splitNumber}`;

  const cultureBonus = candidate.rating >= 82 ? 4 : 2;
  const nextTeams = state.teams.map((t) =>
    t.id === state.userTeamId
      ? { ...t, culture: clampAttr((t.culture ?? 55) + cultureBonus, 0, 100) }
      : t,
  );

  return {
    ...state,
    cashK: state.cashK - totalCost,
    teams: nextTeams,
    staff: nextStaff,
    staffMarket: nextMarket,
    transactions: [
      {
        id: uid(),
        step: state.step,
        splitLabel,
        type: "expense" as const,
        title: `Contratação de Staff: ${candidate.name} (${STAFF_ROLE_META[candidate.role].label})`,
        amountK: -totalCost,
      },
      ...state.transactions,
    ].slice(0, 80),
    events: [
      {
        id: uid(),
        step: state.step,
        splitLabel,
        category: "staff" as const,
        headline: `${candidate.name} contratado como ${STAFF_ROLE_META[candidate.role].label}`,
        detail: `Especialidade: ${candidate.specialty} (Rating ${candidate.rating}).`,
        impactTags: [`Caixa -${formatMoneyK(totalCost)}`, `Cultura +${cultureBonus}`],
      },
      ...state.events,
    ].slice(0, 60),
  };
}

export function fireStaffMember(state: ManagerCareerState, staffId: string): ManagerCareerState {
  const target = state.staff.find((s) => s.id === staffId);
  if (!target) return state;

  const severanceK = target.salaryPerRoundK;
  const splitLabel = `${state.seasonYear} Split ${state.splitNumber}`;
  const cultureDrop = target.role === "head_coach" ? 5 : 2;

  const nextTeams = state.teams.map((t) =>
    t.id === state.userTeamId
      ? { ...t, culture: clampAttr((t.culture ?? 55) - cultureDrop, 0, 100) }
      : t,
  );

  return {
    ...state,
    cashK: state.cashK - severanceK,
    teams: nextTeams,
    staff: state.staff.filter((s) => s.id !== staffId),
    transactions: [
      {
        id: uid(),
        step: state.step,
        splitLabel,
        type: "expense" as const,
        title: `Demissão de Staff: ${target.name}`,
        amountK: -severanceK,
      },
      ...state.transactions,
    ].slice(0, 80),
    events: [
      {
        id: uid(),
        step: state.step,
        splitLabel,
        category: "staff" as const,
        headline: `${target.name} desligado da comissão técnica`,
        detail: `Folha aliviada em ${formatMoneyK(target.salaryPerRoundK)}/rodada.`,
        impactTags: [`Cultura -${cultureDrop}`, `Folha -${formatMoneyK(target.salaryPerRoundK)}`],
      },
      ...state.events,
    ].slice(0, 60),
  };
}

// ---------------------------------------------------------------------------
// Patrocinadores Master, Propostas Recebidas e Transferências da IA
// ---------------------------------------------------------------------------

export function selectSponsorContract(
  state: ManagerCareerState,
  sponsorId: string,
): ManagerCareerState {
  const offer = (state.sponsorOffers ?? []).find((s) => s.id === sponsorId);
  if (!offer || state.activeSponsor) return state;

  const active: SponsorContract = { ...offer, status: "active" };
  const splitLabel = `${state.seasonYear} Split ${state.splitNumber}`;

  return {
    ...state,
    cashK: state.cashK + active.signingBonusK,
    activeSponsor: active,
    transactions: [
      {
        id: uid(),
        step: state.step,
        splitLabel,
        type: "income" as const,
        title: `Luvas de Patrocínio: ${active.brandName}`,
        amountK: active.signingBonusK,
      },
      ...state.transactions,
    ].slice(0, 80),
    events: [
      {
        id: uid(),
        step: state.step,
        splitLabel,
        category: "finance" as const,
        headline: `Acordo assinado com ${active.brandName}!`,
        detail: `Luvas de ${formatMoneyK(active.signingBonusK)} depositadas (+${formatMoneyK(active.perRoundBonusK)}/rodada). Meta: ${active.goalLabel}.`,
        impactTags: [
          `Caixa +${formatMoneyK(active.signingBonusK)}`,
          `+${formatMoneyK(active.perRoundBonusK)}/rod.`,
        ],
      },
      ...state.events,
    ].slice(0, 60),
  };
}

export function counterIncomingOffer(
  state: ManagerCareerState,
  offerId: string,
  counter: SellCounterInput,
): { nextState: ManagerCareerState; result: SellRoundResult | null } {
  const offer = (state.incomingOffers ?? []).find((o) => o.id === offerId);
  if (!offer) return { nextState: state, result: null };

  const targetPlayer = state.players.find(
    (p) => p.id === offer.playerId && p.teamId === state.userTeamId,
  );
  const buyerTeam = state.teams.find((t) => t.id === offer.fromTeamId);
  const userTeam = state.teams.find((t) => t.id === state.userTeamId);
  if (!targetPlayer || !buyerTeam || !userTeam) return { nextState: state, result: null };

  const negPlayer = toNegotiationPlayerFromCareer({ player: targetPlayer });
  const sellerClub = toNegotiationClubFromCareer({ team: userTeam, state, targetRole: targetPlayer.role });
  const buyerClub = toNegotiationClubFromCareer({ team: buyerTeam, state, targetRole: targetPlayer.role });
  const round = (offer.counterRound ?? 0) + 1;
  const patience = offer.patience ?? 100;

  const result = evaluateSellRound(
    {
      mode: "career",
      seed: `inc:${state.id}:${offer.id}`,
      player: negPlayer,
      seller: sellerClub,
      buyer: buyerClub,
      initialOfferK: offer.offeredFeeK,
      urgency: offer.playerDesire === "eager" ? "alta" : offer.playerDesire === "open" ? "media" : "baixa",
      window: getCareerWindowContext(state),
    },
    counter,
    {
      currentOfferK: offer.offeredFeeK,
      round,
      currentPatience: patience,
    },
  );

  const splitLabel = `${state.seasonYear} Split ${state.splitNumber}`;

  if (result.decision === "walkout") {
    return {
      nextState: {
        ...state,
        incomingOffers: (state.incomingOffers ?? []).filter((o) => o.id !== offerId),
        events: [
          {
            id: uid(),
            step: state.step,
            splitLabel,
            category: "transfer" as const,
            headline: `${offer.fromTeamName} retirou a proposta por ${offer.playerIgn}`,
            detail: `${result.quote} (${result.primaryReason})`,
            impactTags: ["Negociação Encerrada"],
          },
          ...state.events,
        ].slice(0, 60),
      },
      result,
    };
  }

  const updatedOffer: IncomingTransferOffer = {
    ...offer,
    offeredFeeK: result.nextOfferK,
    sellOnPct: result.decision === "accept" ? counter.sellOnPct : offer.sellOnPct,
    performanceBonusK: result.decision === "accept" ? counter.performanceBonusK : offer.performanceBonusK,
    counterRound: round,
    patience: result.nextPatience,
  };

  return {
    nextState: {
      ...state,
      incomingOffers: (state.incomingOffers ?? []).map((o) => (o.id === offerId ? updatedOffer : o)),
      events: [
        {
          id: uid(),
          step: state.step,
          splitLabel,
          category: "transfer" as const,
          headline:
            result.decision === "accept"
              ? `✅ ${offer.fromTeamName} aceitou sua contraproposta de ${formatMoneyK(result.nextOfferK)} por ${offer.playerIgn}!`
              : `💬 ${offer.fromTeamName} subiu proposta por ${offer.playerIgn} para ${formatMoneyK(result.nextOfferK)}`,
          detail: result.quote,
          impactTags: [`Oferta ${formatMoneyK(result.nextOfferK)}`, `Paciência ${result.nextPatience}%`],
        },
        ...state.events,
      ].slice(0, 60),
    },
    result,
  };
}

export function acceptIncomingOffer(
  state: ManagerCareerState,
  offerId: string,
): ManagerCareerState {
  const offer = (state.incomingOffers ?? []).find((o) => o.id === offerId);
  if (!offer) return state;

  const targetPlayer = state.players.find(
    (p) => p.id === offer.playerId && p.teamId === state.userTeamId,
  );
  if (!targetPlayer) {
    return {
      ...state,
      incomingOffers: (state.incomingOffers ?? []).filter((o) => o.id !== offerId),
    };
  }

  const splitLabel = `${state.seasonYear} Split ${state.splitNumber}`;
  const wasStarter = !targetPlayer.sub;
  let promotedSub = false;
  const negotiatedSplits: 1 | 2 | 3 | 4 =
    offer.offeredSplits ?? ((targetPlayer.age ?? 22) >= 27 ? 2 : targetPlayer.overall >= 84 ? 3 : 2);

  const nextPlayers = state.players.map((p) => {
    if (p.id === targetPlayer.id) {
      return {
        ...p,
        teamId: offer.fromTeamId,
        teamName: offer.fromTeamName,
        league: offer.fromLeague,
        sub: false,
        salaryPerRoundK: offer.offeredSalaryK,
        marketValueK: computePlayerMarketValueK(p.overall, p.age, offer.fromLeague, negotiatedSplits, p.pot, p.role),
        contractSplits: negotiatedSplits,
        recentlyJoined: true,
        sellOnPct: offer.sellOnPct ?? 0,
        sellOnClubName: offer.sellOnPct ? state.teams.find((t) => t.id === state.userTeamId)?.name : undefined,
        morale: 88,
      };
    }
    if (wasStarter && !promotedSub && p.teamId === state.userTeamId && p.role === targetPlayer.role && p.sub) {
      promotedSub = true;
      return { ...p, sub: false, morale: clampAttr(p.morale + 10, 10, 100) };
    }
    return p;
  });

  // Se não tinha reserva naquela função, sobe automaticamente um talento livre ou da base para não deixar a posição vazia
  const userTeam = state.teams.find((t) => t.id === state.userTeamId)!;
  const stillHasRole = nextPlayers.some(
    (p) => p.teamId === state.userTeamId && p.role === targetPlayer.role,
  );
  if (!stillHasRole) {
    const freeSameRole = nextPlayers
      .filter((p) => !p.teamId && p.role === targetPlayer.role)
      .sort((a, b) => b.overall - a.overall)[0];
    if (freeSameRole) {
      const idx = nextPlayers.findIndex((p) => p.id === freeSameRole.id);
      if (idx >= 0) {
        nextPlayers[idx] = {
          ...freeSameRole,
          teamId: userTeam.id,
          teamName: userTeam.name,
          league: state.userLeague,
          sub: false,
          marketValueK: computePlayerMarketValueK(freeSameRole.overall, freeSameRole.age, state.userLeague),
          contractSplits: 2,
          morale: 82,
        };
      }
    } else {
      const academy = makeCustomPlayer({
        ign: `${userTeam.tag}_Acad`,
        role: targetPlayer.role,
        overall: Math.max(64, targetPlayer.overall - 8),
        age: 18,
        country: LEAGUE_META[state.userLeague].regionCountries[0] ?? "BR",
      });
      const ovr = Math.round(playerOverall(academy));
      nextPlayers.push({
        ...academy,
        teamId: userTeam.id,
        teamName: userTeam.name,
        league: state.userLeague,
        overall: ovr,
        marketValueK: computePlayerMarketValueK(ovr, 18, state.userLeague),
        salaryPerRoundK: computeFairSalaryK(ovr, state.userLeague),
        contractSplits: 2,
        morale: 80,
        wins: 0,
        losses: 0,
        mvps: 0,
      });
    }
  }

  const fanHit = targetPlayer.overall >= 82 ? -5 : -2;
  const synergyHit = wasStarter ? -4 : -1;
  const nextTeams = state.teams.map((t) =>
    t.id === state.userTeamId
      ? { ...t, synergy: clampAttr((t.synergy ?? 18) + synergyHit, 0, 50) }
      : t,
  );

  const worldRecord: WorldTransferRecord = {
    id: uid(),
    step: state.step,
    splitLabel,
    playerIgn: targetPlayer.ign,
    playerRole: targetPlayer.role,
    playerOvr: targetPlayer.overall,
    fromTeamName: userTeam.name,
    fromLeague: state.userLeague,
    toTeamName: offer.fromTeamName,
    toTeamTag: offer.fromTeamTag,
    toLeague: offer.fromLeague,
    feeK: offer.offeredFeeK,
  };

  return {
    ...state,
    cashK: state.cashK + offer.offeredFeeK,
    lockedPlayerIdsInWindow: [...new Set([...(state.lockedPlayerIdsInWindow ?? []), targetPlayer.id])],
    fanApproval: clampAttr(state.fanApproval + fanHit, 0, 100),
    teams: nextTeams,
    players: nextPlayers,
    incomingOffers: (state.incomingOffers ?? []).filter((o) => o.id !== offerId),
    worldTransfers: [worldRecord, ...(state.worldTransfers ?? [])].slice(0, 50),
    transactions: [
      {
        id: uid(),
        step: state.step,
        splitLabel,
        type: "transfer" as const,
        title: `Venda de ${targetPlayer.ign} para ${offer.fromTeamName} (${offer.fromLeague})`,
        amountK: offer.offeredFeeK,
      },
      ...state.transactions,
    ].slice(0, 80),
    events: [
      {
        id: uid(),
        step: state.step,
        splitLabel,
        category: "transfer" as const,
        headline: `💰 ${targetPlayer.ign} vendido para ${offer.fromTeamName} por ${formatMoneyK(offer.offeredFeeK)}!`,
        detail: `${offer.reason}. O caixa do clube recebeu ${formatMoneyK(offer.offeredFeeK)} à vista.`,
        impactTags: [
          `Caixa +${formatMoneyK(offer.offeredFeeK)}`,
          `Sinergia ${synergyHit}`,
          `Torcida ${fanHit}`,
        ],
      },
      ...state.events,
    ].slice(0, 60),
  };
}

export function rejectIncomingOffer(
  state: ManagerCareerState,
  offerId: string,
  giveRetentionBonus = false,
): ManagerCareerState {
  const offer = (state.incomingOffers ?? []).find((o) => o.id === offerId);
  if (!offer) return state;

  const targetPlayer = state.players.find((p) => p.id === offer.playerId);
  const splitLabel = `${state.seasonYear} Split ${state.splitNumber}`;
  const bonusK = giveRetentionBonus && targetPlayer ? targetPlayer.salaryPerRoundK * 2 : 0;

  const nextPlayers = state.players.map((p) => {
    if (p.id !== offer.playerId) return p;
    if (giveRetentionBonus) {
      return {
        ...p,
        salaryPerRoundK: p.salaryPerRoundK + 3,
        morale: clampAttr(p.morale + 10, 10, 100),
      };
    }
    const moraleDelta = offer.playerDesire === "eager" ? -6 : 2;
    return {
      ...p,
      morale: clampAttr(p.morale + moraleDelta, 10, 100),
    };
  });

  const nextTransactions =
    bonusK > 0 && targetPlayer
      ? [
          {
            id: uid(),
            step: state.step,
            splitLabel,
            type: "expense" as const,
            title: `Bônus de Retenção: ${targetPlayer.ign}`,
            amountK: -bonusK,
          },
          ...state.transactions,
        ].slice(0, 80)
      : state.transactions;

  return {
    ...state,
    cashK: state.cashK - bonusK,
    fanApproval: clampAttr(state.fanApproval + 2, 0, 100),
    players: nextPlayers,
    incomingOffers: (state.incomingOffers ?? []).filter((o) => o.id !== offerId),
    transactions: nextTransactions,
    events: [
      {
        id: uid(),
        step: state.step,
        splitLabel,
        category: "transfer" as const,
        headline: `Proposta da ${offer.fromTeamName} por ${offer.playerIgn} recusada`,
        detail: giveRetentionBonus
          ? `Você valorizou ${offer.playerIgn} com bônus de retenção (${formatMoneyK(bonusK)}) e garantiu sua permanência!`
          : `A diretoria bateu o pé e recusou os ${formatMoneyK(offer.offeredFeeK)} oferecidos pela ${offer.fromTeamTag}.`,
        impactTags: giveRetentionBonus
          ? [`Caixa -${formatMoneyK(bonusK)}`, "Moral +10", "Torcida +2"]
          : offer.playerDesire === "eager"
            ? ["Moral Jogador -6", "Torcida +2"]
            : ["Elenco Mantido", "Torcida +2"],
      },
      ...state.events,
    ].slice(0, 60),
  };
}

function runAiMarketTransfers(params: {
  state: ManagerCareerState;
  teams: CareerTeam[];
  players: CareerPlayer[];
  userTeamId: string;
  step: number;
  splitLabel: string;
  maxMoves: number;
  windowPhase: "offseason" | "mid_split";
}): {
  players: CareerPlayer[];
  records: WorldTransferRecord[];
  events: ClubEvent[];
  lockedIds: string[];
} {
  const { state, teams, userTeamId, step, splitLabel, maxMoves, windowPhase } = params;
  const nextPlayers = params.players.map((p) => ({ ...p }));
  const records: WorldTransferRecord[] = [];
  const events: ClubEvent[] = [];
  const lockedSet = new Set<string>(state.lockedPlayerIdsInWindow ?? []);

  const aiTeams = teams.filter((t) => t.id !== userTeamId);
  if (aiTeams.length === 0) return { players: nextPlayers, records, events, lockedIds: [...lockedSet] };

  const window: WindowContext = {
    phase: windowPhase,
    deadlineUrgency: windowPhase === "mid_split" ? 0.45 : 0.2,
    currentStep: step,
    splitLabel,
    strictMode: true,
  };

  for (let m = 0; m < maxMoves; m++) {
    const buyer = aiTeams[(step * 3 + m * 7) % aiTeams.length];
    const buyerRoster = nextPlayers.filter((p) => p.teamId === buyer.id && !p.sub);
    if (buyerRoster.length === 0) continue;

    const weakest = [...buyerRoster].sort((a, b) => a.overall - b.overall)[0];
    if (!weakest) continue;

    const candidates = nextPlayers.filter(
      (p) =>
        p.teamId !== userTeamId &&
        p.teamId !== buyer.id &&
        !lockedSet.has(p.id) &&
        p.role === weakest.role &&
        p.overall >= weakest.overall + 2 &&
        p.overall <= weakest.overall + 10,
    );
    if (candidates.length === 0) continue;

    const chosen = candidates[(step + m) % candidates.length];
    const sellerTeam = chosen.teamId ? teams.find((t) => t.id === chosen.teamId) ?? null : null;

    // A IA negocia pelo MESMO núcleo puro que o usuário enfrenta!
    const snapshotState: ManagerCareerState = { ...state, teams, players: nextPlayers };
    const negPlayer = toNegotiationPlayerFromCareer({
      player: chosen,
      lockedInWindow: lockedSet.has(chosen.id),
    });
    const buyerClub = toNegotiationClubFromCareer({
      team: buyer,
      state: snapshotState,
      targetRole: chosen.role,
    });
    const sellerClub = sellerTeam
      ? toNegotiationClubFromCareer({
          team: sellerTeam,
          state: snapshotState,
          targetRole: chosen.role,
        })
      : null;

    const aiDeal = negotiateAiTransfer({
      mode: "career",
      seed: `career-ai:${state.id}:${step}:${m}:${buyer.id}:${chosen.id}`,
      player: negPlayer,
      buyer: buyerClub,
      seller: sellerClub,
      window,
      isImportForBuyer: isImportInRegion(chosen.country, buyer.league),
    });

    if (!aiDeal.accepted) continue;

    const fromTeamName = chosen.teamName ?? "Agente Livre";
    const fromLeague = chosen.league;
    const feeK = aiDeal.agreedFeeK;
    const oldSellerTeamId = chosen.teamId;
    const oldSellerTeamName = chosen.teamName;
    const oldSellerLeague = chosen.league;

    lockedSet.add(chosen.id);
    if (oldSellerTeamId && oldSellerLeague !== "FREE_AGENT") {
      lockedSet.add(weakest.id);
    }

    for (let i = 0; i < nextPlayers.length; i++) {
      if (nextPlayers[i].id === chosen.id) {
        nextPlayers[i] = {
          ...nextPlayers[i],
          teamId: buyer.id,
          teamName: buyer.name,
          league: buyer.league,
          sub: false,
          salaryPerRoundK: aiDeal.agreedSalaryK,
          contractSplits: aiDeal.agreedSplits,
          promisedRole: aiDeal.promisedRole,
          recentlyJoined: true,
          marketValueK: computePlayerMarketValueK(
            chosen.overall,
            chosen.age,
            buyer.league,
            aiDeal.agreedSplits,
            chosen.pot,
            chosen.role,
          ),
        };
      } else if (nextPlayers[i].id === weakest.id) {
        if (oldSellerTeamId && oldSellerLeague !== "FREE_AGENT") {
          nextPlayers[i] = {
            ...nextPlayers[i],
            teamId: oldSellerTeamId,
            teamName: oldSellerTeamName,
            league: oldSellerLeague,
            sub: chosen.sub,
            recentlyJoined: true,
            marketValueK: computePlayerMarketValueK(
              weakest.overall,
              weakest.age,
              oldSellerLeague,
              Math.max(1, weakest.contractSplits),
              weakest.pot,
              weakest.role,
            ),
          };
        } else {
          nextPlayers[i] = {
            ...nextPlayers[i],
            teamId: null,
            teamName: null,
            league: "FREE_AGENT",
            sub: false,
            marketValueK: 0,
            contractSplits: 0,
          };
        }
      }
    }

    const rec: WorldTransferRecord = {
      id: uid(),
      step,
      splitLabel,
      playerIgn: chosen.ign,
      playerRole: chosen.role,
      playerOvr: chosen.overall,
      fromTeamName,
      fromLeague,
      toTeamName: buyer.name,
      toTeamTag: buyer.tag,
      toLeague: buyer.league,
      feeK,
    };
    records.push(rec);
    events.push({
      id: uid(),
      step,
      splitLabel,
      category: "transfer" as const,
      headline: `🔄 Mercado Global: ${buyer.name} (${buyer.league}) contrata ${chosen.ign} (${chosen.overall} OVR)`,
      detail:
        feeK > 0
          ? `Transferência junto à ${fromTeamName} fechada por ${formatMoneyK(feeK)} (${aiDeal.agreedSplits} splits).`
          : `Assinou sem custos vindo do mercado de Agentes Livres (${aiDeal.agreedSplits} splits).`,
      impactTags: [buyer.league, `${chosen.role.toUpperCase()}`],
    });
  }

  return { players: nextPlayers, records, events, lockedIds: [...lockedSet] };
}

function maybeGenerateIncomingOffer(params: {
  state: ManagerCareerState;
  nextPlayers: CareerPlayer[];
  step: number;
  splitLabel: string;
}): { offer: IncomingTransferOffer | null; event: ClubEvent | null } {
  const { state, nextPlayers, step, splitLabel } = params;
  const activeOffers = (state.incomingOffers ?? []).filter((o) => o.expiresAtStep > step);
  if (activeOffers.length >= 2) return { offer: null, event: null };

  // Verifica se algum jogador do usuário se destacou (OVR >= 76 ou MVPs >= 1 ou vitórias >= 3)
  const userStarters = nextPlayers.filter(
    (p) =>
      p.teamId === state.userTeamId &&
      !p.sub &&
      !activeOffers.some((o) => o.playerId === p.id) &&
      (p.overall >= 76 || p.mvps >= 1 || p.wins >= 3),
  );
  if (userStarters.length === 0) return { offer: null, event: null };

  // Gera proposta a cada ~3 rodadas ou quando há destaque
  if (step % 3 !== 0) return { offer: null, event: null };

  const standout = [...userStarters].sort(
    (a, b) => b.mvps * 4 + b.overall - (a.mvps * 4 + a.overall),
  )[0];

  // Escolhe um clube gigante interessado (prioriza ligas de alto prestígio ou rivais fortes)
  const suitors = state.teams.filter(
    (t) =>
      t.id !== state.userTeamId &&
      (LEAGUE_META[t.league].prestige >= LEAGUE_META[state.userLeague].prestige || t.elo >= 78),
  );
  if (suitors.length === 0) return { offer: null, event: null };

  const suitor = suitors[(step * 5 + standout.overall) % suitors.length];
  const baseVal = Math.max(250, computePlayerMarketValueK(standout.overall, standout.age, suitor.league));
  const premiumMult = 1.28 + ((step * 7) % 35) / 100; // 1.28x a 1.62x
  const offeredFeeK = Math.round((baseVal * premiumMult) / 10) * 10;
  const offeredSalaryK = Math.round(standout.salaryPerRoundK * 1.35);

  const suitorPrestige = LEAGUE_META[suitor.league].prestige;
  const userPrestige = LEAGUE_META[state.userLeague].prestige;
  const playerDesire: IncomingTransferOffer["playerDesire"] =
    suitorPrestige >= userPrestige + 10
      ? "eager"
      : suitorPrestige >= userPrestige
        ? "open"
        : "loyal";

  const reason =
    standout.mvps >= 2
      ? `As atuações de gala (${standout.mvps} MVPs no split) colocaram ${standout.ign} no radar da ${suitor.league}`
      : `Olheiros da ${suitor.name} (${suitor.league}) buscam um ${standout.role.toUpperCase()} de impacto imediato`;

  const offer: IncomingTransferOffer = {
    id: uid(),
    playerId: standout.id,
    playerIgn: standout.ign,
    playerRole: standout.role,
    playerOvr: standout.overall,
    fromTeamId: suitor.id,
    fromTeamName: suitor.name,
    fromTeamTag: suitor.tag,
    fromLeague: suitor.league,
    offeredFeeK,
    offeredSalaryK,
    reason,
    playerDesire,
    createdAtStep: step,
    expiresAtStep: step + 4,
  };

  const event: ClubEvent = {
    id: uid(),
    step,
    splitLabel,
    category: "transfer" as const,
    headline: `📨 Proposta Oficial Recebida: ${suitor.name} (${suitor.league}) quer comprar ${standout.ign}!`,
    detail: `Oferta milionária de ${formatMoneyK(offeredFeeK)} na mesa. Decida no painel se vende para encher o caixa ou segura o jogador.`,
    impactTags: [`Oferta ${formatMoneyK(offeredFeeK)}`, suitor.league],
  };

  return { offer, event };
}

// ---------------------------------------------------------------------------
// Avanço da Simulação (Rodadas, Playoffs, Internacional, Próximo Split)
// ---------------------------------------------------------------------------

function resolveMatch(
  match: CareerMatch,
  teamsMap: Map<string, CareerTeam>,
  playersMap: Map<string, CareerPlayer[]>,
  staff: StaffMember[],
  manager: ManagerProfile,
  forcedResult?: { winnerId: string; scoreA: number; scoreB: number },
): CareerMatch {
  if (!match.teamAId || !match.teamBId) return match;
  const teamA = teamsMap.get(match.teamAId);
  const teamB = teamsMap.get(match.teamBId);
  if (!teamA || !teamB) return match;

  const strA = teamCurrentStrength(teamA, playersMap.get(teamA.id) ?? [], staff, manager);
  const strB = teamCurrentStrength(teamB, playersMap.get(teamB.id) ?? [], staff, manager);
  const res = forcedResult
    ? { a: forcedResult.scoreA, b: forcedResult.scoreB }
    : simulateSeriesScore(strA, strB, match.bestOf);
  const winnerId = forcedResult
    ? forcedResult.winnerId
    : res.a > res.b
      ? teamA.id
      : teamB.id;
  const loserId = winnerId === teamA.id ? teamB.id : teamA.id;
  const winnerTeam = winnerId === teamA.id ? teamA : teamB;
  const winnerRoster = playersMap.get(winnerId) ?? [];

  const mvp = electMatchMvp({
    winnerTeam: { ...winnerTeam, roster: winnerRoster },
    scoreA: res.a,
    scoreB: res.b,
    isWinnerA: winnerId === teamA.id,
    game: "lol",
    isPlayoff: match.stage !== "regular",
  });

  return {
    ...match,
    scoreA: res.a,
    scoreB: res.b,
    winnerId,
    loserId,
    mvpIgn: mvp?.playerName,
    mvpRole: mvp?.role,
  };
}

export function advanceCareerRound(
  state: ManagerCareerState,
  forcedUserMatchResult?: { matchId: string; winnerId: string; scoreA: number; scoreB: number },
): ManagerCareerState {
  const splitLabel = `${state.seasonYear} Split ${state.splitNumber}`;
  const teamsMap = new Map(state.teams.map((t) => [t.id, t]));
  const playersMap = new Map<string, CareerPlayer[]>();
  for (const p of state.players) {
    if (!p.teamId) continue;
    const arr = playersMap.get(p.teamId) ?? [];
    arr.push(p);
    playersMap.set(p.teamId, arr);
  }

  let nextCash = state.cashK;
  let nextFanApproval = state.fanApproval;
  const nextManager = { ...state.manager };
  const nextTeams = state.teams.map((t) => ({ ...t }));
  const nextTeamsMap = new Map(nextTeams.map((t) => [t.id, t]));
  const nextPlayers = state.players.map((p) => ({ ...p }));
  const newTransactions: FinanceTransaction[] = [];
  const newEvents: ClubEvent[] = [];

  const userLeagueState = state.leagues[state.userLeague];
  const nextLeagues = { ...state.leagues };
  let nextInternational = state.international ? { ...state.international } : null;

  // Caso A: Torneio Internacional ativo
  if (nextInternational && nextInternational.active && !nextInternational.completed) {
    const openRound = nextInternational.matches
      .filter((m) => !m.winnerId && m.teamAId && m.teamBId)
      .reduce((min, m) => Math.min(min, m.round), 999);

    if (openRound < 999) {
      const updatedMatches = nextInternational.matches.map((m) => ({ ...m }));
      for (let i = 0; i < updatedMatches.length; i++) {
        const m = updatedMatches[i];
        if (m.round !== openRound || m.winnerId || !m.teamAId || !m.teamBId) continue;
        const forced =
          forcedUserMatchResult && forcedUserMatchResult.matchId === m.id
            ? forcedUserMatchResult
            : undefined;
        const resolved = resolveMatch(m, teamsMap, playersMap, state.staff, state.manager, forced);
        updatedMatches[i] = resolved;

        if (resolved.nextMatchId && resolved.winnerId) {
          const target = updatedMatches.find((x) => x.id === resolved.nextMatchId);
          if (target) {
            if (resolved.nextSlot === "A") target.teamAId = resolved.winnerId;
            else target.teamBId = resolved.winnerId;
          }
        }

        const isUserMatch = m.teamAId === state.userTeamId || m.teamBId === state.userTeamId;
        if (isUserMatch && resolved.winnerId) {
          const won = resolved.winnerId === state.userTeamId;
          nextManager.matchesCoached++;
          if (won) nextManager.matchesWon++;
          const oppId = resolved.teamAId === state.userTeamId ? resolved.teamBId! : resolved.teamAId!;
          const opp = teamsMap.get(oppId);
          newEvents.push({
            id: uid(),
            step: state.step + 1,
            splitLabel,
            category: "match",
            headline: `${nextInternational.name}: ${won ? "Vitória" : "Derrota"} contra ${opp?.tag ?? "Rival"} (${resolved.scoreA}–${resolved.scoreB})`,
            detail: resolved.mvpIgn ? `MVP da série: ${resolved.mvpIgn}.` : "Série internacional disputada.",
            impactTags: won ? ["Moral +5", "Reputação +3"] : ["Moral -3"],
          });
          if (won) {
            nextManager.reputation = clampAttr(nextManager.reputation + 3, 15, 100);
            nextFanApproval = clampAttr(nextFanApproval + 5, 0, 100);
          } else {
            nextFanApproval = clampAttr(nextFanApproval - 2, 0, 100);
          }

          if (resolved.isFinal) {
            const intlPrize = won ? (nextInternational.name === "Worlds" ? 2400 : 1200) : (nextInternational.name === "Worlds" ? 1100 : 550);
            nextCash += intlPrize;
            newTransactions.push({
              id: uid(),
              step: state.step + 1,
              splitLabel,
              type: "prize",
              title: won
                ? `Campeão do ${nextInternational.name}!`
                : `Vice-campeão do ${nextInternational.name}`,
              amountK: intlPrize,
            });
            if (won) {
              nextManager.titlesWon++;
              nextManager.intlTitlesWon++;
              nextManager.reputation = clampAttr(nextManager.reputation + 12, 15, 100);
              nextFanApproval = clampAttr(nextFanApproval + 15, 0, 100);
            }
          }
        }
      }

      const finalMatch = updatedMatches.find((m) => m.isFinal);
      const isDone = !!finalMatch?.winnerId;
      nextInternational = {
        ...nextInternational,
        matches: updatedMatches,
        completed: isDone,
        championId: finalMatch?.winnerId,
        runnerUpId: finalMatch?.loserId,
      };

      const nextHistory = [...state.history];
      if (isDone && finalMatch?.winnerId) {
        const champ = teamsMap.get(finalMatch.winnerId);
        const runner = finalMatch.loserId ? teamsMap.get(finalMatch.loserId) : undefined;
        const userInIntl = nextInternational.qualifiedTeamIds.includes(state.userTeamId);
        const userPlacement =
          finalMatch.winnerId === state.userTeamId
            ? "🏆 Campeão Mundial"
            : finalMatch.loserId === state.userTeamId
              ? "🥈 Vice-Campeão"
              : userInIntl
                ? "Participação Internacional"
                : "Não classificado";
        if (champ) {
          nextHistory.unshift({
            id: uid(),
            seasonYear: state.seasonYear,
            splitNumber: state.splitNumber,
            tournament: nextInternational.name,
            championTeamId: champ.id,
            championName: champ.name,
            championTag: champ.tag,
            runnerUpName: runner?.name ?? "Finalista",
            userPlacement,
          });
        }
      }

      return {
        ...state,
        step: state.step + 1,
        cashK: nextCash,
        fanApproval: nextFanApproval,
        manager: nextManager,
        international: nextInternational,
        transactions: [...newTransactions, ...state.transactions].slice(0, 80),
        events: [...newEvents, ...state.events].slice(0, 60),
        history: nextHistory.slice(0, 40),
      };
    }
  }

  // Caso B: Temporada Regular ou Playoffs das Ligas
  let userWonThisStep: boolean | null = null;
  type UserMatchSummary = {
    matchId: string;
    opponentName: string;
    opponentTag: string;
    won: boolean;
    scoreLine: string;
    featuredPlayerIgn: string;
  };
  const userMatchRef: { current: UserMatchSummary | null } = { current: null };
  const narrativeStateRef = { recentIds: [...(state.recentNarrativeIds ?? [])] };
  const livingTextsEnabled = isFeatureEnabled(state.featureFlags, "livingNarratives");
  let userPrizeEarnedK = 0;

  for (const league of ALL_LEAGUES) {
    const ls = { ...state.leagues[league] };
    const lTeams = nextTeams.filter((t) => t.league === league);
    const lIds = lTeams.map((t) => t.id);

    if (ls.stage === "regular") {
      const roundToPlay = ls.currentRound;
      const updatedReg = ls.regularMatches.map((m) => {
        if (m.round !== roundToPlay || m.winnerId) return m;
        const forced =
          forcedUserMatchResult && forcedUserMatchResult.matchId === m.id
            ? forcedUserMatchResult
            : undefined;
        const resolved = resolveMatch(m, teamsMap, playersMap, state.staff, state.manager, forced);

        // Atualiza ELO e moral básica
        if (resolved.winnerId && resolved.loserId) {
          const wt = nextTeamsMap.get(resolved.winnerId);
          const lt = nextTeamsMap.get(resolved.loserId);
          if (wt) {
            wt.elo = clampAttr(wt.elo + 1, 20, 99);
            wt.synergy = clampAttr((wt.synergy ?? 18) + 1, 0, 50);
          }
          if (lt) {
            lt.elo = clampAttr(lt.elo - 1, 20, 99);
          }
          for (const p of nextPlayers) {
            if (p.teamId === resolved.winnerId && !p.sub) {
              p.wins++;
              p.morale = clampAttr(p.morale + 2, 10, 100);
              if (resolved.mvpIgn === p.ign) p.mvps++;
            } else if (p.teamId === resolved.loserId && !p.sub) {
              p.losses++;
              p.morale = clampAttr(p.morale - 2, 10, 100);
            }
          }

          if (resolved.teamAId === state.userTeamId || resolved.teamBId === state.userTeamId) {
            const won = resolved.winnerId === state.userTeamId;
            userWonThisStep = won;
            nextManager.matchesCoached++;
            if (won) nextManager.matchesWon++;
            const oppId = resolved.teamAId === state.userTeamId ? resolved.teamBId! : resolved.teamAId!;
            const opp = teamsMap.get(oppId);
            const userRosterHere = playersMap.get(state.userTeamId) ?? [];
            const featuredIgn =
              resolved.mvpIgn ??
              userRosterHere.slice().sort((a, b) => b.overall - a.overall)[0]?.ign ??
              "Capitão";
            userMatchRef.current = {
              matchId: resolved.id,
              opponentName: opp?.name ?? "Rival",
              opponentTag: opp?.tag ?? "RIV",
              won,
              scoreLine: `${resolved.scoreA ?? 0}–${resolved.scoreB ?? 0}`,
              featuredPlayerIgn: featuredIgn,
            };
            const userTeamObj = teamsMap.get(state.userTeamId);
            let matchHeadline = `Rodada ${roundToPlay}: ${won ? "Vitória" : "Derrota"} vs ${opp?.tag ?? "Rival"} (${resolved.scoreA}–${resolved.scoreB})`;
            let matchDetail = resolved.mvpIgn ? `Destaque da série: ${resolved.mvpIgn}.` : "Partida da temporada regular.";
            if (livingTextsEnabled) {
              const mood: NarrativeMood =
                (state.boardState?.pressure ?? 25) >= 60
                  ? "crisis"
                  : (userTeamObj?.elo ?? 72) - (opp?.elo ?? 72) >= 5
                    ? "dominant"
                    : (opp?.elo ?? 72) - (userTeamObj?.elo ?? 72) >= 5
                      ? "underdog"
                      : won
                        ? "hot"
                        : "calm";
              const living = pickLivingText({
                context: won ? "match_win" : "match_loss",
                mood,
                recentIds: narrativeStateRef.recentIds,
                vars: {
                  team: userTeamObj?.name ?? "Seu Clube",
                  teamTag: userTeamObj?.tag ?? "YOU",
                  opponent: opp?.name ?? "Rival",
                  opponentTag: opp?.tag ?? "RIV",
                  score: `${resolved.scoreA ?? 0}–${resolved.scoreB ?? 0}`,
                  round: roundToPlay,
                  splitLabel,
                  mvp: resolved.mvpIgn,
                },
                seedKey: `${state.id}:${state.step + 1}:${resolved.id}`,
              });
              matchHeadline = living.headline;
              matchDetail = living.detail;
              narrativeStateRef.recentIds = living.nextRecentIds;
            }
            newEvents.push({
              id: uid(),
              step: state.step + 1,
              splitLabel,
              category: "match",
              headline: matchHeadline,
              detail: matchDetail,
              impactTags: won ? ["Moral +2", "Sinergia +1", "Torcida +3"] : ["Moral -2", "Torcida -2"],
            });
          }
        }
        return resolved;
      });

      const standings = computeLeagueStandings(lIds, updatedReg, nextTeamsMap, playersMap);
      ls.regularMatches = updatedReg;
      ls.standingsIds = standings.map((s) => s.teamId);

      if (roundToPlay >= ls.totalRegularRounds) {
        ls.stage = "playoffs";
        ls.playoffMatches = buildPlayoffsForLeague(ls.standingsIds);
        if (league === state.userLeague) {
          const rank = ls.standingsIds.indexOf(state.userTeamId) + 1;
          if (rank > 0 && rank <= 4) {
            nextManager.playoffsReached++;
            const poBonus = LEAGUE_META[league].prizePoolK.playoff;
            userPrizeEarnedK += poBonus;
            newTransactions.push({
              id: uid(),
              step: state.step + 1,
              splitLabel,
              type: "prize",
              title: `Classificação aos Playoffs (#${rank} na ${league})`,
              amountK: poBonus,
            });
            newEvents.push({
              id: uid(),
              step: state.step + 1,
              splitLabel,
              category: "trophy",
              headline: `Time classificado para os Playoffs da ${league} em #${rank}!`,
              detail: `Premiação pela vaga nos playoffs garante +${formatMoneyK(poBonus)} no caixa.`,
              impactTags: [`Caixa +${formatMoneyK(poBonus)}`, "Torcida +6"],
            });
            nextFanApproval = clampAttr(nextFanApproval + 6, 0, 100);
          } else {
            newEvents.push({
              id: uid(),
              step: state.step + 1,
              splitLabel,
              category: "match",
              headline: `Fim da temporada regular (#${rank} na ${league})`,
              detail: "A equipe ficou fora dos Playoffs neste split. Hora de planejar reforços!",
              impactTags: ["Torcida -6"],
            });
            nextFanApproval = clampAttr(nextFanApproval - 6, 0, 100);
          }
        }
      } else {
        ls.currentRound = roundToPlay + 1;
      }
    } else if (ls.stage === "playoffs") {
      const openRound = ls.playoffMatches
        .filter((m) => !m.winnerId && m.teamAId && m.teamBId)
        .reduce((min, m) => Math.min(min, m.round), 999);

      if (openRound < 999) {
        const updatedPo = ls.playoffMatches.map((m) => ({ ...m }));
        for (let i = 0; i < updatedPo.length; i++) {
          const m = updatedPo[i];
          if (m.round !== openRound || m.winnerId || !m.teamAId || !m.teamBId) continue;
          const forced =
            forcedUserMatchResult && forcedUserMatchResult.matchId === m.id
              ? forcedUserMatchResult
              : undefined;
          const resolved = resolveMatch(m, teamsMap, playersMap, state.staff, state.manager, forced);
          updatedPo[i] = resolved;

          if (resolved.nextMatchId && resolved.winnerId) {
            const target = updatedPo.find((x) => x.id === resolved.nextMatchId);
            if (target) {
              if (resolved.nextSlot === "A") target.teamAId = resolved.winnerId;
              else target.teamBId = resolved.winnerId;
            }
          }

          if (resolved.winnerId && (resolved.teamAId === state.userTeamId || resolved.teamBId === state.userTeamId)) {
            const won = resolved.winnerId === state.userTeamId;
            userWonThisStep = won;
            nextManager.matchesCoached++;
            if (won) nextManager.matchesWon++;

            if (resolved.isFinal) {
              const pPool = LEAGUE_META[league].prizePoolK;
              const prize = won ? pPool.champion : pPool.runnerUp;
              userPrizeEarnedK += prize;
              newTransactions.push({
                id: uid(),
                step: state.step + 1,
                splitLabel,
                type: "prize",
                title: won
                  ? `Campeão da ${league} (${splitLabel})!`
                  : `Vice-Campeão da ${league} (${splitLabel})`,
                amountK: prize,
              });
              if (won) {
                nextManager.titlesWon++;
                nextManager.reputation = clampAttr(nextManager.reputation + 10, 15, 100);
                nextFanApproval = clampAttr(nextFanApproval + 14, 0, 100);
              } else {
                nextManager.reputation = clampAttr(nextManager.reputation + 4, 15, 100);
                nextFanApproval = clampAttr(nextFanApproval + 5, 0, 100);
              }
              newEvents.push({
                id: uid(),
                step: state.step + 1,
                splitLabel,
                category: "trophy",
                headline: won
                  ? `🏆 CAMPEÃO DA ${league}! (${resolved.scoreA}–${resolved.scoreB})`
                  : `🥈 Vice-campeão da ${league} (${resolved.scoreA}–${resolved.scoreB})`,
                detail: `Premiação oficial de ${formatMoneyK(prize)} depositada no caixa do clube!`,
                impactTags: [`Caixa +${formatMoneyK(prize)}`, won ? "Reputação +10" : "Reputação +4"],
              });
            }
          }
        }
        ls.playoffMatches = updatedPo;
        const fin = updatedPo.find((m) => m.isFinal);
        if (fin?.winnerId) {
          ls.stage = "completed";
          ls.championId = fin.winnerId;
          ls.runnerUpId = fin.loserId;
        }
      } else {
        ls.stage = "completed";
      }
    }

    nextLeagues[league] = ls;
  }

  // Receita de Patrocínio vs Folha Salarial na rodada (apenas quando sua liga joga)
  if (userLeagueState.stage !== "completed") {
    const incomeK = getUserSponsorIncomePerRoundK(state);
    const payrollK = getUserPayrollPerRoundK(state);
    const netK = incomeK - payrollK;
    nextCash += netK;

    newTransactions.push({
      id: uid(),
      step: state.step + 1,
      splitLabel,
      type: "income",
      title: state.activeSponsor
        ? `Patrocínio (${state.activeSponsor.brandName}) & Bilheteria`
        : `Patrocínios & Bilheteria (Rodada)`,
      amountK: incomeK,
    });
    newTransactions.push({
      id: uid(),
      step: state.step + 1,
      splitLabel,
      type: "expense",
      title: `Folha Salarial (Jogadores + Staff)`,
      amountK: -payrollK,
    });
  }

  nextCash += userPrizeEarnedK;

  // Avaliação de Meta da Diretoria / Patrocinador Master
  let nextActiveSponsor = state.activeSponsor ? { ...state.activeSponsor } : null;
  if (nextActiveSponsor && nextActiveSponsor.status === "active") {
    const uLs = nextLeagues[state.userLeague];
    const regRank = uLs.standingsIds.indexOf(state.userTeamId) + 1;
    const missedPlayoffsJustNow =
      userLeagueState.stage === "regular" && uLs.stage === "playoffs" && regRank > 4;
    const finishedPlayoffsJustNow =
      userLeagueState.stage === "playoffs" && uLs.stage === "completed";

    if (missedPlayoffsJustNow || finishedPlayoffsJustNow) {
      const isFinalist =
        uLs.championId === state.userTeamId || uLs.runnerUpId === state.userTeamId;
      const fulfilled =
        nextActiveSponsor.goalType === "regular_top6"
          ? regRank > 0 && regRank <= 6
          : nextActiveSponsor.goalType === "playoffs_top4"
            ? regRank > 0 && regRank <= 4
            : isFinalist;

      nextActiveSponsor.status = fulfilled ? "fulfilled" : "failed";
      if (fulfilled) {
        nextCash += nextActiveSponsor.rewardBonusK;
        nextManager.reputation = clampAttr(nextManager.reputation + 4, 15, 100);
        newTransactions.push({
          id: uid(),
          step: state.step + 1,
          splitLabel,
          type: "prize",
          title: `Meta Cumprida: ${nextActiveSponsor.brandName} (${nextActiveSponsor.goalLabel})`,
          amountK: nextActiveSponsor.rewardBonusK,
        });
        newEvents.push({
          id: uid(),
          step: state.step + 1,
          splitLabel,
          category: "finance",
          headline: `🎯 Meta do Patrocinador Cumprida (${nextActiveSponsor.brandName})!`,
          detail: `Objetivo "${nextActiveSponsor.goalLabel}" alcançado! Bônus de ${formatMoneyK(nextActiveSponsor.rewardBonusK)} creditado.`,
          impactTags: [`Caixa +${formatMoneyK(nextActiveSponsor.rewardBonusK)}`, "Reputação +4"],
        });
      } else {
        if (nextActiveSponsor.penaltyK > 0) {
          nextCash -= nextActiveSponsor.penaltyK;
          newTransactions.push({
            id: uid(),
            step: state.step + 1,
            splitLabel,
            type: "expense",
            title: `Multa Contratual: ${nextActiveSponsor.brandName} (Meta não atingida)`,
            amountK: -nextActiveSponsor.penaltyK,
          });
        }
        nextManager.reputation = clampAttr(nextManager.reputation - 3, 15, 100);
        newEvents.push({
          id: uid(),
          step: state.step + 1,
          splitLabel,
          category: "finance",
          headline: `⚠️ Meta do Patrocinador Não Atingida (${nextActiveSponsor.brandName})`,
          detail:
            nextActiveSponsor.penaltyK > 0
              ? `O objetivo "${nextActiveSponsor.goalLabel}" falhou. Multa contratual de ${formatMoneyK(nextActiveSponsor.penaltyK)} aplicada.`
              : `O objetivo "${nextActiveSponsor.goalLabel}" não foi alcançado e o bônus de fim de split não foi pago.`,
          impactTags:
            nextActiveSponsor.penaltyK > 0
              ? [`Caixa -${formatMoneyK(nextActiveSponsor.penaltyK)}`, "Reputação -3"]
              : ["Sem Bônus", "Reputação -3"],
        });
      }
    }
  }

  // Propostas recebidas por jogadores destaque do usuário + Transferências entre times da IA
  let nextIncomingOffers = (state.incomingOffers ?? []).filter(
    (o) => o.expiresAtStep > state.step + 1,
  );
  const incomingRes = maybeGenerateIncomingOffer({
    state: { ...state, incomingOffers: nextIncomingOffers },
    nextPlayers,
    step: state.step + 1,
    splitLabel,
  });
  if (incomingRes.offer) {
    nextIncomingOffers = [incomingRes.offer, ...nextIncomingOffers];
  }
  if (incomingRes.event) {
    newEvents.push(incomingRes.event);
  }

  let finalPlayers = nextPlayers;
  let nextWorldTransfers = [...(state.worldTransfers ?? [])];
  let nextLockedIds = state.lockedPlayerIdsInWindow ?? [];
  if ((state.step + 1) % 2 === 0) {
    const aiMarket = runAiMarketTransfers({
      state,
      teams: nextTeams,
      players: finalPlayers,
      userTeamId: state.userTeamId,
      step: state.step + 1,
      splitLabel,
      maxMoves: 2,
      windowPhase: "mid_split",
    });
    finalPlayers = aiMarket.players;
    nextLockedIds = aiMarket.lockedIds;
    nextWorldTransfers = [...aiMarket.records, ...nextWorldTransfers].slice(0, 60);
    newEvents.push(...aiMarket.events);
  }

  // Ajuste de psicólogo / fanApproval por resultado
  const psych = state.staff.find((s) => s.role === "psychologist");
  if (userWonThisStep === true) {
    nextFanApproval = clampAttr(nextFanApproval + 3, 0, 100);
    nextManager.reputation = clampAttr(nextManager.reputation + 1, 15, 100);
  } else if (userWonThisStep === false) {
    const lossFanHit = state.manager.style === "locker_room" || psych ? 1 : 2;
    nextFanApproval = clampAttr(nextFanApproval - lossFanHit, 0, 100);
    if (psych) {
      for (const p of finalPlayers) {
        if (p.teamId === state.userTeamId) p.morale = clampAttr(p.morale + 1, 10, 100);
      }
    }
  }

  // Se todas as ligas concluíram Playoffs e ainda não começou o Internacional, cria MSI ou Worlds!
  const allCompleted = ALL_LEAGUES.every((l) => nextLeagues[l].stage === "completed");
  const nextHistory = [...state.history];
  if (allCompleted && !nextInternational) {
    const userLs = nextLeagues[state.userLeague];
    if (userLs.championId) {
      const champ = nextTeamsMap.get(userLs.championId);
      const run = userLs.runnerUpId ? nextTeamsMap.get(userLs.runnerUpId) : undefined;
      if (champ) {
        nextHistory.unshift({
          id: uid(),
          step: state.step + 1,
          seasonYear: state.seasonYear,
          splitNumber: state.splitNumber,
          tournament: `${state.userLeague} ${splitLabel}`,
          championTeamId: champ.id,
          championName: champ.name,
          championTag: champ.tag,
          runnerUpName: run?.name ?? "Vice",
          userPlacement:
            userLs.championId === state.userTeamId
              ? "🏆 Campeão"
              : userLs.runnerUpId === state.userTeamId
                ? "🥈 Vice-Campeão"
                : `#${userLs.standingsIds.indexOf(state.userTeamId) + 1}`,
        } as (typeof nextHistory)[number]);
      }
    }

    // Monta Internacional (Top 1 de cada liga para MSI, ou Campeões + Vices das top ligas para Worlds)
    const intlName = state.splitNumber === 1 ? "MSI" : "Worlds";
    const qualified: string[] = [];
    for (const l of ALL_LEAGUES) {
      const ls = nextLeagues[l];
      if (ls.championId) qualified.push(ls.championId);
      if (intlName === "Worlds" && LEAGUE_META[l].intlSlots >= 2 && ls.runnerUpId) {
        qualified.push(ls.runnerUpId);
      }
    }
    const qSlice = qualified.slice(0, 8);
    // Gera chave de quartas (ou semis) para o torneio internacional
    const finalId = uid();
    const semi1 = uid();
    const semi2 = uid();
    const intlMatches: CareerMatch[] =
      qSlice.length >= 8
        ? [
            { id: uid(), round: 1, stage: "international", label: "Quartas 1", bestOf: 5, teamAId: qSlice[0], teamBId: qSlice[7], nextMatchId: semi1, nextSlot: "A" },
            { id: uid(), round: 1, stage: "international", label: "Quartas 2", bestOf: 5, teamAId: qSlice[3], teamBId: qSlice[4], nextMatchId: semi1, nextSlot: "B" },
            { id: uid(), round: 1, stage: "international", label: "Quartas 3", bestOf: 5, teamAId: qSlice[1], teamBId: qSlice[6], nextMatchId: semi2, nextSlot: "A" },
            { id: uid(), round: 1, stage: "international", label: "Quartas 4", bestOf: 5, teamAId: qSlice[2], teamBId: qSlice[5], nextMatchId: semi2, nextSlot: "B" },
            { id: semi1, round: 2, stage: "international", label: "Semifinal 1", bestOf: 5, teamAId: null, teamBId: null, nextMatchId: finalId, nextSlot: "A" },
            { id: semi2, round: 2, stage: "international", label: "Semifinal 2", bestOf: 5, teamAId: null, teamBId: null, nextMatchId: finalId, nextSlot: "B" },
            { id: finalId, round: 3, stage: "international", label: `Grande Final ${intlName}`, bestOf: 5, teamAId: null, teamBId: null, isFinal: true },
          ]
        : [
            { id: semi1, round: 1, stage: "international", label: "Semifinal 1", bestOf: 5, teamAId: qSlice[0] ?? null, teamBId: qSlice[3] ?? null, nextMatchId: finalId, nextSlot: "A" },
            { id: semi2, round: 1, stage: "international", label: "Semifinal 2", bestOf: 5, teamAId: qSlice[1] ?? null, teamBId: qSlice[2] ?? null, nextMatchId: finalId, nextSlot: "B" },
            { id: finalId, round: 2, stage: "international", label: `Grande Final ${intlName}`, bestOf: 5, teamAId: null, teamBId: null, isFinal: true },
          ];

    nextInternational = {
      name: intlName,
      active: true,
      completed: false,
      qualifiedTeamIds: qSlice,
      matches: intlMatches,
    };

    const userQual = qSlice.includes(state.userTeamId);
    newEvents.push({
      id: uid(),
      step: state.step + 1,
      splitLabel,
      category: "trophy",
      headline: userQual
        ? `🌎 Seu time se classificou para o ${intlName}!`
        : `🌎 ${intlName} começou com os campeões regionais`,
      detail: userQual
        ? "Dispute o torneio internacional para multiplicar reputação e prêmios!"
        : "Simule o torneio internacional ou avance para o próximo Split.",
      impactTags: userQual ? [`Vaga ${intlName}`] : ["Offseason próxima"],
    });
  }

  // Melhoria #1: Atualiza pressão da diretoria após a rodada do usuário
  const migratedForBoard = migrateGameplayCareerSave(state);
  const userLeagueAfter = nextLeagues[state.userLeague];
  const userLeagueIds = nextTeams
    .filter((t) => t.league === state.userLeague)
    .map((t) => t.id);
  const nextPlayersByTeam = new Map<string, CareerPlayer[]>();
  for (const p of finalPlayers) {
    if (!p.teamId) continue;
    const list = nextPlayersByTeam.get(p.teamId) ?? [];
    list.push(p);
    nextPlayersByTeam.set(p.teamId, list);
  }
  const latestStandings = computeLeagueStandings(
    userLeagueIds,
    userLeagueAfter.regularMatches,
    nextTeamsMap,
    nextPlayersByTeam,
  );
  const userRankAfter = Math.max(
    1,
    latestStandings.findIndex((s) => s.teamId === state.userTeamId) + 1,
  );
  const youthStartersNow = (nextPlayersByTeam.get(state.userTeamId) ?? []).filter(
    (p) => !p.sub && (p.age ?? 22) <= 21,
  ).length;
  const diffCtxRound = getCareerDifficultyContext(migratedForBoard);
  const boardRoundRes = evaluateRoundBoardPressure({
    board: migratedForBoard.boardState!,
    step: state.step + 1,
    splitLabel,
    wonMatch: userWonThisStep,
    currentRank: userRankAfter,
    leagueSize: userLeagueIds.length,
    cashK: nextCash,
    fanApproval: nextFanApproval,
    youthStartersCount: youthStartersNow,
    qualifiedInternational: Boolean(
      nextInternational?.qualifiedTeamIds.includes(state.userTeamId),
    ),
    enabled: diffCtxRound.boardPressureEnabled,
    pressureMultiplier: diffCtxRound.modifiers.boardPressureMultiplier,
  });
  let nextBoardState = boardRoundRes.board;
  if (boardRoundRes.headlineEvent) {
    newEvents.unshift({
      id: uid(),
      step: state.step + 1,
      splitLabel,
      category: boardRoundRes.justFired ? "staff" : "morale",
      headline: boardRoundRes.headlineEvent.headline,
      detail: boardRoundRes.headlineEvent.detail,
      impactTags: boardRoundRes.headlineEvent.impactTags,
    });
  }
  if (boardRoundRes.justFired) {
    nextManager.reputation = clampAttr(nextManager.reputation - 6, 15, 100);
    const jobOffers = generateClubJobOffers({
      candidates: buildJobOfferCandidates({ ...state, teams: nextTeams, players: finalPlayers }),
      currentTeamId: state.userTeamId,
      managerReputation: nextManager.reputation,
      wasFired: true,
      seedKey: `${state.id}_fired_${state.step + 1}`,
    });
    nextBoardState = { ...nextBoardState, jobOffers };
  }

  // Melhoria #2: Gera coletiva interativa pós-jogo com memória de declarações anteriores
  const userMatchPlayed = userMatchRef.current;
  const userTeamNameNow = nextTeamsMap.get(state.userTeamId)?.name ?? "Seu Clube";
  const userRosterNow = nextPlayersByTeam.get(state.userTeamId) ?? [];
  const nextPendingPress =
    userMatchPlayed && isFeatureEnabled(migratedForBoard.featureFlags, "interactivePress")
      ? generateInteractivePressSession({
          step: state.step + 1,
          splitLabel,
          matchId: userMatchPlayed.matchId,
          teamName: userTeamNameNow,
          opponentName: userMatchPlayed.opponentName,
          opponentTag: userMatchPlayed.opponentTag,
          wonMatch: userMatchPlayed.won,
          scoreLine: userMatchPlayed.scoreLine,
          featuredPlayerIgn: userMatchPlayed.featuredPlayerIgn,
          managerStyle: nextManager.style,
          dominantPersonality: inferDominantSquadPersonality(userRosterNow),
          pressMemory: migratedForBoard.pressMemory ?? [],
          seedKey: `${state.id}_${state.step + 1}_${userMatchPlayed.matchId}`,
        })
      : migratedForBoard.pendingPressSession ?? null;

  // Melhoria #6: Avalia disparo causal de evento de vestiário
  const userTeamAfter = nextTeamsMap.get(state.userTeamId);
  const squadLifeEnabled = isFeatureEnabled(migratedForBoard.featureFlags, "squadLifeEvents");
  const triggeredSquadEv = evaluateSquadLifeEvent({
    step: state.step + 1,
    splitLabel,
    roster: userRosterNow.map((p) => ({
      id: p.id,
      ign: p.ign,
      role: p.role,
      overall: p.overall,
      age: p.age,
      country: p.country,
      sub: p.sub,
      morale: p.morale,
      wins: p.wins,
      losses: p.losses,
      promisedRole: p.promisedRole,
      starterGuarantee: p.starterGuarantee,
      transferRequested: p.transferRequested,
      isImport: isImportInRegion(p.country, state.userLeague),
    })),
    teamCulture: userTeamAfter?.culture ?? 60,
    teamSynergy: userTeamAfter?.synergy ?? 18,
    boardPressure: nextBoardState.pressure,
    recentLosses: userWonThisStep === false ? Math.max(1, nextBoardState.splitLosses) : 0,
    existingActiveEvents: migratedForBoard.activeSquadEvents ?? [],
    seedKey: `${state.id}:sq:${state.step + 1}`,
    enabled: squadLifeEnabled,
  });
  const nextActiveSquadEvents = triggeredSquadEv
    ? [triggeredSquadEv, ...(migratedForBoard.activeSquadEvents ?? [])].slice(0, 2)
    : migratedForBoard.activeSquadEvents ?? [];
  if (triggeredSquadEv) {
    newEvents.unshift({
      id: uid(),
      step: state.step + 1,
      splitLabel,
      category: "morale",
      headline: `Vestiário: ${triggeredSquadEv.title}`,
      detail: `Causa: ${triggeredSquadEv.cause}`,
      impactTags: ["Decisão no Vestiário", triggeredSquadEv.playerIgn],
    });
  }

  return {
    ...state,
    step: state.step + 1,
    cashK: nextCash,
    lockedPlayerIdsInWindow: nextLockedIds,
    fanApproval: nextFanApproval,
    manager: nextManager,
    teams: nextTeams,
    players: finalPlayers,
    leagues: nextLeagues,
    international: nextInternational,
    activeSponsor: nextActiveSponsor,
    incomingOffers: nextIncomingOffers,
    worldTransfers: nextWorldTransfers,
    featureFlags: migratedForBoard.featureFlags,
    boardState: nextBoardState,
    pressMemory: migratedForBoard.pressMemory ?? [],
    rivalryHeatByTeam: migratedForBoard.rivalryHeatByTeam ?? {},
    sponsorMood: migratedForBoard.sponsorMood ?? 60,
    pendingPressSession: nextPendingPress,
    recentNarrativeIds: narrativeStateRef.recentIds,
    activeStorylines: migratedForBoard.activeStorylines ?? [],
    activeSquadEvents: nextActiveSquadEvents,
    resolvedSquadEvents: migratedForBoard.resolvedSquadEvents ?? [],
    transactions: [...newTransactions, ...state.transactions].slice(0, 80),
    events: [...newEvents, ...state.events].slice(0, 60),
    history: nextHistory.slice(0, 40),
  };
}

export function startNextCareerSplit(state: ManagerCareerState): ManagerCareerState {
  const nextSplitNumber: 1 | 2 = state.splitNumber === 1 ? 2 : 1;
  const nextSeasonYear = state.splitNumber === 2 ? state.seasonYear + 1 : state.seasonYear;
  const nextSplitLabel = `${nextSeasonYear} Split ${nextSplitNumber}`;

  const analyst = state.staff.find((s) => s.role === "analyst");
  const isNewYear = nextSplitNumber === 1;

  // Evolui atributos dos jogadores no fim de temporada (ou ajuste leve entre splits)
  const evolvedPlayers: CareerPlayer[] = [];
  const usedIgns = new Set(state.players.map((p) => p.ign.trim().toLowerCase()));
  const retirementEvents: ManagerCareerState["events"] = [];
  let retiredCount = 0;

  for (const team of state.teams) {
    const roster = state.players.filter((p) => p.teamId === team.id);
    const evolvedResult = isNewYear
      ? evolveRoster(roster, {
          splitLabel: nextSplitLabel,
          champion: state.leagues[team.league]?.championId === team.id,
          winRate: 0.6,
          region: team.league,
          usedIgns,
        })
      : { roster, notes: [], retired: [] };

    for (const r of evolvedResult.retired) {
      retiredCount++;
      usedIgns.add(r.player.ign.trim().toLowerCase());
      if (r.replacedByIgn) usedIgns.add(r.replacedByIgn.trim().toLowerCase());
      if (team.isUserTeam || r.finalOverall >= 78) {
        const repInfo = r.replacedByIgn
          ? r.replacementKind === "sub"
            ? ` ${r.replacedByIgn} assumiu a titularidade.`
            : ` A base promoveu ${r.replacedByIgn} (${r.player.role.toUpperCase()}).`
          : "";
        retirementEvents.push({
          id: uid(),
          step: state.step + 1,
          splitLabel: nextSplitLabel,
          category: "transfer",
          headline: `Aposentadoria: ${r.player.ign} (${r.age} anos) pendurou o mouse na ${team.name}`,
          detail: `Após carreira com OVR final ${r.finalOverall}, ${r.player.ign} encerrou sua trajetória profissional.${repInfo}`,
          impactTags: ["Aposentadoria", team.tag, `OVR ${r.finalOverall}`],
        });
      }
    }

    for (const upd of evolvedResult.roster) {
      const orig = roster.find((p) => p.id === upd.id);
      const ovr = Math.round(playerOverall(upd));
      let nextPlayer: CareerPlayer = orig
        ? {
            ...orig,
            ...upd,
            overall: ovr,
            wins: 0,
            losses: 0,
            mvps: 0,
          }
        : {
            ...upd,
            teamId: team.id,
            teamName: team.name,
            league: team.league,
            overall: ovr,
            marketValueK: computePlayerMarketValueK(ovr, upd.age, team.league),
            salaryPerRoundK: computeFairSalaryK(ovr, team.league),
            contractSplits: 3,
            morale: 80,
            wins: 0,
            losses: 0,
            mvps: 0,
          };
      // Bônus do analista de desempenho para jovens (vale igualmente para o usuário e clubes da IA com boa estrutura)
      const hasStrongAnalyst = team.isUserTeam
        ? Boolean(analyst && analyst.rating >= 75)
        : (team.culture ?? 60) >= 75;
      if (orig && hasStrongAnalyst && (nextPlayer.age ?? 21) <= 23) {
        nextPlayer = {
          ...nextPlayer,
          attrs: {
            ...nextPlayer.attrs,
            mechanics: clampPlayerAttr(nextPlayer.attrs.mechanics + 1),
            gameIq: clampPlayerAttr(nextPlayer.attrs.gameIq + 1),
          },
        };
        nextPlayer.overall = Math.round(playerOverall(nextPlayer));
      }
      nextPlayer.marketValueK = computePlayerMarketValueK(
        nextPlayer.overall,
        nextPlayer.age,
        nextPlayer.league,
      );
      evolvedPlayers.push(nextPlayer);
    }
  }

  // Preserva (e envelhece/aposenta no ano novo) Free Agents
  for (const p of state.players) {
    if (!p.teamId) {
      const nextAge = isNewYear ? (p.age ?? 22) + 1 : p.age;
      if (isNewYear && nextAge && shouldPlayerRetire(p, nextAge, { splitLabel: nextSplitLabel })) {
        retiredCount++;
        continue;
      }
      evolvedPlayers.push({
        ...p,
        age: nextAge,
        marketValueK: computePlayerMarketValueK(p.overall, nextAge, p.league),
        wins: 0,
        losses: 0,
        mvps: 0,
      });
    }
  }

  // Cobrança de promessas contratuais do elenco do usuário (papel, titularidade e bônus por título)
  const userWonTitle =
    state.leagues[state.userLeague]?.championId === state.userTeamId ||
    state.international?.championId === state.userTeamId;
  const userRosterBefore = evolvedPlayers.filter((p) => p.teamId === state.userTeamId);
  const teamHighestOvr = userRosterBefore.reduce((mx, p) => Math.max(mx, p.overall), 60);
  const promiseChecks = evaluateContractPromises({
    players: userRosterBefore.map((p) => ({
      id: p.id,
      ign: p.ign,
      ovr: p.overall,
      isSub: !!p.sub,
      morale: p.morale,
      activePromise: p.promisedRole
        ? {
            promisedRole: p.promisedRole,
            starterGuarantee: !!p.starterGuarantee,
            titleBonusK: p.titleBonusK ?? 0,
            promisedAtSplit: `${state.seasonYear} Split ${state.splitNumber}`,
            splitsRemaining: Math.max(1, p.contractSplits),
          }
        : undefined,
    })),
    teamWonTitle: userWonTitle,
    teamHighestOvr,
  });

  let promiseTitleBonusPaidTotalK = 0;
  let promiseRepDelta = 0;
  const promiseEvents: ClubEvent[] = [];
  const promiseById = new Map(promiseChecks.map((r) => [r.playerId, r]));

  for (const res of promiseChecks) {
    promiseTitleBonusPaidTotalK += res.titleBonusPaidK;
    promiseRepDelta += res.reputationDelta;
    if (res.status === "breached" || res.titleBonusPaidK > 0) {
      promiseEvents.push({
        id: uid(),
        step: state.step + 1,
        splitLabel: nextSplitLabel,
        category: "morale",
        headline: res.headline,
        detail: res.detail,
        impactTags: [
          `Moral ${res.moraleDelta >= 0 ? "+" : ""}${res.moraleDelta}`,
          ...(res.triggersTransferRequest ? ["Pedido de Saída"] : []),
          ...(res.titleBonusPaidK > 0 ? [`Bônus -${formatMoneyK(res.titleBonusPaidK)}`] : []),
        ],
      });
    }
  }

  // Aplica consequências de promessas, decreta fim de empréstimos, efetiva pré-contratos e limpa travas de janela
  const teamsByName = new Map(state.teams.map((t) => [t.name.toLowerCase(), t]));
  const updatedPostSplitPlayers: CareerPlayer[] = evolvedPlayers.map((p) => {
    const pCheck = promiseById.get(p.id);
    let nextP: CareerPlayer = {
      ...p,
      recentlyJoined: false,
      morale: pCheck ? clampAttr(p.morale + pCheck.moraleDelta, 10, 100) : p.morale,
      transferRequested: pCheck?.triggersTransferRequest ? true : p.transferRequested,
    };

    // Resolução de empréstimo ao fim do split
    if (nextP.loanInfo) {
      const rem = nextP.loanInfo.remainingSplits - 1;
      if (rem <= 0) {
        if (nextP.loanInfo.obligationToBuy && nextP.loanInfo.optionBuyFeeK) {
          nextP = { ...nextP, loanInfo: undefined, contractSplits: 2 };
        } else {
          const origin = teamsByName.get(nextP.loanInfo.fromTeamName.toLowerCase());
          if (origin) {
            nextP = {
              ...nextP,
              teamId: origin.id,
              teamName: origin.name,
              league: origin.league,
              loanInfo: undefined,
              contractSplits: Math.max(1, nextP.contractSplits),
            };
          } else {
            nextP = { ...nextP, loanInfo: undefined };
          }
        }
      } else {
        nextP = { ...nextP, loanInfo: { ...nextP.loanInfo, remainingSplits: rem } };
      }
    } else if (nextP.teamId && nextP.contractSplits > 0) {
      const remSplits = Math.max(0, nextP.contractSplits - 1);
      // Se tinha pré-contrato assinado e acabou o vínculo, transfere agora sem custo!
      if (remSplits === 0 && nextP.preContractToTeamName) {
        const dest = teamsByName.get(nextP.preContractToTeamName.toLowerCase());
        if (dest) {
          nextP = {
            ...nextP,
            teamId: dest.id,
            teamName: dest.name,
            league: dest.league,
            contractSplits: 2,
            preContractToTeamName: undefined,
            recentlyJoined: true,
          };
        }
      } else {
        nextP = { ...nextP, contractSplits: Math.max(1, remSplits) };
      }
    }

    return nextP;
  });

  // Janela de Transferências Offseason dos Times da IA pelo mundo (usando o núcleo unificado!)
  const aiOffseason = runAiMarketTransfers({
    state: { ...state, lockedPlayerIdsInWindow: [] },
    teams: state.teams,
    players: updatedPostSplitPlayers,
    userTeamId: state.userTeamId,
    step: state.step + 1,
    splitLabel: nextSplitLabel,
    maxMoves: 5,
    windowPhase: "offseason",
  });

  // Reseta calendário das ligas para o novo Split e injeta renovação anual de patrocinador
  const leagues = {} as Record<LeagueId, LeagueSeasonState>;
  for (const league of ALL_LEAGUES) {
    const lIds = state.teams.filter((t) => t.league === league).map((t) => t.id);
    const regMatches = generateDoubleRoundRobin(lIds, league === "LCK" || league === "LPL" ? 3 : 1);
    leagues[league] = {
      league,
      stage: "regular",
      currentRound: 1,
      totalRegularRounds: regMatches.reduce((mx, m) => Math.max(mx, m.round), 0),
      regularMatches: regMatches,
      playoffMatches: [],
      standingsIds: lIds,
    };
  }

  const splitGrantK = Math.round(LEAGUE_META[state.userLeague].baseCashK * 0.35);
  const migratedSplit = migrateGameplayCareerSave(state);
  const userLeaguePrev = state.leagues[state.userLeague];
  const prevStandingsIdx = userLeaguePrev?.standingsIds?.indexOf(state.userTeamId) ?? -1;
  const finalRankPrev = prevStandingsIdx >= 0 ? prevStandingsIdx + 1 : 6;
  const youthPrevCount = state.players.filter(
    (p) => p.teamId === state.userTeamId && !p.sub && (p.age ?? 22) <= 21,
  ).length;
  const diffCtxSplit = getCareerDifficultyContext(migratedSplit);
  const boardEnabledSplit = diffCtxSplit.boardPressureEnabled;
  const endSplitEval = evaluateEndOfSplitBoard({
    board: migratedSplit.boardState!,
    step: state.step + 1,
    splitLabel: `${state.seasonYear} Split ${state.splitNumber}`,
    finalRank: finalRankPrev,
    wonLeague: userLeaguePrev?.championId === state.userTeamId,
    qualifiedInternational: Boolean(
      state.international?.qualifiedTeamIds.includes(state.userTeamId),
    ),
    cashK: state.cashK,
    fanApproval: state.fanApproval,
    youthStartersCount: youthPrevCount,
    enabled: boardEnabledSplit,
    pressureMultiplier: diffCtxSplit.modifiers.boardPressureMultiplier,
  });

  const nextManager: ManagerProfile = {
    ...state.manager,
    reputation: clampAttr(
      state.manager.reputation + promiseRepDelta + endSplitEval.reputationDelta,
      15,
      100,
    ),
  };

  const nextCashAfterSplit = state.cashK + splitGrantK - promiseTitleBonusPaidTotalK;
  const userTeamNow = state.teams.find((t) => t.id === state.userTeamId);
  const youthNextCount = aiOffseason.players.filter(
    (p) => p.teamId === state.userTeamId && !p.sub && (p.age ?? 22) <= 21,
  ).length;
  const shouldGenerateOffers =
    boardEnabledSplit &&
    (endSplitEval.board.fired ||
      userLeaguePrev?.championId === state.userTeamId ||
      nextManager.reputation >= 65);
  const splitJobOffers = shouldGenerateOffers
    ? generateClubJobOffers({
        candidates: buildJobOfferCandidates({ ...state, players: aiOffseason.players }),
        currentTeamId: state.userTeamId,
        managerReputation: nextManager.reputation,
        wasFired: endSplitEval.board.fired,
        seedKey: `${state.id}_split_${nextSeasonYear}_${nextSplitNumber}_${state.step + 1}`,
      })
    : [];

  const nextSplitBoard: BoardState = endSplitEval.board.fired
    ? { ...endSplitEval.board, jobOffers: splitJobOffers }
    : {
        ...createInitialBoardState({
          teamOvr: Math.round(userTeamNow?.elo ?? 72),
          leagueSize: leagues[state.userLeague].standingsIds.length,
          leagueName: state.userLeague,
          leaguePrestige: LEAGUE_META[state.userLeague].prestige,
          managerStyle: nextManager.style,
          splitStartCashK: nextCashAfterSplit,
          youthStartersCount: youthNextCount,
          seedKey: `${state.userTeamId}_${nextSeasonYear}_${nextSplitNumber}`,
        }),
        pressure: Math.max(15, Math.min(70, Math.round(endSplitEval.board.pressure * 0.65))),
        jobOffers: splitJobOffers,
        lastEvaluationSummary: endSplitEval.summary,
        pressureHistory: endSplitEval.board.pressureHistory,
      };

  const boardSplitEvent: ClubEvent | null = boardEnabledSplit
    ? {
        id: uid(),
        step: state.step + 1,
        splitLabel: nextSplitLabel,
        category: endSplitEval.board.fired ? "staff" : "morale",
        headline: endSplitEval.board.fired
          ? "DEMISSÃO NO FIM DO SPLIT: Diretoria encerrou seu contrato"
          : `Avaliação da Diretoria: ${endSplitEval.metCount}/${endSplitEval.board.objectives.length} metas cumpridas`,
        detail: endSplitEval.summary,
        impactTags: [
          ...(endSplitEval.reputationDelta !== 0
            ? [`Reputação ${endSplitEval.reputationDelta > 0 ? "+" : ""}${endSplitEval.reputationDelta}`]
            : []),
          ...(splitJobOffers.length > 0 ? [`${splitJobOffers.length} ofertas de clubes`] : []),
        ],
      }
    : null;

  // Melhoria #5: Textos vivos na abertura de split + progressão de arcos multi-split
  const livingSplitEnabled = isFeatureEnabled(migratedSplit.featureFlags, "livingNarratives");
  let nextRecentNarrativeIds = [...(migratedSplit.recentNarrativeIds ?? [])];
  let kickoffHeadline = `Início do ${nextSplitLabel} — Escolha seu Novo Patrocinador Master!`;
  let kickoffDetail = `Cota inicial de ${formatMoneyK(splitGrantK)} liberada, ${aiOffseason.records.length} transferências da IA concluídas e 3 propostas de patrocínio na mesa.`;

  if (livingSplitEnabled) {
    const kickText = pickLivingText({
      context: "split_kickoff",
      mood: userLeaguePrev?.championId === state.userTeamId ? "dominant" : endSplitEval.board.pressure >= 55 ? "crisis" : "calm",
      recentIds: nextRecentNarrativeIds,
      vars: {
        team: userTeamNow?.name ?? "Seu Clube",
        teamTag: userTeamNow?.tag ?? "YOU",
        opponent: "Liga",
        opponentTag: state.userLeague,
        score: "0–0",
        round: 1,
        splitLabel: nextSplitLabel,
      },
      seedKey: `${state.id}:kick:${nextSeasonYear}:${nextSplitNumber}`,
    });
    kickoffHeadline = kickText.headline;
    kickoffDetail = `${kickText.detail} Cota inicial de ${formatMoneyK(splitGrantK)} e ${aiOffseason.records.length} transferências da IA concluídas.`;
    nextRecentNarrativeIds = kickText.nextRecentIds;
  }

  const storylineStep = livingSplitEnabled
    ? advanceOngoingStorylines({
        currentStorylines: migratedSplit.activeStorylines ?? [],
        splitLabel: nextSplitLabel,
        userTeamName: userTeamNow?.name ?? "Seu Clube",
        userRank: finalRankPrev,
        wonLeague: userLeaguePrev?.championId === state.userTeamId,
        roster: aiOffseason.players.filter((p) => p.teamId === state.userTeamId),
        rivalryHeatByTeam: migratedSplit.rivalryHeatByTeam ?? {},
        seedKey: `${state.id}:arc:${nextSeasonYear}:${nextSplitNumber}`,
      })
    : { storylines: migratedSplit.activeStorylines ?? [], headlineUpdates: [] };

  const storylineEvents: ClubEvent[] = storylineStep.headlineUpdates.slice(0, 3).map((line) => ({
    id: uid(),
    step: state.step + 1,
    splitLabel: nextSplitLabel,
    category: "morale",
    headline: line,
    detail: "História em andamento acompanhada pela imprensa e torcida ao longo dos splits.",
    impactTags: ["Arco Multi-Split"],
  }));

  // Melhoria #7: Gera resumo de fim de temporada e atualiza metas multi-split, conquistas e Hall da Fama
  const prevSplitLabel = `${state.seasonYear} Split ${state.splitNumber}`;
  const nextLegacyState = buildEndOfSeasonRecapAndUpdateLegacy({
    legacy: migratedSplit.legacyState!,
    splitLabel: prevSplitLabel,
    teamName: userTeamNow?.name ?? "Seu Clube",
    league: state.userLeague,
    finalRank: finalRankPrev,
    wins: migratedSplit.boardState?.splitWins ?? 0,
    losses: migratedSplit.boardState?.splitLosses ?? 0,
    wonLeague: userLeaguePrev?.championId === state.userTeamId,
    wonIntl: state.international?.championId === state.userTeamId,
    qualifiedIntl: Boolean(state.international?.qualifiedTeamIds.includes(state.userTeamId)),
    cashDeltaK: state.cashK - (migratedSplit.boardState?.splitStartCashK ?? state.cashK),
    reputationEnd: nextManager.reputation,
    totalTitles: nextManager.titlesWon,
    totalIntlTitles: nextManager.intlTitlesWon,
    totalPlayoffs: nextManager.playoffsReached,
    resolvedSquadEventsCount: (migratedSplit.resolvedSquadEvents ?? []).length,
    pressMemoryCount: (migratedSplit.pressMemory ?? []).length,
    roster: state.players
      .filter((p) => p.teamId === state.userTeamId)
      .map((p) => ({
        id: p.id,
        ign: p.ign,
        role: p.role,
        overall: p.overall,
        mvps: p.mvps,
      })),
    enabled: isFeatureEnabled(migratedSplit.featureFlags, "legacyAndSeasonRecap"),
  });

  return {
    ...state,
    seasonYear: nextSeasonYear,
    splitNumber: nextSplitNumber,
    step: state.step + 1,
    manager: nextManager,
    cashK: nextCashAfterSplit,
    wageBudgetPerRoundK: Math.max(
      getUserWageBudgetPerRoundK(state),
      Math.round(getUserPayrollPerRoundK({ ...state, players: aiOffseason.players }) * 1.15),
    ),
    lockedPlayerIdsInWindow: [],
    players: aiOffseason.players,
    staffMarket: generateStaffMarket(state.step + 1),
    leagues,
    international: null,
    sponsorOffers: generateSponsorOffers(state.userLeague, state.step + 1),
    activeSponsor: null,
    incomingOffers: [],
    featureFlags: migratedSplit.featureFlags,
    boardState: nextSplitBoard,
    recentNarrativeIds: nextRecentNarrativeIds,
    activeStorylines: storylineStep.storylines,
    legacyState: nextLegacyState,
    worldTransfers: [...aiOffseason.records, ...(state.worldTransfers ?? [])].slice(0, 60),
    transactions: [
      ...(promiseTitleBonusPaidTotalK > 0
        ? [
            {
              id: uid(),
              step: state.step + 1,
              splitLabel: nextSplitLabel,
              type: "expense" as const,
              title: "Bônus Contratuais por Título",
              amountK: -promiseTitleBonusPaidTotalK,
            },
          ]
        : []),
      {
        id: uid(),
        step: state.step + 1,
        splitLabel: nextSplitLabel,
        type: "income" as const,
        title: `Cota da Liga & Abertura (${nextSplitLabel})`,
        amountK: splitGrantK,
      },
      ...state.transactions,
    ].slice(0, 80),
    events: [
      ...(boardSplitEvent ? [boardSplitEvent] : []),
      ...storylineEvents,
      {
        id: uid(),
        step: state.step + 1,
        splitLabel: nextSplitLabel,
        category: "finance" as const,
        headline: kickoffHeadline,
        detail: kickoffDetail,
        impactTags: [`Caixa +${formatMoneyK(splitGrantK)}`, "Novos Patrocinadores"],
      },
      ...promiseEvents.slice(0, 6),
      ...retirementEvents.slice(0, 8),
      ...aiOffseason.events,
      ...state.events,
    ].slice(0, 60),
  };
}
