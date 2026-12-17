import { Fragment, useMemo, useState, memo } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import type { FranchiseGovernance, Phase, Group, Team } from "@/lib/lol/types";
import { rankGroupStandings, type StandingsRow } from "@/lib/lol/generate";
import { rosterStrength } from "@/lib/lol/players";
import { isFranchiseTeam } from "@/lib/lol/promotion";
import { computeGoldenRoads } from "@/lib/lol/golden-road";
import { useStore } from "@/lib/lol/store";
import { TeamLogo } from "./team-logo";
import { TeamRosterInline } from "./team-roster-inline";

function computeStandings(phase: Phase, group: Group): StandingsRow[] {
  const teamSet = new Set(group.teamIds);
  const groupMatches = phase.matches.filter(
    (m) =>
      m.groupId === group.id ||
      (m.groupId === "cross-conference" &&
        ((m.teamAId && teamSet.has(m.teamAId)) || (m.teamBId && teamSet.has(m.teamBId)))),
  );
  return rankGroupStandings(group.teamIds, groupMatches);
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
  const rows = useMemo(() => computeStandings(phase, group), [phase, group]);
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

  return (
    <div className="noise-layer border-2 border-ink bg-card shadow-[4px_4px_0_0_var(--blood)]">
      <div className="flex items-center justify-between border-b-2 border-ink bg-blood px-4 py-2 text-bone">
        <h3 className="font-display text-lg uppercase tracking-widest">{group.name}</h3>
        <span
          className="font-display text-xs uppercase tracking-widest opacity-80"
          title="Critérios de desempate: 1º Confronto Direto (H2H) · 2º Saldo de Mapas · 3º Força das Vitórias"
        >
          Classificação · H2H / SG
        </span>
      </div>
      <table className="w-full">
        <thead className="bg-ink text-bone">
          <tr className="text-[10px] uppercase tracking-widest">
            <th className="w-8 px-2 py-2 text-left">#</th>
            <th className="px-3 py-2 text-left">Time</th>
            <th className="w-12 px-1 py-2 text-center text-gold">V</th>
            <th className="w-12 px-1 py-2 text-center text-blood">D</th>
            <th className="w-24 px-2 py-2 text-center">Forma</th>
            <th
              className="w-10 px-1 py-2 text-center text-gold"
              title="Força do elenco (média dos titulares, curva de idade aplicada)"
            >
              EL
            </th>
            <th className="w-16 px-2 py-2 text-center">%</th>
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
            return (
              <Fragment key={r.teamId}>
                <tr
                  onClick={() => setExpandedTeamId(isExpanded ? null : r.teamId)}
                  className={`cursor-pointer border-t border-ink/60 transition-colors ${
                    inQualify ? "bg-gold/8" : inRelegate ? "bg-blood/15" : "odd:bg-black/20"
                  } hover:bg-blood/15`}
                >
                  <td className="px-2 py-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`h-full w-1.5 self-stretch ${
                          inQualify ? "bg-gold" : inRelegate ? "bg-blood" : "bg-border"
                        }`}
                        style={{ minHeight: 24 }}
                      />
                      <span
                        className={`font-display text-lg ${
                          inQualify
                            ? "text-gold"
                            : inRelegate
                              ? "text-blood"
                              : "text-muted-foreground"
                        }`}
                      >
                        {i + 1}
                      </span>
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <TeamLogo team={t} size={26} />
                        <div className="flex flex-col leading-tight">
                          <span className="inline-flex items-center gap-1.5 font-display text-base uppercase tracking-wider text-bone">
                            {t?.name}
                            {(() => {
                              const gr = t?.name
                                ? goldenRoadByTeam.get(t.name.trim().toLowerCase())
                                : undefined;
                              if (!gr || gr.length === 0) return null;
                              return (
                                <span
                                  title={`✨ Imortal da Golden Road (${gr.map((r) => r.year).join(", ")}) — Venceu 2 Splits + MSI + Worlds no mesmo ano`}
                                  className="rounded border border-gold/70 bg-gradient-to-r from-amber-500/25 via-yellow-400/25 to-amber-500/25 px-1.5 py-0.5 font-mono text-[9px] font-black uppercase tracking-wider text-gold shadow-[0_0_8px_rgba(234,179,8,0.35)]"
                                >
                                  ✨ GR{gr.length > 1 ? ` ×${gr.length}` : ""}
                                </span>
                              );
                            })()}
                          </span>
                          <span className="text-[10px] uppercase tracking-widest text-muted-foreground">
                            {t?.tag}
                          </span>
                        </div>
                        {isFixedFranchise ? (
                          <span
                            className="ml-1 rounded border border-emerald-500/45 bg-emerald-500/12 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-emerald-300"
                            title="Vaga fixa (franquia protegida contra rebaixamento)"
                          >
                            🛡️ Fixo
                          </span>
                        ) : franchiseActive ? (
                          <span
                            className="ml-1 rounded border border-border/60 bg-black/40 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-muted-foreground"
                            title="Vaga convidada (disputa permanência com o Tier 2)"
                          >
                            Tier 2
                          </span>
                        ) : null}
                        {classification?.[r.teamId] === "qualified" ? (
                          <span className="ml-1 border border-emerald-500/70 bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-widest text-emerald-300">
                            Classificado
                          </span>
                        ) : null}
                        {classification?.[r.teamId] === "eliminated" ? (
                          <span className="ml-1 border border-blood/70 bg-blood/15 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-widest text-blood">
                            Eliminado
                          </span>
                        ) : null}
                      </div>
                      <span
                        className="shrink-0 rounded border border-border/60 bg-black/40 p-1 text-muted-foreground transition-colors hover:border-gold/60 hover:text-gold"
                        title={isExpanded ? "Ocultar elenco" : "Ver elenco completo"}
                      >
                        {isExpanded ? (
                          <ChevronUp className="h-3.5 w-3.5 text-gold" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </span>
                    </div>
                  </td>
                  <td className="px-1 py-2 text-center font-display text-lg text-gold">{r.w}</td>
                  <td className="px-1 py-2 text-center font-display text-lg text-blood">{r.l}</td>
                  <td className="px-2 py-2 text-center">
                    <div className="flex items-center justify-center gap-0.5">
                      {(last5?.[r.teamId] ?? []).map((res, j) => (
                        <span
                          key={j}
                          className={`inline-block px-1 font-mono text-[10px] font-bold ${
                            res === "W" ? "bg-emerald-500/80 text-black" : "bg-blood/80 text-bone"
                          }`}
                        >
                          {res}
                        </span>
                      ))}
                      {(last5?.[r.teamId] ?? []).length === 0 ? (
                        <span className="text-[10px] uppercase tracking-widest text-muted-foreground">
                          —
                        </span>
                      ) : null}
                    </div>
                  </td>
                  <td
                    className="px-1 py-2 text-center font-display text-sm tabular-nums text-bone"
                    title={t ? `Elenco de ${t.name}` : undefined}
                  >
                    {teamStrength != null ? Math.round(teamStrength) : "—"}
                  </td>
                  <td className="px-2 py-2 text-center font-mono text-xs text-muted-foreground">
                    {(r.pct * 100).toFixed(0)}%
                  </td>
                </tr>
                {isExpanded ? (
                  <tr className="border-t border-gold/30 bg-ink/80">
                    <td colSpan={7} className="p-0">
                      <TeamRosterInline team={t} />
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            );
          })}
        </tbody>
      </table>
      {qualifySlots > 0 ? (
        <div className="border-t border-ink/60 bg-black/40 px-4 py-1.5 text-[10px] font-bold uppercase tracking-widest text-gold">
          ▸ Top {qualifySlots} classifica
        </div>
      ) : null}
      {relegateRowIds.size > 0 ? (
        <div className="border-t border-ink/60 bg-blood/20 px-4 py-1.5 text-[10px] font-bold uppercase tracking-widest text-blood">
          {franchiseActive
            ? `▼ Zona de rebaixamento direto — ${relegateRowIds.size} piores Convidados caem (Fixos 🛡️ imunes)`
            : `▼ Zona de rebaixamento direto — ${relegateRowIds.size} últimos caem para a Série B`}
        </div>
      ) : null}
    </div>
  );
});