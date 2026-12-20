import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertCircle,
  ArrowLeft,
  Briefcase,
  Check,
  Flame,
  Handshake,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";
import type { Championship, GameId, Player } from "@/lib/lol/types";
import { playerOverall } from "@/lib/lol/players";
import { getTeamBaseBudget } from "@/lib/lol/transfers";
import {
  scoutInterestedBuyers,
  type InterestedBuyerClub,
  type NegotiationLogEntry,
  type SellStance,
} from "@/lib/lol/negotiations";
import {
  evaluateSellRound,
  toNegotiationClubFromSim,
  toNegotiationPlayerFromSim,
  type NegotiationReason,
} from "@/lib/lol/negotiation-engine";
import { CountryFlag } from "./country-flag";
import { TeamLogo } from "./team-logo";

export interface IncomingOfferTarget {
  offerId: string;
  fromTeamName: string;
  amountK: number;
  isBiggerClub?: boolean;
}

export function SellNegotiationModal({
  player,
  sellerTeamName,
  sellerRegion,
  game,
  championships,
  incomingOffer,
  onCompleteSale,
  onRejectIncomingOffer,
  onClose,
}: {
  player: Player;
  sellerTeamName: string;
  sellerRegion: string;
  game: GameId;
  championships: Championship[];
  incomingOffer?: IncomingOfferTarget;
  onCompleteSale: (params: {
    playerIgn: string;
    buyerTeamName: string;
    amountK: number;
    sellOnPct?: number;
    bonusK?: number;
    offerId?: string;
    isLoan?: boolean;
    loanOptionBuyFeeK?: number;
  }) => void;
  onRejectIncomingOffer?: (offerId: string) => void;
  onClose: () => void;
}) {
  const ovr = Math.round(playerOverall(player));

  const scoutedBuyers = useMemo(() => {
    if (incomingOffer) {
      let logo: string | undefined;
      let region = "CBLOL";
      let tag = incomingOffer.fromTeamName.slice(0, 3).toUpperCase();
      let realBudgetK = Math.round(incomingOffer.amountK * 1.45);
      for (const c of championships) {
        if ((c.game ?? "lol") !== game) continue;
        const found = [...c.teams, ...(c.serieB?.teams ?? [])].find(
          (t) => t.name.trim().toLowerCase() === incomingOffer.fromTeamName.trim().toLowerCase(),
        );
        if (found) {
          logo = found.logo;
          tag = found.tag;
          region = found.region || c.region || "CBLOL";
          realBudgetK = Math.max(
            incomingOffer.amountK,
            getTeamBaseBudget(found, region, false, false, undefined, game),
          );
          break;
        }
      }
      const urgency: "alta" | "media" | "baixa" =
        ovr >= 85 || incomingOffer.isBiggerClub ? "alta" : "media";
      const maxWillingK = Math.min(
        Math.round((realBudgetK * 0.85) / 10) * 10,
        Math.round((incomingOffer.amountK * (urgency === "alta" ? 1.32 : 1.18)) / 10) * 10,
      );
      const single: InterestedBuyerClub = {
        teamName: incomingOffer.fromTeamName,
        teamTag: tag,
        teamLogo: logo,
        region,
        strength: 80,
        realBudgetK,
        initialOfferK: incomingOffer.amountK,
        maxWillingK: Math.max(incomingOffer.amountK, maxWillingK),
        urgency,
        reason: "Enviou proposta oficial diretamente ao seu escritório pelo passe do jogador.",
      };
      return [single];
    }
    return scoutInterestedBuyers({
      player,
      sellerTeamName,
      sellerRegion,
      game,
      championships,
    });
  }, [incomingOffer, player, sellerTeamName, sellerRegion, game, championships, ovr]);

  const [activeBuyer, setActiveBuyer] = useState<InterestedBuyerClub | null>(
    incomingOffer ? scoutedBuyers[0] ?? null : null,
  );
  const [dealType, setDealType] = useState<"permanent" | "loan">("permanent");
  const [currentOfferK, setCurrentOfferK] = useState<number>(incomingOffer?.amountK ?? 0);
  const [askingPriceK, setAskingPriceK] = useState<number>(
    incomingOffer ? Math.round((incomingOffer.amountK * 1.18) / 10) * 10 : 0,
  );
  const [loanOptionFeeK, setLoanOptionFeeK] = useState<number>(
    incomingOffer ? Math.round((incomingOffer.amountK * 1.1) / 10) * 10 : 0,
  );
  const [sellOnPct, setSellOnPct] = useState<0 | 10 | 15 | 20>(0);
  const [performanceBonusK, setPerformanceBonusK] = useState<0 | 150 | 300>(0);
  const [stance, setStance] = useState<SellStance>("firm");
  const [patience, setPatience] = useState<number>(100);
  const [round, setRound] = useState<number>(1);
  const [status, setStatus] = useState<"open" | "accepted_counter" | "walkout">("open");
  const [lastReasons, setLastReasons] = useState<NegotiationReason[]>([]);
  const [lastSuggestion, setLastSuggestion] = useState<string>("");
  const [log, setLog] = useState<NegotiationLogEntry[]>(() =>
    incomingOffer
      ? [
          {
            id: "init",
            round: 0,
            actor: "club",
            speakerName: `GM · ${incomingOffer.fromTeamName}`,
            text: `Temos interesse real em ${player.ign}. Nossa oferta inicial é de $${incomingOffer.amountK}k à vista pelo passe. Podemos fechar ou negociar condições.`,
            meta: `Oferta inicial: $${incomingOffer.amountK}k`,
          },
        ]
      : [],
  );

  const openTableWith = (buyer: InterestedBuyerClub) => {
    setActiveBuyer(buyer);
    setDealType("permanent");
    setCurrentOfferK(buyer.initialOfferK);
    setAskingPriceK(Math.round((buyer.initialOfferK * 1.18) / 10) * 10);
    setLoanOptionFeeK(Math.round((buyer.initialOfferK * 1.1) / 10) * 10);
    setSellOnPct(0);
    setPerformanceBonusK(0);
    setStance("firm");
    setPatience(100);
    setRound(1);
    setStatus("open");
    setLastReasons([]);
    setLastSuggestion("");
    setLog([
      {
        id: `init-${buyer.teamName}`,
        round: 0,
        actor: "club",
        speakerName: `GM · ${buyer.teamName}`,
        text: `${buyer.reason} Podemos abrir a negociação por ${player.ign} em $${buyer.initialOfferK}k à vista (orçamento de mercado ~$${buyer.realBudgetK}k). Qual é a pedida da ${sellerTeamName}?`,
        meta: `Oferta inicial: $${buyer.initialOfferK}k · Caixa comprador: $${buyer.realBudgetK}k`,
      },
    ]);
  };

  const handleSendCounter = () => {
    if (!activeBuyer || status !== "open") return;
    const negPlayer = toNegotiationPlayerFromSim({ player, region: sellerRegion });
    const sellerClub = toNegotiationClubFromSim({
      team: { id: sellerTeamName, name: sellerTeamName, tag: sellerTeamName.slice(0, 3).toUpperCase() },
      region: sellerRegion,
      targetRole: player.role,
    });
    const buyerClub = toNegotiationClubFromSim({
      team: {
        id: activeBuyer.teamName,
        name: activeBuyer.teamName,
        tag: activeBuyer.teamTag,
        budget: activeBuyer.realBudgetK,
      },
      region: activeBuyer.region,
      targetRole: player.role,
      transferBudgetOverrideK: activeBuyer.realBudgetK,
    });

    const evalRes = evaluateSellRound(
      {
        mode: "simulator",
        seed: `sell:${sellerTeamName}:${activeBuyer.teamName}:${player.ign}`,
        player: negPlayer,
        seller: sellerClub,
        buyer: buyerClub,
        initialOfferK: currentOfferK,
        urgency: activeBuyer.urgency,
        window: {
          phase: "offseason",
          deadlineUrgency: 0.25,
          currentStep: round,
          splitLabel: "Janela Atual",
        },
      },
      {
        askingPriceK,
        sellOnPct,
        performanceBonusK,
        stance,
        dealType,
        loanOptionFeeK: dealType === "loan" ? loanOptionFeeK : undefined,
      },
      {
        currentOfferK,
        round,
        currentPatience: patience,
      },
    );

    const stanceLabel =
      stance === "ultimatum" ? "Ultimato" : stance === "firm" ? "Firme" : "Flexível";
    const userMeta = [
      dealType === "loan" ? `Empréstimo (opção $${loanOptionFeeK}k)` : `Pedida: $${askingPriceK}k`,
      sellOnPct > 0 ? `${sellOnPct}% revenda` : null,
      performanceBonusK > 0 ? `+$${performanceBonusK}k bônus` : null,
      `Postura: ${stanceLabel}`,
    ]
      .filter(Boolean)
      .join(" · ");

    const userEntry: NegotiationLogEntry = {
      id: `u-${round}`,
      round,
      actor: "user",
      speakerName: `Diretoria · ${sellerTeamName}`,
      text:
        stance === "ultimatum"
          ? `Palavra final por ${player.ign}: $${askingPriceK}k. Pegar ou largar.`
          : `Queremos $${askingPriceK}k por ${player.ign}${
              sellOnPct > 0 ? `, mantendo ${sellOnPct}% de revenda futura` : ""
            }${
              performanceBonusK > 0 ? ` e bônus de +$${performanceBonusK}k por metas` : ""
            }.`,
      meta: userMeta,
    };

    const gmEntry: NegotiationLogEntry = {
      id: `g-${round}`,
      round,
      actor: "club",
      speakerName: `GM · ${activeBuyer.teamName} (${evalRes.mood})`,
      text: evalRes.quote,
      meta: evalRes.primaryReason,
    };

    setLog((prev) => [...prev, userEntry, gmEntry]);
    setPatience(evalRes.nextPatience);
    setCurrentOfferK(evalRes.nextOfferK);
    setLastReasons(evalRes.reasons);
    setLastSuggestion(evalRes.suggestion);
    setRound((r) => r + 1);

    if (evalRes.decision === "accept") {
      setStatus("accepted_counter");
    } else if (evalRes.decision === "walkout") {
      setStatus("walkout");
    } else {
      setAskingPriceK(
        Math.max(
          evalRes.nextOfferK + 20,
          Math.round(((evalRes.nextOfferK + askingPriceK) / 2) / 10) * 10,
        ),
      );
    }
  };

  const handleCloseDeal = (finalAmountK: number) => {
    if (!activeBuyer) return;
    onCompleteSale({
      playerIgn: player.ign,
      buyerTeamName: activeBuyer.teamName,
      amountK: finalAmountK,
      sellOnPct: status === "accepted_counter" ? sellOnPct : 0,
      bonusK: status === "accepted_counter" ? performanceBonusK : 0,
      offerId: incomingOffer?.offerId,
      isLoan: dealType === "loan",
      loanOptionBuyFeeK: dealType === "loan" ? loanOptionFeeK : undefined,
    });
    onClose();
  };

  if (typeof document === "undefined") return null;

  const patienceColor =
    patience >= 65 ? "bg-emerald-400" : patience >= 35 ? "bg-amber-400" : "bg-red-500";

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/85 p-2 sm:p-4 backdrop-blur-sm animate-in fade-in"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden border-2 border-gold bg-ink shadow-[0_24px_60px_rgba(0,0,0,0.92)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-gold/30 bg-gradient-to-r from-blood/35 via-ink to-gold/10 px-4 py-3.5 sm:px-5">
          <div className="flex items-center gap-3">
            {activeBuyer && !incomingOffer ? (
              <button
                type="button"
                onClick={() => setActiveBuyer(null)}
                className="border border-white/15 p-1.5 text-muted-foreground hover:border-gold hover:text-gold"
                title="Voltar aos clubes interessados"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            ) : null}
            <div>
              <div className="flex items-center gap-2">
                <Briefcase className="h-4 w-4 text-gold" />
                <h3 className="font-display text-base font-extrabold uppercase tracking-wider text-bone">
                  Mesa de Venda · {player.ign}
                </h3>
                <CountryFlag code={player.country} size="xs" />
              </div>
              <p className="font-mono text-[11px] text-muted-foreground">
                {player.role.toUpperCase()} · OVR <strong className="text-gold">{ovr}</strong> ·{" "}
                {player.age ?? 22} anos · Clube: {sellerTeamName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="border border-border p-1 text-muted-foreground hover:border-gold hover:text-bone"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {!activeBuyer ? (
            <div className="space-y-3">
              <div className="border border-gold/25 bg-card/50 px-3.5 py-2.5 text-xs text-muted-foreground">
                Consultamos o mercado global por <strong className="text-bone">{player.ign}</strong>.
                Os tetos abaixo refletem o <strong className="text-gold">orçamento real</strong> e o limite de imports de cada clube interessado.
              </div>
              {scoutedBuyers.length === 0 ? (
                <div className="border border-border bg-black/40 p-6 text-center text-xs text-muted-foreground">
                  Nenhum clube apresentou interesse viável por {player.ign} nesta janela (verifique orçamento ou limite de imports dos compradores).
                </div>
              ) : (
                <div className="space-y-2.5">
                  {scoutedBuyers.map((b) => (
                    <div
                      key={b.teamName}
                      className="flex flex-wrap items-center justify-between gap-3 border border-border bg-card/40 p-3.5 transition hover:border-gold/60"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <TeamLogo
                          team={{ id: b.teamName, name: b.teamName, tag: b.teamTag, logo: b.teamLogo }}
                          size={34}
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-bone">{b.teamName}</span>
                            <span className="bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                              {b.region}
                            </span>
                            <span className="border border-gold/35 bg-gold/10 px-1.5 py-0.5 font-mono text-[10px] text-gold">
                              Caixa: ${b.realBudgetK}k
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-muted-foreground">{b.reason}</p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-3">
                        <div className="text-right font-mono">
                          <div className="text-[10px] uppercase text-muted-foreground">Oferta Inicial</div>
                          <div className="text-sm font-extrabold text-emerald-400">
                            ${b.initialOfferK}k
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => openTableWith(b)}
                          className="inline-flex items-center gap-1.5 border border-gold bg-gold/15 px-3 py-2 text-xs font-bold uppercase tracking-wider text-gold hover:bg-gold hover:text-ink"
                        >
                          <Handshake className="h-3.5 w-3.5" /> Abrir Mesa
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {/* Status + Paciência do GM */}
              <div className="flex flex-wrap items-center justify-between gap-3 border border-gold/30 bg-black/50 p-3">
                <div className="flex items-center gap-2.5">
                  <TeamLogo
                    team={{
                      id: activeBuyer.teamName,
                      name: activeBuyer.teamName,
                      tag: activeBuyer.teamTag,
                      logo: activeBuyer.teamLogo,
                    }}
                    size={28}
                  />
                  <div>
                    <div className="text-xs font-bold text-bone">{activeBuyer.teamName}</div>
                    <div className="font-mono text-[10px] text-muted-foreground">
                      Oferta na mesa:{" "}
                      <strong className="text-emerald-400">${currentOfferK}k</strong> · Caixa real: ${activeBuyer.realBudgetK}k · Rodada {round}
                    </div>
                  </div>
                </div>
                <div className="w-40 space-y-1">
                  <div className="flex justify-between font-mono text-[10px]">
                    <span className="text-muted-foreground">Paciência do GM</span>
                    <span className="font-bold text-bone">{patience}%</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className={`h-full transition-all duration-300 ${patienceColor}`}
                      style={{ width: `${patience}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Histórico */}
              <div className="max-h-44 space-y-2 overflow-y-auto border border-border bg-black/45 p-3">
                {log.map((entry) => (
                  <div
                    key={entry.id}
                    className={`border px-3 py-2 text-xs ${
                      entry.actor === "user"
                        ? "ml-6 border-gold/40 bg-gold/10"
                        : "mr-6 border-border bg-white/[0.03]"
                    }`}
                  >
                    <div className="flex items-center justify-between font-mono text-[10px] uppercase">
                      <span className={entry.actor === "user" ? "font-bold text-gold" : "font-bold text-emerald-400"}>
                        {entry.speakerName}
                      </span>
                      {entry.round > 0 && <span className="text-muted-foreground">Rodada {entry.round}</span>}
                    </div>
                    <p className="mt-1 leading-relaxed text-bone/90">“{entry.text}”</p>
                    {entry.meta && <p className="mt-1 font-mono text-[10px] text-muted-foreground">{entry.meta}</p>}
                  </div>
                ))}
              </div>

              {/* Motivos ponderados + Sugestão */}
              {lastReasons.length > 0 && (
                <div className="border border-gold/25 bg-card/40 p-3 space-y-1.5 text-[11px]">
                  {lastReasons.map((r, i) => (
                    <div key={i} className="flex items-start justify-between gap-2">
                      <span className="inline-flex items-start gap-1.5">
                        {r.impact === "positive" ? (
                          <TrendingUp className="mt-0.5 h-3.5 w-3.5 text-emerald-400 shrink-0" />
                        ) : r.impact === "negative" ? (
                          <TrendingDown className="mt-0.5 h-3.5 w-3.5 text-red-400 shrink-0" />
                        ) : (
                          <AlertCircle className="mt-0.5 h-3.5 w-3.5 text-amber-400 shrink-0" />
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
                  {lastSuggestion && (
                    <p className="pt-1 text-amber-200/90">
                      <strong>Sugestão:</strong> {lastSuggestion}
                    </p>
                  )}
                </div>
              )}

              {/* Controles */}
              {status === "open" ? (
                <div className="space-y-3 border border-border bg-card/40 p-3.5">
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        { id: "permanent", label: "Venda Definitiva" },
                        { id: "loan", label: "Empréstimo c/ Opção" },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setDealType(m.id)}
                        className={`border py-1.5 text-[11px] font-bold uppercase ${
                          dealType === m.id
                            ? "border-gold bg-gold/20 text-gold"
                            : "border-border bg-black/40 text-muted-foreground"
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-mono">
                      <span className="text-muted-foreground">
                        {dealType === "loan" ? "Taxa imediata de empréstimo:" : "Valor pedido à vista:"}
                      </span>
                      <strong className="text-emerald-400 text-sm">${askingPriceK}k</strong>
                    </div>
                    <input
                      type="range"
                      min={currentOfferK}
                      max={Math.round((currentOfferK * 2.0) / 10) * 10}
                      step={10}
                      value={askingPriceK}
                      onChange={(e) => setAskingPriceK(Number(e.target.value))}
                      className="w-full cursor-pointer accent-amber-400"
                    />
                  </div>

                  {dealType === "loan" && (
                    <div className="space-y-1">
                      <div className="flex justify-between font-mono text-xs">
                        <span className="text-muted-foreground">Opção de Compra (Fim do Split):</span>
                        <strong className="text-gold">${loanOptionFeeK}k</strong>
                      </div>
                      <input
                        type="range"
                        min={currentOfferK}
                        max={Math.round((currentOfferK * 2.2) / 10) * 10}
                        step={10}
                        value={loanOptionFeeK}
                        onChange={(e) => setLoanOptionFeeK(Number(e.target.value))}
                        className="w-full accent-amber-400"
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <span className="font-mono text-[10px] uppercase text-muted-foreground">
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

                    <div className="space-y-1">
                      <span className="font-mono text-[10px] uppercase text-muted-foreground">
                        Bônus por Título / Metas
                      </span>
                      <div className="grid grid-cols-3 gap-1">
                        {([0, 150, 300] as const).map((b) => (
                          <button
                            key={b}
                            type="button"
                            onClick={() => setPerformanceBonusK(b)}
                            className={`border py-1 font-mono text-[10px] font-bold ${
                              performanceBonusK === b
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

                  <div className="space-y-1">
                    <span className="font-mono text-[10px] uppercase text-muted-foreground">
                      Postura na Negociação
                    </span>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: "flexible", label: "Flexível" },
                          { id: "firm", label: "Firme" },
                          { id: "ultimatum", label: "Ultimato" },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setStance(opt.id)}
                          className={`border px-2 py-1.5 font-mono text-[10px] font-bold uppercase transition ${
                            stance === opt.id
                              ? opt.id === "ultimatum"
                                ? "border-blood bg-blood/30 text-bone"
                                : "border-gold bg-gold/20 text-gold"
                              : "border-border bg-black/40 text-muted-foreground"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : status === "accepted_counter" ? (
                <div className="border-2 border-emerald-500/60 bg-emerald-950/30 p-3.5 text-xs text-emerald-200 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-bold uppercase tracking-wider text-emerald-300">
                      ✅ Contraproposta Aceita pela {activeBuyer.teamName}!
                    </div>
                    <p className="mt-0.5 text-[11px] text-emerald-200/80">
                      Valor fechado: <strong>${currentOfferK}k</strong>
                      {sellOnPct > 0 ? ` · ${sellOnPct}% revenda` : ""}
                      {performanceBonusK > 0 ? ` · +$${performanceBonusK}k bônus` : ""}.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCloseDeal(currentOfferK)}
                    className="inline-flex items-center gap-1.5 bg-emerald-500 px-4 py-2 text-xs font-bold uppercase text-ink hover:bg-emerald-400"
                  >
                    <Check className="h-4 w-4" /> Assinar Venda
                  </button>
                </div>
              ) : (
                <div className="border-2 border-blood bg-blood/20 p-3.5 text-xs text-bone flex items-center gap-2.5">
                  <ShieldAlert className="h-5 w-5 shrink-0 text-red-400" />
                  <div>
                    <strong>Negociação encerrada:</strong> A {activeBuyer.teamName} retirou a proposta da mesa.
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        {activeBuyer && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gold/30 bg-black/60 px-4 py-3 sm:px-5">
            <button
              type="button"
              onClick={() => {
                if (incomingOffer && onRejectIncomingOffer) {
                  onRejectIncomingOffer(incomingOffer.offerId);
                }
                onClose();
              }}
              className="border border-blood bg-blood/20 px-3 py-1.5 text-xs font-bold uppercase text-red-300 hover:bg-blood/35"
            >
              {incomingOffer ? "Recusar Proposta" : "Encerrar"}
            </button>

            {status === "open" && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCloseDeal(currentOfferK)}
                  className="inline-flex items-center gap-1.5 border border-emerald-500/60 bg-emerald-500/20 px-3.5 py-1.5 text-xs font-bold uppercase text-emerald-200 hover:bg-emerald-500/30"
                >
                  <Check className="h-3.5 w-3.5" /> Aceitar ${currentOfferK}k Agora
                </button>
                <button
                  type="button"
                  onClick={handleSendCounter}
                  className="inline-flex items-center gap-1.5 bg-gold px-4 py-1.5 text-xs font-bold uppercase text-ink hover:bg-amber-300"
                >
                  <Flame className="h-3.5 w-3.5" /> Enviar Contraproposta
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
