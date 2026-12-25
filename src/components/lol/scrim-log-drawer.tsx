import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Dumbbell,
  Play,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  TrendingUp,
  X,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import type { CareerLedger, Championship, Phase, ScrimLogEntry, Team } from "@/lib/lol/types";
import { buildTeamScrimProfile, evaluateScrimInvite } from "@/lib/lol/scrims";
import { TeamLogo } from "./team-logo";

interface ScrimLogDrawerProps {
  open: boolean;
  onClose: () => void;
  championship: Championship;
  career: CareerLedger;
  division: 1 | 2;
  isInternational: boolean;
  poolTeams: Team[];
  poolPhases: Phase[];
  currentPhaseName?: string;
  onRunScrimBlock: (blockLabel?: string) => ScrimLogEntry[];
  onInviteScrim: (inviterId: string, inviteeId: string, blockLabel?: string) => ScrimLogEntry | null;
  onToggleAutoScrims: (enabled: boolean) => void;
  onClearLog: () => void;
}

const QUALITY_BADGE: Record<"high" | "medium" | "low", { label: string; cls: string }> = {
  high: {
    label: "Alto Nível",
    cls: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
  },
  medium: {
    label: "Competitivo",
    cls: "border-amber-500/40 bg-amber-500/15 text-amber-300",
  },
  low: {
    label: "Unilateral",
    cls: "border-zinc-500/40 bg-zinc-500/15 text-zinc-400",
  },
};

export function ScrimLogDrawer({
  open,
  onClose,
  championship,
  career,
  division,
  isInternational,
  poolTeams,
  poolPhases,
  currentPhaseName,
  onRunScrimBlock,
  onInviteScrim,
  onToggleAutoScrims,
  onClearLog,
}: ScrimLogDrawerProps) {
  const [filterStatus, setFilterStatus] = useState<"all" | "completed" | "declined">("all");
  const [filterTeamId, setFilterTeamId] = useState<string>("all");
  const [inviteOpen, setInviteOpen] = useState(false);

  const controlledName = career.controlledClub?.teamName?.trim().toLowerCase();
  const defaultInviter = useMemo(() => {
    if (controlledName) {
      const match = poolTeams.find((t) => t.name.trim().toLowerCase() === controlledName);
      if (match) return match.id;
    }
    return poolTeams[0]?.id ?? "";
  }, [controlledName, poolTeams]);

  const [inviterId, setInviterId] = useState<string>(defaultInviter);
  const [inviteeId, setInviteeId] = useState<string>(
    poolTeams.find((t) => t.id !== defaultInviter)?.id ?? "",
  );

  // Mantém seletores válidos quando troca de campeonato ou divisão
  useEffect(() => {
    if (!poolTeams.some((t) => t.id === inviterId)) {
      setInviterId(defaultInviter);
    }
    if (!poolTeams.some((t) => t.id === inviteeId) || inviteeId === inviterId) {
      const nextInvitee = poolTeams.find((t) => t.id !== (poolTeams.some((t) => t.id === inviterId) ? inviterId : defaultInviter));
      setInviteeId(nextInvitee?.id ?? "");
    }
  }, [poolTeams, inviterId, inviteeId, defaultInviter]);

  // Fecha no Escape
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const teamById = useMemo(() => {
    const map = new Map<string, Team>();
    for (const t of [...championship.teams, ...(championship.serieB?.teams ?? [])]) {
      map.set(t.id, t);
    }
    return map;
  }, [championship.teams, championship.serieB?.teams]);

  const allEntries = useMemo(() => {
    return (championship.scrimLog ?? []).filter((e) => e.division === division || isInternational);
  }, [championship.scrimLog, division, isInternational]);

  const completedCount = useMemo(
    () => allEntries.filter((e) => e.status === "completed").length,
    [allEntries],
  );
  const declinedCount = useMemo(
    () => allEntries.filter((e) => e.status === "declined").length,
    [allEntries],
  );

  const visibleEntries = useMemo(() => {
    return allEntries.filter((e) => {
      if (filterStatus !== "all" && e.status !== filterStatus) return false;
      if (
        filterTeamId !== "all" &&
        e.inviter.teamId !== filterTeamId &&
        e.invitee.teamId !== filterTeamId
      ) {
        return false;
      }
      return true;
    });
  }, [allEntries, filterStatus, filterTeamId]);

  const invitePreview = useMemo(() => {
    if (!inviteOpen || !inviterId || !inviteeId || inviterId === inviteeId) return null;
    const tA = poolTeams.find((t) => t.id === inviterId);
    const tB = poolTeams.find((t) => t.id === inviteeId);
    if (!tA || !tB) return null;
    const pA = buildTeamScrimProfile(tA, { championship, career });
    const pB = buildTeamScrimProfile(tB, { championship, career });
    const evaluation = evaluateScrimInvite(pA, pB, { isInternational, phases: poolPhases });
    return { pA, pB, evaluation };
  }, [inviteOpen, inviterId, inviteeId, poolTeams, championship, career, isInternational, poolPhases]);

  if (!open) return null;

  const autoEnabled = championship.autoScrims !== false;

  const handleRunBlock = () => {
    const label = currentPhaseName ? `Bloco · ${currentPhaseName}` : "Bloco de Treinos";
    const entries = onRunScrimBlock(label);
    if (entries.length === 0) {
      toast.info("São necessários pelo menos 2 times neste campeonato para treinar.");
      return;
    }
    const done = entries.filter((e) => e.status === "completed").length;
    const declined = entries.filter((e) => e.status === "declined").length;
    toast.success(
      `Treinos concluídos: ${done} realizado(s)${declined > 0 ? ` · ${declined} convite(s) recusado(s)` : ""}.`,
    );
  };

  const handleSendInvite = () => {
    if (!inviterId || !inviteeId || inviterId === inviteeId) return;
    const label = currentPhaseName ? `Convite · ${currentPhaseName}` : "Convite de Treino";
    const entry = onInviteScrim(inviterId, inviteeId, label);
    if (!entry) return;
    if (entry.status === "completed") {
      toast.success(
        `${entry.invitee.teamTag} aceitou! Placar ${entry.inviter.teamTag} ${entry.scoreInviter}–${entry.scoreInvitee} ${entry.invitee.teamTag}.`,
      );
    } else {
      toast.warning(`${entry.invitee.teamTag} recusou o convite de ${entry.inviter.teamTag}.`);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      {/* Backdrop suave para fechar clicando fora */}
      <div
        className="fixed inset-0 bg-black/45 backdrop-blur-[1px] transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Painel lateral direito */}
      <aside
        role="dialog"
        aria-label="Log de Treinos"
        className="relative z-10 flex h-full w-full max-w-md flex-col border-l-2 border-gold/40 bg-card shadow-2xl"
      >
        {/* Cabeçalho */}
        <div className="flex items-start justify-between gap-3 border-b border-border/70 bg-black/30 px-4 py-3.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Dumbbell className="h-4 w-4 text-emerald-400" />
              <h2 className="font-display text-base font-bold uppercase tracking-widest text-bone">
                Log de Treinos
              </h2>
            </div>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {isInternational
                ? `Internacional · apenas times deste campeonato (${poolTeams.length})`
                : `Liga Local (${division === 1 ? "Série A" : "Série B"}) · treinos internos (${poolTeams.length} times)`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-border/70 p-1 text-muted-foreground transition-colors hover:border-gold/60 hover:text-bone"
            title="Fechar log de treinos"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Controles principais */}
        <div className="space-y-2.5 border-b border-border/60 bg-black/15 px-4 py-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRunBlock}
              disabled={poolTeams.length < 2}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md bg-emerald-600 px-3 py-2 text-xs font-bold uppercase tracking-wider text-white transition-colors hover:bg-emerald-500 disabled:opacity-40"
            >
              <Play className="h-3.5 w-3.5" />
              Rodar Bloco de Treinos
            </button>
            <button
              type="button"
              onClick={() => setInviteOpen((v) => !v)}
              disabled={poolTeams.length < 2}
              className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-2 text-xs font-semibold uppercase tracking-wider transition-colors disabled:opacity-40 ${
                inviteOpen
                  ? "border-gold bg-gold/15 text-gold"
                  : "border-border bg-black/30 text-muted-foreground hover:border-gold/60 hover:text-bone"
              }`}
              title="Escolher dois times deste campeonato para um convite de treino"
            >
              <Send className="h-3.5 w-3.5" />
              Convidar
              {inviteOpen ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            </button>
          </div>

          {/* Seção colapsável de convite manual */}
          {inviteOpen && poolTeams.length >= 2 ? (
            <div className="space-y-2.5 rounded-md border border-gold/30 bg-black/40 p-3">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Quem convida
                  </label>
                  <select
                    value={inviterId}
                    onChange={(e) => {
                      const next = e.target.value;
                      setInviterId(next);
                      if (next === inviteeId) {
                        const alt = poolTeams.find((t) => t.id !== next);
                        if (alt) setInviteeId(alt.id);
                      }
                    }}
                    className="w-full rounded border border-border bg-card px-2 py-1.5 text-xs text-bone"
                  >
                    {poolTeams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.tag} · {t.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Time convidado
                  </label>
                  <select
                    value={inviteeId}
                    onChange={(e) => setInviteeId(e.target.value)}
                    className="w-full rounded border border-border bg-card px-2 py-1.5 text-xs text-bone"
                  >
                    {poolTeams
                      .filter((t) => t.id !== inviterId)
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.tag} · {t.name}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              {invitePreview ? (
                <div className="space-y-1.5 rounded border border-border/60 bg-black/35 p-2 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">
                      {invitePreview.pA.team.tag} ({Math.round(invitePreview.pA.ovr)} OVR
                      {invitePreview.pA.region && invitePreview.pA.regionRank
                        ? ` · ${invitePreview.pA.region} #${invitePreview.pA.regionRank}`
                        : ""}
                      ) → {invitePreview.pB.team.tag} ({Math.round(invitePreview.pB.ovr)} OVR
                      {invitePreview.pB.region && invitePreview.pB.regionRank
                        ? ` · ${invitePreview.pB.region} #${invitePreview.pB.regionRank}`
                        : ""}
                      )
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                        invitePreview.evaluation.willAcceptHint === "likely"
                          ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                          : invitePreview.evaluation.willAcceptHint === "uncertain"
                            ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
                            : "border-rose-500/40 bg-rose-500/15 text-rose-300"
                      }`}
                    >
                      {invitePreview.evaluation.willAcceptHint === "likely"
                        ? "Alta chance de aceitar"
                        : invitePreview.evaluation.willAcceptHint === "uncertain"
                          ? "Avaliando se vale a pena"
                          : "Provável recusa"}{" "}
                      ({Math.round(invitePreview.evaluation.acceptProbability * 100)}%)
                    </span>
                    <button
                      type="button"
                      onClick={handleSendInvite}
                      className="inline-flex items-center gap-1 rounded bg-gold px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-ink transition-opacity hover:opacity-90"
                    >
                      <Send className="h-3 w-3" />
                      Enviar Convite
                    </button>
                  </div>
                  {invitePreview.evaluation.upcomingDirectMatch ? (
                    <div className="flex items-center gap-1 text-[10px] text-amber-300">
                      <ShieldAlert className="h-3 w-3 shrink-0" />
                      Confronto direto pendente no campeonato (pode evitar revelar estratégias).
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Toggle automático + limpar */}
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <label className="inline-flex cursor-pointer items-center gap-2 text-muted-foreground hover:text-bone">
              <input
                type="checkbox"
                checked={autoEnabled}
                onChange={(e) => onToggleAutoScrims(e.target.checked)}
                className="h-3.5 w-3.5 accent-emerald-500"
              />
              <span>Treinar automaticamente entre rodadas</span>
            </label>
            {allEntries.length > 0 ? (
              <button
                type="button"
                onClick={onClearLog}
                className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider text-muted-foreground hover:text-rose-400"
                title="Limpar log de treinos"
              >
                <Trash2 className="h-3 w-3" />
                Limpar
              </button>
            ) : null}
          </div>
        </div>

        {/* Filtros do Log */}
        <div className="flex flex-wrap items-center gap-1.5 border-b border-border/50 px-4 py-2">
          <button
            type="button"
            onClick={() => setFilterStatus("all")}
            className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
              filterStatus === "all"
                ? "bg-gold text-ink"
                : "border border-border bg-black/25 text-muted-foreground hover:text-bone"
            }`}
          >
            Todos ({allEntries.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterStatus("completed")}
            className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
              filterStatus === "completed"
                ? "bg-emerald-600 text-white"
                : "border border-border bg-black/25 text-muted-foreground hover:text-bone"
            }`}
          >
            Realizados ({completedCount})
          </button>
          <button
            type="button"
            onClick={() => setFilterStatus("declined")}
            className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
              filterStatus === "declined"
                ? "bg-rose-600 text-white"
                : "border border-border bg-black/25 text-muted-foreground hover:text-bone"
            }`}
          >
            Recusados ({declinedCount})
          </button>

          <select
            value={filterTeamId}
            onChange={(e) => setFilterTeamId(e.target.value)}
            className="ml-auto max-w-[140px] rounded border border-border bg-black/35 px-1.5 py-0.5 text-[10px] text-bone"
            aria-label="Filtrar por time"
          >
            <option value="all">Todos os times</option>
            {poolTeams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.tag} · {t.name}
              </option>
            ))}
          </select>
        </div>

        {/* Lista do Log */}
        <div className="flex-1 space-y-2.5 overflow-y-auto px-4 py-3">
          {visibleEntries.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border/70 bg-black/20 p-6 text-center">
              <Sparkles className="mx-auto mb-2 h-5 w-5 text-emerald-400/70" />
              <div className="font-display text-xs uppercase tracking-widest text-bone">
                Nenhum treino registrado ainda
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Clique em <strong>Rodar Bloco de Treinos</strong> ou simule rodadas para ver os times
                escolhendo parceiros, aceitando ou recusando convites e evoluindo.
              </p>
            </div>
          ) : (
            visibleEntries.map((entry) => {
              const teamA = teamById.get(entry.inviter.teamId);
              const teamB = teamById.get(entry.invitee.teamId);
              const isDeclined = entry.status === "declined";
              const qBadge = entry.quality ? QUALITY_BADGE[entry.quality] : null;

              return (
                <div
                  key={entry.id}
                  className={`rounded-lg border p-3 transition-colors ${
                    isDeclined
                      ? "border-rose-500/30 bg-rose-950/15"
                      : "border-border/80 bg-black/30"
                  }`}
                >
                  {/* Meta topo */}
                  <div className="mb-2 flex items-center justify-between gap-2 text-[10px] uppercase tracking-wider">
                    <span className="inline-flex items-center gap-1 font-semibold text-muted-foreground">
                      {isDeclined ? (
                        <XCircle className="h-3 w-3 text-rose-400" />
                      ) : (
                        <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                      )}
                      {entry.blockLabel || "Treino"}
                    </span>
                    {isDeclined ? (
                      <span className="rounded border border-rose-500/40 bg-rose-500/15 px-1.5 py-0.5 font-bold text-rose-300">
                        Convite Recusado
                      </span>
                    ) : qBadge ? (
                      <span className={`rounded border px-1.5 py-0.5 font-bold ${qBadge.cls}`}>
                        {qBadge.label}
                      </span>
                    ) : null}
                  </div>

                  {/* Confronto / Convite */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      {teamA ? <TeamLogo team={teamA} size={22} /> : null}
                      <div className="min-w-0">
                        <div className="truncate font-display text-xs font-bold uppercase tracking-wider text-bone">
                          {entry.inviter.teamTag}
                        </div>
                        {entry.inviter.region ? (
                          <div className="text-[9px] uppercase text-muted-foreground">
                            {entry.inviter.region}
                            {entry.inviter.regionRank ? ` · #${entry.inviter.regionRank} HoF` : ""}
                          </div>
                        ) : null}
                      </div>
                    </div>

                    {isDeclined ? (
                      <span className="shrink-0 font-mono text-[10px] uppercase text-rose-300/90">
                        convidou →
                      </span>
                    ) : (
                      <div className="shrink-0 rounded border border-gold/30 bg-black/50 px-2.5 py-0.5 font-mono text-sm font-bold text-gold">
                        {entry.scoreInviter} – {entry.scoreInvitee}
                      </div>
                    )}

                    <div className="flex min-w-0 items-center justify-end gap-1.5 text-right">
                      <div className="min-w-0">
                        <div className="truncate font-display text-xs font-bold uppercase tracking-wider text-bone">
                          {entry.invitee.teamTag}
                        </div>
                        {entry.invitee.region ? (
                          <div className="text-[9px] uppercase text-muted-foreground">
                            {entry.invitee.region}
                            {entry.invitee.regionRank ? ` · #${entry.invitee.regionRank} HoF` : ""}
                          </div>
                        ) : null}
                      </div>
                      {teamB ? <TeamLogo team={teamB} size={22} /> : null}
                    </div>
                  </div>

                  {/* Motivo da decisão */}
                  <p
                    className={`mt-2 text-[11px] leading-snug ${
                      isDeclined ? "text-rose-200/90" : "text-muted-foreground"
                    }`}
                  >
                    {entry.decisionReason}
                  </p>

                  {/* Evolução aplicada quando realizado */}
                  {!isDeclined ? (
                    <div className="mt-2.5 space-y-1.5 border-t border-border/50 pt-2">
                      {[entry.inviter, entry.invitee].map((side) => {
                        const ovrDiff = Math.round((side.ovrAfter - side.ovrBefore) * 10) / 10;
                        const hasEvolution =
                          ovrDiff > 0 || side.synergyDelta > 0 || side.playerGains.length > 0;
                        return (
                          <div
                            key={side.teamId}
                            className="rounded border border-border/40 bg-black/25 px-2 py-1.5 text-[10px]"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1">
                              <span className="inline-flex items-center gap-1 font-display font-bold uppercase tracking-wider text-bone">
                                <TrendingUp className="h-3 w-3 text-emerald-400" />
                                {side.teamTag}
                              </span>
                              <div className="flex flex-wrap items-center gap-1.5 font-mono">
                                <span className={ovrDiff > 0 ? "text-emerald-400 font-bold" : "text-muted-foreground"}>
                                  OVR {side.ovrBefore.toFixed(1)}→{side.ovrAfter.toFixed(1)}
                                  {ovrDiff > 0 ? ` (+${ovrDiff.toFixed(1)})` : ""}
                                </span>
                                {side.synergyDelta > 0 ? (
                                  <span className="text-sky-300">+{side.synergyDelta} Sinergia</span>
                                ) : null}
                                {side.formDelta !== 0 ? (
                                  <span className={side.formDelta > 0 ? "text-amber-300" : "text-rose-400"}>
                                    {side.formDelta > 0 ? `+${side.formDelta}` : side.formDelta} Forma
                                  </span>
                                ) : null}
                              </div>
                            </div>
                            {hasEvolution && side.playerGains.length > 0 ? (
                              <div className="mt-1 flex flex-wrap gap-1">
                                {side.playerGains.slice(0, 4).map((pg) => (
                                  <span
                                    key={pg.playerId}
                                    className="rounded bg-emerald-500/10 px-1.5 py-0.5 text-[9px] text-emerald-200/90"
                                  >
                                    <strong>{pg.ign}</strong> {pg.attrHighlights.slice(0, 2).join(", ")}
                                  </span>
                                ))}
                              </div>
                            ) : !hasEvolution ? (
                              <div className="mt-0.5 text-[9px] text-muted-foreground">
                                Pouca evolução neste bloco (adversário muito abaixo do nível).
                              </div>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
}
