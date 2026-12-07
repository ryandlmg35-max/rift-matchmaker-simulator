import { useMemo } from "react";
import { ArrowLeftRight, Check, FastForward, X } from "lucide-react";
import type { Championship, Match, Phase, Team } from "@/lib/lol/types";
import { useStore } from "@/lib/lol/store";
import {
  FRANCHISE_PROMO_SWISS_CONFIG,
  promotionOutcome,
  seriesBottomN,
  seriesFinalists,
  seriesRanking,
} from "@/lib/lol/promotion";
import { simulateForMatch } from "@/lib/lol/momentum";
import { MatchCard } from "./match-card";
import { SwissStageView } from "./swiss-stage-view";
import { TeamLogo } from "./team-logo";
import { ConfirmDialog } from "./confirm-dialog";
import { useConfirm } from "./use-confirm";

function TeamChip({ team, tone }: { team: Team | null; tone: "gold" | "blood" }) {
  if (!team) return null;
  return (
    <span
      className={`inline-flex items-center gap-1.5 border px-2 py-1 ${
        tone === "gold"
          ? "border-gold/40 bg-gold/10 text-bone"
          : "border-blood/40 bg-blood/10 text-bone"
      }`}
    >
      <TeamLogo team={team} size={18} />
      <span className="font-display text-sm uppercase tracking-wider">
        {team.tag || team.name.slice(0, 3)}
      </span>
      <span className="text-[10px] uppercase tracking-widest text-muted-foreground">
        {team.name}
      </span>
    </span>
  );
}

/**
 * Promoção & Rebaixamento Direto (3 sobem · 3 descem):
 * Os 3 últimos da Série A (ou os 3 piores Convidados no modo Franquias) caem direto
 * para a Série B, e os 3 primeiros da Série B sobem direto para a Série A.
 */
export function PromotionSection({ championship }: { championship: Championship }) {
  const { career, setupPromotion, setPromotionResult, updateChampionship } = useStore();
  const { confirm, confirmDialog } = useConfirm();

  const serieB = championship.serieB;
  const finalistsA = useMemo(() => seriesFinalists(championship.phases), [championship.phases]);
  const finalistsB = useMemo(() => (serieB ? seriesFinalists(serieB.phases) : null), [serieB]);
  const championA = finalistsA
    ? (championship.teams.find((t) => t.id === finalistsA.championId) ?? null)
    : null;
  const championB = finalistsB
    ? (serieB?.teams.find((t) => t.id === finalistsB.championId) ?? null)
    : null;

  const franchiseActive = !!championship.franchise?.enabled;
  const bottom3A = useMemo(
    () => seriesBottomN(championship.phases, championship.teams, 3, championship.franchise),
    [championship],
  );
  const top3B = useMemo(() => {
    if (!serieB) return [];
    return seriesRanking(serieB.phases, serieB.teams).slice(0, Math.max(1, bottom3A.length));
  }, [serieB, bottom3A.length]);

  const swapCount = Math.min(bottom3A.length, top3B.length);
  const bothDone = !!finalistsA && !!finalistsB;
  const promotion = championship.promotion;
  const isDirectFormat = promotion?.format === "direct";
  const isSwissPromotion = promotion?.format === "swiss";
  const swissCfg = promotion?.swissConfig ?? FRANCHISE_PROMO_SWISS_CONFIG;
  const outcome =
    promotion && !isDirectFormat
      ? promotionOutcome(promotion.matches, isSwissPromotion ? swissCfg : undefined)
      : null;
  const promotionDone = isDirectFormat || !!outcome;

  const allTeams = [
    ...championship.teams,
    ...(serieB?.teams ?? []),
    ...(championship.formerTeams ?? []),
  ];

  const syntheticSwissPhase = useMemo<Phase | null>(() => {
    if (!promotion || !isSwissPromotion) return null;
    const seededIds = Array.from(
      new Set(
        promotion.matches
          .filter((m) => (m.round ?? 0) === 0)
          .flatMap((m) => [m.teamAId, m.teamBId])
          .filter((x): x is string => !!x),
      ),
    );
    return {
      id: "promotion-swiss",
      name: "Play-In Tier 2 · Fase Suíça",
      kind: "swiss",
      config: swissCfg,
      matches: promotion.matches,
      seededTeamIds: seededIds,
    };
  }, [promotion, isSwissPromotion, swissCfg]);

  const simulateCurrentSwissRound = () => {
    if (!promotion || !isSwissPromotion) return;
    const open = promotion.matches.filter((m) => !m.winnerId && !m.bye && m.teamAId && m.teamBId);
    if (open.length === 0) return;
    const minRound = Math.min(...open.map((m) => m.round ?? 0));
    const roundMatches = open.filter((m) => (m.round ?? 0) === minRound);
    const careerTable = career[championship.game ?? "lol"];
    for (const m of roundMatches) {
      if (!m.teamAId || !m.teamBId) continue;
      const score = simulateForMatch(championship, m, careerTable);
      const winnerId = score.a > score.b ? m.teamAId : m.teamBId;
      setPromotionResult(championship.id, m.id, winnerId, score);
    }
  };

  const discardPromotion = async () => {
    const ok = await confirm({
      title: "Limpar registro de promoção/rebaixamento?",
      message: "O card de promoção será fechado (os elencos atuais permanecem como estão).",
      confirmLabel: "Limpar",
    });
    if (ok) updateChampionship(championship.id, (c) => ({ ...c, promotion: undefined }));
  };

  const directPromotedTeams = (promotion?.directPromotedIds ?? [])
    .map((id) => allTeams.find((t) => t.id === id))
    .filter((t): t is Team => !!t);
  const directRelegatedTeams = (promotion?.directRelegatedIds ?? [])
    .map((id) => allTeams.find((t) => t.id === id))
    .filter((t): t is Team => !!t);

  const winners = isDirectFormat
    ? directPromotedTeams
    : outcome
      ? outcome.qualified.map((id) => allTeams.find((t) => t.id === id)).filter((t): t is Team => !!t)
      : [];
  const losers = isDirectFormat
    ? directRelegatedTeams
    : outcome
      ? outcome.eliminated
          .map((id) => allTeams.find((t) => t.id === id))
          .filter((t): t is Team => !!t)
      : [];

  const renderPromoMatch = (m: Match) => (
    <MatchCard
      championshipId={championship.id}
      teams={allTeams}
      phaseId=""
      match={m}
      onSetResult={(winnerId, score) => setPromotionResult(championship.id, m.id, winnerId, score)}
    />
  );

  return (
    <section className="mt-10 border-t-2 border-gold/20 pt-8">
      <ConfirmDialog {...confirmDialog} />
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <ArrowLeftRight className="h-5 w-5 text-gold" />
        <h2 className="font-display text-2xl uppercase tracking-widest text-gold">
          Promoção & Rebaixamento
        </h2>
        <span className="font-display text-xs uppercase tracking-widest text-muted-foreground">
          {franchiseActive
            ? `${swapCount} piores Convidados caem direto (Fixos 🛡️ imunes) · Top ${swapCount} da Série B sobem direto`
            : "3 últimos da Série A caem direto · Top 3 da Série B sobem direto"}
        </span>
      </div>

      {/* Status das séries */}
      {!bothDone ? (
        <div className="border-2 border-ink bg-card/40 p-4 text-sm">
          <p className="mb-2 text-muted-foreground">
            O acesso e rebaixamento direto abre quando as <span className="text-gold">duas séries</span>{" "}
            tiverem campeão definido.
          </p>
          <div className="flex flex-wrap gap-4 text-xs uppercase tracking-widest">
            <span className={finalistsA ? "text-gold" : "text-muted-foreground"}>
              {finalistsA ? `✔ Série A encerrada (${championA?.name})` : "⏳ Série A em andamento"}
            </span>
            <span className={finalistsB ? "text-blood" : "text-muted-foreground"}>
              {finalistsB ? `✔ Série B encerrada (${championB?.name})` : "⏳ Série B em andamento"}
            </span>
          </div>
        </div>
      ) : null}

      {/* Prévia antes de aplicar */}
      {bothDone && !promotion ? (
        <div className="border-2 border-ink bg-card/40 p-4">
          {swapCount >= 1 ? (
            <>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <div className="mb-2 font-display text-xs uppercase tracking-widest text-blood">
                    {franchiseActive
                      ? `⬇️ Rebaixamento Direto (${swapCount} piores Convidados da Série A)`
                      : `⬇️ Rebaixamento Direto (${swapCount} últimos da Série A)`}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {bottom3A.slice(0, swapCount).map((t) => (
                      <TeamChip key={t.id} team={t} tone="blood" />
                    ))}
                  </div>
                </div>
                <div>
                  <div className="mb-2 font-display text-xs uppercase tracking-widest text-gold">
                    ⬆️ Acesso Direto (Top {swapCount} da Série B)
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {top3B.slice(0, swapCount).map((t) => (
                      <TeamChip key={t.id} team={t} tone="gold" />
                    ))}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setupPromotion(championship.id)}
                className="mt-4 flex items-center gap-2 border-2 border-gold bg-gold px-5 py-2.5 font-display text-base uppercase tracking-widest text-ink hover:bg-gold/90"
              >
                ⚡ Aplicar Promoção & Rebaixamento ({swapCount} sobem · {swapCount} descem)
              </button>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              Não foi possível identificar os times da classificação. Conclua a fase de grupos e tente novamente.
            </p>
          )}
        </div>
      ) : null}

      {/* Resultado aplicado (ou play-in legado se aberto) */}
      {promotion ? (
        <div className="space-y-5">
          {!isDirectFormat && isSwissPromotion && syntheticSwissPhase ? (
            <div className="space-y-4">
              {!promotionDone && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-xs uppercase tracking-wider text-gold">
                    Fase Suíça · 3V garante Série A · 3D vai para Série B (Bo3)
                  </span>
                  <button
                    type="button"
                    onClick={simulateCurrentSwissRound}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-gold/60 bg-gold/15 px-3 py-1.5 font-display text-xs font-bold uppercase tracking-wider text-gold hover:bg-gold/25"
                  >
                    <FastForward className="h-3.5 w-3.5" /> Simular Rodada Atual
                  </button>
                </div>
              )}
              <SwissStageView
                championship={championship}
                phase={syntheticSwissPhase}
                teams={allTeams}
                renderMatch={(matchId) => {
                  const m = promotion.matches.find((x) => x.id === matchId);
                  return m ? renderPromoMatch(m) : null;
                }}
              />
            </div>
          ) : null}

          {promotionDone ? (
            <div className="border-2 border-gold/50 bg-gold/10 p-4">
              <div className="mb-3 flex items-center gap-2 font-display text-lg uppercase tracking-widest text-gold">
                <Check className="h-5 w-5" /> Promoção & Rebaixamento aplicados ({winners.length} subiram · {losers.length} caíram)
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div>
                  <div className="mb-1 text-[10px] font-bold uppercase tracking-widest text-emerald-300">
                    ⬆️ Subiram para a Série A
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {winners.map((t) => (
                      <TeamChip key={t.id} team={t} tone="gold" />
                    ))}
                  </div>
                </div>
                <div>
                  <div className="mb-1 text-[10px] font-bold uppercase tracking-widest text-red-300">
                    ⬇️ Caíram para a Série B
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {losers.map((t) => (
                      <TeamChip key={t.id} team={t} tone="blood" />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          <button
            type="button"
            onClick={discardPromotion}
            className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest text-muted-foreground hover:text-blood"
          >
            <X className="h-3 w-3" /> Limpar aviso de promoção
          </button>
        </div>
      ) : null}
    </section>
  );
}
