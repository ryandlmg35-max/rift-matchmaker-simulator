import { useMemo, useState } from "react";
import { ArrowDownUp, CheckCircle2, Crown, Globe, Medal, Skull, Sparkles, Swords, Trophy } from "lucide-react";
import type { CareerLedger, Championship, Phase, Team } from "@/lib/lol/types";
import {
  computeChampionshipRanking,
  type ChampionshipRankEntry,
} from "@/lib/lol/championship-standings";
import { isPhaseComplete } from "@/lib/lol/generate";
import {
  computeBracketWorstFinishMap,
  computeQualificationStatuses,
  detectLeagueQualificationContext,
  type SeasonTournamentId,
} from "@/lib/lol/qualification-tracker";
import { TeamLogo } from "./team-logo";
import { CountryFlag } from "./country-flag";

type FilterMode = "all" | "clinched" | "eliminated" | "alive";
type SortDirection = "worst-first" | "best-first";

export function ChampionshipRankingPanel({
  championship,
  teams,
  phases,
  allChampionships = [],
  career,
  onSelectTeam,
}: {
  championship: Championship;
  teams: Team[];
  phases: Phase[];
  allChampionships?: Championship[];
  career?: CareerLedger;
  onSelectTeam?: (team: Team) => void;
}) {
  const [direction, setDirection] = useState<SortDirection>("best-first");
  const [filter, setFilter] = useState<FilterMode>("all");
  const [overrideTargetId, setOverrideTargetId] = useState<SeasonTournamentId | null>(null);

  const rawEntries = useMemo(
    () => computeChampionshipRanking(teams, phases),
    [teams, phases],
  );

  // Em playoffs de chave simples/dupla JÁ INICIADOS (ou com fases anteriores concluídas),
  // ordena e rotula os vivos pela pior colocação garantida real.
  // Enquanto a fase de grupos ainda está aberta e zero jogos dos playoffs começaram,
  // ignora slots antigos/pré-preenchidos para não mostrar times fora do G5 como "Top 10 garantido"!
  const bracketInfo = useMemo(() => {
    const activePhases = phases.filter((p) => !p.skipped);
    const lastPhase = activePhases[activePhases.length - 1];
    if (!lastPhase || lastPhase.kind !== "bracket") return null;
    const bracketStarted = lastPhase.matches.some((m) => !m.bye && Boolean(m.winnerId));
    const earlierDone = activePhases.slice(0, -1).every((p) => isPhaseComplete(p));
    if (!bracketStarted && !earlierDone) return null;
    return computeBracketWorstFinishMap(lastPhase);
  }, [phases]);

  const entries = useMemo(() => {
    if (!bracketInfo || bracketInfo.size === 0) return rawEntries;
    const statusOrder = { eliminated: 0, alive: 1, runnerUp: 2, champion: 3 } as const;
    const enriched = rawEntries.map((e) => {
      if (e.status !== "alive") return e;
      const b = bracketInfo.get(e.team.id);
      if (!b) return e;
      return {
        ...e,
        positionRange: b.worstFinish > 1 ? `Top ${b.worstFinish}` : "1º",
        stageDetail: b.stageHint,
      };
    });
    const sorted = [...enriched].sort((a, b) => {
      if (statusOrder[a.status] !== statusOrder[b.status]) {
        return statusOrder[a.status] - statusOrder[b.status];
      }
      if (a.status === "alive" && b.status === "alive") {
        const wa = bracketInfo.get(a.team.id)?.worstFinish ?? 999;
        const wb = bracketInfo.get(b.team.id)?.worstFinish ?? 999;
        if (wa !== wb) return wb - wa; // Pior (maior Top N) primeiro no array base
      }
      return a.progressScore - b.progressScore;
    });
    const total = sorted.length;
    return sorted.map((e, idx) => ({
      ...e,
      position: e.status === "alive" ? total - idx : e.position,
      progressScore: idx,
    }));
  }, [rawEntries, bracketInfo]);

  const qualCtx = useMemo(
    () =>
      detectLeagueQualificationContext({
        championship,
        allChampionships: allChampionships.length > 0 ? allChampionships : [championship],
        career,
        overrideTournamentId: overrideTargetId,
      }),
    [championship, allChampionships, career, overrideTargetId],
  );

  const qualStatuses = useMemo(() => {
    if (!qualCtx) return new Map();
    return computeQualificationStatuses({
      entries,
      phases,
      target: qualCtx.activeTarget,
    });
  }, [qualCtx, entries, phases]);

  const counts = useMemo(() => {
    const eliminated = entries.filter((e) => e.status === "eliminated").length;
    const champion = entries.find((e) => e.status === "champion");
    const runnerUp = entries.find((e) => e.status === "runnerUp");
    const alive = entries.filter((e) => e.status === "alive").length;
    let clinched = 0;
    for (const e of entries) {
      if (qualStatuses.get(e.team.id)?.state === "clinched") clinched += 1;
    }
    return { total: entries.length, eliminated, alive, clinched, champion, runnerUp };
  }, [entries, qualStatuses]);

  const displayed = useMemo(() => {
    const filtered = entries.filter((e) => {
      if (filter === "clinched") {
        return qualStatuses.get(e.team.id)?.state === "clinched";
      }
      if (filter === "eliminated") {
        return e.status === "eliminated" || e.status === "runnerUp";
      }
      if (filter === "alive") {
        return e.status === "alive" || e.status === "champion";
      }
      return true;
    });
    return direction === "worst-first" ? filtered : [...filtered].reverse();
  }, [entries, filter, direction, qualStatuses]);

  if (entries.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border/60 bg-black/40 p-10 text-center text-sm text-muted-foreground">
        Adicione times ao campeonato para acompanhar o ranking de colocações.
      </div>
    );
  }

  const finishedCount = counts.eliminated + (counts.runnerUp ? 1 : 0) + (counts.champion ? 1 : 0);
  const progressPct = counts.total > 0 ? Math.round((finishedCount / counts.total) * 100) : 0;

  const getStatusVisual = (entry: ChampionshipRankEntry) => {
    if (entry.status === "champion") {
      return {
        rowCls:
          "border-l-4 border-l-gold bg-gradient-to-r from-gold/20 via-gold/5 to-transparent",
        badgeCls: "border-gold/70 bg-gold/25 text-gold",
        badgeIcon: <Crown className="h-3 w-3" />,
        badgeText: "Campeão",
        posCls: "border-gold bg-gold text-ink",
      };
    }
    if (entry.status === "runnerUp") {
      return {
        rowCls:
          "border-l-4 border-l-slate-300 bg-gradient-to-r from-slate-300/10 via-transparent to-transparent",
        badgeCls: "border-slate-400/50 bg-slate-400/15 text-slate-200",
        badgeIcon: <Medal className="h-3 w-3" />,
        badgeText: "Vice-Campeão",
        posCls: "border-slate-300/60 bg-slate-300/20 text-slate-100",
      };
    }
    if (entry.status === "eliminated") {
      return {
        rowCls: "border-l-4 border-l-rose-500/60 bg-rose-950/10 opacity-85",
        badgeCls: "border-rose-500/40 bg-rose-500/15 text-rose-300",
        badgeIcon: <Skull className="h-3 w-3" />,
        badgeText: "Eliminado",
        posCls: "border-rose-500/40 bg-rose-500/10 text-rose-300",
      };
    }
    return {
      rowCls: "border-l-4 border-l-emerald-500/60 bg-emerald-950/10",
      badgeCls: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
      badgeIcon: <Swords className="h-3 w-3" />,
      badgeText: "Vivo",
      posCls: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
    };
  };

  return (
    <div className="space-y-5">
      {/* Cabeçalho e barra de progresso */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gold/30 pb-3">
        <div>
          <h2 className="flex items-center gap-2 font-display text-lg font-bold uppercase tracking-wider text-gold">
            <Medal className="h-4 w-4" /> Ranking do Campeonato — {championship.name}
          </h2>
          <p className="text-xs text-muted-foreground">
            Colocação em tempo real: mostra quem já caiu e a posição de cada equipe,{" "}
            {direction === "best-first" ? "do campeão até o último colocado" : "do último colocado até o campeão"}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg border border-border/60 bg-black/40 p-1 text-[11px] font-mono">
            {(
              [
                { id: "all", label: `Todos (${counts.total})` },
                ...(qualCtx
                  ? [{ id: "clinched" as const, label: `Classificados (${counts.clinched})` }]
                  : []),
                {
                  id: "eliminated",
                  label: `Eliminados (${counts.eliminated + (counts.runnerUp ? 1 : 0)})`,
                },
                {
                  id: "alive",
                  label: counts.champion ? "Campeão (1)" : `Vivos (${counts.alive})`,
                },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilter(opt.id)}
                className={`rounded px-2.5 py-1 uppercase transition-colors ${
                  filter === opt.id
                    ? "bg-gold font-bold text-ink"
                    : "text-muted-foreground hover:text-bone"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() =>
              setDirection((d) => (d === "worst-first" ? "best-first" : "worst-first"))
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-gold/40 bg-gold/10 px-3 py-1.5 font-mono text-[11px] font-semibold uppercase text-gold transition-colors hover:bg-gold/20"
            title="Alternar entre ordem do pior para o campeão e do campeão para o pior"
          >
            <ArrowDownUp className="h-3.5 w-3.5" />
            {direction === "best-first" ? "Campeão → Último" : "Último → Campeão"}
          </button>
        </div>
      </div>

      {/* Banner automático de vagas internacionais da liga */}
      {qualCtx ? (
        <div className="rounded-xl border border-gold/35 bg-gradient-to-r from-gold/10 via-card/60 to-black/50 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono uppercase tracking-wider">
                <span className="inline-flex items-center gap-1 rounded border border-gold/40 bg-gold/15 px-2 py-0.5 font-bold text-gold">
                  <Globe className="h-3 w-3" /> {qualCtx.region} · #{qualCtx.regionRank} no Hall da Fama
                </span>
                <span className="text-muted-foreground">·</span>
                <span className="inline-flex items-center gap-1 text-cyan-300 font-semibold">
                  <Sparkles className="h-3 w-3" />
                  {qualCtx.detectionReason}
                </span>
              </div>
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="font-display text-base sm:text-lg font-extrabold uppercase text-bone">
                  Valendo vaga: {qualCtx.activeTarget.fullName}
                </span>
                <span className="rounded-md border border-cyan-500/40 bg-cyan-500/15 px-2 py-0.5 font-mono text-xs font-black text-cyan-200">
                  {qualCtx.activeTarget.slots}{" "}
                  {qualCtx.activeTarget.slots === 1 ? "vaga" : "vagas"}
                </span>
                {qualCtx.activeTarget.bonusNote ? (
                  <span className="text-[11px] text-muted-foreground">
                    ({qualCtx.activeTarget.bonusNote})
                  </span>
                ) : null}
              </div>
            </div>

            <div className="rounded-lg border border-emerald-500/35 bg-emerald-950/30 px-3 py-2 text-right">
              <div className="font-mono text-[10px] uppercase tracking-wider text-emerald-300/80">
                {qualCtx.activeTarget.selection === "worst" ? "Piores Confirmados" : "Já Classificados"}
              </div>
              <div className="font-display text-xl font-black leading-none text-emerald-300 mt-0.5">
                {counts.clinched}/{Math.min(qualCtx.activeTarget.slots, counts.total)}
              </div>
            </div>
          </div>

          {/* Ordem oficial da temporada */}
          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-border/40">
            <button
              type="button"
              onClick={() => setOverrideTargetId(null)}
              className={`rounded-full border px-2.5 py-1 font-mono text-[10px] font-bold uppercase transition-colors ${
                overrideTargetId === null
                  ? "border-gold/60 bg-gold text-ink"
                  : "border-border/60 bg-black/40 text-muted-foreground hover:text-bone"
              }`}
            >
              Auto
            </button>
            {qualCtx.allTargets.map((t, idx) => {
              const selected = qualCtx.activeTarget.id === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setOverrideTargetId(t.id)}
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-mono text-[10px] font-semibold uppercase transition-colors ${
                    selected
                      ? "border-cyan-400/70 bg-cyan-500/20 text-cyan-200 font-bold"
                      : t.completedThisYear
                        ? "border-border/40 bg-black/30 text-muted-foreground/70 line-through"
                        : "border-border/60 bg-black/40 text-muted-foreground hover:text-bone"
                  }`}
                  title={`${idx + 1}º da temporada · ${t.slots} vaga(s) para ${qualCtx.region}${t.completedThisYear ? " (já concluído)" : ""}`}
                >
                  {t.completedThisYear ? <CheckCircle2 className="h-3 w-3 text-emerald-400" /> : null}
                  <span>{t.shortName}</span>
                  <span className="opacity-75">({t.slots})</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Cards resumo */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-border/60 bg-black/40 px-4 py-3">
          <div className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
            Definidos
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-display text-2xl font-black text-bone">
              {finishedCount}/{counts.total}
            </span>
            <span className="font-mono text-xs text-muted-foreground">({progressPct}%)</span>
          </div>
        </div>
        <div className="rounded-xl border border-rose-500/30 bg-rose-950/15 px-4 py-3">
          <div className="font-mono text-[10px] uppercase tracking-wider text-rose-300/80">
            Já Eliminados
          </div>
          <div className="mt-1 font-display text-2xl font-black text-rose-300">
            {counts.eliminated + (counts.runnerUp ? 1 : 0)}
          </div>
        </div>
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/15 px-4 py-3">
          <div className="font-mono text-[10px] uppercase tracking-wider text-emerald-300/80">
            Ainda Vivos
          </div>
          <div className="mt-1 font-display text-2xl font-black text-emerald-300">
            {counts.alive}
          </div>
        </div>
        <div className="rounded-xl border border-gold/40 bg-gold/10 px-4 py-3">
          <div className="font-mono text-[10px] uppercase tracking-wider text-gold/80">
            Campeão Atual
          </div>
          <div className="mt-1 flex items-center gap-1.5 truncate font-display text-lg font-black uppercase text-gold">
            <Trophy className="h-4 w-4 shrink-0" />
            <span className="truncate">
              {counts.champion ? counts.champion.team.name : "Em aberto"}
            </span>
          </div>
        </div>
      </div>

      {/* Lista de posições */}
      <div className="overflow-hidden rounded-xl border border-border/60 bg-black/40">
        <div className="flex items-center justify-between border-b border-border/50 bg-card/40 px-4 py-2.5 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
          <span>
            {direction === "best-first"
              ? `Ordem: 1º (Campeão) → ${counts.total}º (Último)`
              : `Ordem: ${counts.total}º (Último) → 1º (Campeão)`}
          </span>
          <span>{displayed.length} equipes exibidas</span>
        </div>

        <div className="divide-y divide-border/40">
          {displayed.map((entry) => {
            const vis = getStatusVisual(entry);
            const posLabel =
              entry.status === "alive"
                ? entry.positionRange ?? "Vivo"
                : `${entry.position}º`;
            const diffSign = entry.gameDiff > 0 ? `+${entry.gameDiff}` : `${entry.gameDiff}`;

            return (
              <div
                key={entry.team.id}
                onClick={() => onSelectTeam?.(entry.team)}
                className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 cursor-pointer transition-colors hover:bg-white/5 ${vis.rowCls}`}
              >
                <div className="flex min-w-[220px] flex-1 items-center gap-3">
                  <div
                    className={`flex min-w-[54px] items-center justify-center rounded-md border px-2 py-1 font-mono text-xs font-black ${vis.posCls}`}
                  >
                    {posLabel}
                  </div>
                  <TeamLogo team={entry.team} size={30} />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {entry.team.guestInLeague ? (
                        <CountryFlag code={entry.team.originRegion || "BR"} size="xs" />
                      ) : null}
                      <span className="truncate font-display text-sm font-bold uppercase text-bone">
                        {entry.team.name}
                      </span>
                      {entry.status === "champion" && entry.team.guestInLeague ? (
                        <span
                          className="rounded border border-amber-500/45 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-amber-300"
                          title="Venceu a final, mas é convidado — o título oficial vai para o time nativo melhor colocado."
                        >
                          Sem Título (Convidado)
                        </span>
                      ) : null}
                      {entry.team.guestInLeague ? (
                        <span
                          className="rounded border border-emerald-500/45 bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-emerald-300"
                          title="Time brasileiro jogando de favor na liga para manter atividade"
                        >
                          BR · Convidado
                        </span>
                      ) : null}
                      <span
                        className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase ${vis.badgeCls}`}
                      >
                        {vis.badgeIcon}
                        {vis.badgeText}
                      </span>
                      {(() => {
                        const q = qualStatuses.get(entry.team.id);
                        if (!q) return null;
                        if (q.state === "clinched") {
                          return (
                            <span
                              className="inline-flex items-center gap-1 rounded border border-cyan-400/60 bg-cyan-500/20 px-1.5 py-0.5 font-mono text-[9px] font-black uppercase text-cyan-200 shadow-[0_0_10px_rgba(34,211,238,0.18)]"
                              title={q.detail}
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              {q.label}
                            </span>
                          );
                        }
                        if (q.state === "in_contention") {
                          return (
                            <span
                              className="inline-flex items-center gap-1 rounded border border-amber-500/35 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase text-amber-200/90"
                              title={q.detail}
                            >
                              {q.label}
                            </span>
                          );
                        }
                        return null;
                      })()}
                      {entry.positionRange && entry.status === "eliminated" ? (
                        <span className="rounded border border-border/50 bg-black/50 px-1.5 py-0.5 font-mono text-[9px] text-muted-foreground">
                          Faixa {entry.positionRange}
                        </span>
                      ) : null}
                    </div>
                    <div className="text-[11px] font-mono text-muted-foreground">
                      {entry.stagePhaseName} · <span className="text-bone/90">{entry.stageDetail}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-4 font-mono text-xs">
                  <div className="text-right">
                    <span className="block text-[9px] uppercase text-muted-foreground">
                      Campanha
                    </span>
                    <span className="font-bold text-bone">
                      {entry.wins}V - {entry.losses}D
                    </span>
                  </div>
                  <div className="w-12 text-right">
                    <span className="block text-[9px] uppercase text-muted-foreground">SG</span>
                    <span
                      className={`font-bold ${
                        entry.gameDiff > 0
                          ? "text-emerald-300"
                          : entry.gameDiff < 0
                            ? "text-rose-300"
                            : "text-muted-foreground"
                      }`}
                    >
                      {diffSign}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
