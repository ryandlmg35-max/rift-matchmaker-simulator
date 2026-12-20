export interface GameplayFeatureFlags {
  /** #1 Metas variadas da diretoria, pressão, aviso, ultimato, demissão e propostas de clubes */
  boardPressure: boolean;
  /** #2 Coletiva interativa com escolhas de tom e memória de declarações passadas */
  interactivePress: boolean;
  /** #3 Decisões táticas (TacticalCall, substituições, pausa, objetivos, staff) na partida ao vivo */
  liveTacticalDecisions: boolean;
  /** #4 Níveis de dificuldade (Fácil..Lendário) e modos (Padrão/Sandbox/Hardcore) */
  difficultyModes: boolean;
  /** #5 Banco de textos vivos com janela anti-repetição e arcos narrativos multi-split */
  livingNarratives: boolean;
  /** #6 Eventos de vestiário ligados a moral, cultura e promessas contratuais */
  squadLifeEvents: boolean;
  /** #7 Metas de carreira de longo prazo, conquistas, Hall da Fama e resumo de fim de temporada */
  legacyAndSeasonRecap: boolean;
  /** #8 Primeira experiência guiada (liga inicial pronta, tutorial curto e estados vazios úteis) */
  guidedOnboarding: boolean;
  /** #9 Calibração de equilíbrio validada por simulação Monte Carlo */
  calibratedBalance: boolean;
}

export type GameplayFeatureFlagKey = keyof GameplayFeatureFlags;

export const DEFAULT_GAMEPLAY_FLAGS: GameplayFeatureFlags = {
  boardPressure: true,
  interactivePress: true,
  liveTacticalDecisions: true,
  difficultyModes: true,
  livingNarratives: true,
  squadLifeEvents: true,
  legacyAndSeasonRecap: true,
  guidedOnboarding: true,
  calibratedBalance: true,
};

export const GAMEPLAY_FLAG_META: Record<
  GameplayFeatureFlagKey,
  { label: string; shortDesc: string }
> = {
  boardPressure: {
    label: "Pressão da Diretoria",
    shortDesc: "Metas variadas, aviso, ultimato, demissão e ofertas de outros clubes.",
  },
  interactivePress: {
    label: "Coletiva Interativa",
    shortDesc: "Respostas com escolha de tom, efeitos reais e memória da imprensa.",
  },
  liveTacticalDecisions: {
    label: "Táticas Ao Vivo",
    shortDesc: "Chamadas táticas por mapa, substituições, pausa e impacto da comissão técnica.",
  },
  difficultyModes: {
    label: "Dificuldade e Modos",
    shortDesc: "Modificadores numéricos de dificuldade e modos Padrão, Sandbox e Hardcore.",
  },
  livingNarratives: {
    label: "Textos Vivos & Arcos",
    shortDesc: "Manchetes contextuais sem repetição recente e histórias multi-split.",
  },
  squadLifeEvents: {
    label: "Vida do Elenco",
    shortDesc: "Eventos causais de vestiário ligados a moral, cultura e promessas.",
  },
  legacyAndSeasonRecap: {
    label: "Legado & Resumo",
    shortDesc: "Metas de longo prazo, conquistas, Hall da Fama e resumo de fim de temporada.",
  },
  guidedOnboarding: {
    label: "Início Guiado",
    shortDesc: "Liga pronta no primeiro acesso, tutorial curto e dicas de regras.",
  },
  calibratedBalance: {
    label: "Equilíbrio Calibrado",
    shortDesc: "Pesos calibrados de mando, região major e pressão em finais de elite.",
  },
};

export const SIMULATOR_FLAGS_STORAGE_KEY = "lol-esports-sim:gameplay-flags:v1";

export function resolveGameplayFlags(
  partial?: Partial<GameplayFeatureFlags> | null,
): GameplayFeatureFlags {
  return {
    ...DEFAULT_GAMEPLAY_FLAGS,
    ...(partial ?? {}),
  };
}

export function isFeatureEnabled(
  flags: Partial<GameplayFeatureFlags> | undefined | null,
  key: GameplayFeatureFlagKey,
): boolean {
  if (!flags) return DEFAULT_GAMEPLAY_FLAGS[key];
  const v = flags[key];
  return typeof v === "boolean" ? v : DEFAULT_GAMEPLAY_FLAGS[key];
}

export function readSimulatorGameplayFlags(): GameplayFeatureFlags {
  if (typeof window === "undefined") return { ...DEFAULT_GAMEPLAY_FLAGS };
  try {
    const raw = window.localStorage.getItem(SIMULATOR_FLAGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_GAMEPLAY_FLAGS };
    return resolveGameplayFlags(JSON.parse(raw) as Partial<GameplayFeatureFlags>);
  } catch {
    return { ...DEFAULT_GAMEPLAY_FLAGS };
  }
}

export function writeSimulatorGameplayFlags(flags: GameplayFeatureFlags): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SIMULATOR_FLAGS_STORAGE_KEY, JSON.stringify(flags));
  } catch {
    /* ignore storage quota */
  }
}
