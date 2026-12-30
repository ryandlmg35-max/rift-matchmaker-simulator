import type { BestOf, HeadCoach, MatchMvp, Player, PlayerRole, Team } from "./types";
import { getResolvedAttrs, pickStarters } from "./players";
import { ensureTeamCoach } from "./coaches";
import {
  CHAMPIONS_BY_ROLE,
  COMP_LABELS,
  championPowerAtMinute,
  compMatchupEdge,
  type ChampionDef,
  type CompArchetype,
} from "./champions";

export type TacticalCall = "neutral" | "early" | "scaling" | "star" | "mental";

export interface MatchEngineContext {
  rosterA?: Player[];
  rosterB?: Player[];
  teamA?: Team;
  teamB?: Team;
  isIntl?: boolean;
  isPlayoff?: boolean;
  isFinal?: boolean;
  isEliteEvent?: boolean;
  formA?: number;
  formB?: number;
  gameNumber?: number;
  scoreA?: number;
  scoreB?: number;
  needed?: number;
  isEliminationGame?: boolean;
  lastWinner?: "a" | "b";
  /** Campeões MVP/dominantes do mapa anterior que sofrem target-ban na adaptação de série. */
  seriesBansA?: string[];
  seriesBansB?: string[];
  tacticA?: TacticalCall;
  tacticB?: TacticalCall;
  /** Bônus psicológico pontual (ex.: Trash Talk pré-jogo no modo Ao Vivo). */
  psychBonusA?: number;
  psychBonusB?: number;
  /** Preparo / momento do dia na série (ex.: leitura de meta ou dia mágico de zebra). */
  seriesMomentumA?: number;
  seriesMomentumB?: number;
}

export interface PlayerBoxscore {
  playerId?: string;
  ign: string;
  role: PlayerRole;
  champion: string;
  kills: number;
  deaths: number;
  assists: number;
  cs: number;
  gold: number;
  level: number;
  items: number;
  rating: number;
  isMvp: boolean;
}

export interface LiveMapEvent {
  minute: number;
  atStep: number;
  timeLabel: string;
  side: "A" | "B" | "neutral";
  kind:
    | "draft"
    | "first_blood"
    | "solo_kill"
    | "gank"
    | "objective"
    | "tower"
    | "pickoff"
    | "shutdown"
    | "baron"
    | "steal"
    | "teamfight"
    | "elder"
    | "inhib"
    | "nexus";
  text: string;
  important?: boolean;
}

export interface LivePlayerSnapshot {
  ign: string;
  role: PlayerRole;
  champion: string;
  kills: number;
  deaths: number;
  assists: number;
  cs: number;
  gold: number;
  level: number;
  items: number;
}

export interface LiveMapSnapshot {
  step: number;
  clockMins: number;
  killsA: number;
  killsB: number;
  goldA: number;
  goldB: number;
  goldDiffA: number;
  towersA: number;
  towersB: number;
  drakesA: number;
  drakesB: number;
  baronsA: number;
  baronsB: number;
  liveProbA: number;
  playersA: LivePlayerSnapshot[];
  playersB: LivePlayerSnapshot[];
}

export interface SimulatedMapOutcome {
  winner: "a" | "b";
  durationMin: number;
  killsA: number;
  killsB: number;
  goldA: number;
  goldB: number;
  goldDiffA: number;
  towersA: number;
  towersB: number;
  inhibsA: number;
  inhibsB: number;
  drakesA: number;
  drakesB: number;
  grubsA: number;
  grubsB: number;
  baronsA: number;
  baronsB: number;
  eldersA: number;
  eldersB: number;
  soulWinner?: "a" | "b";
  soulType: string;
  blueSide: "a" | "b";
  compA: CompArchetype;
  compB: CompArchetype;
  compLabelA: string;
  compLabelB: string;
  bansA: string[];
  bansB: string[];
  draftEdgeA: number;
  wasComeback: boolean;
  wasUpset: boolean;
  hadBaronSteal: boolean;
  hadElderFight: boolean;
  mvpId?: string;
  mvpIgn: string;
  mvpRole: PlayerRole;
  mvpChampion: string;
  mvpKda: string;
  mvpRating: number;
  summary: string;
  playersA: PlayerBoxscore[];
  playersB: PlayerBoxscore[];
  events: LiveMapEvent[];
  snapshots: LiveMapSnapshot[];
}

export interface SimulatedSeriesReport {
  a: number;
  b: number;
  winner: "a" | "b";
  teamATag: string;
  teamBTag: string;
  teamAName: string;
  teamBName: string;
  maps: SimulatedMapOutcome[];
  mvp?: MatchMvp;
}

interface ActivePlayer {
  id?: string;
  ign: string;
  role: PlayerRole;
  teamSide: "a" | "b";
  champion: ChampionDef;
  mechanics: number;
  gameIq: number;
  clutch: number;
  consistency: number;
  aggression: number;
  adaptability: number;
  intlExperience: number;
  mentality: number;
  /** Oscilação individual do jogador neste mapa (dia iluminado ou apagão). */
  dayForm: number;
  /** Conforto com o campeão escolhido no draft (-4 a +4). */
  champComfort: number;
  /** Estado em tempo real dentro da partida */
  kills: number;
  deaths: number;
  assists: number;
  cs: number;
  gold: number;
  xp: number;
  level: number;
  killStreak: number;
  bounty: number;
  lanePriority: number;
  tilt: number; // -8 (tiltado) a +8 (confiante/on fire)
  impact: number;
  clutchPlays: number;
}

const ROLES: PlayerRole[] = ["top", "jungle", "mid", "adc", "support"];
const DRAGON_TYPES = ["Infernal", "Montanha", "Oceano", "Hextech", "Nuvens"] as const;
const ALL_COMPS: CompArchetype[] = [
  "early_aggro",
  "teamfight",
  "late_scaling",
  "pick_skirmish",
  "poke_siege",
  "splitpush",
];

// Cache em memória da sessão para exibir o Boxscore completo de partidas simuladas sem pesar o localStorage.
const sessionSeriesReports = new Map<string, SimulatedSeriesReport>();
const MAX_CACHED_REPORTS = 120;

export function cacheSeriesReport(matchKey: string, report: SimulatedSeriesReport): void {
  if (!matchKey) return;
  if (sessionSeriesReports.size >= MAX_CACHED_REPORTS) {
    const firstKey = sessionSeriesReports.keys().next().value;
    if (firstKey) sessionSeriesReports.delete(firstKey);
  }
  sessionSeriesReports.set(matchKey, report);
}

export function getCachedSeriesReport(matchKey: string): SimulatedSeriesReport | undefined {
  return sessionSeriesReports.get(matchKey);
}

/** Ruído normal padrão N(0, 1) via Box-Muller. */
function gaussianNoise(): number {
  const u1 = Math.max(1e-7, Math.random());
  const u2 = Math.random();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function goldToItems(gold: number): number {
  if (gold >= 18400) return 6;
  if (gold >= 15300) return 5;
  if (gold >= 12200) return 4;
  if (gold >= 9100) return 3;
  if (gold >= 5900) return 2;
  if (gold >= 2850) return 1;
  return 0;
}

/**
 * Curva real de poder por itens (Power Spikes + Full-Build Equalizer no late game):
 * Cada item completo dá um salto real de combate; após 5-6 itens, vantagem de ouro extra estagna!
 */
function itemCombatPower(gold: number, role: PlayerRole): number {
  const effectiveGold = role === "support" ? gold * 1.18 : gold;
  const completed = goldToItems(effectiveGold);
  const partialGold = Math.min(2800, Math.max(0, effectiveGold - completed * 3050));
  const spikeBonus =
    completed === 0
      ? 0
      : completed === 1
        ? 4.6
        : completed === 2
          ? 9.6
          : completed === 3
            ? 15.2
            : completed === 4
              ? 20.0
              : completed === 5
                ? 23.4
                : 25.4;
  const carryScale = role === "adc" || role === "mid" ? 1.12 : role === "support" ? 0.72 : 0.96;
  return (spikeBonus + (partialGold / 2800) * 2.2) * carryScale;
}

function xpToLevel(xp: number): number {
  const thresholds = [
    0, 280, 660, 1140, 1720, 2400, 3180, 4060, 5040, 6120, 7300, 8580, 9960, 11440, 13020, 14700, 16480, 18360,
  ];
  let lvl = 1;
  for (let i = 1; i < thresholds.length; i++) {
    if (xp >= thresholds[i]) lvl = i + 1;
    else break;
  }
  return lvl;
}

function levelCombatPower(level: number): number {
  let bonus = level * 0.52;
  // Ultimate spikes reais (níveis 6, 11 e 16)
  if (level >= 6) bonus += 1.5;
  if (level >= 11) bonus += 1.6;
  if (level >= 16) bonus += 1.8;
  return bonus;
}

/**
 * Compressão realista do atributo de pro-player:
 * Diferenças de OVR importam de verdade, mas em nível competitivo pro (70..108)
 * um time +10/+20 OVR nunca é invencível — draft, ouro, itens, pickoffs, preparo
 * tático e decisões no Rift podem superar um gap técnico e gerar zebras legítimas!
 */
function skillScale(attr: number): number {
  // Escala suave por jogador (inclusive em saves sem teto de evolução 150–220+):
  // mantém jogos parelhos (ex.: 190 vs 203 = ~6% de gap) realmente disputados como 90 vs 95.
  if (attr <= 85) return attr * 0.24;
  if (attr <= 115) return 85 * 0.24 + (attr - 85) * 0.16;
  return 85 * 0.24 + 30 * 0.16 + (attr - 115) * 0.06;
}

function resolveRawStarters(
  roster: Player[] | undefined,
  fallbackTag: string,
  teamSide: "a" | "b",
): Record<PlayerRole, Omit<ActivePlayer, "champion" | "champComfort">> {
  const starters = pickStarters(roster ?? []);
  const byRole = new Map<PlayerRole, Player>();
  for (const p of starters) byRole.set(p.role, p);

  const out = {} as Record<PlayerRole, Omit<ActivePlayer, "champion" | "champComfort">>;
  for (const role of ROLES) {
    const p = byRole.get(role);
    const a = p ? getResolvedAttrs(p.attrs, p.ign, p.role, p.country, p.age) : null;
    out[role] = {
      id: p?.id,
      ign: p?.ign ?? `${fallbackTag}_${role.toUpperCase()}`,
      role,
      teamSide,
      mechanics: a?.mechanics ?? 64,
      gameIq: a?.gameIq ?? 64,
      clutch: a?.clutch ?? 62,
      consistency: a?.consistency ?? 62,
      aggression: a?.aggression ?? 62,
      adaptability: a?.adaptability ?? 62,
      intlExperience: a?.intlExperience ?? 35,
      mentality: a?.mentality ?? 62,
      dayForm: 0,
      kills: 0,
      deaths: 0,
      assists: 0,
      cs: 0,
      gold: 500,
      xp: 0,
      level: 1,
      killStreak: 0,
      bounty: 0,
      lanePriority: 0,
      tilt: 0,
      impact: 0,
      clutchPlays: 0,
    };
  }
  return out;
}

function chooseCompArchetype(
  starters: Record<PlayerRole, Omit<ActivePlayer, "champion" | "champComfort">>,
  tactic: TacticalCall | undefined,
  opponentComp?: CompArchetype,
  canCounterRead?: boolean,
): CompArchetype {
  if (tactic === "early") return Math.random() < 0.72 ? "early_aggro" : "pick_skirmish";
  if (tactic === "scaling") return Math.random() < 0.72 ? "late_scaling" : "teamfight";

  // Se leu o adversário bem no draft (Adaptabilidade + Game IQ), busca contra-estilo
  if (opponentComp && canCounterRead) {
    const counters = ALL_COMPS.filter((c) => compMatchupEdge(c, opponentComp) >= 0.35);
    if (counters.length > 0 && Math.random() < 0.58) {
      return counters[Math.floor(Math.random() * counters.length)];
    }
  }

  // Perfil natural do elenco pesa no estilo escolhido
  const avgAggro = ROLES.reduce((s, r) => s + starters[r].aggression, 0) / 5;
  const avgIq = ROLES.reduce((s, r) => s + starters[r].gameIq, 0) / 5;
  const carryMec = (starters.adc.mechanics + starters.mid.mechanics) / 2;
  const topMec = starters.top.mechanics;

  const weights: { comp: CompArchetype; w: number }[] = [
    { comp: "teamfight", w: 22 + (avgIq - 70) * 0.25 },
    { comp: "early_aggro", w: 18 + (avgAggro - 70) * 0.4 },
    { comp: "late_scaling", w: 18 + (carryMec - 70) * 0.32 },
    { comp: "pick_skirmish", w: 16 + ((avgAggro + avgIq) / 2 - 70) * 0.25 },
    { comp: "poke_siege", w: 13 + (avgIq - 70) * 0.2 },
    { comp: "splitpush", w: 13 + (topMec - 70) * 0.35 },
  ];

  const total = weights.reduce((s, x) => s + Math.max(4, x.w), 0);
  let r = Math.random() * total;
  for (const item of weights) {
    r -= Math.max(4, item.w);
    if (r <= 0) return item.comp;
  }
  return "teamfight";
}

function draftTeamChampions(
  starters: Record<PlayerRole, Omit<ActivePlayer, "champion" | "champComfort">>,
  comp: CompArchetype,
  bannedNames: Set<string>,
  takenNames: Set<string>,
): { players: Record<PlayerRole, ActivePlayer>; comfortSum: number } {
  const players = {} as Record<PlayerRole, ActivePlayer>;
  let comfortSum = 0;

  for (const role of ROLES) {
    const raw = starters[role];
    const pool = CHAMPIONS_BY_ROLE[role].filter(
      (c) => !bannedNames.has(c.name) && !takenNames.has(c.name),
    );
    const matching = pool.filter((c) => c.archetypes.includes(comp));
    const candidates = matching.length > 0 ? matching : pool.length > 0 ? pool : CHAMPIONS_BY_ROLE[role];

    // Escolhe com leve peso para campeões adequados ao estilo do jogador
    const picked = candidates[Math.floor(Math.random() * candidates.length)];
    takenNames.add(picked.name);

    // Conforto no campeão: adaptabilidade alta mantém conforto alto mesmo sofrendo target-bans
    const pinchedPenalty = bannedNames.size >= 4 && raw.adaptability < 78 ? -1.8 : 0;
    const comfort = clamp(
      (raw.adaptability - 75) * 0.05 + pinchedPenalty + gaussianNoise() * 1.9,
      -4.2,
      4.2,
    );
    comfortSum += comfort;

    players[role] = {
      ...raw,
      champion: picked,
      champComfort: comfort,
    };
  }

  return { players, comfortSum };
}

function rollDayForm(
  p: ActivePlayer,
  opts: {
    isIntl?: boolean;
    isPlayoff?: boolean;
    isFinal?: boolean;
    isElimination?: boolean;
    teamForm: number;
    tactic?: TacticalCall;
    psychBonus?: number;
  },
): number {
  // Variância humana de dia de jogo: até lendas têm mapas apagados e azarões têm "life games"!
  const cons = clamp(p.consistency, 35, 100);
  const sigma = 4.2 + (100 - cons) * 0.095; // cons 95 -> σ=4.7 | cons 70 -> σ=7.0
  let shift = gaussianNoise() * sigma;

  // Chance real de "Life Game" (jogador entra em transe) ou "Dia Off" (apagão mental)
  const wildRoll = Math.random();
  if (wildRoll < 0.07) {
    shift += 4.5 + Math.random() * 3.5; // Life game!
  } else if (wildRoll > 0.94) {
    shift -= 4.0 + Math.random() * 3.0; // Apagão!
  }

  // Forma recente do clube
  shift += ((opts.teamForm - 50) / 50) * 1.4;

  // Bônus psicológico pré-jogo (ex.: Trash Talk)
  if (opts.psychBonus) shift += opts.psychBonus;

  // Postura mental do coach estabiliza o vestiário
  if (opts.tactic === "mental") shift += 1.1;

  // Pressão de Playoff / Final / Jogo 5 (limitado para não saturar em saves sem teto de OVR)
  if (opts.isPlayoff || opts.isFinal || opts.isElimination) {
    const mult = opts.isElimination ? 1.25 : opts.isFinal ? 1.0 : 0.6;
    shift += clamp(((p.mentality + p.clutch) / 2 - 74) * 0.045 * mult, -2.6, 3.2);
  }

  // Palco internacional
  if (opts.isIntl) {
    shift += clamp((p.intlExperience - 58) * 0.03, -2.0, 2.5);
  }

  return clamp(shift, -12, 13);
}

/** Poder de combate real de UM jogador num instante específico da partida. */
function combatPowerAt(
  p: ActivePlayer,
  minute: number,
  mode: "lane" | "skirmish" | "teamfight",
): number {
  const champPhase = championPowerAtMinute(p.champion, minute) * 1.45; // 7..14.5
  const items = itemCombatPower(p.gold, p.role); // 0..28
  const lvl = levelCombatPower(p.level); // 0.5..14.3

  const attrMix =
    mode === "lane"
      ? skillScale(p.mechanics) * 0.62 + skillScale(p.aggression) * 0.18 + skillScale(p.gameIq) * 0.2
      : mode === "skirmish"
        ? skillScale(p.mechanics) * 0.45 + skillScale(p.gameIq) * 0.3 + skillScale(p.clutch) * 0.25
        : skillScale(p.mechanics) * 0.4 + skillScale(p.clutch) * 0.35 + skillScale(p.gameIq) * 0.25;

  const carryBonus = mode === "teamfight" ? p.champion.carry * 0.45 : 0;
  return attrMix + champPhase + items + lvl + p.dayForm * 0.65 + p.champComfort * 0.6 + p.tilt * 0.5 + carryBonus;
}

function awardKill(
  killer: ActivePlayer,
  victim: ActivePlayer,
  assisters: ActivePlayer[],
  isFirstBlood: boolean,
): { goldGain: number; shutdownGold: number } {
  killer.kills++;
  killer.killStreak++;
  victim.deaths++;

  const shutdownGold = victim.bounty;
  const baseKillGold = isFirstBlood ? 400 : 300;
  const totalKillGold = baseKillGold + shutdownGold;

  killer.gold += totalKillGold;
  killer.xp += 180 + victim.level * 22;
  killer.impact += 3.2 + (shutdownGold > 0 ? 1.8 : 0) + (isFirstBlood ? 1.2 : 0);
  killer.tilt = clamp(killer.tilt + 1.2, -8, 8);

  // Acumula bounty na cabeça de quem está em sequência de kills (shutdown real!)
  if (killer.killStreak >= 3) {
    killer.bounty = Math.min(700, 150 + (killer.killStreak - 3) * 150);
  }

  // Vítima perde a streak e o bounty, e sofre impacto mental (atenuado por mentality)
  victim.killStreak = 0;
  victim.bounty = 0;
  const tiltResist = clamp((victim.mentality - 55) / 50, 0, 0.75);
  victim.tilt = clamp(victim.tilt - 1.5 * (1 - tiltResist * 0.65), -8, 8);
  victim.impact -= 1.8;

  // Assistências dividem 150g + XP
  if (assisters.length > 0) {
    const assistEach = Math.round(150 / assisters.length);
    for (const a of assisters) {
      if (a === killer) continue;
      a.assists++;
      a.gold += assistEach;
      a.xp += 95;
      a.impact += 1.35;
      a.tilt = clamp(a.tilt + 0.45, -8, 8);
    }
  }

  return { goldGain: totalKillGold, shutdownGold };
}

function teamGold(players: Record<PlayerRole, ActivePlayer>): number {
  return ROLES.reduce((s, r) => s + Math.round(players[r].gold), 0);
}

function teamKills(players: Record<PlayerRole, ActivePlayer>): number {
  return ROLES.reduce((s, r) => s + players[r].kills, 0);
}

function toLiveSnapshots(players: Record<PlayerRole, ActivePlayer>): LivePlayerSnapshot[] {
  return ROLES.map((r) => {
    const p = players[r];
    return {
      ign: p.ign,
      role: p.role,
      champion: p.champion.name,
      kills: p.kills,
      deaths: p.deaths,
      assists: p.assists,
      cs: Math.round(p.cs),
      gold: Math.round(p.gold),
      level: p.level,
      items: goldToItems(p.gold),
    };
  });
}

function fmtClock(minute: number, sec = 0): string {
  const m = Math.max(0, Math.floor(minute));
  const s = Math.max(0, Math.min(59, Math.floor(sec)));
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/**
 * ============================================================================
 * MOTOR REAL DE PARTIDA DE LEAGUE OF LEGENDS (MINUTO 0 -> DESTRUIÇÃO DO NEXUS)
 * ============================================================================
 * Os 10 jogadores disputam o Draft, Fase de Rotas (Top/Mid/Bot + Ganks/Counter-ganks),
 * Vastilarvas, Arauto, Dragões, Torres, Pickoffs, Shutdowns, Barão (com roubos 50/50!),
 * Alma do Dragão, Ancião, Inibidores e Nexus.
 */
export function simulateMapByPlayers(ctx: MatchEngineContext): SimulatedMapOutcome {
  const tagA = ctx.teamA?.tag ?? "A";
  const tagB = ctx.teamB?.tag ?? "B";
  const coachA: HeadCoach | undefined = ctx.teamA ? ensureTeamCoach(ctx.teamA) : undefined;
  const coachB: HeadCoach | undefined = ctx.teamB ? ensureTeamCoach(ctx.teamB) : undefined;

  const applyCoachInfluence = (
    raw: Record<PlayerRole, Omit<ActivePlayer, "champion" | "champComfort">>,
    coach?: HeadCoach,
  ): Record<PlayerRole, Omit<ActivePlayer, "champion" | "champComfort">> => {
    if (!coach) return raw;
    const { draft, macro, leadership } = coach.attrs;
    const styleMacro = coach.style === "macro_master" ? 6 : 0;
    const styleDraft = coach.style === "draft_genius" ? 6 : 0;
    const styleClutch = coach.style === "clutch_motivator" ? 6 : 0;
    const styleAggro = coach.style === "aggressive_tempo" ? 7 : 0;
    const next = { ...raw };
    for (const r of ROLES) {
      const p = raw[r];
      // Cada titular recebe 20% do impacto do Head Coach (5 × 20% = peso equivalente a um 6º jogador completo!)
      next[r] = {
        ...p,
        gameIq: Math.round(p.gameIq * 0.8 + (macro + styleMacro) * 0.2),
        adaptability: Math.round(p.adaptability * 0.8 + (draft + styleDraft) * 0.2),
        clutch: Math.round(p.clutch * 0.8 + (leadership + styleClutch) * 0.2),
        mentality: Math.round(p.mentality * 0.8 + (leadership + styleClutch) * 0.2),
        consistency: Math.round(p.consistency * 0.8 + ((macro + leadership) / 2) * 0.2),
        aggression: Math.round(p.aggression + styleAggro * 0.6),
      };
    }
    return next;
  };

  const rawA = applyCoachInfluence(resolveRawStarters(ctx.rosterA, tagA, "a"), coachA);
  const rawB = applyCoachInfluence(resolveRawStarters(ctx.rosterB, tagB, "b"), coachB);

  const synergyA = clamp(ctx.teamA?.synergy ?? 18, 0, 50);
  const synergyB = clamp(ctx.teamB?.synergy ?? 18, 0, 50);
  const cultureA = clamp(ctx.teamA?.culture ?? 50, 0, 100);
  const cultureB = clamp(ctx.teamB?.culture ?? 50, 0, 100);

  // Calcula OVR médio pré-jogo apenas para detectar se o resultado foi uma ZEBRA real
  const avgOvr = (raw: Record<PlayerRole, Omit<ActivePlayer, "champion" | "champComfort">>) =>
    ROLES.reduce((s, r) => s + (raw[r].mechanics + raw[r].gameIq + raw[r].clutch) / 3, 0) / 5;
  const ovrA = avgOvr(rawA);
  const ovrB = avgOvr(rawB);

  // =========================================================================
  // FASE 0: DRAFT, SIDE SELECTION & COMPOSIÇÕES
  // =========================================================================
  // Quem perdeu o mapa anterior escolhe Lado Azul e ganha prioridade de resposta no draft!
  const blueSide: "a" | "b" =
    (ctx.gameNumber ?? 1) > 1 && ctx.lastWinner
      ? ctx.lastWinner === "a"
        ? "b"
        : "a"
      : Math.random() < 0.5
        ? "a"
        : "b";

  const avgAdaptA = ROLES.reduce((s, r) => s + rawA[r].adaptability, 0) / 5;
  const avgAdaptB = ROLES.reduce((s, r) => s + rawB[r].adaptability, 0) / 5;
  const avgIqA = ROLES.reduce((s, r) => s + rawA[r].gameIq, 0) / 5;
  const avgIqB = ROLES.reduce((s, r) => s + rawB[r].gameIq, 0) / 5;

  // Target bans de série (quem perdeu bane o campeão que destruiu no mapa anterior)
  const bansSetA = new Set<string>(ctx.seriesBansA ?? []);
  const bansSetB = new Set<string>(ctx.seriesBansB ?? []);
  const takenChamps = new Set<string>();

  // Escolhe arquétipos de composição (o Head Coach no lado de resposta lê e countera o adversário!)
  const coachDraftA = coachA ? coachA.attrs.draft + (coachA.style === "draft_genius" ? 10 : 0) : avgAdaptA;
  const coachDraftB = coachB ? coachB.attrs.draft + (coachB.style === "draft_genius" ? 10 : 0) : avgAdaptB;
  let compA: CompArchetype;
  let compB: CompArchetype;
  if (blueSide === "a") {
    compA = chooseCompArchetype(rawA, ctx.tacticA);
    const bCanCounter = avgAdaptB + avgIqB + coachDraftB * 0.75 + gaussianNoise() * 18 > avgAdaptA + avgIqA + coachDraftA * 0.75;
    compB = chooseCompArchetype(rawB, ctx.tacticB, compA, bCanCounter);
  } else {
    compB = chooseCompArchetype(rawB, ctx.tacticB);
    const aCanCounter = avgAdaptA + avgIqA + coachDraftA * 0.75 + gaussianNoise() * 18 > avgAdaptB + avgIqB + coachDraftB * 0.75;
    compA = chooseCompArchetype(rawA, ctx.tacticA, compB, aCanCounter);
  }

  // Draft simétrico respeitando quem realmente está no Lado Azul (nunca favorece teamA fixo)
  let draftA: ReturnType<typeof draftTeamChampions>;
  let draftB: ReturnType<typeof draftTeamChampions>;
  if (blueSide === "a") {
    draftA = draftTeamChampions(rawA, compA, bansSetA, takenChamps);
    draftB = draftTeamChampions(rawB, compB, bansSetB, takenChamps);
  } else {
    draftB = draftTeamChampions(rawB, compB, bansSetB, takenChamps);
    draftA = draftTeamChampions(rawA, compA, bansSetA, takenChamps);
  }
  const pA = draftA.players;
  const pB = draftB.players;

  // Rola o dia de cada um dos 10 jogadores
  for (const r of ROLES) {
    pA[r].dayForm = rollDayForm(pA[r], {
      isIntl: ctx.isIntl,
      isPlayoff: ctx.isPlayoff,
      isFinal: ctx.isFinal,
      isElimination: ctx.isEliminationGame,
      teamForm: ctx.formA ?? 50,
      tactic: ctx.tacticA,
      psychBonus: ctx.psychBonusA,
    });
    pB[r].dayForm = rollDayForm(pB[r], {
      isIntl: ctx.isIntl,
      isPlayoff: ctx.isPlayoff,
      isFinal: ctx.isFinal,
      isElimination: ctx.isEliminationGame,
      teamForm: ctx.formB ?? 50,
      tactic: ctx.tacticB,
      psychBonus: ctx.psychBonusB,
    });
  }

  // Vantagem real de Draft + Preparo Tático liderado pelos Head Coaches!
  const compEdge = compMatchupEdge(compA, compB) * 6.5;
  const sideBonus = (ctx.gameNumber ?? 1) > 1 ? (blueSide === "a" ? 3.2 : -3.2) : blueSide === "a" ? 0.6 : -0.6;
  const seriesEdge = (ctx.seriesMomentumA ?? 0) - (ctx.seriesMomentumB ?? 0);
  const coachDraftEdgeA =
    coachA && coachB
      ? (skillScale(coachA.attrs.draft) - skillScale(coachB.attrs.draft)) * 0.65 +
        ((ctx.gameNumber ?? 1) > 1
          ? (coachA.style === "draft_genius" ? 1.5 : 0) - (coachB.style === "draft_genius" ? 1.5 : 0)
          : 0)
      : 0;
  const prepEdgeA = gaussianNoise() * 6.2 + seriesEdge + coachDraftEdgeA;
  const draftEdgeA = clamp(
    compEdge +
      (draftA.comfortSum - draftB.comfortSum) * 0.4 +
      (avgAdaptA - avgAdaptB) * 0.06 +
      sideBonus +
      prepEdgeA,
    -16,
    16,
  );

  // Define "Strong Side" (rota foco da jungle — respeita a call "star" do coach!)
  const pickStrongSide = (players: Record<PlayerRole, ActivePlayer>, tactic?: TacticalCall): "top" | "mid" | "bot" => {
    if (tactic === "star") {
      const topS = players.top.mechanics + players.top.dayForm;
      const midS = players.mid.mechanics + players.mid.dayForm;
      const botS = players.adc.mechanics + players.adc.dayForm;
      if (botS >= midS && botS >= topS) return "bot";
      if (midS >= topS) return "mid";
      return "top";
    }
    const r = Math.random();
    return r < 0.44 ? "bot" : r < 0.76 ? "mid" : "top";
  };
  const strongSideA = pickStrongSide(pA, ctx.tacticA);
  const strongSideB = pickStrongSide(pB, ctx.tacticB);

  // =========================================================================
  // ESTADO DO MAPA DE SUMMONER'S RIFT
  // =========================================================================
  const soulType = DRAGON_TYPES[Math.floor(Math.random() * DRAGON_TYPES.length)];
  let firstBloodDone = false;
  let towersA = 0; // Torres DERRUBADAS pelo Time A (0..11)
  let towersB = 0; // Torres DERRUBADAS pelo Time B (0..11)
  let inhibsDownOnB = 0; // Inibidores inimigos derrubados pelo Time A (0..3)
  let inhibsDownOnA = 0; // Inibidores inimigos derrubados pelo Time B (0..3)
  let inhibRespawnB = 0;
  let inhibRespawnA = 0;
  let grubsA = 0;
  let grubsB = 0;
  let heraldTaken = false;
  let drakesA = 0;
  let drakesB = 0;
  let nextDrakeMin = 5;
  let soulWinner: "a" | "b" | undefined;
  let baronsA = 0;
  let baronsB = 0;
  let nextBaronMin = 22;
  let baronBuffA = 0; // minutos restantes
  let baronBuffB = 0;
  let eldersA = 0;
  let eldersB = 0;
  let nextElderMin = 999;
  let elderBuffA = 0;
  let elderBuffB = 0;
  let nexusHpA = 100;
  let nexusHpB = 100;
  let hadBaronSteal = false;
  let hadElderFight = false;
  let peakLeadA = 0;
  let peakLeadB = 0;

  const rawEvents: Omit<LiveMapEvent, "atStep">[] = [];
  const rawTimeline: Omit<LiveMapSnapshot, "step">[] = [];

  const pushEvent = (
    minute: number,
    sec: number,
    side: "A" | "B" | "neutral",
    kind: LiveMapEvent["kind"],
    text: string,
    important = false,
  ) => {
    rawEvents.push({ minute, timeLabel: fmtClock(minute, sec), side, kind, text, important });
  };

  // Evento de Draft
  const draftWinnerNote =
    Math.abs(draftEdgeA) >= 4.0
      ? ` — Vantagem de draft para ${draftEdgeA > 0 ? tagA : tagB}!`
      : " — Draft equilibrado.";
  pushEvent(
    0,
    0,
    draftEdgeA >= 4 ? "A" : draftEdgeA <= -4 ? "B" : "neutral",
    "draft",
    `📋 DRAFT: ${tagA} (${COMP_LABELS[compA].short}: ${pA.top.champion.name}, ${pA.jungle.champion.name}, ${pA.mid.champion.name}, ${pA.adc.champion.name}, ${pA.support.champion.name}) × ${tagB} (${COMP_LABELS[compB].short}: ${pB.top.champion.name}, ${pB.jungle.champion.name}, ${pB.mid.champion.name}, ${pB.adc.champion.name}, ${pB.support.champion.name})${draftWinnerNote}`,
    Math.abs(draftEdgeA) >= 4.5,
  );

  const estimateLiveProbA = (minute: number): number => {
    const gDiff = teamGold(pA) - teamGold(pB);
    const tDiff = towersA - towersB;
    const dDiff = drakesA - drakesB;
    const soulEdge = soulWinner === "a" ? 0.14 : soulWinner === "b" ? -0.14 : 0;
    const buffEdge =
      (baronBuffA > 0 ? 0.1 : 0) -
      (baronBuffB > 0 ? 0.1 : 0) +
      (elderBuffA > 0 ? 0.18 : 0) -
      (elderBuffB > 0 ? 0.18 : 0);
    const inhibEdge = (inhibsDownOnB - inhibsDownOnA) * 0.08;
    const goldWeight = minute >= 34 ? 19000 : 12500;
    const rawP = 0.5 + gDiff / goldWeight + tDiff * 0.025 + dDiff * 0.02 + soulEdge + buffEdge + inhibEdge;
    return clamp(rawP, 0.04, 0.96);
  };

  const recordSnapshot = (minute: number) => {
    const gA = teamGold(pA);
    const gB = teamGold(pB);
    rawTimeline.push({
      clockMins: minute,
      killsA: teamKills(pA),
      killsB: teamKills(pB),
      goldA: gA,
      goldB: gB,
      goldDiffA: gA - gB,
      towersA,
      towersB,
      drakesA,
      drakesB,
      baronsA,
      baronsB,
      liveProbA: estimateLiveProbA(minute),
      playersA: toLiveSnapshots(pA),
      playersB: toLiveSnapshots(pB),
    });
  };

  recordSnapshot(0);

  // =========================================================================
  // LOOP PRINCIPAL: MINUTO 1 ATÉ A DESTRUIÇÃO DO NEXUS (MÁX. 52 MIN)
  // =========================================================================
  let winner: "a" | "b" | null = null;
  let finalMinute = 1;

  for (let min = 1; min <= 52; min++) {
    finalMinute = min;

    // 1) Atualiza timers de Buffs e Inibidores
    if (baronBuffA > 0) baronBuffA--;
    if (baronBuffB > 0) baronBuffB--;
    if (elderBuffA > 0) elderBuffA--;
    if (elderBuffB > 0) elderBuffB--;
    if (inhibRespawnB > 0) {
      inhibRespawnB--;
      if (inhibRespawnB === 0) inhibsDownOnB = Math.max(0, inhibsDownOnB - 1);
    }
    if (inhibRespawnA > 0) {
      inhibRespawnA--;
      if (inhibRespawnA === 0) inhibsDownOnA = Math.max(0, inhibsDownOnA - 1);
    }

    // 2) Farm, Ouro Passivo e XP de todos os 10 jogadores neste minuto
    for (const r of ROLES) {
      const baseCsPerMin =
        r === "adc" ? 8.6 : r === "mid" ? 8.4 : r === "top" ? 7.9 : r === "jungle" ? 6.1 : 1.1;
      const baseXpPerMin =
        r === "top" || r === "mid" ? 445 : r === "jungle" ? 395 : r === "adc" ? 385 : 320;
      const goldPerCs = r === "support" ? 18 : 21;

      const csModA = clamp(1 + (pA[r].mechanics - 78) * 0.004 + pA[r].lanePriority * 0.02 + gaussianNoise() * 0.08, 0.72, 1.24);
      const csModB = clamp(1 + (pB[r].mechanics - 78) * 0.004 + pB[r].lanePriority * 0.02 + gaussianNoise() * 0.08, 0.72, 1.24);

      const csGainA = min <= 1 ? 0 : baseCsPerMin * csModA * (min > 28 ? 0.78 : 1);
      const csGainB = min <= 1 ? 0 : baseCsPerMin * csModB * (min > 28 ? 0.78 : 1);

      pA[r].cs += csGainA;
      pB[r].cs += csGainB;

      const supPassive = r === "support" ? 95 : 0;
      pA[r].gold += 122 + supPassive + csGainA * goldPerCs;
      pB[r].gold += 122 + supPassive + csGainB * goldPerCs;

      pA[r].xp += min <= 1 ? 80 : baseXpPerMin * (0.94 + clamp(pA[r].lanePriority, -4, 4) * 0.02);
      pB[r].xp += min <= 1 ? 80 : baseXpPerMin * (0.94 + clamp(pB[r].lanePriority, -4, 4) * 0.02);

      pA[r].level = xpToLevel(pA[r].xp);
      pB[r].level = xpToLevel(pB[r].xp);
    }

    // 3) MINUTO 1-2: LEVEL 1 INVADE / CHEESE
    if (min === 2) {
      const invadeChance =
        0.14 +
        (compA === "early_aggro" || compB === "early_aggro" ? 0.14 : 0) +
        (ctx.tacticA === "early" || ctx.tacticB === "early" ? 0.12 : 0) +
        ((pA.support.aggression + pB.support.aggression) / 2 - 75) * 0.004;

      if (Math.random() < invadeChance) {
        const lvl1A =
          pA.support.champion.engage * 1.1 +
          pA.jungle.champion.early * 1.0 +
          skillScale(pA.support.aggression) * 0.5 +
          skillScale(pA.jungle.mechanics) * 0.5 +
          pA.support.dayForm * 0.4 +
          gaussianNoise() * 6.5;
        const lvl1B =
          pB.support.champion.engage * 1.1 +
          pB.jungle.champion.early * 1.0 +
          skillScale(pB.support.aggression) * 0.5 +
          skillScale(pB.jungle.mechanics) * 0.5 +
          pB.support.dayForm * 0.4 +
          gaussianNoise() * 6.5;

        const winSide = lvl1A >= lvl1B ? "a" : "b";
        const W = winSide === "a" ? pA : pB;
        const L = winSide === "a" ? pB : pA;
        const killer = Math.random() < 0.55 ? W.adc : W.jungle;
        const victim = Math.random() < 0.55 ? L.support : L.jungle;
        awardKill(killer, victim, [W.support, W.mid], !firstBloodDone);
        firstBloodDone = true;
        pushEvent(
          2,
          12 + Math.floor(Math.random() * 35),
          winSide === "a" ? "A" : "B",
          "first_blood",
          `🩸 INVADE NÍVEL 1! ${killer.ign} (${killer.champion.name}) pega o First Blood em cima de ${victim.ign} (${victim.champion.name}) na selva!`,
          true,
        );
      }
    }

    // 4) FASE DE ROTAS (MIN 3–14): Duelos 1v1 / 2v2, Ganks da Jungle, Placas, Vastilarvas e Dragões
    if (min >= 3 && min <= 14) {
      // Calcula prioridade de cada rota
      const topEdge =
        combatPowerAt(pA.top, min, "lane") - combatPowerAt(pB.top, min, "lane") + draftEdgeA * 0.25 + gaussianNoise() * 5.2;
      const midEdge =
        combatPowerAt(pA.mid, min, "lane") - combatPowerAt(pB.mid, min, "lane") + draftEdgeA * 0.28 + gaussianNoise() * 5.2;
      const botEdge =
        (combatPowerAt(pA.adc, min, "lane") * 0.56 + combatPowerAt(pA.support, min, "lane") * 0.44 + synergyA * 0.06) -
        (combatPowerAt(pB.adc, min, "lane") * 0.56 + combatPowerAt(pB.support, min, "lane") * 0.44 + synergyB * 0.06) +
        draftEdgeA * 0.25 +
        gaussianNoise() * 5.4;

      pA.top.lanePriority = clamp(topEdge / 4.5, -4, 4);
      pB.top.lanePriority = -pA.top.lanePriority;
      pA.mid.lanePriority = clamp(midEdge / 4.5, -4, 4);
      pB.mid.lanePriority = -pA.mid.lanePriority;
      pA.adc.lanePriority = clamp(botEdge / 4.5, -4, 4);
      pB.adc.lanePriority = -pA.adc.lanePriority;
      pA.support.lanePriority = pA.adc.lanePriority;
      pB.support.lanePriority = pB.adc.lanePriority;

      // Placas de torre (min 5..14) para quem domina a rota
      if (min >= 5 && min % 3 === 0) {
        if (topEdge > 5.5) {
          pA.top.gold += 175;
          pA.top.impact += 0.6;
        } else if (topEdge < -5.5) {
          pB.top.gold += 175;
          pB.top.impact += 0.6;
        }
        if (botEdge > 5.5) {
          pA.adc.gold += 125;
          pA.support.gold += 100;
        } else if (botEdge < -5.5) {
          pB.adc.gold += 125;
          pB.support.gold += 100;
        }
      }

      // Solo-Kill em rota (acontece quando diferença momentânea + agressividade estouram!)
      const soloCheck = (
        laneLabel: string,
        aP: ActivePlayer,
        bP: ActivePlayer,
        edge: number,
      ) => {
        const aggroFactor = ((aP.aggression + bP.aggression) / 2 - 70) * 0.0025;
        const safeMod = ctx.tacticA === "scaling" || ctx.tacticB === "scaling" ? -0.025 : 0;
        if (Math.abs(edge) > 7.8 && Math.random() < 0.24 + aggroFactor + safeMod) {
          const aWins = edge > 0;
          const killer = aWins ? aP : bP;
          const victim = aWins ? bP : aP;
          const isFb = !firstBloodDone;
          const { shutdownGold } = awardKill(killer, victim, [], isFb);
          firstBloodDone = true;
          killer.gold += 140; // placa / wave perdida
          pushEvent(
            min,
            Math.floor(Math.random() * 55),
            aWins ? "A" : "B",
            isFb ? "first_blood" : "solo_kill",
            isFb
              ? `🩸 FIRST BLOOD SOLO! ${killer.ign} (${killer.champion.name}) sola ${victim.ign} (${victim.champion.name}) no ${laneLabel}!`
              : `⚔️ SOLO KILL no ${laneLabel}! ${killer.ign} (${killer.champion.name}) vence o 1v1 contra ${victim.ign}${shutdownGold > 0 ? ` (+${shutdownGold}g shutdown!)` : ""}!`,
            isFb || shutdownGold >= 300,
          );
        }
      };

      if (min % 2 === 1) {
        soloCheck("Top", pA.top, pB.top, topEdge);
        soloCheck("Mid", pA.mid, pB.mid, midEdge);
      }

      // Ganks & Counter-Ganks da Jungle (minutos pares: 4, 6, 8, 10, 12)
      if (min >= 4 && min % 2 === 0 && Math.random() < 0.56) {
        const aProactive =
          pA.jungle.aggression + pA.jungle.champion.early * 4 + (ctx.tacticA === "early" ? 12 : 0) + gaussianNoise() * 14;
        const bProactive =
          pB.jungle.aggression + pB.jungle.champion.early * 4 + (ctx.tacticB === "early" ? 12 : 0) + gaussianNoise() * 14;

        const gankerSide: "a" | "b" = aProactive >= bProactive ? "a" : "b";
        const G = gankerSide === "a" ? pA : pB;
        const D = gankerSide === "a" ? pB : pA;
        const targetLane: "top" | "mid" | "bot" =
          Math.random() < 0.55 ? (gankerSide === "a" ? strongSideA : strongSideB) : Math.random() < 0.45 ? "bot" : Math.random() < 0.7 ? "mid" : "top";

        // Jungler rival tenta ler o pathing para dar COUNTER-GANK (Game IQ!)
        const counterGank = Math.random() < clamp(0.18 + (D.jungle.gameIq - G.jungle.gameIq) * 0.008, 0.08, 0.48);

        if (counterGank) {
          // Escaramuça 2v2 ou 3v3!
          const gPower =
            combatPowerAt(G.jungle, min, "skirmish") +
            (targetLane === "bot"
              ? (combatPowerAt(G.adc, min, "skirmish") + combatPowerAt(G.support, min, "skirmish")) * 0.7
              : combatPowerAt(G[targetLane], min, "skirmish")) +
            gaussianNoise() * 7.5;
          const dPower =
            combatPowerAt(D.jungle, min, "skirmish") +
            (targetLane === "bot"
              ? (combatPowerAt(D.adc, min, "skirmish") + combatPowerAt(D.support, min, "skirmish")) * 0.7
              : combatPowerAt(D[targetLane], min, "skirmish")) +
            1.4 + // ligeira vantagem de emboscada do counter-gank
            gaussianNoise() * 7.5;

          const winSide = gPower >= dPower ? gankerSide : gankerSide === "a" ? "b" : "a";
          const W = winSide === "a" ? pA : pB;
          const L = winSide === "a" ? pB : pA;
          const killer = targetLane === "bot" ? W.adc : Math.random() < 0.55 ? W[targetLane] : W.jungle;
          const victim = targetLane === "bot" ? L.adc : L[targetLane];
          const assisters = targetLane === "bot" ? [W.jungle, W.support, W.adc] : [W.jungle, W[targetLane]];
          const isFb = !firstBloodDone;
          awardKill(killer, victim, assisters, isFb);
          firstBloodDone = true;
          // Em 45% dos counter-ganks, sai 2 por 1!
          if (Math.random() < 0.45) {
            awardKill(W.jungle, L.jungle, assisters, false);
            const killPairText =
              killer === W.jungle
                ? `DOUBLE KILL de ${W.jungle.ign}`
                : `${killer.ign} e ${W.jungle.ign}`;
            pushEvent(
              min,
              15 + Math.floor(Math.random() * 40),
              winSide === "a" ? "A" : "B",
              isFb ? "first_blood" : "gank",
              `⚡ COUNTER-GANK NO ${targetLane.toUpperCase()}! ${W.jungle.ign} (${W.jungle.champion.name}) lê a jogada e ${winSide === "a" ? tagA : tagB} leva 2 abates (${killPairText})!`,
              true,
            );
          } else {
            pushEvent(
              min,
              15 + Math.floor(Math.random() * 40),
              winSide === "a" ? "A" : "B",
              isFb ? "first_blood" : "gank",
              `🛡️ COUNTER-GANK! ${W.jungle.ign} aparece na hora no ${targetLane.toUpperCase()} e ${killer.ign} (${killer.champion.name}) garante o abate em ${victim.ign}!`,
              isFb,
            );
          }
        } else {
          // Gank limpo (vantagem numérica 2v1 ou 3v2)
          const gankSuccess =
            combatPowerAt(G.jungle, min, "skirmish") * 0.55 +
            G.jungle.champion.engage * 0.9 +
            (targetLane === "bot" ? combatPowerAt(G.adc, min, "lane") * 0.5 : combatPowerAt(G[targetLane], min, "lane") * 0.5) +
            4.5 +
            gaussianNoise() * 6.8;
          const defenseScore =
            (targetLane === "bot"
              ? (combatPowerAt(D.adc, min, "lane") + combatPowerAt(D.support, min, "lane")) * 0.5
              : combatPowerAt(D[targetLane], min, "lane")) +
            skillScale(D[targetLane === "bot" ? "support" : targetLane].gameIq) * 0.25 +
            gaussianNoise() * 6.8;

          if (gankSuccess >= defenseScore) {
            const killer = targetLane === "bot" ? (Math.random() < 0.65 ? G.adc : G.jungle) : Math.random() < 0.55 ? G[targetLane] : G.jungle;
            const victim = targetLane === "bot" ? (Math.random() < 0.55 ? D.adc : D.support) : D[targetLane];
            const assisters = targetLane === "bot" ? [G.jungle, G.adc, G.support] : [G.jungle, G[targetLane]];
            const isFb = !firstBloodDone;
            const { shutdownGold } = awardKill(killer, victim, assisters, isFb);
            firstBloodDone = true;
            G[targetLane === "bot" ? "adc" : targetLane].gold += 160; // placa de torre
            const gankDesc =
              killer === G.jungle
                ? `${G.jungle.ign} (${G.jungle.champion.name}) finaliza o gank no ${targetLane.toUpperCase()} e elimina ${victim.ign}`
                : `${G.jungle.ign} arma a jogada no ${targetLane.toUpperCase()} para ${killer.ign} (${killer.champion.name}) abater ${victim.ign}`;
            pushEvent(
              min,
              10 + Math.floor(Math.random() * 45),
              gankerSide === "a" ? "A" : "B",
              isFb ? "first_blood" : "gank",
              isFb
                ? `🩸 FIRST BLOOD! ${gankDesc}!`
                : `🎯 GANK NO ${targetLane.toUpperCase()}! ${gankDesc}${shutdownGold > 0 ? ` (+${shutdownGold}g shutdown)` : ""}.`,
              isFb || shutdownGold >= 300,
            );
          } else if (gankSuccess < defenseScore - 7.5) {
            // Dive deu errado! Defensor outplaya e pega kill embaixo da torre!
            const defender = targetLane === "bot" ? D.adc : D[targetLane];
            const isFb = !firstBloodDone;
            awardKill(defender, G.jungle, targetLane === "bot" ? [D.support] : [], isFb);
            firstBloodDone = true;
            pushEvent(
              min,
              22 + Math.floor(Math.random() * 30),
              gankerSide === "a" ? "B" : "A",
              "solo_kill",
              `🔥 OUTPLAY NO DIVE! ${defender.ign} (${defender.champion.name}) gira embaixo da torre e elimina ${G.jungle.ign}!`,
              true,
            );
          }
        }
      }

      // Vastilarvas (Voidgrubs aos 6 e 11 min)
      if (min === 6 || min === 11) {
        const topsideA =
          combatPowerAt(pA.top, min, "skirmish") +
          combatPowerAt(pA.jungle, min, "skirmish") +
          combatPowerAt(pA.mid, min, "skirmish") * 0.6 +
          gaussianNoise() * 8.0;
        const topsideB =
          combatPowerAt(pB.top, min, "skirmish") +
          combatPowerAt(pB.jungle, min, "skirmish") +
          combatPowerAt(pB.mid, min, "skirmish") * 0.6 +
          gaussianNoise() * 8.0;

        if (topsideA >= topsideB) {
          grubsA += 3;
          pA.jungle.gold += 160;
          pA.top.gold += 100;
        } else {
          grubsB += 3;
          pB.jungle.gold += 160;
          pB.top.gold += 100;
        }
      }
    }

    // 5) ARAUTO DO VALE (MIN 14-15) -> DERRUBA TORRE EXTERNA
    if (min === 15 && !heraldTaken) {
      heraldTaken = true;
      const heraldA =
        combatPowerAt(pA.jungle, min, "skirmish") +
        combatPowerAt(pA.mid, min, "skirmish") +
        combatPowerAt(pA.top, min, "skirmish") +
        combatPowerAt(pA.support, min, "skirmish") * 0.8 +
        gaussianNoise() * 10.5;
      const heraldB =
        combatPowerAt(pB.jungle, min, "skirmish") +
        combatPowerAt(pB.mid, min, "skirmish") +
        combatPowerAt(pB.top, min, "skirmish") +
        combatPowerAt(pB.support, min, "skirmish") * 0.8 +
        gaussianNoise() * 10.5;

      const winSide: "a" | "b" = heraldA >= heraldB ? "a" : "b";
      const W = winSide === "a" ? pA : pB;
      if (winSide === "a") {
        towersA = Math.min(11, towersA + 1);
      } else {
        towersB = Math.min(11, towersB + 1);
      }
      for (const r of ROLES) W[r].gold += 175;
      W.jungle.impact += 2.2;
      pushEvent(
        min,
        30,
        winSide === "a" ? "A" : "B",
        "objective",
        `🦀 ARAUTO DO VALE! ${W.jungle.ign} (${winSide === "a" ? tagA : tagB}) garante o Arauto e derruba a primeira torre do mid!`,
      );
    }

    // 6) DRAGÕES ELEMENTAIS & ALMA DO DRAGÃO (a partir do min 5, a cada 5 min até alguém fazer 4)
    if (min >= nextDrakeMin && !soulWinner) {
      const isSoulPoint = drakesA === 3 || drakesB === 3;
      const fightIntensity = isSoulPoint ? 1.0 : min < 14 ? 0.55 : 0.85;

      // Calcula poder de disputa de dragão (Early: Bot+Jng+Mid; Mid/Late: média 5v5!)
      const drakePower = (P: Record<PlayerRole, ActivePlayer>, syn: number, drakes: number, draftB: number) => {
        const base =
          min < 14
            ? (combatPowerAt(P.jungle, min, "skirmish") +
                combatPowerAt(P.adc, min, "skirmish") +
                combatPowerAt(P.support, min, "skirmish") +
                combatPowerAt(P.mid, min, "skirmish") * 0.75) /
              3.75
            : ROLES.reduce((s, r) => s + combatPowerAt(P[r], min, "teamfight"), 0) / 5;
        return base + syn * 0.04 + drakes * 0.75 + draftB * 0.35 + gaussianNoise() * 6.8;
      };

      const dA = drakePower(pA, synergyA, drakesA, draftEdgeA);
      const dB = drakePower(pB, synergyB, drakesB, -draftEdgeA);
      const winSide: "a" | "b" = dA >= dB ? "a" : "b";
      const W = winSide === "a" ? pA : pB;
      const L = winSide === "a" ? pB : pA;

      if (winSide === "a") drakesA++;
      else drakesB++;
      nextDrakeMin = min + 5;

      // Objective Bounty: time perdendo por 3k+ que consegue roubar/garantir dragão recebe bônus de ouro!
      const curDiffDrake = teamGold(pA) - teamGold(pB);
      if ((winSide === "a" && curDiffDrake < -3000) || (winSide === "b" && curDiffDrake > 3000)) {
        for (const r of ROLES) W[r].gold += 140;
      }

      const winDrakes = winSide === "a" ? drakesA : drakesB;
      W.jungle.impact += 1.8;
      W.support.impact += 1.4;

      // Em lutas contestadas no dragão, saem abates!
      if (Math.random() < fightIntensity * 0.6) {
        const killsWinner = isSoulPoint ? 2 + (Math.random() < 0.4 ? 1 : 0) : 1 + (Math.random() < 0.35 ? 1 : 0);
        const killsLoser = Math.random() < 0.42 ? 1 : 0;
        const carryPoolW: ActivePlayer[] = [W.adc, W.mid, W.jungle, W.top];
        const victimPoolL: ActivePlayer[] = [L.support, L.jungle, L.top, L.mid, L.adc];

        let bigShutdown = 0;
        for (let k = 0; k < killsWinner; k++) {
          const killer = carryPoolW[Math.floor(Math.random() * carryPoolW.length)];
          const victim = victimPoolL[k % victimPoolL.length];
          const res = awardKill(killer, victim, [W.support, W.jungle, W.mid], !firstBloodDone);
          firstBloodDone = true;
          bigShutdown = Math.max(bigShutdown, res.shutdownGold);
        }
        for (let k = 0; k < killsLoser; k++) {
          const killer = L[k === 0 ? "adc" : "mid"];
          const victim = W[k === 0 ? "support" : "top"];
          awardKill(killer, victim, [L.jungle, L.support], false);
        }

        if (winDrakes === 4) {
          soulWinner = winSide;
          nextElderMin = min + 6;
          for (const r of ROLES) W[r].tilt = clamp(W[r].tilt + 1.5, -8, 8);
          pushEvent(
            min,
            40,
            winSide === "a" ? "A" : "B",
            "objective",
            `🐉🔥 ALMA DO DRAGÃO (${soulType.toUpperCase()})! ${winSide === "a" ? tagA : tagB} vence a luta (${killsWinner}×${killsLoser}) e fecha a Alma!`,
            true,
          );
        } else if (bigShutdown >= 300 || isSoulPoint || min >= 18) {
          pushEvent(
            min,
            35,
            winSide === "a" ? "A" : "B",
            "objective",
            `🐉 ${winSide === "a" ? tagA : tagB} garante o ${winDrakes}º Dragão vencendo a luta no rio (${killsWinner}×${killsLoser})${bigShutdown >= 300 ? ` com shutdown de +${bigShutdown}g!` : "!"}`,
            isSoulPoint || bigShutdown >= 300,
          );
        }
      } else if (winDrakes === 4) {
        soulWinner = winSide;
        nextElderMin = min + 6;
        pushEvent(
          min,
          20,
          winSide === "a" ? "A" : "B",
          "objective",
          `🐉🔥 ALMA DO DRAGÃO (${soulType.toUpperCase()}) garantida pela ${winSide === "a" ? tagA : tagB} sem contestação!`,
          true,
        );
      } else {
        // Cross-map trade! Quem cedeu o dragão pode levar torre na lateral (Game IQ!)
        const loseIq = ROLES.reduce((s, r) => s + L[r].gameIq, 0) / 5;
        if (min >= 12 && Math.random() < clamp(0.28 + (loseIq - 75) * 0.008, 0.15, 0.55)) {
          if (winSide === "a" && towersB < 6) towersB++;
          else if (winSide === "b" && towersA < 6) towersA++;
          for (const r of ROLES) L[r].gold += 145;
          L.top.gold += 220;
        }
      }
    }

    // 7) MID/LATE-GAME: PICKOFFS, SHUTDOWNS & SPLITPUSH (MIN 15+)
    if (min >= 15 && min % 4 === 1) {
      const gDiff = teamGold(pA) - teamGold(pB);
      // Chance real de pickoff / punição de overextend (time que está na frente pode dar throw!)
      const pickChanceA =
        0.13 +
        (compA === "pick_skirmish" ? 0.1 : 0) +
        (pA.support.gameIq + pA.jungle.gameIq - (pB.adc.gameIq + pB.mid.gameIq)) * 0.002 +
        (gDiff < -2200 ? 0.08 : 0); // Time perdendo caça shutdown!
      const pickChanceB =
        0.13 +
        (compB === "pick_skirmish" ? 0.1 : 0) +
        (pB.support.gameIq + pB.jungle.gameIq - (pA.adc.gameIq + pA.mid.gameIq)) * 0.002 +
        (gDiff > 2200 ? 0.08 : 0);

      const roll = Math.random();
      if (roll < pickChanceA || roll > 1 - pickChanceB) {
        const hunterSide: "a" | "b" = roll < pickChanceA ? "a" : "b";
        const H = hunterSide === "a" ? pA : pB;
        const V = hunterSide === "a" ? pB : pA;

        // Procura alvo com bounty alto ou carry desposicionado
        const targets = [V.adc, V.mid, V.top, V.jungle, V.support].sort((x, y) => y.bounty - x.bounty);
        const victim = targets[0].bounty >= 300 && Math.random() < 0.65 ? targets[0] : targets[Math.floor(Math.random() * 3)];
        const killer = Math.random() < 0.5 ? H.mid : Math.random() < 0.7 ? H.adc : H.jungle;
        const { shutdownGold } = awardKill(killer, victim, [H.support, H.jungle], !firstBloodDone);
        firstBloodDone = true;

        // Time caçador converte o pickoff em torre se estiver em posição (+ Objective Bounty se estava atrás!)
        const isBehind = (hunterSide === "a" && gDiff < -2800) || (hunterSide === "b" && gDiff > 2800);
        const bountyBonus = isBehind ? 120 : 0;
        if (hunterSide === "a" && towersA < 7) {
          towersA++;
          for (const r of ROLES) H[r].gold += 140 + bountyBonus;
        } else if (hunterSide === "b" && towersB < 7) {
          towersB++;
          for (const r of ROLES) H[r].gold += 140 + bountyBonus;
        }

        if (shutdownGold >= 300) {
          pushEvent(
            min,
            18 + Math.floor(Math.random() * 38),
            hunterSide === "a" ? "A" : "B",
            "shutdown",
            `💰 SHUTDOWN DE +${shutdownGold + 300}g! ${H.support.ign} acha pickoff em ${victim.ign} (${victim.champion.name}) e ${killer.ign} recoloca a ${hunterSide === "a" ? tagA : tagB} no jogo!`,
            true,
          );
        } else {
          pushEvent(
            min,
            18 + Math.floor(Math.random() * 38),
            hunterSide === "a" ? "A" : "B",
            "pickoff",
            `👁️ PICKOFF NA VISÃO! ${H.support.ign} e ${killer.ign} pegam ${victim.ign} (${victim.champion.name}) fora de posição e derrubam torre!`,
          );
        }
      }

      // Pressão de Splitpush nas laterais (se algum time tem comp de splitpush ou top muito forte)
      const topGap = combatPowerAt(pA.top, min, "lane") - combatPowerAt(pB.top, min, "lane");
      if (Math.abs(topGap) > 5.5 || compA === "splitpush" || compB === "splitpush") {
        const splitSide: "a" | "b" = topGap >= 0 ? "a" : "b";
        const S = splitSide === "a" ? pA : pB;
        if (Math.random() < 0.34 + S.top.champion.push * 0.02) {
          if (splitSide === "a" && towersA < 9) {
            towersA++;
            S.top.gold += 350;
            S.top.impact += 1.6;
          } else if (splitSide === "b" && towersB < 9) {
            towersB++;
            S.top.gold += 350;
            S.top.impact += 1.6;
          }
        }
      }
    }

    // 8) BARÃO NASHOR & ROUBOS 50/50 DE SMITE (A partir do min 23)
    if (min >= nextBaronMin && baronBuffA === 0 && baronBuffB === 0) {
      const gDiff = teamGold(pA) - teamGold(pB);
      const baronStarts = min >= 26 || Math.abs(gDiff) >= 3400 || Math.random() < 0.35;

      if (baronStarts) {
        // Teamfight de Barão 5v5 (média ponderada dos 5 jogadores + buffs + execução da luta!)
        const tfPower = (P: Record<PlayerRole, ActivePlayer>, syn: number, cult: number, drakes: number, hasSoul: boolean, hasElder: boolean, dEdge: number) => {
          const avgCombat =
            combatPowerAt(P.adc, min, "teamfight") * 0.25 +
            combatPowerAt(P.mid, min, "teamfight") * 0.23 +
            combatPowerAt(P.top, min, "teamfight") * 0.18 +
            combatPowerAt(P.jungle, min, "teamfight") * 0.18 +
            combatPowerAt(P.support, min, "teamfight") * 0.16;
          const engageBonus = (P.top.champion.engage + P.jungle.champion.engage + P.support.champion.engage) * 0.08;
          return (
            avgCombat +
            engageBonus +
            syn * 0.04 +
            (cult - 50) * 0.025 +
            drakes * 0.65 +
            (hasSoul ? 3.8 : 0) +
            (hasElder ? 7.5 : 0) +
            dEdge * 0.32 +
            gaussianNoise() * 7.8
          );
        };

        const tfA = tfPower(pA, synergyA, cultureA, drakesA, soulWinner === "a", elderBuffA > 0, draftEdgeA);
        const tfB = tfPower(pB, synergyB, cultureB, drakesB, soulWinner === "b", elderBuffB > 0, -draftEdgeA);

        let baronWinner: "a" | "b" = tfA >= tfB ? "a" : "b";
        const fightWinner: "a" | "b" = baronWinner;

        // 50/50 BARON SMITE STEAL! Mesmo perdendo a luta, o Jungler rival pode roubar no Smite!
        const loserJng = fightWinner === "a" ? pB.jungle : pA.jungle;
        const winnerJng = fightWinner === "a" ? pA.jungle : pB.jungle;
        const stealChance = clamp(
          0.075 + (loserJng.clutch + loserJng.mechanics - (winnerJng.clutch + winnerJng.mechanics)) * 0.002 + (Math.abs(tfA - tfB) < 4.5 ? 0.04 : 0),
          0.035,
          0.16,
        );
        const wasStolen = Math.random() < stealChance;
        if (wasStolen) {
          baronWinner = fightWinner === "a" ? "b" : "a";
          hadBaronSteal = true;
          loserJng.clutchPlays += 2;
          loserJng.impact += 6.5;
          loserJng.tilt = clamp(loserJng.tilt + 3.0, -8, 8);
        }

        // Distribui abates da luta de Barão
        const FW = fightWinner === "a" ? pA : pB;
        const FL = fightWinner === "a" ? pB : pA;
        const margin = Math.abs(tfA - tfB);
        const wKills = margin > 9.5 ? 3 + (Math.random() < 0.5 ? 1 : 0) : margin > 4.5 ? 2 + (Math.random() < 0.5 ? 1 : 0) : 2;
        const lKills = wasStolen ? 1 : margin > 9.5 ? 0 : margin > 4.5 ? 1 : 1;

        const wCarries = [FW.adc, FW.mid, FW.top, FW.jungle];
        const lTargets = [FL.support, FL.jungle, FL.top, FL.mid, FL.adc];
        for (let k = 0; k < wKills; k++) {
          awardKill(wCarries[k % wCarries.length], lTargets[k % lTargets.length], [FW.support, FW.jungle, FW.mid], !firstBloodDone);
          firstBloodDone = true;
        }
        for (let k = 0; k < lKills; k++) {
          awardKill(FL[k === 0 ? "adc" : "mid"], FW[k === 0 ? "support" : "jungle"], [FL.support, FL.top], false);
        }

        // Concede o buff e 1500g global para quem garantiu o Barão!
        const BW = baronWinner === "a" ? pA : pB;
        for (const r of ROLES) BW[r].gold += 300;
        if (baronWinner === "a") {
          baronsA++;
          baronBuffA = 3;
        } else {
          baronsB++;
          baronBuffB = 3;
        }
        nextBaronMin = min + 6;

        if (wasStolen) {
          pushEvent(
            min,
            18 + Math.floor(Math.random() * 20),
            baronWinner === "a" ? "A" : "B",
            "steal",
            `🤯 ROUBO INSANO DE BARÃO! ${loserJng.ign} (${loserJng.champion.name}) pula no covil e ROUBA NO SMITE 50/50 para a ${baronWinner === "a" ? tagA : tagB}!`,
            true,
          );
        } else {
          const hero = FW.adc.kills >= FW.mid.kills ? FW.adc : FW.mid;
          pushEvent(
            min,
            15 + Math.floor(Math.random() * 20),
            baronWinner === "a" ? "A" : "B",
            "baron",
            `👾 BARÃO NASHOR! ${baronWinner === "a" ? tagA : tagB} vence a luta (${wKills}×${lKills}) com destaque de ${hero.ign} (${hero.champion.name}) e garante o Barão!`,
            true,
          );
        }

        // Se foi um ACE limpo aos 30+ min com base já aberta, pode fechar o jogo ali mesmo!
        if (!wasStolen && wKills >= 4 && min >= 30) {
          const attackerTowers = fightWinner === "a" ? towersA : towersB;
          if (attackerTowers >= 8) {
            if (fightWinner === "a") {
              towersA = 11;
              inhibsDownOnB = Math.max(1, inhibsDownOnB);
              nexusHpB = 0;
            } else {
              towersB = 11;
              inhibsDownOnA = Math.max(1, inhibsDownOnA);
              nexusHpA = 0;
            }
            winner = fightWinner;
            pushEvent(
              min,
              52,
              fightWinner === "a" ? "A" : "B",
              "nexus",
              `💥 ACE E GG! ${fightWinner === "a" ? tagA : tagB} marcha pelo mid após o Barão e destrói o Nexus aos ${min} minutos!`,
              true,
            );
            recordSnapshot(min);
            break;
          }
        }
      }
    }

    // 9) DRAGÃO ANCIÃO (ELDER DRAGON — após alguém ter Alma)
    if (min >= nextElderMin && soulWinner) {
      hadElderFight = true;
      const elderPower = (P: Record<PlayerRole, ActivePlayer>, syn: number, hasSoul: boolean, hasBaron: boolean, dEdge: number) =>
        ROLES.reduce((s, r) => s + combatPowerAt(P[r], min, "teamfight"), 0) / 5 +
        syn * 0.04 +
        (hasSoul ? 3.4 : 0) +
        (hasBaron ? 2.8 : 0) +
        ((P.adc.clutch + P.mid.clutch) / 2 - 75) * 0.08 +
        dEdge * 0.28 +
        gaussianNoise() * 8.2;

      const eA = elderPower(pA, synergyA, soulWinner === "a", baronBuffA > 0, draftEdgeA);
      const eB = elderPower(pB, synergyB, soulWinner === "b", baronBuffB > 0, -draftEdgeA);
      const winSide: "a" | "b" = eA >= eB ? "a" : "b";
      const W = winSide === "a" ? pA : pB;
      const L = winSide === "a" ? pB : pA;

      if (winSide === "a") {
        eldersA++;
        elderBuffA = 3;
      } else {
        eldersB++;
        elderBuffB = 3;
      }
      nextElderMin = min + 6;

      // Luta sangrenta de Ancião (3 a 4 abates!)
      const wKills = 3 + (Math.random() < 0.45 ? 1 : 0);
      const lKills = Math.floor(Math.random() * 3);
      for (let k = 0; k < wKills; k++) {
        const killer = k === 0 ? W.adc : k === 1 ? W.mid : W.top;
        const victim = L[ROLES[(k + 2) % 5]];
        awardKill(killer, victim, [W.support, W.jungle], false);
      }
      for (let k = 0; k < lKills; k++) {
        awardKill(L[k === 0 ? "adc" : "mid"], W[k === 0 ? "support" : "top"], [L.jungle], false);
      }

      W.adc.clutchPlays++;
      W.mid.clutchPlays++;
      pushEvent(
        min,
        30,
        winSide === "a" ? "A" : "B",
        "elder",
        `🔥🐉 DRAGÃO ANCIÃO! ${winSide === "a" ? tagA : tagB} vence a luta épica (${wKills}×${lKills}) e conquista a execução do Ancião!`,
        true,
      );

      // Com Ancião aos 33+ minutos, quase sempre abre a base ou fecha a partida!
      if (min >= 33) {
        if (winSide === "a") {
          towersA = Math.min(11, towersA + 3);
          inhibsDownOnB = Math.min(3, inhibsDownOnB + 1);
          inhibRespawnB = 5;
          if (towersA >= 9 || wKills >= 4) {
            towersA = 11;
            nexusHpB = 0;
            winner = "a";
          }
        } else {
          towersB = Math.min(11, towersB + 3);
          inhibsDownOnA = Math.min(3, inhibsDownOnA + 1);
          inhibRespawnA = 5;
          if (towersB >= 9 || wKills >= 4) {
            towersB = 11;
            nexusHpA = 0;
            winner = "b";
          }
        }
        if (winner) {
          pushEvent(
            min,
            55,
            winner === "a" ? "A" : "B",
            "nexus",
            `💥 NEXUS DESTRUÍDO! Com o buff do Ancião, ${winner === "a" ? tagA : tagB} atropela a base inimiga e fecha aos ${min} minutos!`,
            true,
          );
          recordSnapshot(min);
          break;
        }
      }
    }

    // 10) CERCO DE BARÃO, TEAMFIGHTS DE LATE-GAME, INIBIDORES & AVANÇO AO NEXUS (a cada 3 min a partir do min 21)
    if (min >= 21 && min % 3 === 0 && !winner) {
      const pushPower = (
        P: Record<PlayerRole, ActivePlayer>,
        hasBaron: boolean,
        hasElder: boolean,
        grubs: number,
        inhibsEnemyDown: number,
        hasSoul: boolean,
        dEdge: number,
      ) => {
        const avgFight = ROLES.reduce((s, r) => s + combatPowerAt(P[r], min, "teamfight"), 0) / 5;
        const siegeBonus =
          (hasBaron ? 5.2 : 0) +
          (hasElder ? 7.2 : 0) +
          grubs * 0.25 +
          inhibsEnemyDown * 2.4 +
          (hasSoul ? 3.2 : 0) +
          (P.adc.champion.push + P.top.champion.push) * 0.12;
        return avgFight + siegeBonus + dEdge * 0.28 + gaussianNoise() * 7.6;
      };

      const pwrA = pushPower(pA, baronBuffA > 0, elderBuffA > 0, grubsA, inhibsDownOnB, soulWinner === "a", draftEdgeA);
      const pwrB = pushPower(pB, baronBuffB > 0, elderBuffB > 0, grubsB, inhibsDownOnA, soulWinner === "b", -draftEdgeA);
      const diff = pwrA - pwrB;

      if (Math.abs(diff) > 2.5 || min >= 33) {
        const atkSide: "a" | "b" = diff >= 0 ? "a" : "b";
        const W = atkSide === "a" ? pA : pB;
        const L = atkSide === "a" ? pB : pA;
        const bigWin = Math.abs(diff) > 8.5;

        // Registra uma teamfight real de meio/fim de jogo
        const wKills = bigWin ? 3 + (Math.random() < 0.45 ? 1 : 0) : 1 + (Math.random() < 0.6 ? 1 : 0);
        const lKills = bigWin ? (Math.random() < 0.4 ? 1 : 0) : Math.random() < 0.55 ? 1 : 0;

        let shutdownText = "";
        for (let k = 0; k < wKills; k++) {
          const killer = k === 0 ? W.adc : k === 1 ? W.mid : k === 2 ? W.top : W.jungle;
          const victim = L[ROLES[(k + 1) % 5]];
          const res = awardKill(killer, victim, [W.support, W.jungle, W.mid], !firstBloodDone);
          firstBloodDone = true;
          if (res.shutdownGold >= 300) shutdownText = ` (shutdown +${res.shutdownGold}g!)`;
        }
        for (let k = 0; k < lKills; k++) {
          awardKill(L.adc, W.support, [L.mid], false);
        }

        // Converte vitória em torres, inibidores e dano ao Nexus com ritmo real de LoL (28-40 min)!
        const hasSiegeBuff = atkSide === "a" ? baronBuffA > 0 || elderBuffA > 0 : baronBuffB > 0 || elderBuffB > 0;
        const towerGain = bigWin ? (hasSiegeBuff ? 3 : 2) : hasSiegeBuff ? 2 : 1;
        // Só permite quebrar a base antes dos 26 min se já tiver Barão ou vantagem esmagadora (+6.5k ouro)!
        const atkGoldLead = atkSide === "a" ? teamGold(pA) - teamGold(pB) : teamGold(pB) - teamGold(pA);
        const maxTowersAllowed = min < 24 && atkGoldLead < 6500 && !hasSiegeBuff ? 6 : 11;

        if (atkSide === "a") {
          const prevTowers = towersA;
          towersA = Math.min(maxTowersAllowed, towersA + towerGain);
          for (const r of ROLES) pA[r].gold += (towersA - prevTowers) * 145;
          if (towersA >= 7 && inhibsDownOnB < 3 && (bigWin || hasSiegeBuff || min >= 30)) {
            inhibsDownOnB++;
            inhibRespawnB = 5;
            if (prevTowers < 7 || inhibsDownOnB === 1) {
              pushEvent(
                min,
                40,
                "A",
                "inhib",
                `🏛️ INIBIDOR CAÍDO! ${tagA} vence a teamfight (${wKills}×${lKills})${shutdownText} e abre a base da ${tagB}!`,
                true,
              );
            }
          }
          if (towersA >= 9 && inhibsDownOnB >= 1 && (min >= 26 || atkGoldLead >= 7500)) {
            const nexusDmg = (bigWin ? 70 : 40) + (hasSiegeBuff ? 35 : 0) + (min >= 34 ? 32 : 0);
            nexusHpB = Math.max(0, nexusHpB - nexusDmg);
            if (nexusHpB <= 0) {
              towersA = 11;
              winner = "a";
            }
          }
        } else {
          const prevTowers = towersB;
          towersB = Math.min(maxTowersAllowed, towersB + towerGain);
          for (const r of ROLES) pB[r].gold += (towersB - prevTowers) * 145;
          if (towersB >= 7 && inhibsDownOnA < 3 && (bigWin || hasSiegeBuff || min >= 30)) {
            inhibsDownOnA++;
            inhibRespawnA = 5;
            if (prevTowers < 7 || inhibsDownOnA === 1) {
              pushEvent(
                min,
                40,
                "B",
                "inhib",
                `🏛️ INIBIDOR CAÍDO! ${tagB} vence a teamfight (${wKills}×${lKills})${shutdownText} e abre a base da ${tagA}!`,
                true,
              );
            }
          }
          if (towersB >= 9 && inhibsDownOnA >= 1 && (min >= 26 || atkGoldLead >= 7500)) {
            const nexusDmg = (bigWin ? 70 : 40) + (hasSiegeBuff ? 35 : 0) + (min >= 34 ? 32 : 0);
            nexusHpA = Math.max(0, nexusHpA - nexusDmg);
            if (nexusHpA <= 0) {
              towersB = 11;
              winner = "b";
            }
          }
        }

        if (winner) {
          const hero = W.adc.impact >= W.mid.impact ? W.adc : W.mid;
          pushEvent(
            min,
            50,
            winner === "a" ? "A" : "B",
            "nexus",
            `💥 NEXUS DESTRUÍDO! ${winner === "a" ? tagA : tagB} vence a luta final (${wKills}×${lKills}) com ${hero.ign} (${hero.champion.name}) brilhando e fecha o jogo aos ${min} minutos!`,
            true,
          );
          recordSnapshot(min);
          break;
        } else if (bigWin && min >= 22) {
          const hero = W.adc.impact >= W.mid.impact ? W.adc : W.mid;
          pushEvent(
            min,
            25 + Math.floor(Math.random() * 20),
            atkSide === "a" ? "A" : "B",
            "teamfight",
            `⚔️ TEAMFIGHT DECISIVA! ${hero.ign} (${hero.champion.name}) carrega a luta (${wKills}×${lKills}) para a ${atkSide === "a" ? tagA : tagB}${shutdownText}!`,
            wKills >= 3,
          );
        }
      }
    }

    // Registra picos de vantagem de ouro (para detectar viradas reais!)
    const curDiff = teamGold(pA) - teamGold(pB);
    if (curDiff > peakLeadA) peakLeadA = curDiff;
    if (-curDiff > peakLeadB) peakLeadB = -curDiff;

    // Salva snapshot periódico da linha do tempo
    if (min % 3 === 0 || min === 14 || min === 20 || min === 25) {
      recordSnapshot(min);
    }
  }

  // Fallback de desempate caso chegue ao minuto 52 sem Nexus destruído (Base Race / Luta Final!)
  if (!winner) {
    const finalA = ROLES.reduce((s, r) => s + combatPowerAt(pA[r], 50, "teamfight"), 0) + gaussianNoise() * 16;
    const finalB = ROLES.reduce((s, r) => s + combatPowerAt(pB[r], 50, "teamfight"), 0) + gaussianNoise() * 16;
    winner = finalA === finalB ? (Math.random() < 0.5 ? "a" : "b") : finalA > finalB ? "a" : "b";
    if (winner === "a") {
      towersA = 11;
      nexusHpB = 0;
    } else {
      towersB = 11;
      nexusHpA = 0;
    }
    pushEvent(
      finalMinute,
      45,
      winner === "a" ? "A" : "B",
      "nexus",
      `💥 BASE RACE AOS ${finalMinute} MINUTOS! ${winner === "a" ? tagA : tagB} vence o all-in final pelo Nexus!`,
      true,
    );
    recordSnapshot(finalMinute);
  }

  // =========================================================================
  // BOXSCORE FINAL DOS 10 JOGADORES, RATING & MVP REAL DO MAPA
  // =========================================================================
  const buildBoxscore = (players: Record<PlayerRole, ActivePlayer>, wonMap: boolean): PlayerBoxscore[] => {
    return ROLES.map((r) => {
      const p = players[r];
      const kdaRatio = (p.kills + p.assists * 0.7) / Math.max(1, p.deaths);
      const rawRating =
        (wonMap ? 7.1 : 5.5) +
        Math.min(2.1, kdaRatio * 0.24) +
        clamp(p.impact * 0.08, -0.8, 1.4) +
        p.clutchPlays * 0.35;
      return {
        playerId: p.id,
        ign: p.ign,
        role: p.role,
        champion: p.champion.name,
        kills: p.kills,
        deaths: p.deaths,
        assists: p.assists,
        cs: Math.round(p.cs),
        gold: Math.round(p.gold),
        level: p.level,
        items: goldToItems(p.gold),
        rating: Number(clamp(rawRating, 3.8, 9.9).toFixed(1)),
        isMvp: false,
      };
    });
  };

  const boxA = buildBoxscore(pA, winner === "a");
  const boxB = buildBoxscore(pB, winner === "b");
  const winBox = winner === "a" ? boxA : boxB;
  const winPlayers = winner === "a" ? pA : pB;

  let mvpEntry = winBox[0];
  let bestMvpScore = -Infinity;
  for (const entry of winBox) {
    const ap = winPlayers[entry.role];
    const score = entry.rating * 10 + ap.impact * 1.4 + ap.clutchPlays * 5 + (entry.kills * 1.5 + entry.assists * 0.8 - entry.deaths * 1.2);
    if (score > bestMvpScore) {
      bestMvpScore = score;
      mvpEntry = entry;
    }
  }
  mvpEntry.isMvp = true;
  mvpEntry.rating = Number(Math.max(8.4, Math.min(9.9, mvpEntry.rating + 0.3)).toFixed(1));

  // Normaliza snapshots para exatamente 11 passos (0..10) para a transmissão Ao Vivo
  const snapshots: LiveMapSnapshot[] = [];
  for (let s = 0; s <= 10; s++) {
    const targetMin = (finalMinute * s) / 10;
    let closest = rawTimeline[0];
    let bestDist = Infinity;
    for (const snap of rawTimeline) {
      const dist = Math.abs(snap.clockMins - targetMin);
      if (dist <= bestDist) {
        bestDist = dist;
        closest = snap;
      }
    }
    const isFinalStep = s === 10;
    snapshots.push({
      ...closest,
      step: s,
      liveProbA: isFinalStep ? (winner === "a" ? 0.99 : 0.01) : closest.liveProbA,
    });
  }

  // Ordena eventos cronologicamente e mapeia para steps 1..10
  rawEvents.sort((a, b) => a.timeLabel.localeCompare(b.timeLabel));
  const events: LiveMapEvent[] = rawEvents.map((ev) => {
    const step =
      ev.kind === "draft"
        ? 1
        : ev.kind === "nexus"
          ? 10
          : clamp(Math.round((ev.minute / Math.max(1, finalMinute)) * 9) + 1, 1, 9);
    return { ...ev, atStep: step };
  });

  const gA = teamGold(pA);
  const gB = teamGold(pB);
  const kA = teamKills(pA);
  const kB = teamKills(pB);
  const wasComeback = (winner === "a" && peakLeadB >= 3200) || (winner === "b" && peakLeadA >= 3200);
  // Zebra real só acontece quando o vencedor é MUITO inferior (mínimo 12 pts E >= 14% abaixo do favorito).
  // Ex.: 190 vs 203 (6,4% de diferença) é duelo parelho, NÃO zebra; 165 vs 203 (18,7%) ou 80 vs 96 (16,7%) é ZEBRA.
  const loserOvr = winner === "a" ? ovrB : ovrA;
  const winnerOvr = winner === "a" ? ovrA : ovrB;
  const ovrGap = loserOvr - winnerOvr;
  const wasUpset = ovrGap >= 12 && ovrGap / Math.max(60, loserOvr) >= 0.14;

  const summary = hadBaronSteal
    ? `Virada com roubo de Barão! ${mvpEntry.ign} (${mvpEntry.champion}) fechou ${mvpEntry.kills}/${mvpEntry.deaths}/${mvpEntry.assists} em ${finalMinute}m.`
    : wasComeback
      ? `Virada épica em ${finalMinute}m comandada por ${mvpEntry.ign} de ${mvpEntry.champion} (${mvpEntry.kills}/${mvpEntry.deaths}/${mvpEntry.assists}).`
      : `${mvpEntry.ign} (${mvpEntry.champion} · ${mvpEntry.kills}/${mvpEntry.deaths}/${mvpEntry.assists}) comandou a vitória em ${finalMinute}m.`;

  return {
    winner,
    durationMin: finalMinute,
    killsA: kA,
    killsB: kB,
    goldA: gA,
    goldB: gB,
    goldDiffA: gA - gB,
    towersA,
    towersB,
    inhibsA: inhibsDownOnB,
    inhibsB: inhibsDownOnA,
    drakesA,
    drakesB,
    grubsA,
    grubsB,
    baronsA,
    baronsB,
    eldersA,
    eldersB,
    soulWinner,
    soulType,
    blueSide,
    compA,
    compB,
    compLabelA: COMP_LABELS[compA].short,
    compLabelB: COMP_LABELS[compB].short,
    bansA: [...bansSetA],
    bansB: [...bansSetB],
    draftEdgeA: Number(draftEdgeA.toFixed(1)),
    wasComeback,
    wasUpset,
    hadBaronSteal,
    hadElderFight,
    mvpId: mvpEntry.playerId,
    mvpIgn: mvpEntry.ign,
    mvpRole: mvpEntry.role,
    mvpChampion: mvpEntry.champion,
    mvpKda: `${mvpEntry.kills}/${mvpEntry.deaths}/${mvpEntry.assists}`,
    mvpRating: mvpEntry.rating,
    summary,
    playersA: boxA,
    playersB: boxB,
    events,
    snapshots,
  };
}

/**
 * Simula uma série completa (Md1, Md3 ou Md5) usando o motor minuto a minuto de LoL,
 * carregando adaptação real entre mapas (Side Selection + Target-Bans no MVP do mapa anterior)
 * e calculando o MVP real da série somando K/D/A e impacto de todos os mapas!
 */
export function simulateFullSeries(
  bestOf: BestOf,
  ctx: MatchEngineContext,
): SimulatedSeriesReport {
  const needed = Math.ceil(bestOf / 2);
  let scoreA = 0;
  let scoreB = 0;
  let lastWinner: "a" | "b" | undefined;
  const seriesBansA: string[] = [];
  const seriesBansB: string[] = [];
  const maps: SimulatedMapOutcome[] = [];

  // Momento do dia na série (preparo de semana, leitura de meta e chance real de "dia mágico" / Cinderella run!)
  const seriesMomentumA =
    ctx.seriesMomentumA ?? (gaussianNoise() * 2.1 + (Math.random() < 0.06 ? 3.5 : 0));
  const seriesMomentumB =
    ctx.seriesMomentumB ?? (gaussianNoise() * 2.1 + (Math.random() < 0.06 ? 3.5 : 0));

  while (scoreA < needed && scoreB < needed) {
    const gameNumber = scoreA + scoreB + 1;
    const isEliminationGame = scoreA === needed - 1 || scoreB === needed - 1;

    const map = simulateMapByPlayers({
      ...ctx,
      gameNumber,
      scoreA,
      scoreB,
      needed,
      isEliminationGame,
      lastWinner,
      seriesBansA: [...seriesBansA],
      seriesBansB: [...seriesBansB],
      seriesMomentumA,
      seriesMomentumB,
    });

    maps.push(map);
    if (map.winner === "a") {
      scoreA++;
      lastWinner = "a";
      // Time B adapta no próximo mapa banindo o campeão que brilhou pelo Time A!
      if (!seriesBansA.includes(map.mvpChampion)) seriesBansA.push(map.mvpChampion);
    } else {
      scoreB++;
      lastWinner = "b";
      if (!seriesBansB.includes(map.mvpChampion)) seriesBansB.push(map.mvpChampion);
    }
  }

  const seriesWinner: "a" | "b" = scoreA >= needed ? "a" : "b";
  const winTeam = seriesWinner === "a" ? ctx.teamA : ctx.teamB;

  // Agrega K/D/A e notas reais de todos os mapas para eleger o MVP REAL da série!
  const agg = new Map<
    string,
    {
      playerId?: string;
      ign: string;
      role: PlayerRole;
      kills: number;
      deaths: number;
      assists: number;
      ratingSum: number;
      mvpMaps: number;
      bestChamp: string;
      bestChampRating: number;
    }
  >();

  for (const m of maps) {
    const list = seriesWinner === "a" ? m.playersA : m.playersB;
    for (const p of list) {
      const cur = agg.get(p.ign) ?? {
        playerId: p.playerId,
        ign: p.ign,
        role: p.role,
        kills: 0,
        deaths: 0,
        assists: 0,
        ratingSum: 0,
        mvpMaps: 0,
        bestChamp: p.champion,
        bestChampRating: -1,
      };
      cur.kills += p.kills;
      cur.deaths += p.deaths;
      cur.assists += p.assists;
      cur.ratingSum += p.rating;
      if (p.isMvp && m.winner === seriesWinner) cur.mvpMaps++;
      if (p.rating > cur.bestChampRating) {
        cur.bestChampRating = p.rating;
        cur.bestChamp = p.champion;
      }
      agg.set(p.ign, cur);
    }
  }

  let bestSeriesPlayer = [...agg.values()][0];
  let bestVal = -Infinity;
  for (const entry of agg.values()) {
    const avgR = entry.ratingSum / Math.max(1, maps.length);
    const val = avgR * 10 + entry.mvpMaps * 8 + (entry.kills * 1.2 + entry.assists * 0.6 - entry.deaths);
    if (val > bestVal) {
      bestVal = val;
      bestSeriesPlayer = entry;
    }
  }

  const hadSteal = maps.some((m) => m.hadBaronSteal && m.winner === seriesWinner);
  const hadComeback = maps.some((m) => m.wasComeback && m.winner === seriesWinner);
  const highlight = hadSteal
    ? `Decisivo em série épica com roubo de Barão (${bestSeriesPlayer.bestChamp})!`
    : hadComeback
      ? `Comandou a virada na série jogando de ${bestSeriesPlayer.bestChamp}.`
      : `Dominou a série no Summoner's Rift jogando de ${bestSeriesPlayer.bestChamp}.`;

  const mvp: MatchMvp | undefined =
    bestSeriesPlayer && winTeam
      ? {
          playerId: bestSeriesPlayer.playerId,
          playerName: bestSeriesPlayer.ign,
          role: bestSeriesPlayer.role,
          teamId: winTeam.id,
          teamTag: winTeam.tag,
          kda: `${bestSeriesPlayer.kills}/${bestSeriesPlayer.deaths}/${bestSeriesPlayer.assists}`,
          rating: Number(clamp(bestSeriesPlayer.ratingSum / Math.max(1, maps.length), 7.5, 9.9).toFixed(1)),
          champion: bestSeriesPlayer.bestChamp,
          highlight,
        }
      : undefined;

  return {
    a: scoreA,
    b: scoreB,
    winner: seriesWinner,
    teamATag: ctx.teamA?.tag ?? "A",
    teamBTag: ctx.teamB?.tag ?? "B",
    teamAName: ctx.teamA?.name ?? "Time A",
    teamBName: ctx.teamB?.name ?? "Time B",
    maps,
    mvp,
  };
}
