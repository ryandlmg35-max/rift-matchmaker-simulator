import { useMemo, useState } from "react";
import { Gavel, Scale, Send, ShieldAlert, X } from "lucide-react";
import { toast } from "sonner";
import type { GameId, RiotGlobalState } from "@/lib/lol/types";
import { useStore } from "@/lib/lol/store";
import { ensureRoster, pickStarters } from "@/lib/lol/players";
import { getLocalIdentityStatus } from "@/lib/lol/transfers";
import { seasonRecords } from "@/lib/lol/momentum";
import {
  buildSimulatorUniverseContext,
  isGeminiEnabled,
  runRiotGlobalCouncilAI,
} from "@/lib/lol/ai-brain";

const DEFAULT_RULES: RiotGlobalState = {
  importCap: null,
  metaMode: "normal",
  taxMultiplier: 1,
  decrees: [],
};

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

  // Monta dossiê real de todo o ecossistema para o modelo de raciocínio analisar
  const ecosystemReport = useMemo(() => {
    const sameGame = championships.filter((c) => (c.game ?? "lol") === game);
    const heavyImports: string[] = [];
    const dominantTeams: string[] = [];
    const seenTeams = new Set<string>();

    for (const c of sameGame) {
      const rec = seasonRecords(c.phases);
      for (const t of c.teams) {
        const key = t.name.trim().toLowerCase();
        if (!seenTeams.has(key)) {
          seenTeams.add(key);
          const starters = pickStarters(ensureRoster(t) ?? []);
          const idStatus = getLocalIdentityStatus(starters, t.region || c.region);
          if (idStatus.importsCount >= 3) {
            heavyImports.push(`${t.name} (${c.name}: ${idStatus.importsCount}/5 imports)`);
          }
        }
        const r = rec.get(t.id);
        if (r && r.played >= 6 && r.winRate >= 0.82) {
          dominantTeams.push(`${t.name} (${c.name}: ${r.w}V-${r.l}D)`);
        }
      }
    }

    const lines: string[] = [];
    lines.push(`- Ligas ativas no simulador: ${sameGame.length}`);
    if (heavyImports.length > 0) {
      lines.push(`- Clubes com excesso de estrangeiros (3+ imports): ${heavyImports.slice(0, 8).join("; ")}`);
    } else {
      lines.push("- Nenhum clube abusando de imports no momento.");
    }
    if (dominantTeams.length > 0) {
      lines.push(`- Clubes dominando de forma extrema (>82% vitórias): ${dominantTeams.slice(0, 6).join("; ")}`);
    }
    const controlled = career.controlledClub;
    if (controlled && controlled.game === game) {
      const wars = Object.values(controlled.hostility ?? {})
        .filter((h) => h.level >= 1)
        .map((h) => `${h.teamName} (nível ${h.level}, roubou ${h.raidedPlayers.join("/")})`);
      lines.push(
        `- Clube em destaque na mídia: ${controlled.teamName} (Caixa: $${controlled.cash}k${
          wars.length > 0 ? ` | Guerras de mercado contra: ${wars.join(", ")}` : ""
        })`,
      );
    }
    return lines.join("\n");
  }, [championships, career, game]);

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
        const decree = await runRiotGlobalCouncilAI({
          game,
          currentRules: rules,
          ecosystemReport,
          userPetition: pet,
          universeContext,
        });
        applyRiotDecree(decree, game);
        if (pet) setPetition("");
      } else {
        // Fallback local se a IA não estiver ativada
        const nextMeta = rules.metaMode === "normal" ? "fearless" : "normal";
        applyRiotDecree(
          {
            title: nextMeta === "fearless" ? "Patch Global: Fearless Draft" : "Retorno ao Meta Padrão",
            statement:
              nextMeta === "fearless"
                ? "Para evitar jogos repetitivos, implementamos o Fearless Draft em todo o circuito."
                : "Restauramos o equilíbrio tradicional de patch para a reta decisiva da temporada.",
            actionType: "meta_patch",
            summaryEffect: `Meta Global: ${nextMeta === "fearless" ? "Fearless" : "Normal"}`,
            metaMode: nextMeta,
          },
          game,
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Erro ao consultar o Conselho.";
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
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
                Autoridade Máxima · IA de Raciocínio Profundo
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
            placeholder="Enviar petição à Riot (ela pode aceitar ou recusar)..."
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
              {rules.decrees.map((d) => (
                <div
                  key={d.id}
                  className="rounded-xl border border-border/60 bg-card/50 p-3 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-sm font-bold uppercase text-bone">
                      {d.title}
                    </span>
                    <span className="shrink-0 rounded border border-blood/40 bg-blood/15 px-2 py-0.5 font-mono text-[10px] font-bold text-red-200">
                      {d.summaryEffect}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">“{d.statement}”</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
