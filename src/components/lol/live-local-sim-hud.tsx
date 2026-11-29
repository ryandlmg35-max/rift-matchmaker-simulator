import { CheckCircle2, Pause, Play, Radio, Square, X } from "lucide-react";
import { useStore } from "../../lib/lol/store";

export function LiveLocalSimHud() {
  const {
    liveLocalSim,
    togglePauseLiveLocalSim,
    setLiveLocalSimSpeed,
    stopLiveLocalSim,
    dismissLiveLocalSimBanner,
  } = useStore();

  if (!liveLocalSim.active && !liveLocalSim.completed) return null;

  if (liveLocalSim.completed && !liveLocalSim.active) {
    return (
      <div className="fixed bottom-4 left-1/2 z-50 w-[min(92vw,560px)] -translate-x-1/2">
        <div className="flex items-center justify-between gap-3 border-2 border-emerald-400/70 bg-ink/95 px-4 py-2.5 shadow-[0_12px_40px_-8px_rgba(16,185,129,0.55)] backdrop-blur-md">
          <div className="flex items-center gap-2.5 min-w-0">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
            <div className="min-w-0">
              <div className="font-display text-sm uppercase tracking-[0.14em] text-emerald-300">
                🏆 Ligas Locais Concluídas!
              </div>
              <div className="truncate font-sans text-xs text-bone/80">
                CBLOL fechou os grupos · Demais ligas finalizadas e campeões salvos
                {liveLocalSim.splitLabel ? ` (${liveLocalSim.splitLabel})` : ""}!
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={dismissLiveLocalSimBanner}
            className="flex shrink-0 items-center gap-1 border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1 font-display text-xs uppercase tracking-widest text-emerald-200 transition-colors hover:bg-emerald-500/30"
          >
            <X className="h-3.5 w-3.5" />
            Fechar
          </button>
        </div>
      </div>
    );
  }

  const leagueListText =
    liveLocalSim.activeLeagueNames.length > 0
      ? liveLocalSim.activeLeagueNames.join(", ")
      : "Ligas locais";

  return (
    <div className="fixed bottom-4 left-1/2 z-50 w-[min(94vw,640px)] -translate-x-1/2">
      <div className="flex flex-wrap items-center justify-between gap-3 border-2 border-emerald-400/60 bg-ink/95 px-4 py-2.5 shadow-[0_12px_40px_-10px_rgba(0,0,0,0.95)] backdrop-blur-md">
        <div className="flex items-center gap-2.5 min-w-0" title={leagueListText}>
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            {!liveLocalSim.paused ? (
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-75" />
            ) : null}
            <span
              className={`relative inline-flex h-2.5 w-2.5 rounded-full ${
                liveLocalSim.paused ? "bg-amber-400" : "bg-red-500"
              }`}
            />
          </span>
          <Radio className="h-4 w-4 shrink-0 text-emerald-400" />
          <div className="min-w-0">
            <div className="flex items-center gap-2 font-display text-sm uppercase tracking-[0.14em] text-bone">
              <span>{liveLocalSim.paused ? "Simulação Pausada" : "Simulando Ligas Ao Vivo"}</span>
              <span className="rounded border border-emerald-400/40 bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                Rodada #{liveLocalSim.roundTick + 1}
              </span>
            </div>
            <div className="truncate font-sans text-[11px] text-muted-foreground">
              {liveLocalSim.activeLeagueNames.length}{" "}
              {liveLocalSim.activeLeagueNames.length === 1 ? "liga ativa" : "ligas ativas"}:{" "}
              <span className="text-bone/80">{leagueListText}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setLiveLocalSimSpeed(liveLocalSim.speed === 1 ? 2 : 1)}
            className={`border px-2 py-1 font-mono text-[11px] font-bold transition-colors ${
              liveLocalSim.speed === 2
                ? "border-gold bg-gold/20 text-gold"
                : "border-gold/30 bg-black/50 text-muted-foreground hover:border-gold/60 hover:text-bone"
            }`}
            title="Alternar velocidade (1x / 2x)"
          >
            {liveLocalSim.speed}x
          </button>

          <button
            type="button"
            onClick={togglePauseLiveLocalSim}
            className="flex items-center gap-1 border border-gold/40 bg-black/60 px-2.5 py-1 font-display text-xs uppercase tracking-widest text-gold transition-colors hover:bg-gold/15"
          >
            {liveLocalSim.paused ? (
              <>
                <Play className="h-3.5 w-3.5" /> Retomar
              </>
            ) : (
              <>
                <Pause className="h-3.5 w-3.5" /> Pausar
              </>
            )}
          </button>

          <button
            type="button"
            onClick={stopLiveLocalSim}
            className="flex items-center gap-1 border border-blood/60 bg-blood/15 px-2.5 py-1 font-display text-xs uppercase tracking-widest text-red-300 transition-colors hover:bg-blood hover:text-white"
          >
            <Square className="h-3 w-3" /> Parar
          </button>
        </div>
      </div>
    </div>
  );
}
