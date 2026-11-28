import { useMemo } from "react";
import { Crown, Flame, Swords, Trophy, TrendingUp } from "lucide-react";
import type { CareerTeam, Championship, Phase, Team } from "@/lib/lol/types";
import { effectiveRating, ensureRoster, pickStarters, playerOverall } from "@/lib/lol/players";
import { getMomentumState, seasonRecords } from "@/lib/lol/momentum";
import { TeamLogo } from "./team-logo";

interface FavoriteEntry {
  team: Team;
  power: number;
  chancePct: number;
  odds: string;
  rating: number;
  form: number;
  wins: number;
  losses: number;
  titles: number;
  starName: string;
  starOvr: number;
  eliminated: boolean;
}

function getEliminatedTeamIds(phases: Phase[], teams: Team[]): Set<string> {
  const eliminated = new Set<string>();
  const lastPhase = phases[phases.length - 1];
  if (!lastPhase || lastPhase.kind !== "bracket" || !lastPhase.matches?.length) return eliminated;

  // Se o bracket já começou, times que não estão no bracket ou já perderam sem jogos pendentes
  const inBracket = new Set<string>();
  const hasOpenMatch = new Set<string>();
  const lostInBracket = new Set<string>();

  for (const m of lastPhase.matches) {
    if (m.bye) continue;
    if (m.teamAId) inBracket.add(m.teamAId);
    if (m.teamBId) inBracket.add(m.teamBId);
    if (!m.winnerId) {
      if (m.teamAId) hasOpenMatch.add(m.teamAId);
      if (m.teamBId) hasOpenMatch.add(m.teamBId);
    } else {
      const loser = m.winnerId === m.teamAId ? m.teamBId : m.teamAId;
      if (loser) lostInBracket.add(loser);
    }
  }

  if (inBracket.size > 0) {
    for (const t of teams) {
      if (!inBracket.has(t.id)) {
        eliminated.add(t.id);
      } else if (lostInBracket.has(t.id) && !hasOpenMatch.has(t.id)) {
        // Verifica se é o campeão da última partida
        const finalMatch = lastPhase.matches[lastPhase.matches.length - 1];
        if (finalMatch?.winnerId !== t.id) {
          eliminated.add(t.id);
        }
      }
    }
  }
  return eliminated;
}

export function TitleFavoritesPanel({
  championship,
  teams,
  phases,
  careerTable,
  onSelectTeam,
}: {
  championship: Championship;
  teams: Team[];
  phases: Phase[];
  careerTable?: Record<string, CareerTeam>;
  onSelectTeam?: (team: Team) => void;
}) {
  const favorites = useMemo<FavoriteEntry[]>(() => {
    if (teams.length === 0) return [];
    const records = seasonRecords(phases);
    const momentumMap = championship.momentum ?? {};
    const eliminatedSet = getEliminatedTeamIds(phases, teams);

    const raw = teams.map((team) => {
      const key = team.name.trim().toLowerCase();
      const careerEntry = careerTable?.[key];
      const baseRating = careerEntry?.rating ?? 50;
      const roster = ensureRoster(team) ?? [];
      const starters = pickStarters(roster);
      const effRating = Math.round(effectiveRating(baseRating, roster, team.synergy, team.culture));
      const mom = getMomentumState(momentumMap, team.id);
      const rec = records.get(team.id);
      const wins = rec?.w ?? 0;
      const losses = rec?.l ?? 0;
      const titles = careerEntry?.titles ?? 0;

      const star =
        starters.length > 0
          ? [...starters].sort((a, b) => playerOverall(b) - playerOverall(a))[0]
          : roster[0];

      const winBonus = (wins - losses) * 1.4;
      const formBonus = (mom.form - 50) * 0.14;
      const prestigeBonus = Math.min(4.5, titles * 0.6);
      const power = effRating + winBonus + formBonus + prestigeBonus;

      return {
        team,
        power,
        rating: effRating,
        form: Math.round(mom.form),
        wins,
        losses,
        titles,
        starName: star?.ign ?? team.tag,
        starOvr: star ? Math.round(playerOverall(star)) : effRating,
        eliminated: eliminatedSet.has(team.id),
      };
    });

    // Softmax apenas entre os times vivos (ou todos se todos estiverem marcados)
    const alive = raw.filter((r) => !r.eliminated);
    const activePool = alive.length > 0 ? alive : raw;
    const maxPower = Math.max(...activePool.map((r) => r.power));
    const temperature = 4.8;
    const weights = activePool.map((r) => Math.exp((r.power - maxPower) / temperature));
    const sumWeights = weights.reduce((a, b) => a + b, 0) || 1;
    const probById = new Map<string, number>();
    activePool.forEach((r, idx) => {
      probById.set(r.team.id, (weights[idx] / sumWeights) * 100);
    });

    return raw
      .map((r) => {
        const pct = r.eliminated && alive.length > 0 ? 0 : (probById.get(r.team.id) ?? 0);
        const oddsVal = pct > 0.5 ? Math.max(1.1, 100 / pct) : 99;
        return {
          ...r,
          chancePct: Number(pct.toFixed(1)),
          odds: pct > 0 ? `${oddsVal.toFixed(2)}x` : "—",
        };
      })
      .sort((a, b) => b.chancePct - a.chancePct || b.power - a.power);
  }, [championship.momentum, teams, phases, careerTable]);

  if (favorites.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border/60 bg-black/40 p-10 text-center text-sm text-muted-foreground">
        Adicione times ao campeonato para calcular os favoritos ao título.
      </div>
    );
  }

  const top3 = favorites.slice(0, 3);

  const getTierBadge = (idx: number, eliminated: boolean) => {
    if (eliminated) {
      return {
        label: "Eliminado",
        cls: "border-border/50 bg-black/40 text-muted-foreground",
      };
    }
    if (idx === 0) {
      return {
        label: "👑 Grande Favorito",
        cls: "border-gold/60 bg-gold/20 text-gold",
      };
    }
    if (idx <= 2) {
      return {
        label: "🔥 Candidato Forte",
        cls: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
      };
    }
    if (idx <= 5) {
      return {
        label: "⚔️ Corre por Fora",
        cls: "border-sky-500/40 bg-sky-500/15 text-sky-300",
      };
    }
    return {
      label: "🎲 Azarão",
      cls: "border-border/50 bg-muted/20 text-muted-foreground",
    };
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gold/30 pb-3">
        <div>
          <h2 className="flex items-center gap-2 font-display text-lg font-bold uppercase tracking-wider text-gold">
            <Trophy className="h-4 w-4" /> Favoritos ao Título — {championship.name}
          </h2>
          <p className="text-xs text-muted-foreground">
            Probabilidade calculada em tempo real por força do elenco, momento (forma), campanha atual e peso de camisa.
          </p>
        </div>
      </div>

      {/* Pódio Top 3 Favoritos */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {top3.map((entry, idx) => {
          const isFirst = idx === 0;
          return (
            <button
              key={entry.team.id}
              type="button"
              onClick={() => onSelectTeam?.(entry.team)}
              className={`group relative overflow-hidden rounded-xl border-2 p-4 text-left transition-all hover:-translate-y-0.5 ${
                isFirst
                  ? "border-gold bg-gradient-to-b from-gold/15 via-black/70 to-black/85 shadow-[0_0_30px_rgba(234,179,8,0.18)]"
                  : "border-border/70 bg-gradient-to-b from-card/70 to-black/80 hover:border-gold/50"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <span
                  className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                    isFirst
                      ? "border-gold bg-gold/25 text-gold"
                      : "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                  }`}
                >
                  {isFirst ? <Crown className="h-3 w-3" /> : <Flame className="h-3 w-3" />}
                  #{idx + 1} {isFirst ? "Favorito #1" : "Candidato"}
                </span>
                <span className="font-mono text-xs font-bold text-muted-foreground">
                  Odd {entry.odds}
                </span>
              </div>

              <div className="mt-3 flex items-center gap-3">
                <TeamLogo team={entry.team} size={46} />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-display text-lg font-black uppercase tracking-wider text-bone">
                    {entry.team.name}
                  </div>
                  <div className="text-[11px] font-mono text-muted-foreground">
                    {entry.team.region || championship.region || "Liga"} · Força{" "}
                    <strong className="text-gold">{entry.rating}</strong>
                  </div>
                </div>
              </div>

              <div className="mt-4 flex items-end justify-between">
                <div>
                  <span className="block text-[10px] font-mono uppercase text-muted-foreground">
                    Chance de Título
                  </span>
                  <span
                    className={`font-display text-3xl font-black ${
                      isFirst ? "text-gold" : "text-emerald-300"
                    }`}
                  >
                    {entry.chancePct}%
                  </span>
                </div>
                <div className="text-right text-[10px] font-mono text-muted-foreground">
                  <div>
                    Craque: <strong className="text-bone">{entry.starName}</strong> ({entry.starOvr})
                  </div>
                  <div>
                    Campanha: <strong className="text-bone">{entry.wins}V - {entry.losses}D</strong> · Forma {entry.form}%
                  </div>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Tabela Completa de Probabilidades */}
      <div className="rounded-xl border border-border/60 bg-black/40 overflow-hidden">
        <div className="border-b border-border/50 bg-card/40 px-4 py-2.5 flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <TrendingUp className="h-3.5 w-3.5 text-gold" /> Ranking Completo de Favoritismo
          </span>
          <span>{favorites.length} equipes</span>
        </div>

        <div className="divide-y divide-border/40">
          {favorites.map((entry, idx) => {
            const tier = getTierBadge(idx, entry.eliminated);
            return (
              <div
                key={entry.team.id}
                onClick={() => onSelectTeam?.(entry.team)}
                className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 cursor-pointer transition-colors hover:bg-white/5 ${
                  entry.eliminated ? "opacity-50" : ""
                }`}
              >
                <div className="flex items-center gap-3 min-w-[200px] flex-1">
                  <span className="w-6 text-center font-mono text-xs font-bold text-muted-foreground">
                    #{idx + 1}
                  </span>
                  <TeamLogo team={entry.team} size={28} />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate font-display text-sm font-bold uppercase text-bone">
                        {entry.team.name}
                      </span>
                      <span className={`rounded border px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase ${tier.cls}`}>
                        {tier.label}
                      </span>
                    </div>
                    <div className="text-[10px] font-mono text-muted-foreground">
                      Força {entry.rating} · Craque: {entry.starName} ({entry.starOvr}) · {entry.wins}V-{entry.losses}D
                      {entry.titles > 0 ? ` · 🏆 ${entry.titles}` : ""}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-4 w-full sm:w-auto sm:min-w-[240px]">
                  <div className="flex-1 h-2 rounded-full bg-black/70 border border-border/50 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        idx === 0
                          ? "bg-gold"
                          : idx <= 2
                            ? "bg-emerald-400"
                            : "bg-sky-400/70"
                      }`}
                      style={{ width: `${Math.min(100, Math.max(entry.chancePct > 0 ? 3 : 0, entry.chancePct * 2.2))}%` }}
                    />
                  </div>
                  <div className="w-14 text-right font-mono text-xs font-black text-gold">
                    {entry.chancePct}%
                  </div>
                  <div className="w-14 text-right font-mono text-[11px] text-muted-foreground">
                    {entry.odds}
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
