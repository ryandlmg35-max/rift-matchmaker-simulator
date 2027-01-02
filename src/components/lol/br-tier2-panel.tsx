import { Fragment, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  CheckCircle2,
  EyeOff,
  RefreshCw,
  Scale,
  Search,
  Shield,
  Sparkles,
  Swords,
  X,
  XCircle,
} from "lucide-react";
import type { Championship, Team } from "@/lib/lol/types";
import { useStore } from "@/lib/lol/store";
import {
  BR_TIER2_EVAL_TOP_N,
  computeCblolTeamSplitStats,
  evaluateTier2PromotionComparison,
  getBrTier2StandingsWithEligibility,
  getBrTier2TeamOvr,
  getBrTier2TopEligible,
} from "@/lib/lol/br-tier2";
import { isBrazilianGuestTeam, isLcsChampionship } from "@/lib/lol/lcs-br-guests";
import { getOfficialLogo } from "@/lib/lol/official-logos";
import { CountryFlag } from "./country-flag";
import { TeamLogo } from "./team-logo";
import { toast } from "sonner";

function withOfficialLogo(team?: Team): Team | undefined {
  if (!team) return undefined;
  if (team.logo?.startsWith("data:")) return team;
  const official = getOfficialLogo(team.name, team.tag);
  return official && official !== team.logo ? { ...team, logo: official } : team;
}

export function BrTier2Panel({
  championship,
  onSelectTeam,
}: {
  championship: Championship;
  onSelectTeam?: (team: Team) => void;
}) {
  const { championships, syncBrTier2, replaceNonPartnerWithGlobalApplicant } = useStore();
  const [search, setSearch] = useState("");
  const [view, setView] = useState<"standings" | "evaluate" | "matches">("standings");
  const [selectedCutoffId, setSelectedCutoffId] = useState<string>("");
  const [selectedTier2Id, setSelectedTier2Id] = useState<string>("");
  const [rejectedIds, setRejectedIds] = useState<Set<string>>(() => new Set());

  const tier2 = championship.brTier2;
  const remainingLcsGuests = useMemo(
    () =>
      championships.reduce(
        (sum, c) =>
          isLcsChampionship(c) ? sum + c.teams.filter(isBrazilianGuestTeam).length : sum,
        0,
      ),
    [championships],
  );

  const standingsRows = useMemo(
    () =>
      getBrTier2StandingsWithEligibility(
        tier2?.teams ?? [],
        championship.teams,
        BR_TIER2_EVAL_TOP_N,
      ),
    [tier2?.teams, championship.teams],
  );

  const rowByTeamId = useMemo(() => {
    const map = new Map<string, (typeof standingsRows)[number]>();
    for (const r of standingsRows) map.set(r.entry.team.id, r);
    return map;
  }, [standingsRows]);

  const topEligible = useMemo(
    () =>
      getBrTier2TopEligible(
        tier2?.teams ?? [],
        championship.teams,
        BR_TIER2_EVAL_TOP_N,
      ),
    [tier2?.teams, championship.teams],
  );

  const skippedAcademiesCount = useMemo(() => {
    const seventhSlotRank = topEligible[topEligible.length - 1]?.rankPos ?? 0;
    return standingsRows.filter((r) => r.isAffiliated && r.rankPos < seventhSlotRank).length;
  }, [standingsRows, topEligible]);

  // Times de corte elegíveis no CBLOL (não-parceiros, ordenados do PIOR para o melhor)
  const cblolCutoffCandidates = useMemo(() => {
    const partnerSet = new Set(
      (championship.partnerTeamNames ?? []).map((n) => n.trim().toLowerCase()),
    );
    return championship.teams
      .filter((t) => !t.isPartner && !partnerSet.has(t.name.trim().toLowerCase()))
      .map((team) => ({
        team,
        stats: computeCblolTeamSplitStats(championship, team),
      }))
      .sort(
        (a, b) =>
          a.stats.w - b.stats.w ||
          a.stats.mapDiff - b.stats.mapDiff ||
          a.stats.ovr - b.stats.ovr,
      );
  }, [championship]);

  const activeCutoff = useMemo(() => {
    if (cblolCutoffCandidates.length === 0) return null;
    return (
      cblolCutoffCandidates.find((c) => c.team.id === selectedCutoffId) ??
      cblolCutoffCandidates[0]
    );
  }, [cblolCutoffCandidates, selectedCutoffId]);

  const activeTier2Candidate = useMemo(() => {
    if (topEligible.length === 0) return null;
    return (
      topEligible.find((e) => e.team.id === selectedTier2Id) ??
      topEligible.find((e) => !rejectedIds.has(e.team.id)) ??
      topEligible[0]
    );
  }, [topEligible, selectedTier2Id, rejectedIds]);

  const activeEvaluation = useMemo(() => {
    if (!activeCutoff || !activeTier2Candidate) return null;
    return evaluateTier2PromotionComparison({
      championship,
      cblolTeam: activeCutoff.team,
      tier2Entry: activeTier2Candidate,
      tier2RankPos: activeTier2Candidate.rankPos,
      evalSlot: activeTier2Candidate.evalSlot,
    });
  }, [championship, activeCutoff, activeTier2Candidate]);

  const topEligibleEvaluations = useMemo(() => {
    if (!activeCutoff) return new Map<string, ReturnType<typeof evaluateTier2PromotionComparison>>();
    const map = new Map<string, ReturnType<typeof evaluateTier2PromotionComparison>>();
    for (const entry of topEligible) {
      map.set(
        entry.team.id,
        evaluateTier2PromotionComparison({
          championship,
          cblolTeam: activeCutoff.team,
          tier2Entry: entry,
          tier2RankPos: entry.rankPos,
          evalSlot: entry.evalSlot,
        }),
      );
    }
    return map;
  }, [championship, activeCutoff, topEligible]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return standingsRows;
    return standingsRows.filter(
      (r) =>
        r.entry.team.name.toLowerCase().includes(q) ||
        r.entry.team.tag.toLowerCase().includes(q) ||
        r.entry.originLabel.toLowerCase().includes(q),
    );
  }, [standingsRows, search]);

  const teamById = useMemo(() => {
    const map = new Map<string, Team>();
    for (const e of tier2?.teams ?? []) map.set(e.team.id, e.team);
    return map;
  }, [tier2?.teams]);

  const handleSync = () => {
    const res = syncBrTier2(championship.id, { forceRefresh: true, evacuateLcs: true });
    if (res.evacuated === 0) {
      toast.success(`🇧🇷 Tier 2 BR sincronizado (${res.total} times)!`, {
        description: `Rodada ${res.currentRound}/${res.totalRounds} · Top ${BR_TIER2_EVAL_TOP_N} elegível para avaliação.`,
      });
    }
  };

  const handleApprovePromotion = () => {
    if (!activeEvaluation || !activeCutoff || !activeTier2Candidate) return;
    if (
      activeEvaluation.verdict === "keep" &&
      !window.confirm(
        `A IA avaliou que ${activeCutoff.team.name} ainda está à frente de ${activeTier2Candidate.team.name} (${activeEvaluation.delta.toFixed(1)} pts). Deseja mesmo aceitar a entrada no CBLOL?`,
      )
    ) {
      return;
    }
    const ok = replaceNonPartnerWithGlobalApplicant(championship.id, activeCutoff.team.id, {
      name: activeTier2Candidate.team.name,
      tag: activeTier2Candidate.team.tag,
      logo: withOfficialLogo(activeTier2Candidate.team)?.logo,
      color: activeTier2Candidate.team.color,
      roster: activeTier2Candidate.team.roster,
      startingBudgetK: Math.max(14_500, activeTier2Candidate.team.budget ?? 14_500),
      monthlyRevenueM: 8,
      draftOvrBonus: 0,
      startingCulture: Math.max(64, activeTier2Candidate.team.culture ?? 64),
    });
    if (ok) {
      setSelectedCutoffId("");
      setSelectedTier2Id("");
    }
  };

  const handleRejectCandidate = () => {
    if (!activeTier2Candidate) return;
    setRejectedIds((prev) => new Set(prev).add(activeTier2Candidate.team.id));
    toast.info(`${activeTier2Candidate.team.name} recusado nesta avaliação.`, {
      description: `${activeCutoff?.team.name ?? "O time do CBLOL"} mantém a vaga na elite.`,
    });
    const nextCand = topEligible.find(
      (e) => e.team.id !== activeTier2Candidate.team.id && !rejectedIds.has(e.team.id),
    );
    if (nextCand) setSelectedTier2Id(nextCand.team.id);
  };

  return (
    <div className="space-y-4">
      {/* Banner discreto */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/[0.06] px-4 py-3">
        <div className="flex items-start gap-2.5">
          <EyeOff className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-display text-sm font-bold uppercase tracking-wider text-emerald-300">
                Tier 2 BR (Oculto)
              </span>
              <span className="rounded border border-gold/40 bg-gold/10 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-gold">
                Top {BR_TIER2_EVAL_TOP_N} Avaliado p/ CBLOL
              </span>
              <span className="rounded border border-white/15 bg-black/40 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                Sem Título Oficial
              </span>
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Todos os clubes BR fora do CBLOL jogam durante o split. As{" "}
              <strong className="text-gold">{BR_TIER2_EVAL_TOP_N} vagas independentes</strong>{" "}
              (Academies/filiados ficam fora e repassam a vaga) são comparadas com o corte do CBLOL.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleSync}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-emerald-500/50 bg-emerald-500/15 px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-emerald-300 transition hover:bg-emerald-500/25"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          {remainingLcsGuests > 0
            ? `Tirar ${remainingLcsGuests} da LCS & Sincronizar`
            : "Sincronizar Times BR"}
        </button>
      </div>

      {/* Resumo compacto */}
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg border border-white/10 bg-black/30 px-3 py-2">
          <div className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
            Clubes BR
          </div>
          <div className="font-display text-lg font-bold text-bone">
            {tier2?.teams.length ?? 0}
          </div>
        </div>
        <div className="rounded-lg border border-white/10 bg-black/30 px-3 py-2">
          <div className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
            Progresso (CBLOL)
          </div>
          <div className="font-display text-lg font-bold text-gold">
            R{tier2?.currentRound ?? 0}/{tier2?.totalRounds ?? 18}
          </div>
        </div>
        <div className="rounded-lg border border-white/10 bg-black/30 px-3 py-2">
          <div className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
            Split
          </div>
          <div className="truncate font-display text-sm font-bold text-emerald-300 mt-1">
            {tier2?.splitLabel || championship.season || "—"}
          </div>
        </div>
      </div>

      {!tier2 || tier2.teams.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/15 bg-black/25 p-8 text-center">
          <Shield className="mx-auto h-8 w-8 text-emerald-400/70" />
          <p className="mt-2 text-sm font-semibold text-bone">
            Tier 2 BR ainda não foi sincronizado neste save.
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Clique abaixo para retirar qualquer time BR da LCS e reunir todos os clubes brasileiros
            fora do CBLOL aqui.
          </p>
          <button
            type="button"
            onClick={handleSync}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-emerald-500 bg-emerald-500/20 px-4 py-2 font-display text-xs font-bold uppercase tracking-wider text-emerald-300 transition hover:bg-emerald-500/30"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Iniciar Tier 2 BR Agora
          </button>
        </div>
      ) : (
        <>
          {/* Abas internas */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex flex-wrap rounded-lg border border-white/10 bg-black/40 p-0.5">
              <button
                type="button"
                onClick={() => setView("standings")}
                className={`rounded-md px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-wider transition ${
                  view === "standings"
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "text-muted-foreground hover:text-white"
                }`}
              >
                Classificação ({tier2.teams.length})
              </button>
              <button
                type="button"
                onClick={() => setView("evaluate")}
                className={`inline-flex items-center gap-1 rounded-md px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-wider transition ${
                  view === "evaluate"
                    ? "bg-gold/25 text-gold"
                    : "text-gold/80 hover:text-gold"
                }`}
              >
                <Scale className="h-3 w-3" /> Avaliar Top {BR_TIER2_EVAL_TOP_N}
              </button>
              <button
                type="button"
                onClick={() => setView("matches")}
                className={`inline-flex items-center gap-1 rounded-md px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-wider transition ${
                  view === "matches"
                    ? "bg-white/15 text-bone"
                    : "text-muted-foreground hover:text-white"
                }`}
              >
                <Swords className="h-3 w-3" /> Recentes ({tier2.recentMatches.length})
              </button>
            </div>

            {view === "standings" ? (
              <div className="relative min-w-[200px] flex-1 max-w-xs">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar time BR, tag ou origem..."
                  className="w-full rounded-lg border border-white/10 bg-black/40 py-1.5 pl-8 pr-3 text-xs text-bone placeholder:text-muted-foreground focus:border-emerald-500/60 focus:outline-none"
                />
              </div>
            ) : null}
          </div>

          {view === "standings" ? (
            <div className="max-h-[52vh] overflow-auto rounded-xl border border-white/10 bg-black/25">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 z-10 border-b border-white/10 bg-[#111318] font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 w-10">#</th>
                    <th className="px-3 py-2">Time</th>
                    <th className="px-2 py-2 text-center">V</th>
                    <th className="px-2 py-2 text-center">D</th>
                    <th className="px-2 py-2 text-center">SG</th>
                    <th className="px-2 py-2 text-center hidden sm:table-cell">Forma</th>
                    <th className="px-2 py-2 text-center">OVR</th>
                    <th className="px-3 py-2 text-right hidden md:table-cell">Split Ant.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {filtered.map((row, idx) => {
                    const { entry, rankPos, isAffiliated, isEligible, evalSlot } = row;
                    const showDivider =
                      !search.trim() && evalSlot === BR_TIER2_EVAL_TOP_N && idx < filtered.length - 1;
                    const sg = entry.gameW - entry.gameL;
                    const ovr = getBrTier2TeamOvr(entry.team);
                    return (
                      <Fragment key={entry.team.id}>
                        <tr
                          onClick={() => onSelectTeam?.(entry.team)}
                          className={`transition-colors hover:bg-white/[0.04] ${
                            isEligible
                              ? "bg-gold/[0.03] border-l-2 border-l-gold/60"
                              : isAffiliated
                                ? "bg-white/[0.015] opacity-75"
                                : ""
                          } ${onSelectTeam ? "cursor-pointer" : ""}`}
                        >
                          <td
                            className={`px-3 py-2 font-mono text-[11px] font-bold ${
                              isEligible
                                ? "text-gold"
                                : isAffiliated
                                  ? "text-sky-300/70"
                                  : "text-muted-foreground"
                            }`}
                          >
                            {rankPos}º
                          </td>
                          <td className="px-3 py-2">
                            <div className="flex items-center gap-2">
                              <TeamLogo team={withOfficialLogo(entry.team)} size={24} />
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5 font-semibold text-bone">
                                  <CountryFlag code="BR" size="xs" />
                                  <span className="truncate">{entry.team.name}</span>
                                  <span className="font-mono text-[10px] text-muted-foreground">
                                    {entry.team.tag}
                                  </span>
                                  {isAffiliated ? (
                                    <span
                                      title="Equipe Academy / base filiada a clube do CBLOL — pode jogar o Tier 2, mas não pode enviar convite. A vaga passa para o próximo independente abaixo."
                                      className="rounded border border-sky-500/35 bg-sky-500/10 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-sky-300"
                                    >
                                      Base · Sem Vaga
                                    </span>
                                  ) : isEligible ? (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setSelectedTier2Id(entry.team.id);
                                        setView("evaluate");
                                      }}
                                      className="rounded border border-gold/50 bg-gold/15 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-gold transition hover:bg-gold/30"
                                    >
                                      Vaga #{evalSlot} · Avaliar
                                    </button>
                                  ) : null}
                                </div>
                                <div className="text-[10px] text-emerald-300/75 truncate">
                                  {entry.originLabel}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="px-2 py-2 text-center font-mono font-bold text-emerald-400">
                            {entry.w}
                          </td>
                          <td className="px-2 py-2 text-center font-mono text-rose-400">
                            {entry.l}
                          </td>
                          <td
                            className={`px-2 py-2 text-center font-mono font-semibold ${
                              sg > 0
                                ? "text-emerald-300"
                                : sg < 0
                                  ? "text-rose-300"
                                  : "text-muted-foreground"
                            }`}
                          >
                            {sg > 0 ? `+${sg}` : sg}
                          </td>
                          <td className="px-2 py-2 hidden sm:table-cell">
                            <div className="flex items-center justify-center gap-1">
                              {entry.form.length === 0 ? (
                                <span className="text-[10px] text-muted-foreground">—</span>
                              ) : (
                                entry.form.map((f, fIdx) => (
                                  <span
                                    key={fIdx}
                                    className={`inline-flex h-4 w-4 items-center justify-center rounded-sm font-mono text-[9px] font-bold ${
                                      f === "W"
                                        ? "bg-emerald-500/25 text-emerald-300"
                                        : "bg-rose-500/25 text-rose-300"
                                    }`}
                                  >
                                    {f === "W" ? "V" : "D"}
                                  </span>
                                ))
                              )}
                            </div>
                          </td>
                          <td className="px-2 py-2 text-center font-mono font-bold text-gold">
                            {ovr}
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-[10px] text-muted-foreground hidden md:table-cell">
                            {entry.lastSplitPos
                              ? `${entry.lastSplitPos}º (${entry.lastSplitW ?? 0}V-${entry.lastSplitL ?? 0}D)`
                              : "—"}
                          </td>
                        </tr>
                        {showDivider ? (
                          <tr className="bg-gold/[0.08]">
                            <td
                              colSpan={8}
                              className="px-3 py-1.5 text-center font-mono text-[10px] font-bold uppercase tracking-widest text-gold"
                            >
                              ★ Fim das {BR_TIER2_EVAL_TOP_N} vagas elegíveis · Academies/filiados repassam a vaga automaticamente
                              {skippedAcademiesCount > 0
                                ? ` (${skippedAcademiesCount} base${skippedAcademiesCount === 1 ? "" : "s"} pulada${skippedAcademiesCount === 1 ? "" : "s"})`
                                : ""}
                            </td>
                          </tr>
                        ) : null}
                      </Fragment>
                    );
                  })}
                  {filtered.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-xs text-muted-foreground">
                        Nenhum time brasileiro encontrado para "{search}".
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          ) : view === "evaluate" ? (
            <div className="space-y-4">
              {cblolCutoffCandidates.length === 0 ? (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-6 text-center text-xs text-amber-200">
                  Todos os times atuais do CBLOL estão marcados como <strong>Equipes Parceiras</strong>.
                  Remova a proteção de pelo menos 1 vaga em <em>Equipes Parceiras</em> para avaliar
                  um time de corte contra o Top {BR_TIER2_EVAL_TOP_N} do Tier 2 BR.
                </div>
              ) : (
                <>
                  {/* Seletores: Time de corte CBLOL × Top 6 Tier 2 BR */}
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
                    <div className="md:col-span-5 rounded-xl border border-rose-500/30 bg-rose-500/[0.05] p-3">
                      <label className="mb-1.5 block font-mono text-[10px] font-bold uppercase tracking-wider text-rose-300">
                        Time de Corte do CBLOL (Não-Parceiro)
                      </label>
                      <select
                        value={activeCutoff?.team.id ?? ""}
                        onChange={(e) => setSelectedCutoffId(e.target.value)}
                        className="w-full rounded-lg border border-white/15 bg-black/60 px-2.5 py-2 text-xs font-semibold text-bone focus:border-rose-400 focus:outline-none"
                      >
                        {cblolCutoffCandidates.map((c) => (
                          <option key={c.team.id} value={c.team.id}>
                            {c.team.name} ({c.team.tag}) · {c.stats.w}V-{c.stats.l}D · OVR{" "}
                            {Math.round(c.stats.ovr)}
                          </option>
                        ))}
                      </select>
                      <p className="mt-1.5 text-[10px] text-muted-foreground">
                        Lista ordenada do pior para o melhor não-parceiro.
                      </p>
                    </div>

                    <div className="md:col-span-7 rounded-xl border border-gold/30 bg-gold/[0.04] p-3">
                      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1">
                        <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-gold">
                          {BR_TIER2_EVAL_TOP_N} Vagas Independentes Elegíveis
                        </span>
                        {skippedAcademiesCount > 0 ? (
                          <span className="font-mono text-[9px] text-sky-300/90">
                            {skippedAcademiesCount} Academy{skippedAcademiesCount === 1 ? "" : "s"} pulada{skippedAcademiesCount === 1 ? "" : "s"} na cascata
                          </span>
                        ) : null}
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                        {topEligible.map((entry) => {
                          const ev = topEligibleEvaluations.get(entry.team.id);
                          const isSelected = activeTier2Candidate?.team.id === entry.team.id;
                          const isRejected = rejectedIds.has(entry.team.id);
                          return (
                            <button
                              key={entry.team.id}
                              type="button"
                              onClick={() => setSelectedTier2Id(entry.team.id)}
                              className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-left transition ${
                                isSelected
                                  ? "border-gold bg-gold/20"
                                  : isRejected
                                    ? "border-white/10 bg-black/25 opacity-55"
                                    : "border-white/10 bg-black/40 hover:border-gold/50"
                              }`}
                            >
                              <TeamLogo team={withOfficialLogo(entry.team)} size={20} />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-1">
                                  <span className="truncate font-mono text-[10px] font-bold text-bone">
                                    V{entry.evalSlot} {entry.team.tag}
                                  </span>
                                  {ev ? (
                                    <span
                                      className={`font-mono text-[9px] font-bold ${
                                        ev.verdict === "promote"
                                          ? "text-emerald-400"
                                          : ev.verdict === "keep"
                                            ? "text-rose-400"
                                            : "text-gold"
                                      }`}
                                    >
                                      {ev.delta >= 0 ? "+" : ""}
                                      {ev.delta.toFixed(1)}
                                    </span>
                                  ) : null}
                                </div>
                                <div className="truncate font-mono text-[9px] text-muted-foreground">
                                  #{entry.rankPos} · {entry.w}V-{entry.l}D · OVR {getBrTier2TeamOvr(entry.team)}
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Painel Principal: Confronto & Avaliação da IA */}
                  {activeEvaluation ? (
                    <div className="overflow-hidden rounded-2xl border border-white/15 bg-[#0a0c10]">
                      {/* Placar Comparativo */}
                      <div className="grid grid-cols-1 items-center gap-4 border-b border-white/10 bg-black/50 p-4 sm:grid-cols-11">
                        <div className="flex items-center gap-3 sm:col-span-5">
                          <TeamLogo team={withOfficialLogo(activeEvaluation.cblolTeam)} size={42} />
                          <div className="min-w-0">
                            <div className="font-mono text-[9px] font-bold uppercase tracking-wider text-rose-400">
                              Corte CBLOL (Tier 1)
                            </div>
                            <div className="flex items-center gap-1.5 font-display text-base font-bold text-bone truncate">
                              <CountryFlag code="BR" size="xs" />
                              <span className="truncate">{activeEvaluation.cblolTeam.name}</span>
                            </div>
                            <div className="font-mono text-[11px] text-muted-foreground">
                              {activeEvaluation.cblolStats.w}V-{activeEvaluation.cblolStats.l}D · OVR{" "}
                              {activeEvaluation.cblolStats.ovr}
                            </div>
                            <div className="mt-1 font-mono text-sm font-bold text-bone">
                              Nota IA:{" "}
                              <span className="text-rose-300">
                                {activeEvaluation.scoreCblol.toFixed(1)}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-col items-center justify-center sm:col-span-1">
                          <span className="font-display text-xs font-bold uppercase tracking-widest text-muted-foreground">
                            VS
                          </span>
                          <span
                            className={`mt-1 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                              activeEvaluation.delta >= 2
                                ? "bg-emerald-500/20 text-emerald-300"
                                : activeEvaluation.delta <= -2
                                  ? "bg-rose-500/20 text-rose-300"
                                  : "bg-gold/20 text-gold"
                            }`}
                          >
                            {activeEvaluation.delta >= 0 ? "+" : ""}
                            {activeEvaluation.delta.toFixed(1)}
                          </span>
                        </div>

                        <div className="flex items-center justify-end gap-3 text-right sm:col-span-5">
                          <div className="min-w-0">
                            <div className="font-mono text-[9px] font-bold uppercase tracking-wider text-emerald-400">
                              #{activeEvaluation.tier2RankPos} Tier 2 BR · Vaga {activeEvaluation.evalSlot ?? "—"}/{BR_TIER2_EVAL_TOP_N}
                            </div>
                            <div className="flex items-center justify-end gap-1.5 font-display text-base font-bold text-bone truncate">
                              <span className="truncate">{activeEvaluation.tier2Team.name}</span>
                              <CountryFlag code="BR" size="xs" />
                            </div>
                            <div className="font-mono text-[11px] text-muted-foreground">
                              {activeEvaluation.tier2Stats.w}V-{activeEvaluation.tier2Stats.l}D · OVR{" "}
                              {activeEvaluation.tier2Stats.ovr}
                            </div>
                            <div className="mt-1 font-mono text-sm font-bold text-bone">
                              Nota IA:{" "}
                              <span className="text-emerald-300">
                                {activeEvaluation.scoreTier2.toFixed(1)}
                              </span>
                            </div>
                          </div>
                          <TeamLogo team={withOfficialLogo(activeEvaluation.tier2Team)} size={42} />
                        </div>
                      </div>

                      {/* Veredito da IA */}
                      <div
                        className={`flex flex-wrap items-start gap-2.5 border-b border-white/10 px-4 py-3 ${
                          activeEvaluation.verdict === "promote"
                            ? "bg-emerald-500/10"
                            : activeEvaluation.verdict === "keep"
                              ? "bg-rose-500/10"
                              : "bg-gold/10"
                        }`}
                      >
                        <Sparkles
                          className={`mt-0.5 h-4 w-4 shrink-0 ${
                            activeEvaluation.verdict === "promote"
                              ? "text-emerald-400"
                              : activeEvaluation.verdict === "keep"
                                ? "text-rose-400"
                                : "text-gold"
                          }`}
                        />
                        <div className="min-w-0 flex-1">
                          <div
                            className={`font-display text-sm font-bold uppercase tracking-wider ${
                              activeEvaluation.verdict === "promote"
                                ? "text-emerald-300"
                                : activeEvaluation.verdict === "keep"
                                  ? "text-rose-300"
                                  : "text-gold"
                            }`}
                          >
                            {activeEvaluation.headline}
                          </div>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {activeEvaluation.summary}
                          </p>
                        </div>
                      </div>

                      {/* Critérios Lado a Lado */}
                      <div className="space-y-3 p-4">
                        {activeEvaluation.metrics.map((m) => (
                          <div key={m.id} className="space-y-1">
                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <span
                                className={`font-mono font-bold ${
                                  m.winner === "cblol" ? "text-rose-300" : "text-muted-foreground"
                                }`}
                              >
                                {m.cblolDisplay}
                              </span>
                              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-bone/90">
                                {m.label}
                              </span>
                              <span
                                className={`font-mono font-bold ${
                                  m.winner === "tier2" ? "text-emerald-300" : "text-muted-foreground"
                                }`}
                              >
                                {m.tier2Display}
                              </span>
                            </div>
                            <div className="grid grid-cols-2 gap-1.5">
                              <div className="flex justify-end overflow-hidden rounded-full bg-white/[0.06] h-2">
                                <div
                                  className={`h-full rounded-full transition-all ${
                                    m.winner === "cblol" ? "bg-rose-400" : "bg-rose-400/45"
                                  }`}
                                  style={{ width: `${Math.max(4, Math.min(100, m.cblolBarPct))}%` }}
                                />
                              </div>
                              <div className="flex justify-start overflow-hidden rounded-full bg-white/[0.06] h-2">
                                <div
                                  className={`h-full rounded-full transition-all ${
                                    m.winner === "tier2" ? "bg-emerald-400" : "bg-emerald-400/45"
                                  }`}
                                  style={{ width: `${Math.max(4, Math.min(100, m.tier2BarPct))}%` }}
                                />
                              </div>
                            </div>
                            <div className="text-[10px] text-muted-foreground">{m.note}</div>
                          </div>
                        ))}
                      </div>

                      {/* Decisão do Usuário */}
                      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-white/10 bg-black/40 px-4 py-3">
                        <button
                          type="button"
                          onClick={handleRejectCandidate}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/45 bg-rose-500/10 px-4 py-2 font-display text-xs font-bold uppercase tracking-wider text-rose-300 transition hover:bg-rose-500/20"
                        >
                          <XCircle className="h-4 w-4" />
                          Recusar (Manter {activeEvaluation.cblolTeam.tag})
                        </button>
                        <button
                          type="button"
                          onClick={handleApprovePromotion}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-4 py-2 font-display text-xs font-bold uppercase tracking-wider transition ${
                            activeEvaluation.verdict === "promote"
                              ? "border-emerald-400 bg-emerald-500 text-ink hover:bg-emerald-400"
                              : "border-gold/60 bg-gold/15 text-gold hover:bg-gold/25"
                          }`}
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          Aceitar {activeEvaluation.tier2Team.tag} no CBLOL
                        </button>
                      </div>
                    </div>
                  ) : null}
                </>
              )}
            </div>
          ) : (
            <div className="max-h-[52vh] space-y-1.5 overflow-auto pr-1">
              {tier2.recentMatches.length === 0 ? (
                <div className="rounded-lg border border-white/10 bg-black/25 p-6 text-center text-xs text-muted-foreground">
                  As partidas do Tier 2 BR começam automaticamente assim que as rodadas do CBLOL
                  forem simuladas.
                </div>
              ) : (
                tier2.recentMatches.map((m) => {
                  const a = teamById.get(m.teamAId);
                  const b = teamById.get(m.teamBId);
                  const aWon = m.winnerId === m.teamAId;
                  return (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs"
                    >
                      <span className="shrink-0 rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                        R{m.round}
                      </span>
                      <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
                        <span className={`truncate font-semibold ${aWon ? "text-bone" : "text-muted-foreground"}`}>
                          {a?.name ?? "?"}
                        </span>
                        <TeamLogo team={withOfficialLogo(a)} size={18} />
                      </div>
                      <div className="shrink-0 rounded border border-gold/25 bg-black/60 px-2 py-0.5 font-mono text-[11px] font-bold text-gold">
                        {m.scoreA} × {m.scoreB}
                      </div>
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        <TeamLogo team={withOfficialLogo(b)} size={18} />
                        <span className={`truncate font-semibold ${!aWon ? "text-bone" : "text-muted-foreground"}`}>
                          {b?.name ?? "?"}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function BrTier2Modal({
  championship,
  onClose,
  onSelectTeam,
}: {
  championship: Championship;
  onClose: () => void;
  onSelectTeam?: (team: Team) => void;
}) {
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-6"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-emerald-500/30 bg-[#0d0f13] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 bg-black/40 px-5 py-3.5">
          <div>
            <h2 className="flex items-center gap-2 font-display text-lg font-bold uppercase tracking-wider text-bone">
              <CountryFlag code="BR" size="sm" />
              Tier 2 BR · Liga de Atividade (Oculta)
            </h2>
            <p className="text-[11px] text-muted-foreground">
              Sincronizada automaticamente com o split de {championship.name} · Top{" "}
              {BR_TIER2_EVAL_TOP_N} avaliado p/ CBLOL · Sem título oficial
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted-foreground transition hover:bg-white/10 hover:text-white"
            aria-label="Fechar Tier 2 BR"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          <BrTier2Panel
            championship={championship}
            onSelectTeam={(t) => {
              onSelectTeam?.(t);
            }}
          />
        </div>
      </div>
    </div>,
    document.body,
  );
}
