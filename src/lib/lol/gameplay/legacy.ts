export type DecisionCategory =
  | "board"
  | "press"
  | "squad"
  | "tactics"
  | "transfer"
  | "sponsor";

export interface CareerDecisionRecord {
  id: string;
  step: number;
  splitLabel: string;
  category: DecisionCategory;
  title: string;
  detail: string;
  /** Peso medido de 1 a 100 para identificar a decisão que mais pesou na temporada. */
  impactScore: number;
  outcomeSummary: string;
}

export interface LongTermGoal {
  id: string;
  title: string;
  description: string;
  targetSplits: number;
  splitsElapsed: number;
  metric: "titles" | "playoffs" | "reputation" | "intl_appearances";
  targetValue: number;
  currentValue: number;
  status: "active" | "completed" | "failed";
}

export interface CareerAchievement {
  id: string;
  title: string;
  description: string;
  tier: "bronze" | "silver" | "gold" | "legendary";
  unlocked: boolean;
  unlockedAtSplit?: string;
}

export interface HallOfFamePlayerEntry {
  playerId: string;
  ign: string;
  role: string;
  teamName: string;
  titles: number;
  mvps: number;
  peakOvr: number;
  inductedAtSplit: string;
}

export interface SeasonRecap {
  id: string;
  splitLabel: string;
  teamName: string;
  league: string;
  finalRank: number;
  wins: number;
  losses: number;
  wonLeague: boolean;
  qualifiedIntl: boolean;
  cashDeltaK: number;
  reputationEnd: number;
  mostImpactfulDecision: CareerDecisionRecord | null;
  keyMoments: string[];
  grade: "S" | "A" | "B" | "C" | "D" | "F";
}

export interface LegacyState {
  longTermGoals: LongTermGoal[];
  achievements: CareerAchievement[];
  managerHallOfFameScore: number;
  playerHallOfFame: HallOfFamePlayerEntry[];
  seasonRecaps: SeasonRecap[];
  decisionLog: CareerDecisionRecord[];
  latestUnreadRecapId: string | null;
}

export function createInitialLegacyState(params?: {
  existingTitles?: number;
  existingPlayoffs?: number;
  existingReputation?: number;
  existingIntlTitles?: number;
}): LegacyState {
  const titles = params?.existingTitles ?? 0;
  const playoffs = params?.existingPlayoffs ?? 0;
  const rep = params?.existingReputation ?? 45;
  const intlTitles = params?.existingIntlTitles ?? 0;

  const longTermGoals: LongTermGoal[] = [
    {
      id: "ltg_playoffs_2",
      title: "Consistência de Playoffs",
      description: "Classificar sua equipe aos Playoffs 2 vezes dentro de 3 splits.",
      targetSplits: 3,
      splitsElapsed: 0,
      metric: "playoffs",
      targetValue: 2,
      currentValue: playoffs,
      status: playoffs >= 2 ? "completed" : "active",
    },
    {
      id: "ltg_title_1",
      title: "Erguer a Taça Regional",
      description: "Conquistar pelo menos 1 título de liga em até 4 splits.",
      targetSplits: 4,
      splitsElapsed: 0,
      metric: "titles",
      targetValue: 1,
      currentValue: titles,
      status: titles >= 1 ? "completed" : "active",
    },
    {
      id: "ltg_rep_75",
      title: "Nome de Peso Global",
      description: "Alcançar 75 de reputação como manager em até 4 splits.",
      targetSplits: 4,
      splitsElapsed: 0,
      metric: "reputation",
      targetValue: 75,
      currentValue: rep,
      status: rep >= 75 ? "completed" : "active",
    },
  ];

  const achievements: CareerAchievement[] = [
    {
      id: "ach_first_playoff",
      title: "Presença no Mata-Mata",
      description: "Chegue aos Playoffs pela primeira vez na carreira.",
      tier: "bronze",
      unlocked: playoffs >= 1,
    },
    {
      id: "ach_first_title",
      title: "Primeiro Troféu",
      description: "Conquiste um campeonato regional como manager.",
      tier: "silver",
      unlocked: titles >= 1,
    },
    {
      id: "ach_dynasty_3",
      title: "Era de Dinastia",
      description: "Acumule 3 títulos na carreira.",
      tier: "gold",
      unlocked: titles >= 3,
    },
    {
      id: "ach_world_stage",
      title: "Palco Mundial",
      description: "Classifique seu clube para um torneio internacional (MSI ou Worlds).",
      tier: "silver",
      unlocked: intlTitles >= 1,
    },
    {
      id: "ach_intl_champion",
      title: "Lenda Internacional",
      description: "Conquiste um título do MSI ou do Worlds.",
      tier: "legendary",
      unlocked: intlTitles >= 1,
    },
    {
      id: "ach_locker_master",
      title: "Mestre do Vestiário",
      description: "Resolva 3 episódios de vestiário ao longo da carreira.",
      tier: "bronze",
      unlocked: false,
    },
    {
      id: "ach_press_master",
      title: "Dono do Microfone",
      description: "Responda pelo menos 5 perguntas em coletivas de imprensa.",
      tier: "bronze",
      unlocked: false,
    },
    {
      id: "ach_rep_85",
      title: "Hall da Fama Executivo",
      description: "Atinja 85+ de reputação como manager.",
      tier: "gold",
      unlocked: rep >= 85,
    },
  ];

  const baseScore = titles * 250 + intlTitles * 500 + playoffs * 75 + rep * 4;

  return {
    longTermGoals,
    achievements,
    managerHallOfFameScore: baseScore,
    playerHallOfFame: [],
    seasonRecaps: [],
    decisionLog: [],
    latestUnreadRecapId: null,
  };
}

export function recordCareerDecision(
  legacy: LegacyState,
  decision: CareerDecisionRecord,
): LegacyState {
  return {
    ...legacy,
    decisionLog: [decision, ...legacy.decisionLog].slice(0, 80),
  };
}

export interface BuildSeasonRecapInput {
  legacy: LegacyState;
  splitLabel: string;
  teamName: string;
  league: string;
  finalRank: number;
  wins: number;
  losses: number;
  wonLeague: boolean;
  wonIntl: boolean;
  qualifiedIntl: boolean;
  cashDeltaK: number;
  reputationEnd: number;
  totalTitles: number;
  totalIntlTitles: number;
  totalPlayoffs: number;
  resolvedSquadEventsCount: number;
  pressMemoryCount: number;
  roster: Array<{
    id: string;
    ign: string;
    role: string;
    overall: number;
    mvps: number;
  }>;
  enabled: boolean;
}

export function buildEndOfSeasonRecapAndUpdateLegacy(
  input: BuildSeasonRecapInput,
): LegacyState {
  if (!input.enabled) return input.legacy;

  const splitDecisions = input.legacy.decisionLog.filter(
    (d) => d.splitLabel === input.splitLabel,
  );
  const mostImpactfulDecision =
    splitDecisions.length > 0
      ? splitDecisions.slice().sort((a, b) => b.impactScore - a.impactScore)[0]
      : null;

  const grade: SeasonRecap["grade"] = input.wonIntl
    ? "S"
    : input.wonLeague
      ? "S"
      : input.finalRank <= 2
        ? "A"
        : input.finalRank <= 4
          ? "B"
          : input.finalRank <= 6
            ? "C"
            : input.finalRank <= 9
              ? "D"
              : "F";

  const keyMoments: string[] = [
    `Campanha na ${input.league}: ${input.wins}V–${input.losses}D (posição final #${input.finalRank}).`,
  ];
  if (input.wonLeague) {
    keyMoments.push(`🏆 Título da ${input.league} conquistado pela ${input.teamName}!`);
  }
  if (input.qualifiedIntl) {
    keyMoments.push(`🌎 Classificação assegurada para o palco internacional.`);
  }
  if (mostImpactfulDecision) {
    keyMoments.push(
      `Decisão de maior peso (${mostImpactfulDecision.impactScore}/100): ${mostImpactfulDecision.title} — ${mostImpactfulDecision.outcomeSummary}`,
    );
  } else {
    keyMoments.push(
      `Saldo financeiro do split: ${input.cashDeltaK >= 0 ? "+" : ""}$${Math.round(input.cashDeltaK)}k · Reputação final: ${input.reputationEnd}/100.`,
    );
  }

  const recapId = `recap_${input.splitLabel.replace(/\s+/g, "_")}_${input.legacy.seasonRecaps.length + 1}`;
  const recap: SeasonRecap = {
    id: recapId,
    splitLabel: input.splitLabel,
    teamName: input.teamName,
    league: input.league,
    finalRank: input.finalRank,
    wins: input.wins,
    losses: input.losses,
    wonLeague: input.wonLeague,
    qualifiedIntl: input.qualifiedIntl,
    cashDeltaK: Math.round(input.cashDeltaK),
    reputationEnd: input.reputationEnd,
    mostImpactfulDecision,
    keyMoments,
    grade,
  };

  // Atualiza metas de longo prazo
  const nextGoals: LongTermGoal[] = input.legacy.longTermGoals.map((g) => {
    if (g.status !== "active") return g;
    const elapsed = g.splitsElapsed + 1;
    const currentValue =
      g.metric === "titles"
        ? input.totalTitles
        : g.metric === "playoffs"
          ? input.totalPlayoffs
          : g.metric === "reputation"
            ? input.reputationEnd
            : g.currentValue + (input.qualifiedIntl ? 1 : 0);
    const completed = currentValue >= g.targetValue;
    const failed = !completed && elapsed >= g.targetSplits;
    return {
      ...g,
      splitsElapsed: elapsed,
      currentValue,
      status: completed ? "completed" : failed ? "failed" : "active",
    };
  });

  // Atualiza conquistas
  const checks: Record<string, boolean> = {
    ach_first_playoff: input.totalPlayoffs >= 1 || input.finalRank <= 4,
    ach_first_title: input.totalTitles >= 1 || input.wonLeague,
    ach_dynasty_3: input.totalTitles >= 3,
    ach_world_stage: input.qualifiedIntl,
    ach_intl_champion: input.totalIntlTitles >= 1 || input.wonIntl,
    ach_locker_master: input.resolvedSquadEventsCount >= 3,
    ach_press_master: input.pressMemoryCount >= 5,
    ach_rep_85: input.reputationEnd >= 85,
  };
  const nextAchievements: CareerAchievement[] = input.legacy.achievements.map((a) => {
    if (a.unlocked) return a;
    if (checks[a.id]) {
      return { ...a, unlocked: true, unlockedAtSplit: input.splitLabel };
    }
    return a;
  });

  // Atualiza Hall da Fama de jogadores do clube (destaques com >= 2 MVPs ou campeões com OVR >= 78)
  const hofMap = new Map(
    input.legacy.playerHallOfFame.map((e) => [e.playerId, { ...e }]),
  );
  for (const p of input.roster) {
    if ((input.wonLeague && p.overall >= 76) || p.mvps >= 2 || p.overall >= 85) {
      const existing = hofMap.get(p.id);
      if (existing) {
        existing.titles += input.wonLeague ? 1 : 0;
        existing.mvps += p.mvps;
        existing.peakOvr = Math.max(existing.peakOvr, p.overall);
        existing.teamName = input.teamName;
      } else {
        hofMap.set(p.id, {
          playerId: p.id,
          ign: p.ign,
          role: p.role,
          teamName: input.teamName,
          titles: input.wonLeague ? 1 : 0,
          mvps: p.mvps,
          peakOvr: p.overall,
          inductedAtSplit: input.splitLabel,
        });
      }
    }
  }
  const nextPlayerHof = Array.from(hofMap.values())
    .sort((a, b) => b.titles * 3 + b.mvps - (a.titles * 3 + a.mvps) || b.peakOvr - a.peakOvr)
    .slice(0, 20);

  const unlockedCount = nextAchievements.filter((a) => a.unlocked).length;
  const managerHallOfFameScore =
    input.totalTitles * 250 +
    input.totalIntlTitles * 500 +
    input.totalPlayoffs * 75 +
    input.reputationEnd * 5 +
    unlockedCount * 60;

  return {
    ...input.legacy,
    longTermGoals: nextGoals,
    achievements: nextAchievements,
    managerHallOfFameScore,
    playerHallOfFame: nextPlayerHof,
    seasonRecaps: [recap, ...input.legacy.seasonRecaps].slice(0, 20),
    latestUnreadRecapId: recapId,
  };
}
