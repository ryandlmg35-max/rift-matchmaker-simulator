import { createSeededRng, hashSeed } from "../negotiation-engine/rng";
import type { TacticalCall } from "../match-engine";
import { getResolvedAttrs } from "../players";
import type { Player, PlayerRole } from "../types";

export type MidMapDecisionCall =
  | "none"
  | "tactical_pause"
  | "objective_rush"
  | "safe_macro"
  | "baron_gamble";

export interface StaffTacticalMember {
  role: "head_coach" | "analyst" | "psychologist" | "scout" | "commercial";
  rating: number;
  name: string;
}

export interface StaffTacticalCapabilities {
  headCoachRating: number;
  analystRating: number;
  psychologistRating: number;
  /** Multiplicador de eficácia das chamadas táticas (0.75 sem coach até 1.30 com staff elite). */
  tacticEfficiency: number;
  unlockedTactics: TacticalCall[];
  pauseUsesPerSeries: number;
  fatigueResistance: number; // 0 a 0.35 redução de desgaste mental
  staffSummary: string;
}

export const TACTICAL_PROB_BOUNDS = {
  minDelta: -0.09,
  maxDelta: 0.09,
  minProb: 0.08,
  maxProb: 0.92,
} as const;

export const TACTICAL_CALL_META: Record<
  TacticalCall,
  {
    label: string;
    shortDesc: string;
    fatigueCost: number;
    counters: TacticalCall | null;
    counteredBy: TacticalCall | null;
  }
> = {
  neutral: {
    label: "Plano Equilibrado",
    shortDesc: "Execução padrão sem desgaste extra e sem exposição tática.",
    fatigueCost: 4,
    counters: null,
    counteredBy: null,
  },
  early: {
    label: "Pressão Early Game",
    shortDesc: "Ritmo acelerado e invasões cedo; forte contra Scaling, custa desgaste mental.",
    fatigueCost: 11,
    counters: "scaling",
    counteredBy: "star",
  },
  scaling: {
    label: "Composição Scaling",
    shortDesc: "Joga para lutas de 3 itens e controle de mapa; pune foco isolado no Carry.",
    fatigueCost: 8,
    counters: "star",
    counteredBy: "early",
  },
  star: {
    label: "Jogar para o Carry",
    shortDesc: "Concentra recursos no melhor OVR do time; neutraliza Early agressivo.",
    fatigueCost: 10,
    counters: "early",
    counteredBy: "scaling",
  },
  mental: {
    label: "Blindagem Mental",
    shortDesc: "Acalma o time em séries tensas e recupera desgaste mental; requer Psicólogo para máximo efeito.",
    fatigueCost: -10,
    counters: null,
    counteredBy: null,
  },
};

export const MID_MAP_DECISION_META: Record<
  MidMapDecisionCall,
  {
    label: string;
    shortDesc: string;
    fatigueDelta: number;
    riskLabel: string;
  }
> = {
  none: {
    label: "Manter o Plano",
    shortDesc: "Deixa os jogadores executarem sem intervenção adicional.",
    fatigueDelta: 0,
    riskLabel: "Sem custo",
  },
  tactical_pause: {
    label: "Pausa Tática",
    shortDesc: "Reorganiza visão e reduz o desgaste mental do time (-12 fadiga, bônus de estabilidade).",
    fatigueDelta: -12,
    riskLabel: "1x por série",
  },
  objective_rush: {
    label: "Forçar Objetivo (Dragão/Arauto)",
    shortDesc: "Acelera o mapa buscando vantagem imediata; penaliza times cansados.",
    fatigueDelta: 12,
    riskLabel: "Alto desgaste",
  },
  safe_macro: {
    label: "Macro Seguro (Controle de Waves)",
    shortDesc: "Minimiza erros não forçados e valoriza QI de jogo e leitura do Analista.",
    fatigueDelta: 4,
    riskLabel: "Baixo risco",
  },
  baron_gamble: {
    label: "Chamada de Barão 50/50",
    shortDesc: "Jogada de tudo ou nada: excelente se estiver atrás, arriscada se já tiver vantagem.",
    fatigueDelta: 16,
    riskLabel: "Risco extremo",
  },
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function evaluateStaffTacticalCapabilities(
  staff: StaffTacticalMember[],
): StaffTacticalCapabilities {
  const headCoach = staff.find((s) => s.role === "head_coach");
  const analyst = staff.find((s) => s.role === "analyst");
  const psych = staff.find((s) => s.role === "psychologist");

  const hc = headCoach?.rating ?? 0;
  const an = analyst?.rating ?? 0;
  const ps = psych?.rating ?? 0;

  // Base 0.78 sem staff -> até 1.32 com trio forte
  const efficiency = clamp(
    0.78 + (hc / 100) * 0.28 + (an / 100) * 0.16 + (ps / 100) * 0.1,
    0.75,
    1.32,
  );

  const unlocked: TacticalCall[] = ["neutral", "early", "scaling"];
  // 'star' sempre acessível com Head Coach ou Analista >= 55 (ou mesmo básico se tiver qualquer staff)
  if (hc >= 50 || an >= 50 || staff.length === 0) unlocked.push("star");
  // 'mental' fica disponível com Psicólogo ou Head Coach >= 65
  if (ps >= 50 || hc >= 65) unlocked.push("mental");

  const pauseUses = hc >= 75 || ps >= 75 ? 2 : 1;
  const fatigueResistance = clamp((ps / 100) * 0.35 + (hc / 100) * 0.08, 0, 0.4);

  const parts: string[] = [];
  if (headCoach) parts.push(`Coach ${headCoach.rating}`);
  if (analyst) parts.push(`Analista ${analyst.rating}`);
  if (psych) parts.push(`Psicólogo ${psych.rating}`);

  return {
    headCoachRating: hc,
    analystRating: an,
    psychologistRating: ps,
    tacticEfficiency: Number(efficiency.toFixed(2)),
    unlockedTactics: unlocked,
    pauseUsesPerSeries: pauseUses,
    fatigueResistance: Number(fatigueResistance.toFixed(2)),
    staffSummary: parts.length > 0 ? parts.join(" · ") : "Sem comissão técnica (eficácia reduzida)",
  };
}

export interface ComputeLiveMapProbInput {
  strengthA: number;
  strengthB: number;
  rosterA: Player[];
  rosterB: Player[];
  tacticA: TacticalCall;
  tacticB: TacticalCall;
  psychBonusA?: number;
  psychBonusB?: number;
  midDecisionUser?: MidMapDecisionCall;
  userIsSideA: boolean;
  mentalFatigueUser: number; // 0..100
  staffCapabilities: StaffTacticalCapabilities;
  isEliminationGame?: boolean;
  tacticsEnabled: boolean;
}

export interface LiveMapProbBreakdown {
  baseProbA: number;
  tacticalDeltaA: number;
  fatiguePenaltyUser: number;
  finalProbA: number;
  explanation: string;
}

function avgAttr(roster: Player[], key: keyof Required<Player["attrs"]>): number {
  const starters = roster.filter((p) => !p.sub);
  const pool = starters.length >= 3 ? starters : roster;
  if (pool.length === 0) return 65;
  return (
    pool.reduce((sum, p) => {
      const resolved = getResolvedAttrs(p.attrs, p.ign, p.role, p.country, p.age);
      const val = resolved[key];
      return sum + (Number.isFinite(val) ? val : 65);
    }, 0) / pool.length
  );
}

function tacticFitScore(
  tactic: TacticalCall,
  roster: Player[],
  isElimination: boolean,
): number {
  if (tactic === "neutral") return 0;
  const agg = avgAttr(roster, "aggression");
  const iq = avgAttr(roster, "gameIq");
  const cons = avgAttr(roster, "consistency");
  const ment = avgAttr(roster, "mentality");
  const clutch = avgAttr(roster, "clutch");
  const mech = avgAttr(roster, "mechanics");

  if (tactic === "early") return ((agg + mech) / 2 - 64) * 0.0014 + 0.014;
  if (tactic === "scaling") return ((iq + cons) / 2 - 64) * 0.0014 + 0.013;
  if (tactic === "star") return ((mech + clutch) / 2 - 65) * 0.0015 + 0.015;
  if (tactic === "mental") {
    return (
      ((ment + clutch) / 2 - 62) * 0.0012 + (isElimination ? 0.024 : 0.012)
    );
  }
  return 0;
}

export function computeLiveMapWinProb(
  input: ComputeLiveMapProbInput,
): LiveMapProbBreakdown {
  const baseProbA = clamp(
    1 / (1 + Math.pow(10, -(input.strengthA - input.strengthB) / 14)),
    TACTICAL_PROB_BOUNDS.minProb,
    TACTICAL_PROB_BOUNDS.maxProb,
  );

  if (!input.tacticsEnabled) {
    return {
      baseProbA,
      tacticalDeltaA: 0,
      fatiguePenaltyUser: 0,
      finalProbA: baseProbA,
      explanation: "Modo tático desativado (probabilidade pura por força dos elencos).",
    };
  }

  const eff = input.staffCapabilities.tacticEfficiency;
  const isElim = Boolean(input.isEliminationGame);
  const userTactic = input.userIsSideA ? input.tacticA : input.tacticB;
  const oppTactic = input.userIsSideA ? input.tacticB : input.tacticA;
  const userRoster = input.userIsSideA ? input.rosterA : input.rosterB;
  const oppRoster = input.userIsSideA ? input.rosterB : input.rosterA;

  // 1. Adequação da chamada ao elenco + eficiência da comissão técnica
  let userDelta =
    tacticFitScore(userTactic, userRoster, isElim) * eff -
    tacticFitScore(oppTactic, oppRoster, isElim);

  // 2. Pedra-papel-tesoura tático (early > scaling > star > early)
  if (TACTICAL_CALL_META[userTactic].counters === oppTactic) {
    userDelta += 0.025 * eff;
  } else if (TACTICAL_CALL_META[userTactic].counteredBy === oppTactic) {
    userDelta -= 0.022;
  }

  // 3. Bônus psicológico explícito (psychBonusA/B)
  const psychA = clamp((input.psychBonusA ?? 0) * 0.0025, -0.035, 0.035);
  const psychB = clamp((input.psychBonusB ?? 0) * 0.0025, -0.035, 0.035);
  userDelta += input.userIsSideA ? psychA - psychB : psychB - psychA;

  // 4. Decisão de meio de mapa com custo real
  const userBaseProb = input.userIsSideA ? baseProbA : 1 - baseProbA;
  const decision = input.midDecisionUser ?? "none";
  if (decision === "tactical_pause") {
    userDelta += 0.018 * eff;
  } else if (decision === "objective_rush") {
    userDelta +=
      input.mentalFatigueUser >= 55 ? -0.018 : 0.026 * eff;
  } else if (decision === "safe_macro") {
    const analystBoost = input.staffCapabilities.analystRating >= 70 ? 0.012 : 0.004;
    userDelta += userBaseProb >= 0.48 ? 0.016 + analystBoost : -0.006;
  } else if (decision === "baron_gamble") {
    userDelta += userBaseProb < 0.45 ? 0.038 * eff : -0.022;
  }

  // 5. Penalidade de desgaste mental acumulado (acima de 45 fadiga)
  const fatiguePenalty =
    input.mentalFatigueUser > 45
      ? clamp(((input.mentalFatigueUser - 45) / 10) * 0.014, 0, 0.05)
      : 0;
  userDelta -= fatiguePenalty;

  const boundedUserDelta = clamp(
    userDelta,
    TACTICAL_PROB_BOUNDS.minDelta,
    TACTICAL_PROB_BOUNDS.maxDelta,
  );
  const tacticalDeltaA = input.userIsSideA ? boundedUserDelta : -boundedUserDelta;
  const finalProbA = clamp(
    baseProbA + tacticalDeltaA,
    TACTICAL_PROB_BOUNDS.minProb,
    TACTICAL_PROB_BOUNDS.maxProb,
  );

  const signPct = (v: number) => `${v >= 0 ? "+" : ""}${(v * 100).toFixed(1)}%`;
  const explanation = `Tática ${TACTICAL_CALL_META[userTactic].label} (${signPct(boundedUserDelta)} ajustado · Staff ×${eff}${fatiguePenalty > 0 ? ` · Fadiga -${(fatiguePenalty * 100).toFixed(1)}%` : ""})`;

  return {
    baseProbA: Number(baseProbA.toFixed(4)),
    tacticalDeltaA: Number(tacticalDeltaA.toFixed(4)),
    fatiguePenaltyUser: Number(fatiguePenalty.toFixed(4)),
    finalProbA: Number(finalProbA.toFixed(4)),
    explanation,
  };
}

export function applyLiveSubstitution<T extends Player>(
  roster: T[],
  subInPlayerId: string,
): { roster: T[]; swappedOutIgn?: string; swappedInIgn?: string; role?: PlayerRole } {
  const incoming = roster.find((p) => p.id === subInPlayerId && p.sub);
  if (!incoming) return { roster };
  const outgoing = roster.find((p) => !p.sub && p.role === incoming.role);
  const nextRoster = roster.map((p) => {
    if (p.id === incoming.id) return { ...p, sub: false };
    if (outgoing && p.id === outgoing.id) return { ...p, sub: true };
    return p;
  });
  return {
    roster: nextRoster,
    swappedOutIgn: outgoing?.ign,
    swappedInIgn: incoming.ign,
    role: incoming.role,
  };
}

export interface SimulateCareerLiveMapInput extends ComputeLiveMapProbInput {
  mapNumber: number;
  teamATag: string;
  teamBTag: string;
  seedKey: string;
}

export interface SimulateCareerLiveMapResult {
  mapNumber: number;
  winnerSide: "A" | "B";
  durationMin: number;
  killsA: number;
  killsB: number;
  breakdown: LiveMapProbBreakdown;
  fatigueAfterUser: number;
  opponentTactic: TacticalCall;
  highlights: string[];
  mvpIgn: string;
}

export function pickAiTacticForMap(
  mapNumber: number,
  seedKey: string,
  oppTrailing: boolean,
): TacticalCall {
  const rng = createSeededRng(hashSeed(`ai-tactic:${seedKey}:${mapNumber}`));
  const pool: TacticalCall[] = oppTrailing
    ? ["early", "star", "mental", "scaling"]
    : ["neutral", "scaling", "early", "star"];
  return pool[rng.int(0, pool.length - 1)];
}

export function simulateCareerLiveMap(
  input: SimulateCareerLiveMapInput,
): SimulateCareerLiveMapResult {
  const rng = createSeededRng(hashSeed(`live-map:${input.seedKey}:${input.mapNumber}`));
  const breakdown = computeLiveMapWinProb(input);
  const aWins = rng.next() < breakdown.finalProbA;
  const winnerSide: "A" | "B" = aWins ? "A" : "B";
  const winnerTag = aWins ? input.teamATag : input.teamBTag;
  const winnerRoster = aWins ? input.rosterA : input.rosterB;

  const durationMin =
    input.tacticA === "early" || input.tacticB === "early"
      ? rng.int(24, 32)
      : input.tacticA === "scaling" || input.tacticB === "scaling"
        ? rng.int(33, 43)
        : rng.int(27, 37);

  const winKills = rng.int(14, 24);
  const loseKills = Math.max(4, winKills - rng.int(4, 11));
  const killsA = aWins ? winKills : loseKills;
  const killsB = aWins ? loseKills : winKills;

  const starters = winnerRoster.filter((p) => !p.sub);
  const mvpPool = starters.length > 0 ? starters : winnerRoster;
  const mvpIgn =
    mvpPool.length > 0
      ? mvpPool[rng.int(0, mvpPool.length - 1)].ign
      : `${winnerTag} Carry`;

  // Calcula novo desgaste mental do usuário
  const userTactic = input.userIsSideA ? input.tacticA : input.tacticB;
  const baseFatigueCost = TACTICAL_CALL_META[userTactic].fatigueCost;
  const decisionCost = MID_MAP_DECISION_META[input.midDecisionUser ?? "none"].fatigueDelta;
  const rawDelta = baseFatigueCost + decisionCost;
  const mitigatedDelta =
    rawDelta > 0
      ? Math.round(rawDelta * (1 - input.staffCapabilities.fatigueResistance))
      : rawDelta;
  const fatigueAfterUser = clamp(input.mentalFatigueUser + mitigatedDelta, 0, 100);

  const highlights: string[] = [
    `Draft Mapa ${input.mapNumber}: ${input.teamATag} (${TACTICAL_CALL_META[input.tacticA].label}) vs ${input.teamBTag} (${TACTICAL_CALL_META[input.tacticB].label}) · Prob. ${input.teamATag} ${(breakdown.finalProbA * 100).toFixed(0)}%.`,
  ];

  if (input.midDecisionUser && input.midDecisionUser !== "none") {
    highlights.push(
      `Chamada aos ${Math.round(durationMin * 0.6)}min: ${MID_MAP_DECISION_META[input.midDecisionUser].label} (fadiga ${mitigatedDelta >= 0 ? "+" : ""}${mitigatedDelta}).`,
    );
  }

  highlights.push(
    `Fim do Mapa ${input.mapNumber} (${durationMin}min): ${winnerTag} vence (${killsA}–${killsB} abates) · Destaque: ${mvpIgn}.`,
  );

  return {
    mapNumber: input.mapNumber,
    winnerSide,
    durationMin,
    killsA,
    killsB,
    breakdown,
    fatigueAfterUser,
    opponentTactic: input.userIsSideA ? input.tacticB : input.tacticA,
    highlights,
    mvpIgn,
  };
}
