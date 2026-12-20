import type {
  Championship,
  Group,
  GroupsConfig,
  Phase,
  PlayoffsConfig,
  Team,
} from "../types";
import { REAL_ROSTERS } from "../real-rosters";
import { playerFromScout } from "../players";
import { getOfficialLogo } from "../official-logos";
import { buildPhaseMatches } from "../generate";

export const LOL_STARTER_SEED_FLAG = "lol-esports-sim:lol-starter-seeded-v1";
export const ONBOARDING_DISMISSED_KEY = "lol-esports-sim:onboarding-dismissed-v1";

export interface OnboardingRuleCard {
  id: string;
  title: string;
  body: string;
}

export const ONBOARDING_RULES_GUIDE: OnboardingRuleCard[] = [
  {
    id: "rule_ranking",
    title: "Ranking Global & Prestígio",
    body: "Ligas locais e torneios internacionais atualizam o ranking a cada edição. Eventos internacionais (MSI e Worlds) pesam o triplo — clubes em má fase perdem pontos automaticamente.",
  },
  {
    id: "rule_imports",
    title: "Imports, Contratos & Elencos",
    body: "Ligas regionais respeitam o limite de até 2 jogadores estrangeiros (imports). Elencos controlados manualmente nunca são sobrescritos ao carregar ou compactar o save.",
  },
  {
    id: "rule_modes",
    title: "Simulador Rápido vs Carreira Manager",
    body: "No Simulador você abre uma liga e simula rodadas ou finais ao vivo imediatamente. No Modo Carreira (/manager) você negocia contratos, enfrenta pressão da diretoria, coletivas e táticas por mapa.",
  },
];

/**
 * Monta uma liga LoL pronta para jogar (CBLOL — 8 clubes reais, elencos completos e confrontos sorteados)
 * para eliminar a tela vazia no primeiro acesso, sem jamais tocar em CS2 nem sobrescrever saves existentes.
 */
export function buildStarterLoLChampionship(now = Date.now()): Championship {
  const cblolCatalog = (REAL_ROSTERS.CBLOL ?? []).slice(0, 8);
  const colors = [
    "#e11d48",
    "#16a34a",
    "#2563eb",
    "#d97706",
    "#9333ea",
    "#0891b2",
    "#dc2626",
    "#ca8a04",
  ];

  const teams: Team[] = cblolCatalog.map((entry, idx) => {
    const teamId = `starter_cblol_t${idx + 1}`;
    const roster = entry.players.map((p) => playerFromScout(p));
    const tag =
      entry.name
        .replace(/[^A-Za-z0-9]/g, "")
        .slice(0, 3)
        .toUpperCase() || `T${idx + 1}`;
    return {
      id: teamId,
      name: entry.name,
      tag,
      color: colors[idx % colors.length],
      logo: getOfficialLogo(entry.name),
      region: "CBLOL",
      roster,
      synergy: 20,
      culture: 64,
    };
  });

  const teamIds = teams.map((t) => t.id);

  const regularGroups: Group[] = [
    {
      id: "starter_cblol_g1",
      name: "CBLOL — Fase Regular",
      teamIds,
    },
  ];
  const regularConfig: GroupsConfig = {
    kind: "groups",
    groupCount: 1,
    doubleRoundRobin: true,
    bestOf: 1,
    qualifiersPerGroup: 4,
    format: "round-robin",
  };
  const regularPhase: Phase = {
    id: "starter_cblol_p1",
    name: "Fase Regular",
    kind: "groups",
    config: regularConfig,
    groups: regularGroups,
    matches: buildPhaseMatches(regularConfig, teamIds, regularGroups),
    seededTeamIds: teamIds,
  };

  const playoffsConfig: PlayoffsConfig = {
    kind: "bracket",
    slots: 4,
    type: "double",
    defaultBestOf: 5,
    finalBestOf: 5,
    bracketReset: false,
  };
  const playoffsPhase: Phase = {
    id: "starter_cblol_p2",
    name: "Playoffs — Mata-Mata",
    kind: "bracket",
    config: playoffsConfig,
    matches: [],
  };

  return {
    id: "starter_cblol_2026_s1",
    game: "lol",
    name: "CBLOL 2026",
    season: "Split 1 (Início Rápido)",
    region: "CBLOL",
    logo: getOfficialLogo("CBLOL"),
    teams,
    phases: [regularPhase, playoffsPhase],
    updatedAt: now + 5000,
    isInternational: false,
    internationalLevel: "none",
    history: [],
  };
}

/**
 * Só injeta o CBLOL inicial se `guidedOnboarding` estiver ligado E o usuário ainda não possuir
 * nenhuma liga LoL com times cadastrados. Nunca altera CS2 nem saves já povoados.
 */
export function ensureStarterLoLChampionship(
  championships: Championship[],
  enabled: boolean,
): { championships: Championship[]; added: boolean } {
  if (!enabled) return { championships, added: false };
  const hasPlayableLoL = championships.some(
    (c) => (c.game ?? "lol") === "lol" && c.teams.length >= 2,
  );
  if (hasPlayableLoL) return { championships, added: false };
  const starter = buildStarterLoLChampionship();
  return {
    championships: [starter, ...championships],
    added: true,
  };
}
