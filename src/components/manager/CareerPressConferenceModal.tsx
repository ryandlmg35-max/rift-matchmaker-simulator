import { CheckCircle2, History, Mic, Sparkles, X } from "lucide-react";
import type { InteractivePressSession, PressTone } from "@/lib/lol/gameplay";

const TONE_BADGE: Record<PressTone, string> = {
  humble: "border-emerald-500/50 bg-emerald-950/40 text-emerald-300",
  confident: "border-gold/60 bg-gold/15 text-gold",
  provoke_rival: "border-red-500/60 bg-red-950/45 text-red-300",
  protect_player: "border-sky-500/60 bg-sky-950/45 text-sky-300",
  blame_meta: "border-amber-500/60 bg-amber-950/45 text-amber-300",
};

export function CareerPressConferenceModal({
  session,
  onSelectAnswer,
  onClose,
}: {
  session: InteractivePressSession;
  onSelectAnswer: (questionId: string, optionId: string) => void;
  onClose: () => void;
}) {
  const answeredCount = Object.keys(session.answers).length;
  const totalCount = session.questions.length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col border-2 border-gold bg-ink">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-gold/30 bg-black/60 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center border border-gold/50 bg-gold/15 text-gold">
              <Mic className="h-4 w-4" />
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.22em] text-gold">
                Coletiva Pós-Jogo · {session.splitLabel}
              </div>
              <h2 className="font-display text-xl uppercase tracking-wider text-bone">
                {session.teamName} vs {session.opponentName} ({session.scoreLine})
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-muted-foreground hover:text-bone"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Summary Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-black/40 px-5 py-2.5 text-[11px]">
          <span className="text-muted-foreground">
            Respondidas: <strong className="text-gold">{answeredCount}/{totalCount}</strong> · Cada escolha tem custo e fica gravada na memória da imprensa.
          </span>
          <div className="flex flex-wrap gap-1.5">
            {session.appliedTotals.moraleDelta !== 0 && (
              <span className="border border-border bg-black/60 px-2 py-0.5 font-mono text-[10px] text-bone">
                Moral {session.appliedTotals.moraleDelta > 0 ? "+" : ""}
                {session.appliedTotals.moraleDelta}
              </span>
            )}
            {session.appliedTotals.fanDelta !== 0 && (
              <span className="border border-border bg-black/60 px-2 py-0.5 font-mono text-[10px] text-bone">
                Torcida {session.appliedTotals.fanDelta > 0 ? "+" : ""}
                {session.appliedTotals.fanDelta}
              </span>
            )}
            {session.appliedTotals.boardPressureDelta !== 0 && (
              <span className="border border-border bg-black/60 px-2 py-0.5 font-mono text-[10px] text-bone">
                Pressão {session.appliedTotals.boardPressureDelta > 0 ? "+" : ""}
                {session.appliedTotals.boardPressureDelta}
              </span>
            )}
            {session.appliedTotals.rivalryDelta !== 0 && (
              <span className="border border-red-500/40 bg-red-950/30 px-2 py-0.5 font-mono text-[10px] text-red-300">
                Rivalidade {session.appliedTotals.rivalryDelta > 0 ? "+" : ""}
                {session.appliedTotals.rivalryDelta}
              </span>
            )}
          </div>
        </div>

        {/* Questions */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {session.questions.map((q, idx) => {
            const chosenId = session.answers[q.id];
            return (
              <div
                key={q.id}
                className="border border-gold/25 bg-card/85 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] uppercase tracking-widest">
                  <span className="text-gold">
                    #{idx + 1} · {q.outlet} ({q.journalist}) · {q.topicTag}
                  </span>
                  {q.citedMemory && (
                    <span className="inline-flex items-center gap-1 border border-amber-500/60 bg-amber-950/40 px-2 py-0.5 text-amber-300">
                      <History className="h-3 w-3" /> Memória da Imprensa ({q.citedMemory.splitLabel})
                    </span>
                  )}
                </div>

                <p className="mt-2 text-sm font-semibold text-bone">“{q.question}”</p>

                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {q.options.map((opt) => {
                    const isPicked = chosenId === opt.id;
                    const locked = Boolean(chosenId);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={locked}
                        onClick={() => onSelectAnswer(q.id, opt.id)}
                        className={`flex flex-col justify-between border p-3 text-left transition-all ${
                          isPicked
                            ? "border-gold bg-gold/15 ring-1 ring-gold"
                            : locked
                              ? "border-border/40 bg-black/30 opacity-45"
                              : "border-border bg-black/55 hover:border-gold/60 hover:bg-black/75"
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider ${TONE_BADGE[opt.tone]}`}
                            >
                              {opt.toneLabel}
                            </span>
                            {isPicked && <CheckCircle2 className="h-3.5 w-3.5 text-gold" />}
                          </div>
                          <p className="mt-2 text-xs leading-relaxed text-bone/90">
                            “{opt.quote}”
                          </p>
                        </div>
                        <div className="mt-2 border-t border-border/50 pt-1.5 font-mono text-[10px] text-muted-foreground">
                          <Sparkles className="mr-1 inline h-3 w-3 text-gold/80" />
                          {opt.tradeoffHint || "Impacto neutro"}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-gold/25 bg-black/70 px-5 py-3">
          <span className="text-[11px] text-muted-foreground">
            {session.completed
              ? "Coletiva concluída! Todas as declarações foram registradas."
              : "Responda as perguntas ou encerre a bancada quando quiser."}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="bg-gold px-4 py-2 font-display text-xs uppercase tracking-widest text-ink hover:opacity-90"
          >
            {session.completed ? "Concluir Coletiva" : "Encerrar Bancada"}
          </button>
        </div>
      </div>
    </div>
  );
}
