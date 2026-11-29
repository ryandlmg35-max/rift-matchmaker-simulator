import { Gavel, Scale, X } from "lucide-react";
import { useStore } from "@/lib/lol/store";
import type { RiotDecree } from "@/lib/lol/types";

function getConsequenceLine(decree: RiotDecree): string {
  switch (decree.actionType) {
    case "set_import_cap":
      return decree.importCap === null || decree.importCap === undefined
        ? "Consequência: Limite de estrangeiros removido no mercado de transferências."
        : `Consequência: Clubes ficam proibidos de contratar estrangeiros acima de ${decree.importCap} titulares.`;
    case "meta_patch":
      return `Consequência: Novo meta (${(decree.metaMode ?? "normal").toUpperCase()}) já está ativo em todo o circuito.`;
    case "luxury_tax":
      return `Consequência: Multas e taxas de contratação no mercado ajustadas para ${(decree.taxMultiplier ?? 1).toFixed(2)}x.`;
    case "points_deduction": {
      const club = decree.targetClubName ?? "Clube punido";
      const pts = decree.pointsDeducted ?? 150;
      return `Consequência: ${club} perdeu ${pts} pontos no Ranking Global, -4 ELO, -15 cultura e $500k de multa.`;
    }
    case "transfer_ban": {
      const club = decree.targetClubName ?? "Clube punido";
      return `Consequência: ${club} está PROIBIDO de contratar novos jogadores nesta temporada (-15 cultura, -10 sinergia).`;
    }
    case "suspend_star": {
      const club = decree.targetClubName ?? "Clube punido";
      const ign = decree.targetPlayerIgn ? `${decree.targetPlayerIgn} (${club})` : `estrela da ${club}`;
      return `Consequência: ${ign} sofreu suspensão disciplinar (-6 clutch, -6 mentalidade, -4 mecânica) e o elenco perdeu -15 sinergia.`;
    }
    case "fine_club": {
      const club = decree.targetClubName ?? "Clube punido";
      const fine = decree.fineK ? `$${decree.fineK}k de multa, ` : "";
      return `Consequência: ${club} sofreu ${fine}-18 cultura, -12 sinergia e -15 de momento na liga.`;
    }
    default:
      return "Consequência: Regulamento atual mantido pela entidade.";
  }
}

function getActionLabel(actionType: RiotDecree["actionType"]): string {
  switch (actionType) {
    case "set_import_cap":
      return "REGRA DE IMPORTS";
    case "meta_patch":
      return "PATCH GLOBAL";
    case "luxury_tax":
      return "TAXA DE MERCADO";
    case "points_deduction":
      return "PERDA DE PONTOS";
    case "transfer_ban":
      return "EMBARGO DE MERCADO";
    case "suspend_star":
      return "SUSPENSÃO DE JOGADOR";
    case "fine_club":
      return "SANÇÃO PESADA";
    default:
      return "COMUNICADO";
  }
}

export function RiotDecreePopup() {
  const { pendingRiotAnnouncement, dismissRiotAnnouncement } = useStore();

  if (!pendingRiotAnnouncement) return null;

  const decree = pendingRiotAnnouncement;

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={dismissRiotAnnouncement}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-2xl border-2 border-blood bg-[#0d0e13] text-foreground shadow-[0_0_50px_rgba(220,38,38,0.28)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Faixa superior oficial */}
        <div className="flex items-center justify-between border-b border-blood/40 bg-blood/20 px-5 py-3">
          <div className="flex items-center gap-2.5">
            <Scale className="h-4 w-4 text-red-300" />
            <span className="font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-red-200">
              COMUNICADO OFICIAL · RIOT GLOBAL
            </span>
          </div>
          <button
            type="button"
            onClick={dismissRiotAnnouncement}
            className="rounded-lg p-1 text-red-200/70 hover:bg-white/10 hover:text-white"
            aria-label="Fechar comunicado"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Corpo do decreto */}
        <div className="space-y-4 p-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded border border-blood/50 bg-blood/20 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-red-200">
              {getActionLabel(decree.actionType)}
            </span>
            <span className="rounded border border-gold/40 bg-gold/10 px-2 py-0.5 font-mono text-[10px] font-bold text-gold">
              {decree.summaryEffect}
            </span>
          </div>

          <h3 className="font-display text-2xl font-bold uppercase leading-tight tracking-wide text-bone">
            {decree.title}
          </h3>

          <blockquote className="rounded-xl border-l-2 border-blood bg-black/40 px-4 py-3 text-sm leading-relaxed text-bone/90">
            “{decree.statement}”
          </blockquote>

          <div className="flex items-start gap-2 rounded-xl border border-border/60 bg-white/[0.03] px-3.5 py-2.5 font-mono text-xs text-amber-200/95">
            <Gavel className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold" />
            <span>{getConsequenceLine(decree)}</span>
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={dismissRiotAnnouncement}
              className="rounded-xl border border-blood bg-blood px-5 py-2 font-display text-sm font-bold uppercase tracking-wider text-white transition-colors hover:bg-blood/90"
            >
              Entendido
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
