import { createSeededRng, hashSeed } from "../negotiation-engine/rng";

export type BoardObjectiveType =
  | "regional"
  | "international"
  | "profit"
  | "youth_development"
  | "playstyle";

export type BoardObjectiveStatus = "active" | "met" | "failed";

export interface BoardObjective {
  id: string;
  type: BoardObjectiveType;
  label: string;
  detail: string;
  /** Valor alvo numérico (ex.: posição máxima <= 4, lucro >= 250k, jovens <=21 titulares >= 2). */
  targetValue: number;
  currentValue: number;
  /** Peso de pressão na avaliação do split (1 = secundário, 2 = principal, 3 = prioritário). */
  weight: 1 | 2 | 3;
  status: BoardObjectiveStatus;
}

export type BoardPressureStatus =
  | "secure"
  | "stable"
  | "warning"
  | "ultimatum"
  | "fired";

export interface BoardUltimatum {
  issuedAtStep: number;
  splitLabel: string;
  requiredWins: number;
  matchesRemaining: number;
  winsSoFar: number;
  description: string;
}

export interface ClubJobOffer {
  id: string;
  teamId: string;
  teamName: string;
  teamTag: string;
  league: "LCK" | "LPL" | "LEC" | "LCS" | "CBLOL" | "LCP";
  teamOvr: number;
  leaguePrestige: number;
  startingCashK: number;
  boardExpectation: string;
  pitch: string;
  minReputation: number;
}

export interface BoardPressureEntry {
  step: number;
  pressure: number;
  delta: number;
  reason: string;
}

export interface BoardState {
  /** 0 (total respaldo) a 100 (demissão imediata). */
  pressure: number;
  status: BoardPressureStatus;
  objectives: BoardObjective[];
  ultimatum: BoardUltimatum | null;
  fired: boolean;
  firedReason?: string;
  jobOffers: ClubJobOffer[];
  lastEvaluationSummary?: string;
  splitStartCashK: number;
  splitWins: number;
  splitLosses: number;
  pressureHistory: BoardPressureEntry[];
}

export const BOARD_THRESHOLDS = {
  stable: 35,
  warning: 55,
  ultimatum: 75,
  fired: 92,
} as const;

export function statusForPressure(
  pressure: number,
  hasUltimatum: boolean,
  fired: boolean,
): BoardPressureStatus {
  if (fired || pressure >= BOARD_THRESHOLDS.fired) return "fired";
  if (hasUltimatum || pressure >= BOARD_THRESHOLDS.ultimatum) return "ultimatum";
  if (pressure >= BOARD_THRESHOLDS.warning) return "warning";
  if (pressure >= BOARD_THRESHOLDS.stable) return "stable";
  return "secure";
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(v)));
}

export interface CreateBoardObjectivesInput {
  teamOvr: number;
  leagueSize: number;
  leagueName: string;
  leaguePrestige: number;
  managerStyle: "tactical" | "scout" | "tycoon" | "locker_room";
  splitStartCashK: number;
  youthStartersCount: number;
  /** Multiplicador de exigência (ex.: 0.8 no Fácil, 1.0 Normal, 1.2 Difícil, 1.35 Lendário). */
  strictnessMultiplier?: number;
  seedKey: string;
}

export function createInitialBoardObjectives(
  input: CreateBoardObjectivesInput,
): BoardObjective[] {
  const rng = createSeededRng(hashSeed(`board-obj:${input.seedKey}`));
  const strict = input.strictnessMultiplier ?? 1;
  const maxRank = Math.max(4, input.leagueSize);

  // 1. Meta Regional (sempre prioritária, ajustada pela força do elenco e dificuldade)
  let targetRank: number;
  if (input.teamOvr >= 82) targetRank = strict >= 1.2 ? 1 : 2;
  else if (input.teamOvr >= 76) targetRank = strict >= 1.2 ? 2 : 4;
  else if (input.teamOvr >= 71) targetRank = strict >= 1.2 ? 4 : Math.min(6, maxRank - 2);
  else targetRank = strict >= 1.2 ? Math.min(6, maxRank - 2) : Math.min(8, maxRank - 1);

  const regionalObj: BoardObjective = {
    id: `obj_reg_${Math.abs(hashSeed(`${input.seedKey}:reg`)) % 99999}`,
    type: "regional",
    label: targetRank <= 2 ? `Chegar ao Top ${targetRank} da ${input.leagueName}` : `Terminar no Top ${targetRank} da ${input.leagueName}`,
    detail:
      targetRank <= 2
        ? "A diretoria cobra briga direta pelo título e vaga garantida na decisão."
        : `Manter campanha competitiva dentro das ${targetRank} melhores posições na fase regular.`,
    targetValue: targetRank,
    currentValue: Math.ceil(maxRank / 2),
    weight: 3,
    status: "active",
  };

  // 2. Meta Financeira / Lucro ou Internacional (se clube forte)
  const wantIntl = input.teamOvr >= 80 && rng.chance(0.55);
  const secondObj: BoardObjective = wantIntl
    ? {
        id: `obj_intl_${Math.abs(hashSeed(`${input.seedKey}:intl`)) % 99999}`,
        type: "international",
        label: "Garantir classificação internacional",
        detail: "Alcançar vaga no MSI ou Worlds e reforçar a marca global do clube.",
        targetValue: 1,
        currentValue: 0,
        weight: 2,
        status: "active",
      }
    : {
        id: `obj_prof_${Math.abs(hashSeed(`${input.seedKey}:prof`)) % 99999}`,
        type: "profit",
        label: "Fechar o split com saúde financeira",
        detail:
          input.managerStyle === "tycoon"
            ? "Ampliar o caixa em pelo menos +$250k ou manter superávit operacional."
            : "Evitar prejuízo severo: terminar o split com pelo menos 85% do caixa inicial (ou caixa positivo).",
        targetValue: Math.round(
          input.managerStyle === "tycoon" ? 250 * strict : Math.max(0, 100 * strict),
        ),
        currentValue: 0,
        weight: 2,
        status: "active",
      };

  // 3. Meta de Identidade: Formar Jovens ou Estilo de Jogo (sinergia/agressividade)
  const preferYouth = input.managerStyle === "scout" || rng.chance(0.5);
  const thirdObj: BoardObjective = preferYouth
    ? {
        id: `obj_youth_${Math.abs(hashSeed(`${input.seedKey}:youth`)) % 99999}`,
        type: "youth_development",
        label: "Dar rodagem a jovens talentos (≤ 21 anos)",
        detail: "Manter pelo menos 2 titulares com 21 anos ou menos para valorizar a base do clube.",
        targetValue: strict >= 1.25 ? 2 : Math.max(1, Math.min(2, input.youthStartersCount + 1)),
        currentValue: input.youthStartersCount,
        weight: 1,
        status: "active",
      }
    : {
        id: `obj_style_${Math.abs(hashSeed(`${input.seedKey}:style`)) % 99999}`,
        type: "playstyle",
        label: "Impor identidade tática e aprovação da torcida",
        detail: "Alcançar pelo menos 60% de aprovação da torcida com elenco coeso e competitivo.",
        targetValue: Math.round(58 + 6 * (strict - 1)),
        currentValue: 50,
        weight: 1,
        status: "active",
      };

  return [regionalObj, secondObj, thirdObj];
}

export function createInitialBoardState(
  input: CreateBoardObjectivesInput,
): BoardState {
  const objectives = createInitialBoardObjectives(input);
  return {
    pressure: 24,
    status: "secure",
    objectives,
    ultimatum: null,
    fired: false,
    jobOffers: [],
    splitStartCashK: input.splitStartCashK,
    splitWins: 0,
    splitLosses: 0,
    pressureHistory: [
      {
        step: 1,
        pressure: 24,
        delta: 0,
        reason: "Início de gestão: diretoria confiante no plano apresentado.",
      },
    ],
  };
}

export interface RoundBoardUpdateInput {
  board: BoardState;
  step: number;
  splitLabel: string;
  wonMatch: boolean | null;
  currentRank: number;
  leagueSize: number;
  cashK: number;
  fanApproval: number;
  youthStartersCount: number;
  qualifiedInternational?: boolean;
  /** Se false, congela pressão e impede demissão (feature flag desligada ou modo Sandbox). */
  enabled: boolean;
  /** Multiplicador de severidade (ex.: 0.75 Fácil, 1.0 Normal, 1.25 Difícil, 1.45 Lendário). */
  pressureMultiplier?: number;
}

export interface RoundBoardUpdateResult {
  board: BoardState;
  headlineEvent?: {
    headline: string;
    detail: string;
    impactTags: string[];
  };
  justFired: boolean;
  justIssuedWarning: boolean;
  justIssuedUltimatum: boolean;
}

export function evaluateRoundBoardPressure(
  input: RoundBoardUpdateInput,
): RoundBoardUpdateResult {
  const { board, step, splitLabel } = input;
  if (!input.enabled) {
    return {
      board: {
        ...board,
        status: statusForPressure(board.pressure, false, false),
        ultimatum: null,
        fired: false,
      },
      justFired: false,
      justIssuedWarning: false,
      justIssuedUltimatum: false,
    };
  }

  if (board.fired) {
    return {
      board,
      justFired: false,
      justIssuedWarning: false,
      justIssuedUltimatum: false,
    };
  }

  const mult = input.pressureMultiplier ?? 1;
  const regObj = board.objectives.find((o) => o.type === "regional");
  const expectedRank = regObj?.targetValue ?? Math.ceil(input.leagueSize / 2);

  let delta = 0;
  const reasons: string[] = [];

  let splitWins = board.splitWins;
  let splitLosses = board.splitLosses;

  if (input.wonMatch === true) {
    splitWins += 1;
    const relief = Math.max(2, Math.round(4 / Math.max(0.75, mult)));
    delta -= relief;
    reasons.push("vitória na rodada");
  } else if (input.wonMatch === false) {
    splitLosses += 1;
    const hit = Math.round(6 * mult);
    delta += hit;
    reasons.push("derrota na rodada");
  }

  // Posição vs expectativa regional (após pelo menos 3 jogos)
  const gamesPlayed = splitWins + splitLosses;
  if (gamesPlayed >= 3) {
    const rankGap = input.currentRank - expectedRank;
    if (rankGap >= 4) {
      delta += Math.round(5 * mult);
      reasons.push(`campanha muito abaixo da meta (#${input.currentRank} vs Top ${expectedRank})`);
    } else if (rankGap >= 2) {
      delta += Math.round(2 * mult);
      reasons.push(`fora da zona da meta (#${input.currentRank})`);
    } else if (rankGap <= -2) {
      delta -= 2;
      reasons.push("acima da meta na tabela");
    }
  }

  // Caixa negativo e torcida baixa aumentam pressão
  if (input.cashK < 0) {
    delta += Math.round(4 * mult);
    reasons.push("caixa no vermelho");
  }
  if (input.fanApproval < 38) {
    delta += Math.round(3 * mult);
    reasons.push(`torcida insatisfeita (${input.fanApproval}%)`);
  } else if (input.fanApproval >= 75) {
    delta -= 1;
  }

  let nextPressure = clamp(board.pressure + delta, 0, 100);
  let nextUltimatum = board.ultimatum ? { ...board.ultimatum } : null;
  let fired = false;
  let firedReason: string | undefined;
  let justIssuedWarning = false;
  let justIssuedUltimatum = false;
  let headlineEvent: RoundBoardUpdateResult["headlineEvent"];

  // Progresso de ultimato ativo
  if (nextUltimatum && input.wonMatch !== null) {
    if (input.wonMatch) nextUltimatum.winsSoFar += 1;
    nextUltimatum.matchesRemaining = Math.max(0, nextUltimatum.matchesRemaining - 1);

    if (nextUltimatum.winsSoFar >= nextUltimatum.requiredWins) {
      // Cumpriu o ultimato! Respira aliviado.
      nextUltimatum = null;
      nextPressure = clamp(nextPressure - 18, 25, 68);
      headlineEvent = {
        headline: "Diretoria suspende ultimato após reação em campo",
        detail: `O elenco respondeu sob pressão e manteve o projeto vivo no ${splitLabel}.`,
        impactTags: ["Pressão -18", "Ultimato Cumprido"],
      };
    } else if (
      nextUltimatum.matchesRemaining === 0 ||
      nextUltimatum.winsSoFar + nextUltimatum.matchesRemaining < nextUltimatum.requiredWins
    ) {
      fired = true;
      nextPressure = 100;
      firedReason = `Falha no ultimato da diretoria (${nextUltimatum.winsSoFar}/${nextUltimatum.requiredWins} vitórias exigidas) com a equipe em #${input.currentRank}.`;
    }
  }

  // Escalonamento natural se não demitido ainda
  const prevStatus = board.status;
  if (!fired && nextPressure >= BOARD_THRESHOLDS.fired) {
    fired = true;
    firedReason = `Pressão insustentável (${nextPressure}/100) após sequência negativa (${splitWins}V-${splitLosses}D, #${input.currentRank}) e desgaste com a torcida (${input.fanApproval}%).`;
  } else if (!fired && !nextUltimatum && nextPressure >= BOARD_THRESHOLDS.ultimatum) {
    justIssuedUltimatum = true;
    nextUltimatum = {
      issuedAtStep: step,
      splitLabel,
      requiredWins: 2,
      matchesRemaining: 3,
      winsSoFar: 0,
      description: "Vença pelo menos 2 das próximas 3 partidas ou será demitido do cargo.",
    };
    headlineEvent = {
      headline: "ULTIMATO DA DIRETORIA: Cargo em risco imediato!",
      detail: `Com pressão em ${nextPressure}/100 e o clube em #${input.currentRank}, a diretoria deu um prazo final: ${nextUltimatum.description}`,
      impactTags: [`Pressão ${nextPressure}/100`, "Ultimato: 2V em 3 jogos"],
    };
  } else if (
    !fired &&
    prevStatus !== "warning" &&
    prevStatus !== "ultimatum" &&
    nextPressure >= BOARD_THRESHOLDS.warning
  ) {
    justIssuedWarning = true;
    headlineEvent = {
      headline: "Aviso formal da diretoria sobre o desempenho do clube",
      detail: `Os conselheiros cobraram reação imediata (${reasons.slice(0, 2).join(", ") || "resultados abaixo do esperado"}).`,
      impactTags: [`Pressão ${nextPressure}/100`, "Aviso Formal"],
    };
  }

  // Atualiza progresso parcial das metas
  const updatedObjectives = board.objectives.map((obj) => {
    if (obj.type === "regional") {
      return { ...obj, currentValue: input.currentRank };
    }
    if (obj.type === "international") {
      return { ...obj, currentValue: input.qualifiedInternational ? 1 : 0 };
    }
    if (obj.type === "profit") {
      const cashDelta = input.cashK - board.splitStartCashK;
      return { ...obj, currentValue: Math.round(cashDelta) };
    }
    if (obj.type === "youth_development") {
      return { ...obj, currentValue: input.youthStartersCount };
    }
    if (obj.type === "playstyle") {
      return { ...obj, currentValue: Math.round(input.fanApproval) };
    }
    return obj;
  });

  const nextStatus = statusForPressure(nextPressure, Boolean(nextUltimatum), fired);
  const nextHistory: BoardPressureEntry[] = [
    ...board.pressureHistory.slice(-29),
    {
      step,
      pressure: nextPressure,
      delta,
      reason: reasons.length > 0 ? reasons.join(" · ") : "Rodada estável",
    },
  ];

  if (fired && !headlineEvent) {
    headlineEvent = {
      headline: "DEMISSÃO OFICIAL: Diretoria encerra seu ciclo no clube",
      detail: firedReason ?? "Os resultados ficaram muito abaixo das metas definidas pela diretoria.",
      impactTags: ["Demitido", "Novas Propostas Abertas"],
    };
  }

  return {
    board: {
      ...board,
      pressure: nextPressure,
      status: nextStatus,
      objectives: updatedObjectives,
      ultimatum: fired ? null : nextUltimatum,
      fired,
      firedReason,
      splitWins,
      splitLosses,
      lastEvaluationSummary: fired
        ? firedReason
        : `Pressão ${nextPressure}/100 (${reasons.join(", ") || "estável"})`,
      pressureHistory: nextHistory,
    },
    headlineEvent,
    justFired: fired,
    justIssuedWarning,
    justIssuedUltimatum,
  };
}

export interface EndOfSplitBoardInput {
  board: BoardState;
  step: number;
  splitLabel: string;
  finalRank: number;
  wonLeague: boolean;
  qualifiedInternational: boolean;
  cashK: number;
  fanApproval: number;
  youthStartersCount: number;
  enabled: boolean;
  pressureMultiplier?: number;
}

export interface EndOfSplitBoardResult {
  board: BoardState;
  reputationDelta: number;
  metCount: number;
  failedCount: number;
  justFired: boolean;
  summary: string;
}

export function evaluateEndOfSplitBoard(
  input: EndOfSplitBoardInput,
): EndOfSplitBoardResult {
  const { board } = input;
  if (!input.enabled) {
    return {
      board,
      reputationDelta: 0,
      metCount: 0,
      failedCount: 0,
      justFired: false,
      summary: "Avaliação da diretoria desativada (chave boardPressure desligada).",
    };
  }

  const mult = input.pressureMultiplier ?? 1;
  let pressureDelta = 0;
  let reputationDelta = 0;
  let metCount = 0;
  let failedCount = 0;

  const evaluatedObjectives: BoardObjective[] = board.objectives.map((obj) => {
    let met = false;
    let currentValue = obj.currentValue;
    if (obj.type === "regional") {
      currentValue = input.finalRank;
      met = input.finalRank <= obj.targetValue;
    } else if (obj.type === "international") {
      currentValue = input.qualifiedInternational ? 1 : 0;
      met = input.qualifiedInternational;
    } else if (obj.type === "profit") {
      const cashDelta = input.cashK - board.splitStartCashK;
      currentValue = Math.round(cashDelta);
      met = input.cashK >= 0 && (cashDelta >= obj.targetValue || input.cashK >= board.splitStartCashK * 0.85);
    } else if (obj.type === "youth_development") {
      currentValue = input.youthStartersCount;
      met = input.youthStartersCount >= obj.targetValue;
    } else if (obj.type === "playstyle") {
      currentValue = Math.round(input.fanApproval);
      met = input.fanApproval >= obj.targetValue;
    }

    if (met) {
      metCount++;
      pressureDelta -= obj.weight * 7;
      reputationDelta += obj.weight * 2;
    } else {
      failedCount++;
      pressureDelta += Math.round(obj.weight * 10 * mult);
      reputationDelta -= obj.weight * 2;
    }

    return {
      ...obj,
      currentValue,
      status: met ? "met" : "failed",
    };
  });

  if (input.wonLeague) {
    pressureDelta -= 25;
    reputationDelta += 6;
  }

  const nextPressure = clamp(board.pressure + pressureDelta, 5, 100);
  const regionalFailed = evaluatedObjectives.some(
    (o) => o.type === "regional" && o.status === "failed",
  );
  const firedNow =
    board.fired ||
    nextPressure >= BOARD_THRESHOLDS.fired ||
    (regionalFailed && failedCount >= 2 && nextPressure >= 82);

  const firedReason = firedNow
    ? board.firedReason ??
      `Balanço de fim de split reprovado: ${failedCount} de ${evaluatedObjectives.length} metas falharam (posição final #${input.finalRank}, pressão ${nextPressure}/100).`
    : undefined;

  const summary = firedNow
    ? firedReason!
    : `Balanço da diretoria (${input.splitLabel}): ${metCount}/${evaluatedObjectives.length} metas cumpridas · Pressão ${nextPressure}/100.`;

  return {
    board: {
      ...board,
      pressure: firedNow ? 100 : nextPressure,
      status: statusForPressure(firedNow ? 100 : nextPressure, Boolean(board.ultimatum), firedNow),
      objectives: evaluatedObjectives,
      ultimatum: firedNow ? null : board.ultimatum,
      fired: firedNow,
      firedReason,
      lastEvaluationSummary: summary,
      pressureHistory: [
        ...board.pressureHistory.slice(-29),
        {
          step: input.step,
          pressure: firedNow ? 100 : nextPressure,
          delta: pressureDelta,
          reason: summary,
        },
      ],
    },
    reputationDelta,
    metCount,
    failedCount,
    justFired: !board.fired && firedNow,
    summary,
  };
}

export interface JobOfferCandidateTeam {
  id: string;
  name: string;
  tag: string;
  league: "LCK" | "LPL" | "LEC" | "LCS" | "CBLOL" | "LCP";
  ovr: number;
  leaguePrestige: number;
  baseCashK: number;
}

export function generateClubJobOffers(params: {
  candidates: JobOfferCandidateTeam[];
  currentTeamId: string;
  managerReputation: number;
  wasFired: boolean;
  seedKey: string;
}): ClubJobOffer[] {
  const rng = createSeededRng(hashSeed(`job-offers:${params.seedKey}`));
  const rep = clamp(params.managerReputation, 15, 100);
  const pool = params.candidates.filter((c) => c.id !== params.currentTeamId);
  if (pool.length === 0) return [];

  // Reputação define o teto de OVR e prestígio das ofertas alcançáveis:
  // Rep 15-44 -> clubes em reconstrução (OVR até ~73, ligas menores/meio)
  // Rep 45-68 -> clubes intermediários / playoffs (OVR até ~80)
  // Rep 69-100 -> gigantes globais (LCK/LPL/LEC topo, OVR até 99)
  const maxAllowedOvr = Math.min(99, Math.round(58 + rep * 0.44));
  const minPreferredOvr = Math.max(55, Math.round(maxAllowedOvr - (params.wasFired ? 16 : 10)));

  const scored = pool.map((team) => {
    const withinCeiling = team.ovr <= maxAllowedOvr;
    const prestigeScore = team.ovr * 0.65 + team.leaguePrestige * 0.35;
    const idealScore = rep * 0.85 + (params.wasFired ? 4 : 14);
    const distance = Math.abs(prestigeScore - idealScore);
    const penalty = withinCeiling ? 0 : (team.ovr - maxAllowedOvr) * 6;
    const noise = rng.next() * 6;
    return {
      team,
      rankScore: 100 - distance - penalty + (team.ovr >= minPreferredOvr ? 8 : 0) + noise,
    };
  });

  scored.sort((a, b) => b.rankScore - a.rankScore);

  const picked: JobOfferCandidateTeam[] = [];
  const usedLeagues = new Set<string>();
  for (const item of scored) {
    if (picked.length >= 3) break;
    // Busca diversidade de ligas nas 3 ofertas quando possível
    if (picked.length < 2 && usedLeagues.has(item.team.league) && scored.length > 6) continue;
    picked.push(item.team);
    usedLeagues.add(item.team.league);
  }
  for (const item of scored) {
    if (picked.length >= 3) break;
    if (!picked.some((p) => p.id === item.team.id)) picked.push(item.team);
  }

  return picked.map((team, idx) => {
    const isStepUp = team.ovr >= 79 || team.leaguePrestige >= 85;
    const expectation = isStepUp
      ? `Brigar pelo Top 2 da ${team.league} e vaga internacional`
      : team.ovr >= 72
        ? `Classificar para os Playoffs da ${team.league}`
        : `Reestruturar o elenco e escapar da parte de baixo da ${team.league}`;
    const pitch = params.wasFired
      ? `Mesmo após a saída recente, a diretoria da ${team.name} acredita que sua experiência (Rep ${rep}) pode virar a chave do projeto.`
      : `Impressionada pela sua reputação (${rep}/100), a ${team.name} abriu as portas para você liderar o próximo ciclo na ${team.league}.`;
    return {
      id: `offer_${team.id}_${idx}_${Math.abs(hashSeed(`${params.seedKey}:${team.id}`)) % 9999}`,
      teamId: team.id,
      teamName: team.name,
      teamTag: team.tag,
      league: team.league,
      teamOvr: team.ovr,
      leaguePrestige: team.leaguePrestige,
      startingCashK: team.baseCashK,
      boardExpectation: expectation,
      pitch,
      minReputation: Math.max(15, Math.round(team.ovr * 0.72)),
    };
  });
}
