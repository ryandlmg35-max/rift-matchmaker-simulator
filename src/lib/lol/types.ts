export type BestOf = 1 | 3 | 5;
export type PhaseKind = "groups" | "swiss" | "bracket";
export type GameId = "lol" | "cs2";
/** Nível de prestígio internacional (afeta a pontuação de carreira). */
export type InternationalLevel = "none" | "minor" | "major";

export type PlayerRole = "top" | "jungle" | "mid" | "adc" | "support";

/** Atributos de um jogador (0–100). */
export interface PlayerAttrs {
  /** Mecânica crua (laning, micro, execução rápida). Cai com a idade. */
  mechanics: number;
  /** Game IQ: macro, liderança, leitura de mapa. Cresce com a idade e experiência. */
  gameIq: number;
  /** Clutch: frieza em finais e jogos de eliminação. */
  clutch: number;
  /** Consistência: regularidade de jogo para jogo, reduz oscilações e eliminações para azarões. */
  consistency?: number;
  /** Agressividade: busca de lutas e iniciativa proativa early game. */
  aggression?: number;
  /** Adaptabilidade: capacidade de ler o adversário e virar séries BO3/BO5. */
  adaptability?: number;
  /** Experiência Internacional: bagagem contra outras regiões (evita a "pipocada" no palco mundial). */
  intlExperience?: number;
  /** Fortaleza Mental: resistência à pressão, público contra e desvantagem no placar. */
  mentality?: number;
}

/** Jogador do elenco — real (scrape do Leaguepedia) ou criado à mão. */
export interface Player {
  id: string;
  ign: string;
  role: PlayerRole;
  /** Sigla do país (ex: BR, KR). */
  country?: string;
  /** Idade atual (envelhece a cada split novo). */
  age?: number;
  attrs: PlayerAttrs;
  /** Sub (não entra na força do elenco enquanto há titular na função). */
  sub?: boolean;
  /** Splits restantes no contrato atual (0 = fim de contrato / sem multa). */
  contractSplits?: number;
  /** Criado manualmente pelo usuário (não vem do banco real). */
  custom?: boolean;
  /** Nome civil (quando o scrape trouxe). */
  real?: string;
  /** Potencial de evolução (teto de crescimento do jogador). */
  pot?: number;
  /** Histórico permanente de clubes pelos quais o jogador já passou (nunca se perde ao podar transferHistory). */
  teamHistory?: string[];
  /** Salário negociado em $k por split (se definido pelo usuário). */
  salary?: number;
  /** Cláusula de rescisão pública negociada ($k); pagar integralmente obriga liberação pelo clube. */
  releaseClauseK?: number;
  /** Marcado como intransferível / "não está à venda". */
  untransferable?: boolean;
  /** Listado para transferência pelo clube atual (desconto no valor pedido). */
  transferListed?: boolean;
  /** Contratado/renovado recentemente neste split (trava FC 26 Recently Joined). */
  recentlyJoined?: boolean;
  /** Ídolo histórico de um único clube. */
  oneClubPlayer?: boolean;
  /** Jogador solicitou oficialmente transferência (ex.: após promessa quebrada). */
  transferRequested?: boolean;
  /** Moral individual (0–100, padrão 75). */
  morale?: number;
  /** Papel prometido no contrato atual ("crucial" | "important" | "rotation" | "sporadic" | "prospect"). */
  promisedRole?: "crucial" | "important" | "rotation" | "sporadic" | "prospect";
  /** Garantia contratual de titularidade. */
  starterGuarantee?: boolean;
  /** Bônus por título prometido em contrato ($k). */
  titleBonusK?: number;
  /** Cláusula de revenda devida ao clube anterior (% sobre futura venda). */
  sellOnPct?: number;
  /** Nome do clube anterior beneficiário da cláusula de revenda. */
  sellOnClubName?: string;
  /** Dados de empréstimo ativo até o fim do split (se o jogador estiver emprestado). */
  loanInfo?: {
    fromTeamName: string;
    remainingSplits: number;
    wageSplitPct: number;
    optionBuyFeeK?: number;
    obligationToBuy?: boolean;
  };
  /** Pré-contrato assinado para transferência gratuita na próxima janela. */
  preContractToTeamName?: string;
  /** Splits evoluídos no projeto Academy oculto do clube antes de subir ao time principal. */
  academySplits?: number;
  /** Tier oculto de talento formado no Academy (normal, joia ou prodígio geracional). */
  academyTier?: "standard" | "gem" | "prodigy";
  /** Nome do clube cujo projeto Academy formou o jogador. */
  academyClubName?: string;
}

export type CoachStyleId =
  | "macro_master"
  | "draft_genius"
  | "talent_developer"
  | "clutch_motivator"
  | "aggressive_tempo";

/** Técnico principal (Head Coach) com o mesmo peso competitivo de um jogador titular. */
export interface HeadCoach {
  id: string;
  name: string;
  country?: string;
  age: number;
  style: CoachStyleId;
  attrs: {
    /** Draft & Leitura de Meta (vantagem de draft e adaptação em séries BO3/BO5). */
    draft: number;
    /** Macro & Estratégia (decisões de objetivos, rotação e controle de mapa). */
    macro: number;
    /** Desenvolvimento de Elenco (acelera evolução dos jogadores e do Academy oculto). */
    development: number;
    /** Liderança & Mentalidade (clutch, anti-tilt, cultura e sinergia do vestiário). */
    leadership: number;
  };
  titles?: number;
  wins?: number;
  losses?: number;
  contractSplits?: number;
  salary?: number;
  teamHistory?: string[];
  real?: boolean;
}

export interface Team {
  id: string;
  game?: GameId;
  name: string;
  tag: string;
  region?: string;
  logo?: string;
  color?: string;
  /** Escalação textual (dados antigos / busca com IA). Legado — ver `roster`. */
  players?: string[];
  /**
   * Elenco estruturado (fonte de verdade do sistema de evolução).
   * Preenchido pelo banco real (real-rosters.ts) ou editado à mão.
   */
  roster?: Player[];
  /** Preserve manual edits, including intentionally empty rosters, during hydration. */
  manualRoster?: boolean;
  /** Sinergia (0–50): splits jogados juntos com ESTE elenco. Zera ao remontar. */
  synergy?: number;
  /** Cultura/vestiário (0–100, neutro = 50). Sobe com títulos, cai com crises. */
  culture?: number;
  coach?: string;
  /** Técnico principal estruturado (tão decisivo quanto um jogador titular em campo e evolução). */
  headCoach?: HeadCoach;
  /** Orçamento / teto financeiro anual da equipe em K dólares (ex: 1200 = $1.2M). */
  budget?: number;
  /** Teto separado de folha salarial por split em K dólares (bolso distinto do caixa de transferências). */
  wageBudgetCapK?: number;
  /** Receita mensal fixa em milhões (Série A: 200M · Paraquedas de queda na Série B: 15M · Série B comum: 0) */
  monthlyRevenueM?: number;
  /** True quando o clube caiu da Série A e recebe o paraquedas de 15M/mês na Série B */
  parachuteActive?: boolean;
  /** True quando o clube é Equipe Parceira no formato de Conferências (recebe 200M/ano e tem vaga protegida). */
  isPartner?: boolean;
  /** Índice do histórico de splits em que o clube entrou via pedido no CBLOL (garante 4 splits reais de estabilização só para novatos). */
  joinedAtSplitCount?: number;
  /** Projeto Academy oculto do clube (5 jovens nativos em desenvolvimento contínuo para substituir lendas). */
  academyRoster?: Player[];
  /** Time convidado jogando temporariamente em outra liga apenas para manter atividade (ex.: times BR na LCS). */
  guestInLeague?: boolean;
  /** Código de país/região de origem do time convidado (ex.: "BR"). */
  originRegion?: string;
}

export interface TransferNews {
  id: string;
  headline: string;
  fromTeam?: string;
  toTeam: string;
  playerIgn: string;
  /** Nome do jogador (alias de exibição usado em saves antigos). */
  playerName?: string;
  role: PlayerRole;
  kind: "signing" | "release" | "trade" | "promotion" | "retirement" | "loan" | "pre_contract";
  value?: number;
  date?: string;
  /** Clubes rivais que disputaram o mesmo alvo na janela (concorrência). */
  competingClubs?: string[];
  /** Motivo principal pelo qual o jogador escolheu o clube vencedor. */
  decisionSummary?: string;
}

export interface MatchMvp {
  playerId?: string;
  playerName: string;
  role: PlayerRole;
  teamId: string;
  teamTag?: string;
  kda: string;
  rating: number; // ex: 9.6
  champion?: string;
  highlight?: string;
}

export interface Match {
  id: string;
  teamAId: string | null;
  teamBId: string | null;
  winnerId: string | null;
  scoreA?: number;
  scoreB?: number;
  bestOf: BestOf;
  round?: number;
  slot?: number;
  nextMatchId?: string | null;
  loserNextMatchId?: string | null;
  bracketSide?: "upper" | "lower" | "grand" | "reset";
  groupId?: string;
  roundName?: string;
  /** Destaque / MVP eleito para o confronto */
  mvp?: MatchMvp;
  /** Confronto sem adversário possível (bye) — o time passa direto e o card fica oculto. */
  bye?: boolean;
  /** Faixa de vitórias-derrotas no Suíço (ex.: "2-1"). */
  swissBucket?: string;
  /**
   * Slot RESERVADO: vazio de propósito, esperando o classificado do play-in
   * internacional. Não é bye (só se resolve quando o classificado entra) e
   * trava a conclusão da fase enquanto estiver pendente.
   */
  pendingA?: boolean;
  pendingB?: boolean;
  /** Efeito de momentum aplicado por este resultado (revertido se limpar o placar). */
  formEffect?: {
    /** Variação aplicada à forma do time A. */
    a: number;
    /** Variação aplicada à forma do time B. */
    b: number;
    /** Vencedor registrado na hora do efeito. */
    winnerId: string;
    /** Ids dos eventos narrativos gerados (removidos do log se limpar). */
    eventIds?: string[];
    /**
     * Evolução de jogadores aplicada por este resultado (removida se limpar
     * o placar). playerId → delta aplicado em cada atributo.
     */
    playerDeltas?: Record<string, Partial<PlayerAttrs>>;
  };
}

export interface Group {
  id: string;
  name: string;
  teamIds: string[];
}

export interface GroupsConfig {
  kind: "groups";
  groupCount: number;
  doubleRoundRobin: boolean;
  bestOf: BestOf;
  qualifiersPerGroup: number;
  /** "round-robin" (default) ou "gsl" (mini chave dupla por grupo, 4 times). */
  format?: "round-robin" | "gsl";
}

export interface SwissConfig {
  kind: "swiss";
  winsToAdvance: number;
  lossesToEliminate: number;
  defaultBestOf: BestOf;
}

export interface CustomRoundSpec {
  id: string;
  name: string;
  /** Quantidade de confrontos nesta rodada. */
  matches: number;
  bestOf: BestOf;
}

export interface CustomBracketSpec {
  upper: CustomRoundSpec[];
  lower: CustomRoundSpec[];
  grandFinal: boolean;
  grandFinalBestOf: BestOf;
  bracketReset: boolean;
}

export interface PlayoffsConfig {
  kind: "bracket";
  slots: number;
  type: "single" | "double";
  defaultBestOf: BestOf;
  finalBestOf: BestOf;
  bracketReset: boolean;
  /** Em eliminação dupla, omite a Grande Final (vencedores da Upper e Lower classificam direto). */
  noGrandFinal?: boolean;
  /** "auto" (padrão) gera a chave sozinho; "custom" usa `custom`. */
  mode?: "auto" | "custom";
  custom?: CustomBracketSpec;
}

export type PhaseConfig = GroupsConfig | SwissConfig | PlayoffsConfig;

export interface Phase {
  id: string;
  name: string;
  kind: PhaseKind;
  config: PhaseConfig;
  groups?: Group[];
  matches: Match[];
  /**
   * Fase dispensada (play-in internacional sem inscritos): conta como
   * concluída e não trava o avanço da fase principal.
   */
  skipped?: boolean;
  /**
   * Play-in internacional (Worlds/MSI). Partidas aqui NÃO valem pontos,
   * ELO nem histórico no Hall da Fama — só classificam para o evento principal.
   */
  internationalPlayIn?: boolean;
  /** Ordem dos times que já foram semeados nesta fase. */
  seededTeamIds?: string[];
  /** Times pré-classificados que devem permanecer ao atualizar os classificados da fase anterior. */
  directTeamIds?: string[];
  /** Quantos times sobrevivem desta fase para a próxima (play-in entrega 4). */
  advanceCount?: number;
  banner?: string;
}

export interface ChampionHistoryEntry {
  /** Identificador único desta entrada */
  id: string;
  /** Nome do time campeão */
  teamName: string;
  /** Tag do time campeão */
  teamTag: string;
  /** Logo do time campeão no momento do título */
  teamLogo?: string;
  /** Descrição do split/temporada (ex: "2026 Split 1") */
  splitLabel: string;
  /** Timestamp de quando foi registrado */
  savedAt: string;
}

/** Self-contained 2nd division (Série B) — completely independent from Série A */
export interface SerieB {
  teams: Team[];
  phases: Phase[];
  history?: ChampionHistoryEntry[];
}

/**
 * Play-in de promoção/rebaixamento entre as séries: 2 confrontos
 * (últimos da Série A × finalistas da Série B). Os vencedores garantem vaga
 * na Série A do próximo split; os perdedores, na Série B.
 */
export interface PromotionSeries {
  matches: Match[];
  /** "direct" = 3 sobem direto / 3 descem direto; "gsl" / "swiss" = legados */
  format?: "direct" | "gsl" | "swiss";
  swissConfig?: SwissConfig;
  /** Times da Série B que subiram direto */
  directPromotedIds?: string[];
  /** Times da Série A que caíram direto */
  directRelegatedIds?: string[];
  /** @deprecated legado de 1 vaga direta */
  directPromotedId?: string;
  /** @deprecated legado de 1 vaga direta */
  directRelegatedId?: string;
}

export interface FranchiseVoteRecord {
  teamId: string;
  teamName: string;
  teamTag: string;
  vote: "approve" | "reject";
  reason: string;
}

export interface FranchiseMeritRecord {
  teamName: string;
  teamTag: string;
  /** Quantos splits o time FIXO ficou fora dos playoffs */
  fixedMissedPlayoffs: number;
  /** Quantos splits o time CONVIDADO (Tier 2) pegou playoffs */
  guestMadePlayoffs: number;
  /** Quantos splits o time CONVIDADO chegou à Grande Final */
  guestFinals: number;
}

export interface FranchisePressureState {
  /** Nível de pressão dos times Tier 2 / comunidade por justiça (0 a 100) */
  level: number;
  /** Leitura política atual da liga gerada pela IA (1 frase direta) */
  statusNote?: string;
  /** Acúmulo de mérito por nome normalizado do clube */
  records: Record<string, FranchiseMeritRecord>;
  /** Chaves de splits já contabilizados (evita duplicação) */
  countedSplits: string[];
  /** Pedido formal com objetivo claro quando a pressão atinge nível crítico */
  activeChallenge?: {
    objective?: "swap_franchise_slot" | "expand_fixed_slots" | "review_playin";
    headline?: string;
    challengerTeamName: string;
    challengerTeamTag: string;
    underperformingFixedName: string;
    underperformingFixedTag: string;
    reason: string;
    createdAt: string;
  };
}

export interface FranchiseGovernance {
  /** Se o sistema de vagas fixas (Franquias) está ativo na liga */
  enabled: boolean;
  /** Quantidade de vagas fixas protegidas contra rebaixamento (8 a 10) */
  fixedSlotCount: number;
  /** IDs dos clubes com vaga fixa (não caem) */
  fixedTeamIds: string[];
  /** Nomes normalizados dos clubes com vaga fixa (resiliência entre splits) */
  fixedTeamNames: string[];
  /** Sistema de pressão por mérito/justiça entre times Tier 2 e Fixos */
  pressure?: FranchisePressureState;
  /** Registro da última votação do Conselho de Clubes */
  lastVote?: {
    proposalLabel: string;
    approved: boolean;
    approveCount: number;
    rejectCount: number;
    votes: FranchiseVoteRecord[];
    votedAt: string;
  };
}

/** Estado de momentum/forma de um time na temporada. */
export interface MomentumState {
  /** Forma atual (0–100; neutra = 50). */
  form: number;
  /** Sequência atual: >0 vitórias seguidas, <0 derrotas seguidas. */
  streak: number;
  /** Humor visual do time. */
  mood?: "hot" | "cold" | "tilted" | "rising";
  /** Última variação de forma sofrida (define "rising"/"tilted"). */
  lastDelta?: number;
}

/** Evento narrativo do sistema de momentum (log separado). */
export interface MomentumEvent {
  id: string;
  /** Momento do evento (ISO). */
  at: string;
  /** Série onde aconteceu ("play-in" para o mata-mata de promoção). */
  division: 1 | 2 | "play-in";
  teamId: string;
  title: string;
  detail: string;
  /** Variação de forma aplicada pelo evento. */
  delta: number;
}

/** Registro de carreira de um time no ranking mundial permanente. */
export interface CareerTeam {
  name: string;
  tag?: string;
  logo?: string;
  region?: string;
  points: number;
  wins: number;
  losses: number;
  played: number;
  titles: number;
  /** Rating ELO do time (0–100, começa em 50). É o "nível real" — persiste. */
  rating?: number;
  matchesWon?: number;
  matchesLost?: number;
  /** Total de vezes que o clube subiu da Série B para a Série A */
  promotions?: number;
  /** Total de vezes que o clube caiu da Série A para a Série B */
  relegations?: number;
}

/** Evento permanente de acesso (subiu) ou rebaixamento (caiu) entre divisões. */
export interface PromotionRecord {
  /** Chave idempotente para evitar duplicação no mesmo split */
  id: string;
  game: GameId;
  champName: string;
  splitLabel: string;
  teamName: string;
  teamTag?: string;
  kind: "promoted" | "relegated";
  at: string;
}

/** Título de campeonato creditado na carreira (alimento do pódio). */
export interface CareerTitle {
  champName: string;
  label: string;
  teamName: string;
  teamTag?: string;
  teamLogo?: string;
  at: string;
  /** Jogo de origem — títulos legados (sem o campo) assumem "lol". */
  game?: GameId;
  /** Pontos realmente creditados (com multiplicador) — usa na normalização. */
  points?: number;
}

export interface IntlRegionPerf {
  wins: number;
  losses: number;
  played: number;
  /** Pontos de coeficiente obtidos nesta edição internacional. */
  coefPoints: number;
  /** Melhor estágio atingido por um time da região nesta edição. */
  bestStage: "groups" | "playoffs" | "runnerup" | "champion";
}

export interface IntlEditionRecord {
  editionKey: string;
  champName: string;
  season: string;
  level: "major" | "minor";
  at: string;
  regionScores: Record<string, IntlRegionPerf>;
  championRegion?: string;
  runnerUpRegion?: string;
}

/** Registro permanente de desempenho INTERNACIONAL de um jogador (base do ranking GOAT). */
export interface CareerIntlPlayer {
  ign: string;
  real?: string;
  country?: string;
  role: PlayerRole;
  teamName: string;
  teamTag?: string;
  worldsTitles: number;
  msiTitles: number;
  minorIntlTitles: number;
  majorFinals: number;
  intlPlayoffs: number;
  intlMvps: number;
  intlPlayoffMvps: number;
  years: string[];
  peakOverall?: number;
  retired?: boolean;
}

export interface ClubOffer {
  id: string;
  fromTeamName: string;
  fromTeamTag?: string;
  fromRegion?: string;
  playerIgn: string;
  playerRole: PlayerRole;
  amount: number;
  createdAt: string;
  isBiggerClub?: boolean;
}

export interface ClubAlert {
  id: string;
  kind: "unhappy_bench" | "unhappy_results" | "rejected_offer" | "sponsor" | "prize" | "rival_raid";
  playerIgn?: string;
  title: string;
  message: string;
  createdAt: string;
}

export interface ClubHostilityEntry {
  teamName: string;
  /** 1 = Irritado (+60% multa), 2 = Em Guerra (+150% multa + contra-ataque), 3+ = Embargo / Inimigo Mortal (+250% multa) */
  level: number;
  raidedPlayers: string[];
  lastStatement?: string;
  updatedAt: string;
}

export interface ControlledClubState {
  game: GameId;
  teamName: string;
  /** Caixa real do clube em K dólares (orçamento de transferências). */
  cash: number;
  /** Teto separado de folha salarial por split em K dólares (opcional em saves antigos). */
  wageBudgetCapK?: number;
  /** Cooldown por jogador após encerramento de negociação (ign normalizado -> timestamp/rodada de desbloqueio). */
  negotiationCooldowns?: Record<string, number>;
  sponsorName: string;
  sponsorPerSplit: number;
  offers: ClubOffer[];
  alerts: ClubAlert[];
  ledgerLog?: { id: string; label: string; delta: number; at: string }[];
  claimedRewards?: Record<string, true>;
  /** Clubes rivais furiosos por assédio / compra de jogadores (chave = nome minúsculo) */
  hostility?: Record<string, ClubHostilityEntry>;
}

/**
 * RANKING DE CARREIRA (permanente): créditos de pontos/títulos por time,
 * por jogo. Uma vez creditado, NUNCA é recalculado — resetar campeonatos,
 * remover times ou criar novas edições não mexe no que já foi ganho.
 */
export interface RiotDecree {
  id: string;
  title: string;
  statement: string;
  actionType:
    | "set_import_cap"
    | "fine_club"
    | "points_deduction"
    | "transfer_ban"
    | "lift_transfer_ban"
    | "emergency_roster_exemption"
    | "repeal_sanction"
    | "suspend_star"
    | "meta_patch"
    | "luxury_tax"
    | "status_quo";
  summaryEffect: string;
  targetClubName?: string;
  targetPlayerIgn?: string;
  importCap?: number | null;
  fineK?: number;
  refundK?: number;
  pointsDeducted?: number;
  metaMode?: "normal" | "fearless" | "chaotic";
  taxMultiplier?: number;
  createdAt: string;
}

export interface RiotGlobalState {
  /** null = imports liberados; número (ex: 2 ou 3) = limite oficial decretado pela Riot */
  importCap: number | null;
  /** Modo de meta/patch vigente decretado pela Riot */
  metaMode: "normal" | "fearless" | "chaotic";
  /** Multiplicador de taxa/multas de mercado (1 = normal, >1 = taxa de luxo) */
  taxMultiplier: number;
  /** Clubes atualmente sob embargo de transferências (chave normalizada -> motivo) */
  bannedClubs?: Record<string, string>;
  /** Clubes banidos com licença emergencial ativa para contratar até completar 5 titulares */
  emergencyExemptions?: Record<string, string>;
  /** Histórico de comunicados e decretos oficiais da Riot Global */
  decrees: RiotDecree[];
}

export interface CareerLedger {
  /** game → nome do time (minúsculo) → registro de carreira */
  lol?: Record<string, CareerTeam>;
  cs2?: Record<string, CareerTeam>;
  /** Lista de todos os títulos creditados (pódio permanente). */
  titles?: CareerTitle[];
  /**
   * Desempenho internacional histórico acumulado por REGIÃO (game → região → stats).
   */
  international?: Record<string, Record<string, CareerTeam>>;
  /**
   * Janela cronológica das edições internacionais disputadas (game → lista de edições).
   * Base do Coeficiente de Momento + mérito/perda direta de vagas.
   */
  intlHistory?: Record<string, IntlEditionRecord[]>;
  /** Registro permanente de conquistas e MVPs internacionais de jogadores (LoL GOATs). */
  intlPlayers?: Record<string, CareerIntlPlayer>;
  /** Clube assumido e controlado pelo usuário (apenas 1 por vez). */
  controlledClub?: ControlledClubState;
  /** Créditos já aplicados (idempotência: mesma partida/vencedor não credita 2x). */
  seen?: Record<string, true>;
  /** Controle do teto máximo de pontos (+7) ganho por time em cada edição de liga doméstica. */
  domesticCap?: Record<string, number>;
  /** Governança Global da Riot Games (regras dinâmicas decretadas pela IA) */
  riotGlobal?: RiotGlobalState;
  /** Histórico permanente de acessos (Série B → A) e rebaixamentos (Série A → B). */
  promotionHistory?: PromotionRecord[];
  /** Versão do modelo de pontuação do Power Ranking de clubes (2 = dinâmico 1x local / 3x intl com decaimento). */
  rankingModelVersion?: number;
  /** Histórico permanente das Cerimônias Bola de Ouro (LoL). */
  ballonDorHistory?: BallonDorEdition[];
}

/** Indicado ou vencedor de uma categoria individual (Jogador) na Cerimônia Bola de Ouro. */
export interface BallonDorPlayerNominee {
  ign: string;
  real?: string;
  role: PlayerRole;
  country?: string;
  age?: number;
  teamName: string;
  teamTag?: string;
  teamLogo?: string;
  region?: string;
  overall: number;
  /** Pontuação total consolidada na temporada (títulos, MVPs, winrate, finais, OVR). */
  score: number;
  /** Percentual de votos simulado no painel de jurados (0–100). */
  voteSharePct: number;
  stats: {
    worldsTitles: number;
    msiTitles: number;
    intercontinentalTitles: number;
    minorIntlTitles: number;
    domesticTitles: number;
    mvps: number;
    intlMvps: number;
    playoffMvps: number;
    wins: number;
    losses: number;
    goldenRoad?: boolean;
  };
  /** Destaque editorial explicando por que merece o prêmio. */
  highlight: string;
  /** Discurso de agradecimento temático quando vence o troféu. */
  speech?: string;
}

/** Indicado ou vencedor da categoria Melhor Time do Ano. */
export interface BallonDorTeamNominee {
  teamName: string;
  teamTag?: string;
  teamLogo?: string;
  region?: string;
  score: number;
  voteSharePct: number;
  rosterIgns: string[];
  stats: {
    worldsTitles: number;
    msiTitles: number;
    intercontinentalTitles: number;
    minorIntlTitles: number;
    domesticTitles: number;
    wins: number;
    losses: number;
    winRatePct: number;
    goldenRoad?: boolean;
  };
  highlight: string;
}

/** Indicado ou vencedor da categoria Melhor Liga do Ano. */
export interface BallonDorLeagueNominee {
  region: string;
  leagueName: string;
  logo?: string;
  score: number;
  voteSharePct: number;
  stats: {
    intlTitles: number;
    worldsTitle: boolean;
    msiTitle: boolean;
    intlFinals: number;
    intlWinRatePct: number;
    topTeamName?: string;
    activeTeams: number;
  };
  highlight: string;
}

/** Edição anual completa da Cerimônia Bola de Ouro (salva no histórico permanente). */
export interface BallonDorEdition {
  id: string;
  year: string;
  game: GameId;
  hostCity: string;
  hostCountry: string;
  createdAt: string;
  bestLeague: {
    winner: BallonDorLeagueNominee;
    nominees: BallonDorLeagueNominee[];
  };
  bestTeam: {
    winner: BallonDorTeamNominee;
    nominees: BallonDorTeamNominee[];
  };
  bestByRole: Record<
    PlayerRole,
    {
      winner: BallonDorPlayerNominee;
      nominees: BallonDorPlayerNominee[];
    }
  >;
  worldBestPlayer: {
    winner: BallonDorPlayerNominee;
    nominees: BallonDorPlayerNominee[];
  };
}

export interface RetiredPlayerRecord {
  id: string;
  ign: string;
  real?: string;
  role: PlayerRole;
  country?: string;
  age: number;
  finalOverall: number;
  teamId?: string;
  teamName: string;
  teamTag?: string;
  splitLabel: string;
  retiredAt: string;
  replacedByIgn?: string;
  replacementKind?: "sub" | "rookie" | "academy";
}

export interface ScrimPlayerGain {
  playerId: string;
  ign: string;
  role: PlayerRole;
  ovrDelta: number;
  attrHighlights: string[];
}

export interface ScrimTeamSummary {
  teamId: string;
  teamName: string;
  teamTag: string;
  region?: string;
  regionRank?: number | null;
  ovrBefore: number;
  ovrAfter: number;
  synergyDelta: number;
  formDelta: number;
  playerGains: ScrimPlayerGain[];
}

export interface ScrimLogEntry {
  id: string;
  at: string;
  division: 1 | 2;
  isInternational: boolean;
  blockLabel?: string;
  status: "completed" | "declined";
  inviter: ScrimTeamSummary;
  invitee: ScrimTeamSummary;
  /** Placar do bloco de treinos (ex: 3–2 ou 4–1) quando concluído. */
  scoreInviter?: number;
  scoreInvitee?: number;
  /** Motivo da aceitação ou recusa (considerando Hall da Fama, região e OVR). */
  decisionReason: string;
  /** Qualidade competitiva do treino ("high" | "medium" | "low"). */
  quality?: "high" | "medium" | "low";
}

export interface ArchivedSplitMatch {
  phase: string;
  round?: number;
  bestOf?: BestOf;
  teamA: string;
  teamB: string;
  scoreA: number;
  scoreB: number;
  winner: "A" | "B";
  mvp?: string;
}

export interface BrTier2Match {
  id: string;
  round: number;
  teamAId: string;
  teamBId: string;
  scoreA: number;
  scoreB: number;
  winnerId: string;
}

export interface BrTier2Team {
  team: Team;
  originLabel: string;
  w: number;
  l: number;
  gameW: number;
  gameL: number;
  form: ("W" | "L")[];
  lastSplitW?: number;
  lastSplitL?: number;
  lastSplitPos?: number;
  splitsPlayed?: number;
}

export interface BrTier2State {
  splitLabel: string;
  totalRounds: number;
  currentRound: number;
  /** Lista completa de times brasileiros fora do CBLOL em atividade neste split (sem títulos oficiais). */
  teams: BrTier2Team[];
  /** Partidas recentes disputadas (mantidas compactas para inspeção opcional sem pesar o save). */
  recentMatches: BrTier2Match[];
  /** Agenda compacta do split atual (pares por rodada, para não repetir adversário à toa). */
  schedule: Array<{ round: number; teamAId: string; teamBId: string }>;
  updatedAt: number;
}

export interface Championship {
  id: string;
  name: string;
  game?: GameId;
  region?: string;
  season?: string;
  logo?: string;
  accentColor?: string;
  teams: Team[];
  phases: Phase[];
  countsTowardsRanking?: boolean;
  /** Nível de prestígio internacional (multiplicador de pontos na carreira). */
  internationalLevel?: InternationalLevel;
  /** País-sede do campeonato internacional (sigla ISO, ex: "KR", "FR", "BR"). */
  hostCountry?: string;
  /** Cidade-sede do campeonato internacional (ex: "Seul", "Paris", "São Paulo"). */
  hostCity?: string;
  /** Região anfitriã com leve favoritismo de torcida em casa (ex: "LCK", "LEC", "EU"). */
  hostRegion?: string;
  /** @deprecated usar internationalLevel */
  isInternational?: boolean;
  hasSecondDivision?: boolean;
  /** 2ª Divisão — completamente separada da principal */
  serieB?: SerieB;
  /** Play-in de promoção/rebaixamento (disparado quando as duas séries terminam) */
  promotion?: PromotionSeries;
  /** Sistema de Franquias / Vagas Fixas votado pelo Conselho de Clubes (ex: Riot CBLOL) */
  franchise?: FranchiseGovernance;
  /** Formato de Conferências (Norte × Sul) sem rebaixamento, com Equipes Parceiras + Vagas Abertas Globais */
  conferencesEnabled?: boolean;
  /** Nomes normalizados das Equipes Parceiras (recebem 200M/mês e não perdem a vaga) */
  partnerTeamNames?: string[];
  /** Histórico dos últimos splits (V-D e colocação por nome de time normalizado) para janela de 4 splits e estatísticas do clube */
  splitHistory?: Array<{
    splitLabel: string;
    savedAt: string;
    records: Record<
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
    >;
    /** Confrontos disputados no split (mantidos apenas nos 4 splits mais recentes para economizar armazenamento). */
    matches?: ArchivedSplitMatch[];
  }>;
  /** Sistema de momentum: forma por time (id do time → estado). */
  momentum?: Record<string, MomentumState>;
  /** Log de eventos narrativos de momentum (mais recentes primeiro). */
  momentumLog?: MomentumEvent[];
  /** Log de treinos (scrims) realizados e convites recusados durante o campeonato (mais recentes primeiro). */
  scrimLog?: ScrimLogEntry[];
  /** Se true (ou undefined = padrão ativo), roda blocos de treino automaticamente entre rodadas simuladas. */
  autoScrims?: boolean;
  /**
   * Times removidos do campeonato — a identidade fica arquivada para que a
   * HISTÓRIA (títulos, ranking, confrontos antigos) não suma quando um time
   * sai do elenco.
   */
  formerTeams?: Team[];
  /** Campeonato oculto Tier 2 BR (sem título oficial) — roda junto com o split do CBLOL com todos os times BR de fora. */
  brTier2?: BrTier2State;
  /** Momento da última alteração (ms) — ordena a página inicial. */
  updatedAt?: number;
  circuitId?: string;
  format?: string;
  /** Histórico de campeões de splits da Série A */
  history?: ChampionHistoryEntry[];
  /** Histórico e notícias das janelas de transferências */
  transferHistory?: TransferNews[];
  /** Jogadores aposentados ao longo das temporadas */
  retiredPlayers?: RetiredPlayerRecord[];
  /**
   * Mês agendado no calendário de temporada (1 = Janeiro … 12 = Dezembro).
   * Usado para ordenar e exibir o calendário anual.
   */
  scheduledMonth?: number;
}

export type DraftPhase = Phase;
