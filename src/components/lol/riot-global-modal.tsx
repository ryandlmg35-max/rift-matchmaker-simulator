import { useMemo, useState } from "react";
import { CheckCircle2, Gavel, Scale, Send, ShieldAlert, X } from "lucide-react";
import { toast } from "sonner";
import type { GameId, RiotDecree, RiotGlobalState } from "@/lib/lol/types";
import { useStore } from "@/lib/lol/store";
import {
  buildSimulatorUniverseContext,
  isGeminiEnabled,
  runRiotGlobalCouncilAI,
} from "@/lib/lol/ai-brain";
import {
  buildFairRiotEcosystemReport,
  buildLocalFairRiotDecree,
  enforceFairRiotDecree,
  findClubRosterLegalityInChampionships,
} from "@/lib/lol/riot-global-rules";

const DEFAULT_RULES: RiotGlobalState = {
  importCap: null,
  metaMode: "normal",
  taxMultiplier: 1,
  decrees: [],
};

const RELIEF_ACTIONS = new Set<RiotDecree["actionType"]>([
  "lift_transfer_ban",
  "emergency_roster_exemption",
  "repeal_sanction",
]);

export function RiotGlobalModal({
  game,
  onClose,
}: {
  game: GameId;
  onClose: () => void;
}) {
  const { championships, career, applyRiotDecree } = useStore();
  const [loading, setLoading] = useState(false);
  const [petition, setPetition] = useState("");
  const [error, setError] = useState<string | null>(null);

  const rules: RiotGlobalState = career.riotGlobal ?? DEFAULT_RULES;
  const orgTitle = game === "cs2" ? "Valve · Comitê Global" : "Riot Games · Conselho Global";

  const ecosystemReport = useMemo(
    () =>
      buildFairRiotEcosystemReport({
        championships,
        career,
        game,
      }),
    [championships, career, game],
  );

  const controlled = career.controlledClub?.game === game ? career.controlledClub : undefined;
  const controlledKey = controlled?.teamName.trim().toLowerCase() ?? "";
  const controlledBanReason = controlledKey ? rules.bannedClubs?.[controlledKey] : undefined;
  const controlledLegality = useMemo(
    () =>
      controlled
        ? findClubRosterLegalityInChampionships(championships, game, controlled.teamName)
        : null,
    [championships, game, controlled],
  );
  const bannedEntries = Object.entries(rules.bannedClubs ?? {});

  const handleConveneCouncil = async (customPetition?: string) => {
    if (loading) return;
    setLoading(true);
    setError(null);
    const pet = (customPetition ?? petition).trim() || undefined;
    try {
      if (isGeminiEnabled()) {
        const universeContext = buildSimulatorUniverseContext({
          championships,
          career,
          game,
        });
        const rawDecree = await runRiotGlobalCouncilAI({
          game,
          currentRules: rules,
          ecosystemReport,
          userPetition: pet,
          universeContext,
        });
        const fairDecree = enforceFairRiotDecree({
          decree: rawDecree,
          currentRules: rules,
          championships,
          career,
          game,
          userPetition: pet,
        });
        applyRiotDecree(fairDecree, game);
        if (pet) setPetition("");
      } else {
        const localDecree = buildLocalFairRiotDecree({
          currentRules: rules,
          championships,
          career,
          game,
          userPetition: pet,
        });
        applyRiotDecree(localDecree, game);
        if (pet) setPetition("");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Erro ao consultar o Conselho.";
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleEmergencyRosterRelief = () => {
    if (!controlled) return;
    const countText = controlledLegality
      ? `${controlledLegality.totalPlayers}/5 jogadores`
      : "menos de 5 jogadores";
    applyRiotDecree(
      {
        title: `Revogação por Elenco Mínimo: ${controlled.teamName}`,
        statement: `Constatado que a ${controlled.teamName} possui ${countText} no elenco. Pela regra de integridade competitiva, o embargo de mercado foi revogado imediatamente para completar os 5 titulares do split.`,
        actionType: "lift_transfer_ban",
        summaryEffect: `Embargo da ${controlled.teamName} revogado (regra de 5 titulares)`,
        targetClubName: controlled.teamName,
      },
      game,
    );
    toast.success(`Embargo da ${controlled.teamName} revogado!`);
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[88vh] overflow-y-auto rounded-2xl border-2 border-blood/70 bg-[#0d0e12] p-5 text-foreground shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabeçalho */}
        <div className="flex items-center justify-between border-b border-border/60 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-blood/60 bg-blood/20 text-red-300">
              <Scale className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-display text-xl font-bold uppercase tracking-wider text-bone">
                {orgTitle}
              </h3>
              <div className="font-mono text-[10px] uppercase tracking-widest text-red-300/80">
                Regulação Justa · Proteção de Elenco Mínimo (5 Titulares)
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-white/10 hover:text-bone"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Regras Atuais */}
        <div className="grid grid-cols-3 gap-2.5 font-mono text-xs">
          <div className="rounded-xl border border-border/60 bg-black/40 p-3">
            <div className="text-[10px] uppercase text-muted-foreground">Imports</div>
            <div className="mt-1 font-bold text-gold">
              {rules.importCap === null ? "Liberado" : `Máx ${rules.importCap}`}
            </div>
          </div>
          <div className="rounded-xl border border-border/60 bg-black/40 p-3">
            <div className="text-[10px] uppercase text-muted-foreground">Patch / Meta</div>
            <div className="mt-1 font-bold uppercase text-sky-300">{rules.metaMode}</div>
          </div>
          <div className="rounded-xl border border-border/60 bg-black/40 p-3">
            <div className="text-[10px] uppercase text-muted-foreground">Taxa Mercado</div>
            <div className="mt-1 font-bold text-emerald-300">{rules.taxMultiplier.toFixed(2)}x</div>
          </div>
        </div>

        {/* Alerta de Embargo Ativo + Liberação Direta para Elenco < 5 */}
        {controlled && controlledBanReason && (
          <div className="rounded-xl border border-gold/55 bg-gold/10 p-3.5 space-y-2.5 text-xs">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-display text-sm font-bold uppercase tracking-wider text-gold">
                  Embargo ativo em {controlled.teamName}
                </div>
                <p className="mt-0.5 text-[11px] text-bone/85">
                  Motivo: {controlledBanReason} · Elenco atual:{" "}
                  <strong>{controlledLegality ? `${controlledLegality.totalPlayers}/5 jogadores` : "ativo"}</strong>.
                  {controlledLegality?.isIncomplete
                    ? " Pela regra de elenco mínimo, você tem direito imediato de completar os 5 titulares!"
                    : " Você pode solicitar revisão formal sem risco de retaliação por apelar."}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {controlledLegality?.isIncomplete ? (
                <button
                  type="button"
                  onClick={handleEmergencyRosterRelief}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/60 bg-emerald-600/25 px-3 py-1.5 font-display text-xs font-bold uppercase tracking-wider text-emerald-200 hover:bg-emerald-600/40"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Liberar Embargo Agora (Elenco {controlledLegality.totalPlayers}/5)
                </button>
              ) : (
                <button
                  type="button"
                  disabled={loading}
                  onClick={() =>
                    void handleConveneCouncil(
                      `Solicito revisão justa do embargo aplicado à ${controlled.teamName} para voltar a operar normalmente no mercado.`,
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-gold/60 bg-gold/20 px-3 py-1.5 font-display text-xs font-bold uppercase tracking-wider text-gold hover:bg-gold/30 disabled:opacity-50"
                >
                  <Scale className="h-3.5 w-3.5" />
                  Pedir Revisão Formal do Embargo
                </button>
              )}
            </div>
          </div>
        )}

        {bannedEntries.length > 0 && !controlledBanReason && (
          <div className="rounded-xl border border-border/60 bg-black/35 px-3 py-2 text-[11px] font-mono text-muted-foreground">
            Embargos ativos: {bannedEntries.map(([club]) => club.toUpperCase()).join(", ")} (exceção automática para clubes com &lt; 5 jogadores).
          </div>
        )}

        {/* Ação principal */}
        <button
          type="button"
          disabled={loading}
          onClick={() => void handleConveneCouncil()}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-blood bg-blood/25 px-4 py-2.5 font-display text-sm font-bold uppercase tracking-wider text-white transition-colors hover:bg-blood/40 disabled:opacity-50"
        >
          <Gavel className={`h-4 w-4 ${loading ? "animate-bounce" : ""}`} />
          {loading ? "Conselho analisando todo o simulador..." : "Convocar Conselho Global (IA)"}
        </button>

        {/* Petição do Usuário */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (petition.trim()) void handleConveneCouncil(petition);
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            value={petition}
            onChange={(e) => setPetition(e.target.value)}
            disabled={loading}
            placeholder="Enviar petição justa à Riot (sem risco de multa por apelar)..."
            className="flex-1 rounded-lg border border-border/70 bg-black/50 px-3 py-2 text-xs text-bone placeholder:text-muted-foreground focus:border-blood focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading || !petition.trim()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gold/50 bg-gold/15 px-3 py-2 font-display text-xs font-bold uppercase tracking-wider text-gold hover:bg-gold/25 disabled:opacity-40"
          >
            <Send className="h-3.5 w-3.5" />
            Apelar
          </button>
        </form>

        {error && (
          <div className="flex items-center gap-2 rounded-lg border border-blood/50 bg-blood/10 p-2.5 text-xs font-mono text-red-300">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Diário Oficial */}
        <div className="space-y-2">
          <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
            Diário Oficial ({rules.decrees.length})
          </div>
          {rules.decrees.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border/50 bg-black/25 p-4 text-center text-xs text-muted-foreground">
              Nenhum decreto emitido ainda.
            </div>
          ) : (
            <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
              {rules.decrees.map((d) => {
                const isRelief = RELIEF_ACTIONS.has(d.actionType);
                return (
                  <div
                    key={d.id}
                    className={`rounded-xl border p-3 space-y-1 ${
                      isRelief
                        ? "border-emerald-500/45 bg-emerald-950/20"
                        : "border-border/60 bg-card/50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm font-bold uppercase text-bone">
                        {d.title}
                      </span>
                      <span
                        className={`shrink-0 rounded border px-2 py-0.5 font-mono text-[10px] font-bold ${
                          isRelief
                            ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-200"
                            : "border-blood/40 bg-blood/15 text-red-200"
                        }`}
                      >
                        {d.summaryEffect}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed">“{d.statement}”</p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
