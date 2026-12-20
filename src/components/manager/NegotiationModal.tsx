import { useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Coins,
  Eye,
  Flame,
  Handshake,
  Lock,
  MessageSquareQuote,
  ShieldAlert,
  Sparkles,
  TrendingDown,
  TrendingUp,
  UserCheck,
  X,
  XCircle,
} from "lucide-react";
import {
  formatMoneyK,
  getUserPayrollPerRoundK,
  getUserWageBudgetPerRoundK,
  listSwapCandidatesForCareer,
  startCareerNegotiation,
  type CareerPlayer,
  type ManagerCareerState,
} from "@/lib/lol/manager-career";
import {
  advanceNegotiation,
  isEligibleForPreContract,
  isImportInRegion,
  SQUAD_ROLE_LABEL,
  submitOffer,
  type NegotiationSession,
  type ProjectPitch,
  type ReleaseClauseTier,
  type SquadRole,
  type TransferDealType,
} from "@/lib/lol/negotiation-engine";

export function NegotiationModal({
  state,
  player,
  onCompleteSession,
  onSubmitOffer,
  onClose,
}: {
  state: ManagerCareerState;
  player: CareerPlayer;
  /** Novo callback principal: aplica a sessão finalizada (ou registra cooldown) no estado da Carreira. */
  onCompleteSession?: (session: NegotiationSession) => void;
  /** Callback legado opcional preservado para compatibilidade retroativa. */
  onSubmitOffer?: (params: {
    playerId: string;
    offeredFeeK: number;
    offeredSalaryK: number;
    promisedRole: "franchise_star" | "starter" | "sub";
  }) => unknown;
  onClose: () => void;
}) {
  const isFreeAgent = player.league === "FREE_AGENT" || !player.teamId;
  const isImportForBuyer = isImportInRegion(player.country, state.userLeague);

  const [session, setSession] = useState<NegotiationSession>(() =>
    startCareerNegotiation(state, player.id, "permanent"),
  );
  const [activeTab, setActiveTab] = useState<"club" | "player">(
    session.stage === "club" ? "club" : "player",
  );

  // Mesa 1 (Clube Vendedor)
  const [dealType, setDealType] = useState<TransferDealType>(session.dealType);
  const [feeK, setFeeK] = useState<number>(isFreeAgent ? 0 : Math.max(40, session.fairMarketValueK));
  const [sellOnPct, setSellOnPct] = useState<0 | 10 | 15 | 20>(0);
  const [clubTitleBonusK, setClubTitleBonusK] = useState<number>(0);
  const [loanFeeK, setLoanFeeK] = useState<number>(
    Math.max(0, Math.round((session.askingPriceK * 0.16) / 10) * 10),
  );
  const [loanWageSplitPct, setLoanWageSplitPct] = useState<number>(80);
  const [loanOptionBuyFeeK, setLoanOptionBuyFeeK] = useState<number>(
    Math.max(40, Math.round((session.askingPriceK * 1.05) / 10) * 10),
  );
  const [loanObligation, setLoanObligation] = useState<boolean>(false);
  const [selectedSwapId, setSelectedSwapId] = useState<string>("");

  // Mesa 2 (Contrato Pessoal com Jogador & Agente)
  const [salaryK, setSalaryK] = useState<number>(Math.max(6, session.fairSalaryK));
  const [signingBonusK, setSigningBonusK] = useState<number>(
    Math.max(0, Math.round((session.fairSalaryK * 1.2) / 5) * 5),
  );
  const [splits, setSplits] = useState<1 | 2 | 3 | 4>(player.overall >= 82 ? 3 : 2);
  const [promisedRole, setPromisedRole] = useState<SquadRole>(session.expectedRole);
  const [projectPitch, setProjectPitch] = useState<ProjectPitch>(
    session.buyer.strength >= 82 ? "worlds_title" : "local_dominance",
  );
  const [starterGuarantee, setStarterGuarantee] = useState<boolean>(
    session.expectedRole === "crucial" || session.expectedRole === "important",
  );
  const [titleBonusK, setTitleBonusK] = useState<number>(
    session.profile.id === "title_hunter" ? Math.round(session.fairSalaryK * 1.5) : 0,
  );
  const [agentFeePct, setAgentFeePct] = useState<number>(player.overall >= 84 ? 10 : 7);
  const [releaseClauseTier, setReleaseClauseTier] = useState<ReleaseClauseTier>(
    session.profile.id === "rising_ambition" ? "low" : "standard",
  );

  const swapCandidates = useMemo(
    () => listSwapCandidatesForCareer(state, player.teamId),
    [state, player.teamId],
  );
  const selectedSwap = swapCandidates.find((c) => c.id === selectedSwapId) ?? null;

  const currentPayrollK = getUserPayrollPerRoundK(state);
  const wageCapK = getUserWageBudgetPerRoundK(state);
  const effectiveSalaryImpactK =
    session.agreedClubTerms?.dealType === "loan"
      ? Math.round((salaryK * (session.agreedClubTerms.loan?.wageSplitPct ?? loanWageSplitPct)) / 100)
      : salaryK;
  const projectedPayrollK = currentPayrollK + effectiveSalaryImpactK;
  const agentFeeK = Math.round(((salaryK * splits + signingBonusK) * agentFeePct) / 100);
  const agreedClubUpfrontK = session.agreedClubTerms?.feeK ?? (dealType === "loan" ? loanFeeK : dealType === "pre_contract" ? 0 : feeK);
  const totalUpfrontK = agreedClubUpfrontK + signingBonusK + agentFeeK;
  const canPreContract = !isFreeAgent && isEligibleForPreContract(session.player);
  const hasPublicReleaseClause =
    typeof session.player.releaseClauseK === "number" && session.player.releaseClauseK > 0;

  const isClubLocked = session.stage !== "club";
  const isPlayerUnlocked = session.stage === "player" || session.stage === "completed";
  const isCompleted = session.stage === "completed";
  const isFailed = session.stage === "failed";

  const handleClubSubmit = () => {
    const res = submitOffer(session, {
      stage: "club",
      isImportForBuyer,
      clubOffer: {
        dealType,
        feeK: dealType === "permanent" ? feeK : 0,
        sellOnPct,
        clubTitleBonusK,
        swapPlayer: dealType === "permanent" ? selectedSwap : null,
        loan:
          dealType === "loan"
            ? {
                durationSplits: 1,
                loanFeeK,
                wageSplitPct: loanWageSplitPct,
                optionBuyFeeK: loanOptionBuyFeeK,
                obligationToBuy: loanObligation,
              }
            : undefined,
      },
    });
    setSession(res.session);
    if (res.session.stage === "player") {
      setActiveTab("player");
    } else if (res.session.stage === "failed" && onCompleteSession) {
      onCompleteSession(res.session);
    }
  };

  const handlePayReleaseClause = () => {
    const res = advanceNegotiation(session, {
      type: "pay_release_clause",
      isImportForBuyer,
    });
    setSession(res.session);
    if (res.session.stage === "player") {
      setActiveTab("player");
    }
  };

  const handlePlayerSubmit = () => {
    const res = submitOffer(session, {
      stage: "player",
      isImportForBuyer,
      playerOffer: {
        salaryK,
        signingBonusK,
        splits,
        promisedRole,
        projectPitch,
        starterGuarantee,
        titleBonusK,
        agentFeePct,
        releaseClauseTier,
      },
    });
    setSession(res.session);
    if (res.session.stage === "failed" && onCompleteSession) {
      onCompleteSession(res.session);
    }
  };

  const handleAcceptCounter = () => {
    const res = advanceNegotiation(session, {
      type: "accept_counter",
      isImportForBuyer,
      projectPitch,
    });
    setSession(res.session);
    if (res.session.stage === "player") {
      setActiveTab("player");
    }
  };

  const handleFinalizeDeal = () => {
    if (onCompleteSession) {
      onCompleteSession(session);
    } else if (onSubmitOffer && session.agreedPlayerTerms) {
      onSubmitOffer({
        playerId: player.id,
        offeredFeeK: session.agreedClubTerms?.feeK ?? 0,
        offeredSalaryK: session.agreedPlayerTerms.salaryK,
        promisedRole:
          session.agreedPlayerTerms.promisedRole === "crucial"
            ? "franchise_star"
            : session.agreedPlayerTerms.promisedRole === "important"
              ? "starter"
              : "sub",
      });
    }
    onClose();
  };

  const patienceBar = (label: string, value: number) => {
    const cls = value >= 65 ? "bg-emerald-400" : value >= 35 ? "bg-amber-400" : "bg-red-500";
    return (
      <div className="space-y-1">
        <div className="flex justify-between font-mono text-[10px]">
          <span className="text-muted-foreground">{label}</span>
          <span className="font-bold text-bone">{value}%</span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
          <div className={`h-full transition-all duration-300 ${cls}`} style={{ width: `${value}%` }} />
        </div>
      </div>
    );
  };

  const lastEval = session.lastEvaluation;
  const scout = session.scoutReport;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-2 sm:p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden border-2 border-gold bg-ink shadow-[0_24px_60px_rgba(0,0,0,0.92)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-gold/30 bg-gradient-to-r from-blood/35 via-ink to-gold/10 px-4 py-3.5 sm:px-6">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-gold">
              <span>Mesa Oficial FC-Style</span>
              <span>·</span>
              <span>{isFreeAgent ? "Agente Livre" : `${player.teamName} (${player.league})`}</span>
              <span>·</span>
              <span className="rounded border border-gold/40 bg-black/50 px-1.5 py-0.5 text-[9px]">
                {session.window.phase === "offseason"
                  ? "Offseason"
                  : session.window.phase === "mid_split"
                    ? session.window.deadlineUrgency >= 0.75
                      ? "🔥 Deadline Day"
                      : "Meio de Split"
                    : "🔒 Janela Fechada"}
              </span>
            </div>
            <h3 className="mt-1 flex flex-wrap items-center gap-2 font-display text-xl sm:text-2xl uppercase tracking-wider text-bone">
              <Handshake className="h-5 w-5 text-gold shrink-0" />
              {player.ign}
              <span className="border border-gold/50 bg-gold/15 px-2 py-0.5 text-xs text-gold">
                {player.role.toUpperCase()} ·{" "}
                {scout.ovrMargin === 0
                  ? `${player.overall} OVR`
                  : `${scout.ovrMin}–${scout.ovrMax} OVR`}
              </span>
              <span className="border border-white/15 bg-black/50 px-2 py-0.5 font-mono text-[10px] text-amber-300">
                {session.profile.badge} {session.profile.label}
              </span>
            </h3>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
              <span>{player.country ?? "INTL"} · {player.age ?? 21} anos</span>
              <span>·</span>
              <span className="inline-flex items-center gap-1">
                <Eye className="h-3 w-3 text-gold" />
                Olheiro ({scout.accuracyLabel}): Pot.{" "}
                <strong className="text-bone">
                  {scout.potentialMargin <= 1
                    ? scout.estimatedPotential
                    : `${scout.potentialMin}–${scout.potentialMax}`}
                </strong>{" "}
                ({scout.potentialTag})
              </span>
              {hasPublicReleaseClause && (
                <>
                  <span>·</span>
                  <span className="text-amber-300 font-semibold">
                    Multa: {formatMoneyK(session.player.releaseClauseK!)}
                  </span>
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="border border-border p-1.5 text-muted-foreground hover:border-gold hover:text-bone shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Abas Clube / Jogador + Medidores de Paciência */}
        <div className="border-b border-border/70 bg-black/45 px-4 py-3 sm:px-6 space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setActiveTab("club")}
              className={`flex items-center justify-center gap-2 border px-3 py-2 text-xs font-bold uppercase tracking-wider transition-colors ${
                activeTab === "club"
                  ? "border-gold bg-gold/20 text-gold"
                  : "border-border bg-black/40 text-muted-foreground hover:text-bone"
              }`}
            >
              {isClubLocked ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <span className="font-mono text-[10px]">1</span>
              )}
              <span>1. Clube Vendedor</span>
            </button>
            <button
              type="button"
              disabled={!isPlayerUnlocked}
              onClick={() => isPlayerUnlocked && setActiveTab("player")}
              className={`flex items-center justify-center gap-2 border px-3 py-2 text-xs font-bold uppercase tracking-wider transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                activeTab === "player"
                  ? "border-gold bg-gold/20 text-gold"
                  : "border-border bg-black/40 text-muted-foreground hover:text-bone"
              }`}
            >
              {!isPlayerUnlocked ? (
                <Lock className="h-3.5 w-3.5 text-muted-foreground" />
              ) : isCompleted ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <UserCheck className="h-3.5 w-3.5 text-gold" />
              )}
              <span>2. Contrato do Jogador</span>
            </button>
          </div>

          <div className="grid grid-cols-3 gap-3">
            {patienceBar("Paciência Clube", session.patience.club)}
            {patienceBar("Paciência Jogador", session.patience.player)}
            {patienceBar("Paciência Agente", session.patience.agent)}
          </div>
        </div>

        {/* Corpo rolável */}
        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 space-y-4">
          {/* Painel "O que cada lado quer" */}
          <div className="grid gap-2.5 sm:grid-cols-2">
            <div className="border border-gold/25 bg-card/50 p-3 text-xs">
              <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-gold">
                O que o Clube Vendedor quer
              </div>
              {isFreeAgent ? (
                <p className="mt-1 text-emerald-300">Passe livre — sem taxa ao clube de origem.</p>
              ) : (
                <ul className="mt-1 space-y-0.5 text-[11px] text-muted-foreground">
                  <li>
                    • Pedida estimada:{" "}
                    <strong className="text-bone">
                      {formatMoneyK(scout.askingRangeK.min)}–{formatMoneyK(scout.askingRangeK.max)}
                    </strong>
                  </li>
                  <li>
                    • Status:{" "}
                    <strong className={session.player.untransferable ? "text-red-400" : "text-bone"}>
                      {session.player.untransferable
                        ? "Intransferível"
                        : session.player.transferListed
                          ? "Listado p/ venda"
                          : `${session.player.contractSplits} split(s) restantes`}
                    </strong>
                  </li>
                  {hasPublicReleaseClause && (
                    <li>
                      • Multa pública:{" "}
                      <strong className="text-amber-300">
                        {formatMoneyK(session.player.releaseClauseK!)} (liberação obrigatória)
                      </strong>
                    </li>
                  )}
                </ul>
              )}
            </div>

            <div className="border border-gold/25 bg-card/50 p-3 text-xs">
              <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-gold">
                O que {player.ign} & Agente querem
              </div>
              <ul className="mt-1 space-y-0.5 text-[11px] text-muted-foreground">
                <li>
                  • Papel esperado:{" "}
                  <strong className="text-bone">{SQUAD_ROLE_LABEL[session.expectedRole]}</strong>
                </li>
                <li>
                  • Salário estimado:{" "}
                  <strong className="text-bone">
                    {formatMoneyK(scout.expectedSalaryRangeK.min)}–
                    {formatMoneyK(scout.expectedSalaryRangeK.max)}/rod.
                  </strong>
                </li>
                <li>• Foco: {session.profile.priorities[0]}</li>
              </ul>
            </div>
          </div>

          {/* Histórico de Falas */}
          <div className="max-h-40 space-y-2 overflow-y-auto border border-border/70 bg-black/45 p-3">
            {session.transcript.map((entry) => (
              <div
                key={entry.id}
                className={`border px-3 py-2 text-xs ${
                  entry.actor === "user"
                    ? "ml-4 sm:ml-8 border-gold/40 bg-gold/10"
                    : entry.actor === "club"
                      ? "mr-4 sm:mr-8 border-amber-500/35 bg-amber-950/20"
                      : "mr-4 sm:mr-8 border-border bg-white/[0.03]"
                }`}
              >
                <div className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase">
                  <span className={entry.actor === "user" ? "font-bold text-gold" : "font-bold text-bone"}>
                    {entry.speakerName}
                    {entry.mood ? ` · ${entry.mood}` : ""}
                  </span>
                  {entry.round > 0 && (
                    <span className="text-muted-foreground">Rodada {entry.round}</span>
                  )}
                </div>
                <p className="mt-1 text-bone/90 leading-snug">“{entry.text}”</p>
                {entry.meta && (
                  <p className="mt-1 font-mono text-[10px] text-muted-foreground">{entry.meta}</p>
                )}
              </div>
            ))}
          </div>

          {/* Banner de Resultado / Contraproposta / Bloqueio */}
          {lastEval && (
            <div
              className={`border-2 p-3.5 space-y-2.5 ${
                isCompleted
                  ? "border-emerald-500/70 bg-emerald-950/30"
                  : isFailed || lastEval.hardBlocked
                    ? "border-blood bg-blood/20"
                    : "border-gold/60 bg-gold/10"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-display text-base uppercase tracking-wider text-bone">
                  {isCompleted ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  ) : isFailed || lastEval.hardBlocked ? (
                    <XCircle className="h-4 w-4 text-red-400" />
                  ) : (
                    <MessageSquareQuote className="h-4 w-4 text-gold" />
                  )}
                  {lastEval.headline}
                </div>
                <span className="font-mono text-[11px] font-bold text-gold">
                  Score {lastEval.score}/100
                </span>
              </div>
              <p className="text-xs text-bone/90">
                <strong>Motivo:</strong> {lastEval.primaryReason}
              </p>
              <p className="text-[11px] text-amber-200/90">
                <strong>Sugestão:</strong> {lastEval.suggestion}
              </p>

              {/* Motivos ponderados */}
              {lastEval.reasons.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  {lastEval.reasons.map((r, idx) => (
                    <div
                      key={idx}
                      className="flex items-start justify-between gap-2 border border-white/10 bg-black/45 px-2.5 py-1.5 text-[11px]"
                    >
                      <div className="flex items-start gap-1.5">
                        {r.impact === "positive" ? (
                          <TrendingUp className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                        ) : r.impact === "negative" ? (
                          <TrendingDown className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-400" />
                        ) : (
                          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                        )}
                        <span>
                          <strong className="text-bone">{r.label}:</strong>{" "}
                          <span className="text-muted-foreground">{r.detail}</span>
                        </span>
                      </div>
                      <span
                        className={`shrink-0 font-mono font-bold ${
                          r.points > 0
                            ? "text-emerald-400"
                            : r.points < 0
                              ? "text-red-400"
                              : "text-muted-foreground"
                        }`}
                      >
                        {r.points > 0 ? `+${r.points}` : r.points}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* Atalho de Contraproposta */}
              {!isCompleted && !isFailed && (lastEval.clubCounter || lastEval.playerCounter) && (
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      if (lastEval.clubCounter) {
                        setDealType(lastEval.clubCounter.dealType);
                        setFeeK(lastEval.clubCounter.feeK);
                        setSellOnPct(lastEval.clubCounter.sellOnPct);
                        if (lastEval.clubCounter.loan) {
                          setLoanFeeK(lastEval.clubCounter.loan.loanFeeK);
                          setLoanWageSplitPct(lastEval.clubCounter.loan.wageSplitPct);
                          if (lastEval.clubCounter.loan.optionBuyFeeK) {
                            setLoanOptionBuyFeeK(lastEval.clubCounter.loan.optionBuyFeeK);
                          }
                        }
                      } else if (lastEval.playerCounter) {
                        setSalaryK(lastEval.playerCounter.salaryK);
                        setSigningBonusK(lastEval.playerCounter.signingBonusK);
                        setSplits(lastEval.playerCounter.splits);
                        setPromisedRole(lastEval.playerCounter.promisedRole);
                        setStarterGuarantee(lastEval.playerCounter.starterGuarantee);
                        setTitleBonusK(lastEval.playerCounter.titleBonusK);
                        setAgentFeePct(lastEval.playerCounter.agentFeePct);
                        setReleaseClauseTier(lastEval.playerCounter.releaseClauseTier);
                      }
                    }}
                    className="border border-gold/60 bg-gold/15 px-3 py-1.5 text-[11px] font-bold uppercase text-gold hover:bg-gold/25"
                  >
                    Aplicar Sugestão nos Controles
                  </button>
                  <button
                    type="button"
                    onClick={handleAcceptCounter}
                    className="border border-emerald-400 bg-emerald-500/20 px-3 py-1.5 text-[11px] font-bold uppercase text-emerald-300 hover:bg-emerald-500/30"
                  >
                    Aceitar Contraproposta Direto
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Controles da Aba Ativa */}
          {!isCompleted && !isFailed && activeTab === "club" && !isClubLocked && (
            <div className="space-y-4 border border-border bg-card/40 p-4">
              {/* Modalidade */}
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: "permanent", label: "Compra Definitiva", enabled: true },
                    { id: "loan", label: "Empréstimo + Opção", enabled: true },
                    { id: "pre_contract", label: "Pré-Contrato (Grátis)", enabled: canPreContract },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    disabled={!m.enabled}
                    onClick={() => setDealType(m.id)}
                    className={`border px-2 py-2 text-[11px] font-bold uppercase tracking-wider transition-colors disabled:opacity-35 ${
                      dealType === m.id
                        ? "border-gold bg-gold/20 text-gold"
                        : "border-border bg-black/40 text-muted-foreground hover:text-bone"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {dealType === "permanent" && (
                <>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold uppercase tracking-wider text-gold">
                        Taxa à Vista ao Clube Vendedor
                      </span>
                      <strong className="font-display text-base text-bone">
                        {formatMoneyK(feeK)}
                      </strong>
                    </div>
                    <input
                      type="range"
                      min={Math.max(0, Math.round(session.fairMarketValueK * 0.4))}
                      max={Math.max(600, Math.round(Math.max(session.askingPriceK, session.fairMarketValueK) * 2.2))}
                      step={10}
                      value={feeK}
                      onChange={(e) => setFeeK(Number(e.target.value))}
                      className="w-full accent-amber-400"
                    />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <span className="block text-[10px] font-bold uppercase text-muted-foreground mb-1">
                        Cláusula de Revenda Futura
                      </span>
                      <div className="grid grid-cols-4 gap-1">
                        {([0, 10, 15, 20] as const).map((pct) => (
                          <button
                            key={pct}
                            type="button"
                            onClick={() => setSellOnPct(pct)}
                            className={`border py-1 font-mono text-[10px] font-bold ${
                              sellOnPct === pct
                                ? "border-gold bg-gold/20 text-gold"
                                : "border-border bg-black/40 text-muted-foreground"
                            }`}
                          >
                            {pct}%
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <span className="block text-[10px] font-bold uppercase text-muted-foreground mb-1">
                        Bônus ao Clube por Título
                      </span>
                      <div className="grid grid-cols-3 gap-1">
                        {[0, 150, 350].map((b) => (
                          <button
                            key={b}
                            type="button"
                            onClick={() => setClubTitleBonusK(b)}
                            className={`border py-1 font-mono text-[10px] font-bold ${
                              clubTitleBonusK === b
                                ? "border-gold bg-gold/20 text-gold"
                                : "border-border bg-black/40 text-muted-foreground"
                            }`}
                          >
                            {b === 0 ? "Sem" : `+${formatMoneyK(b)}`}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Troca de Jogador (Swap + Cash) */}
                  {swapCandidates.length > 0 && (
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-muted-foreground mb-1">
                        Incluir Jogador na Troca (opcional — trava ambos na janela)
                      </label>
                      <select
                        value={selectedSwapId}
                        onChange={(e) => setSelectedSwapId(e.target.value)}
                        className="w-full border border-border bg-black/60 px-2.5 py-1.5 text-xs text-bone"
                      >
                        <option value="">Sem troca (apenas dinheiro)</option>
                        {swapCandidates.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.ign} ({c.role.toUpperCase()} · {c.ovr} OVR · ~{formatMoneyK(c.marketValueK)})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </>
              )}

              {dealType === "loan" && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-gold font-bold uppercase">Taxa do Empréstimo</span>
                      <strong className="text-bone">{formatMoneyK(loanFeeK)}</strong>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={Math.max(300, Math.round(session.askingPriceK * 0.5))}
                      step={10}
                      value={loanFeeK}
                      onChange={(e) => setLoanFeeK(Number(e.target.value))}
                      className="w-full accent-amber-400"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-gold font-bold uppercase">Divisão de Salário</span>
                      <strong className="text-bone">{loanWageSplitPct}% nós</strong>
                    </div>
                    <input
                      type="range"
                      min={50}
                      max={100}
                      step={10}
                      value={loanWageSplitPct}
                      onChange={(e) => setLoanWageSplitPct(Number(e.target.value))}
                      className="w-full accent-amber-400"
                    />
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <div className="flex justify-between text-xs">
                      <span className="text-gold font-bold uppercase">
                        {loanObligation ? "Obrigação de Compra (Fim do Split)" : "Opção de Compra (Fim do Split)"}
                      </span>
                      <strong className="text-bone">{formatMoneyK(loanOptionBuyFeeK)}</strong>
                    </div>
                    <input
                      type="range"
                      min={Math.max(40, Math.round(session.fairMarketValueK * 0.5))}
                      max={Math.max(500, Math.round(session.askingPriceK * 1.6))}
                      step={10}
                      value={loanOptionBuyFeeK}
                      onChange={(e) => setLoanOptionBuyFeeK(Number(e.target.value))}
                      className="w-full accent-amber-400"
                    />
                    <label className="mt-1 inline-flex items-center gap-2 text-[11px] text-muted-foreground">
                      <input
                        type="checkbox"
                        checked={loanObligation}
                        onChange={(e) => setLoanObligation(e.target.checked)}
                      />
                      Transformar em Obrigação de Compra (aumenta aceitação do clube)
                    </label>
                  </div>
                </div>
              )}

              {dealType === "pre_contract" && (
                <div className="border border-emerald-500/40 bg-emerald-950/20 p-3 text-xs text-emerald-200">
                  Pré-contrato gratuito (último split de vínculo e idade ≥ 20). Sem taxa ao clube vendedor — clique abaixo para abrir a mesa do jogador.
                </div>
              )}
            </div>
          )}

          {!isCompleted && !isFailed && activeTab === "player" && isPlayerUnlocked && (
            <div className="space-y-4 border border-border bg-card/40 p-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-bold uppercase text-gold">Salário / Rodada</span>
                    <strong className="font-display text-base text-bone">
                      {formatMoneyK(salaryK)}
                    </strong>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={Math.max(120, Math.round(session.fairSalaryK * 2.8))}
                    step={1}
                    value={salaryK}
                    onChange={(e) => setSalaryK(Number(e.target.value))}
                    className="w-full accent-amber-400"
                  />
                  <div className="flex justify-between font-mono text-[10px]">
                    <span className={projectedPayrollK > wageCapK ? "text-red-400 font-bold" : "text-muted-foreground"}>
                      Folha: {formatMoneyK(projectedPayrollK)} / {formatMoneyK(wageCapK)}
                    </span>
                    <span className="text-muted-foreground">
                      Ref: ~{formatMoneyK(scout.expectedSalaryRangeK.min)}–{formatMoneyK(scout.expectedSalaryRangeK.max)}
                    </span>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-bold uppercase text-gold">Luvas à Vista</span>
                    <strong className="font-display text-base text-bone">
                      {formatMoneyK(signingBonusK)}
                    </strong>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(300, Math.round(session.fairSalaryK * 8))}
                    step={5}
                    value={signingBonusK}
                    onChange={(e) => setSigningBonusK(Number(e.target.value))}
                    className="w-full accent-amber-400"
                  />
                  <div className="font-mono text-[10px] text-muted-foreground">
                    Comissão do Agente ({agentFeePct}%): {formatMoneyK(agentFeeK)}
                  </div>
                </div>
              </div>

              {/* 5 Papéis no Elenco (FC 26) */}
              <div>
                <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-wider text-gold">
                  Papel Prometido no Elenco (obrigação contratual)
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                  {(["crucial", "important", "rotation", "sporadic", "prospect"] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setPromisedRole(r)}
                      className={`border px-2 py-1.5 text-center text-[11px] font-bold uppercase transition-colors ${
                        promisedRole === r
                          ? "border-gold bg-gold/20 text-gold"
                          : "border-border bg-black/40 text-muted-foreground hover:text-bone"
                      }`}
                    >
                      {SQUAD_ROLE_LABEL[r]}
                    </button>
                  ))}
                </div>
              </div>

              {/* Duração (1–4 splits) + Discurso de Projeto */}
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <span className="mb-1 block text-[10px] font-bold uppercase text-muted-foreground">
                    Duração do Contrato
                  </span>
                  <div className="grid grid-cols-4 gap-1">
                    {([1, 2, 3, 4] as const).map((sp) => (
                      <button
                        key={sp}
                        type="button"
                        onClick={() => setSplits(sp)}
                        className={`border py-1.5 font-mono text-xs font-bold ${
                          splits === sp
                            ? "border-gold bg-gold/20 text-gold"
                            : "border-border bg-black/40 text-muted-foreground"
                        }`}
                      >
                        {sp} {sp === 1 ? "split" : "splits"}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="mb-1 block text-[10px] font-bold uppercase text-muted-foreground">
                    Projeto Esportivo
                  </span>
                  <select
                    value={projectPitch}
                    onChange={(e) => setProjectPitch(e.target.value as ProjectPitch)}
                    className="w-full border border-border bg-black/60 px-2.5 py-1.5 text-xs text-bone"
                  >
                    <option value="worlds_title">Brigar pelo Mundial / MSI</option>
                    <option value="local_dominance">Dominar a Liga Local</option>
                    <option value="youth_protagonism">Protagonismo & Evolução</option>
                    <option value="high_investment">Projeto de Alto Investimento</option>
                  </select>
                </div>
              </div>

              {/* Cláusulas extras: Bônus Título, Comissão Agente, Multa Própria, Garantia Titularidade */}
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <span className="mb-1 block text-[10px] font-bold uppercase text-muted-foreground">
                    Cláusula de Rescisão
                  </span>
                  <select
                    value={releaseClauseTier}
                    onChange={(e) => setReleaseClauseTier(e.target.value as ReleaseClauseTier)}
                    className="w-full border border-border bg-black/60 px-2 py-1.5 text-xs text-bone"
                  >
                    <option value="none">Sem Multa</option>
                    <option value="low">Baixa (1.4×)</option>
                    <option value="standard">Padrão (2.1×)</option>
                    <option value="high">Alta (2.9×)</option>
                  </select>
                </div>

                <div>
                  <span className="mb-1 block text-[10px] font-bold uppercase text-muted-foreground">
                    Comissão Agente ({agentFeePct}%)
                  </span>
                  <input
                    type="range"
                    min={5}
                    max={15}
                    step={1}
                    value={agentFeePct}
                    onChange={(e) => setAgentFeePct(Number(e.target.value))}
                    className="mt-1.5 w-full accent-amber-400"
                  />
                </div>

                <div>
                  <span className="mb-1 block text-[10px] font-bold uppercase text-muted-foreground">
                    Bônus por Título ({formatMoneyK(titleBonusK)})
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(200, session.fairSalaryK * 6)}
                    step={10}
                    value={titleBonusK}
                    onChange={(e) => setTitleBonusK(Number(e.target.value))}
                    className="mt-1.5 w-full accent-amber-400"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-bone">
                <input
                  type="checkbox"
                  checked={starterGuarantee}
                  onChange={(e) => setStarterGuarantee(e.target.checked)}
                />
                Cláusula de Garantia de Titularidade (cobrada nos próximos splits)
              </label>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gold/30 bg-black/60 px-4 py-3 sm:px-6">
          <div className="text-[11px] space-y-0.5">
            <div className="flex items-center gap-1.5 text-muted-foreground">
              <Coins className="h-3.5 w-3.5 text-gold" />
              Caixa à vista: <strong className="text-bone">{formatMoneyK(totalUpfrontK)}</strong>
              <span className="text-muted-foreground">/ {formatMoneyK(state.cashK)}</span>
            </div>
            <div className="font-mono text-[10px]">
              Folha salarial:{" "}
              <strong className={projectedPayrollK > wageCapK ? "text-red-400" : "text-emerald-400"}>
                {formatMoneyK(projectedPayrollK)} / {formatMoneyK(wageCapK)}/rod.
              </strong>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isCompleted ? (
              <button
                type="button"
                onClick={handleFinalizeDeal}
                className="inline-flex items-center gap-1.5 bg-emerald-500 px-5 py-2.5 font-display text-sm uppercase tracking-widest text-ink hover:bg-emerald-400"
              >
                <Sparkles className="h-4 w-4" /> Assinar Contrato Oficial
              </button>
            ) : isFailed ? (
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-1.5 border border-blood bg-blood/30 px-4 py-2 text-xs font-bold uppercase tracking-widest text-bone"
              >
                <ShieldAlert className="h-4 w-4" /> Encerrar Reunião
              </button>
            ) : activeTab === "club" && !isClubLocked ? (
              <>
                {hasPublicReleaseClause && (
                  <button
                    type="button"
                    onClick={handlePayReleaseClause}
                    className="border border-amber-400 bg-amber-500/20 px-3 py-2 text-xs font-bold uppercase tracking-wider text-amber-200 hover:bg-amber-500/30"
                  >
                    Pagar Multa ({formatMoneyK(session.player.releaseClauseK!)})
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleClubSubmit}
                  className="inline-flex items-center gap-1.5 bg-gold px-5 py-2 font-display text-sm uppercase tracking-widest text-ink hover:bg-amber-300"
                >
                  <Flame className="h-4 w-4" /> Enviar Oferta ao Clube
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={handlePlayerSubmit}
                className="inline-flex items-center gap-1.5 bg-gold px-5 py-2 font-display text-sm uppercase tracking-widest text-ink hover:bg-amber-300"
              >
                <Handshake className="h-4 w-4" /> Enviar Proposta ao Jogador
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
