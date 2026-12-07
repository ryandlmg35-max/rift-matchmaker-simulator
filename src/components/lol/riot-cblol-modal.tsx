import { useMemo, useState } from "react";
import { ArrowLeftRight, Check, Flame, Landmark, Shield, ShieldOff, ThumbsDown, ThumbsUp, Vote, X } from "lucide-react";
import { toast } from "sonner";
import type { Championship, FranchiseGovernance, FranchiseVoteRecord } from "@/lib/lol/types";
import { useStore } from "@/lib/lol/store";
import { isGeminiEnabled, runLeagueFranchiseVoteAI } from "@/lib/lol/ai-brain";
import { isFranchiseTeam } from "@/lib/lol/promotion";
import { rosterStrength } from "@/lib/lol/players";
import { TeamLogo } from "./team-logo";

function buildDeterministicVotes(params: {
  mode: "enable" | "disable";
  clubs: Array<{
    teamId: string;
    teamName: string;
    teamTag: string;
    getsFixedSlot: boolean;
    rankPos: number;
  }>;
}): FranchiseVoteRecord[] {
  const seedBase = Date.now() % 97;
  return params.clubs.map((c, idx) => {
    const roll = (seedBase + idx * 17 + c.teamName.length * 13) % 100;
    if (params.mode === "enable") {
      if (c.getsFixedSlot) {
        const approve = roll < 86;
        return {
          teamId: c.teamId,
          teamName: c.teamName,
          teamTag: c.teamTag,
          vote: approve ? "approve" : "reject",
          reason: approve
            ? "Vaga fixa traz segurança para investir pesado e atrair patrocinadores."
            : "Mesmo protegidos, acreditamos que a liga aberta mantém o nível mais alto.",
        };
      }
      const approve = roll < 22;
      return {
        teamId: c.teamId,
        teamName: c.teamName,
        teamTag: c.teamTag,
        vote: approve ? "approve" : "reject",
        reason: approve
          ? "Aceitamos disputar a vaga convidada se isso fortalecer a liga inteira."
          : "Injusto: ficamos expostos ao Tier 2 enquanto rivais têm vaga garantida.",
      };
    }

    // Proposta para revogar franquias (voltar para Liga Aberta)
    if (c.getsFixedSlot) {
      const approve = roll < 18;
      return {
        teamId: c.teamId,
        teamName: c.teamName,
        teamTag: c.teamTag,
        vote: approve ? "approve" : "reject",
        reason: approve
          ? "Concordamos em abrir a liga para oxigenar o cenário competitivo."
          : "Não abrimos mão da nossa vaga fixa e da estabilidade do projeto.",
      };
    }
    const approve = roll < 88;
    return {
      teamId: c.teamId,
      teamName: c.teamName,
      teamTag: c.teamTag,
      vote: approve ? "approve" : "reject",
      reason: approve
        ? "Finalmente igualdade: todos devem correr o mesmo risco de queda."
        : "Preferimos manter o modelo atual para não desestabilizar a liga agora.",
    };
  });
}

export function RiotCblolModal({
  championship,
  onClose,
}: {
  championship: Championship;
  onClose: () => void;
}) {
  const { career, updateChampionship } = useStore();
  const gameKey = (championship.game ?? "lol") as "lol" | "cs2";
  const careerTable = career[gameKey] ?? {};

  // Ordena clubes da Série A por peso histórico + força do elenco
  const rankedTeams = useMemo(() => {
    return [...championship.teams].sort((a, b) => {
      const la = careerTable[a.name.trim().toLowerCase()];
      const lb = careerTable[b.name.trim().toLowerCase()];
      const scoreA =
        (la?.points ?? 0) * 2 + (la?.titles ?? 0) * 150 + (rosterStrength(a.roster) ?? 65);
      const scoreB =
        (lb?.points ?? 0) * 2 + (lb?.titles ?? 0) * 150 + (rosterStrength(b.roster) ?? 65);
      return scoreB - scoreA || a.name.localeCompare(b.name);
    });
  }, [championship.teams, careerTable]);

  const maxAllowedFixed = Math.max(1, Math.min(10, championship.teams.length - 2));
  const minAllowedFixed = Math.min(8, maxAllowedFixed);
  const slotOptions = [8, 9, 10].filter((n) => n <= maxAllowedFixed);
  const effectiveOptions = slotOptions.length > 0 ? slotOptions : [maxAllowedFixed];

  const existing = championship.franchise;
  const initialCount = existing?.fixedSlotCount
    ? Math.min(maxAllowedFixed, Math.max(minAllowedFixed, existing.fixedSlotCount))
    : effectiveOptions[0];

  const [fixedCount, setFixedCount] = useState<number>(initialCount);
  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    if (existing?.enabled && existing.fixedTeamIds.length > 0) {
      return championship.teams
        .filter((t) => isFranchiseTeam(t, existing))
        .map((t) => t.id)
        .slice(0, initialCount);
    }
    return rankedTeams.slice(0, initialCount).map((t) => t.id);
  });
  const [voting, setVoting] = useState(false);
  const [lastVoteResult, setLastVoteResult] = useState<FranchiseGovernance["lastVote"]>(
    existing?.lastVote,
  );

  const isCblol = /cblol/i.test(championship.name) || (championship.region ?? "").toUpperCase() === "CBLOL";
  const titleText = isCblol ? "Riot CBLOL · Conselho de Franquias" : `${championship.name} · Franquias`;

  const toggleTeam = (teamId: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(teamId)) return prev.filter((id) => id !== teamId);
      if (prev.length >= fixedCount) return prev;
      return [...prev, teamId];
    });
  };

  const handleSelectCount = (nextCount: number) => {
    setFixedCount(nextCount);
    setSelectedIds((prev) => {
      if (prev.length > nextCount) return prev.slice(0, nextCount);
      if (prev.length < nextCount) {
        const missing = rankedTeams
          .map((t) => t.id)
          .filter((id) => !prev.includes(id))
          .slice(0, nextCount - prev.length);
        return [...prev, ...missing];
      }
      return prev;
    });
  };

  const autoPickTop = () => {
    setSelectedIds(rankedTeams.slice(0, fixedCount).map((t) => t.id));
  };

  const applyMeritSwap = (
    challengerName: string,
    underperformingFixedName: string,
    voteRecord?: FranchiseGovernance["lastVote"],
  ) => {
    const chalNorm = challengerName.trim().toLowerCase();
    const fixedNorm = underperformingFixedName.trim().toLowerCase();
    const chalTeam = championship.teams.find((t) => t.name.trim().toLowerCase() === chalNorm);
    const fixedTeam = championship.teams.find((t) => t.name.trim().toLowerCase() === fixedNorm);

    const prevFixedIds = existing?.fixedTeamIds ?? [];
    const prevFixedNames = existing?.fixedTeamNames ?? [];
    const nextFixedIds = prevFixedIds.filter((id) => id !== fixedTeam?.id);
    if (chalTeam && !nextFixedIds.includes(chalTeam.id)) nextFixedIds.push(chalTeam.id);

    const nextFixedNames = prevFixedNames.filter((n) => n !== fixedNorm);
    if (!nextFixedNames.includes(chalNorm)) nextFixedNames.push(chalNorm);

    const nextRecords = { ...(existing?.pressure?.records ?? {}) };
    if (nextRecords[chalNorm]) {
      nextRecords[chalNorm] = { ...nextRecords[chalNorm], guestMadePlayoffs: 0, guestFinals: 0 };
    }
    if (nextRecords[fixedNorm]) {
      nextRecords[fixedNorm] = { ...nextRecords[fixedNorm], fixedMissedPlayoffs: 0 };
    }

    const nextFranchise: FranchiseGovernance = {
      enabled: true,
      fixedSlotCount: existing?.fixedSlotCount ?? nextFixedIds.length,
      fixedTeamIds: nextFixedIds,
      fixedTeamNames: nextFixedNames,
      pressure: {
        level: 15,
        records: nextRecords,
        countedSplits: existing?.pressure?.countedSplits ?? [],
        activeChallenge: undefined,
      },
      lastVote: voteRecord ?? existing?.lastVote,
    };

    setSelectedIds(nextFixedIds);
    updateChampionship(championship.id, (c) => ({ ...c, franchise: nextFranchise }));
    toast.success(
      `⚖️ Justiça aplicada! ${challengerName} ganhou Vaga Fixa 🛡️ e ${underperformingFixedName} desceu para Tier 2!`,
      { duration: 7500 },
    );
  };

  const applyExpandFixedSlot = (challengerName: string) => {
    const chalNorm = challengerName.trim().toLowerCase();
    const chalTeam = championship.teams.find((t) => t.name.trim().toLowerCase() === chalNorm);
    const prevFixedIds = existing?.fixedTeamIds ?? [];
    const prevFixedNames = existing?.fixedTeamNames ?? [];
    if (prevFixedIds.length >= championship.teams.length - 2) {
      toast.error("Limite máximo de vagas fixas atingido — precisa manter ao menos 2 vagas Tier 2.");
      return;
    }
    const nextFixedIds =
      chalTeam && !prevFixedIds.includes(chalTeam.id) ? [...prevFixedIds, chalTeam.id] : prevFixedIds;
    const nextFixedNames = !prevFixedNames.includes(chalNorm)
      ? [...prevFixedNames, chalNorm]
      : prevFixedNames;

    const nextFranchise: FranchiseGovernance = {
      enabled: true,
      fixedSlotCount: nextFixedIds.length,
      fixedTeamIds: nextFixedIds,
      fixedTeamNames: nextFixedNames,
      pressure: {
        level: 10,
        statusNote: `${challengerName} recebeu vaga fixa por mérito esportivo — clima estabilizado.`,
        records: existing?.pressure?.records ?? {},
        countedSplits: existing?.pressure?.countedSplits ?? [],
        activeChallenge: undefined,
      },
      lastVote: existing?.lastVote,
    };

    setFixedCount(nextFixedIds.length);
    setSelectedIds(nextFixedIds);
    updateChampionship(championship.id, (c) => ({ ...c, franchise: nextFranchise }));
    toast.success(`🛡️ Expansão aprovada! ${challengerName} agora tem Vaga Fixa na liga!`, {
      duration: 7000,
    });
  };

  const runMeritSwapVote = () => {
    const ch = existing?.pressure?.activeChallenge;
    if (!ch || voting) return;
    const pressureLevel = existing?.pressure?.level ?? 50;
    const chalNorm = ch.challengerTeamName.trim().toLowerCase();
    const fixedNorm = ch.underperformingFixedName.trim().toLowerCase();
    const seedBase = Date.now() % 89;

    const votes: FranchiseVoteRecord[] = rankedTeams.map((t, idx) => {
      const norm = t.name.trim().toLowerCase();
      if (norm === chalNorm) {
        return {
          teamId: t.id,
          teamName: t.name,
          teamTag: t.tag,
          vote: "approve",
          reason: "Conquistamos essa vaga no Rift — mérito esportivo acima de tudo!",
        };
      }
      if (norm === fixedNorm) {
        return {
          teamId: t.id,
          teamName: t.name,
          teamTag: t.tag,
          vote: "reject",
          reason: "Rejeitamos perder nossa vaga fixa; foi apenas uma fase ruim.",
        };
      }
      const isFixed = isFranchiseTeam(t, existing);
      const roll = (seedBase + idx * 19 + t.name.length * 11) % 100;
      // Quanto maior a pressão da comunidade/Tier 2, mais clubes votam pela justiça!
      const approveChance = isFixed
        ? Math.min(80, Math.max(25, pressureLevel - 10))
        : Math.min(95, Math.max(70, pressureLevel + 25));
      const approve = roll < approveChance;
      return {
        teamId: t.id,
        teamName: t.name,
        teamTag: t.tag,
        vote: approve ? "approve" : "reject",
        reason: approve
          ? `A pressão é justa: ${ch.challengerTeamTag} merece a vaga fixa pelo desempenho.`
          : `Preferimos proteger o contrato atual da ${ch.underperformingFixedTag}.`,
      };
    });

    const approveCount = votes.filter((v) => v.vote === "approve").length;
    const rejectCount = votes.length - approveCount;
    const approved = approveCount > rejectCount;
    const voteRecord: NonNullable<FranchiseGovernance["lastVote"]> = {
      proposalLabel: `Troca por Mérito: ${ch.challengerTeamName} (Fixo) ⇄ ${ch.underperformingFixedName} (Tier 2)`,
      approved,
      approveCount,
      rejectCount,
      votes,
      votedAt: new Date().toISOString(),
    };
    setLastVoteResult(voteRecord);

    if (approved) {
      applyMeritSwap(ch.challengerTeamName, ch.underperformingFixedName, voteRecord);
    } else {
      updateChampionship(championship.id, (c) => ({
        ...c,
        franchise: c.franchise ? { ...c.franchise, lastVote: voteRecord } : c.franchise,
      }));
      toast.error(
        `❌ Troca barrada no Conselho (${approveCount}×${rejectCount}). A pressão continua subindo!`,
        { duration: 6000 },
      );
    }
  };

  const runCouncilVote = async (mode: "enable" | "disable") => {
    if (voting) return;
    if (mode === "enable" && selectedIds.length !== fixedCount) {
      toast.error(`Selecione exatamente ${fixedCount} clubes para as vagas fixas.`);
      return;
    }

    setVoting(true);
    try {
      const clubsPayload = rankedTeams.map((t, idx) => ({
        teamId: t.id,
        teamName: t.name,
        teamTag: t.tag,
        getsFixedSlot:
          mode === "enable" ? selectedIds.includes(t.id) : isFranchiseTeam(t, existing),
        rankPos: idx + 1,
      }));

      let votes: FranchiseVoteRecord[];
      if (isGeminiEnabled()) {
        try {
          const aiVotes = await runLeagueFranchiseVoteAI({
            leagueName: championship.name,
            mode,
            fixedSlotCount: fixedCount,
            clubs: clubsPayload,
          });
          const byId = new Map(aiVotes.map((v) => [v.teamId, v]));
          const fallback = buildDeterministicVotes({ mode, clubs: clubsPayload });
          votes = clubsPayload.map((c, i) => {
            const v = byId.get(c.teamId);
            if (!v || (v.vote !== "approve" && v.vote !== "reject")) return fallback[i];
            return {
              teamId: c.teamId,
              teamName: c.teamName,
              teamTag: c.teamTag,
              vote: v.vote,
              reason: v.reason || fallback[i].reason,
            };
          });
        } catch {
          votes = buildDeterministicVotes({ mode, clubs: clubsPayload });
        }
      } else {
        votes = buildDeterministicVotes({ mode, clubs: clubsPayload });
      }

      const approveCount = votes.filter((v) => v.vote === "approve").length;
      const rejectCount = votes.length - approveCount;
      const approved = approveCount > rejectCount;
      const proposalLabel =
        mode === "enable"
          ? `${fixedCount} Vagas Fixas + ${championship.teams.length - fixedCount} Convidados (Tier 2)`
          : "Volta à Liga Aberta (sem vagas fixas)";

      const voteRecord: NonNullable<FranchiseGovernance["lastVote"]> = {
        proposalLabel,
        approved,
        approveCount,
        rejectCount,
        votes,
        votedAt: new Date().toISOString(),
      };
      setLastVoteResult(voteRecord);

      if (approved) {
        const fixedTeams = championship.teams.filter((t) => selectedIds.includes(t.id));
        const nextFranchise: FranchiseGovernance =
          mode === "enable"
            ? {
                enabled: true,
                fixedSlotCount: fixedCount,
                fixedTeamIds: fixedTeams.map((t) => t.id),
                fixedTeamNames: fixedTeams.map((t) => t.name.trim().toLowerCase()),
                lastVote: voteRecord,
              }
            : {
                enabled: false,
                fixedSlotCount: 0,
                fixedTeamIds: [],
                fixedTeamNames: [],
                lastVote: voteRecord,
              };

        updateChampionship(championship.id, (c) => ({
          ...c,
          franchise: nextFranchise,
        }));

        toast.success(
          mode === "enable"
            ? `✅ Aprovado (${approveCount}×${rejectCount})! ${fixedCount} vagas fixas aplicadas.`
            : `✅ Aprovado (${approveCount}×${rejectCount})! Liga voltou ao formato aberto.`,
          { duration: 6000 },
        );
      } else {
        updateChampionship(championship.id, (c) => ({
          ...c,
          franchise: {
            enabled: c.franchise?.enabled ?? false,
            fixedSlotCount: c.franchise?.fixedSlotCount ?? 0,
            fixedTeamIds: c.franchise?.fixedTeamIds ?? [],
            fixedTeamNames: c.franchise?.fixedTeamNames ?? [],
            lastVote: voteRecord,
          },
        }));
        toast.error(
          `❌ Proposta rejeitada pelos clubes (${approveCount} a favor × ${rejectCount} contra).`,
          { duration: 6000 },
        );
      }
    } finally {
      setVoting(false);
    }
  };

  const guestCount = Math.max(0, championship.teams.length - selectedIds.length);

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border-2 border-gold/60 bg-[#0d0f14] p-5 text-foreground shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border/60 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-gold/50 bg-gold/15 text-gold">
              <Landmark className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-display text-xl font-bold uppercase tracking-wider text-bone">
                {titleText}
              </h3>
              <div className="font-mono text-[10px] uppercase tracking-widest text-gold/80">
                {existing?.enabled
                  ? `Ativo · ${existing.fixedTeamIds.length} Vagas Fixas (Imunes) · ${Math.max(0, championship.teams.length - existing.fixedTeamIds.length)} Convidados`
                  : "Liga Aberta · Rebaixamento pelos 2 últimos"}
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

        {/* Pressão por Justiça / Revisão de Mérito (quando Franquias estão ativas) */}
        {existing?.enabled && (
          <div className="space-y-3 rounded-xl border border-amber-500/40 bg-amber-950/20 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-display text-sm font-bold uppercase tracking-wider text-amber-300">
                <Flame className="h-4 w-4 text-amber-400" />
                Pressão por Justiça (Tier 2 vs Fixos)
              </div>
              <span className="font-mono text-xs font-bold text-amber-200">
                {existing.pressure?.level ?? 0}%
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-black/60">
              <div
                className={`h-full transition-all ${
                  (existing.pressure?.level ?? 0) >= 65
                    ? "bg-red-500"
                    : (existing.pressure?.level ?? 0) >= 35
                      ? "bg-amber-400"
                      : "bg-emerald-500"
                }`}
                style={{ width: `${Math.min(100, existing.pressure?.level ?? 0)}%` }}
              />
            </div>

            {existing.pressure?.statusNote && (
              <div className="text-xs text-bone/80 italic">“{existing.pressure.statusNote}”</div>
            )}

            {existing.pressure?.activeChallenge ? (
              <div className="space-y-2.5 rounded-lg border border-blood/60 bg-blood/15 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded border border-amber-400/50 bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-amber-200">
                    {existing.pressure.activeChallenge.objective === "expand_fixed_slots"
                      ? "OBJETIVO: EXPANSÃO +1 VAGA FIXA"
                      : existing.pressure.activeChallenge.objective === "review_playin"
                        ? "OBJETIVO: REVISÃO DO ACESSO"
                        : "OBJETIVO: TROCA DE VAGA FIXA"}
                  </span>
                  {existing.pressure.activeChallenge.headline && (
                    <span className="font-display text-xs font-bold uppercase tracking-wider text-gold">
                      {existing.pressure.activeChallenge.headline}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 font-display text-sm font-bold uppercase text-bone">
                  <span className="text-emerald-300">
                    ⚔️ {existing.pressure.activeChallenge.challengerTeamName}
                  </span>
                  {existing.pressure.activeChallenge.objective !== "expand_fixed_slots" && (
                    <>
                      <ArrowLeftRight className="h-3.5 w-3.5 text-gold" />
                      <span className="text-red-300">
                        🛡️ {existing.pressure.activeChallenge.underperformingFixedName}
                      </span>
                    </>
                  )}
                </div>
                <p className="text-xs text-bone/85">{existing.pressure.activeChallenge.reason}</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={runMeritSwapVote}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-gold bg-gold/20 px-3 py-1.5 font-display text-xs font-bold uppercase tracking-wider text-gold hover:bg-gold/30"
                  >
                    <Vote className="h-3.5 w-3.5" /> Votar Troca no Conselho
                  </button>
                  {existing.pressure.activeChallenge.objective === "expand_fixed_slots" ? (
                    <button
                      type="button"
                      onClick={() =>
                        applyExpandFixedSlot(existing.pressure!.activeChallenge!.challengerTeamName)
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/60 bg-emerald-500/15 px-3 py-1.5 font-display text-xs font-bold uppercase tracking-wider text-emerald-300 hover:bg-emerald-500/25"
                    >
                      <Check className="h-3.5 w-3.5" /> Conceder +1 Vaga Fixa
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        applyMeritSwap(
                          existing.pressure!.activeChallenge!.challengerTeamName,
                          existing.pressure!.activeChallenge!.underperformingFixedName,
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/60 bg-emerald-500/15 px-3 py-1.5 font-display text-xs font-bold uppercase tracking-wider text-emerald-300 hover:bg-emerald-500/25"
                    >
                      <Check className="h-3.5 w-3.5" /> Decretar Troca (Riot)
                    </button>
                  )}
                </div>
              </div>
            ) : !existing.pressure?.statusNote ? (
              <div className="text-[11px] text-muted-foreground">
                A IA analisa o histórico acumulado de múltiplos splits (não dispara por 1 split isolado).
              </div>
            ) : null}
          </div>
        )}

        {/* Quantidade de vagas fixas */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/60 bg-black/35 p-3">
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs uppercase text-muted-foreground">Vagas Fixas:</span>
            {effectiveOptions.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => handleSelectCount(n)}
                className={`rounded-lg border px-3 py-1 font-display text-sm font-bold transition-colors ${
                  fixedCount === n
                    ? "border-gold bg-gold/20 text-gold"
                    : "border-border bg-black/40 text-muted-foreground hover:border-gold/50 hover:text-bone"
                }`}
              >
                {n}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-3 font-mono text-[11px]">
            <span className="text-emerald-300">
              🛡️ Fixas: {selectedIds.length}/{fixedCount}
            </span>
            <span className="text-red-300">⚔️ Tier 2: {guestCount}</span>
            <button
              type="button"
              onClick={autoPickTop}
              className="rounded border border-gold/40 bg-gold/10 px-2.5 py-1 text-[10px] font-bold uppercase text-gold hover:bg-gold/20"
            >
              Auto Top {fixedCount}
            </button>
          </div>
        </div>

        {/* Seleção dos clubes */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {rankedTeams.map((t) => {
            const isFixed = selectedIds.includes(t.id);
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => toggleTeam(t.id)}
                className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-colors ${
                  isFixed
                    ? "border-emerald-500/60 bg-emerald-500/12 text-bone"
                    : "border-border/60 bg-black/30 text-muted-foreground hover:border-blood/50"
                }`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <TeamLogo team={t} size={22} />
                  <div className="min-w-0">
                    <div className="truncate font-display text-xs font-bold uppercase tracking-wider">
                      {t.tag || t.name}
                    </div>
                    <div className="truncate text-[10px] opacity-70">{t.name}</div>
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase ${
                    isFixed
                      ? "bg-emerald-500/20 text-emerald-300"
                      : "bg-blood/15 text-red-300/80"
                  }`}
                >
                  {isFixed ? "FIXO" : "T2"}
                </span>
              </button>
            );
          })}
        </div>

        {/* Botões de votação */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={voting || selectedIds.length !== fixedCount}
            onClick={() => void runCouncilVote("enable")}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-gold bg-gold/20 px-4 py-2.5 font-display text-sm font-bold uppercase tracking-wider text-gold transition-colors hover:bg-gold/30 disabled:opacity-40"
          >
            <Vote className={`h-4 w-4 ${voting ? "animate-bounce" : ""}`} />
            {voting
              ? "Clubes votando no Conselho..."
              : `Abrir Votação (${fixedCount} Vagas Fixas)`}
          </button>

          {existing?.enabled && (
            <button
              type="button"
              disabled={voting}
              onClick={() => void runCouncilVote("disable")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-blood/60 bg-blood/15 px-3.5 py-2.5 font-display text-xs font-bold uppercase tracking-wider text-red-200 hover:bg-blood/30 disabled:opacity-40"
            >
              <ShieldOff className="h-3.5 w-3.5" />
              Propor Liga Aberta
            </button>
          )}
        </div>

        {/* Resultado da votação */}
        {lastVoteResult && (
          <div className="space-y-3 rounded-xl border border-border/70 bg-black/45 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 pb-2.5">
              <div>
                <div className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                  {lastVoteResult.proposalLabel}
                </div>
                <div
                  className={`mt-0.5 flex items-center gap-1.5 font-display text-base font-bold uppercase tracking-wider ${
                    lastVoteResult.approved ? "text-emerald-300" : "text-red-300"
                  }`}
                >
                  {lastVoteResult.approved ? (
                    <>
                      <Check className="h-4 w-4" /> Aprovado por maioria · Aplicado!
                    </>
                  ) : (
                    <>
                      <Shield className="h-4 w-4" /> Rejeitado pelos clubes
                    </>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2 font-mono text-xs font-bold">
                <span className="rounded border border-emerald-500/50 bg-emerald-500/15 px-2.5 py-1 text-emerald-300">
                  👍 {lastVoteResult.approveCount}
                </span>
                <span className="rounded border border-blood/50 bg-blood/15 px-2.5 py-1 text-red-300">
                  👎 {lastVoteResult.rejectCount}
                </span>
              </div>
            </div>

            <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
              {lastVoteResult.votes.map((v) => (
                <div
                  key={v.teamId}
                  className="flex items-start justify-between gap-3 rounded-lg border border-border/40 bg-white/[0.02] px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-display font-bold uppercase tracking-wider text-bone">
                      {v.teamTag || v.teamName}
                    </span>
                    <span className="ml-2 text-muted-foreground">“{v.reason}”</span>
                  </div>
                  <span
                    className={`inline-flex shrink-0 items-center gap-1 rounded px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                      v.vote === "approve"
                        ? "bg-emerald-500/20 text-emerald-300"
                        : "bg-blood/20 text-red-300"
                    }`}
                  >
                    {v.vote === "approve" ? (
                      <>
                        <ThumbsUp className="h-3 w-3" /> Sim
                      </>
                    ) : (
                      <>
                        <ThumbsDown className="h-3 w-3" /> Não
                      </>
                    )}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
