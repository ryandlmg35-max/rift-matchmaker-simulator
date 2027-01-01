import { Fragment, useMemo, useState, memo } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import type { FranchiseGovernance, Phase, Group, Team } from "@/lib/lol/types";
import { rankGroupStandings, type StandingsRow } from "@/lib/lol/generate";
import { rosterStrength } from "@/lib/lol/players";
import { isFranchiseTeam } from "@/lib/lol/promotion";
import { computeGoldenRoads } from "@/lib/lol/golden-road";
import { evaluateGroupMathematicalStatus } from "@/lib/lol/championship-standings";
import { useStore } from "@/lib/lol/store";
import { TeamLogo } from "./team-logo";
import { CountryFlag } from "./country-flag";
import { TeamRosterInline } from "./team-roster-inline";

function getGroupMatches(phase: Phase, group: Group) {
  const teamSet = new Set(group.teamIds);
  return phase.matches.filter(
    (m) =>
      m.groupId === group.id ||
      (m.groupId === "cross-conference" &&
        ((m.teamAId && teamSet.has(m.teamAId)) || (m.teamBId && teamSet.has(m.teamBId)))),
  );
}

export const StandingsTable = memo(function StandingsTable({
  teams,
  phase,
  group,
  qualifySlots = 0,
  relegateTeamIds,
  franchise,
  last5,
  classification,
}: {
  /** Times da série a que esta fase pertence. */
  teams: Team[];
  phase: Phase;
  group: Group;
  qualifySlots?: number;
  /** Ids dos times na zona de rebaixamento (linha vermelha na tabela). */
  relegateTeamIds?: string[];
  /** Sistema de Franquias / Vagas Fixas (times fixos são imunes ao rebaixamento). */
  franchise?: FranchiseGovernance;
  /** Últimos 5 resultados por time ("W"/"L") — coluna Forma. */
  last5?: Record<string, ("W" | "L")[]>;
  /**
   * Situação de cada time na fase (play-in internacional): "qualified" (passou)
   * ou "eliminated" (eliminado). Vira badge na linha da tabela.
   */
  classification?: Record<string, "qualified" | "eliminated">;
}) {
  const { championships } = useStore();
  const goldenRoadByTeam = useMemo(
    () => computeGoldenRoads(championships, teams[0]?.game ?? "lol").byTeam,
    [championships, teams],
  );
  const groupMatches = useMemo(() => getGroupMatches(phase, group), [phase, group]);
  const rows = useMemo(
    () => rankGroupStandings(group.teamIds, groupMatches),
    [group.teamIds, groupMatches],
  );
  const mathStatus = useMemo(() => {
    const isRoundRobin =
      phase.config?.kind === "groups" && phase.config.format !== "gsl";
    if (!isRoundRobin || qualifySlots <= 0 || qualifySlots >= rows.length) return null;
    return evaluateGroupMathematicalStatus(group.teamIds, rows, groupMatches, qualifySlots);
  }, [phase.config, qualifySlots, rows, group.teamIds, groupMatches]);
  const teamById = useMemo(() => Object.fromEntries(teams.map((t) => [t.id, t])), [teams]);
  const relegateSet = useMemo(() => new Set(relegateTeamIds ?? []), [relegateTeamIds]);
  // Quantas vagas de rebaixamento pertencem a este grupo:
  // - Liga aberta: sempre FIXAS nas últimas posições da tabela.
  // - Liga com Franquias: os piores times CONVIDADOS (não fixos) disputam o Play-In com o Tier 2.
  const franchiseActive = !!franchise?.enabled;
  const relegateRowIds = useMemo(() => {
    if (relegateSet.size === 0) return new Set<string>();
    const countInGroup = rows.filter((r) => relegateSet.has(r.teamId)).length;
    const slots = Math.min(countInGroup, Math.max(0, rows.length - qualifySlots));
    if (slots <= 0) return new Set<string>();
    if (franchiseActive) {
      // No modo Franquias, os 3 piores convidados (não-fixos) caem direto para a Série B
      const guestRows = rows.filter((r) => {
        const t = teamById[r.teamId];
        return t ? !isFranchiseTeam(t, franchise) : true;
      });
      return new Set(guestRows.slice(-slots).map((r) => r.teamId));
    }
    return new Set(rows.slice(-slots).map((r) => r.teamId));
  }, [rows, relegateSet, qualifySlots, franchiseActive, teamById, franchise]);
  const [expandedTeamId, setExpandedTeamId] = useState<string | null>(null);

  const showQualifyCutoff = qualifySlots > 0 && qualifySlots < rows.length;
  const firstRelegateIdx =
    !franchiseActive && relegateRowIds.size > 0
      ? rows.findIndex((r, idx) => !(qualifySlots > 0 && idx < qualifySlots) && relegateRowIds.has(r.teamId))
      : -1;

  return (
    <div className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#0e1118] shadow-[0_14px_38px_-14px_rgba(0,0,0,0.85)]">
      {/* Faixa superior estilo broadcast */}
      <div className="flex items-center justify-between border-b border-white/10 bg-gradient-to-r from-[#8f1d24] via-[#7c1920] to-[#561116] px-4 py-2.5 text-white">
        <h3 className="font-display text-base font-extrabold uppercase tracking-[0.14em] sm:text-lg">
          {group.name}
        </h3>
        <span
          className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-white/75"
          title="Critérios de desempate: 1º Confronto Direto (H2H) · 2º Saldo de Mapas · 3º Força das Vitórias"
        >
          Classificação · H2H / SG
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[540px] border-collapse">
          <thead>
            <tr className="border-b border-white/[0.06] bg-[#0a0d13] font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">
              <th className="w-11 py-2.5 pl-3 pr-1 text-left">#</th>
              <th className="px-3 py-2.5 text-left">Time</th>
              <th className="w-11 px-1 py-2.5 text-center text-[#e5bf52]">V</th>
              <th className="w-11 px-1 py-2.5 text-center text-[#e05252]">D</th>
              <th className="w-28 px-2 py-2.5 text-center">Forma</th>
              <th
                className="w-12 px-1 py-2.5 text-center text-slate-300"
                title="Força do elenco (média dos titulares, curva de idade aplicada)"
              >
                EL
              </th>
              <th className="w-14 py-2.5 pl-1 pr-3 text-right">%</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const t = teamById[r.teamId];
              const teamStrength = rosterStrength(t?.roster);
              const inQualify = qualifySlots > 0 && i < qualifySlots;
              const inRelegate = !inQualify && relegateRowIds.has(r.teamId);
              const isFixedFranchise = franchiseActive && !!t && isFranchiseTeam(t, franchise);
              const isExpanded = expandedTeamId === r.teamId;
              const isQualifyCutoffRow = showQualifyCutoff && i === qualifySlots - 1;
              const showRelegateHeaderBefore = firstRelegateIdx > 0 && i === firstRelegateIdx;
              const explicitStatus = classification?.[r.teamId];
              const isMathQualified =
                !explicitStatus && !!mathStatus?.qualified.has(r.teamId);
              const isMathEliminated =
                !explicitStatus && !!mathStatus?.eliminated.has(r.teamId);
              const remGames = mathStatus?.remainingByTeam.get(r.teamId) ?? 0;
              const maxWins = mathStatus?.maxWinsByTeam.get(r.teamId) ?? r.w;
              const showQualifiedBadge = explicitStatus === "qualified" || isMathQualified;
              const showEliminatedBadge = explicitStatus === "eliminated" || isMathEliminated;

              return (
                <Fragment key={r.teamId}>
                  {showRelegateHeaderBefore ? (
                    <tr className="pointer-events-none bg-[#0b0d13]">
                      <td colSpan={7} className="px-4 py-1.5">
                        <div className="flex items-center gap-3">
                          <div className="h-px flex-1 bg-gradient-to-r from-transparent via-rose-500/45 to-rose-500/60" />
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/45 bg-[#1b0e12] px-3 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-rose-400">
                            ▼ Zona de Rebaixamento ({relegateRowIds.size})
                          </span>
                          <div className="h-px flex-1 bg-gradient-to-l from-transparent via-rose-500/45 to-rose-500/60" />
                        </div>
                      </td>
                    </tr>
                  ) : null}

                  <tr
                    onClick={() => setExpandedTeamId(isExpanded ? null : r.teamId)}
                    className={`group cursor-pointer border-t border-white/[0.045] transition-colors ${
                      inQualify
                        ? "bg-gradient-to-r from-[#241d11]/90 via-[#1a1610]/75 to-[#10131b]/70 hover:from-[#2f2616] hover:via-[#221d14] hover:to-[#161a25]"
                        : inRelegate || showEliminatedBadge
                          ? "bg-gradient-to-r from-[#261116]/85 via-[#1a1014]/70 to-[#10131b]/70 hover:from-[#32151c]"
                          : "bg-[#0f131b] even:bg-[#121620] hover:bg-white/[0.045]"
                    } ${isMathEliminated && !inRelegate ? "opacity-80" : ""}`}
                  >
                    <td className="py-2.5 pl-2.5 pr-1">
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`h-6 w-[3px] shrink-0 rounded-full ${
                            inQualify
                              ? "bg-gradient-to-b from-[#f3d26a] to-[#c4962b]"
                              : inRelegate || showEliminatedBadge
                                ? "bg-gradient-to-b from-rose-400 to-rose-600"
                                : "bg-white/10"
                          }`}
                        />
                        <span
                          className={`font-display text-base font-bold tabular-nums ${
                            inQualify
                              ? "text-[#e5bf52]"
                              : inRelegate || showEliminatedBadge
                                ? "text-rose-400"
                                : "text-slate-400"
                          }`}
                        >
                          {i + 1}
                        </span>
                      </div>
                    </td>

                    <td className="px-3 py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <TeamLogo team={t} size={26} />
                          <div className="flex min-w-0 flex-col leading-tight">
                            <span className="inline-flex items-center gap-1.5 truncate font-display text-sm font-bold uppercase tracking-[0.06em] text-slate-100 sm:text-[15px]">
                              {t?.guestInLeague ? (
                                <CountryFlag code={t.originRegion || "BR"} size="xs" />
                              ) : null}
                              <span className="truncate">{t?.name}</span>
                              {t?.guestInLeague ? (
                                <span
                                  title="Time brasileiro jogando de favor na LCS para manter o elenco em atividade — mantém bandeira/jogadores BR e continua pedindo vaga no CBLOL."
                                  className="shrink-0 rounded border border-emerald-500/45 bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-emerald-300"
                                >
                                  Convidado
                                </span>
                              ) : null}
                              {(() => {
                                const gr = t?.name
                                  ? goldenRoadByTeam.get(t.name.trim().toLowerCase())
                                  : undefined;
                                if (!gr || gr.length === 0) return null;
                                return (
                                  <span
                                    title={`✨ Imortal da Golden Road (${gr.map((rec) => rec.year).join(", ")}) — Venceu 2 Splits + MSI + Worlds no mesmo ano`}
                                    className="shrink-0 rounded border border-[#d4af37]/60 bg-gradient-to-r from-amber-500/20 via-yellow-400/20 to-amber-500/20 px-1.5 py-0.5 font-mono text-[9px] font-black uppercase tracking-wider text-[#f2d06b] shadow-[0_0_8px_rgba(212,175,55,0.28)]"
                                  >
                                    ✨ GR{gr.length > 1 ? ` ×${gr.length}` : ""}
                                  </span>
                                );
                              })()}
                            </span>
                            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-500">
                              {t?.tag}
                            </span>
                          </div>
                          {isFixedFranchise ? (
                            <span
                              className="ml-1 shrink-0 rounded border border-emerald-500/40 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-emerald-300"
                              title="Vaga fixa (franquia protegida contra rebaixamento)"
                            >
                              🛡️ Fixo
                            </span>
                          ) : franchiseActive ? (
                            <span
                              className="ml-1 shrink-0 rounded border border-white/10 bg-white/5 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-slate-400"
                              title="Vaga convidada (disputa permanência com o Tier 2)"
                            >
                              Tier 2
                            </span>
                          ) : null}
                          {showQualifiedBadge ? (
                            <span
                              className="ml-1 shrink-0 rounded border border-emerald-500/50 bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-emerald-300"
                              title={
                                isMathQualified && remGames > 0
                                  ? `Classificado matematicamente para o Top ${qualifySlots} (faltam ${remGames} jogo${remGames === 1 ? "" : "s"})`
                                  : `Classificado para o Top ${qualifySlots}`
                              }
                            >
                              Classificado
                            </span>
                          ) : null}
                          {showEliminatedBadge ? (
                            <span
                              className="ml-1 shrink-0 rounded border border-rose-500/50 bg-rose-500/15 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-rose-400"
                              title={
                                isMathEliminated && remGames > 0
                                  ? `Eliminado matematicamente — máx. ${maxWins}V possível (faltam ${remGames} jogo${remGames === 1 ? "" : "s"})`
                                  : "Eliminado da disputa pelo Top " + qualifySlots
                              }
                            >
                              Eliminado
                            </span>
                          ) : null}
                        </div>
                        <span
                          className="shrink-0 rounded-md border border-white/[0.06] bg-white/[0.03] p-1 text-slate-500 opacity-60 transition-all group-hover:border-[#d4af37]/40 group-hover:text-[#e5bf52] group-hover:opacity-100"
                          title={isExpanded ? "Ocultar elenco" : "Ver elenco completo"}
                        >
                          {isExpanded ? (
                            <ChevronUp className="h-3.5 w-3.5 text-[#e5bf52]" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" />
                          )}
                        </span>
                      </div>
                    </td>

                    <td className="px-1 py-2.5 text-center font-mono text-sm font-bold tabular-nums text-[#e5bf52]">
                      {r.w}
                    </td>
                    <td className="px-1 py-2.5 text-center font-mono text-sm font-bold tabular-nums text-[#e05252]">
                      {r.l}
                    </td>

                    <td className="px-2 py-2.5 text-center">
                      <div className="flex items-center justify-center gap-1">
                        {(last5?.[r.teamId] ?? []).map((res, j) => (
                          <span
                            key={j}
                            className={`inline-flex h-[18px] w-[18px] items-center justify-center rounded-[3px] font-mono text-[9px] font-black ${
                              res === "W"
                                ? "bg-emerald-500/90 text-slate-950"
                                : "bg-rose-600/90 text-white"
                            }`}
                          >
                            {res}
                          </span>
                        ))}
                        {(last5?.[r.teamId] ?? []).length === 0 ? (
                          <span className="font-mono text-[10px] text-slate-600">—</span>
                        ) : null}
                      </div>
                    </td>

                    <td
                      className="px-1 py-2.5 text-center font-mono text-xs font-bold tabular-nums text-slate-200"
                      title={t ? `Elenco de ${t.name}` : undefined}
                    >
                      {teamStrength != null ? Math.round(teamStrength) : "—"}
                    </td>

                    <td className="py-2.5 pl-1 pr-3 text-right font-mono text-xs font-medium tabular-nums text-slate-400">
                      {(r.pct * 100).toFixed(0)}%
                    </td>
                  </tr>

                  {isExpanded ? (
                    <tr className="border-t border-[#d4af37]/25 bg-[#0a0d13]">
                      <td colSpan={7} className="p-0">
                        <TeamRosterInline team={t} />
                      </td>
                    </tr>
                  ) : null}

                  {/* Linha divisória centralizada de classificação (igual broadcast) */}
                  {isQualifyCutoffRow ? (
                    <tr className="pointer-events-none bg-[#0b0e14]">
                      <td colSpan={7} className="px-4 py-2">
                        <div className="flex items-center gap-3">
                          <div className="h-px flex-1 bg-gradient-to-r from-transparent via-[#d4af37]/40 to-[#d4af37]/65" />
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#d4af37]/50 bg-[#17140d] px-3.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#e5bf52] shadow-[0_0_12px_rgba(212,175,55,0.16)]">
                            ✦ Top {qualifySlots} classifica
                          </span>
                          <div className="h-px flex-1 bg-gradient-to-l from-transparent via-[#d4af37]/40 to-[#d4af37]/65" />
                        </div>
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Rodapé apenas se todos classificarem ou se for modo Franquias (rebaixamento não contíguo) */}
      {qualifySlots > 0 && !showQualifyCutoff ? (
        <div className="border-t border-white/[0.06] bg-[#0a0d13] px-4 py-2 text-center font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#e5bf52]">
          ✦ Top {qualifySlots} classifica
        </div>
      ) : null}
      {relegateRowIds.size > 0 && franchiseActive ? (
        <div className="border-t border-rose-500/20 bg-[#180d11] px-4 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-rose-400">
          ▼ Zona de rebaixamento direto — {relegateRowIds.size} piores Convidados caem (Fixos 🛡️ imunes)
        </div>
      ) : null}
    </div>
  );
});
