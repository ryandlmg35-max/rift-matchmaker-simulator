import { useMemo } from "react";
import { ArrowLeftRight, Check, FastForward, X } from "lucide-react";
import type { Championship, Match, Phase, Team } from "@/lib/lol/types";
import { useStore } from "@/lib/lol/store";
import {
  FRANCHISE_PROMO_SWISS_CONFIG,
  getFranchiseGuestTeams,
  promotionOutcome,
  seriesBottomTwo,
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

/** Coluna de uma etapa da chave do play-in. */
function StageColumn({
  title,
  caption,
  accent,
  matches,
  renderMatch,
}: {
  title: string;
  caption?: string;
  accent: "gold" | "blood" | "bone";
  matches: Match[];
  renderMatch: (m: Match) => React.ReactNode;
}) {
  const text = accent === "gold" ? "text-gold" : accent === "blood" ? "text-blood" : "text-bone";
  const border =
    accent === "gold"
      ? "border-gold/40"
      : accent === "blood"
        ? "border-blood/40"
        : "border-bone/40";
  return (
    <div className="min-w-0 flex-1 space-y-3">
      <div className={`border-b-2 ${border} pb-1.5`}>
        <div className={`font-display text-sm uppercase tracking-widest ${text}`}>{title}</div>
        {caption ? (
          <div className="text-[10px] uppercase tracking-widest text-muted-foreground">
            {caption}
          </div>
        ) : null}
      </div>
      <div className="space-y-3">
        {matches.map((m) => (
          <div key={m.id}>{renderMatch(m)}</div>
        ))}
      </div>
    </div>
  );
}

/**
 * Promoção & Rebaixamento: quando as duas séries terminam, os 2 últimos da
 * Série A e os 2 finalistas da Série B se enfrentam em uma chave de eliminação
 * dupla (GSL) — cada time joga no mínimo 2 Bo5 — até sobrarem 2, que garantem
 * vaga na Série A do próximo split.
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
  const runnerUpB = finalistsB
    ? (serieB?.teams.find((t) => t.id === finalistsB.runnerUpId) ?? null)
    : null;
  const franchiseActive = !!championship.franchise?.enabled;
  const guestTeamsA = useMemo(
    () =>
      franchiseActive
        ? getFranchiseGuestTeams(championship.phases, championship.teams, championship.franchise)
        : [],
    [championship, franchiseActive],
  );
  const topTeamsB = useMemo(() => {
    if (!serieB || !franchiseActive || guestTeamsA.length === 0) return [];
    return seriesRanking(serieB.phases, serieB.teams).slice(0, guestTeamsA.length);
  }, [serieB, franchiseActive, guestTeamsA.length]);
  const bottomA = useMemo(
    () => seriesBottomTwo(championship.phases, championship.teams, championship.franchise),
    [championship],
  );

  const bothDone = !!finalistsA && !!finalistsB;
  const promotion = championship.promotion;
  const isSwissPromotion = promotion?.format === "swiss";
  const swissCfg = promotion?.swissConfig ?? FRANCHISE_PROMO_SWISS_CONFIG;
  const outcome = promotion
    ? promotionOutcome(promotion.matches, isSwissPromotion ? swissCfg : undefined)
    : null;
  const promotionDone = !!outcome;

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

  const allTeams = [
    ...championship.teams,
    ...(serieB?.teams ?? []),
    ...(championship.formerTeams ?? []),
  ];
  const franchiseSlotCount = Math.min(guestTeamsA.length, topTeamsB.length);
  const directRelegatedPreview = franchiseActive ? (guestTeamsA[0] ?? null) : null;
  const directPromotedPreview = franchiseActive ? (topTeamsB[0] ?? null) : null;
  const swissGuestsPreview = franchiseActive ? guestTeamsA.slice(1) : [];
  const swissSerieBPreview = franchiseActive ? topTeamsB.slice(1) : [];
  const swissSlotCount = Math.min(swissGuestsPreview.length, swissSerieBPreview.length);
  const directPromotedTeam = promotion?.directPromotedId
    ? (allTeams.find((t) => t.id === promotion.directPromotedId) ?? null)
    : null;
  const directRelegatedTeam = promotion?.directRelegatedId
    ? (allTeams.find((t) => t.id === promotion.directRelegatedId) ?? null)
    : null;
  const canGenerate = franchiseActive
    ? bothDone && franchiseSlotCount >= 1
    : bothDone && bottomA.length === 2 && !!finalistsB;

  const discardPromotion = async () => {
    const ok = await confirm({
      title: "Descartar o play-in de promoção?",
      message: "Todos os confrontos serão apagados.",
      confirmLabel: "Descartar",
    });
    if (ok) updateChampionship(championship.id, (c) => ({ ...c, promotion: undefined }));
  };

  const winners = outcome
    ? outcome.qualified.map((id) => allTeams.find((t) => t.id === id)).filter((t): t is Team => !!t)
    : [];
  const losers = outcome
    ? outcome.eliminated
        .map((id) => allTeams.find((t) => t.id === id))
        .filter((t): t is Team => !!t)
    : [];

  // Etapas da chave: rodada 1 → vaga 1 / repescagem → decisão.
  const stage1 = (promotion?.matches ?? []).filter((m) => (m.round ?? 0) === 0);
  const stage2Upper = (promotion?.matches ?? []).filter(
    (m) => (m.bracketSide ?? "upper") === "upper" && (m.round ?? 0) === 1,
  );
  const stage2Lower = (promotion?.matches ?? []).filter(
    (m) => m.bracketSide === "lower" && (m.round ?? 0) === 1,
  );
  const stage3 = (promotion?.matches ?? []).filter(
    (m) => m.bracketSide === "lower" && (m.round ?? 0) === 2,
  );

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
            ? `1 Acesso/Queda Direta (Campeão B ⇄ Pior Convidado A) + Play-In Suíço (${swissSlotCount}×${swissSlotCount} · 3V Série A / 3D Série B)`
            : "2 últimos da Série A × 2 finalistas da Série B · chave dupla até sobrarem 2"}
        </span>
      </div>

      {/* Status das séries */}
      {!bothDone ? (
        <div className="border-2 border-ink bg-card/40 p-4 text-sm">
          <p className="mb-2 text-muted-foreground">
            O play-in de promoção abre quando as <span className="text-gold">duas séries</span>{" "}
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

      {/* Prévia antes de gerar */}
      {bothDone && !promotion ? (
        <div className="border-2 border-ink bg-card/40 p-4">
          {canGenerate ? (
            <>
              {franchiseActive && (
                <div className="mb-4 grid grid-cols-1 gap-3 rounded-lg border border-gold/40 bg-gold/5 p-3 md:grid-cols-2">
                  <div>
                    <div className="mb-1.5 font-mono text-[10px] font-bold uppercase tracking-widest text-emerald-300">
                      ⬆️ Acesso Direto (Campeão Série B → Série A)
                    </div>
                    <TeamChip team={directPromotedPreview} tone="gold" />
                  </div>
                  <div>
                    <div className="mb-1.5 font-mono text-[10px] font-bold uppercase tracking-widest text-red-300">
                      ⬇️ Rebaixamento Direto (Pior Convidado A → Série B)
                    </div>
                    <TeamChip team={directRelegatedPreview} tone="blood" />
                  </div>
                </div>
              )}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <div className="mb-2 font-display text-xs uppercase tracking-widest text-blood">
                    {franchiseActive
                      ? `⚔️ Play-In · Convidados da Série A (${swissGuestsPreview.length})`
                      : "⬇ Zona de rebaixamento (2 últimos da Série A)"}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {franchiseActive ? (
                      swissGuestsPreview.map((t) => <TeamChip key={t.id} team={t} tone="blood" />)
                    ) : (
                      <>
                        <TeamChip team={bottomA[1] ?? null} tone="gold" />
                        <TeamChip team={bottomA[0] ?? null} tone="gold" />
                      </>
                    )}
                  </div>
                </div>
                <div>
                  <div className="mb-2 font-display text-xs uppercase tracking-widest text-gold">
                    {franchiseActive
                      ? `⚔️ Play-In · Candidatos da Série B (#2 ao #${franchiseSlotCount})`
                      : "⬆ Candidatos da Série B (campeão e vice)"}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {franchiseActive ? (
                      swissSerieBPreview.map((t) => <TeamChip key={t.id} team={t} tone="gold" />)
                    ) : (
                      <>
                        <TeamChip team={championB} tone="gold" />
                        <TeamChip team={runnerUpB} tone="gold" />
                      </>
                    )}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setupPromotion(championship.id)}
                className="mt-4 flex items-center gap-2 border-2 border-gold bg-gold px-4 py-2 font-display text-base uppercase tracking-widest text-ink hover:bg-gold/90"
              >
                {franchiseActive
                  ? `⚡ Aplicar Acesso Direto + Gerar Play-In Suíço (${swissSlotCount * 2} times)`
                  : "⚡ Gerar chave do play-in (4 times, eliminação dupla)"}
              </button>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              Não consegui identificar os 2 últimos da Série A pela classificação. Jogue a fase de
              grupos até o fim (ou registre os resultados) e tente de novo.
            </p>
          )}
        </div>
      ) : null}

      {/* Chave gerada */}
      {promotion ? (
        <div className="space-y-5">
          {(directPromotedTeam || directRelegatedTeam) && (
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-gold/40 bg-gold/10 p-3.5 md:grid-cols-2">
              {directPromotedTeam && (
                <div>
                  <div className="mb-1 font-mono text-[10px] font-bold uppercase tracking-widest text-emerald-300">
                    ⬆️ Subiu Direto para a Série A (Campeão Série B)
                  </div>
                  <TeamChip team={directPromotedTeam} tone="gold" />
                </div>
              )}
              {directRelegatedTeam && (
                <div>
                  <div className="mb-1 font-mono text-[10px] font-bold uppercase tracking-widest text-red-300">
                    ⬇️ Rebaixado Direto para a Série B (Pior Convidado)
                  </div>
                  <TeamChip team={directRelegatedTeam} tone="blood" />
                </div>
              )}
            </div>
          )}
          {isSwissPromotion && syntheticSwissPhase ? (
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
          ) : !promotion.matches.some((m) => m.bracketSide === "lower") ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {promotion.matches.map((m, idx) => (
                <div key={m.id} className="space-y-1.5">
                  <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-gold">
                    Vaga {idx + 1} · Bo5 Decisiva (Tier 2 × Convidado A)
                  </div>
                  {renderPromoMatch(m)}
                </div>
              ))}
            </div>
          ) : (
            <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
              <StageColumn
                title="Rodada 1"
                caption="Bo5 · séries cruzadas"
                accent="bone"
                matches={stage1}
                renderMatch={renderPromoMatch}
              />
              <StageColumn
                title="Vaga 1 · Repescagem"
                caption="vencedores entre si · perdedores entre si"
                accent="gold"
                matches={[...stage2Upper, ...stage2Lower]}
                renderMatch={renderPromoMatch}
              />
              <StageColumn
                title="Decisão — Vaga 2"
                caption="perdedor da Vaga 1 × vencedor da repescagem"
                accent="blood"
                matches={stage3}
                renderMatch={renderPromoMatch}
              />
            </div>
          )}

          {promotionDone && outcome ? (
            <div className="border-2 border-gold/50 bg-gold/10 p-4">
              <div className="mb-2 flex items-center gap-2 font-display text-lg uppercase tracking-widest text-gold">
                <Check className="h-5 w-5" /> Promoção & Rebaixamento aplicados automaticamente
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div>
                  <div className="mb-1 text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
                    Na Série A (promovidos / mantidos)
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {winners.map((t) => (
                      <TeamChip key={t.id} team={t} tone="gold" />
                    ))}
                  </div>
                </div>
                <div>
                  <div className="mb-1 text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
                    Na Série B (rebaixados / mantidos)
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {losers.map((t) => (
                      <TeamChip key={t.id} team={t} tone="blood" />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <p className="text-xs uppercase tracking-widest text-muted-foreground">
              Jogue a chave até a Decisão — quem perder duas vezes está fora; sobrevivem 2 para a
              Série A.
            </p>
          )}

          <button
            type="button"
            onClick={discardPromotion}
            className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest text-muted-foreground hover:text-blood"
            title="Descartar play-in (se algo mudou nos resultados)"
          >
            <X className="h-3 w-3" /> Descartar play-in
          </button>
        </div>
      ) : null}
    </section>
  );
}
