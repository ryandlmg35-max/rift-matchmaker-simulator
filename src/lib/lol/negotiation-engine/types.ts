/**
 * Tipos puros do motor unificado de negociações (EA SPORTS FC 26 → LoL Competitivo).
 * Compartilhado entre o Modo Simulador e o Modo Carreira de Manager via adaptadores.
 */

import type { PlayerRole } from "../types";

/** 5 papéis unificados no elenco (tradução direta dos 5 Squad Roles do FC 26). */
export type SquadRole =
  | "crucial"    // Estrela / Franchise Player
  | "important"  // Titular Absoluto
  | "rotation"   // Rotação
  | "sporadic"   // Reserva
  | "prospect";  // Promessa / Desenvolvimento

export const SQUAD_ROLE_LABEL: Record<SquadRole, string> = {
  crucial: "Estrela",
  important: "Titular",
  rotation: "Rotação",
  sporadic: "Reserva",
  prospect: "Promessa",
};

export const SQUAD_ROLE_RANK: Record<SquadRole, number> = {
  prospect: 0,
  sporadic: 1,
  rotation: 2,
  important: 3,
  crucial: 4,
};

/** 5 perfis de personalidade preservados do simulador e ampliados para os dois modos. */
export type PersonalityId =
  | "title_hunter"
  | "franchise_ego"
  | "rising_ambition"
  | "loyal_veteran"
  | "money_driven";

export interface PersonalityProfile {
  id: PersonalityId;
  label: string;
  badge: string;
  summary: string;
  priorities: string[];
  moneyWeight: number; // 0.35..0.80
}

export type ProjectPitch =
  | "worlds_title"
  | "local_dominance"
  | "youth_protagonism"
  | "high_investment";

export type ReleaseClauseTier = "none" | "low" | "standard" | "high";

export type TransferDealType = "permanent" | "loan" | "pre_contract";

export type TransferWindowPhase = "offseason" | "mid_split" | "closed";

export type NegotiationStage = "club" | "player" | "completed" | "failed";

export type NegotiationMode = "simulator" | "career";

export type SellStance = "flexible" | "firm" | "ultimatum";

export type PotentialTag =
  | "Talento Geracional"   // 91+ (FC 26: Has Potential to Be Special)
  | "Promessa Empolgante"  // 86–90 (FC 26: Exciting Prospect)
  | "Grande Potencial"     // 80–85 (FC 26: Showing Great Potential)
  | "Consolidado";         // <80 ou idade >= 23

export interface ScoutReport {
  scoutRating: number;
  estimatedOvr: number;
  ovrMin: number;
  ovrMax: number;
  ovrMargin: number;
  estimatedPotential: number;
  potentialMin: number;
  potentialMax: number;
  potentialMargin: number;
  potentialTag: PotentialTag;
  askingRangeK: { min: number; max: number };
  expectedSalaryRangeK: { min: number; max: number };
  accuracyLabel: "Exato" | "Confiável" | "Aproximado" | "Neblina";
}

export interface ContractPromise {
  promisedRole: SquadRole;
  starterGuarantee: boolean;
  titleBonusK: number;
  promisedAtSplit: string;
  splitsRemaining: number;
  fulfilled?: boolean;
  breached?: boolean;
}

export interface LoanTerms {
  /** Duração em splits (padrão 1 = até o fim do split). */
  durationSplits: number;
  /** Taxa paga pelo empréstimo ao clube de origem ($k). */
  loanFeeK: number;
  /** Percentual do salário assumido pelo clube destino (50..100). */
  wageSplitPct: number;
  /** Opção de compra futura ($k); undefined = empréstimo seco. */
  optionBuyFeeK?: number;
  /** Se true, obrigação de compra ao fim do split. */
  obligationToBuy?: boolean;
}

export interface SwapCandidate {
  id: string;
  ign: string;
  role: PlayerRole;
  country?: string;
  age: number;
  ovr: number;
  potential: number;
  contractSplits: number;
  marketValueK: number;
  isImportForSeller: boolean;
  /** Se o jogador ofertado aceita se mudar para o clube vendedor. */
  willingToJoinSeller: boolean;
}

/** Modelo normalizado de jogador consumido pelo núcleo puro. */
export interface NegotiationPlayer {
  id: string;
  ign: string;
  real?: string;
  role: PlayerRole;
  country?: string;
  age: number;
  ovr: number;
  potential: number;
  clutch: number;
  mentality: number;
  isSub: boolean;
  contractSplits: number; // 0 = livre, 1..4 = sob contrato
  currentSalaryK: number;
  morale: number; // 0..100
  /** Cláusula de rescisão pública no contrato atual ($k); undefined = sem cláusula pública. */
  releaseClauseK?: number;
  /** Marcado como intransferível / "não está à venda". */
  untransferable?: boolean;
  /** Marcado como listado para transferência (desconto no asking price). */
  transferListed?: boolean;
  /** Contratado/renovado recentemente (< 1 split) — trava FC 26 Recently Joined. */
  recentlyJoined?: boolean;
  /** Ídolo / One-Club Player. */
  oneClubPlayer?: boolean;
  /** Jogador pediu oficialmente para sair. */
  transferRequested?: boolean;
  /** Se o jogador já foi transferido nesta janela (trava absoluta). */
  lockedInWindow?: boolean;
  /** Step até o qual há cooldown de recusa (Carreira). */
  cooldownUntilStep?: number;
  /** Promessa ativa no contrato atual (para cobrar em virada de split). */
  activePromise?: ContractPromise;
}

/** Modelo normalizado de clube (comprador ou vendedor). */
export interface NegotiationClub {
  id: string;
  name: string;
  tag: string;
  region: string;
  leaguePrestige: number; // 0..100
  strength: number; // 0..100+
  avgStarterOvr: number;
  culture: number; // 0..100
  synergy: number; // 0..50
  titles: number;
  isSerieB: boolean;
  goldenRoadCount?: number;
  /** Orçamento de transferências disponível à vista ($k). */
  transferBudgetK: number;
  /** Teto total de folha salarial (por split no Simulador, por rodada na Carreira). */
  wageBudgetCapK: number;
  /** Folha salarial comprometida atual ($k). */
  currentPayrollK: number;
  /** Quantos imports titulares o clube possui hoje. */
  currentImports: number;
  /** Limite efetivo de imports na liga (getEffectiveImportCap). */
  importCap: number;
  /** OVR do titular atual na posição alvo (0 se vaga vazia). */
  currentRoleStarterOvr: number;
  /** Se o titular atual na posição alvo é import (substituir import por import não aumenta contagem). */
  currentRoleStarterIsImport: boolean;
  /** Quantos jogadores o clube vendedor tem na mesma posição (profundidade). */
  depthInTargetRole?: number;
  /** Se o clube está sob embargo da Riot Global. */
  underTransferBan?: boolean;
  /** Multiplicador de taxa de luxo da Riot Global (>= 1). */
  riotTaxMultiplier?: number;
  /** Nível de hostilidade do vendedor com o comprador (0..3). */
  hostilityLevel?: number;
  /** Rival direto / clássico histórico (modo estrito). */
  isDirectRival?: boolean;
  /** Nota do olheiro chefe do comprador (0 = sem olheiro, 55..97). */
  scoutRating?: number;
  /** Reputação do manager (15..100). */
  managerReputation?: number;
  /** Estilo de manager (ex.: "scout" dá bônus de convencimento). */
  managerStyleBonus?: number;
  /** Posição na tabela atual (1..N) e total de times. */
  leagueRank?: number;
  leagueSize?: number;
  /** Se o comprador é controlado pelo usuário ou IA (mesmas regras!). */
  isAi?: boolean;
}

export interface WindowContext {
  phase: TransferWindowPhase;
  /** Pressão do prazo final (0 = início da janela, 1 = Deadline Day). */
  deadlineUrgency: number;
  /** Step / turno atual (usado para cooldown). */
  currentStep: number;
  /** Identificador do split atual (ex.: "2026 Split 1"). */
  splitLabel: string;
  /** Modo estrito (FC 26 Strict) ativa travas de rivalidade / recém-chegado. */
  strictMode?: boolean;
}

/** Motivo ponderado (compatível com o formato `reasons` do NegotiationModal). */
export interface NegotiationReason {
  label: string;
  impact: "positive" | "neutral" | "negative";
  points: number;
  detail: string;
  isHardBlocker?: boolean;
}

export interface ClubOfferInput {
  dealType: TransferDealType;
  feeK: number;
  sellOnPct: 0 | 10 | 15 | 20;
  clubTitleBonusK: number;
  loan?: LoanTerms;
  swapPlayer?: SwapCandidate | null;
  /** Acionar explicitamente a cláusula de rescisão pública do jogador. */
  triggerReleaseClause?: boolean;
}

export interface PlayerOfferInput {
  salaryK: number;
  signingBonusK: number;
  splits: 1 | 2 | 3 | 4;
  promisedRole: SquadRole;
  projectPitch: ProjectPitch;
  starterGuarantee: boolean;
  titleBonusK: number;
  agentFeePct: number; // 5..15
  releaseClauseTier: ReleaseClauseTier;
}

export interface NegotiationPatience {
  club: number;   // 0..100
  player: number; // 0..100
  agent: number;  // 0..100
}

export interface NegotiationTranscriptEntry {
  id: string;
  round: number;
  stage: "club" | "player" | "system";
  actor: "user" | "club" | "player" | "agent" | "system";
  speakerName: string;
  mood?: string;
  text: string;
  meta?: string;
}

export interface ClubCounterOffer {
  dealType: TransferDealType;
  feeK: number;
  sellOnPct: 0 | 10 | 15 | 20;
  clubTitleBonusK: number;
  loan?: LoanTerms;
}

export interface PlayerCounterOffer {
  salaryK: number;
  signingBonusK: number;
  splits: 1 | 2 | 3 | 4;
  promisedRole: SquadRole;
  starterGuarantee: boolean;
  titleBonusK: number;
  agentFeePct: number;
  releaseClauseTier: ReleaseClauseTier;
}

export interface NegotiationEvaluation {
  stage: "club" | "player";
  decision: "accept" | "counter" | "reject" | "walkout";
  hardBlocked: boolean;
  speaker: string;
  mood: string;
  headline: string;
  quote: string;
  primaryReason: string;
  suggestion: string;
  score: number; // 0..100
  reasons: NegotiationReason[];
  clubCounter?: ClubCounterOffer;
  playerCounter?: PlayerCounterOffer;
  /** Se o clube aceitou por obrigação de cláusula de rescisão. */
  releaseClauseTriggered?: boolean;
}

export interface NegotiationSession {
  id: string;
  mode: NegotiationMode;
  seed: number;
  rngState: number;
  stage: NegotiationStage;
  dealType: TransferDealType;
  isFreeAgent: boolean;
  isPreContract: boolean;
  round: number;
  maxRoundsPerStage: number;
  clubRound: number;
  playerRound: number;
  patience: NegotiationPatience;
  player: NegotiationPlayer;
  buyer: NegotiationClub;
  seller: NegotiationClub | null;
  window: WindowContext;
  profile: PersonalityProfile;
  scoutReport: ScoutReport;
  /** Valores justos internos calculados uma única vez no início da sessão. */
  fairMarketValueK: number;
  askingPriceK: number;
  fairSalaryK: number;
  expectedRole: SquadRole;
  /** Condições acordadas com o clube vendedor (preenchido ao passar da Mesa 1). */
  agreedClubTerms?: {
    dealType: TransferDealType;
    feeK: number;
    sellOnPct: 0 | 10 | 15 | 20;
    clubTitleBonusK: number;
    loan?: LoanTerms;
    swapPlayer?: SwapCandidate | null;
    viaReleaseClause: boolean;
  };
  /** Condições finais acordadas com o jogador (preenchido ao fechar). */
  agreedPlayerTerms?: PlayerOfferInput & {
    agentFeeK: number;
    playerReleaseClauseK?: number;
    promise: ContractPromise;
  };
  /** Última avaliação recebida. */
  lastEvaluation?: NegotiationEvaluation;
  /** Se a negociação falhou, quantos steps de cooldown aplicar. */
  cooldownUntilStep?: number;
  /** Histórico completo de falas da mesa. */
  transcript: NegotiationTranscriptEntry[];
}

/** Para a mesa de VENDA (usuário vendendo um atleta ou respondendo proposta recebida). */
export interface SellSessionInput {
  mode: NegotiationMode;
  seed: number | string;
  player: NegotiationPlayer;
  seller: NegotiationClub;
  buyer: NegotiationClub;
  initialOfferK: number;
  urgency: "alta" | "media" | "baixa";
  window: WindowContext;
}

export interface SellCounterInput {
  askingPriceK: number;
  sellOnPct: 0 | 10 | 15 | 20;
  performanceBonusK: number;
  stance: SellStance;
  dealType?: "permanent" | "loan";
  loanOptionFeeK?: number;
}

export interface SellRoundResult {
  decision: "accept" | "counter" | "walkout";
  mood: string;
  quote: string;
  primaryReason: string;
  suggestion: string;
  reasons: NegotiationReason[];
  nextPatience: number;
  nextOfferK: number;
  buyerMaxAffordableK: number;
}

/** Disputa multi-clube (Concorrência na janela). */
export interface CompetingBid {
  club: NegotiationClub;
  clubOffer: ClubOfferInput;
  playerOffer: PlayerOfferInput;
}

export interface CompetingBidOutcome {
  winnerClubId: string | null;
  winnerClubName: string | null;
  winningScore: number;
  winningOffer?: CompetingBid;
  winningSummary: string;
  rankedBids: Array<{
    clubId: string;
    clubName: string;
    clubTag: string;
    region: string;
    acceptedByClub: boolean;
    acceptedByPlayer: boolean;
    score: number;
    salaryK: number;
    feeK: number;
    promisedRole: SquadRole;
    summary: string;
    rejectionReason?: string;
  }>;
}

/** Avaliação de cumprimento de promessas contratuais na virada de split. */
export interface PromiseEvaluationResult {
  playerId: string;
  playerIgn: string;
  status: "fulfilled" | "warning" | "breached";
  moraleDelta: number;
  reputationDelta: number;
  triggersTransferRequest: boolean;
  titleBonusPaidK: number;
  headline: string;
  detail: string;
}
