import type {
  CareerLedger,
  ChampionHistoryEntry,
  Championship,
  DraftPhase,
  GameId,
  InternationalLevel,
  Phase,
  PhaseConfig,
  Team,
} from "./types";
import {
  adaptPlayoffConfig,
  buildPhaseMatches,
  createGroupsForTeams,
  renameDecider,
  uid,
} from "./generate";
import {
  computeRegionSlots,
  getMsiChampionBonusRegion,
  getOfficialRegionRanking,
  normalizeRegion,
  pickInternationalHost,
  planInternationalField,
  playInStructure,
} from "./international";
import { detectLeaguePreset, getOfficialLogo, OFFICIAL_REGION_LOGOS } from "./official-logos";
import { ensureRoster, rosterStrength } from "./players";
import { REAL_ROSTERS } from "./real-rosters";
import {
  archiveCompletedChampions,
  buildFreshPhases,
  nextSeasonLabel,
  seriesRanking,
} from "./promotion";

export interface CircuitEventDef {
  id: string;
  name: string;
  shortName: string;
  month: number; // 1 to 12
  level: InternationalLevel;
  accentColor: string;
  logo: string;
  category: "major" | "minor" | "regional";
  cycle: 1 | 2 | 3; // 1 = Pós-Split 1, 2 = Pós-Split 2, 3 = Pós-Split 3
  qualifiesFrom: string;
  description: string;
  formatSummary: string;
  matchPatterns: string[];
  buildPhases: () => { name: string; kind: Phase["kind"]; config: PhaseConfig }[];
  suggestedTeamCount: number;
}

export const ANNUAL_CIRCUIT: CircuitEventDef[] = [
  // ==========================================
  // CICLO 1: PÓS-SPLIT 1 REGIONAL
  // ==========================================
  {
    id: "first-stand",
    name: "First Stand Tournament",
    shortName: "First Stand",
    month: 3, // Março (após o término do Split 1 em Jan/Fev)
    level: "minor",
    accentColor: "#00e5ff",
    logo: OFFICIAL_REGION_LOGOS.FirstStand,
    category: "minor",
    cycle: 1,
    qualifiesFrom: "Campeões do Split 1 Regional",
    description: "1º Internacional do ano! Disputado imediatamente após o Split 1 regional. Reúne apenas os campeões de cada conferência.",
    formatSummary: "Fase Suíça Relâmpago 2V/2D Bo3 → Final Four Chave Dupla Bo5",
    matchPatterns: ["first stand", "kickoff"],
    suggestedTeamCount: 8,
    buildPhases: () => [
      {
        name: "Fase Suíça Relâmpago",
        kind: "swiss",
        config: {
          kind: "swiss",
          winsToAdvance: 2,
          lossesToEliminate: 2,
          defaultBestOf: 3,
        },
      },
      {
        name: "Final Four (Chave Dupla)",
        kind: "bracket",
        config: {
          kind: "bracket",
          slots: 4,
          type: "double",
          defaultBestOf: 5,
          finalBestOf: 5,
          bracketReset: false,
          mode: "auto",
        },
      },
    ],
  },

  // ==========================================
  // CICLO 2: PÓS-SPLIT 2 REGIONAL
  // ==========================================
  {
    id: "msi",
    name: "Mid-Season Invitational (MSI)",
    shortName: "MSI",
    month: 6, // Junho (após o término do Split 2 em Abr/Mai)
    level: "major",
    accentColor: "#eab308",
    logo: OFFICIAL_REGION_LOGOS.MSI,
    category: "major",
    cycle: 2,
    qualifiesFrom: "Campeões & Vices do Split 2",
    description: "Primeiro Major do ano! Disputado após os playoffs do Split 2. A elite global duela pelo troféu e vaga direta no Worlds.",
    formatSummary: "Play-In Chave Dupla Bo3 → Bracket Stage 8 Equipes Chave Dupla Bo5",
    matchPatterns: ["msi", "mid-season", "mid season", "midseason"],
    suggestedTeamCount: 12,
    buildPhases: () => [
      {
        name: "Play-in",
        kind: "bracket",
        config: {
          kind: "bracket",
          slots: 8,
          type: "double",
          defaultBestOf: 3,
          finalBestOf: 3,
          bracketReset: false,
          mode: "auto",
        },
      },
      {
        name: "Bracket Stage",
        kind: "bracket",
        config: {
          kind: "bracket",
          slots: 8,
          type: "double",
          defaultBestOf: 5,
          finalBestOf: 5,
          bracketReset: false,
          mode: "auto",
        },
      },
    ],
  },
  {
    id: "rift-rivals",
    name: "Rift Rivals: Batalha Continental",
    shortName: "Rift Rivals",
    month: 7, // Julho (pós-MSI)
    level: "minor",
    accentColor: "#ff4500",
    logo: OFFICIAL_REGION_LOGOS.RiftRivals,
    category: "minor",
    cycle: 2,
    qualifiesFrom: "Classificados do Split 2 (Top 2-4)",
    description: "Confronto de rivalidades continentais pós-Split 2 (Ásia LCK vs LPL, Américas CBLOL vs LCS, Ocidente LEC vs LCS).",
    formatSummary: "Grupos Continentais Turno/Returno Bo3 → King of the Hill (Gauntlet) Bo5",
    matchPatterns: ["rift rivals", "rift-rivals"],
    suggestedTeamCount: 8,
    buildPhases: () => [
      {
        name: "Fase de Grupos Continental",
        kind: "groups",
        config: {
          kind: "groups",
          format: "round-robin",
          groupCount: 2,
          doubleRoundRobin: true,
          bestOf: 3,
          qualifiersPerGroup: 2,
        },
      },
      {
        name: "King of the Hill (Gauntlet)",
        kind: "bracket",
        config: {
          kind: "bracket",
          slots: 4,
          type: "single",
          defaultBestOf: 5,
          finalBestOf: 5,
          bracketReset: false,
          mode: "auto",
        },
      },
    ],
  },

  // ==========================================
  // CICLO 3: PÓS-SPLIT 3 (CHAMPIONSHIP SPLIT)
  // ==========================================
  {
    id: "global-masters",
    name: "Global Masters",
    shortName: "Global Masters",
    month: 8, // Agosto (após Split 3)
    level: "minor",
    accentColor: "#3b82f6",
    logo: OFFICIAL_REGION_LOGOS.GlobalMasters,
    category: "minor",
    cycle: 3,
    qualifiesFrom: "Top Clubes do Split 3",
    description: "Copa Mundial de Clubes com as principais forças globais do Split 3 em grupos duplos GSL e playoffs eliminatórios.",
    formatSummary: "Grupos em Chave Dupla (GSL) Bo3 → Finais Knockout Bo5",
    matchPatterns: ["global masters", "global master", "iem"],
    suggestedTeamCount: 8,
    buildPhases: () => [
      {
        name: "Grupos Estilo GSL",
        kind: "groups",
        config: {
          kind: "groups",
          format: "gsl",
          groupCount: 2,
          doubleRoundRobin: false,
          bestOf: 3,
          qualifiersPerGroup: 2,
        },
      },
      {
        name: "Finais Knockout",
        kind: "bracket",
        config: {
          kind: "bracket",
          slots: 4,
          type: "single",
          defaultBestOf: 5,
          finalBestOf: 5,
          bracketReset: false,
          mode: "auto",
        },
      },
    ],
  },
  {
    id: "supercopa",
    name: "Supercopa Intercontinental",
    shortName: "Supercopa",
    month: 8, // Agosto
    level: "minor",
    accentColor: "#a855f7",
    logo: OFFICIAL_REGION_LOGOS.SuperCup,
    category: "minor",
    cycle: 3,
    qualifiesFrom: "Elite do Split 3 Regional",
    description: "Torneio de tiro curto de elite com 8 equipes e regra de Bracket Reset na Grande Final.",
    formatSummary: "Chave Dupla 8 Slots com Bracket Reset Bo5",
    matchPatterns: ["supercopa"],
    suggestedTeamCount: 8,
    buildPhases: () => [
      {
        name: "Chave Dupla com Reset",
        kind: "bracket",
        config: {
          kind: "bracket",
          slots: 8,
          type: "double",
          defaultBestOf: 3,
          finalBestOf: 5,
          bracketReset: true,
          mode: "auto",
        },
      },
    ],
  },
  {
    id: "global-open-64",
    name: "Rift Masters",
    shortName: "Rift Masters",
    month: 8, // Agosto (entre o Rift Rivals e o Worlds)
    level: "minor",
    accentColor: "#06b6d4",
    logo: OFFICIAL_REGION_LOGOS.GlobalMasters ?? OFFICIAL_REGION_LOGOS.SuperCup,
    category: "minor",
    cycle: 3,
    qualifiesFrom: "Top 32 do Ranking Global de Clubes (#17–#32 Stage 1 · #9–#16 Stage 2 · #1–#8 Stage 3)",
    description:
      "Torneio global estilo Mundial com 32 clubes classificados pelo Ranking Global de Clubes (não pelas ligas locais) e peso um pouco menor que o Worlds. Três Stages Suíços progressivos até o Mata-Mata de 8 times.",
    formatSummary: "Stage 1 Suíço (16) → Stage 2 Suíço (+8) → Stage 3 Suíço (+Top 8) → Playoffs (8)",
    matchPatterns: ["rift masters", "copa global", "global open", "64 times", "grand slam"],
    suggestedTeamCount: 32,
    buildPhases: () => [
      {
        name: "Stage 1 · Fase Suíça (#17–#32)",
        kind: "swiss",
        config: {
          kind: "swiss",
          winsToAdvance: 3,
          lossesToEliminate: 3,
          defaultBestOf: 1,
        },
      },
      {
        name: "Stage 2 · Fase Suíça (#9–#16 + 8)",
        kind: "swiss",
        config: {
          kind: "swiss",
          winsToAdvance: 3,
          lossesToEliminate: 3,
          defaultBestOf: 1,
        },
      },
      {
        name: "Stage 3 · Fase Suíça (Top 8 + 8)",
        kind: "swiss",
        config: {
          kind: "swiss",
          winsToAdvance: 3,
          lossesToEliminate: 3,
          defaultBestOf: 1,
        },
      },
      {
        name: "Playoffs · Mata-Mata (8 Times)",
        kind: "bracket",
        config: {
          kind: "bracket",
          slots: 8,
          type: "single",
          defaultBestOf: 5,
          finalBestOf: 5,
          bracketReset: false,
          mode: "auto",
        },
      },
    ],
  },
  {
    id: "underdogs-cup",
    name: "Copa dos Desafiantes Internacional",
    shortName: "Copa Desafiantes",
    month: 9, // Setembro (antessala do Worlds)
    level: "minor",
    accentColor: "#10b981",
    logo: OFFICIAL_REGION_LOGOS.UnderdogsCup,
    category: "minor",
    cycle: 3,
    qualifiesFrom: "Regiões Desafiantes do Split 3 (CBLOL, LCP/PCS, etc.)",
    description: "Palco internacional para regiões desafiantes como CBLOL e LCP somarem pontos internacionais cruciais e lutarem por mais vagas no Mundial.",
    formatSummary: "Fase Suíça 3V/3D Bo1 → Playoffs Chave Dupla Bo5",
    matchPatterns: ["desafiante", "underdog"],
    suggestedTeamCount: 8,
    buildPhases: () => [
      {
        name: "Fase Suíça Desafiante",
        kind: "swiss",
        config: {
          kind: "swiss",
          winsToAdvance: 3,
          lossesToEliminate: 3,
          defaultBestOf: 1,
        },
      },
      {
        name: "Playoffs Chave Dupla",
        kind: "bracket",
        config: {
          kind: "bracket",
          slots: 4,
          type: "double",
          defaultBestOf: 5,
          finalBestOf: 5,
          bracketReset: false,
          mode: "auto",
        },
      },
    ],
  },
  {
    id: "worlds",
    name: "Mundial (Worlds)",
    shortName: "Worlds",
    month: 10, // Outubro & Novembro (Ápice do ano)
    level: "major",
    accentColor: "#c8aa6e",
    logo: OFFICIAL_REGION_LOGOS.Worlds,
    category: "major",
    cycle: 3,
    qualifiesFrom: "Melhores dos 3 Splits & Ranking Mundial de Vagas",
    description: "O ápice supremo da temporada competitiva! Reúne as melhores equipes consagradas ao longo dos 3 splits pelo título de Campeão Mundial.",
    formatSummary: "Play-in Chave Dupla Bo3 → Fase Suíça 16 Times Bo1/Bo3 → Playoffs Knockout Bo5",
    matchPatterns: ["world", "mundial"],
    suggestedTeamCount: 16,
    buildPhases: () => [
      {
        name: "Play-in",
        kind: "bracket",
        config: {
          kind: "bracket",
          slots: 8,
          type: "double",
          defaultBestOf: 3,
          finalBestOf: 3,
          bracketReset: false,
          mode: "auto",
        },
      },
      {
        name: "Fase Suíça",
        kind: "swiss",
        config: {
          kind: "swiss",
          winsToAdvance: 3,
          lossesToEliminate: 3,
          defaultBestOf: 1,
        },
      },
      {
        name: "Knockout Stage",
        kind: "bracket",
        config: {
          kind: "bracket",
          slots: 8,
          type: "double",
          defaultBestOf: 5,
          finalBestOf: 5,
          bracketReset: false,
          mode: "auto",
        },
      },
    ],
  },
  {
    id: "world-cup",
    name: "Copa do Mundo de Seleções",
    shortName: "Copa do Mundo",
    month: 12, // Dezembro (Fechamento do ano pós-Worlds)
    level: "minor",
    accentColor: "#38bdf8",
    logo: OFFICIAL_REGION_LOGOS.WorldCup,
    category: "minor",
    cycle: 3,
    qualifiesFrom: "Convocação por Desempenho (100% Nacionais, sem gringos)",
    description: "Torneio de elite de fim de ano entre seleções nacionais! Técnicos e jogadores são convocados pelo desempenho na temporada em qualquer liga do mundo — sem estrangeiros, e o número de seleções depende dos jogadores disponíveis por país.",
    formatSummary: "Fase Suíça de Seleções Bo1 → Playoffs Eliminatórios Bo5",
    matchPatterns: ["copa do mundo", "world cup", "seleções", "selecoes"],
    suggestedTeamCount: 8,
    buildPhases: () => [
      {
        name: "Fase de Grupos (Suíço)",
        kind: "swiss",
        config: {
          kind: "swiss",
          winsToAdvance: 3,
          lossesToEliminate: 3,
          defaultBestOf: 1,
        },
      },
      {
        name: "Playoffs da Copa do Mundo",
        kind: "bracket",
        config: {
          kind: "bracket",
          slots: 8,
          type: "single",
          defaultBestOf: 5,
          finalBestOf: 5,
          bracketReset: false,
          mode: "auto",
        },
      },
    ],
  },
  {
    id: "intercontinental",
    name: "Copa Intercontinental",
    shortName: "Copa Intercontinental",
    month: 12, // Dezembro (Fechamento do ano pós-Worlds)
    level: "major",
    accentColor: "#f59e0b",
    logo: OFFICIAL_REGION_LOGOS.SuperCup,
    category: "major",
    cycle: 3,
    qualifiesFrom: "Américas (CBLOL × LCS) · Ásia (LPL · LCK · LCP) · Europa (2 Finalistas da LEC)",
    description:
      "Mundial Intercontinental de 6 equipes (2 Américas, 2 Ásia, 2 Europa)! Classificatórias Continentais (Américas: CBLOL × LCS; Ásia: 3 campeões disputam 2 vagas; Europa: 2 finalistas da LEC direto) → Mundial de Eliminação Direta (Quartas com 4 times → Semis com os 2 campeões continentais melhor ranqueados → Final MD5).",
    formatSummary: "Classificatórias Continentais → Mundial 6 Times (Quartas · Semis · Final MD5)",
    matchPatterns: ["copa intercontinental"],
    suggestedTeamCount: 7,
    buildPhases: () => [
      {
        name: "Classificatórias Continentais",
        kind: "bracket",
        config: {
          kind: "bracket",
          slots: 5,
          type: "single",
          defaultBestOf: 5,
          finalBestOf: 5,
          bracketReset: false,
          mode: "auto",
        },
      },
      {
        name: "Mundial Intercontinental (6 Times)",
        kind: "bracket",
        config: {
          kind: "bracket",
          slots: 6,
          type: "single",
          defaultBestOf: 5,
          finalBestOf: 5,
          bracketReset: false,
          mode: "auto",
        },
      },
    ],
  },
];

export function isIntercontinentalChampName(name?: string): boolean {
  return /copa intercontinental/i.test(name ?? "");
}

function teamRankingScore(team: Team | undefined, career?: CareerLedger): number {
  if (!team) return -1;
  const entry = career?.lol?.[team.name.trim().toLowerCase()];
  if (!entry) return 0;
  return (entry.points ?? 0) * 1000 + (entry.rating ?? 50) * 10 + (entry.wins ?? 0);
}

/**
 * Monta as 2 fases oficiais da Copa Intercontinental:
 *
 * FASE 1 — Classificatórias Continentais (3 séries MD5):
 * - Ásia (LPL, LCK, LCP -> 2 vagas): #2 Ásia × #3 Ásia na Semifinal da Ásia (perdedor eliminado);
 *   Vencedor enfrenta #1 Ásia na Final Continental da Ásia (OS DOIS FINALISTAS avançam!).
 * - Américas (CBLOL × LCS -> 2 vagas): Final Continental das Américas (OS DOIS FINALISTAS avançam!).
 * - Europa (2 vagas): os 2 finalistas da LEC entram DIRETAMENTE na Fase 2!
 *
 * FASE 2 — Mundial Intercontinental (6 Equipes · Eliminação Direta MD5):
 * - Quartas de Final (4 times disputam 2 vagas): 3º melhor campeão continental + 3 vices continentais.
 * - Semifinais: entram de Bye os 2 campeões continentais com melhor desempenho no Ranking Global.
 * - Grande Final Intercontinental (MD5): Campeão Intercontinental de League of Legends!
 */
export function buildIntercontinentalPhases(teams: Team[], career?: CareerLedger): Phase[] {
  const used = new Set<string>();
  const takeRegion = (reg: string): Team | undefined => {
    const found = teams.find(
      (t) => !used.has(t.id) && (t.region ?? "").trim().toUpperCase() === reg,
    );
    if (found) {
      used.add(found.id);
      return found;
    }
    return undefined;
  };
  const takeFallback = (): Team | undefined => {
    const fb = teams.find((t) => !used.has(t.id));
    if (fb) used.add(fb.id);
    return fb;
  };

  // Américas: CBLOL + LCS
  const cblol = takeRegion("CBLOL") ?? takeFallback();
  const lcs = takeRegion("LCS") ?? takeFallback();

  // Ásia: LCK, LPL, LCP (melhor ranqueado entra direto na Final da Ásia; os outros 2 jogam a Semi da Ásia)
  const asiaRaw = [takeRegion("LCK"), takeRegion("LPL"), takeRegion("LCP")].filter(
    (t): t is Team => !!t,
  );
  while (asiaRaw.length < 3) {
    const fb = takeFallback();
    if (!fb) break;
    asiaRaw.push(fb);
  }
  const asiaSorted = [...asiaRaw].sort(
    (a, b) => teamRankingScore(b, career) - teamRankingScore(a, career),
  );
  const asiaSeed1 = asiaSorted[0];
  const asiaSeed2 = asiaSorted[1];
  const asiaSeed3 = asiaSorted[2];

  // Europa: 2 finalistas da LEC (1º = Campeão Europeu, 2º = Vice Europeu) entram direto na Fase 2!
  const lec1 = takeRegion("LEC") ?? takeFallback();
  const lec2 = takeRegion("LEC") ?? takeFallback();
  const europeDirectIds = [lec1?.id, lec2?.id].filter((id): id is string => !!id);

  // Fase 1: Classificatórias Continentais
  const mAsiaSemiId = uid();
  const mAsiaFinalId = uid();
  const mAmericasFinalId = uid();

  const qualMatches: Phase["matches"] = [
    {
      id: mAsiaSemiId,
      teamAId: asiaSeed2?.id ?? null,
      teamBId: asiaSeed3?.id ?? null,
      winnerId: null,
      bestOf: 5,
      round: 0,
      slot: 0,
      bracketSide: "upper",
      roundName: "Semifinal da Ásia (Eliminatória)",
      nextMatchId: mAsiaFinalId,
    },
    {
      id: mAsiaFinalId,
      teamAId: asiaSeed1?.id ?? null,
      teamBId: null,
      winnerId: null,
      bestOf: 5,
      round: 1,
      slot: 0,
      bracketSide: "upper",
      roundName: "Final Continental da Ásia",
    },
    {
      id: mAmericasFinalId,
      teamAId: cblol?.id ?? null,
      teamBId: lcs?.id ?? null,
      winnerId: null,
      bestOf: 5,
      round: 1,
      slot: 1,
      bracketSide: "upper",
      roundName: "Final Continental das Américas",
    },
  ];

  // Fase 2: Mundial Intercontinental (6 Equipes — estrutura pronta para receber os 6 classificados!)
  const qf1Id = uid();
  const qf2Id = uid();
  const sf1Id = uid();
  const sf2Id = uid();
  const gfId = uid();

  const worldMatches: Phase["matches"] = [
    {
      id: qf1Id,
      teamAId: null,
      teamBId: null,
      winnerId: null,
      bestOf: 5,
      round: 0,
      slot: 0,
      bracketSide: "upper",
      roundName: "Quartas de Final",
      nextMatchId: sf2Id,
    },
    {
      id: qf2Id,
      teamAId: null,
      teamBId: null,
      winnerId: null,
      bestOf: 5,
      round: 0,
      slot: 1,
      bracketSide: "upper",
      roundName: "Quartas de Final",
      nextMatchId: sf1Id,
    },
    {
      id: sf1Id,
      teamAId: null,
      teamBId: null,
      winnerId: null,
      bestOf: 5,
      round: 1,
      slot: 0,
      bracketSide: "upper",
      roundName: "Semifinais",
      nextMatchId: gfId,
    },
    {
      id: sf2Id,
      teamAId: null,
      teamBId: null,
      winnerId: null,
      bestOf: 5,
      round: 1,
      slot: 1,
      bracketSide: "upper",
      roundName: "Semifinais",
      nextMatchId: gfId,
    },
    {
      id: gfId,
      teamAId: null,
      teamBId: null,
      winnerId: null,
      bestOf: 5,
      round: 2,
      slot: 0,
      bracketSide: "grand",
      roundName: "Grande Final Intercontinental",
    },
  ];

  return [
    {
      id: uid(),
      name: "Classificatórias Continentais",
      kind: "bracket",
      config: {
        kind: "bracket",
        slots: 5,
        type: "single",
        defaultBestOf: 5,
        finalBestOf: 5,
        bracketReset: false,
        mode: "auto",
      },
      matches: qualMatches,
      seededTeamIds: [asiaSeed1, asiaSeed2, asiaSeed3, cblol, lcs]
        .filter((t): t is Team => !!t)
        .map((t) => t.id),
      advanceCount: 4,
    },
    {
      id: uid(),
      name: "Mundial Intercontinental (6 Times)",
      kind: "bracket",
      config: {
        kind: "bracket",
        slots: 6,
        type: "single",
        defaultBestOf: 5,
        finalBestOf: 5,
        bracketReset: false,
        mode: "auto",
      },
      matches: worldMatches,
      directTeamIds: europeDirectIds,
      seededTeamIds: europeDirectIds,
    },
  ];
}

/**
 * Assim que as Classificatórias Continentais (Fase 1) terminam, preenche automaticamente
 * a Fase 2 (Mundial Intercontinental de 6 Equipes):
 * - 3 Campeões Continentais (Américas, Ásia, Europa) ordenados pelo Ranking Global:
 *   Top 2 entram direto nas Semifinais; o 3º campeão + os 3 vices disputam as Quartas de Final!
 */
export function populateIntercontinentalWorldPhase(
  c: Championship,
  career?: CareerLedger,
): Championship {
  if (!isIntercontinentalChampName(c.name) || c.phases.length < 2) return c;
  const qualPhase = c.phases[0];
  const worldPhase = c.phases[1];

  // Não sobrescreve a Fase 2 se já houver partidas decididas nela
  if (worldPhase.matches.some((m) => Boolean(m.winnerId))) return c;

  const asiaFinal = qualPhase.matches.find((m) => /final continental da ásia/i.test(m.roundName ?? ""));
  const americasFinal = qualPhase.matches.find((m) =>
    /final continental das américas/i.test(m.roundName ?? ""),
  );
  if (
    !asiaFinal?.winnerId ||
    !asiaFinal.teamAId ||
    !asiaFinal.teamBId ||
    !americasFinal?.winnerId ||
    !americasFinal.teamAId ||
    !americasFinal.teamBId
  ) {
    return c;
  }

  const byId = new Map(c.teams.map((t) => [t.id, t]));
  const asiaChampId = asiaFinal.winnerId;
  const asiaViceId = asiaFinal.winnerId === asiaFinal.teamAId ? asiaFinal.teamBId : asiaFinal.teamAId;
  const americasChampId = americasFinal.winnerId;
  const americasViceId =
    americasFinal.winnerId === americasFinal.teamAId ? americasFinal.teamBId : americasFinal.teamAId;

  const directEu = (worldPhase.directTeamIds ?? []).filter((id) => byId.has(id));
  const lecTeams =
    directEu.length >= 2
      ? directEu
      : c.teams
          .filter((t) => (t.region ?? "").trim().toUpperCase() === "LEC")
          .map((t) => t.id);
  const europeChampId = lecTeams[0];
  const europeViceId = lecTeams[1];
  if (!europeChampId || !europeViceId) return c;

  const champions = [
    { id: asiaChampId, continent: "asia" },
    { id: americasChampId, continent: "americas" },
    { id: europeChampId, continent: "europe" },
  ].sort((a, b) => teamRankingScore(byId.get(b.id), career) - teamRankingScore(byId.get(a.id), career));

  const vices = [
    { id: asiaViceId, continent: "asia" },
    { id: americasViceId, continent: "americas" },
    { id: europeViceId, continent: "europe" },
  ];

  const topChamp1 = champions[0]; // Melhor campeão continental -> Bye na Semifinal 1
  const topChamp2 = champions[1]; // 2º melhor campeão continental -> Bye na Semifinal 2
  const thirdChamp = champions[2]; // 3º campeão continental -> Quartas de Final 1

  // Evita confronto do mesmo continente nas Quartas de Final 1 sempre que possível
  const qf1OppIdx = Math.max(
    0,
    vices.findIndex((v) => v.continent !== thirdChamp.continent),
  );
  const qf1Opp = vices[qf1OppIdx];
  const remainingVices = vices.filter((_, i) => i !== qf1OppIdx);
  const qf2A = remainingVices[0];
  const qf2B = remainingVices[1];

  const qf1 = worldPhase.matches.find((m) => m.round === 0 && m.slot === 0);
  const qf2 = worldPhase.matches.find((m) => m.round === 0 && m.slot === 1);
  const sf1 = worldPhase.matches.find((m) => m.round === 1 && m.slot === 0);
  const sf2 = worldPhase.matches.find((m) => m.round === 1 && m.slot === 1);

  if (!qf1 || !qf2 || !sf1 || !sf2) return c;

  const updatedWorldMatches = worldPhase.matches.map((m) => {
    if (m.id === qf1.id) {
      return { ...m, teamAId: thirdChamp.id, teamBId: qf1Opp?.id ?? null };
    }
    if (m.id === qf2.id) {
      return { ...m, teamAId: qf2A?.id ?? null, teamBId: qf2B?.id ?? null };
    }
    if (m.id === sf1.id) {
      return { ...m, teamAId: topChamp1.id, teamBId: null };
    }
    if (m.id === sf2.id) {
      return { ...m, teamAId: topChamp2.id, teamBId: null };
    }
    return m;
  });

  const nextWorldPhase: Phase = {
    ...worldPhase,
    matches: updatedWorldMatches,
    seededTeamIds: [
      topChamp1.id,
      topChamp2.id,
      thirdChamp.id,
      qf1Opp?.id,
      qf2A?.id,
      qf2B?.id,
    ].filter((id): id is string => !!id),
  };

  return {
    ...c,
    phases: [qualPhase, nextWorldPhase, ...c.phases.slice(2)],
  };
}

export const MONTH_THEMES: Record<
  number,
  {
    title: string;
    subtitle: string;
    cycleBadge: string;
    cycleNumber: 1 | 2 | 3 | 4;
    icon: string;
    isSplitStage: boolean;
    splitLabel?: string;
  }
> = {
  1: {
    title: "Split 1 Regional · Início da Temporada",
    subtitle: "Abertura oficial do 1º Split das ligas regionais pelo mundo (LCK, LPL, LEC, LCS, CBLOL, LCP).",
    cycleBadge: "CICLO 1 · SPLIT 1",
    cycleNumber: 1,
    icon: "⚔️",
    isSplitStage: true,
    splitLabel: "Split 1 (Fase Regular)",
  },
  2: {
    title: "Split 1 Regional · Playoffs & Vagas",
    subtitle: "Finais do 1º Split regional: consagração dos campeões e classificação direta para o First Stand!",
    cycleBadge: "CICLO 1 · SPLIT 1",
    cycleNumber: 1,
    icon: "🏆",
    isSplitStage: true,
    splitLabel: "Split 1 (Playoffs)",
  },
  3: {
    title: "⚡ First Stand Tournament (Kickoff)",
    subtitle: "1º Internacional do ano! Disputado pelos campeões do Split 1 de cada região.",
    cycleBadge: "CICLO 1 · PÓS-SPLIT 1",
    cycleNumber: 1,
    icon: "⚡",
    isSplitStage: false,
  },
  4: {
    title: "Split 2 Regional · Início da 2ª Etapa",
    subtitle: "Início do 2º Split das ligas regionais, valendo as cobiçadas vagas no MSI e Rift Rivals.",
    cycleBadge: "CICLO 2 · SPLIT 2",
    cycleNumber: 2,
    icon: "🔥",
    isSplitStage: true,
    splitLabel: "Split 2 (Fase Regular)",
  },
  5: {
    title: "Split 2 Regional · Playoffs & Finais",
    subtitle: "Finais do 2º Split regional: campeões e vices carimbam o passaporte para o MSI!",
    cycleBadge: "CICLO 2 · SPLIT 2",
    cycleNumber: 2,
    icon: "🏆",
    isSplitStage: true,
    splitLabel: "Split 2 (Playoffs)",
  },
  6: {
    title: "👑 Mid-Season Invitational (MSI)",
    subtitle: "Primeiro Major do ano! O confronto global entre os melhores do Split 2 valendo vaga no Worlds.",
    cycleBadge: "CICLO 2 · PÓS-SPLIT 2",
    cycleNumber: 2,
    icon: "👑",
    isSplitStage: false,
  },
  7: {
    title: "⚔️ Rift Rivals & Início do Split 3",
    subtitle: "Duelo de rivalidades continentais (Rift Rivals) e abertura do 3º e decisivo Split do ano.",
    cycleBadge: "CICLO 2/3 · TRANSIÇÃO",
    cycleNumber: 3,
    icon: "⚔️",
    isSplitStage: true,
    splitLabel: "Split 3 (Início)",
  },
  8: {
    title: "Split 3 Regional (Finais) & Copas",
    subtitle: "Decisão do 3º Split regional, Global Masters e Supercopa Intercontinental com Bracket Reset.",
    cycleBadge: "CICLO 3 · SPLIT 3",
    cycleNumber: 3,
    icon: "🌐",
    isSplitStage: true,
    splitLabel: "Split 3 (Playoffs)",
  },
  9: {
    title: "🛡️ Copa dos Desafiantes & Finais de Vagas",
    subtitle: "Repescagem global para regiões emergentes somarem pontos e qualificatórias finais do Mundial.",
    cycleBadge: "CICLO 3 · PÓS-SPLIT 3",
    cycleNumber: 3,
    icon: "🛡️",
    isSplitStage: false,
  },
  10: {
    title: "🏆 World Championship · Fase Suíça",
    subtitle: "O ápice do ano! Play-In e Fase Suíça do Mundial reunindo os melhores dos 3 splits.",
    cycleBadge: "CICLO 3 · WORLDS",
    cycleNumber: 3,
    icon: "🏆",
    isSplitStage: false,
  },
  11: {
    title: "🏆 World Championship · Grande Final",
    subtitle: "Quartas, Semis e a Grande Final Mundial Bo5 para coroar o Campeão do Planeta.",
    cycleBadge: "CICLO 3 · WORLDS",
    cycleNumber: 3,
    icon: "👑",
    isSplitStage: false,
  },
  12: {
    title: "🌍 Copa do Mundo de Seleções & Offseason",
    subtitle: "Torneio de elite de fim de ano entre seleções nacionais (100% nativos por desempenho), além do mercado e Hall da Fama.",
    cycleBadge: "DEZEMBRO · SELEÇÕES",
    cycleNumber: 4,
    icon: "🌍",
    isSplitStage: false,
  },
};

/**
 * Normaliza a região de um campeonato para uma das 6 ligas oficiais ativas:
 * LCK, LPL, LEC, LCS, CBLOL, LCP.
 */
export function getChampionshipRegionNorm(c: Championship): string {
  if (c.region) {
    const n = normalizeRegion(c.region);
    if (n && n !== "OUTROS" && n !== "INT") return n;
  }
  const preset = detectLeaguePreset(c.name);
  if (preset) {
    return normalizeRegion(preset.defaultRegion);
  }
  const upper = c.name.toUpperCase();
  for (const reg of ["LCK", "LPL", "LEC", "LCS", "CBLOL", "LCP", "PCS"]) {
    if (upper.includes(reg)) return normalizeRegion(reg);
  }
  return "CBLOL";
}

/**
 * Encontra se um campeonato já existente corresponde a um evento oficial do circuito.
 */
export function matchChampionshipToCircuit(c: Championship): CircuitEventDef | undefined {
  const name = c.name.toLowerCase();
  for (const event of ANNUAL_CIRCUIT) {
    if (event.matchPatterns.some((pattern) => name.includes(pattern))) {
      return event;
    }
  }
  return undefined;
}

/**
 * Puxa estritamente os times qualificados para o campeonato internacional
 * baseado nos resultados do split correspondente e no ranking do Hall da Fama.
 */
export function pickInternationalTeams(
  allChampionships: Championship[],
  def: CircuitEventDef,
  career?: CareerLedger,
): Team[] {
  const picked: Team[] = [];
  const seenNames = new Set<string>();

  // Filtra apenas ligas regionais locais
  const regionalChamps = allChampionships.filter(
    (c) => c.internationalLevel !== "major" && c.internationalLevel !== "minor" && !c.isInternational,
  );

  // Mapeia por região oficial (LCK, LPL, LEC, LCS, CBLOL, LCP)
  // Se houver múltiplas edições, escolhe a do split correspondente (ex: ciclo 1 -> split 1)
  const regionMap = new Map<string, Championship>();
  for (const c of regionalChamps) {
    const regNorm = getChampionshipRegionNorm(c);
    if (!regNorm || regNorm === "OUTROS") continue;

    const current = regionMap.get(regNorm);
    if (!current) {
      regionMap.set(regNorm, c);
    } else {
      const targetLabel = `split ${def.cycle}`;
      const isTarget =
        (c.season ?? "").toLowerCase().includes(targetLabel) ||
        c.name.toLowerCase().includes(targetLabel);
      if (isTarget) {
        regionMap.set(regNorm, c);
      }
    }
  }

  // Extrai o ranking de cada liga regional usando seriesRanking
  const regionalRankings = new Map<string, Team[]>();
  for (const [reg, champ] of regionMap.entries()) {
    try {
      const ranked = seriesRanking(champ.phases, champ.teams, [
        ...(champ.serieB?.teams ?? []),
        ...(champ.formerTeams ?? []),
      ]);
      regionalRankings.set(reg, ranked.length > 0 ? ranked : champ.teams);
    } catch {
      regionalRankings.set(reg, champ.teams);
    }
  }

  // Tabela de vagas dinâmicas do Hall da Fama (vagas por região para MSI e Worlds)
  const slotTable = computeRegionSlots(career, "lol", Array.from(regionMap.keys()));

  // Lista ordenada das 6 regiões oficiais ativas
  const officialRegions = ["LCK", "LPL", "LEC", "LCS", "CBLOL", "LCP"];

  // ==========================================
  // REGRAS DE CLASSIFICAÇÃO ESPECÍFICAS:
  // ==========================================
  if (def.id === "first-stand") {
    // ⚡ FIRST STAND: Estritamente o #1 (Campeão) de cada liga regional ativa!
    for (const reg of officialRegions) {
      const ranking = regionalRankings.get(reg);
      if (ranking && ranking.length > 0) {
        const champ = ranking[0];
        if (!seenNames.has(champ.name.toLowerCase().trim())) {
          seenNames.add(champ.name.toLowerCase().trim());
          picked.push({
            ...champ,
            id: uid(),
            region: champ.region || reg,
          });
        }
      }
    }
  } else if (def.id === "msi") {
    // 👑 MSI: Vagas dinâmicas calculadas pelo Hall da Fama (computeRegionSlots)!
    const officialRanking = getOfficialRegionRanking(career, "lol");
    for (const reg of officialRegions) {
      const ranking = regionalRankings.get(reg);
      if (!ranking || ranking.length === 0) continue;
      const quota =
        slotTable.get(reg)?.msi ??
        (officialRanking.find((r) => r.region === reg)?.msiSlots ?? 1);
      const toTake = ranking.slice(0, quota);
      for (const team of toTake) {
        if (!seenNames.has(team.name.toLowerCase().trim())) {
          seenNames.add(team.name.toLowerCase().trim());
          picked.push({
            ...team,
            id: uid(),
            region: team.region || reg,
          });
        }
      }
    }
  } else if (def.id === "rift-rivals") {
    // ⚔️ RIFT RIVALS: Top 2 de cada uma das 6 ligas regionais
    for (const reg of officialRegions) {
      const ranking = regionalRankings.get(reg);
      if (!ranking || ranking.length === 0) continue;
      const toTake = ranking.slice(0, 2);
      for (const team of toTake) {
        if (!seenNames.has(team.name.toLowerCase().trim())) {
          seenNames.add(team.name.toLowerCase().trim());
          picked.push({
            ...team,
            id: uid(),
            region: team.region || reg,
          });
        }
      }
    }
  } else if (def.id === "global-masters" || def.id === "supercopa") {
    // 🌐 GLOBAL MASTERS & 👑 SUPERCOPA: Exatamente 8 equipes
    // #1 de cada uma das 6 regiões + #2 das 2 regiões com maior pontuação no Hall da Fama
    for (const reg of officialRegions) {
      const ranking = regionalRankings.get(reg);
      if (ranking && ranking.length > 0) {
        const t = ranking[0];
        if (!seenNames.has(t.name.toLowerCase().trim())) {
          seenNames.add(t.name.toLowerCase().trim());
          picked.push({ ...t, id: uid(), region: t.region || reg });
        }
      }
    }
    // As 2 vagas extras vão para as 2 melhores regiões do ranking
    const officialRanking = getOfficialRegionRanking(career, "lol");
    const sortedByPower = officialRanking.map((r) => r.region);
    for (const reg of sortedByPower) {
      if (picked.length >= 8) break;
      const ranking = regionalRankings.get(reg);
      if (ranking && ranking.length > 1) {
        const t2 = ranking[1];
        if (!seenNames.has(t2.name.toLowerCase().trim())) {
          seenNames.add(t2.name.toLowerCase().trim());
          picked.push({ ...t2, id: uid(), region: t2.region || reg });
        }
      }
    }
  } else if (def.id === "underdogs-cup") {
    // 🛡️ COPA DOS DESAFIANTES: 4 vagas para as regiões Major (Top 2 do ranking) e 2 para as demais
    const officialRanking = getOfficialRegionRanking(career, "lol");
    for (const reg of officialRegions) {
      const ranking = regionalRankings.get(reg);
      if (!ranking || ranking.length === 0) continue;
      const isMajor = officialRanking.find((r) => r.region === reg)?.isTop2 ?? false;
      const toTake = ranking.slice(0, isMajor ? 4 : 2);
      for (const team of toTake) {
        if (!seenNames.has(team.name.toLowerCase().trim())) {
          seenNames.add(team.name.toLowerCase().trim());
          picked.push({
            ...team,
            id: uid(),
            region: team.region || reg,
          });
        }
      }
    }
  } else if (def.id === "global-open-64") {
    // 🌍 COPA GLOBAL DE CLUBES (32 TIMES PELO RANKING GLOBAL DE CLUBES):
    // Classificação independente de títulos locais — entram os 32 melhores do Ranking de Clubes!
    // #1–#8 vão direto pro Stage 3 · #9–#16 vão direto pro Stage 2 · #17–#32 abrem no Stage 1.
    const poolByName = new Map<string, Team>();

    const registerCandidate = (team: Team, fallbackReg: string) => {
      const k = team.name.toLowerCase().trim();
      if (!k || poolByName.has(k)) return;
      poolByName.set(k, {
        ...team,
        id: uid(),
        region: team.region || fallbackReg,
        logo: team.logo || getOfficialLogo(team.name, "lol"),
      });
    };

    // 1. Coleta todos os clubes das ligas ativas (Série A e Série B)
    for (const c of allChampionships) {
      if ((c.game ?? "lol") !== "lol") continue;
      if (/copa do mundo|world cup|seleções|selecoes/i.test(c.name ?? "")) continue;
      const reg = normalizeRegion(c.region ?? "");
      for (const t of [...c.teams, ...(c.serieB?.teams ?? [])]) {
        registerCandidate(t, reg);
      }
    }

    // 2. Complementa com clubes reais do banco global (REAL_ROSTERS) caso haja menos de 32
    if (poolByName.size < 32) {
      for (const [reg, list] of Object.entries(REAL_ROSTERS)) {
        for (const st of list) {
          registerCandidate(
            {
              id: uid(),
              name: st.name,
              tag: st.name.replace(/[^A-Za-z0-9]/g, "").slice(0, 3).toUpperCase() || "CLB",
              region: reg,
              players: st.players.filter((p) => !p.sub).map((p) => p.ign),
            },
            reg,
          );
        }
      }
    }

    const careerTable = career?.lol ?? {};
    const rankScore = (t: Team): number => {
      const entry = careerTable[t.name.toLowerCase().trim()];
      if (entry) {
        return (
          (entry.points ?? 0) * 10 +
          (entry.rating ?? 50) * 4 +
          (entry.titles ?? 0) * 120 +
          (entry.wins ?? 0) * 2
        );
      }
      // Fallback caso o clube ainda não tenha histórico no ranking: usa força do elenco
      return (rosterStrength(ensureRoster(t)) ?? 55) * 3;
    };

    const sortedTop32 = Array.from(poolByName.values())
      .sort((a, b) => rankScore(b) - rankScore(a) || a.name.localeCompare(b.name))
      .slice(0, 32);

    for (const t of sortedTop32) {
      seenNames.add(t.name.toLowerCase().trim());
      picked.push(t);
    }
  } else if (def.id === "worlds") {
    // 🏆 WORLDS: Vagas dinâmicas por região do Hall da Fama + bônus de +1 vaga ao campeão do MSI!
    const officialRanking = getOfficialRegionRanking(career, "lol");
    const msiBonus = getMsiChampionBonusRegion(career, allChampionships, "lol");
    for (const reg of officialRegions) {
      const ranking = regionalRankings.get(reg);
      if (!ranking || ranking.length === 0) continue;
      const baseQuota =
        slotTable.get(reg)?.worlds ??
        (officialRanking.find((r) => r.region === reg)?.worldsSlots ?? 2);
      const quota = msiBonus && msiBonus.region === reg ? baseQuota + 1 : baseQuota;
      const toTake = ranking.slice(0, quota);
      for (const team of toTake) {
        if (!seenNames.has(team.name.toLowerCase().trim())) {
          seenNames.add(team.name.toLowerCase().trim());
          picked.push({
            ...team,
            id: uid(),
            region: team.region || reg,
          });
        }
      }
    }
  }

  return picked;
}

/**
 * Cria um objeto completo de campeonato baseado na definição oficial do circuito,
 * nos classificados do split correspondente e gera TODAS as fases, chaves, grupos e confrontos prontos.
 */
export function isCopaGlobalChampName(name?: string | null): boolean {
  return /rift masters|copa global|global open|64 times|grand slam/i.test(name ?? "");
}

/**
 * Detecta qualquer campeonato com 3 fases suíças consecutivas (Stage 1 → Stage 2 → Stage 3),
 * independente do nome ou do jogo (LoL ou CS2), com ou sem Playoffs depois.
 */
export function isThreeStageSwissFormat(
  phases?: Array<{ kind: Phase["kind"] }> | null,
): boolean {
  return (
    !!phases &&
    phases.length >= 3 &&
    phases[0]?.kind === "swiss" &&
    phases[1]?.kind === "swiss" &&
    phases[2]?.kind === "swiss"
  );
}

/**
 * Ordena os times pelo Ranking Global de Clubes (pontos → rating → títulos → força do elenco → nome)
 * para distribuir os seeds de campeonatos de 3 Stages (#1–#8 Stage 3, #9–#16 Stage 2, #17+ Stage 1).
 */
export function sortTeamsByGlobalRank(
  teams: Team[],
  career?: CareerLedger,
  game: GameId = "lol",
): Team[] {
  const ledger = career?.[game] ?? {};
  return [...teams].sort((a, b) => {
    const la = ledger[a.name.trim().toLowerCase()];
    const lb = ledger[b.name.trim().toLowerCase()];
    return (
      (lb?.points ?? 0) - (la?.points ?? 0) ||
      (lb?.rating ?? 50) - (la?.rating ?? 50) ||
      (lb?.titles ?? 0) - (la?.titles ?? 0) ||
      (rosterStrength(b.roster) ?? 0) - (rosterStrength(a.roster) ?? 0) ||
      a.name.localeCompare(b.name)
    );
  });
}

/**
 * Monta qualquer campeonato de 3 Stages Suíços preservando os nomes e configurações das fases
 * escolhidas pelo usuário (Bo1/Bo3/Bo5, vitórias/derrotas, playoffs), dividindo os times:
 * - Stage 1: #17–#32 (ou metade inferior quando < 24 times) jogam a primeira fase
 * - Stage 2: #9–#16 aguardam em `directTeamIds` + classificados do Stage 1
 * - Stage 3: #1–#8 aguardam em `directTeamIds` + classificados do Stage 2
 * - Fases seguintes (ex.: Playoffs): começam vazias esperando os classificados do Stage 3
 */
export function buildThreeStageSwissPhases(
  draftPhases: Array<{
    id?: string;
    name: string;
    kind: Phase["kind"];
    config: PhaseConfig;
    banner?: string;
  }>,
  teams: Team[],
  career?: CareerLedger,
  game: GameId = "lol",
): { sortedTeams: Team[]; phases: Phase[] } {
  const sortedTeams = sortTeamsByGlobalRank(teams, career, game);
  const total = sortedTeams.length;
  const topCount = total >= 24 ? 8 : Math.floor(total / 4);
  const midCount = total >= 24 ? 8 : Math.floor(total / 4);

  const topIds = sortedTeams.slice(0, topCount).map((t) => t.id);
  const midIds = sortedTeams.slice(topCount, topCount + midCount).map((t) => t.id);
  const stage1Ids = sortedTeams.slice(topCount + midCount).map((t) => t.id);

  const stage1Advance = Math.max(2, Math.min(8, Math.floor(stage1Ids.length / 2)));
  const stage2Total = midIds.length + stage1Advance;
  const stage2Advance = Math.max(2, Math.min(8, Math.floor(stage2Total / 2)));
  const stage3Total = topIds.length + stage2Advance;
  const stage3Advance = Math.max(2, Math.min(8, Math.floor(stage3Total / 2)));

  const phases: Phase[] = draftPhases.map((dp, idx) => {
    const id = dp.id || uid();
    if (idx === 0) {
      return {
        id,
        name: dp.name,
        kind: dp.kind,
        config: dp.config,
        matches: stage1Ids.length >= 2 ? buildPhaseMatches(dp.config, stage1Ids, []) : [],
        seededTeamIds: stage1Ids,
        directTeamIds: undefined,
        advanceCount: stage1Advance,
        banner: dp.banner,
      };
    }
    if (idx === 1) {
      return {
        id,
        name: dp.name,
        kind: dp.kind,
        config: dp.config,
        matches: [],
        seededTeamIds: [],
        directTeamIds: midIds,
        advanceCount: stage2Advance,
        banner: dp.banner,
      };
    }
    if (idx === 2) {
      return {
        id,
        name: dp.name,
        kind: dp.kind,
        config: dp.config,
        matches: [],
        seededTeamIds: [],
        directTeamIds: topIds,
        advanceCount: stage3Advance,
        banner: dp.banner,
      };
    }
    const config =
      dp.config.kind === "bracket"
        ? adaptPlayoffConfig(dp.config, stage3Advance)
        : dp.config;
    return {
      id,
      name: dp.name,
      kind: dp.kind,
      config,
      matches: [],
      seededTeamIds: [],
      directTeamIds: undefined,
      banner: dp.banner,
    };
  });

  return { sortedTeams, phases };
}

/**
 * Monta as 4 fases oficiais da Copa Global de Clubes (3 Stages Suíços + Playoffs 8):
 * - Stage 1: #17–#32 do Ranking (16 times, avançam 8)
 * - Stage 2: #9–#16 esperando (`directTeamIds`) + 8 do Stage 1 = 16 times (avançam 8)
 * - Stage 3: #1–#8 esperando (`directTeamIds`) + 8 do Stage 2 = 16 times (avançam 8)
 * - Playoffs: Mata-Mata 8 times (Quartas → Semis → Grande Final MD5)
 */
export function buildCopaGlobalClubCupPhases(teams: Team[]): Phase[] {
  const total = teams.length;
  const topCount = total >= 24 ? 8 : Math.floor(total / 4);
  const midCount = total >= 24 ? 8 : Math.floor(total / 4);
  const top8Ids = teams.slice(0, topCount).map((t) => t.id);
  const mid8Ids = teams.slice(topCount, topCount + midCount).map((t) => t.id);
  const stage1Ids = teams.slice(topCount + midCount, 32).map((t) => t.id);

  const stage1Config: PhaseConfig = {
    kind: "swiss",
    winsToAdvance: 3,
    lossesToEliminate: 3,
    defaultBestOf: 1,
  };
  const stage2Config: PhaseConfig = {
    kind: "swiss",
    winsToAdvance: 3,
    lossesToEliminate: 3,
    defaultBestOf: 1,
  };
  const stage3Config: PhaseConfig = {
    kind: "swiss",
    winsToAdvance: 3,
    lossesToEliminate: 3,
    defaultBestOf: 1,
  };
  const playoffConfig: PhaseConfig = {
    kind: "bracket",
    slots: 8,
    type: "single",
    defaultBestOf: 5,
    finalBestOf: 5,
    bracketReset: false,
    mode: "auto",
  };

  return [
    {
      id: uid(),
      name: "Stage 1 · Fase Suíça (#17–#32)",
      kind: "swiss",
      config: stage1Config,
      matches: stage1Ids.length >= 2 ? buildPhaseMatches(stage1Config, stage1Ids, []) : [],
      seededTeamIds: stage1Ids,
      advanceCount: 8,
    },
    {
      id: uid(),
      name: "Stage 2 · Fase Suíça (#9–#16 + 8)",
      kind: "swiss",
      config: stage2Config,
      matches: [],
      seededTeamIds: [],
      directTeamIds: mid8Ids,
      advanceCount: 8,
    },
    {
      id: uid(),
      name: "Stage 3 · Fase Suíça (Top 8 + 8)",
      kind: "swiss",
      config: stage3Config,
      matches: [],
      seededTeamIds: [],
      directTeamIds: top8Ids,
      advanceCount: 8,
    },
    {
      id: uid(),
      name: "Playoffs · Mata-Mata (8 Times)",
      kind: "bracket",
      config: playoffConfig,
      matches: [],
      seededTeamIds: [],
    },
  ];
}

export function buildChampionshipFromCircuitDef(
  def: CircuitEventDef,
  year: number,
  existingChampionships: Championship[],
  career?: CareerLedger,
): Championship {
  const teams = pickInternationalTeams(existingChampionships, def, career);
  const fullName = `${def.name} ${year}`;

  if (def.id === "global-open-64") {
    const venue = pickInternationalHost(fullName, "lol", `${year}`, career);
    return {
      id: uid(),
      name: fullName,
      game: "lol",
      region: "Internacional",
      season: `${year}`,
      logo: def.logo,
      accentColor: def.accentColor,
      teams,
      phases: buildCopaGlobalClubCupPhases(teams),
      countsTowardsRanking: true,
      internationalLevel: def.level,
      isInternational: true,
      scheduledMonth: def.month,
      ...venue,
      updatedAt: Date.now(),
    };
  }

  const draftPhases = def.buildPhases().map((p) => ({
    id: uid(),
    name: p.name,
    kind: p.kind,
    config: p.config,
  }));

  const plan = planInternationalField({
    teams,
    phases: draftPhases,
    game: "lol",
    career,
    fallbackRegion: "Internacional",
    championshipName: fullName,
  });

  const structure = plan.active ? playInStructure(plan.playInSlots, plan.qualifiersToMain) : null;

  const phases: Phase[] = draftPhases.map((dp, phaseIndex) => {
    let teamIdsForPhase: string[] = [];
    let reservedSlots = 0;
    if (plan.active) {
      if (phaseIndex === plan.playInPhaseIndex) teamIdsForPhase = plan.playInTeamIds;
      else if (phaseIndex === plan.mainPhaseIndex) {
        teamIdsForPhase = plan.directTeamIds;
        reservedSlots = plan.qualifiersToMain;
      }
    } else if (phaseIndex === 0) {
      teamIdsForPhase = teams.map((t) => t.id);
    }

    const isIntlPlayIn = plan.active && phaseIndex === plan.playInPhaseIndex;
    const isIntlMain = plan.active && phaseIndex === plan.mainPhaseIndex;
    const playInEmpty = isIntlPlayIn && teamIdsForPhase.length === 0;

    const phaseConfig = isIntlPlayIn && structure ? structure.config : dp.config;
    const config = adaptPlayoffConfig(phaseConfig, teamIdsForPhase.length + reservedSlots);
    const groups =
      config.kind === "groups"
        ? createGroupsForTeams(config, teamIdsForPhase)
        : [];

    const built = playInEmpty
      ? []
      : buildPhaseMatches(config, teamIdsForPhase, groups, reservedSlots);
    const matches =
      isIntlPlayIn && structure?.deciderLabel
        ? renameDecider(built, structure.deciderLabel)
        : built;

    return {
      id: dp.id,
      name: dp.name,
      kind:
        isIntlPlayIn && structure
          ? structure.kind === "groups"
            ? "groups"
            : "bracket"
          : dp.kind,
      config,
      groups: config.kind === "groups" ? groups : undefined,
      matches,
      seededTeamIds: teamIdsForPhase,
      directTeamIds: isIntlMain ? plan.directTeamIds : undefined,
      advanceCount: isIntlPlayIn ? (playInEmpty ? 0 : plan.qualifiersToMain) : undefined,
      internationalPlayIn: isIntlPlayIn ? true : undefined,
      skipped: playInEmpty ? true : undefined,
    };
  });

  const venue = pickInternationalHost(fullName, "lol", `${year}`, career);

  return {
    id: uid(),
    name: fullName,
    game: "lol",
    region: "Internacional",
    season: `${year}`,
    logo: def.logo,
    accentColor: def.accentColor,
    teams,
    phases,
    countsTowardsRanking: true,
    internationalLevel: def.level,
    scheduledMonth: def.month,
    ...venue,
    updatedAt: Date.now(),
  };
}

/**
 * Avança um campeonato internacional (Worlds, MSI, First Stand, etc.) para uma nova edição:
 * - Arquiva o campeão atual no histórico da edição
 * - Avança o label da temporada (ex.: "2025" → "2026")
 * - Limpa os times e as fases para o usuário puxar os novos classificados manualmente
 * - Mantém o mesmo ID, formato e histórico acumulado intocados
 *
 * NÃO faz auto-pull de times — o usuário escolhe os classificados via UI.
 */
export function advanceInternationalEdition(
  c: Championship,
): Championship {
  const archived = archiveCompletedChampions(c);
  const nextSeason = nextSeasonLabel(c.season);
  const nextVenue = pickInternationalHost(
    c.name,
    (c.game ?? "lol") as GameId,
    nextSeason,
  );

  // Preserva o formato exato (grupos, fases, regras) mas limpa os confrontos e times
  const freshPhases = buildFreshPhases(archived.phases, []);

  return {
    ...archived,
    id: c.id,          // Mantém o ID original — sem duplicar na tela inicial
    season: nextSeason,
    ...nextVenue,
    teams: [],         // Vazio: usuário puxa os classificados manualmente
    formerTeams: [
      ...(c.teams ?? []),
      ...(c.formerTeams ?? []),
    ],
    phases: freshPhases,
    history: archived.history ?? [],
    updatedAt: Date.now(),
  };
}

function matchesCircuitDef(champName: string, def: CircuitEventDef): boolean {
  const lower = champName.toLowerCase();
  // Nunca confundir "Supercopa Intercontinental" (oculta) com a nova "Copa Intercontinental" oficial!
  if (def.id === "intercontinental" && lower.includes("supercopa")) return false;
  return (
    def.matchPatterns.some((p) => lower.includes(p)) ||
    lower.includes(def.shortName.toLowerCase()) ||
    lower.includes(def.name.toLowerCase())
  );
}

/**
 * Reconstrói o histórico de campeões de um torneio internacional a partir dos
 * títulos reais já conquistados no simulador (`career.titles`).
 */
function buildHistoryFromCareerTitles(
  def: CircuitEventDef,
  career?: CareerLedger,
): ChampionHistoryEntry[] {
  const titles = (career?.titles ?? []).filter(
    (t) => (t.game ?? "lol") === "lol" && matchesCircuitDef(t.champName || "", def),
  );
  const seen = new Set<string>();
  const out: ChampionHistoryEntry[] = [];
  for (const t of titles) {
    const splitLabel = (t.label || "Edição Oficial").trim();
    const key = `${splitLabel.toLowerCase()}:::${t.teamName.trim().toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: uid(),
      teamName: t.teamName,
      teamTag: t.teamTag || t.teamName.slice(0, 3).toUpperCase(),
      teamLogo: t.teamLogo || getOfficialLogo(t.teamName, "lol"),
      splitLabel,
      savedAt: t.at || new Date().toISOString(),
    });
  }
  return out.sort(
    (a, b) => new Date(b.savedAt).getTime() - new Date(a.savedAt).getTime(),
  );
}

function mergeHistoryLists(
  existing: ChampionHistoryEntry[] = [],
  fromCareer: ChampionHistoryEntry[],
): ChampionHistoryEntry[] {
  const merged = [...existing];
  const seen = new Set(
    merged.map(
      (h) => `${(h.splitLabel || "").trim().toLowerCase()}:::${h.teamName.trim().toLowerCase()}`,
    ),
  );
  for (const item of fromCareer) {
    const k = `${(item.splitLabel || "").trim().toLowerCase()}:::${item.teamName.trim().toLowerCase()}`;
    if (seen.has(k)) continue;
    seen.add(k);
    merged.push(item);
  }
  return merged;
}

/**
 * Garante que todos os campeonatos internacionais oficiais do LoL existam por padrão
 * (prontos para só puxar os times e avançar edições), puxando o histórico real
 * de campeões que já existe no Hall da Fama (`career.titles`).
 */
export function ensureDefaultLoLInternationalChampionships(
  existing: Championship[],
  career?: CareerLedger,
  year = 2026,
): Championship[] {
  const result = [...existing];
  const lolChamps = result.filter((c) => (c.game ?? "lol") === "lol");

  // Torneios secundários removidos da criação automática na tela principal
  // (continuam no circuito/histórico se já existirem, mas não são recriados no F5).
  const SKIP_AUTO_SEED_IDS = new Set([
    "rift-rivals",
    "global-masters",
    "supercopa",
    "global-open-64",
    "underdogs-cup",
  ]);

  for (const def of ANNUAL_CIRCUIT) {
    const careerHistory = buildHistoryFromCareerTitles(def, career);
    const existingIdx = result.findIndex(
      (c) => (c.game ?? "lol") === "lol" && matchesCircuitDef(c.name, def),
    );

    if (existingIdx >= 0) {
      const cur = result[existingIdx];
      if (careerHistory.length > 0) {
        result[existingIdx] = {
          ...cur,
          history: mergeHistoryLists(cur.history, careerHistory),
        };
      }
      continue;
    }

    if (SKIP_AUTO_SEED_IDS.has(def.id)) continue;

    // Cria o torneio internacional oficial configurado, pronto para o usuário puxar os times
    const fullName = `${def.name} ${year}`;
    const phases: Phase[] = def.buildPhases().map((p) => ({
      id: uid(),
      name: p.name,
      kind: p.kind,
      config: adaptPlayoffConfig(p.config, 0),
      matches: [],
      seededTeamIds: [],
    }));
    const venue = pickInternationalHost(fullName, "lol", `${year}`, career);
    const created: Championship = {
      id: uid(),
      name: fullName,
      game: "lol",
      region: "Internacional",
      season: `${year}`,
      logo: def.logo,
      accentColor: def.accentColor,
      teams: [],
      phases,
      countsTowardsRanking: def.id !== "world-cup",
      internationalLevel: def.level,
      isInternational: true,
      scheduledMonth: def.month,
      history: careerHistory,
      ...venue,
      updatedAt: def.id === "intercontinental" ? Date.now() + 1000 : Date.now() - lolChamps.length,
    };
    result.push(created);
  }

  return result;
}
