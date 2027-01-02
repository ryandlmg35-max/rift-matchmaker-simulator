import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { EyeOff, RefreshCw, Search, Shield, Swords, X } from "lucide-react";
import type { Championship, Team } from "@/lib/lol/types";
import { useStore } from "@/lib/lol/store";
import { getBrTier2TeamOvr, sortBrTier2Standings } from "@/lib/lol/br-tier2";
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
  const { championships, syncBrTier2 } = useStore();
  const [search, setSearch] = useState("");
  const [view, setView] = useState<"standings" | "matches">("standings");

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

  const ranked = useMemo(
    () => sortBrTier2Standings(tier2?.teams ?? []),
    [tier2?.teams],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return ranked;
    return ranked.filter(
      (e) =>
        e.team.name.toLowerCase().includes(q) ||
        e.team.tag.toLowerCase().includes(q) ||
        e.originLabel.toLowerCase().includes(q),
    );
  }, [ranked, search]);

  const teamById = useMemo(() => {
    const map = new Map<string, Team>();
    for (const e of tier2?.teams ?? []) map.set(e.team.id, e.team);
    return map;
  }, [tier2?.teams]);

  const handleSync = () => {
    const res = syncBrTier2(championship.id, { forceRefresh: true, evacuateLcs: true });
    if (res.evacuated === 0) {
      toast.success(`🇧🇷 Tier 2 BR sincronizado (${res.total} times)!`, {
        description: `Rodada ${res.currentRound}/${res.totalRounds} · Nenhum convidado BR restante na LCS.`,
      });
    }
  };

  return (
    <div className="space-y-4">
      {/* Banner discreto deixando claro que é oculto e sem título */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/[0.06] px-4 py-3">
        <div className="flex items-start gap-2.5">
          <EyeOff className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-display text-sm font-bold uppercase tracking-wider text-emerald-300">
                Tier 2 BR (Oculto)
              </span>
              <span className="rounded border border-white/15 bg-black/40 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                Sem Título Oficial
              </span>
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Todos os clubes brasileiros fora do CBLOL seguem ativos durante o split do CBLOL para
              evoluir elencos e pedir vaga. Não polui a página inicial, ranking nem Hall da Fama.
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
          {/* Filtros */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-lg border border-white/10 bg-black/40 p-0.5">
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
                onClick={() => setView("matches")}
                className={`inline-flex items-center gap-1 rounded-md px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-wider transition ${
                  view === "matches"
                    ? "bg-gold/20 text-gold"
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
                  {filtered.map((entry) => {
                    const rankPos = ranked.findIndex((r) => r.team.id === entry.team.id) + 1;
                    const sg = entry.gameW - entry.gameL;
                    const ovr = getBrTier2TeamOvr(entry.team);
                    return (
                      <tr
                        key={entry.team.id}
                        onClick={() => onSelectTeam?.(entry.team)}
                        className={`transition-colors hover:bg-white/[0.04] ${
                          onSelectTeam ? "cursor-pointer" : ""
                        }`}
                      >
                        <td className="px-3 py-2 font-mono text-[11px] font-bold text-muted-foreground">
                          {rankPos}º
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-2">
                            <TeamLogo team={withOfficialLogo(entry.team)} size={24} />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 font-semibold text-bone truncate">
                                <CountryFlag code="BR" size="xs" />
                                <span className="truncate">{entry.team.name}</span>
                                <span className="font-mono text-[10px] text-muted-foreground">
                                  {entry.team.tag}
                                </span>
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
                              entry.form.map((f, idx) => (
                                <span
                                  key={idx}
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
              Sincronizada automaticamente com o split de {championship.name} · Sem título oficial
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
