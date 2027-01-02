import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  Building2,
  Check,
  Crown,
  Dices,
  EyeOff,
  Flag,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  TrendingDown,
  X,
  XCircle,
} from "lucide-react";
import type { Championship } from "@/lib/lol/types";
import { useStore } from "@/lib/lol/store";
import {
  APPLICANT_TIER_META,
  generateCblolApplications,
  normPlain,
  type ApplicantTier,
  type CblolApplicant,
} from "@/lib/lol/cblol-applicants";
import {
  evaluateDeservingGuestTeams,
  evaluateUnderperformingPartners,
} from "@/lib/lol/cblol-partner-review";
import { TeamLogo } from "./team-logo";
import { BrTier2Panel } from "./br-tier2-panel";
import { isCblolChampionship } from "@/lib/lol/lcs-br-guests";
import { toast } from "sonner";

function loadRejectedSet(storageKey: string): Set<string> {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

export function CblolConferencesModal({
  championship,
  onClose,
}: {
  championship: Championship;
  onClose: () => void;
}) {
  const {
    championships,
    career,
    convertCblolToConferences,
    disableConferences,
    togglePartnerTeam,
    replaceNonPartnerWithGlobalApplicant,
    redrawGroups,
  } = useStore();

  const [tab, setTab] = useState<"partners" | "applications" | "tier2">("partners");
  const [selectedOutId, setSelectedOutId] = useState<string>("");
  const [tierFilter, setTierFilter] = useState<ApplicantTier | "all">("all");

  // Identificador automático de split/ciclo: muda sempre que um novo split é criado,
  // um campeão é arquivado no histórico ou as fases são resetadas!
  const baseCycleId = `${championship.id}_${championship.season ?? "s"}_${championship.history?.length ?? 0}_${championship.phases[0]?.id ?? "p0"}`;
  const nonceKey = `cblol_inv_nonce_${baseCycleId}`;
  const [windowNonce, setWindowNonce] = useState<number>(() => {
    try {
      return Number(localStorage.getItem(nonceKey) || "0") || 0;
    } catch {
      return 0;
    }
  });

  const splitStorageKey = `cblol_inv_rejected_${baseCycleId}_w${windowNonce}`;
  const filledSlotsStorageKey = `cblol_inv_filled_slots_${baseCycleId}_w${windowNonce}`;
  const [rejectedKeys, setRejectedKeys] = useState<Set<string>>(() =>
    loadRejectedSet(splitStorageKey),
  );
  const [filledSlotIds, setFilledSlotIds] = useState<Set<string>>(() =>
    loadRejectedSet(filledSlotsStorageKey),
  );

  useEffect(() => {
    setRejectedKeys(loadRejectedSet(splitStorageKey));
    setFilledSlotIds(loadRejectedSet(filledSlotsStorageKey));
  }, [splitStorageKey, filledSlotsStorageKey]);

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

  // Ranking automático dos PIORES times não-parceiros baseado na JANELA DOS ÚLTIMOS 4 SPLITS:
  // O CBLOL dá 4 splits para um clube não-parceiro se estabilizar; só quem já completou 4 splits
  // entra como elegível prioritário para corte!
  const worstNonPartners = useMemo(() => {
    const gameKey = (championship.game ?? "lol") as "lol" | "cs2";
    const ledger = career[gameKey] ?? {};

    const curWins = new Map<string, number>();
    const curLosses = new Map<string, number>();
    for (const p of championship.phases) {
      for (const m of p.matches) {
        if (!m.winnerId || !m.teamAId || !m.teamBId || m.bye) continue;
        const loserId = m.winnerId === m.teamAId ? m.teamBId : m.teamAId;
        curWins.set(m.winnerId, (curWins.get(m.winnerId) ?? 0) + 1);
        curLosses.set(loserId, (curLosses.get(loserId) ?? 0) + 1);
      }
    }

    const historySnapshots = championship.splitHistory ?? [];
    const ledgerEntries = Object.entries(ledger);

    return championship.teams
      .filter((t) => !partnerSet.has(t.name.trim().toLowerCase()))
      .map((t) => {
        const key = t.name.trim().toLowerCase();
        const plainKey = normPlain(t.name);
        const tagKey = (t.tag ?? "").trim().toUpperCase();
        const entry =
          ledger[key] ??
          ledgerEntries.find(
            ([k, v]) =>
              normPlain(k) === plainKey ||
              (tagKey.length >= 2 &&
                (v.tag ?? "").trim().toUpperCase() === tagKey &&
                normPlain(v.name).includes(plainKey)),
          )?.[1];

        const cW = curWins.get(t.id) ?? 0;
        const cL = curLosses.get(t.id) ?? 0;
        const hasCurrentSplit = cW + cL > 0;

        const eligibleSnapshots =
          typeof t.joinedAtSplitCount === "number"
            ? historySnapshots.slice(0, Math.max(0, historySnapshots.length - t.joinedAtSplitCount))
            : historySnapshots;

        const teamSplits: Array<{ label: string; w: number; l: number }> = [];
        if (hasCurrentSplit) {
          teamSplits.push({ label: championship.season || "Atual", w: cW, l: cL });
        }
        for (const snap of eligibleSnapshots) {
          if (teamSplits.length >= 4) break;
          let rec = snap.records[key];
          if (!rec) {
            const matchKey = Object.keys(snap.records).find((rk) => normPlain(rk) === plainKey);
            if (matchKey) rec = snap.records[matchKey];
          }
          if (rec && rec.w + rec.l > 0) {
            teamSplits.push({ label: snap.splitLabel, w: rec.w, l: rec.l });
          }
        }

        let splitsCount = teamSplits.length;
        let windowW = teamSplits.reduce((s, r) => s + r.w, 0);
        let windowL = teamSplits.reduce((s, r) => s + r.l, 0);

        const isFreshApplicant = typeof t.joinedAtSplitCount === "number" || filledSlotIds.has(t.id);
        const careerW = entry?.wins ?? 0;
        const careerL = entry?.losses ?? 0;
        const careerPlayed = careerW + careerL;
        const unrecordedCareerGames = Math.max(0, careerPlayed - (windowW + windowL));

        if (!isFreshApplicant && splitsCount < 4 && unrecordedCareerGames > 0) {
          const missingSplits = 4 - splitsCount;
          const estPriorSplits = Math.min(
            missingSplits,
            Math.max(1, Math.round(unrecordedCareerGames / 9)),
          );
          if (estPriorSplits > 0) {
            const estWr = careerPlayed > 0 ? careerW / careerPlayed : 0.5;
            const estGames = Math.min(unrecordedCareerGames, estPriorSplits * 10);
            const estW = Math.round(estGames * estWr);
            const estL = Math.max(0, estGames - estW);
            windowW += estW;
            windowL += estL;
            splitsCount = Math.min(4, splitsCount + estPriorSplits);
          }
        }

        const windowPlayed = windowW + windowL;
        const winRate = windowPlayed > 0 ? windowW / windowPlayed : 0.5;
        const titles = entry?.titles ?? 0;
        const alreadyReplaced = filledSlotIds.has(t.id);
        const eligibleForCut = splitsCount >= 4 && !alreadyReplaced;

        const windowScore = winRate * 100 + (cW - cL) * 0.8;

        return {
          team: t,
          conference: conferenceOf.get(t.id) ?? "Liga",
          windowW,
          windowL,
          windowPlayed,
          splitsCount,
          eligibleForCut,
          winRatePct: Math.round(winRate * 100),
          curW: cW,
          curL: cL,
          titles,
          alreadyReplaced,
          windowScore,
        };
      })
      .sort((a, b) => {
        if (a.eligibleForCut !== b.eligibleForCut) return a.eligibleForCut ? -1 : 1;
        return (
          a.windowScore - b.windowScore ||
          a.winRatePct - b.winRatePct ||
          a.windowW - b.windowW
        );
      });
  }, [
    championship.teams,
    championship.phases,
    championship.splitHistory,
    championship.season,
    championship.game,
    career,
    partnerSet,
    filledSlotIds,
    conferenceOf,
  ]);

  const underperformingPartners = useMemo(
    () =>
      evaluateUnderperformingPartners({
        championship,
        career,
        conferenceOf,
      }),
    [championship, career, conferenceOf],
  );

  const underperformingPartnerById = useMemo(
    () => new Map(underperformingPartners.map((row) => [row.team.id, row])),
    [underperformingPartners],
  );

  const handleRevokePartner = (teamId: string, teamName: string) => {
    togglePartnerTeam(championship.id, teamName);
    setSelectedOutId(teamId);
    toast.warning(`${teamName} perdeu o status de Equipe Parceira!`, {
      description:
        "A organização perdeu a cota de 200M/ano e a vaga agora está aberta — você já pode substituí-la por um time do Top 7 do Tier 2 BR.",
    });
  };

  const deservingGuests = useMemo(
    () =>
      evaluateDeservingGuestTeams({
        championship,
        career,
        conferenceOf,
      }),
    [championship, career, conferenceOf],
  );

  const handleGrantPartner = (teamName: string) => {
    togglePartnerTeam(championship.id, teamName);
    toast.success(`👑 ${teamName} foi promovida a Equipe Parceira!`, {
      description:
        "Mérito reconhecido! A organização agora recebe a cota de 200M/ano e tem vaga protegida na conferência.",
    });
  };

  const openTeams = useMemo(
    () => worstNonPartners.filter((row) => !row.alreadyReplaced).map((row) => row.team),
    [worstNonPartners],
  );

  const effectiveOutId =
    selectedOutId && openTeams.some((t) => t.id === selectedOutId)
      ? selectedOutId
      : (openTeams[0]?.id ?? "");

  // Gera a onda de pedidos/investidores escalada pela dominância real do CBLOL no simulador!
  const { dominance, applications: allApplications } = useMemo(
    () =>
      generateCblolApplications({
        championship,
        career,
        championships,
        splitKey: `${baseCycleId}|w${windowNonce}`,
      }),
    [championship, career, championships, baseCycleId, windowNonce],
  );

  const visibleApplications = useMemo(
    () =>
      allApplications.filter(
        (app) =>
          !rejectedKeys.has(app.key) && (tierFilter === "all" || app.tier === tierFilter),
      ),
    [allApplications, rejectedKeys, tierFilter],
  );

  const totalPendingCount = useMemo(
    () => allApplications.filter((app) => !rejectedKeys.has(app.key)).length,
    [allApplications, rejectedKeys],
  );

  const handleReject = (app: CblolApplicant) => {
    const next = new Set(rejectedKeys);
    next.add(app.key);
    setRejectedKeys(next);
    try {
      localStorage.setItem(splitStorageKey, JSON.stringify(Array.from(next)));
    } catch {
      /* ignore */
    }
    toast.info(`Proposta de ${app.name} recusada para este split.`);
  };

  const handleAccept = (app: CblolApplicant) => {
    if (!effectiveOutId) {
      toast.error(
        "Não há mais vagas abertas disponíveis neste split (todas são Parceiras ou já foram preenchidas).",
      );
      return;
    }
    const targetSlotId = effectiveOutId;
    const ok = replaceNonPartnerWithGlobalApplicant(championship.id, targetSlotId, {
      name: app.name,
      tag: app.tag,
      logo: app.logo,
      color: app.color,
      roster: app.roster,
      startingBudgetK: app.startingBudgetK,
      startingCulture: app.startingCulture,
      monthlyRevenueM: app.monthlyRevenueM,
      draftOvrBonus: app.draftOvrBonus,
    });
    if (ok) {
      const nextRej = new Set(rejectedKeys);
      nextRej.add(app.key);
      setRejectedKeys(nextRej);

      const nextFilled = new Set(filledSlotIds);
      nextFilled.add(targetSlotId);
      setFilledSlotIds(nextFilled);

      const nextOpen = openTeams.find((t) => t.id !== targetSlotId);
      setSelectedOutId(nextOpen?.id ?? "");

      try {
        localStorage.setItem(splitStorageKey, JSON.stringify(Array.from(nextRej)));
        localStorage.setItem(filledSlotsStorageKey, JSON.stringify(Array.from(nextFilled)));
      } catch {
        /* ignore */
      }
    }
  };

  if (typeof document === "undefined") return null;

  const filterTiers: Array<{ id: ApplicantTier | "all"; label: string }> = [
    { id: "all", label: `🇧🇷 Top 7 Tier 2 BR (${totalPendingCount})` },
  ];

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm animate-in fade-in"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-gold/40 bg-[#0a0c12] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 bg-gradient-to-r from-gold/15 via-transparent to-emerald-500/10 px-5 py-4">
          <div>
            <h2 className="font-display text-xl font-extrabold uppercase tracking-wider text-gold">
              🏛️ Conferências &amp; Acesso Tier 2 · {championship.name}
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Conferência Norte × Sul (estilo NFL) · Apenas os 7 melhores clubes independentes do Tier 2 BR podem ser avaliados (sem empresas externas e sem Academies).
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

        {/* Abas */}
        <div className="flex overflow-x-auto border-b border-white/10 bg-black/30 px-5">
          {isConferences ? (
            <>
              <button
                type="button"
                onClick={() => setTab("partners")}
                className={`flex shrink-0 items-center gap-1.5 border-b-2 px-4 py-2.5 text-xs font-bold uppercase tracking-wider transition ${
                  tab === "partners"
                    ? "border-gold text-gold"
                    : "border-transparent text-muted-foreground hover:text-white"
                }`}
              >
                <Crown className="h-3.5 w-3.5" /> Equipes Parceiras ({partnerSet.size})
              </button>
              <button
                type="button"
                onClick={() => setTab("applications")}
                className={`flex shrink-0 items-center gap-1.5 border-b-2 px-4 py-2.5 text-xs font-bold uppercase tracking-wider transition ${
                  tab === "applications"
                    ? "border-emerald-400 text-emerald-400"
                    : "border-transparent text-muted-foreground hover:text-white"
                }`}
              >
                <Building2 className="h-3.5 w-3.5" /> Pedidos Tier 2 BR ({totalPendingCount}/7)
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setTab("partners")}
              className={`flex shrink-0 items-center gap-1.5 border-b-2 px-4 py-2.5 text-xs font-bold uppercase tracking-wider transition ${
                tab !== "tier2"
                  ? "border-gold text-gold"
                  : "border-transparent text-muted-foreground hover:text-white"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" /> Conferências
            </button>
          )}
          {isCblolChampionship(championship) ? (
            <button
              type="button"
              onClick={() => setTab("tier2")}
              className={`flex shrink-0 items-center gap-1.5 border-b-2 px-4 py-2.5 text-xs font-bold uppercase tracking-wider transition ${
                tab === "tier2"
                  ? "border-emerald-400 text-emerald-300"
                  : "border-transparent text-muted-foreground hover:text-white"
              }`}
            >
              <EyeOff className="h-3.5 w-3.5" /> Tier 2 BR
              {championship.brTier2?.teams.length ? ` (${championship.brTier2.teams.length})` : ""}
            </button>
          ) : null}
        </div>

        {/* Conteúdo */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {tab === "tier2" && isCblolChampionship(championship) ? (
            <BrTier2Panel championship={championship} />
          ) : !isConferences ? (
            <div className="space-y-4 rounded-xl border border-gold/35 bg-gold/5 p-5 text-center">
              <Sparkles className="mx-auto h-10 w-10 text-gold" />
              <h3 className="font-display text-lg font-bold uppercase tracking-wider text-white">
                Ativar Novo Formato de Conferências (Norte × Sul)
              </h3>
              <p className="mx-auto max-w-xl text-xs leading-relaxed text-muted-foreground">
                Encerra a Série B e o rebaixamento, unificando o CBLOL em{" "}
                <strong>2 Conferências (Norte e Sul)</strong> com calendário estilo NFL, gestão das{" "}
                <strong>Equipes Parceiras</strong> (200M/ano) e até{" "}
                <strong>{dominance.maxApplicantsPerSplit} pedidos por split</strong> de megacorporações,
                empresas investidoras, clubes de outros esports e orgs BR.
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
          ) : tab === "partners" ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-xs text-muted-foreground">
                <span>
                  Clique em qualquer organização para alternar o status de{" "}
                  <strong className="text-gold">Equipe Parceira (200M/ano · vaga protegida)</strong>.
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[11px] font-bold text-gold">
                    👑 {partnerSet.size}/{championship.teams.length} Parceiras
                  </span>
                  {(() => {
                    const groupPhase = championship.phases.find(
                      (p) => p.kind === "groups" && (p.groups?.length ?? 0) >= 2,
                    );
                    if (!groupPhase) return null;
                    const hasPlayed = groupPhase.matches.some((m) => Boolean(m.winnerId));
                    return (
                      <button
                        type="button"
                        onClick={() => {
                          if (
                            hasPlayed &&
                            !window.confirm(
                              "Esta fase já tem partidas jogadas. Sortear os grupos agora vai zerar os resultados atuais da fase de grupos. Deseja continuar?",
                            )
                          ) {
                            return;
                          }
                          redrawGroups(championship.id, groupPhase.id);
                          toast.success(
                            "🎲 Grupos das Conferências sorteados! Times redistribuídos entre os grupos.",
                          );
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-gold/50 bg-gold/15 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-gold transition hover:bg-gold/25"
                      >
                        <Dices className="h-3.5 w-3.5" /> Sortear Grupos
                      </button>
                    );
                  })()}
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        !window.confirm(
                          `Encerrar o modo de Conferências em ${championship.name}? Todos os times, elencos, histórico e partidas serão mantidos.`,
                        )
                      ) {
                        return;
                      }
                      disableConferences(championship.id);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/45 bg-rose-500/10 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-rose-300 transition hover:bg-rose-500/20"
                  >
                    <XCircle className="h-3.5 w-3.5" /> Encerrar Conferências
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {championship.teams.map((t) => {
                  const isP = partnerSet.has(t.name.trim().toLowerCase());
                  const conf = conferenceOf.get(t.id) ?? "Conferência";
                  const annualM = Math.round((t.monthlyRevenueM ?? (isP ? 17 : 8)) * 12);
                  const partnerRisk = isP ? underperformingPartnerById.get(t.id) : undefined;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => togglePartnerTeam(championship.id, t.name)}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition ${
                        partnerRisk
                          ? "border-amber-500/55 bg-amber-950/20 hover:bg-amber-950/30"
                          : isP
                            ? "border-gold/50 bg-gold/10 hover:bg-gold/15"
                            : "border-white/10 bg-white/[0.02] hover:border-white/25"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <TeamLogo team={t} size={26} />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-sm font-bold text-white">{t.name}</span>
                            {partnerRisk && (
                              <span
                                className={`rounded border px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase ${
                                  partnerRisk.severity === "critical"
                                    ? "border-red-400/50 bg-red-500/20 text-red-300"
                                    : "border-amber-400/50 bg-amber-500/20 text-amber-300"
                                }`}
                              >
                                ⚠️ Má fase ({partnerRisk.winRatePct}%)
                              </span>
                            )}
                          </div>
                          <div className="font-mono text-[10px] text-muted-foreground">
                            {conf} · {isP ? "200M/ano · Protegida" : `${annualM}M/ano · Vaga Aberta`}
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
                        {isP ? "👑 Parceira" : "Aberta"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Termômetro de Prestígio Global do CBLOL */}
              <div
                className={`rounded-xl border p-3.5 space-y-1.5 ${
                  dominance.eraTier === "dynasty"
                    ? "border-gold/55 bg-gradient-to-r from-gold/15 via-amber-950/25 to-emerald-950/20"
                    : dominance.eraTier === "rising"
                      ? "border-sky-400/45 bg-sky-950/20"
                      : "border-emerald-500/30 bg-emerald-500/5"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-gold">
                    {dominance.headline}
                  </div>
                  <span className="rounded border border-gold/40 bg-black/50 px-2 py-0.5 font-mono text-[10px] font-bold text-gold">
                    Até {dominance.maxApplicantsPerSplit} propostas/split
                  </span>
                </div>
                <p className="text-[11px] leading-relaxed text-bone/85">{dominance.subheadline}</p>
              </div>

              {/* Seletor de vaga aberta a substituir */}
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-300">
                    <ShieldCheck className="h-4 w-4" />
                    Propostas de Entrada na Liga · {championship.season ?? "Split Atual"}
                  </div>
                  <span className="font-mono text-[10px] text-muted-foreground">
                    Todo novo clube vira BR (mín. 3 brasileiros no elenco)
                  </span>
                </div>

                {openTeams.length === 0 ? (
                  <p className="text-xs text-amber-300">
                    Todas as equipes atuais estão marcadas como Parceiras (ou já foram substituídas nesta janela). Desmarque uma na aba{" "}
                    <strong>Equipes Parceiras</strong> para liberar uma vaga aberta.
                  </p>
                ) : (
                  <label className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span>Se aprovar uma proposta, substituir a vaga aberta de:</span>
                    <select
                      value={effectiveOutId}
                      onChange={(e) => setSelectedOutId(e.target.value)}
                      className="rounded-lg border border-white/15 bg-[#121622] px-2.5 py-1.5 text-xs font-semibold text-white outline-none focus:border-emerald-400"
                    >
                      {worstNonPartners
                        .filter((r) => !r.alreadyReplaced)
                        .map((row, idx) => (
                          <option key={row.team.id} value={row.team.id}>
                            #{idx + 1} · {row.team.name} ({row.winRatePct}% WR · {row.windowW}V-{row.windowL}D · {row.splitsCount}/4 splits
                            {row.eligibleForCut ? " · ELEGÍVEL CORTE" : " · Em Estabilização"})
                          </option>
                        ))}
                    </select>
                  </label>
                )}
              </div>

              {/* Ranking Automático dos Piores Não-Parceiros (Janela dos Últimos 4 Splits) */}
              {worstNonPartners.length > 0 && (
                <div className="rounded-xl border border-red-500/35 bg-red-950/15 p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-red-300">
                      <TrendingDown className="h-4 w-4" />
                      Avaliação de 4 Splits · Piores Não-Parceiros
                    </div>
                    <span className="font-mono text-[10px] text-muted-foreground">
                      4 splits p/ estabilizar · Só quem fecha 4/4 entra na Zona de Corte
                    </span>
                  </div>

                  <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                    {worstNonPartners.map((row, idx) => {
                      const isSelected = effectiveOutId === row.team.id;
                      const isDanger = row.eligibleForCut && idx < 3;
                      return (
                        <div
                          key={row.team.id}
                          className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition ${
                            row.alreadyReplaced
                              ? "border-emerald-500/30 bg-emerald-950/20 opacity-75"
                              : isSelected
                                ? "border-red-400 bg-red-500/20"
                                : isDanger
                                  ? "border-red-500/30 bg-black/40 hover:border-red-400/60"
                                  : "border-white/10 bg-black/30 hover:border-white/25"
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              className={`w-12 shrink-0 text-center rounded px-1 py-0.5 font-mono text-[10px] font-black uppercase ${
                                row.alreadyReplaced
                                  ? "bg-emerald-500/20 text-emerald-300"
                                  : isDanger
                                    ? "bg-red-500/25 text-red-300"
                                    : !row.eligibleForCut
                                      ? "bg-sky-500/20 text-sky-300"
                                      : "bg-white/10 text-muted-foreground"
                              }`}
                            >
                              {row.alreadyReplaced ? "NOVO" : `#${idx + 1}`}
                            </span>
                            <TeamLogo team={row.team} size={22} />
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="truncate font-bold text-white">{row.team.name}</span>
                                {!row.alreadyReplaced && !row.eligibleForCut ? (
                                  <span className="rounded border border-sky-400/40 bg-sky-500/15 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-sky-300">
                                    🛡️ Estabilização ({row.splitsCount}/4 splits)
                                  </span>
                                ) : isDanger ? (
                                  <span className="rounded border border-red-400/50 bg-red-500/20 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-red-300">
                                    🔴 Zona de Corte (4/4 splits)
                                  </span>
                                ) : !row.alreadyReplaced ? (
                                  <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-muted-foreground">
                                    4/4 splits
                                  </span>
                                ) : null}
                              </div>
                              <div className="font-mono text-[10px] text-muted-foreground">
                                {row.conference} · Últimos 4 splits:{" "}
                                <strong className={row.winRatePct < 45 ? "text-red-300" : "text-white"}>
                                  {row.windowW}V-{row.windowL}D ({row.winRatePct}%)
                                </strong>
                                {" · "}Atual: {row.curW}V-{row.curL}D
                              </div>
                            </div>
                          </div>

                          {!row.alreadyReplaced && (
                            <button
                              type="button"
                              onClick={() => setSelectedOutId(row.team.id)}
                              className={`shrink-0 rounded border px-2 py-1 font-mono text-[10px] font-bold uppercase transition ${
                                isSelected
                                  ? "border-red-400 bg-red-500/30 text-white"
                                  : "border-white/15 bg-white/5 text-muted-foreground hover:border-red-400 hover:text-red-300"
                              }`}
                            >
                              {isSelected ? "✓ Alvo do Corte" : "Selecionar"}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Parceiras em Má Fase · Merecendo Perder a Vaga de Parceira (só aparece se houver parceira jogando mal) */}
              {underperformingPartners.length > 0 && (
                <div className="rounded-xl border border-amber-500/45 bg-gradient-to-r from-amber-950/25 via-red-950/15 to-transparent p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
                      <AlertTriangle className="h-4 w-4 text-amber-400" />
                      Parceiras em Má Fase · Risco de Perder a Vaga ({underperformingPartners.length})
                    </div>
                    <span className="font-mono text-[10px] text-amber-200/75">
                      Recebem 200M/ano mas estão rendendo abaixo do padrão · Retire a parceria para abrir a vaga
                    </span>
                  </div>

                  <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                    {underperformingPartners.map((row) => {
                      const isCritical = row.severity === "critical";
                      return (
                        <div
                          key={row.team.id}
                          className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs transition ${
                            isCritical
                              ? "border-red-500/45 bg-red-950/25 hover:border-red-400/70"
                              : "border-amber-500/35 bg-black/40 hover:border-amber-400/60"
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span
                              className={`w-16 shrink-0 rounded px-1.5 py-0.5 text-center font-mono text-[9px] font-black uppercase ${
                                isCritical
                                  ? "border border-red-400/50 bg-red-500/25 text-red-200"
                                  : "border border-amber-400/45 bg-amber-500/20 text-amber-200"
                              }`}
                            >
                              {isCritical ? "CRÍTICO" : "ALERTA"}
                            </span>
                            <TeamLogo team={row.team} size={24} />
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="truncate font-bold text-white">{row.team.name}</span>
                                <span className="rounded border border-gold/45 bg-gold/15 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-gold">
                                  👑 Parceira · 200M/ano
                                </span>
                              </div>
                              <div className="text-[11px] text-amber-100/85 leading-snug">
                                {row.reason}
                              </div>
                              <div className="font-mono text-[10px] text-muted-foreground">
                                {row.conference} · Últimos {row.splitsCount} splits:{" "}
                                <strong className={isCritical ? "text-red-300" : "text-amber-300"}>
                                  {row.windowW}V-{row.windowL}D ({row.winRatePct}%)
                                </strong>
                                {row.curPlayed > 0 ? (
                                  <>
                                    {" · "}Atual: {row.curW}V-{row.curL}D ({row.curWinRatePct}%)
                                  </>
                                ) : null}
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleRevokePartner(row.team.id, row.team.name)}
                            className="shrink-0 rounded-lg border border-red-400/55 bg-red-500/20 px-2.5 py-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-red-200 transition hover:border-red-400 hover:bg-red-500/35 hover:text-white"
                          >
                            Retirar Parceria
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Convidadas em Alta · Merecem Vaga de Parceira (só aparece se houver convidada jogando bem) */}
              {deservingGuests.length > 0 && (
                <div className="rounded-xl border border-emerald-500/45 bg-gradient-to-r from-emerald-950/25 via-gold/5 to-transparent p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-300">
                      <Crown className="h-4 w-4 text-gold" />
                      Convidadas em Alta · Merecem Vaga de Parceira ({deservingGuests.length})
                    </div>
                    <span className="font-mono text-[10px] text-emerald-200/75">
                      Desempenho de elite mesmo sem cota fixa · Promova para garantir 200M/ano e proteção
                    </span>
                  </div>

                  <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                    {deservingGuests.map((row) => {
                      const isElite = row.tier === "elite";
                      return (
                        <div
                          key={row.team.id}
                          className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs transition ${
                            isElite
                              ? "border-gold/50 bg-gold/[0.08] hover:border-gold/80"
                              : "border-emerald-500/35 bg-black/40 hover:border-emerald-400/60"
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span
                              className={`w-20 shrink-0 rounded px-1.5 py-0.5 text-center font-mono text-[9px] font-black uppercase ${
                                isElite
                                  ? "border border-gold/55 bg-gold/20 text-gold"
                                  : "border border-emerald-400/45 bg-emerald-500/20 text-emerald-200"
                              }`}
                            >
                              {isElite ? "MERECE" : "FORTE"}
                            </span>
                            <TeamLogo team={row.team} size={24} />
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="truncate font-bold text-white">{row.team.name}</span>
                                <span className="rounded border border-emerald-400/40 bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-emerald-300">
                                  Convidada
                                </span>
                              </div>
                              <div className="text-[11px] text-emerald-100/85 leading-snug">
                                {row.reason}
                              </div>
                              <div className="font-mono text-[10px] text-muted-foreground">
                                {row.conference} · Últimos {row.splitsCount} splits:{" "}
                                <strong className={isElite ? "text-gold" : "text-emerald-300"}>
                                  {row.windowW}V-{row.windowL}D ({row.winRatePct}%)
                                </strong>
                                {row.curPlayed > 0 ? (
                                  <>
                                    {" · "}Atual: {row.curW}V-{row.curL}D ({row.curWinRatePct}%)
                                  </>
                                ) : null}
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleGrantPartner(row.team.name)}
                            className="shrink-0 rounded-lg border border-gold/60 bg-gold/15 px-2.5 py-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-gold transition hover:bg-gold hover:text-ink"
                          >
                            Promover a Parceira
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Filtros de Categoria + Botão Nova Onda */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {filterTiers.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setTierFilter(f.id)}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                        tierFilter === f.id
                          ? "border-gold bg-gold/20 text-gold"
                          : "border-white/10 bg-black/40 text-muted-foreground hover:border-white/25 hover:text-white"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setTab("tier2")}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/45 bg-emerald-500/15 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-emerald-300 hover:bg-emerald-500/25"
                >
                  <EyeOff className="h-3 w-3" /> Comparar CBLOL × Top 7 (IA)
                </button>
              </div>

              {visibleApplications.length === 0 ? (
                <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6 text-center space-y-3">
                  <p className="text-xs text-muted-foreground">
                    {tierFilter !== "all"
                      ? "Nenhuma proposta pendente nesta categoria — limpe o filtro ou abra uma nova onda de investidores."
                      : `Todas as ${dominance.maxApplicantsPerSplit} propostas desta janela já foram avaliadas. Abra uma nova onda agora ou aguarde o próximo split:`}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {tierFilter !== "all" && (
                      <button
                        type="button"
                        onClick={() => setTierFilter("all")}
                        className="rounded-lg border border-white/20 bg-white/5 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/10"
                      >
                        Ver todas as categorias
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const next = windowNonce + 1;
                        setWindowNonce(next);
                        setTierFilter("all");
                        try {
                          localStorage.setItem(nonceKey, String(next));
                        } catch {
                          /* ignore */
                        }
                        toast.success(
                          `Nova rodada aberta com ${dominance.maxApplicantsPerSplit} propostas de investidores e clubes!`,
                        );
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/50 bg-emerald-500/15 px-3.5 py-2 text-xs font-bold uppercase tracking-wider text-emerald-300 hover:bg-emerald-500/25"
                    >
                      <RefreshCw className="h-3.5 w-3.5" /> Receber {dominance.maxApplicantsPerSplit} Novas Propostas
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {visibleApplications.map((app) => {
                    const tierMeta = APPLICANT_TIER_META[app.tier];
                    const isMega = app.tier === "megacorp";
                    const annualM = app.monthlyRevenueM * 12;
                    return (
                      <div
                        key={app.key}
                        className={`rounded-xl border p-3.5 transition ${
                          isMega
                            ? "border-gold/55 bg-gradient-to-r from-gold/12 via-white/[0.03] to-transparent hover:border-gold"
                            : "border-white/10 bg-white/[0.03] hover:border-emerald-400/40"
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="flex min-w-0 items-center gap-3">
                            <TeamLogo
                              team={{
                                id: app.key,
                                name: app.name,
                                tag: app.tag,
                                logo: app.logo,
                                color: app.color,
                              }}
                              size={36}
                            />
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-extrabold text-white">{app.name}</span>
                                <span
                                  className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold ${tierMeta.badgeClass}`}
                                >
                                  {tierMeta.emoji} {app.originLabel}
                                </span>
                                <span className="font-mono text-[10px] text-muted-foreground">
                                  [{app.tag}]
                                </span>
                              </div>
                              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                                {app.reason}
                              </p>
                              <div className="mt-1.5 flex flex-wrap items-center gap-3 font-mono text-[10px] text-white/80">
                                <span className={isMega ? "font-bold text-gold" : ""}>
                                  💰 Caixa inicial: ${(app.startingBudgetK / 1000).toFixed(1)}M
                                </span>
                                <span className={isMega ? "font-bold text-emerald-300" : ""}>
                                  📈 Aporte: ${annualM}M/ano
                                </span>
                                {app.draftOvrBonus > 0 && (
                                  <span className="text-sky-300">
                                    ⚡ Draft +{app.draftOvrBonus} OVR
                                  </span>
                                )}
                                <span>🏛️ Cultura: {app.startingCulture}</span>
                                <span className="text-emerald-300/90">{app.pitchSummary}</span>
                              </div>
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleReject(app)}
                              className="inline-flex items-center gap-1 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-red-300 transition hover:bg-red-500/20"
                            >
                              <XCircle className="h-3.5 w-3.5" /> Recusar
                            </button>
                            <button
                              type="button"
                              disabled={!effectiveOutId}
                              onClick={() => handleAccept(app)}
                              className={`inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-bold uppercase tracking-wider transition disabled:cursor-not-allowed disabled:opacity-40 ${
                                isMega
                                  ? "border-gold bg-gold text-ink hover:bg-gold/90"
                                  : "border-emerald-400 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30"
                              }`}
                            >
                              <Check className="h-3.5 w-3.5" /> Aprovar
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-white/10 bg-black/40 px-5 py-3 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <Flag className="h-3.5 w-3.5 text-gold" />
            Regra CBLOL: toda empresa ou clube aprovado vira brasileiro (mín. 3 titulares BR) e tem 4 splits para se estabilizar.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-white/15 bg-white/5 px-3 py-1 font-semibold text-white hover:bg-white/10"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
