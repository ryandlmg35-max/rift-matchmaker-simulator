import { AlertTriangle, Briefcase, CheckCircle2, Flame, ShieldAlert, Sliders, X } from "lucide-react";
import {
  GAMEPLAY_FLAG_META,
  resolveGameplayFlags,
  type BoardState,
  type GameplayFeatureFlagKey,
  type GameplayFeatureFlags,
} from "@/lib/lol/gameplay";
import { formatMoneyK } from "@/lib/lol/manager-career";

const STATUS_STYLE: Record<
  BoardState["status"],
  { label: string; badgeClass: string; barClass: string }
> = {
  secure: {
    label: "Respaldado",
    badgeClass: "border-emerald-500/50 bg-emerald-950/40 text-emerald-300",
    barClass: "bg-emerald-500",
  },
  stable: {
    label: "Estável",
    badgeClass: "border-gold/50 bg-gold/15 text-gold",
    barClass: "bg-gold",
  },
  warning: {
    label: "Aviso Formal",
    badgeClass: "border-amber-500/60 bg-amber-950/45 text-amber-300",
    barClass: "bg-amber-500",
  },
  ultimatum: {
    label: "Ultimato",
    badgeClass: "border-red-500/70 bg-red-950/55 text-red-300",
    barClass: "bg-red-500",
  },
  fired: {
    label: "Demitido",
    badgeClass: "border-red-500 bg-blood text-bone",
    barClass: "bg-blood",
  },
};

export function BoardPressureCard({
  board,
  enabled,
  onAcceptJobOffer,
}: {
  board?: BoardState;
  enabled: boolean;
  onAcceptJobOffer?: (offerId: string) => void;
}) {
  if (!enabled || !board) {
    return (
      <div className="border border-border/70 bg-black/45 p-4 text-xs text-muted-foreground">
        <div className="flex items-center gap-2 font-display uppercase tracking-wider text-bone">
          <ShieldAlert className="h-4 w-4 text-gold/70" /> Diretoria & Pressão (Desativado)
        </div>
        <p className="mt-1 text-[11px]">
          Ative a chave <strong>Pressão da Diretoria</strong> nas configurações para habilitar metas, ultimatos e demissão.
        </p>
      </div>
    );
  }

  const st = STATUS_STYLE[board.status];

  return (
    <div className="border border-gold/30 bg-card/85 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gold/20 pb-3">
        <div>
          <h3 className="flex items-center gap-2 font-display text-base uppercase tracking-wider text-gold">
            <Flame className="h-4 w-4 text-blood" /> Diretoria & Pressão no Cargo
          </h3>
          <p className="text-[11px] text-muted-foreground">
            Metas do split, confiança dos conselheiros e risco real de demissão.
          </p>
        </div>
        <span
          className={`border px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest ${st.badgeClass}`}
        >
          {st.label} · {board.pressure}/100
        </span>
      </div>

      {/* Medidor de Pressão */}
      <div className="mt-3">
        <div className="mb-1 flex items-center justify-between text-[10px] uppercase tracking-wider text-muted-foreground">
          <span>Seguro (0)</span>
          <span>Aviso (55) · Ultimato (75) · Demissão (92)</span>
        </div>
        <div className="h-2.5 w-full overflow-hidden border border-border bg-black/70">
          <div
            className={`h-full transition-all duration-300 ${st.barClass}`}
            style={{ width: `${Math.max(4, Math.min(100, board.pressure))}%` }}
          />
        </div>
        {board.lastEvaluationSummary && (
          <p className="mt-1.5 text-[11px] text-muted-foreground">
            {board.lastEvaluationSummary}
          </p>
        )}
      </div>

      {/* Ultimato Ativo */}
      {board.ultimatum && !board.fired && (
        <div className="mt-3 border border-red-500/70 bg-red-950/35 p-3 text-xs">
          <div className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-red-300">
            <AlertTriangle className="h-4 w-4" /> Ultimato em Andamento
          </div>
          <p className="mt-1 text-bone/90">{board.ultimatum.description}</p>
          <p className="mt-1 text-[11px] text-red-200/80">
            Progresso: <strong>{board.ultimatum.winsSoFar}/{board.ultimatum.requiredWins} vitórias</strong> ·{" "}
            Restam <strong>{board.ultimatum.matchesRemaining}</strong> jogo(s).
          </p>
        </div>
      )}

      {/* Metas da Diretoria */}
      <div className="mt-4 grid gap-2 sm:grid-cols-3">
        {board.objectives.map((obj) => {
          const met = obj.status === "met";
          const failed = obj.status === "failed";
          return (
            <div
              key={obj.id}
              className={`border p-3 text-xs ${
                met
                  ? "border-emerald-500/45 bg-emerald-950/20"
                  : failed
                    ? "border-red-500/45 bg-red-950/20"
                    : "border-border bg-black/45"
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[9px] font-bold uppercase tracking-widest text-gold/80">
                  Peso {obj.weight}
                </span>
                {met && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />}
                {failed && <AlertTriangle className="h-3.5 w-3.5 text-red-400" />}
              </div>
              <div className="mt-1 font-semibold text-bone">{obj.label}</div>
              <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">
                {obj.detail}
              </p>
              <div className="mt-2 text-[10px] font-bold text-gold">
                {obj.type === "regional"
                  ? `Atual: #${obj.currentValue} (Meta: ≤ #${obj.targetValue})`
                  : obj.type === "profit"
                    ? `Saldo split: ${formatMoneyK(obj.currentValue)}`
                    : obj.type === "youth_development"
                      ? `Jovens titulares: ${obj.currentValue}/${obj.targetValue}`
                      : obj.type === "playstyle"
                        ? `Torcida: ${obj.currentValue}% (Meta: ${obj.targetValue}%)`
                        : obj.currentValue >= 1
                          ? "Vaga assegurada"
                          : "Em disputa"}
              </div>
            </div>
          );
        })}
      </div>

      {/* Propostas de Outros Clubes (quando não demitido mas recebeu convites por reputação) */}
      {!board.fired && board.jobOffers.length > 0 && onAcceptJobOffer && (
        <div className="mt-4 border-t border-gold/20 pt-3">
          <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-gold">
            <Briefcase className="h-3.5 w-3.5" /> Convites de Outros Clubes ({board.jobOffers.length})
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            {board.jobOffers.map((offer) => (
              <div key={offer.id} className="flex flex-col justify-between border border-gold/30 bg-black/55 p-3 text-xs">
                <div>
                  <div className="flex items-center justify-between">
                    <strong className="text-bone">{offer.teamName}</strong>
                    <span className="text-[10px] font-bold text-gold">{offer.league}</span>
                  </div>
                  <div className="mt-0.5 text-[10px] text-muted-foreground">
                    OVR {offer.teamOvr} · Caixa {formatMoneyK(offer.startingCashK)}
                  </div>
                  <p className="mt-1.5 text-[10px] leading-snug text-bone/80">
                    {offer.boardExpectation}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onAcceptJobOffer(offer.id)}
                  className="mt-2.5 w-full border border-gold/50 bg-gold/15 px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-gold transition-colors hover:bg-gold hover:text-ink"
                >
                  Aceitar Convite
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function FiredJobOffersModal({
  board,
  managerName,
  reputation,
  onAcceptJobOffer,
  onResetCareer,
}: {
  board: BoardState;
  managerName: string;
  reputation: number;
  onAcceptJobOffer: (offerId: string) => void;
  onResetCareer: () => void;
}) {
  if (!board.fired) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto border-2 border-blood bg-ink p-6">
        <div className="flex items-center gap-2 text-red-400">
          <AlertTriangle className="h-5 w-5" />
          <span className="text-xs font-bold uppercase tracking-[0.22em]">
            Demissão Oficial da Diretoria
          </span>
        </div>
        <h2 className="mt-1 font-display text-2xl uppercase tracking-wider text-bone">
          Seu ciclo no clube foi encerrado
        </h2>
        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
          {board.firedReason ??
            "Os resultados e a pressão da diretoria tornaram a continuidade insustentável."}
        </p>
        <p className="mt-2 text-xs text-gold">
          Reputação atual de <strong>{managerName}</strong>: <strong>{reputation}/100</strong>.{" "}
          Escolha abaixo uma nova organização interessada no seu trabalho para continuar sua carreira:
        </p>

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {board.jobOffers.map((offer) => (
            <div
              key={offer.id}
              className="flex flex-col justify-between border border-gold/40 bg-card/85 p-4 text-xs"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-display text-base uppercase text-bone">
                    {offer.teamName}
                  </span>
                  <span className="border border-gold/40 bg-gold/15 px-1.5 py-0.5 text-[10px] font-bold text-gold">
                    {offer.league}
                  </span>
                </div>
                <div className="mt-1 text-[11px] text-emerald-300">
                  Elenco {offer.teamOvr} OVR · Caixa {formatMoneyK(offer.startingCashK)}
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                  {offer.pitch}
                </p>
                <div className="mt-2 border-t border-border/60 pt-2 text-[10px] text-gold/90">
                  Meta: {offer.boardExpectation}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onAcceptJobOffer(offer.id)}
                className="mt-3 w-full bg-gold px-3 py-2 font-display text-xs uppercase tracking-widest text-ink transition-opacity hover:opacity-90"
              >
                Assumir {offer.teamTag}
              </button>
            </div>
          ))}
        </div>

        <div className="mt-5 flex justify-end border-t border-border/60 pt-4">
          <button
            type="button"
            onClick={onResetCareer}
            className="border border-border px-4 py-2 text-xs font-bold uppercase tracking-widest text-muted-foreground hover:border-red-500/60 hover:text-red-400"
          >
            Encerrar Carreira e Começar do Zero
          </button>
        </div>
      </div>
    </div>
  );
}

export function GameplayFlagsModal({
  flags,
  onToggleFlag,
  onClose,
}: {
  flags?: GameplayFeatureFlags;
  onToggleFlag: (key: GameplayFeatureFlagKey, enabled: boolean) => void;
  onClose: () => void;
}) {
  const resolved = resolveGameplayFlags(flags);
  const keys = Object.keys(GAMEPLAY_FLAG_META) as GameplayFeatureFlagKey[];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
      <div className="max-h-[88vh] w-full max-w-lg overflow-y-auto border-2 border-gold bg-ink p-5">
        <div className="flex items-center justify-between border-b border-gold/25 pb-3">
          <div className="flex items-center gap-2">
            <Sliders className="h-4 w-4 text-gold" />
            <h3 className="font-display text-lg uppercase tracking-wider text-gold">
              Chaves de Jogabilidade
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-muted-foreground hover:text-bone"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          Ligue ou desligue individualmente cada sistema de jogabilidade a qualquer momento.
        </p>

        <div className="mt-4 space-y-2.5">
          {keys.map((key) => {
            const meta = GAMEPLAY_FLAG_META[key];
            const active = resolved[key];
            return (
              <div
                key={key}
                className="flex items-center justify-between gap-3 border border-border bg-black/50 p-3"
              >
                <div>
                  <div className="text-xs font-bold text-bone">{meta.label}</div>
                  <div className="text-[11px] text-muted-foreground">{meta.shortDesc}</div>
                </div>
                <button
                  type="button"
                  onClick={() => onToggleFlag(key, !active)}
                  className={`shrink-0 border px-3 py-1 text-[10px] font-bold uppercase tracking-widest transition-colors ${
                    active
                      ? "border-emerald-500/60 bg-emerald-950/50 text-emerald-300"
                      : "border-border bg-black/70 text-muted-foreground"
                  }`}
                >
                  {active ? "Ligado" : "Desligado"}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
