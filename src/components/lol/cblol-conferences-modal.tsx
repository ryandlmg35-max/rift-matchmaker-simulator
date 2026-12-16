import { useMemo } from "react";
import { createPortal } from "react-dom";
import { Crown, Sparkles, X } from "lucide-react";
import type { Championship } from "@/lib/lol/types";
import { useStore } from "@/lib/lol/store";
import { TeamLogo } from "./team-logo";

export function CblolConferencesModal({
  championship,
  onClose,
}: {
  championship: Championship;
  onClose: () => void;
}) {
  const { convertCblolToConferences, togglePartnerTeam } = useStore();

  const isConferences = !!championship.conferencesEnabled;
  const partnerSet = useMemo(
    () => new Set((championship.partnerTeamNames ?? []).map((n) => n.trim().toLowerCase())),
    [championship.partnerTeamNames],
  );

  const conferenceOf = useMemo(() => {
    const map = new Map<string, string>();
    const gp = championship.phases.find((p) => p.kind === "groups" && p.groups?.length);
    for (const g of gp?.groups ?? []) {
      for (const id of g.teamIds) map.set(id, g.name);
    }
    return map;
  }, [championship.phases]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm animate-in fade-in"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-gold/40 bg-[#0a0c12] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 bg-gradient-to-r from-gold/15 via-transparent to-emerald-500/10 px-5 py-4">
          <div>
            <h2 className="font-display text-xl font-extrabold uppercase tracking-wider text-gold">
              🏛️ Conferências &amp; Equipes Parceiras · {championship.name}
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Sem rebaixamento · Conferência Norte × Sul (estilo NFL) · Liga 100% focada nas organizações brasileiras.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Conteúdo */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {!isConferences ? (
            <div className="space-y-4 rounded-xl border border-gold/35 bg-gold/5 p-5 text-center">
              <Sparkles className="mx-auto h-10 w-10 text-gold" />
              <h3 className="font-display text-lg font-bold uppercase tracking-wider text-white">
                Ativar Novo Formato de Conferências (Norte × Sul)
              </h3>
              <p className="mx-auto max-w-xl text-xs leading-relaxed text-muted-foreground">
                Encerra a Série B e o rebaixamento, unificando as organizações brasileiras em{" "}
                <strong>2 Conferências (Norte e Sul)</strong> com calendário estilo NFL (jogos intra + 4 rodadas
                inter-conferência) e gestão das <strong>Equipes Parceiras</strong> (200M/mês).
              </p>
              <button
                type="button"
                onClick={() => convertCblolToConferences(championship.id)}
                className="inline-flex items-center gap-2 rounded-lg border border-gold bg-gold px-5 py-2.5 font-display text-sm font-bold uppercase tracking-wider text-ink transition hover:bg-gold/90"
              >
                <Crown className="h-4 w-4" />
                Ativar Conferências &amp; Encerrar Série B
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-xs text-muted-foreground">
                <span>
                  Clique em qualquer organização para alternar o status de{" "}
                  <strong className="text-gold">Equipe Parceira (200M/mês)</strong>.
                </span>
                <span className="font-mono text-[11px] font-bold text-gold">
                  👑 {partnerSet.size}/{championship.teams.length} Parceiras
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {championship.teams.map((t) => {
                  const isP = partnerSet.has(t.name.trim().toLowerCase());
                  const conf = conferenceOf.get(t.id) ?? "Conferência";
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => togglePartnerTeam(championship.id, t.name)}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition ${
                        isP
                          ? "border-gold/50 bg-gold/10 hover:bg-gold/15"
                          : "border-white/10 bg-white/[0.02] hover:border-white/25"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <TeamLogo team={t} size={26} />
                        <div className="min-w-0">
                          <div className="truncate text-sm font-bold text-white">{t.name}</div>
                          <div className="font-mono text-[10px] text-muted-foreground">
                            {conf} · {isP ? "200M/mês" : "Clube da Liga"}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                          isP
                            ? "border border-gold/50 bg-gold/20 text-gold"
                            : "border border-white/15 bg-white/5 text-muted-foreground"
                        }`}
                      >
                        {isP ? "👑 Parceira" : "Membro"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
