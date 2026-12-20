import { Award, CheckCircle2, Crown, Medal, Sparkles, Star, Trophy, X } from "lucide-react";
import type { LegacyState, SeasonRecap } from "@/lib/lol/gameplay";
import { formatMoneyK } from "@/lib/lol/manager-career";

const GRADE_STYLE: Record<SeasonRecap["grade"], string> = {
  S: "border-gold bg-gold/20 text-gold",
  A: "border-emerald-500/60 bg-emerald-950/40 text-emerald-300",
  B: "border-sky-500/60 bg-sky-950/40 text-sky-300",
  C: "border-amber-500/60 bg-amber-950/40 text-amber-300",
  D: "border-orange-500/60 bg-orange-950/40 text-orange-300",
  F: "border-red-500 bg-blood/35 text-red-200",
};

export function SeasonRecapModal({
  recap,
  onDismiss,
}: {
  recap: SeasonRecap;
  onDismiss: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto border-2 border-gold bg-ink p-6">
        <div className="flex items-start justify-between gap-3 border-b border-gold/25 pb-4">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-[0.25em] text-gold">
              Resumo de Fim de Temporada · {recap.splitLabel}
            </div>
            <h2 className="mt-1 font-display text-2xl uppercase tracking-wider text-bone">
              {recap.teamName} ({recap.league})
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`flex h-12 w-12 items-center justify-center border-2 font-display text-2xl font-bold ${GRADE_STYLE[recap.grade]}`}
            >
              {recap.grade}
            </span>
            <button
              type="button"
              onClick={onDismiss}
              className="p-1 text-muted-foreground hover:text-bone"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="border border-border bg-black/50 p-3 text-center">
            <div className="text-[10px] uppercase text-muted-foreground">Posição</div>
            <div className="font-display text-xl text-gold">#{recap.finalRank}</div>
          </div>
          <div className="border border-border bg-black/50 p-3 text-center">
            <div className="text-[10px] uppercase text-muted-foreground">Campanha</div>
            <div className="font-display text-xl text-bone">
              {recap.wins}V–{recap.losses}D
            </div>
          </div>
          <div className="border border-border bg-black/50 p-3 text-center">
            <div className="text-[10px] uppercase text-muted-foreground">Saldo Split</div>
            <div
              className={`font-display text-xl ${
                recap.cashDeltaK >= 0 ? "text-emerald-300" : "text-red-400"
              }`}
            >
              {recap.cashDeltaK >= 0
                ? `+${formatMoneyK(recap.cashDeltaK)}`
                : formatMoneyK(recap.cashDeltaK)}
            </div>
          </div>
          <div className="border border-border bg-black/50 p-3 text-center">
            <div className="text-[10px] uppercase text-muted-foreground">Reputação</div>
            <div className="font-display text-xl text-gold">{recap.reputationEnd}/100</div>
          </div>
        </div>

        {/* Decisão que mais pesou na temporada */}
        <div className="mt-4 border-2 border-gold/45 bg-gold/10 p-4">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-gold">
            <Sparkles className="h-3.5 w-3.5" /> A Decisão que Mais Pesou na Temporada
          </div>
          {recap.mostImpactfulDecision ? (
            <div className="mt-1.5 text-xs">
              <div className="font-display text-base uppercase tracking-wider text-bone">
                {recap.mostImpactfulDecision.title} (Peso {recap.mostImpactfulDecision.impactScore}/100)
              </div>
              <p className="mt-1 text-muted-foreground">
                {recap.mostImpactfulDecision.detail}
              </p>
              <div className="mt-1.5 font-mono text-[11px] text-gold">
                Resultado: {recap.mostImpactfulDecision.outcomeSummary}
              </div>
            </div>
          ) : (
            <p className="mt-1 text-xs text-muted-foreground">
              Split conduzido sem grandes crises externas — a regularidade em campo definiu a nota {recap.grade}.
            </p>
          )}
        </div>

        {/* Momentos Marcantes */}
        <div className="mt-4 space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-widest text-gold/80">
            Momentos Marcantes
          </div>
          {recap.keyMoments.map((m, idx) => (
            <div key={idx} className="border border-border/70 bg-black/50 px-3 py-2 text-xs text-bone/90">
              • {m}
            </div>
          ))}
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onDismiss}
            className="bg-gold px-5 py-2.5 font-display text-xs uppercase tracking-widest text-ink hover:opacity-90"
          >
            Seguir para o Novo Split
          </button>
        </div>
      </div>
    </div>
  );
}

export function LegacyTabView({
  legacy,
  managerName,
  reputation,
  titlesWon,
  intlTitlesWon,
  enabled,
}: {
  legacy?: LegacyState;
  managerName: string;
  reputation: number;
  titlesWon: number;
  intlTitlesWon: number;
  enabled: boolean;
}) {
  if (!enabled || !legacy) {
    return (
      <div className="border border-border bg-card/70 p-6 text-xs text-muted-foreground">
        Ative a chave <strong>Legado & Resumo</strong> para acompanhar metas de longo prazo, conquistas e Hall da Fama.
      </div>
    );
  }

  const unlockedCount = legacy.achievements.filter((a) => a.unlocked).length;

  return (
    <div className="space-y-6">
      {/* Hall da Fama do Manager */}
      <div className="grid gap-4 sm:grid-cols-4">
        <div className="border-2 border-gold/45 bg-gold/10 p-4">
          <div className="text-[10px] font-bold uppercase tracking-widest text-gold">
            Índice Hall da Fama
          </div>
          <div className="mt-1 font-display text-3xl text-gold">
            {legacy.managerHallOfFameScore} pts
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground">{managerName}</div>
        </div>
        <div className="border border-border bg-card/80 p-4">
          <div className="text-[10px] uppercase tracking-widest text-muted-foreground">
            Títulos / Internacionais
          </div>
          <div className="mt-1 font-display text-3xl text-bone">
            {titlesWon} / {intlTitlesWon}
          </div>
        </div>
        <div className="border border-border bg-card/80 p-4">
          <div className="text-[10px] uppercase tracking-widest text-muted-foreground">
            Conquistas
          </div>
          <div className="mt-1 font-display text-3xl text-emerald-300">
            {unlockedCount}/{legacy.achievements.length}
          </div>
        </div>
        <div className="border border-border bg-card/80 p-4">
          <div className="text-[10px] uppercase tracking-widest text-muted-foreground">
            Reputação Global
          </div>
          <div className="mt-1 font-display text-3xl text-gold">{reputation}/100</div>
        </div>
      </div>

      {/* Metas de Longo Prazo */}
      <div className="border border-gold/30 bg-card/85 p-5">
        <h3 className="flex items-center gap-2 font-display text-lg uppercase tracking-wider text-gold">
          <Crown className="h-4 w-4" /> Metas de Carreira (Multi-Split)
        </h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          {legacy.longTermGoals.map((g) => (
            <div
              key={g.id}
              className={`border p-3.5 text-xs ${
                g.status === "completed"
                  ? "border-emerald-500/50 bg-emerald-950/25"
                  : g.status === "failed"
                    ? "border-red-500/50 bg-red-950/20"
                    : "border-border bg-black/50"
              }`}
            >
              <div className="flex items-center justify-between">
                <strong className="text-bone">{g.title}</strong>
                {g.status === "completed" && (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                )}
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">{g.description}</p>
              <div className="mt-2 font-mono text-[10px] text-gold">
                Progresso: {g.currentValue}/{g.targetValue} · Prazo: {g.splitsElapsed}/{g.targetSplits} splits
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Conquistas */}
      <div className="border border-gold/30 bg-card/85 p-5">
        <h3 className="flex items-center gap-2 font-display text-lg uppercase tracking-wider text-gold">
          <Award className="h-4 w-4" /> Conquistas de Carreira
        </h3>
        <div className="mt-3 grid gap-2.5 sm:grid-cols-4">
          {legacy.achievements.map((a) => (
            <div
              key={a.id}
              className={`border p-3 text-xs ${
                a.unlocked
                  ? "border-gold/55 bg-gold/10 text-bone"
                  : "border-border/50 bg-black/45 opacity-55"
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-bold">{a.title}</span>
                <Medal className={`h-3.5 w-3.5 ${a.unlocked ? "text-gold" : "text-muted-foreground"}`} />
              </div>
              <p className="mt-1 text-[10px] text-muted-foreground">{a.description}</p>
              {a.unlockedAtSplit && (
                <div className="mt-1.5 font-mono text-[9px] text-emerald-300">
                  Desbloqueada em {a.unlockedAtSplit}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Hall da Fama de Jogadores + Resumos de Temporada */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="border border-gold/30 bg-card/85 p-5">
          <h3 className="flex items-center gap-2 font-display text-base uppercase tracking-wider text-gold">
            <Star className="h-4 w-4" /> Hall da Fama dos Jogadores
          </h3>
          {legacy.playerHallOfFame.length === 0 ? (
            <p className="mt-2 text-xs text-muted-foreground">
              Conquiste títulos ou acumule MVPs com seus craques para eternizá-los aqui.
            </p>
          ) : (
            <div className="mt-3 space-y-2">
              {legacy.playerHallOfFame.map((p) => (
                <div
                  key={p.playerId}
                  className="flex items-center justify-between border border-border/70 bg-black/50 px-3 py-2 text-xs"
                >
                  <div>
                    <strong className="text-bone">{p.ign}</strong>{" "}
                    <span className="text-[10px] uppercase text-muted-foreground">
                      ({p.role} · {p.teamName})
                    </span>
                  </div>
                  <div className="font-mono text-[10px] text-gold">
                    {p.titles}🏆 · {p.mvps} MVP · Pico {p.peakOvr}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="border border-gold/30 bg-card/85 p-5">
          <h3 className="flex items-center gap-2 font-display text-base uppercase tracking-wider text-gold">
            <Trophy className="h-4 w-4" /> Arquivo de Resumos de Temporada
          </h3>
          {legacy.seasonRecaps.length === 0 ? (
            <p className="mt-2 text-xs text-muted-foreground">
              Complete seu primeiro split para gerar o resumo com a decisão mais decisiva do ano.
            </p>
          ) : (
            <div className="mt-3 space-y-2.5">
              {legacy.seasonRecaps.map((r) => (
                <div key={r.id} className="border border-border/70 bg-black/50 p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <strong className="text-bone">
                      {r.splitLabel} · {r.teamName} (#{r.finalRank})
                    </strong>
                    <span className={`border px-2 py-0.5 font-display text-xs font-bold ${GRADE_STYLE[r.grade]}`}>
                      Nota {r.grade}
                    </span>
                  </div>
                  {r.mostImpactfulDecision && (
                    <p className="mt-1 text-[11px] text-gold/90">
                      Decisão-chave: {r.mostImpactfulDecision.title} ({r.mostImpactfulDecision.outcomeSummary})
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
