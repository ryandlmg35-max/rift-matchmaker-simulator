import type { PlayerRole } from "./types";

export type CompArchetype =
  | "early_aggro"
  | "teamfight"
  | "late_scaling"
  | "pick_skirmish"
  | "poke_siege"
  | "splitpush";

export interface ChampionDef {
  name: string;
  role: PlayerRole;
  /** Força na fase de rotas (0-14 min), escala 1..10 */
  early: number;
  /** Força em escaramuças / 1-2 itens (14-26 min), escala 1..10 */
  mid: number;
  /** Força em teamfights / 3-5 itens (26+ min), escala 1..10 */
  late: number;
  /** Estilo principal que alimenta a identidade da composição */
  archetypes: CompArchetype[];
  /** Capacidade de engage / pickoff / fronte */
  engage: number;
  /** Capacidade de carregar dano em luta */
  carry: number;
  /** Pressão de torre / splitpush */
  push: number;
}

export const COMP_LABELS: Record<CompArchetype, { name: string; short: string; desc: string }> = {
  early_aggro: {
    name: "Early Snowball & Dive",
    short: "Early Aggro",
    desc: "Pressiona rotas desde o nível 2, força Arauto/Vastilarvas e tenta fechar antes dos 28 min.",
  },
  teamfight: {
    name: "Front-to-Back 5v5",
    short: "Teamfight 5v5",
    desc: "Linha de frente pesada, controle de objetivo e lutas coordenadas em Dragão e Barão.",
  },
  late_scaling: {
    name: "Hypercarry Late-Game",
    short: "Late Scaling",
    desc: "Sofre no início, segura a base e escala monstruosamente a partir de 3 itens (28+ min).",
  },
  pick_skirmish: {
    name: "Pickoff & Skirmish",
    short: "Pick / Caça",
    desc: "Controle de visão agressivo para punir alvos isolados antes dos objetivos nascerem.",
  },
  poke_siege: {
    name: "Poke & Cerco de Torres",
    short: "Poke / Cerco",
    desc: "Desgasta o inimigo à distância, controla pressão de rota e derrete torres sem dar luta franca.",
  },
  splitpush: {
    name: "1-3-1 Splitpush",
    short: "Splitpush",
    desc: "Duelistas fortes nas laterais forçando respostas divididas no mapa inteiro.",
  },
};

/**
 * Matriz de contra-estilo real de League of Legends:
 * Retorna vantagem tática de compA sobre compB (-1.0 a +1.0).
 * - Dive/Early pune Scaling e Poke se conseguir snowballar.
 * - Teamfight Front-to-Back segura Dive/Early se empatar até o mid-game.
 * - Poke pune Teamfight lenta antes do engage.
 * - Pick pune Splitpush isolado ou Poke sem mobilidade.
 * - Splitpush pune Teamfight 5v5 que não consegue responder 1v1 na lateral.
 */
export function compMatchupEdge(compA: CompArchetype, compB: CompArchetype): number {
  if (compA === compB) return 0;
  const table: Record<CompArchetype, Partial<Record<CompArchetype, number>>> = {
    early_aggro: { late_scaling: -0.15, poke_siege: 0.45, teamfight: -0.4, pick_skirmish: 0.1 },
    teamfight: { early_aggro: 0.4, pick_skirmish: 0.35, poke_siege: -0.5, splitpush: -0.45 },
    late_scaling: { early_aggro: 0.15, teamfight: 0.35, poke_siege: 0.3, pick_skirmish: -0.35 },
    pick_skirmish: { poke_siege: 0.5, splitpush: 0.45, late_scaling: 0.35, teamfight: -0.35 },
    poke_siege: { teamfight: 0.5, splitpush: 0.25, early_aggro: -0.45, pick_skirmish: -0.5 },
    splitpush: { teamfight: 0.45, late_scaling: 0.25, pick_skirmish: -0.45, early_aggro: -0.15 },
  };
  return table[compA]?.[compB] ?? 0;
}

export const CHAMPIONS_BY_ROLE: Record<PlayerRole, ChampionDef[]> = {
  top: [
    { name: "Renekton", role: "top", early: 9, mid: 8, late: 5, archetypes: ["early_aggro", "pick_skirmish"], engage: 7, carry: 6, push: 7 },
    { name: "Rumble", role: "top", early: 9, mid: 9, late: 7, archetypes: ["early_aggro", "teamfight"], engage: 7, carry: 8, push: 7 },
    { name: "Jayce", role: "top", early: 9, mid: 8, late: 6, archetypes: ["poke_siege", "early_aggro"], engage: 3, carry: 8, push: 8 },
    { name: "Aatrox", role: "top", early: 7, mid: 9, late: 7, archetypes: ["teamfight", "early_aggro"], engage: 7, carry: 8, push: 7 },
    { name: "K'Sante", role: "top", early: 6, mid: 9, late: 8, archetypes: ["teamfight", "pick_skirmish"], engage: 8, carry: 7, push: 6 },
    { name: "Gnar", role: "top", early: 7, mid: 8, late: 8, archetypes: ["teamfight", "splitpush"], engage: 9, carry: 7, push: 8 },
    { name: "Jax", role: "top", early: 6, mid: 8, late: 10, archetypes: ["splitpush", "late_scaling"], engage: 6, carry: 9, push: 10 },
    { name: "Camille", role: "top", early: 6, mid: 8, late: 9, archetypes: ["splitpush", "pick_skirmish"], engage: 8, carry: 8, push: 9 },
    { name: "Ornn", role: "top", early: 5, mid: 8, late: 10, archetypes: ["teamfight", "late_scaling"], engage: 10, carry: 5, push: 5 },
    { name: "Gwen", role: "top", early: 5, mid: 8, late: 10, archetypes: ["late_scaling", "splitpush"], engage: 4, carry: 9, push: 9 },
    { name: "Fiora", role: "top", early: 7, mid: 8, late: 10, archetypes: ["splitpush", "late_scaling"], engage: 3, carry: 9, push: 10 },
    { name: "Ambessa", role: "top", early: 7, mid: 9, late: 8, archetypes: ["early_aggro", "teamfight"], engage: 8, carry: 8, push: 7 },
    { name: "Sion", role: "top", early: 5, mid: 7, late: 9, archetypes: ["teamfight", "poke_siege"], engage: 9, carry: 4, push: 8 },
    { name: "Kennen", role: "top", early: 8, mid: 8, late: 8, archetypes: ["teamfight", "early_aggro"], engage: 9, carry: 8, push: 6 },
  ],
  jungle: [
    { name: "Lee Sin", role: "jungle", early: 9, mid: 8, late: 5, archetypes: ["early_aggro", "pick_skirmish"], engage: 8, carry: 7, push: 5 },
    { name: "Nidalee", role: "jungle", early: 10, mid: 8, late: 5, archetypes: ["early_aggro", "poke_siege"], engage: 3, carry: 8, push: 7 },
    { name: "Elise", role: "jungle", early: 10, mid: 7, late: 4, archetypes: ["early_aggro", "pick_skirmish"], engage: 7, carry: 6, push: 6 },
    { name: "Xin Zhao", role: "jungle", early: 9, mid: 8, late: 6, archetypes: ["early_aggro", "teamfight"], engage: 8, carry: 6, push: 5 },
    { name: "Vi", role: "jungle", early: 7, mid: 9, late: 7, archetypes: ["pick_skirmish", "teamfight"], engage: 10, carry: 6, push: 5 },
    { name: "Jarvan IV", role: "jungle", early: 8, mid: 8, late: 7, archetypes: ["teamfight", "early_aggro"], engage: 9, carry: 6, push: 5 },
    { name: "Viego", role: "jungle", early: 6, mid: 9, late: 9, archetypes: ["pick_skirmish", "teamfight"], engage: 6, carry: 9, push: 6 },
    { name: "Sejuani", role: "jungle", early: 6, mid: 8, late: 8, archetypes: ["teamfight", "late_scaling"], engage: 9, carry: 4, push: 4 },
    { name: "Maokai", role: "jungle", early: 6, mid: 8, late: 9, archetypes: ["teamfight", "poke_siege"], engage: 9, carry: 4, push: 5 },
    { name: "Nocturne", role: "jungle", early: 6, mid: 9, late: 7, archetypes: ["pick_skirmish", "splitpush"], engage: 9, carry: 7, push: 6 },
    { name: "Skarner", role: "jungle", early: 7, mid: 9, late: 8, archetypes: ["teamfight", "pick_skirmish"], engage: 9, carry: 5, push: 5 },
    { name: "Wukong", role: "jungle", early: 7, mid: 9, late: 8, archetypes: ["teamfight", "early_aggro"], engage: 9, carry: 7, push: 6 },
    { name: "Zyra", role: "jungle", early: 8, mid: 8, late: 8, archetypes: ["poke_siege", "teamfight"], engage: 5, carry: 8, push: 7 },
    { name: "Karthus", role: "jungle", early: 5, mid: 8, late: 10, archetypes: ["late_scaling", "poke_siege"], engage: 2, carry: 10, push: 6 },
  ],
  mid: [
    { name: "LeBlanc", role: "mid", early: 9, mid: 9, late: 6, archetypes: ["pick_skirmish", "early_aggro"], engage: 6, carry: 8, push: 7 },
    { name: "Ahri", role: "mid", early: 7, mid: 9, late: 7, archetypes: ["pick_skirmish", "teamfight"], engage: 7, carry: 8, push: 6 },
    { name: "Taliyah", role: "mid", early: 7, mid: 9, late: 8, archetypes: ["pick_skirmish", "teamfight"], engage: 7, carry: 8, push: 7 },
    { name: "Orianna", role: "mid", early: 7, mid: 8, late: 9, archetypes: ["teamfight", "late_scaling"], engage: 7, carry: 9, push: 6 },
    { name: "Azir", role: "mid", early: 6, mid: 8, late: 10, archetypes: ["late_scaling", "teamfight"], engage: 8, carry: 10, push: 8 },
    { name: "Syndra", role: "mid", early: 8, mid: 9, late: 8, archetypes: ["pick_skirmish", "poke_siege"], engage: 6, carry: 9, push: 6 },
    { name: "Yone", role: "mid", early: 6, mid: 8, late: 10, archetypes: ["splitpush", "teamfight"], engage: 8, carry: 10, push: 8 },
    { name: "Sylas", role: "mid", early: 7, mid: 9, late: 8, archetypes: ["early_aggro", "pick_skirmish"], engage: 8, carry: 8, push: 6 },
    { name: "Corki", role: "mid", early: 8, mid: 9, late: 8, archetypes: ["poke_siege", "early_aggro"], engage: 3, carry: 9, push: 8 },
    { name: "Viktor", role: "mid", early: 6, mid: 8, late: 10, archetypes: ["late_scaling", "poke_siege"], engage: 4, carry: 10, push: 7 },
    { name: "Aurora", role: "mid", early: 7, mid: 9, late: 9, archetypes: ["teamfight", "pick_skirmish"], engage: 8, carry: 9, push: 6 },
    { name: "Galio", role: "mid", early: 7, mid: 9, late: 7, archetypes: ["teamfight", "early_aggro"], engage: 9, carry: 6, push: 6 },
    { name: "Akali", role: "mid", early: 6, mid: 9, late: 8, archetypes: ["pick_skirmish", "splitpush"], engage: 6, carry: 9, push: 7 },
    { name: "Smolder", role: "mid", early: 4, mid: 7, late: 10, archetypes: ["late_scaling", "poke_siege"], engage: 2, carry: 10, push: 7 },
  ],
  adc: [
    { name: "Kalista", role: "adc", early: 10, mid: 8, late: 5, archetypes: ["early_aggro", "pick_skirmish"], engage: 6, carry: 8, push: 8 },
    { name: "Draven", role: "adc", early: 10, mid: 9, late: 6, archetypes: ["early_aggro", "splitpush"], engage: 2, carry: 9, push: 8 },
    { name: "Lucian", role: "adc", early: 9, mid: 8, late: 6, archetypes: ["early_aggro", "pick_skirmish"], engage: 3, carry: 8, push: 8 },
    { name: "Varus", role: "adc", early: 9, mid: 8, late: 7, archetypes: ["poke_siege", "early_aggro"], engage: 6, carry: 8, push: 8 },
    { name: "Ezreal", role: "adc", early: 8, mid: 9, late: 7, archetypes: ["poke_siege", "splitpush"], engage: 2, carry: 8, push: 8 },
    { name: "Ashe", role: "adc", early: 8, mid: 8, late: 8, archetypes: ["pick_skirmish", "teamfight"], engage: 8, carry: 8, push: 7 },
    { name: "Kai'Sa", role: "adc", early: 6, mid: 9, late: 9, archetypes: ["pick_skirmish", "teamfight"], engage: 4, carry: 10, push: 7 },
    { name: "Xayah", role: "adc", early: 6, mid: 8, late: 9, archetypes: ["teamfight", "late_scaling"], engage: 4, carry: 9, push: 7 },
    { name: "Jinx", role: "adc", early: 5, mid: 7, late: 10, archetypes: ["late_scaling", "teamfight"], engage: 2, carry: 10, push: 9 },
    { name: "Zeri", role: "adc", early: 5, mid: 8, late: 10, archetypes: ["late_scaling", "teamfight"], engage: 3, carry: 10, push: 8 },
    { name: "Aphelios", role: "adc", early: 5, mid: 8, late: 10, archetypes: ["late_scaling", "teamfight"], engage: 3, carry: 10, push: 8 },
    { name: "Caitlyn", role: "adc", early: 9, mid: 7, late: 9, archetypes: ["poke_siege", "early_aggro"], engage: 3, carry: 9, push: 10 },
    { name: "Jhin", role: "adc", early: 7, mid: 8, late: 8, archetypes: ["pick_skirmish", "poke_siege"], engage: 5, carry: 8, push: 7 },
    { name: "Corki", role: "adc", early: 8, mid: 9, late: 8, archetypes: ["poke_siege", "early_aggro"], engage: 2, carry: 9, push: 8 },
  ],
  support: [
    { name: "Nautilus", role: "support", early: 9, mid: 8, late: 7, archetypes: ["early_aggro", "pick_skirmish"], engage: 10, carry: 3, push: 4 },
    { name: "Leona", role: "support", early: 9, mid: 8, late: 7, archetypes: ["early_aggro", "teamfight"], engage: 10, carry: 3, push: 4 },
    { name: "Rell", role: "support", early: 7, mid: 9, late: 8, archetypes: ["teamfight", "early_aggro"], engage: 10, carry: 3, push: 4 },
    { name: "Rakan", role: "support", early: 7, mid: 9, late: 9, archetypes: ["teamfight", "pick_skirmish"], engage: 10, carry: 4, push: 4 },
    { name: "Alistar", role: "support", early: 7, mid: 8, late: 8, archetypes: ["teamfight", "early_aggro"], engage: 9, carry: 3, push: 4 },
    { name: "Thresh", role: "support", early: 8, mid: 8, late: 8, archetypes: ["pick_skirmish", "late_scaling"], engage: 8, carry: 4, push: 4 },
    { name: "Braum", role: "support", early: 6, mid: 8, late: 9, archetypes: ["teamfight", "late_scaling"], engage: 6, carry: 3, push: 4 },
    { name: "Renata Glasc", role: "support", early: 7, mid: 8, late: 10, archetypes: ["teamfight", "late_scaling"], engage: 7, carry: 5, push: 5 },
    { name: "Lulu", role: "support", early: 7, mid: 8, late: 10, archetypes: ["late_scaling", "poke_siege"], engage: 3, carry: 5, push: 5 },
    { name: "Karma", role: "support", early: 9, mid: 8, late: 6, archetypes: ["poke_siege", "early_aggro"], engage: 3, carry: 5, push: 7 },
    { name: "Poppy", role: "support", early: 8, mid: 9, late: 7, archetypes: ["pick_skirmish", "teamfight"], engage: 8, carry: 4, push: 4 },
    { name: "Bard", role: "support", early: 7, mid: 9, late: 8, archetypes: ["pick_skirmish", "splitpush"], engage: 8, carry: 5, push: 5 },
  ],
};

/**
 * Calcula a força efetiva de um campeão num dado minuto da partida (0..50).
 * Interpola suavemente entre Early (min 1..14), Mid (min 14..26) e Late (min 26..42+).
 */
export function championPowerAtMinute(champ: ChampionDef, minute: number): number {
  if (minute <= 12) return champ.early;
  if (minute <= 21) {
    const t = (minute - 12) / 9;
    return champ.early + (champ.mid - champ.early) * t;
  }
  const t = Math.min(1, (minute - 21) / 10);
  return champ.mid + (champ.late - champ.mid) * t;
}
