export type DifficultyLevel = "easy" | "normal" | "hard" | "legendary";
export type CareerGameMode = "standard" | "sandbox" | "hardcore";

export interface DifficultyModifiers {
  id: DifficultyLevel;
  label: string;
  description: string;
  /** Multiplicador de caixa inicial do usuário. */
  userCashMultiplier: number;
  /** Multiplicador de orçamento dos clubes rivais da IA. */
  rivalBudgetMultiplier: number;
  /** Multiplicador de exigência nas metas da diretoria. */
  boardStrictnessMultiplier: number;
  /** Multiplicador de velocidade de subida da pressão da diretoria. */
  boardPressureMultiplier: number;
  /** Agressividade da IA no mercado (volume de negócios e teto de propostas). */
  aiMarketAggression: number;
  /** Margem de erro competitiva (desloca probabilidade efetiva do usuário). */
  matchMarginShift: number;
  /** Multiplicador de receita de patrocinadores/rodada. */
  sponsorIncomeMultiplier: number;
}

export const DIFFICULTY_PRESETS: Record<DifficultyLevel, DifficultyModifiers> = {
  easy: {
    id: "easy",
    label: "Fácil",
    description:
      "Caixa inicial folgado (+35%), rivais menos agressivos no mercado e diretoria paciente.",
    userCashMultiplier: 1.35,
    rivalBudgetMultiplier: 0.78,
    boardStrictnessMultiplier: 0.75,
    boardPressureMultiplier: 0.72,
    aiMarketAggression: 0.65,
    matchMarginShift: 0.03,
    sponsorIncomeMultiplier: 1.2,
  },
  normal: {
    id: "normal",
    label: "Normal",
    description:
      "Economia fiel ao porte da liga, cobrança equilibrada da diretoria e mercado realista.",
    userCashMultiplier: 1.0,
    rivalBudgetMultiplier: 1.0,
    boardStrictnessMultiplier: 1.0,
    boardPressureMultiplier: 1.0,
    aiMarketAggression: 1.0,
    matchMarginShift: 0,
    sponsorIncomeMultiplier: 1.0,
  },
  hard: {
    id: "hard",
    label: "Difícil",
    description:
      "Orçamento mais curto (-20%), rivais mais ricos (+22%), IA agressiva e diretoria rigorosa.",
    userCashMultiplier: 0.8,
    rivalBudgetMultiplier: 1.22,
    boardStrictnessMultiplier: 1.2,
    boardPressureMultiplier: 1.25,
    aiMarketAggression: 1.35,
    matchMarginShift: -0.025,
    sponsorIncomeMultiplier: 0.9,
  },
  legendary: {
    id: "legendary",
    label: "Lendário",
    description:
      "Margem mínima de erro: caixa enxuto (-38%), rivais milionários (+45%) e tolerância baixíssima na diretoria.",
    userCashMultiplier: 0.62,
    rivalBudgetMultiplier: 1.45,
    boardStrictnessMultiplier: 1.4,
    boardPressureMultiplier: 1.5,
    aiMarketAggression: 1.65,
    matchMarginShift: -0.045,
    sponsorIncomeMultiplier: 0.8,
  },
};

export interface GameModeMeta {
  id: CareerGameMode;
  label: string;
  description: string;
  boardFiringAllowed: boolean;
  allowSoftRestart: boolean;
  sandboxCashK: number | null;
}

export const GAME_MODE_META: Record<CareerGameMode, GameModeMeta> = {
  standard: {
    id: "standard",
    label: "Padrão",
    description:
      "Experiência completa com finanças realistas, pressão da diretoria, demissão e propostas de novos clubes.",
    boardFiringAllowed: true,
    allowSoftRestart: true,
    sandboxCashK: null,
  },
  sandbox: {
    id: "sandbox",
    label: "Sandbox",
    description:
      "Sem pressão da diretoria, sem demissão e com caixa livre ($50M) para experimentar projetos sem risco.",
    boardFiringAllowed: false,
    allowSoftRestart: true,
    sandboxCashK: 50000,
  },
  hardcore: {
    id: "hardcore",
    label: "Hardcore",
    description:
      "Demissão ativa, orçamento -10% mais apertado e carreira de tentativa única (sem botão de reinício rápido).",
    boardFiringAllowed: true,
    allowSoftRestart: false,
    sandboxCashK: null,
  },
};

export const ALL_DIFFICULTIES: DifficultyLevel[] = ["easy", "normal", "hard", "legendary"];
export const ALL_GAME_MODES: CareerGameMode[] = ["standard", "sandbox", "hardcore"];

export interface ResolvedDifficultyContext {
  difficulty: DifficultyLevel;
  gameMode: CareerGameMode;
  modifiers: DifficultyModifiers;
  modeMeta: GameModeMeta;
  boardPressureEnabled: boolean;
}

export function resolveDifficultyContext(params: {
  difficulty?: DifficultyLevel;
  gameMode?: CareerGameMode;
  difficultyFeatureEnabled: boolean;
  boardPressureFeatureEnabled: boolean;
}): ResolvedDifficultyContext {
  const difficulty: DifficultyLevel = params.difficultyFeatureEnabled
    ? params.difficulty ?? "normal"
    : "normal";
  const gameMode: CareerGameMode = params.difficultyFeatureEnabled
    ? params.gameMode ?? "standard"
    : "standard";
  const modifiers = DIFFICULTY_PRESETS[difficulty];
  const modeMeta = GAME_MODE_META[gameMode];
  const boardPressureEnabled =
    params.boardPressureFeatureEnabled && modeMeta.boardFiringAllowed;

  return {
    difficulty,
    gameMode,
    modifiers,
    modeMeta,
    boardPressureEnabled,
  };
}

export function computeStartingCashK(params: {
  leagueBaseCashK: number;
  managerStyle: "tactical" | "scout" | "tycoon" | "locker_room";
  difficulty: DifficultyLevel;
  gameMode: CareerGameMode;
  difficultyFeatureEnabled: boolean;
}): number {
  const ctx = resolveDifficultyContext({
    difficulty: params.difficulty,
    gameMode: params.gameMode,
    difficultyFeatureEnabled: params.difficultyFeatureEnabled,
    boardPressureFeatureEnabled: true,
  });

  if (ctx.modeMeta.sandboxCashK !== null) {
    return ctx.modeMeta.sandboxCashK;
  }

  const styleMult = params.managerStyle === "tycoon" ? 1.35 : 1.0;
  const hardcoreMult = ctx.gameMode === "hardcore" ? 0.9 : 1.0;
  return Math.max(
    450,
    Math.round(params.leagueBaseCashK * styleMult * ctx.modifiers.userCashMultiplier * hardcoreMult),
  );
}
