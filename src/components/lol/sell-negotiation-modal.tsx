import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, Briefcase, Check, Flame, Handshake, ShieldAlert, X } from "lucide-react";
import type { Championship, GameId, Player } from "@/lib/lol/types";
import { playerOverall } from "@/lib/lol/players";
import {
  evaluateSellNegotiationRound,
  scoutInterestedBuyers,
  type InterestedBuyerClub,
  type NegotiationLogEntry,
  type SellStance,
} from "@/lib/lol/negotiations";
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
  /** Se presente, abre direto na mesa com o clube que enviou a proposta. */
  incomingOffer?: IncomingOfferTarget;
  onCompleteSale: (params: {
    playerIgn: string;
    buyerTeamName: string;
    amountK: number;
    sellOnPct?: number;
    bonusK?: number;
    offerId?: string;
  }) => void;
  onRejectIncomingOffer?: (offerId: string) => void;
  onClose: () => void;
}) {
  const ovr = Math.round(playerOverall(player));

  const scoutedBuyers = useMemo(() => {
    if (incomingOffer) {
      // Procura o clube comprador nas ligas para pegar logo/região/força reais
      let logo: string | undefined;
      let region = "Liga";
      let tag = incomingOffer.fromTeamName.slice(0, 3).toUpperCase();
      for (const c of championships) {
        if ((c.game ?? "lol") !== game) continue;
        const found = [...c.teams, ...(c.serieB?.teams ?? [])].find(
          (t) => t.name.trim().toLowerCase() === incomingOffer.fromTeamName.trim().toLowerCase(),
        );
        if (found) {
          logo = found.logo;
          tag = found.tag;
          region = found.region || c.region || "Liga";
          break;
        }
      }
      const urgency: "alta" | "media" | "baixa" =
        ovr >= 85 || incomingOffer.isBiggerClub ? "alta" : "media";
      const maxWillingK = Math.round((incomingOffer.amountK * (urgency === "alta" ? 1.32 : 1.2)) / 10) * 10;
      const single: InterestedBuyerClub = {
        teamName: incomingOffer.fromTeamName,
        teamTag: tag,
        teamLogo: logo,
        region,
        strength: 80,
        initialOfferK: incomingOffer.amountK,
        maxWillingK,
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
  const [currentOfferK, setCurrentOfferK] = useState<number>(
    incomingOffer?.amountK ?? 0,
  );
  const [askingPriceK, setAskingPriceK] = useState<number>(
    incomingOffer ? Math.round((incomingOffer.amountK * 1.2) / 10) * 10 : 0,
  );
  const [sellOnPct, setSellOnPct] = useState<0 | 10 | 20>(0);
  const [performanceBonusK, setPerformanceBonusK] = useState<0 | 150 | 300>(0);
  const [stance, setStance] = useState<SellStance>("firm");
  const [patience, setPatience] = useState<number>(100);
  const [round, setRound] = useState<number>(1);
  const [status, setStatus] = useState<"open" | "accepted_counter" | "walkout">("open");
  const [log, setLog] = useState<NegotiationLogEntry[]>(() =>
    incomingOffer
      ? [
          {
            id: "init",
            round: 0,
            actor: "club",
            speakerName: `GM · ${incomingOffer.fromTeamName}`,
            text: `Temos interesse real em ${player.ign}. Nossa oferta inicial é de $${incomingOffer.amountK}k à vista pelo passe. Podemos fechar ou conversar sobre condições.`,
            meta: `Oferta inicial: $${incomingOffer.amountK}k`,
          },
        ]
      : [],
  );

  const openTableWith = (buyer: InterestedBuyerClub) => {
    setActiveBuyer(buyer);
    setCurrentOfferK(buyer.initialOfferK);
    setAskingPriceK(Math.round((buyer.initialOfferK * 1.2) / 10) * 10);
    setSellOnPct(0);
    setPerformanceBonusK(0);
    setStance("firm");
    setPatience(100);
    setRound(1);
    setStatus("open");
    setLog([
      {
        id: `init-${buyer.teamName}`,
        round: 0,
        actor: "club",
        speakerName: `GM · ${buyer.teamName}`,
        text: `${buyer.reason} Podemos abrir a negociação por ${player.ign} em $${buyer.initialOfferK}k à vista. Qual é a pedida da ${sellerTeamName}?`,
        meta: `Oferta inicial: $${buyer.initialOfferK}k`,
      },
    ]);
  };

  const handleSendCounter = () => {
    if (!activeBuyer || status !== "open") return;
    const stanceLabel =
      stance === "ultimatum" ? "Ultimato" : stance === "firm" ? "Firme" : "Flexível";
    const userMeta = [
      `Pedida: $${askingPriceK}k`,
      sellOnPct > 0 ? `${sellOnPct}% revenda` : null,
      performanceBonusK > 0 ? `+$${performanceBonusK}k metas` : null,
      `Postura: ${stanceLabel}`,
    ]
      .filter(Boolean)
      .join(" · ");

    const evalRes = evaluateSellNegotiationRound({
      buyerName: activeBuyer.teamName,
      playerIgn: player.ign,
      currentOfferK,
      maxWillingK: activeBuyer.maxWillingK,
      urgency: activeBuyer.urgency,
      counter: {
        askingPriceK,
        sellOnPct,
        performanceBonusK,
        stance,
      },
      round,
      currentPatience: patience,
    });

    const userEntry: NegotiationLogEntry = {
      id: `u-${round}`,
      round,
      actor: "user",
      speakerName: `Diretoria · ${sellerTeamName}`,
      text:
        stance === "ultimatum"
          ? `Nossa palavra final por ${player.ign} é $${askingPriceK}k. Pegar ou largar.`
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
      text: evalRes.gmQuote,
      meta: evalRes.reasoning,
    };

    setLog((prev) => [...prev, userEntry, gmEntry]);
    setPatience(evalRes.nextPatience);
    setCurrentOfferK(evalRes.nextOfferK);
    setRound((r) => r + 1);

    if (evalRes.decision === "accept") {
      setStatus("accepted_counter");
    } else if (evalRes.decision === "walkout") {
      setStatus("walkout");
    } else {
      // Ajusta sugestão de pedida entre a nova oferta e a pedida anterior
      setAskingPriceK(
        Math.max(evalRes.nextOfferK + 20, Math.round(((evalRes.nextOfferK + askingPriceK) / 2) / 10) * 10),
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
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm animate-in fade-in"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-gold/45 bg-[#0b0e16] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 bg-gradient-to-r from-emerald-500/15 via-transparent to-gold/10 px-5 py-3.5">
          <div className="flex items-center gap-3">
            {activeBuyer && !incomingOffer ? (
              <button
                type="button"
                onClick={() => setActiveBuyer(null)}
                className="rounded-lg border border-white/10 p-1.5 text-muted-foreground hover:border-gold hover:text-gold"
                title="Voltar aos clubes interessados"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            ) : null}
            <div>
              <div className="flex items-center gap-2">
                <Briefcase className="h-4 w-4 text-emerald-400" />
                <h3 className="font-display text-base font-extrabold uppercase tracking-wider text-white">
                  Sala de Negociação de Venda · {player.ign}
                </h3>
                <CountryFlag code={player.country} size="xs" />
              </div>
              <p className="font-mono text-[11px] text-muted-foreground">
                {player.role.toUpperCase()} · OVR <strong className="text-gold">{ovr}</strong> ·{" "}
                {player.age ?? 22} anos · Clube atual: {sellerTeamName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-muted-foreground hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {!activeBuyer ? (
            /* Passo 1: Vitrine de clubes interessados */
            <div className="space-y-3">
              <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-xs text-muted-foreground">
                Consultamos o mercado global por <strong className="text-white">{player.ign}</strong>.
                Escolha um clube abaixo para abrir a mesa de negociação, fazer contrapropostas e incluir cláusulas de venda.
              </div>
              {scoutedBuyers.length === 0 ? (
                <div className="rounded-xl border border-white/10 bg-black/30 p-6 text-center text-xs text-muted-foreground">
                  Nenhum clube apresentou interesse imediato por {player.ign} nesta janela (verifique limite de imports ou nível dos elencos).
                </div>
              ) : (
                <div className="space-y-2.5">
                  {scoutedBuyers.map((b) => (
                    <div
                      key={b.teamName}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3.5 transition hover:border-emerald-400/50"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <TeamLogo
                          team={{ id: b.teamName, name: b.teamName, tag: b.teamTag, logo: b.teamLogo }}
                          size={34}
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-white">{b.teamName}</span>
                            <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                              {b.region}
                            </span>
                            <span
                              className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                                b.urgency === "alta"
                                  ? "bg-emerald-500/20 text-emerald-300"
                                  : b.urgency === "media"
                                    ? "bg-amber-500/20 text-amber-300"
                                    : "bg-white/10 text-muted-foreground"
                              }`}
                            >
                              Interesse {b.urgency}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-muted-foreground">{b.reason}</p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-3">
                        <div className="text-right font-mono">
                          <div className="text-[10px] uppercase text-muted-foreground">Oferta Inicial</div>
                          <div className="text-sm font-extrabold text-emerald-300">
                            ${b.initialOfferK}k
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => openTableWith(b)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/60 bg-emerald-500/20 px-3 py-2 text-xs font-bold uppercase tracking-wider text-emerald-200 hover:bg-emerald-500/30"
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
            /* Passo 2: Mesa de Negociação Multi-Rodadas */
            <div className="space-y-4">
              {/* Barra de status + Paciência do GM */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/40 p-3">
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
                    <div className="text-xs font-bold text-white">{activeBuyer.teamName}</div>
                    <div className="font-mono text-[10px] text-muted-foreground">
                      Oferta na mesa:{" "}
                      <strong className="text-emerald-300">${currentOfferK}k à vista</strong> · Rodada {round}
                    </div>
                  </div>
                </div>
                <div className="w-44 space-y-1">
                  <div className="flex justify-between font-mono text-[10px]">
                    <span className="text-muted-foreground">Paciência do GM</span>
                    <span className="font-bold text-white">{patience}%</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className={`h-full transition-all duration-300 ${patienceColor}`}
                      style={{ width: `${patience}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Histórico da Mesa (Chat) */}
              <div className="max-h-48 space-y-2 overflow-y-auto rounded-xl border border-white/10 bg-black/35 p-3">
                {log.map((entry) => (
                  <div
                    key={entry.id}
                    className={`rounded-lg border px-3 py-2 text-xs ${
                      entry.actor === "user"
                        ? "ml-6 border-gold/35 bg-gold/10"
                        : "mr-6 border-white/10 bg-white/[0.04]"
                    }`}
                  >
                    <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider">
                      <span className={entry.actor === "user" ? "font-bold text-gold" : "font-bold text-emerald-300"}>
                        {entry.speakerName}
                      </span>
                      {entry.round > 0 ? (
                        <span className="text-muted-foreground">Rodada {entry.round}</span>
                      ) : null}
                    </div>
                    <p className="mt-1 leading-relaxed text-white/90">“{entry.text}”</p>
                    {entry.meta ? (
                      <p className="mt-1 font-mono text-[10px] text-muted-foreground">{entry.meta}</p>
                    ) : null}
                  </div>
                ))}
              </div>

              {/* Controles de Contraproposta */}
              {status === "open" ? (
                <div className="space-y-3 rounded-xl border border-white/10 bg-white/[0.02] p-3.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-gold font-mono">
                    Montar Contraproposta ao GM da {activeBuyer.teamName}
                  </div>

                  {/* Valor Pedido */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-mono">
                      <span className="text-muted-foreground">Valor pedido à vista:</span>
                      <strong className="text-emerald-300 text-sm">${askingPriceK}k</strong>
                    </div>
                    <input
                      type="range"
                      min={currentOfferK}
                      max={Math.round((currentOfferK * 2.1) / 10) * 10}
                      step={10}
                      value={askingPriceK}
                      onChange={(e) => setAskingPriceK(Number(e.target.value))}
                      className="w-full cursor-pointer accent-gold"
                    />
                    <div className="flex justify-between font-mono text-[10px] text-muted-foreground">
                      <button
                        type="button"
                        onClick={() => setAskingPriceK(Math.round((currentOfferK * 1.1) / 10) * 10)}
                        className="hover:text-gold"
                      >
                        +10% (${Math.round((currentOfferK * 1.1) / 10) * 10}k)
                      </button>
                      <button
                        type="button"
                        onClick={() => setAskingPriceK(Math.round((currentOfferK * 1.25) / 10) * 10)}
                        className="hover:text-gold"
                      >
                        +25% (${Math.round((currentOfferK * 1.25) / 10) * 10}k)
                      </button>
                      <button
                        type="button"
                        onClick={() => setAskingPriceK(Math.round((currentOfferK * 1.5) / 10) * 10)}
                        className="hover:text-gold"
                      >
                        +50% (${Math.round((currentOfferK * 1.5) / 10) * 10}k)
                      </button>
                    </div>
                  </div>

                  {/* Cláusulas: % Revenda + Bônus por Metas */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <span className="font-mono text-[10px] uppercase text-muted-foreground">
                        Cláusula de Revenda Futura
                      </span>
                      <div className="grid grid-cols-3 gap-1">
                        {([0, 10, 20] as const).map((pct) => (
                          <button
                            key={pct}
                            type="button"
                            onClick={() => setSellOnPct(pct)}
                            className={`rounded border py-1 font-mono text-[10px] font-bold ${
                              sellOnPct === pct
                                ? "border-gold bg-gold/20 text-gold"
                                : "border-white/10 bg-black/30 text-muted-foreground hover:text-white"
                            }`}
                          >
                            {pct === 0 ? "0%" : `${pct}%`}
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
                            className={`rounded border py-1 font-mono text-[10px] font-bold ${
                              performanceBonusK === b
                                ? "border-emerald-400 bg-emerald-500/20 text-emerald-300"
                                : "border-white/10 bg-black/30 text-muted-foreground hover:text-white"
                            }`}
                          >
                            {b === 0 ? "Sem" : `+$${b}k`}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Postura na Mesa */}
                  <div className="space-y-1">
                    <span className="font-mono text-[10px] uppercase text-muted-foreground">
                      Postura na Negociação
                    </span>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: "flexible", label: "Flexível (menos desgaste)" },
                          { id: "firm", label: "Firme (puxa mais valor)" },
                          { id: "ultimatum", label: "Ultimato (tudo ou nada)" },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setStance(opt.id)}
                          className={`rounded-lg border px-2 py-1.5 font-mono text-[10px] font-bold transition ${
                            stance === opt.id
                              ? opt.id === "ultimatum"
                                ? "border-red-500 bg-red-500/20 text-red-300"
                                : "border-gold bg-gold/20 text-gold"
                              : "border-white/10 bg-black/30 text-muted-foreground hover:text-white"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : status === "accepted_counter" ? (
                <div className="rounded-xl border border-emerald-500/50 bg-emerald-950/30 p-3.5 text-xs text-emerald-200 flex items-center justify-between gap-3">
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
                    className="shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-emerald-400 bg-emerald-500/25 px-4 py-2 text-xs font-bold uppercase text-emerald-200 hover:bg-emerald-500/35"
                  >
                    <Check className="h-4 w-4" /> Assinar Venda
                  </button>
                </div>
              ) : (
                <div className="rounded-xl border border-red-500/40 bg-red-950/25 p-3.5 text-xs text-red-200 flex items-center gap-2.5">
                  <ShieldAlert className="h-5 w-5 shrink-0 text-red-400" />
                  <div>
                    <strong>Negociação encerrada:</strong> A {activeBuyer.teamName} retirou a proposta da mesa.
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        {activeBuyer ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-black/40 px-5 py-3">
            <button
              type="button"
              onClick={() => {
                if (incomingOffer && onRejectIncomingOffer) {
                  onRejectIncomingOffer(incomingOffer.offerId);
                }
                onClose();
              }}
              className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs font-bold uppercase text-red-300 hover:bg-red-500/20"
            >
              {incomingOffer ? "Recusar Proposta" : "Encerrar"}
            </button>

            {status === "open" ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCloseDeal(currentOfferK)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/50 bg-emerald-500/20 px-3.5 py-1.5 text-xs font-bold uppercase text-emerald-200 hover:bg-emerald-500/30"
                >
                  <Check className="h-3.5 w-3.5" /> Aceitar ${currentOfferK}k Agora
                </button>
                <button
                  type="button"
                  onClick={handleSendCounter}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-gold bg-gold/20 px-3.5 py-1.5 text-xs font-bold uppercase text-gold hover:bg-gold/30"
                >
                  <Flame className="h-3.5 w-3.5" /> Enviar Contraproposta
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
