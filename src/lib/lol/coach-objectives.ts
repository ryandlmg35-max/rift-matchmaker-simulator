import { ensureTeamCoach } from "./coaches";
import { getOfficialRegionRanking, inferTeamRegion, normalizeRegion } from "./international";
import { ensureRoster, pickStarters, rosterStrength } from "./players";
import type {
  CareerLedger,
  Championship,
  CoachStyleId,
  Phase,
  PlayerAttrs,
  Team,
} from "./types";

export type CoachObjectiveId =
  | "title_defense"
  | "title_contender"
  | "playoffs_push"
  | "mid_table_build"
  | "avoid_last"
  | "rescue_season";

export type CoachObjectiveStatus = "on_track" | "at_risk" | "behind" | "achieved";

export interface CoachObjectiveAttrFocus {
  attrs: Array<keyof PlayerAttrs>;
  drillChance: number;
  label: string;
}

export interface CoachObjectiveMetrics {
  ovrRank: number;
  totalTeams: number;
  ovrRankPct: number;
  ovr: number;
  gapToTop: number;
  gapToPlayoff: number;
  gapToBottom: number;
  currentRank: number;
  groupRank?: number;
  groupSize?: number;
  playoffCutoff: number;
  wins: number;
  losses: number;
  played: number;
  winRate: number;
  isDefendingChamp: boolean;
  isNewcomer: boolean;
  isConferenceNonPartner: boolean;
  isInternational: boolean;
  regionRank: number | null;
  totalRegions: number;
  avgAge: number;
}

export interface CoachObjectiveAssessment {
  id: CoachObjectiveId;
  emoji: string;
  label: string;
  shortLabel: string;
  status: CoachObjectiveStatus;
  statusLabel: string;
  reasoning: string;
  scrimStrategyLabel: string;
  focusAttrs: Array<keyof PlayerAttrs>;
  focusLabel: string;
  drillChance: number;
  metrics: CoachObjectiveMetrics;
}

const OBJECTIVE_META: Record<
  CoachObjectiveId,
  {
    emoji: string;
    label: string;
    shortLabel: string;
    scrimStrategyLabel: string;
    focus: CoachObjectiveAttrFocus;
    preferredStyles: CoachStyleId[];
  }
> = {
  title_defense: {
    emoji: "👑",
    label: "Defender o Título",
    shortLabel: "Título",
    scrimStrategyLabel: "Alvos de scrim: Top da liga e candidatos ao título",
    focus: {
      attrs: ["clutch", "adaptability", "gameIq"],
      drillChance: 0.42,
      label: "Clutch · Adaptação · Game IQ",
    },
    preferredStyles: ["clutch_motivator", "draft_genius", "macro_master"],
  },
  title_contender: {
    emoji: "🏆",
    label: "Brigar pelo Título & Internacional",
    shortLabel: "Contender",
    scrimStrategyLabel: "Alvos de scrim: Rivais diretos do pelotão de cima",
    focus: {
      attrs: ["gameIq", "mechanics", "clutch"],
      drillChance: 0.4,
      label: "Game IQ · Mecânica · Clutch",
    },
    preferredStyles: ["macro_master", "aggressive_tempo", "draft_genius"],
  },
  playoffs_push: {
    emoji: "🎯",
    label: "Classificar aos Playoffs",
    shortLabel: "Playoffs",
    scrimStrategyLabel: "Alvos de scrim: Times próximos na linha de corte",
    focus: {
      attrs: ["consistency", "gameIq", "mentality"],
      drillChance: 0.36,
      label: "Consistência · Game IQ · Mental",
    },
    preferredStyles: ["macro_master", "draft_genius"],
  },
  mid_table_build: {
    emoji: "📈",
    label: "Consolidar Base & Evoluir Elenco",
    shortLabel: "Projeto",
    scrimStrategyLabel: "Alvos de scrim: Equipes do meio da tabela (+1 a +12 OVR)",
    focus: {
      attrs: ["mechanics", "adaptability", "consistency"],
      drillChance: 0.42,
      label: "Mecânica · Adaptação · Consistência",
    },
    preferredStyles: ["talent_developer"],
  },
  avoid_last: {
    emoji: "🛡️",
    label: "Evitar a Lanterna",
    shortLabel: "Sobreviver",
    scrimStrategyLabel: "Alvos de scrim: Concorrentes diretos da parte de baixo",
    focus: {
      attrs: ["consistency", "mentality", "adaptability"],
      drillChance: 0.44,
      label: "Consistência · Mental · Adaptação",
    },
    preferredStyles: ["talent_developer", "clutch_motivator"],
  },
  rescue_season: {
    emoji: "🚨",
    label: "Reagir na Crise & Salvar o Split",
    shortLabel: "Recuperar",
    scrimStrategyLabel: "Alvos de scrim: Jogos vencíveis para recuperar confiança",
    focus: {
      attrs: ["mentality", "consistency", "clutch"],
      drillChance: 0.46,
      label: "Mental · Consistência · Clutch",
    },
    preferredStyles: ["clutch_motivator"],
  },
};

const INTL_OBJECTIVE_META: Record<
  CoachObjectiveId,
  {
    emoji: string;
    label: string;
    shortLabel: string;
    scrimStrategyLabel: string;
    focus: CoachObjectiveAttrFocus;
    preferredStyles: CoachStyleId[];
  }
> = {
  title_defense: {
    emoji: "🌍",
    label: "Defender a Coroa Internacional",
    shortLabel: "Favorito",
    scrimStrategyLabel: "Alvos de scrim: Top regiões do Hall da Fama e favoritos",
    focus: {
      attrs: ["clutch", "intlExperience", "adaptability"],
      drillChance: 0.44,
      label: "Clutch · Exp. Intl · Adaptação",
    },
    preferredStyles: ["clutch_motivator", "draft_genius", "macro_master"],
  },
  title_contender: {
    emoji: "🏆",
    label: "Brigar pela Taça Internacional",
    shortLabel: "Contender",
    scrimStrategyLabel: "Alvos de scrim: Gigantes das ligas Top 2 do Hall da Fama",
    focus: {
      attrs: ["intlExperience", "gameIq", "clutch"],
      drillChance: 0.42,
      label: "Exp. Intl · Game IQ · Clutch",
    },
    preferredStyles: ["macro_master", "aggressive_tempo", "draft_genius"],
  },
  playoffs_push: {
    emoji: "🎯",
    label: "Avançar ao Mata-Mata",
    shortLabel: "Playoffs",
    scrimStrategyLabel: "Alvos de scrim: Rivais diretos de nível parecido no torneio",
    focus: {
      attrs: ["intlExperience", "consistency", "gameIq"],
      drillChance: 0.38,
      label: "Exp. Intl · Consistência · Game IQ",
    },
    preferredStyles: ["macro_master", "draft_genius"],
  },
  mid_table_build: {
    emoji: "🧭",
    label: "Absorver Bagagem Internacional",
    shortLabel: "Experiência",
    scrimStrategyLabel: "Alvos de scrim: Times intermediários de fora para ganhar rodagem",
    focus: {
      attrs: ["intlExperience", "mechanics", "adaptability"],
      drillChance: 0.44,
      label: "Exp. Intl · Mecânica · Adaptação",
    },
    preferredStyles: ["talent_developer"],
  },
  avoid_last: {
    emoji: "🛡️",
    label: "Evitar Eliminação Zerado & Evoluir",
    shortLabel: "Zebra",
    scrimStrategyLabel: "Alvos de scrim: Outras zebras e pelotão de baixo (evita Top 2)",
    focus: {
      attrs: ["intlExperience", "consistency", "mentality"],
      drillChance: 0.46,
      label: "Exp. Intl · Consistência · Mental",
    },
    preferredStyles: ["talent_developer", "clutch_motivator"],
  },
  rescue_season: {
    emoji: "🚨",
    label: "Reagir no Palco Internacional",
    shortLabel: "Reação",
    scrimStrategyLabel: "Alvos de scrim: Confrontos acessíveis para quebrar a má fase",
    focus: {
      attrs: ["mentality", "intlExperience", "clutch"],
      drillChance: 0.48,
      label: "Mental · Exp. Intl · Clutch",
    },
    preferredStyles: ["clutch_motivator"],
  },
};

const STATUS_LABELS: Record<CoachObjectiveStatus, string> = {
  on_track: "No caminho",
  at_risk: "Em risco",
  behind: "Abaixo da meta",
  achieved: "Meta cumprida",
};

function normalizeTeamName(name: string | undefined): string {
  return (name ?? "").trim().toLowerCase();
}

function isLolChampionship(championship: Championship): boolean {
  return (championship.game ?? "lol") === "lol";
}

function isInternationalChamp(championship: Championship): boolean {
  return Boolean(
    championship.isInternational ||
      (championship.internationalLevel && championship.internationalLevel !== "none"),
  );
}

function getPool(championship: Championship, division: 1 | 2): { teams: Team[]; phases: Phase[] } {
  if (division === 2 && championship.serieB) {
    return { teams: championship.serieB.teams, phases: championship.serieB.phases };
  }
  return { teams: championship.teams, phases: championship.phases };
}

function detectPlayoffCutoff(phases: Phase[], totalTeams: number): number {
  const groupsPhase = phases.find((p) => p.kind === "groups" && !p.internationalPlayIn);
  if (groupsPhase && groupsPhase.config.kind === "groups") {
    const gc = Math.max(1, groupsPhase.groups?.length || groupsPhase.config.groupCount || 1);
    const qual = Math.max(1, groupsPhase.config.qualifiersPerGroup || 1);
    const totalQual = gc * qual;
    if (totalQual >= 1 && totalQual < totalTeams) return totalQual;
  }

  const bracketPhase = phases.find((p) => p.kind === "bracket" && !p.internationalPlayIn);
  if (bracketPhase && bracketPhase.config.kind === "bracket") {
    const slots = bracketPhase.config.slots;
    if (slots >= 2 && slots < totalTeams) return slots;
  }

  return Math.max(2, Math.min(totalTeams - 1, Math.round(totalTeams * 0.5)));
}

function computeRegularRecordMap(phases: Phase[], teamIds: string[]) {
  const map = new Map<string, { wins: number; losses: number; gameDiff: number; recent: ("W" | "L")[] }>();
  for (const id of teamIds) {
    map.set(id, { wins: 0, losses: 0, gameDiff: 0, recent: [] });
  }

  const regularPhase = phases.find(
    (p) => (p.kind === "groups" || p.kind === "swiss") && !p.internationalPlayIn,
  );
  if (!regularPhase) {
    return { map, regularPhase: null as Phase | null, regularComplete: false };
  }

  let totalMatches = 0;
  let finishedMatches = 0;

  for (const m of regularPhase.matches) {
    if (m.bye || !m.teamAId || !m.teamBId) continue;
    totalMatches++;
    if (!m.winnerId) continue;
    finishedMatches++;

    const loserId = m.winnerId === m.teamAId ? m.teamBId : m.teamAId;
    const scoreA = m.scoreA ?? (m.winnerId === m.teamAId ? 1 : 0);
    const scoreB = m.scoreB ?? (m.winnerId === m.teamBId ? 1 : 0);
    const diffA = scoreA - scoreB;

    const recA = map.get(m.teamAId);
    const recB = map.get(m.teamBId);
    if (recA) {
      recA.gameDiff += diffA;
      if (m.winnerId === m.teamAId) {
        recA.wins++;
        recA.recent.push("W");
      } else {
        recA.losses++;
        recA.recent.push("L");
      }
    }
    if (recB) {
      recB.gameDiff -= diffA;
      if (m.winnerId === m.teamBId) {
        recB.wins++;
        recB.recent.push("W");
      } else {
        recB.losses++;
        recB.recent.push("L");
      }
    }
    void loserId;
  }

  const regularComplete = totalMatches > 0 && finishedMatches === totalMatches;
  return { map, regularPhase, regularComplete };
}

function getTeamOvr(team: Team): number {
  const roster = ensureRoster(team);
  return rosterStrength(roster) ?? 65;
}

function getStarterAvgAge(team: Team): number {
  const roster = ensureRoster(team);
  if (!roster || roster.length === 0) return 22;
  const starters = pickStarters(roster);
  if (starters.length === 0) return 22;
  return starters.reduce((sum, p) => sum + (p.age ?? 22), 0) / starters.length;
}

export function getCoachObjectiveAttrFocus(id: CoachObjectiveId): CoachObjectiveAttrFocus {
  return OBJECTIVE_META[id].focus;
}

/**
 * Avalia realisticamente o objetivo do coach para um time em qualquer liga local
 * ou campeonato internacional de LoL (First Stand, MSI, Demacia Cup, Worlds, Major, Intercontinental).
 * Retorna `null` para campeonatos CS2.
 */
export function evaluateCoachObjective(params: {
  team: Team;
  championship: Championship;
  division?: 1 | 2;
  career?: CareerLedger;
}): CoachObjectiveAssessment | null {
  const { team, championship, division = 1, career } = params;
  if (!isLolChampionship(championship)) return null;

  const isInternational = isInternationalChamp(championship);
  const isDemaciaCup = isInternational && championship.name.toLowerCase().includes("demacia");

  const { teams: poolTeams, phases: poolPhases } = getPool(championship, isInternational ? 1 : division);
  const totalTeams = poolTeams.length;
  if (totalTeams < 4) return null;

  // Ranking regional do Hall da Fama para contextualizar força internacional
  const regionRanking = isInternational ? getOfficialRegionRanking(career, "lol") : [];
  const totalRegions = regionRanking.length;
  const rawTeamRegion = team.region?.trim() || inferTeamRegion(team.name) || "";
  const normRegion = normalizeRegion(rawTeamRegion, "lol") || rawTeamRegion.toUpperCase();
  const regionEntry = regionRanking.find((r) => r.region.toUpperCase() === normRegion.toUpperCase());
  const regionRank = regionEntry?.rank ?? null;
  const isTop2Region = regionRank !== null && regionRank <= 2;
  const isMinorRegion =
    isInternational &&
    regionRank !== null &&
    totalRegions >= 4 &&
    regionRank >= Math.max(4, Math.ceil(totalRegions * 0.65));

  const targetTeam = poolTeams.find((t) => t.id === team.id) ?? team;
  const ovrById = new Map<string, number>();
  for (const t of poolTeams) ovrById.set(t.id, getTeamOvr(t));
  if (!ovrById.has(targetTeam.id)) ovrById.set(targetTeam.id, getTeamOvr(targetTeam));

  const sortedByOvr = [...poolTeams].sort((a, b) => {
    const diff = (ovrById.get(b.id) ?? 65) - (ovrById.get(a.id) ?? 65);
    return diff !== 0 ? diff : a.name.localeCompare(b.name);
  });
  const ovrRank = Math.max(1, sortedByOvr.findIndex((t) => t.id === targetTeam.id) + 1);
  const ovrRankPct = ovrRank / totalTeams;
  const myOvr = Math.round(ovrById.get(targetTeam.id) ?? 65);
  const topOvr = Math.round(ovrById.get(sortedByOvr[0]?.id ?? "") ?? myOvr);
  const bottomOvr = Math.round(ovrById.get(sortedByOvr[sortedByOvr.length - 1]?.id ?? "") ?? myOvr);
  const playoffCutoff = detectPlayoffCutoff(poolPhases, totalTeams);
  const playoffLineTeam = sortedByOvr[Math.min(sortedByOvr.length - 1, Math.max(0, playoffCutoff - 1))];
  const playoffLineOvr = Math.round(ovrById.get(playoffLineTeam?.id ?? "") ?? myOvr);

  const gapToTop = topOvr - myOvr;
  const gapToPlayoff = playoffLineOvr - myOvr;
  const gapToBottom = myOvr - bottomOvr;

  const { map: recordMap, regularPhase, regularComplete } = computeRegularRecordMap(
    poolPhases,
    poolTeams.map((t) => t.id),
  );

  const myRec = recordMap.get(targetTeam.id) ?? { wins: 0, losses: 0, gameDiff: 0, recent: [] };
  const played = myRec.wins + myRec.losses;
  const winRate = played > 0 ? myRec.wins / played : 0.5;

  const sortedByStanding = [...poolTeams].sort((a, b) => {
    const ra = recordMap.get(a.id) ?? { wins: 0, losses: 0, gameDiff: 0 };
    const rb = recordMap.get(b.id) ?? { wins: 0, losses: 0, gameDiff: 0 };
    if (rb.wins !== ra.wins) return rb.wins - ra.wins;
    if (ra.losses !== rb.losses) return ra.losses - rb.losses;
    if (rb.gameDiff !== ra.gameDiff) return rb.gameDiff - ra.gameDiff;
    return (ovrById.get(b.id) ?? 65) - (ovrById.get(a.id) ?? 65);
  });
  const currentRank = Math.max(1, sortedByStanding.findIndex((t) => t.id === targetTeam.id) + 1);

  let groupRank: number | undefined;
  let groupSize: number | undefined;
  if (regularPhase?.kind === "groups" && regularPhase.groups && regularPhase.groups.length > 1) {
    const myGroup = regularPhase.groups.find((g) => g.teamIds.includes(targetTeam.id));
    if (myGroup && myGroup.teamIds.length >= 2) {
      const gSorted = [...myGroup.teamIds].sort((aId, bId) => {
        const ra = recordMap.get(aId) ?? { wins: 0, losses: 0, gameDiff: 0 };
        const rb = recordMap.get(bId) ?? { wins: 0, losses: 0, gameDiff: 0 };
        if (rb.wins !== ra.wins) return rb.wins - ra.wins;
        if (ra.losses !== rb.losses) return ra.losses - rb.losses;
        if (rb.gameDiff !== ra.gameDiff) return rb.gameDiff - ra.gameDiff;
        return (ovrById.get(bId) ?? 65) - (ovrById.get(aId) ?? 65);
      });
      groupRank = gSorted.indexOf(targetTeam.id) + 1;
      groupSize = myGroup.teamIds.length;
    }
  }

  const history = division === 2 ? championship.serieB?.history : championship.history;
  const lastChampName = normalizeTeamName(history?.[0]?.teamName);
  const myNorm = normalizeTeamName(targetTeam.name);
  const isDefendingChamp = Boolean(lastChampName && lastChampName === myNorm);

  const splitCount = championship.splitHistory?.length ?? 0;
  const isNewcomer =
    typeof targetTeam.joinedAtSplitCount === "number" &&
    splitCount - targetTeam.joinedAtSplitCount <= 2;

  const partnerNorms = (championship.partnerTeamNames ?? []).map(normalizeTeamName);
  const isConferenceNonPartner = Boolean(
    championship.conferencesEnabled && !targetTeam.isPartner && !partnerNorms.includes(myNorm),
  );

  const avgAge = Math.round(getStarterAvgAge(targetTeam) * 10) / 10;

  // Escolha estratégica baseada em toda a situação real do clube e da liga/torneio
  let id: CoachObjectiveId;
  if (isInternational) {
    if (played >= 3 && ovrRankPct <= 0.55 && winRate <= 0.34) {
      id = "rescue_season";
    } else if (
      (isDefendingChamp && ovrRankPct <= 0.4) ||
      (ovrRank === 1 && (totalTeams >= 6 || gapToBottom >= 6)) ||
      (ovrRank <= 2 && totalTeams >= 8 && (isTop2Region || isDefendingChamp))
    ) {
      id = "title_defense";
    } else if (ovrRankPct <= 0.3 || (regionRank === 1 && ovrRankPct <= 0.45)) {
      id = "title_contender";
    } else if (
      ovrRankPct > 0.72 ||
      (isMinorRegion && ovrRankPct >= 0.55) ||
      (isDemaciaCup && ovrRankPct > 0.6)
    ) {
      id = "avoid_last";
    } else if (
      (avgAge <= 21.8 && ovrRankPct > 0.3 && ovrRankPct <= 0.8) ||
      (isDemaciaCup && ovrRankPct > 0.45)
    ) {
      id = "mid_table_build";
    } else {
      id = "playoffs_push";
    }
  } else if (
    played >= 5 &&
    ovrRankPct <= 0.6 &&
    (winRate <= 0.36 || (currentRank > playoffCutoff + 1 && winRate <= 0.42 && !isNewcomer))
  ) {
    id = "rescue_season";
  } else if (
    (isDefendingChamp && ovrRankPct <= 0.35) ||
    (ovrRank === 1 && !isNewcomer && (totalTeams >= 6 || gapToBottom >= 6)) ||
    (ovrRank <= 2 && totalTeams >= 8 && (isDefendingChamp || (played >= 4 && winRate >= 0.68)))
  ) {
    id = "title_defense";
  } else if (ovrRankPct <= 0.28 || (isDefendingChamp && ovrRankPct <= 0.5)) {
    id = "title_contender";
  } else if (
    ovrRankPct > 0.75 ||
    (isNewcomer && (ovrRank > playoffCutoff || ovrRankPct >= 0.6)) ||
    (isConferenceNonPartner && ovrRankPct >= 0.68) ||
    (played >= 5 && winRate <= 0.28 && ovrRankPct >= 0.55)
  ) {
    id = "avoid_last";
  } else if (
    (avgAge <= 21.8 && ovrRankPct > 0.3 && ovrRankPct <= 0.8) ||
    (ovrRank > playoffCutoff && ovrRankPct <= 0.75 && gapToPlayoff > 12)
  ) {
    id = "mid_table_build";
  } else {
    id = "playoffs_push";
  }

  // Avaliação do status ao vivo frente à meta escolhida
  let status: CoachObjectiveStatus = "on_track";
  if (played > 0) {
    if (id === "title_defense" || id === "title_contender") {
      if (regularComplete && currentRank <= Math.max(2, Math.ceil(playoffCutoff * 0.5))) {
        status = "achieved";
      } else if (currentRank <= Math.max(2, Math.ceil(playoffCutoff * 0.55)) && winRate >= 0.58) {
        status = "on_track";
      } else if (currentRank <= playoffCutoff && winRate >= 0.45) {
        status = "at_risk";
      } else {
        status = "behind";
      }
    } else if (id === "playoffs_push") {
      if (regularComplete && currentRank <= playoffCutoff) {
        status = "achieved";
      } else if (currentRank <= playoffCutoff) {
        status = "on_track";
      } else if (currentRank <= playoffCutoff + 2) {
        status = "at_risk";
      } else {
        status = "behind";
      }
    } else if (id === "mid_table_build") {
      const targetMax = Math.max(playoffCutoff + 1, Math.floor(totalTeams * 0.7));
      if (regularComplete && currentRank <= targetMax && currentRank < totalTeams) {
        status = "achieved";
      } else if (currentRank <= targetMax && winRate >= 0.35) {
        status = "on_track";
      } else if (currentRank < totalTeams - 1) {
        status = "at_risk";
      } else {
        status = "behind";
      }
    } else if (id === "avoid_last") {
      const isLastInGroup = Boolean(groupRank && groupSize && groupRank === groupSize);
      const isLastOverall = currentRank === totalTeams;
      if (regularComplete && !isLastOverall && !isLastInGroup) {
        status = "achieved";
      } else if (!isLastOverall && !isLastInGroup && currentRank <= totalTeams - 2) {
        status = "on_track";
      } else if (!isLastOverall && !isLastInGroup) {
        status = "at_risk";
      } else {
        status = "behind";
      }
    } else if (id === "rescue_season") {
      const last3Wins = myRec.recent.slice(-3).filter((r) => r === "W").length;
      if (winRate >= 0.5 || currentRank <= playoffCutoff) {
        status = "achieved";
      } else if (last3Wins >= 2 || winRate >= 0.4) {
        status = "on_track";
      } else if (winRate >= 0.28) {
        status = "at_risk";
      } else {
        status = "behind";
      }
    }
  }

  // Explicação contextual em português claro
  const rankTag = `${ovrRank}º/${totalTeams} em OVR (${myOvr})`;
  const recordTag = played > 0 ? ` · ${myRec.wins}V-${myRec.losses}D (${Math.round(winRate * 100)}%)` : "";
  const regionTag =
    isInternational && normRegion
      ? regionRank !== null
        ? ` · ${normRegion} (#${regionRank} no Hall da Fama)`
        : ` · ${normRegion}`
      : "";
  let reasoning: string;
  if (isInternational) {
    switch (id) {
      case "title_defense":
        reasoning = isDefendingChamp
          ? `Atual campeão de ${championship.name} (${rankTag}${regionTag})${recordTag}: foco em manter a coroa mundial e decidir séries BO5.`
          : `Favorito absoluto de ${championship.name} (${rankTag}${regionTag})${recordTag}: preparação máxima para levantar a taça internacional.`;
        break;
      case "title_contender":
        reasoning = `${rankTag}${regionTag}${recordTag}: força real de título em ${championship.name}, buscando scrims contra as ligas de elite.`;
        break;
      case "playoffs_push":
        reasoning = `${rankTag}${regionTag}${recordTag}: objetivo realista é avançar ao mata-mata (Top ${playoffCutoff}) vencendo rivais diretos de grupo/suíço.`;
        break;
      case "mid_table_build":
        reasoning = isDemaciaCup
          ? `Redenção na Demacia Cup (${rankTag}${regionTag})${recordTag}: usar o torneio para recuperar forma e acumular bagagem internacional.`
          : `Elenco em amadurecimento (${rankTag}${regionTag}, média ${avgAge}a)${recordTag}: prioridade em absorver experiência internacional sem perder confiança.`;
        break;
      case "avoid_last":
        reasoning = isMinorRegion
          ? `Representando região abaixo no ranking (${rankTag}${regionTag})${recordTag}: meta é roubar vitórias, não cair zerado e crescer contra rivais parelhos.`
          : `${rankTag}${regionTag}${recordTag}: grande desnível para o topo (+${Math.max(0, gapToTop)} OVR atrás do 1º); foco em evitar lanterna e evoluir mental.`;
        break;
      case "rescue_season":
        reasoning = `Time capaz no palco mundial (${rankTag}${regionTag}), mas início duro (${myRec.wins}V-${myRec.losses}D): foco em jogos acessíveis para quebrar a má fase.`;
        break;
    }
  } else {
    switch (id) {
      case "title_defense":
        reasoning = isDefendingChamp
          ? `Atual campeão e ${rankTag}${recordTag}: foco total em manter o topo e preparar séries decisivas.`
          : `Força de hegemonia (${rankTag})${recordTag}: elenco pronto para liderar a liga e levantar a taça.`;
        break;
      case "title_contender":
        reasoning = `${rankTag}${recordTag}: time no pelotão de cima brigando por título e vaga internacional.`;
        break;
      case "playoffs_push":
        reasoning = `${rankTag}${recordTag}: disputa direta pelo Top ${playoffCutoff}. Consistência contra rivais de nível próximo é prioridade.`;
        break;
      case "mid_table_build":
        reasoning =
          avgAge <= 21.8
            ? `Elenco jovem (média ${avgAge}a) e ${rankTag}${recordTag}: prioridade em evolução sustentável sem queimar etapas.`
            : `${rankTag}${recordTag}: ainda ${Math.max(1, gapToPlayoff)} pts abaixo da linha dos playoffs; foco em consolidar base competitiva.`;
        break;
      case "avoid_last":
        if (isNewcomer) {
          reasoning = `Recém-chegado à liga (${rankTag})${recordTag}: objetivo realista é superar os times da parte de baixo e evitar a lanterna.`;
        } else if (isConferenceNonPartner) {
          reasoning = `Vaga aberta sob pressão (${rankTag})${recordTag}: vencer concorrentes diretos é vital para escapar da lanterna e do corte.`;
        } else {
          reasoning = `${rankTag}${recordTag}: longe do nível dos líderes (+${Math.max(0, gapToTop)} OVR atrás do 1º); treino focado em bater os piores da tabela.`;
        }
        break;
      case "rescue_season":
        reasoning = `Elenco capaz (${rankTag}), mas campanha abaixo do esperado (${myRec.wins}V-${myRec.losses}D): foco em jogos vencíveis para recuperar mental e reação.`;
        break;
    }
  }

  const meta = isInternational ? INTL_OBJECTIVE_META[id] : OBJECTIVE_META[id];
  const coach = ensureTeamCoach(targetTeam, targetTeam.region || championship.region);
  const styleBonus = meta.preferredStyles.includes(coach.style) ? 0.08 : 0;

  return {
    id,
    emoji: meta.emoji,
    label:
      isInternational && isDemaciaCup && id === "avoid_last"
        ? "Redenção na Demacia Cup"
        : isInternational && !isDefendingChamp && id === "title_defense"
          ? "Favorito ao Título Internacional"
          : meta.label,
    shortLabel: meta.shortLabel,
    status,
    statusLabel: STATUS_LABELS[status],
    reasoning,
    scrimStrategyLabel: meta.scrimStrategyLabel,
    focusAttrs: meta.focus.attrs,
    focusLabel: meta.focus.label,
    drillChance: Math.min(0.65, meta.focus.drillChance + styleBonus),
    metrics: {
      ovrRank,
      totalTeams,
      ovrRankPct,
      ovr: myOvr,
      gapToTop,
      gapToPlayoff,
      gapToBottom,
      currentRank,
      groupRank,
      groupSize,
      playoffCutoff,
      wins: myRec.wins,
      losses: myRec.losses,
      played,
      winRate,
      isDefendingChamp,
      isNewcomer,
      isConferenceNonPartner,
      isInternational,
      regionRank,
      totalRegions,
      avgAge,
    },
  };
}

/**
 * Ajusta a pontuação de escolha de parceiro de scrim segundo o objetivo real do coach.
 * Ex.: time em `avoid_last` prefere rivais da parte de baixo e evita o #1 supertime;
 * time em `title_defense` busca o Top da liga e evita lanternas.
 */
export function scoreCoachObjectiveScrimTarget(params: {
  objective: CoachObjectiveAssessment;
  inviterOvr: number;
  candOvr: number;
  candOvrRankPct: number;
  candIsTop2Region?: boolean;
}): number {
  const { objective, inviterOvr, candOvr, candOvrRankPct, candIsTop2Region } = params;
  const ovrDiff = candOvr - inviterOvr; // >0 = candidato mais forte
  const isIntl = objective.metrics.isInternational;

  switch (objective.id) {
    case "title_defense":
    case "title_contender": {
      let adj = 0;
      if (candOvrRankPct <= 0.35) adj += 22;
      else if (candOvrRankPct <= 0.55) adj += 8;
      else if (candOvrRankPct >= 0.75) adj -= 26;
      if (ovrDiff >= -5 && ovrDiff <= 10) adj += 8;
      if (isIntl && candIsTop2Region) adj += 10;
      return adj;
    }
    case "playoffs_push": {
      let adj = 0;
      if (Math.abs(ovrDiff) <= 8) adj += 20;
      else if (ovrDiff > 8 && ovrDiff <= 18) adj += 8;
      else if (ovrDiff > 26) adj -= 14;
      if (candOvrRankPct >= 0.2 && candOvrRankPct <= 0.7) adj += 6;
      return adj;
    }
    case "mid_table_build": {
      let adj = 0;
      if (ovrDiff >= -2 && ovrDiff <= 12) adj += 20;
      else if (ovrDiff > 28) adj -= 16;
      else if (ovrDiff < -16) adj -= 10;
      if (candOvrRankPct >= 0.35 && candOvrRankPct <= 0.85) adj += 6;
      if (isIntl && candIsTop2Region && ovrDiff <= 18) adj += 8;
      return adj;
    }
    case "avoid_last": {
      // Inverte o padrão: treinar contra concorrentes da parte de baixo, evitando surras do Top 2!
      let adj = 0;
      if (candOvrRankPct >= 0.55) adj += 28;
      else if (candOvrRankPct <= 0.2) adj -= 36;
      else if (candOvrRankPct <= 0.35) adj -= 16;

      if (ovrDiff >= -10 && ovrDiff <= 12) adj += 18;
      else if (ovrDiff > 24) adj -= 28;
      return adj;
    }
    case "rescue_season": {
      // Busca confrontos vencíveis para quebrar a má fase e recuperar confiança
      let adj = 0;
      if (ovrDiff >= -14 && ovrDiff <= 4) adj += 24;
      else if (ovrDiff > 16) adj -= 24;
      if (candOvrRankPct >= 0.45) adj += 10;
      return adj;
    }
  }
}
