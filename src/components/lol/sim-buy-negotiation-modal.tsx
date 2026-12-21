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
import type { CareerLedger, Championship, GameId, Player, Team } from "@/lib/lol/types";
import {
  advanceNegotiation,
  buildSwapCandidate,
  isEligibleForPreContract,
  isImportInRegion,
  normalizeLeaguePrestige,
  SQUAD_ROLE_LABEL,
  startNegotiation,
  submitOffer,
  toNegotiationClubFromSim,
  toNegotiationPlayerFromSim,
  type NegotiationSession,
  type ProjectPitch,
  type ReleaseClauseTier,
  type SquadRole,
  type TransferDealType,
} from "@/lib/lol/negotiation-engine";
import { SERIE_B_FFP_CAP_K } from "@/lib/lol/transfers";
import { CountryFlag } from "./country-flag";
import { PlayerAvatar } from "./player-avatar";

export interface SimBuyTargetItem {
  player: Player;
  ovr: number;
  salary: number;
  buyout: number;
  isFree: boolean;
  teamName: string;
  teamRegion?: string;
}

export function SimBuyNegotiationModal({
  item,
  buyerTeam,
  buyerRegion,
  buyerIsSerieB,
  buyerCashK,
  buyerGoldenRoadCount = 0,
  championships,
  career,
  game,
  onSigned,
  onClose,
}: {
  item: SimBuyTargetItem;
  buyerTeam: Team;
  buyerRegion: string;
  buyerIsSerieB: boolean;
  buyerCashK: number;
  buyerGoldenRoadCount?: number;
  championships: Championship[];
  career?: CareerLedger;
  game: GameId;
  onSigned: (session: NegotiationSession) => void;
  onClose: () => void;
}) {
  const sellerLookup = useMemo(() => {
    if (item.isFree) return null;
    const key = item.teamName.trim().toLowerCase();
    for (const c of championships) {
      if ((c.game ?? "lol") !== game) continue;
      const inA = c.teams.find((t) => t.name.trim().toLowerCase() === key);
      if (inA) return { team: inA, region: inA.region || c.region || "CBLOL", isSerieB: false };
      const inB = c.serieB?.teams.find((t) => t.name.trim().toLowerCase() === key);
      if (inB) return { team: inB, region: inB.region || c.region || "CBLOL", isSerieB: true };
    }
    return {
      team: { id: key, name: item.teamName, tag: item.teamName.slice(0, 3).toUpperCase() } as Team,
      region: item.teamRegion || "CBLOL",
      isSerieB: false,
    };
  }, [championships, game, item.isFree, item.teamName, item.teamRegion]);

  const isImportForBuyer = isImportInRegion(item.player.country, buyerRegion);

  const [session, setSession] = useState<NegotiationSession>(() => {
    const hostilityLevel =
      !item.isFree && item.teamName
        ? (career?.controlledClub?.hostility?.[item.teamName.trim().toLowerCase()]?.level ?? 0)
        : 0;

    const negPlayer = toNegotiationPlayerFromSim({
      player: item.player,
      region: sellerLookup?.region ?? buyerRegion,
      isSerieB: sellerLookup?.isSerieB ?? false,
      isFreeAgent: item.isFree,
      fallbackSalaryK: item.salary,
      career,
      game,
      championships,
    });

    const buyerClub = toNegotiationClubFromSim({
      team: buyerTeam,
      region: buyerRegion,
      isSerieB: buyerIsSerieB,
      targetRole: item.player.role,
      career,
      championships,
      game,
      transferBudgetOverrideK: buyerCashK,
      wageBudgetCapOverrideK: career?.controlledClub?.wageBudgetCapK ?? buyerTeam.wageBudgetCapK,
      goldenRoadCount: buyerGoldenRoadCount,
      serieBFfpCapK: SERIE_B_FFP_CAP_K,
    });

    const sellerClub = sellerLookup
      ? toNegotiationClubFromSim({
          team: sellerLookup.team,
          region: sellerLookup.region,
          isSerieB: sellerLookup.isSerieB,
          targetRole: item.player.role,
          career,
          championships,
          game,
          hostilityLevel,
        })
      : null;

    return startNegotiation({
      mode: "simulator",
      seed: `sim-buy:${buyerTeam.id}:${item.player.ign}:${Math.round(item.ovr)}`,
      player: negPlayer,
      buyer: buyerClub,
      seller: sellerClub,
      window: {
        phase: "offseason",
        deadlineUrgency: 0.25,
        currentStep: 1,
        splitLabel: "Janela Atual",
        strictMode: false,
      },
      isImportForBuyer,
    });
  });

  const [activeTab, setActiveTab] = useState<"club" | "player">(
    session.stage === "club" ? "club" : "player",
  );

  // Mesa 1 (Clube)
  const [dealType, setDealType] = useState<TransferDealType>(session.dealType);
  const [feeK, setFeeK] = useState<number>(
    item.isFree ? 0 : Math.max(40, item.buyout || session.askingPriceK),
  );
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

  // Mesa 2 (Jogador)
  const [salaryK, setSalaryK] = useState<number>(Math.max(40, item.salary || session.fairSalaryK));
  const [signingBonusK, setSigningBonusK] = useState<number>(0);
  const [splits, setSplits] = useState<1 | 2 | 3 | 4>(item.ovr >= 82 ? 3 : 2);
  const [promisedRole, setPromisedRole] = useState<SquadRole>(session.expectedRole);
  const [projectPitch, setProjectPitch] = useState<ProjectPitch>(
    buyerIsSerieB
      ? "youth_protagonism"
      : session.buyer.strength >= 82
        ? "worlds_title"
        : "local_dominance",
  );
  const [starterGuarantee, setStarterGuarantee] = useState<boolean>(
    session.expectedRole === "crucial" || session.expectedRole === "important",
  );
  const [titleBonusK, setTitleBonusK] = useState<number>(
    session.profile.id === "title_hunter" ? Math.round(session.fairSalaryK * 0.25) : 0,
  );
  const [agentFeePct, setAgentFeePct] = useState<number>(item.ovr >= 84 ? 10 : 7);
  const [releaseClauseTier, setReleaseClauseTier] = useState<ReleaseClauseTier>(
    session.profile.id === "rising_ambition" ? "low" : "standard",
  );

  const swapCandidates = useMemo(() => {
    if (!sellerLookup || !buyerTeam.roster || buyerTeam.roster.length <= 5) return [];
    const sellerPrestige = normalizeLeaguePrestige(
      sellerLookup.region,
      sellerLookup.isSerieB,
      career,
      game,
      championships,
    );
    return buyerTeam.roster
      .filter((p) => !p.loanInfo)
      .map((p) =>
        buildSwapCandidate({
          player: p,
          mode: "simulator",
          buyerRegion,
          sellerRegion: sellerLookup.region,
          sellerLeaguePrestige: sellerPrestige,
        }),
      );
  }, [buyerTeam.roster, buyerRegion, sellerLookup, career, game, championships]);

  const selectedSwap = swapCandidates.find((c) => c.id === selectedSwapId) ?? null;

  const isClubLocked = session.stage !== "club";
  const isPlayerUnlocked = session.stage === "player" || session.stage === "completed";
  const isCompleted = session.stage === "completed";
  const isFailed = session.stage === "failed";
  const canPreContract = !item.isFree && isEligibleForPreContract(session.player);
  const hasPublicReleaseClause =
    typeof session.player.releaseClauseK === "number" && session.player.releaseClauseK > 0;

  const agentFeeK = Math.round(((salaryK * splits + signingBonusK) * agentFeePct) / 100);
  const clubUpfrontK =
    session.agreedClubTerms?.feeK ??
    (dealType === "loan" ? loanFeeK : dealType === "pre_contract" ? 0 : feeK);
  const immediateCostK = clubUpfrontK + signingBonusK + agentFeeK;
  const projectedPayrollK = session.buyer.currentPayrollK + salaryK;
  const wageCapK = session.buyer.wageBudgetCapK;

  const handleSubmitClub = () => {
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
    if (res.session.stage === "player") setActiveTab("player");
  };

  const handlePayReleaseClause = () => {
    const res = advanceNegotiation(session, {
      type: "pay_release_clause",
      isImportForBuyer,
    });
    setSession(res.session);
    if (res.session.stage === "player") setActiveTab("player");
  };

  const handleSubmitPlayer = () => {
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
  };

  const handleAcceptCounter = () => {
    const res = advanceNegotiation(session, {
      type: "accept_counter",
      isImportForBuyer,
      projectPitch,
    });
    setSession(res.session);
    if (res.session.stage === "player") setActiveTab("player");
  };

  const patienceBar = (label: string, val: number) => {
    const cls = val >= 65 ? "bg-emerald-400" : val >= 35 ? "bg-amber-400" : "bg-red-500";
    return (
      <div className="space-y-1">
        <div className="flex justify-between font-mono text-[10px]">
          <span className="text-muted-foreground">{label}</span>
          <span className="font-bold text-bone">{val}%</span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
          <div className={`h-full transition-all duration-300 ${cls}`} style={{ width: `${val}%` }} />
        </div>
      </div>
    );
  };

  const lastEval = session.lastEvaluation;
  const scout = session.scoutReport;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 p-2 sm:p-4 backdrop-blur-sm animate-in fade-in"
      onClick={onClose}
    >
      <div
        className="flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden border-2 border-gold bg-ink text-foreground shadow-[0_24px_60px_rgba(0,0,0,0.92)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-gold/30 bg-gradient-to-r from-blood/35 via-ink to-gold/10 px-4 py-3.5 sm:px-5">
          <div className="flex items-center gap-3 min-w-0">
            <PlayerAvatar
              ign={item.player.ign}
              role={item.player.role}
              country={item.player.country}
              size="sm"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="bg-gold px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
                  {item.player.role.toUpperCase()}
                </span>
                <CountryFlag code={item.player.country} size="xs" />
                <h3 className="font-display text-base sm:text-lg font-extrabold uppercase tracking-wider text-bone">
                  Mesa de Negociação · {item.player.ign}
                </h3>
                <span className="border border-gold/40 bg-gold/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-gold">
                  {session.profile.badge} {session.profile.label}
                </span>
              </div>
              <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                OVR{" "}
                <strong className="text-gold">
                  {scout.ovrMargin === 0
                    ? Math.round(item.ovr)
                    : `${scout.ovrMin}–${scout.ovrMax}`}
                </strong>{" "}
                · {item.player.age ?? 22} anos ·{" "}
                {item.isFree ? "Agente Livre" : item.teamName} ·{" "}
                <span className="inline-flex items-center gap-1 text-amber-200/90">
                  <Eye className="h-3 w-3" /> {scout.potentialTag}
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="border border-border p-1 text-muted-foreground hover:border-gold hover:text-bone shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Abas Clube / Jogador + Medidores de Paciência */}
        <div className="border-b border-border/70 bg-black/50 px-4 py-3 sm:px-5 space-y-2.5">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setActiveTab("club")}
              className={`flex items-center justify-center gap-2 border px-3 py-2 text-xs font-bold uppercase tracking-wider ${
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
              className={`flex items-center justify-center gap-2 border px-3 py-2 text-xs font-bold uppercase tracking-wider disabled:opacity-45 ${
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
            {patienceBar("Clube", session.patience.club)}
            {patienceBar("Jogador", session.patience.player)}
            {patienceBar("Agente", session.patience.agent)}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Painel O que cada lado quer */}
          <div className="grid gap-2.5 sm:grid-cols-2">
            <div className="border border-gold/25 bg-card/50 p-3 text-xs">
              <div className="font-mono text-[10px] font-bold uppercase text-gold">
                O que o Clube Vendedor quer
              </div>
              {item.isFree ? (
                <p className="mt-1 text-emerald-300">Agente livre — sem custo de liberação.</p>
              ) : (
                <ul className="mt-1 space-y-0.5 text-[11px] text-muted-foreground">
                  <li>
                    • Pedida estimada:{" "}
                    <strong className="text-bone">
                      ${scout.askingRangeK.min}k–${scout.askingRangeK.max}k
                    </strong>
                  </li>
                  <li>
                    • Vínculo: <strong className="text-bone">{session.player.contractSplits} split(s)</strong>
                    {session.player.untransferable ? " · INTRANSFERÍVEL" : ""}
                  </li>
                </ul>
              )}
            </div>
            <div className="border border-gold/25 bg-card/50 p-3 text-xs">
              <div className="font-mono text-[10px] font-bold uppercase text-gold">
                O que {item.player.ign} & Agente querem
              </div>
              <ul className="mt-1 space-y-0.5 text-[11px] text-muted-foreground">
                <li>
                  • Papel esperado:{" "}
                  <strong className="text-bone">{SQUAD_ROLE_LABEL[session.expectedRole]}</strong>
                </li>
                <li>
                  • Salário estimado:{" "}
                  <strong className="text-bone">
                    ${scout.expectedSalaryRangeK.min}k–${scout.expectedSalaryRangeK.max}k/split
                  </strong>
                </li>
              </ul>
            </div>
          </div>

          {/* Histórico */}
          <div className="max-h-36 space-y-2 overflow-y-auto border border-border bg-black/45 p-3">
            {session.transcript.map((entry) => (
              <div
                key={entry.id}
                className={`border px-3 py-2 text-xs ${
                  entry.actor === "user"
                    ? "ml-6 border-gold/40 bg-gold/10"
                    : entry.actor === "club"
                      ? "mr-6 border-amber-500/35 bg-amber-950/20"
                      : "mr-6 border-border bg-white/[0.03]"
                }`}
              >
                <div className="flex items-center justify-between font-mono text-[10px] uppercase">
                  <span className={entry.actor === "user" ? "font-bold text-gold" : "font-bold text-bone"}>
                    {entry.speakerName}
                  </span>
                  {entry.round > 0 && <span className="text-muted-foreground">Rodada {entry.round}</span>}
                </div>
                <p className="mt-1 text-bone/90 leading-snug">“{entry.text}”</p>
                {entry.meta && <p className="mt-1 font-mono text-[10px] text-muted-foreground">{entry.meta}</p>}
              </div>
            ))}
          </div>

          {/* Avaliação / Motivos / Contraproposta */}
          {lastEval && (
            <div
              className={`border-2 p-3 space-y-2 ${
                isCompleted
                  ? "border-emerald-500/70 bg-emerald-950/30"
                  : isFailed || lastEval.hardBlocked
                    ? "border-blood bg-blood/20"
                    : "border-gold/60 bg-gold/10"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-display text-sm uppercase text-bone">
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
                  {lastEval.score}/100
                </span>
              </div>
              <p className="text-xs text-bone/90">{lastEval.primaryReason}</p>
              <p className="text-[11px] text-amber-200/90">
                <strong>Sugestão:</strong> {lastEval.suggestion}
              </p>

              {lastEval.reasons.length > 0 && (
                <div className="space-y-1">
                  {lastEval.reasons.map((r, idx) => (
                    <div
                      key={idx}
                      className="flex items-start justify-between gap-2 border border-white/10 bg-black/45 px-2.5 py-1 text-[11px]"
                    >
                      <span className="inline-flex items-start gap-1.5">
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
                      </span>
                      <span className={`font-mono font-bold ${r.points >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                        {r.points > 0 ? `+${r.points}` : r.points}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {!isCompleted && !isFailed && (lastEval.clubCounter || lastEval.playerCounter) && (
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      if (lastEval.clubCounter) {
                        setDealType(lastEval.clubCounter.dealType);
                        setFeeK(lastEval.clubCounter.feeK);
                        setSellOnPct(lastEval.clubCounter.sellOnPct);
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
                    className="border border-gold/60 bg-gold/15 px-3 py-1 text-[11px] font-bold uppercase text-gold"
                  >
                    Aplicar Sugestão
                  </button>
                  <button
                    type="button"
                    onClick={handleAcceptCounter}
                    className="border border-emerald-400 bg-emerald-500/20 px-3 py-1 text-[11px] font-bold uppercase text-emerald-300"
                  >
                    Aceitar Contraproposta
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Controles Mesa 1 (Clube) */}
          {!isCompleted && !isFailed && activeTab === "club" && !isClubLocked && (
            <div className="space-y-3 border border-border bg-card/40 p-3.5">
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: "permanent", label: "Definitiva", enabled: true },
                    { id: "loan", label: "Empréstimo", enabled: true },
                    { id: "pre_contract", label: "Pré-Contrato", enabled: canPreContract },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    disabled={!m.enabled}
                    onClick={() => setDealType(m.id)}
                    className={`border py-1.5 text-[11px] font-bold uppercase disabled:opacity-35 ${
                      dealType === m.id
                        ? "border-gold bg-gold/20 text-gold"
                        : "border-border bg-black/40 text-muted-foreground"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {dealType === "permanent" && (
                <>
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs font-mono">
                      <span className="text-gold font-bold uppercase">Taxa à Vista</span>
                      <strong className="text-bone">${feeK}k</strong>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={Math.max(500, Math.round(Math.max(session.askingPriceK, item.buyout) * 2))}
                      step={10}
                      value={feeK}
                      onChange={(e) => setFeeK(Number(e.target.value))}
                      className="w-full accent-amber-400"
                    />
                  </div>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <div>
                      <span className="block text-[10px] font-mono uppercase text-muted-foreground mb-1">
                        % Revenda Futura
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
                      <span className="block text-[10px] font-mono uppercase text-muted-foreground mb-1">
                        Bônus ao Clube por Título
                      </span>
                      <div className="grid grid-cols-3 gap-1">
                        {[0, 200, 500].map((b) => (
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
                            {b === 0 ? "Sem" : `+$${b}k`}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                  {swapCandidates.length > 0 && (
                    <div>
                      <span className="block text-[10px] font-mono uppercase text-muted-foreground mb-1">
                        Incluir Jogador na Troca (opcional)
                      </span>
                      <select
                        value={selectedSwapId}
                        onChange={(e) => setSelectedSwapId(e.target.value)}
                        className="w-full border border-border bg-black/60 px-2.5 py-1.5 text-xs text-bone"
                      >
                        <option value="">Sem troca</option>
                        {swapCandidates.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.ign} ({c.role.toUpperCase()} · {c.ovr} OVR · ~${c.marketValueK}k)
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
                    <div className="flex justify-between font-mono text-xs">
                      <span className="text-gold">Taxa Empréstimo</span>
                      <strong className="text-bone">${loanFeeK}k</strong>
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
                    <div className="flex justify-between font-mono text-xs">
                      <span className="text-gold">Divisão Salarial</span>
                      <strong className="text-bone">{loanWageSplitPct}%</strong>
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
                    <div className="flex justify-between font-mono text-xs">
                      <span className="text-gold">Opção de Compra (Fim do Split)</span>
                      <strong className="text-bone">${loanOptionBuyFeeK}k</strong>
                    </div>
                    <input
                      type="range"
                      min={40}
                      max={Math.max(500, Math.round(session.askingPriceK * 1.6))}
                      step={10}
                      value={loanOptionBuyFeeK}
                      onChange={(e) => setLoanOptionBuyFeeK(Number(e.target.value))}
                      className="w-full accent-amber-400"
                    />
                    <label className="inline-flex items-center gap-2 text-[11px] text-muted-foreground">
                      <input
                        type="checkbox"
                        checked={loanObligation}
                        onChange={(e) => setLoanObligation(e.target.checked)}
                      />
                      Obrigação de compra ao fim do empréstimo
                    </label>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Controles Mesa 2 (Jogador) */}
          {!isCompleted && !isFailed && activeTab === "player" && isPlayerUnlocked && (
            <div className="space-y-3.5 border border-border bg-card/40 p-3.5">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <div className="flex justify-between font-mono text-xs">
                    <span className="text-gold font-bold uppercase">Salário / Split</span>
                    <strong className="text-emerald-400">${salaryK}k</strong>
                  </div>
                  <input
                    type="range"
                    min={40}
                    max={Math.max(400, Math.round(session.fairSalaryK * 2.5))}
                    step={5}
                    value={salaryK}
                    onChange={(e) => setSalaryK(Number(e.target.value))}
                    className="w-full accent-amber-400"
                  />
                  <div className="font-mono text-[10px]">
                    Folha:{" "}
                    <strong className={projectedPayrollK > wageCapK ? "text-red-400" : "text-emerald-400"}>
                      ${projectedPayrollK}k / ${wageCapK}k
                    </strong>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between font-mono text-xs">
                    <span className="text-gold font-bold uppercase">Luvas à Vista</span>
                    <strong className="text-bone">${signingBonusK}k</strong>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(300, Math.round(session.fairSalaryK * 2))}
                    step={10}
                    value={signingBonusK}
                    onChange={(e) => setSigningBonusK(Number(e.target.value))}
                    className="w-full accent-amber-400"
                  />
                  <div className="font-mono text-[10px] text-muted-foreground">
                    Comissão Agente ({agentFeePct}%): ${agentFeeK}k
                  </div>
                </div>
              </div>

              <div>
                <span className="mb-1 block font-mono text-[10px] uppercase text-gold">
                  Papel Prometido (5 níveis FC 26)
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-1">
                  {(["crucial", "important", "rotation", "sporadic", "prospect"] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setPromisedRole(r)}
                      className={`border py-1.5 text-[10px] font-bold uppercase ${
                        promisedRole === r
                          ? "border-gold bg-gold/20 text-gold"
                          : "border-border bg-black/40 text-muted-foreground"
                      }`}
                    >
                      {SQUAD_ROLE_LABEL[r]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-3">
                <div>
                  <span className="mb-1 block font-mono text-[10px] uppercase text-muted-foreground">
                    Duração (1–4 splits)
                  </span>
                  <div className="grid grid-cols-4 gap-1">
                    {([1, 2, 3, 4] as const).map((sp) => (
                      <button
                        key={sp}
                        type="button"
                        onClick={() => setSplits(sp)}
                        className={`border py-1 font-mono text-[10px] font-bold ${
                          splits === sp
                            ? "border-gold bg-gold/20 text-gold"
                            : "border-border bg-black/40 text-muted-foreground"
                        }`}
                      >
                        {sp}S
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="mb-1 block font-mono text-[10px] uppercase text-muted-foreground">
                    Projeto Esportivo
                  </span>
                  <select
                    value={projectPitch}
                    onChange={(e) => setProjectPitch(e.target.value as ProjectPitch)}
                    className="w-full border border-border bg-black/60 px-2 py-1 text-xs text-bone"
                  >
                    <option value="worlds_title">Título Mundial</option>
                    <option value="local_dominance">Dominar Liga</option>
                    <option value="youth_protagonism">Protagonismo</option>
                    <option value="high_investment">Alto Investimento</option>
                  </select>
                </div>

                <div>
                  <span className="mb-1 block font-mono text-[10px] uppercase text-muted-foreground">
                    Multa de Saída
                  </span>
                  <select
                    value={releaseClauseTier}
                    onChange={(e) => setReleaseClauseTier(e.target.value as ReleaseClauseTier)}
                    className="w-full border border-border bg-black/60 px-2 py-1 text-xs text-bone"
                  >
                    <option value="none">Sem Multa</option>
                    <option value="low">Baixa (1.4×)</option>
                    <option value="standard">Padrão (2.1×)</option>
                    <option value="high">Blindada (2.9×)</option>
                  </select>
                </div>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                <div>
                  <span className="font-mono text-[10px] uppercase text-muted-foreground">
                    Comissão do Agente: {agentFeePct}%
                  </span>
                  <input
                    type="range"
                    min={5}
                    max={15}
                    step={1}
                    value={agentFeePct}
                    onChange={(e) => setAgentFeePct(Number(e.target.value))}
                    className="w-full accent-amber-400"
                  />
                </div>
                <div>
                  <span className="font-mono text-[10px] uppercase text-muted-foreground">
                    Bônus por Título: ${titleBonusK}k
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(250, Math.round(session.fairSalaryK * 1.2))}
                    step={10}
                    value={titleBonusK}
                    onChange={(e) => setTitleBonusK(Number(e.target.value))}
                    className="w-full accent-amber-400"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-bone">
                <input
                  type="checkbox"
                  checked={starterGuarantee}
                  onChange={(e) => setStarterGuarantee(e.target.checked)}
                />
                Cláusula de Garantia de Titularidade
              </label>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gold/30 bg-black/60 px-4 py-3 sm:px-5">
          <div className="font-mono text-[11px]">
            <span className="inline-flex items-center gap-1 text-muted-foreground">
              <Coins className="h-3.5 w-3.5 text-gold" />
              À vista: <strong className="text-bone">${immediateCostK}k</strong> / ${buyerCashK}k
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isCompleted ? (
              <button
                type="button"
                onClick={() => onSigned(session)}
                className="inline-flex items-center gap-1.5 bg-emerald-500 px-4 py-2 text-xs font-bold uppercase text-ink hover:bg-emerald-400"
              >
                <Sparkles className="h-4 w-4" /> Assinar Contrato Oficial
              </button>
            ) : isFailed ? (
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-1.5 border border-blood bg-blood/30 px-4 py-2 text-xs font-bold uppercase text-bone"
              >
                <ShieldAlert className="h-4 w-4" /> Fechar Mesa
              </button>
            ) : activeTab === "club" && !isClubLocked ? (
              <>
                {hasPublicReleaseClause && (
                  <button
                    type="button"
                    onClick={handlePayReleaseClause}
                    className="border border-amber-400 bg-amber-500/20 px-3 py-1.5 text-xs font-bold uppercase text-amber-200"
                  >
                    Pagar Multa (${session.player.releaseClauseK}k)
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleSubmitClub}
                  className="inline-flex items-center gap-1.5 bg-gold px-4 py-1.5 text-xs font-bold uppercase text-ink hover:bg-amber-300"
                >
                  <Flame className="h-3.5 w-3.5" /> Enviar ao Clube
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={handleSubmitPlayer}
                className="inline-flex items-center gap-1.5 bg-gold px-4 py-1.5 text-xs font-bold uppercase text-ink hover:bg-amber-300"
              >
                <Handshake className="h-3.5 w-3.5" /> Enviar ao Jogador
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
