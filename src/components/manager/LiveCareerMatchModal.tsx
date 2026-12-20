import { useMemo, useState } from "react";
import {
  Activity,
  Brain,
  PauseCircle,
  Play,
  Radio,
  RefreshCw,
  Shield,
  Swords,
  Trophy,
  X,
  Zap,
} from "lucide-react";
import {
  MID_MAP_DECISION_META,
  TACTICAL_CALL_META,
  applyLiveSubstitution,
  computeLiveMapWinProb,
  evaluateStaffTacticalCapabilities,
  pickAiTacticForMap,
  simulateCareerLiveMap,
  type MidMapDecisionCall,
} from "@/lib/lol/gameplay";
import type { TacticalCall } from "@/lib/lol/match-engine";
import type {
  CareerMatch,
  CareerPlayer,
  CareerTeam,
  StaffMember,
} from "@/lib/lol/manager-career";

const ALL_TACTICS: TacticalCall[] = ["neutral", "early", "scaling", "star", "mental"];
const ALL_MID_CALLS: MidMapDecisionCall[] = [
  "none",
  "tactical_pause",
  "objective_rush",
  "safe_macro",
  "baron_gamble",
];

export function LiveCareerMatchModal({
  match,
  teamA,
  teamB,
  strengthA,
  strengthB,
  rosterA = [],
  rosterB = [],
  staff = [],
  userIsSideA = true,
  tacticsEnabled = true,
  seedBase = "career-live",
  onFinish,
  onClose,
}: {
  match: CareerMatch;
  teamA: CareerTeam;
  teamB: CareerTeam;
  strengthA: number;
  strengthB: number;
  rosterA?: CareerPlayer[];
  rosterB?: CareerPlayer[];
  staff?: StaffMember[];
  userIsSideA?: boolean;
  tacticsEnabled?: boolean;
  seedBase?: string;
  onFinish: (result: { matchId: string; winnerId: string; scoreA: number; scoreB: number }) => void;
  onClose: () => void;
}) {
  const winsNeeded = Math.ceil(match.bestOf / 2);
  const [scoreA, setScoreA] = useState(0);
  const [scoreB, setScoreB] = useState(0);
  const [userTactic, setUserTactic] = useState<TacticalCall>("neutral");
  const [midDecision, setMidDecision] = useState<MidMapDecisionCall>("none");
  const [mentalFatigue, setMentalFatigue] = useState(15);
  const [pausesUsed, setPausesUsed] = useState(0);
  const [liveRosterA, setLiveRosterA] = useState<CareerPlayer[]>(rosterA);
  const [liveRosterB, setLiveRosterB] = useState<CareerPlayer[]>(rosterB);
  const [logs, setLogs] = useState<string[]>([
    `Transmissão ao vivo iniciada: ${teamA.name} vs ${teamB.name} (MD${match.bestOf}).`,
  ]);
  const [finished, setFinished] = useState(false);

  const staffCaps = useMemo(() => evaluateStaffTacticalCapabilities(staff), [staff]);
  const userRoster = userIsSideA ? liveRosterA : liveRosterB;
  const userSubs = useMemo(() => userRoster.filter((p) => p.sub), [userRoster]);

  // Ajusta força local caso tenha havido substituição durante a série
  const effectiveStrengthA = useMemo(() => {
    if (liveRosterA.length === 0 || rosterA.length === 0) return strengthA;
    const avgOrig =
      rosterA.filter((p) => !p.sub).reduce((s, p) => s + p.overall, 0) /
      Math.max(1, rosterA.filter((p) => !p.sub).length);
    const avgNow =
      liveRosterA.filter((p) => !p.sub).reduce((s, p) => s + p.overall, 0) /
      Math.max(1, liveRosterA.filter((p) => !p.sub).length);
    return Math.round(strengthA + (avgNow - avgOrig));
  }, [liveRosterA, rosterA, strengthA]);

  const effectiveStrengthB = useMemo(() => {
    if (liveRosterB.length === 0 || rosterB.length === 0) return strengthB;
    const avgOrig =
      rosterB.filter((p) => !p.sub).reduce((s, p) => s + p.overall, 0) /
      Math.max(1, rosterB.filter((p) => !p.sub).length);
    const avgNow =
      liveRosterB.filter((p) => !p.sub).reduce((s, p) => s + p.overall, 0) /
      Math.max(1, liveRosterB.filter((p) => !p.sub).length);
    return Math.round(strengthB + (avgNow - avgOrig));
  }, [liveRosterB, rosterB, strengthB]);

  const nextMapNum = scoreA + scoreB + 1;
  const isEliminationGame = scoreA === winsNeeded - 1 || scoreB === winsNeeded - 1;
  const psychBonusUser =
    userTactic === "mental" && staffCaps.psychologistRating >= 60
      ? 8
      : staffCaps.psychologistRating >= 75
        ? 4
        : 0;

  const previewBreakdown = useMemo(
    () =>
      computeLiveMapWinProb({
        strengthA: effectiveStrengthA,
        strengthB: effectiveStrengthB,
        rosterA: liveRosterA,
        rosterB: liveRosterB,
        tacticA: userIsSideA ? userTactic : "neutral",
        tacticB: userIsSideA ? "neutral" : userTactic,
        psychBonusA: userIsSideA ? psychBonusUser : 0,
        psychBonusB: userIsSideA ? 0 : psychBonusUser,
        midDecisionUser: midDecision,
        userIsSideA,
        mentalFatigueUser: mentalFatigue,
        staffCapabilities: staffCaps,
        isEliminationGame,
        tacticsEnabled,
      }),
    [
      effectiveStrengthA,
      effectiveStrengthB,
      liveRosterA,
      liveRosterB,
      userIsSideA,
      userTactic,
      psychBonusUser,
      midDecision,
      mentalFatigue,
      staffCaps,
      isEliminationGame,
      tacticsEnabled,
    ],
  );

  const handleSubstitute = (subId: string) => {
    if (finished || !tacticsEnabled) return;
    if (userIsSideA) {
      const res = applyLiveSubstitution(liveRosterA, subId);
      setLiveRosterA(res.roster);
      if (res.swappedInIgn) {
        setMentalFatigue((f) => Math.max(0, f - 8));
        setLogs((prev) => [
          `🔄 Substituição (${res.role?.toUpperCase()}): entra ${res.swappedInIgn}${res.swappedOutIgn ? `, sai ${res.swappedOutIgn}` : ""} (Fadiga -8).`,
          ...prev,
        ]);
      }
    } else {
      const res = applyLiveSubstitution(liveRosterB, subId);
      setLiveRosterB(res.roster);
      if (res.swappedInIgn) {
        setMentalFatigue((f) => Math.max(0, f - 8));
        setLogs((prev) => [
          `🔄 Substituição (${res.role?.toUpperCase()}): entra ${res.swappedInIgn}${res.swappedOutIgn ? `, sai ${res.swappedOutIgn}` : ""} (Fadiga -8).`,
          ...prev,
        ]);
      }
    }
  };

  const playNextMap = (curA = scoreA, curB = scoreB, curFatigue = mentalFatigue) => {
    if (curA >= winsNeeded || curB >= winsNeeded) return { nextA: curA, nextB: curB, nextFatigue: curFatigue };
    const gameNum = curA + curB + 1;
    const oppTrailing = userIsSideA ? curB < curA : curA < curB;
    const aiTactic = tacticsEnabled
      ? pickAiTacticForMap(gameNum, `${seedBase}:${match.id}`, oppTrailing)
      : "neutral";

    const useDecision: MidMapDecisionCall =
      midDecision === "tactical_pause" && pausesUsed >= staffCaps.pauseUsesPerSeries
        ? "none"
        : midDecision;

    const mapRes = simulateCareerLiveMap({
      mapNumber: gameNum,
      teamATag: teamA.tag,
      teamBTag: teamB.tag,
      seedKey: `${seedBase}:${match.id}:${userTactic}:${useDecision}`,
      strengthA: effectiveStrengthA,
      strengthB: effectiveStrengthB,
      rosterA: liveRosterA,
      rosterB: liveRosterB,
      tacticA: userIsSideA ? userTactic : aiTactic,
      tacticB: userIsSideA ? aiTactic : userTactic,
      psychBonusA: userIsSideA ? psychBonusUser : 0,
      psychBonusB: userIsSideA ? 0 : psychBonusUser,
      midDecisionUser: useDecision,
      userIsSideA,
      mentalFatigueUser: curFatigue,
      staffCapabilities: staffCaps,
      isEliminationGame: curA === winsNeeded - 1 || curB === winsNeeded - 1,
      tacticsEnabled,
    });

    const nextA = curA + (mapRes.winnerSide === "A" ? 1 : 0);
    const nextB = curB + (mapRes.winnerSide === "B" ? 1 : 0);

    if (useDecision === "tactical_pause") {
      setPausesUsed((p) => p + 1);
      setMidDecision("none");
    }

    setScoreA(nextA);
    setScoreB(nextB);
    setMentalFatigue(mapRes.fatigueAfterUser);
    setLogs((prev) => [...mapRes.highlights.slice().reverse(), ...prev]);

    if (nextA >= winsNeeded || nextB >= winsNeeded) {
      setFinished(true);
      const champName = nextA > nextB ? teamA.name : teamB.name;
      setLogs((prev) => [
        `🏆 SÉRIE ENCERRADA! Vitória de ${champName} por ${nextA}–${nextB}.`,
        ...prev,
      ]);
    }
    return { nextA, nextB, nextFatigue: mapRes.fatigueAfterUser };
  };

  const handleAutoPlayRest = () => {
    if (finished) return;
    let curA = scoreA;
    let curB = scoreB;
    let curFatigue = mentalFatigue;
    for (let guard = 0; guard < match.bestOf + 2; guard++) {
      if (curA >= winsNeeded || curB >= winsNeeded) break;
      const r = playNextMap(curA, curB, curFatigue);
      curA = r.nextA;
      curB = r.nextB;
      curFatigue = r.nextFatigue;
    }
  };

  const handleConfirmFinish = () => {
    const winnerId = scoreA >= scoreB ? teamA.id : teamB.id;
    onFinish({ matchId: match.id, winnerId, scoreA, scoreB });
  };

  const probA = previewBreakdown.finalProbA;
  const userDeltaPct =
    (userIsSideA ? previewBreakdown.tacticalDeltaA : -previewBreakdown.tacticalDeltaA) * 100;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 sm:p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden border-2 border-gold bg-ink shadow-[0_0_50px_-10px_rgba(212,175,55,0.45)]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-gold/25 bg-black/70 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Radio className="h-4 w-4 animate-pulse text-blood" />
            <span className="font-display text-sm uppercase tracking-[0.22em] text-gold">
              Partida Ao Vivo · MD{match.bestOf} {match.label ? `· ${match.label}` : ""}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-muted-foreground hover:text-bone"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Scoreboard */}
          <div className="grid grid-cols-3 items-center gap-3 border border-gold/20 bg-card/85 p-4 text-center">
            <div>
              <div className="font-display text-xl sm:text-2xl uppercase tracking-wider text-bone">
                {teamA.name}
              </div>
              <div className="text-[11px] font-bold uppercase tracking-widest text-gold">
                {teamA.tag} · {effectiveStrengthA} OVR {userIsSideA ? "· VOCÊ" : ""}
              </div>
            </div>

            <div>
              <div className="font-display text-4xl sm:text-5xl tracking-widest text-gold">
                {scoreA} <span className="text-muted-foreground">–</span> {scoreB}
              </div>
              <div className="mt-1 text-[10px] uppercase tracking-widest text-muted-foreground">
                Prob.: {Math.round(probA * 100)}% vs {Math.round((1 - probA) * 100)}%
              </div>
              {tacticsEnabled && (
                <div className="mt-0.5 font-mono text-[10px] text-emerald-300">
                  Ajuste tático: {userDeltaPct >= 0 ? "+" : ""}
                  {userDeltaPct.toFixed(1)}%
                </div>
              )}
            </div>

            <div>
              <div className="font-display text-xl sm:text-2xl uppercase tracking-wider text-bone">
                {teamB.name}
              </div>
              <div className="text-[11px] font-bold uppercase tracking-widest text-gold">
                {teamB.tag} · {effectiveStrengthB} OVR {!userIsSideA ? "· VOCÊ" : ""}
              </div>
            </div>
          </div>

          {/* Painel Tático (Melhoria #3) */}
          {tacticsEnabled && !finished && (
            <div className="space-y-3 border border-gold/30 bg-black/55 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="flex items-center gap-1.5 font-display uppercase tracking-wider text-gold">
                  <Swords className="h-3.5 w-3.5" /> Plano Tático — Mapa {nextMapNum}
                </span>
                <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
                  <span className="border border-border bg-black/60 px-2 py-0.5 text-muted-foreground">
                    Staff ×{staffCaps.tacticEfficiency} ({staffCaps.staffSummary})
                  </span>
                  <span
                    className={`border px-2 py-0.5 ${
                      mentalFatigue >= 55
                        ? "border-red-500/60 bg-red-950/40 text-red-300"
                        : "border-emerald-500/40 bg-emerald-950/30 text-emerald-300"
                    }`}
                  >
                    <Brain className="mr-1 inline h-3 w-3" />
                    Fadiga Mental: {mentalFatigue}/100
                  </span>
                </div>
              </div>

              {/* TacticalCall selector */}
              <div className="grid gap-2 sm:grid-cols-5">
                {ALL_TACTICS.map((call) => {
                  const meta = TACTICAL_CALL_META[call];
                  const unlocked = staffCaps.unlockedTactics.includes(call);
                  const active = userTactic === call;
                  return (
                    <button
                      key={call}
                      type="button"
                      disabled={!unlocked}
                      onClick={() => setUserTactic(call)}
                      title={unlocked ? meta.shortDesc : "Contrate Psicólogo ou Head Coach 65+ para liberar"}
                      className={`border p-2.5 text-left transition-all ${
                        active
                          ? "border-gold bg-gold/20 text-bone"
                          : unlocked
                            ? "border-border bg-card/70 text-muted-foreground hover:border-gold/50 hover:text-bone"
                            : "cursor-not-allowed border-border/30 bg-black/40 opacity-40"
                      }`}
                    >
                      <div className="text-[11px] font-bold uppercase text-bone">
                        {meta.label}
                      </div>
                      <div className="mt-1 text-[9px] leading-snug text-muted-foreground">
                        {unlocked ? meta.shortDesc : "Requer Psicólogo"}
                      </div>
                      <div className="mt-1.5 font-mono text-[9px] text-gold/90">
                        Fadiga {meta.fatigueCost >= 0 ? `+${meta.fatigueCost}` : meta.fatigueCost}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Momento de Decisão no Meio do Mapa */}
              <div className="border-t border-border/60 pt-3">
                <div className="mb-2 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-gold/90">
                  <span className="flex items-center gap-1.5">
                    <Activity className="h-3.5 w-3.5" /> Chamada de Momento Decisivo (Mid/Late Game)
                  </span>
                  <span className="font-mono text-muted-foreground">
                    Pausas restantes: {Math.max(0, staffCaps.pauseUsesPerSeries - pausesUsed)}/{staffCaps.pauseUsesPerSeries}
                  </span>
                </div>
                <div className="grid gap-2 sm:grid-cols-5">
                  {ALL_MID_CALLS.map((dec) => {
                    const meta = MID_MAP_DECISION_META[dec];
                    const pauseExhausted =
                      dec === "tactical_pause" && pausesUsed >= staffCaps.pauseUsesPerSeries;
                    const active = midDecision === dec;
                    return (
                      <button
                        key={dec}
                        type="button"
                        disabled={pauseExhausted}
                        onClick={() => setMidDecision(dec)}
                        className={`border p-2 text-left transition-all ${
                          active
                            ? "border-blood bg-blood/25 text-bone"
                            : pauseExhausted
                              ? "cursor-not-allowed border-border/30 opacity-40"
                              : "border-border bg-black/50 text-muted-foreground hover:border-gold/50 hover:text-bone"
                        }`}
                      >
                        <div className="flex items-center gap-1 text-[10px] font-bold text-bone">
                          {dec === "tactical_pause" ? (
                            <PauseCircle className="h-3 w-3 text-sky-400" />
                          ) : (
                            <Shield className="h-3 w-3 text-gold/70" />
                          )}
                          {meta.label}
                        </div>
                        <div className="mt-1 font-mono text-[9px] text-amber-300/90">
                          {meta.riskLabel}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Substituições entre mapas */}
              {userSubs.length > 0 && (
                <div className="border-t border-border/60 pt-3">
                  <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                    <RefreshCw className="h-3 w-3" /> Banco de Reservas (Substituição recupera -8 fadiga)
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {userSubs.map((sub) => (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => handleSubstitute(sub.id)}
                        className="border border-emerald-500/40 bg-emerald-950/30 px-2.5 py-1 text-[11px] text-emerald-200 hover:bg-emerald-900/50"
                      >
                        Colocar <strong>{sub.ign}</strong> ({sub.role.toUpperCase()} · {sub.overall} OVR)
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <p className="text-[11px] text-muted-foreground">
                {previewBreakdown.explanation}
              </p>
            </div>
          )}

          {/* Live Log */}
          <div className="h-44 overflow-y-auto border border-border bg-black/65 p-3 text-xs">
            <div className="space-y-1.5">
              {logs.map((line, i) => (
                <div
                  key={i}
                  className={
                    i === 0
                      ? "font-semibold text-gold"
                      : "text-muted-foreground"
                  }
                >
                  • {line}
                </div>
              ))}
            </div>
          </div>

          {/* Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            {!finished ? (
              <>
                <button
                  type="button"
                  onClick={() => playNextMap()}
                  className="inline-flex items-center gap-2 bg-blood px-5 py-2.5 font-display text-sm uppercase tracking-widest text-bone transition-opacity hover:opacity-90"
                >
                  <Play className="h-4 w-4" /> Jogar Mapa {nextMapNum}
                </button>
                <button
                  type="button"
                  onClick={handleAutoPlayRest}
                  className="inline-flex items-center gap-2 border border-gold/50 bg-gold/10 px-4 py-2.5 font-display text-xs uppercase tracking-widest text-gold hover:bg-gold hover:text-ink"
                >
                  <Zap className="h-4 w-4" /> Simular Restante da Série
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={handleConfirmFinish}
                className="inline-flex w-full items-center justify-center gap-2 bg-gold px-5 py-3 font-display text-sm uppercase tracking-widest text-ink hover:opacity-90"
              >
                <Trophy className="h-4 w-4" /> Confirmar Resultado e Avançar Rodada
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
