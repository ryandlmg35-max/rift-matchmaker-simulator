import type { Player, PlayerRole, Team } from "./types";
import { getResolvedAttrs, pickStarters } from "./players";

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
  isEliminationGame?: boolean;
  lastWinner?: "a" | "b";
}

export interface SimulatedMapOutcome {
  winner: "a" | "b";
  durationMin: number;
  goldDiffA: number;
  mvpIgn?: string;
  mvpRole?: PlayerRole;
  summary: string;
}

interface ResolvedStarter {
  ign: string;
  role: PlayerRole;
  mechanics: number;
  gameIq: number;
  clutch: number;
  consistency: number;
  aggression: number;
  adaptability: number;
  intlExperience: number;
  mentality: number;
}

/** Ruído gaussiano aproximado (-1..+1 com média 0) — mais natural que Math.random() uniforme. */
function gaussianNoise(): number {
  return (Math.random() + Math.random() + Math.random() - 1.5) * 0.95;
}

function resolveFiveStarters(roster: Player[] | undefined, fallbackTag: string): Record<PlayerRole, ResolvedStarter> {
  const starters = pickStarters(roster ?? []);
  const byRole = new Map<PlayerRole, Player>();
  for (const p of starters) byRole.set(p.role, p);

  const roles: PlayerRole[] = ["top", "jungle", "mid", "adc", "support"];
  const out = {} as Record<PlayerRole, ResolvedStarter>;

  for (const role of roles) {
    const p = byRole.get(role);
    if (p) {
      const a = getResolvedAttrs(p.attrs, p.ign, p.role, p.country, p.age);
      out[role] = {
        ign: p.ign,
        role,
        mechanics: a.mechanics,
        gameIq: a.gameIq,
        clutch: a.clutch,
        consistency: a.consistency,
        aggression: a.aggression,
        adaptability: a.adaptability,
        intlExperience: a.intlExperience,
        mentality: a.mentality,
      };
    } else {
      out[role] = {
        ign: `${fallbackTag}_${role.toUpperCase()}`,
        role,
        mechanics: 62,
        gameIq: 62,
        clutch: 60,
        consistency: 60,
        aggression: 60,
        adaptability: 60,
        intlExperience: 30,
        mentality: 60,
      };
    }
  }
  return out;
}

/**
 * Desempenho real de um jogador NESTE mapa específico:
 * - Jogadores com Consistência alta jogam quase sempre no teto real deles.
 * - Jogadores inconstantes têm dias de "hard carry" e dias de "apagão".
 * - Pressão de Playoff/Final/Internacional afeta quem tem Mentalidade/Clutch/Exp. Int. baixa.
 */
function rollPlayerDayForm(
  p: ResolvedStarter,
  opts: { isIntl?: boolean; isPlayoff?: boolean; isFinal?: boolean; isElimination?: boolean; teamForm: number },
): number {
  // Variância individual inversamente proporcional à consistência (95 cons = ±2.5 | 60 cons = ±8.5)
  const clampedCons = Math.max(30, Math.min(115, p.consistency));
  const variance = Math.max(2.2, (115 - clampedCons) * 0.14);
  let formShift = gaussianNoise() * variance;

  // Forma/momentum do time influencia levemente o dia dos jogadores (±1.2)
  formShift += ((opts.teamForm - 50) / 50) * 1.2;

  // Pressão de palco grande (Playoffs / Final / Jogo 5):
  if (opts.isPlayoff || opts.isFinal || opts.isElimination) {
    const pressureWeight = opts.isElimination ? 1.35 : opts.isFinal ? 1.15 : 0.75;
    const mentalEdge = ((p.mentality + p.clutch) / 2 - 72) * 0.08 * pressureWeight;
    formShift += mentalEdge;
  }

  // Palco internacional: experiência internacional ajuda a manter a calma
  if (opts.isIntl) {
    const intlEdge = (p.intlExperience - 55) * 0.045;
    formShift += intlEdge;
  }

  return formShift;
}

/**
 * Simula UM MAPA completo jogado pelos 10 jogadores em 4 fases reais:
 * 1) Draft & Adaptação (adaptability + gameIq + side selection pós-derrota)
 * 2) Fase de Rotas (Top 1v1, Mid 1v1, Bot 2v2 + Ganks/Pathing da Jungle)
 * 3) Mid-Game Macro & Objetivos (Dragões, Arauto, Torres, Pickoffs)
 * 4) Late-Game Teamfights, Barão & Ancião (Clutch + Mecânica dos Carries + Mentalidade)
 */
export function simulateMapByPlayers(ctx: MatchEngineContext): SimulatedMapOutcome {
  const sA = resolveFiveStarters(ctx.rosterA, ctx.teamA?.tag ?? "A");
  const sB = resolveFiveStarters(ctx.rosterB, ctx.teamB?.tag ?? "B");

  const synergyA = Math.max(0, Math.min(50, ctx.teamA?.synergy ?? 15));
  const synergyB = Math.max(0, Math.min(50, ctx.teamB?.synergy ?? 15));
  const cultureA = Math.max(0, Math.min(100, ctx.teamA?.culture ?? 50));
  const cultureB = Math.max(0, Math.min(100, ctx.teamB?.culture ?? 50));

  const roles: PlayerRole[] = ["top", "jungle", "mid", "adc", "support"];
  const dayA = {} as Record<PlayerRole, number>;
  const dayB = {} as Record<PlayerRole, number>;
  const impactA = {} as Record<PlayerRole, number>;
  const impactB = {} as Record<PlayerRole, number>;

  for (const r of roles) {
    dayA[r] = rollPlayerDayForm(sA[r], {
      isIntl: ctx.isIntl,
      isPlayoff: ctx.isPlayoff,
      isFinal: ctx.isFinal,
      isElimination: ctx.isEliminationGame,
      teamForm: ctx.formA ?? 50,
    });
    dayB[r] = rollPlayerDayForm(sB[r], {
      isIntl: ctx.isIntl,
      isPlayoff: ctx.isPlayoff,
      isFinal: ctx.isFinal,
      isElimination: ctx.isEliminationGame,
      teamForm: ctx.formB ?? 50,
    });
    impactA[r] = 0;
    impactB[r] = 0;
  }

  // =========================================================================
  // FASE 1: DRAFT & ADAPTAÇÃO (Side Selection + Adaptability + Game IQ)
  // =========================================================================
  const avgAdaptA = roles.reduce((s, r) => s + sA[r].adaptability, 0) / 5;
  const avgAdaptB = roles.reduce((s, r) => s + sB[r].adaptability, 0) / 5;
  const avgIqA = roles.reduce((s, r) => s + sA[r].gameIq, 0) / 5;
  const avgIqB = roles.reduce((s, r) => s + sB[r].gameIq, 0) / 5;

  // Quem perdeu o mapa anterior escolhe lado azul e pode ajustar o draft (proporcional à sua adaptabilidade)
  let sideSelectionBonus = 0;
  if ((ctx.gameNumber ?? 1) > 1 && ctx.lastWinner) {
    sideSelectionBonus = ctx.lastWinner === "b" ? 2.4 : -2.4;
  }

  const draftEdgeA =
    (avgAdaptA - avgAdaptB) * 0.25 +
    (avgIqA - avgIqB) * 0.15 +
    sideSelectionBonus +
    gaussianNoise() * 3.5;

  // =========================================================================
  // FASE 2: FASE DE ROTAS (0–14 min) — 3 Lanes + Impacto da Jungle
  // =========================================================================
  // Top 1v1 (mecânica + agressividade + leitura)
  const topScoreA = sA.top.mechanics * 0.65 + sA.top.aggression * 0.2 + sA.top.gameIq * 0.15 + dayA.top;
  const topScoreB = sB.top.mechanics * 0.65 + sB.top.aggression * 0.2 + sB.top.gameIq * 0.15 + dayB.top;
  const topDiff = topScoreA - topScoreB + draftEdgeA * 0.2;
  impactA.top += topDiff;
  impactB.top -= topDiff;

  // Mid 1v1 (prioridade de rota + mecânica + roaming)
  const midScoreA = sA.mid.mechanics * 0.6 + sA.mid.gameIq * 0.25 + sA.mid.aggression * 0.15 + dayA.mid;
  const midScoreB = sB.mid.mechanics * 0.6 + sB.mid.gameIq * 0.25 + sB.mid.aggression * 0.15 + dayB.mid;
  const midDiff = midScoreA - midScoreB + draftEdgeA * 0.25;
  impactA.mid += midDiff * 1.15;
  impactB.mid -= midDiff * 1.15;

  // Bot 2v2 (ADC + Support + sinergia do time)
  const botScoreA =
    (sA.adc.mechanics * 0.65 + sA.adc.consistency * 0.2 + sA.adc.aggression * 0.15 + dayA.adc) * 0.58 +
    (sA.support.gameIq * 0.45 + sA.support.mechanics * 0.35 + sA.support.aggression * 0.2 + dayA.support) * 0.42 +
    synergyA * 0.04;
  const botScoreB =
    (sB.adc.mechanics * 0.65 + sB.adc.consistency * 0.2 + sB.adc.aggression * 0.15 + dayB.adc) * 0.58 +
    (sB.support.gameIq * 0.45 + sB.support.mechanics * 0.35 + sB.support.aggression * 0.2 + dayB.support) * 0.42 +
    synergyB * 0.04;
  const botDiff = botScoreA - botScoreB + draftEdgeA * 0.2;
  impactA.adc += botDiff * 0.7;
  impactA.support += botDiff * 0.5;
  impactB.adc -= botDiff * 0.7;
  impactB.support -= botDiff * 0.5;

  // Jungle Pathing & Ganks (influenciado pela prioridade do Mid!)
  const jngScoreA =
    sA.jungle.gameIq * 0.45 +
    sA.jungle.mechanics * 0.35 +
    sA.jungle.aggression * 0.2 +
    dayA.jungle +
    Math.max(-3, Math.min(3, midDiff * 0.18));
  const jngScoreB =
    sB.jungle.gameIq * 0.45 +
    sB.jungle.mechanics * 0.35 +
    sB.jungle.aggression * 0.2 +
    dayB.jungle -
    Math.max(-3, Math.min(3, midDiff * 0.18));
  const jngDiff = jngScoreA - jngScoreB;
  impactA.jungle += jngDiff * 1.1;
  impactB.jungle -= jngDiff * 1.1;

  // Ouro acumulado aos 14 minutos (em unidades de ouro real: 1 ponto de diff ≈ 210g)
  let goldDiffA = Math.round((topDiff * 0.9 + midDiff * 1.15 + botDiff * 1.1 + jngDiff * 1.15) * 185);

  // =========================================================================
  // FASE 3: MID-GAME MACRO & OBJETIVOS (14–26 min — Dragões, Arauto, Pickoffs)
  // =========================================================================
  // Macro de rotações (Jungle + Support + Mid Game IQ + Sinergia)
  const macroA =
    sA.jungle.gameIq * 0.35 +
    sA.support.gameIq * 0.35 +
    sA.mid.gameIq * 0.2 +
    sA.top.gameIq * 0.1 +
    synergyA * 0.06 +
    (cultureA - 50) * 0.03;
  const macroB =
    sB.jungle.gameIq * 0.35 +
    sB.support.gameIq * 0.35 +
    sB.mid.gameIq * 0.2 +
    sB.top.gameIq * 0.1 +
    synergyB * 0.06 +
    (cultureB - 50) * 0.03;

  // 3 disputas reais de objetivo no Mid-Game (Arauto + 2 Dragões)
  let objectivesA = 0;
  let objectivesB = 0;
  for (let obj = 0; obj < 3; obj++) {
    const goldFactor = Math.max(-9, Math.min(9, goldDiffA / 650));
    const skirmishA =
      macroA * 0.55 +
      ((sA.jungle.mechanics + sA.mid.mechanics + sA.support.clutch) / 3) * 0.45 +
      goldFactor +
      gaussianNoise() * 5.2;
    const skirmishB =
      macroB * 0.55 +
      ((sB.jungle.mechanics + sB.mid.mechanics + sB.support.clutch) / 3) * 0.45 +
      gaussianNoise() * 5.2;

    if (skirmishA >= skirmishB) {
      objectivesA++;
      goldDiffA += 950 + Math.round(Math.max(0, skirmishA - skirmishB) * 65);
      impactA.jungle += 3;
      impactA.support += 2.5;
    } else {
      objectivesB++;
      goldDiffA -= 950 + Math.round(Math.max(0, skirmishB - skirmishA) * 65);
      impactB.jungle += 3;
      impactB.support += 2.5;
    }
  }

  // Decisão de risco / Pickoff no Mid-Game:
  // Time atrás tenta forçar jogada — se o líder vacilar em consistência/mentalidade, sofre virada de ouro!
  const throwCheck = gaussianNoise() * 4.5;
  if (goldDiffA > 2000 && sA.adc.consistency + sA.mid.mentality < sB.support.gameIq + sB.jungle.clutch + throwCheck * 3) {
    goldDiffA -= 1800; // Pickoff encontrou o carry adversário!
    impactB.support += 4;
  } else if (goldDiffA < -2000 && sB.adc.consistency + sB.mid.mentality < sA.support.gameIq + sA.jungle.clutch + throwCheck * 3) {
    goldDiffA += 1800;
    impactA.support += 4;
  }

  // Se um time já abriu stomp absurdo (> 7.5k de ouro aos 25 min), fecha o jogo rápido!
  if (Math.abs(goldDiffA) >= 7500) {
    const winner: "a" | "b" = goldDiffA > 0 ? "a" : "b";
    const mvp = pickMapMvp(winner === "a" ? sA : sB, winner === "a" ? impactA : impactB);
    return {
      winner,
      durationMin: 24 + Math.floor(Math.random() * 5),
      goldDiffA,
      mvpIgn: mvp.ign,
      mvpRole: mvp.role,
      summary: `Domínio absoluto no early/mid-game liderado por ${mvp.ign} (${mvp.role.toUpperCase()}).`,
    };
  }

  // =========================================================================
  // FASE 4: LATE-GAME TEAMFIGHTS, BARÃO & ANCIÃO (26–42 min — Clutch decide!)
  // =========================================================================
  const teamfightPower = (s: Record<PlayerRole, ResolvedStarter>, d: Record<PlayerRole, number>, syn: number) =>
    (s.adc.mechanics * 0.55 + s.adc.clutch * 0.45 + d.adc * 0.6) * 0.28 +
    (s.mid.mechanics * 0.5 + s.mid.clutch * 0.5 + d.mid * 0.6) * 0.25 +
    (s.top.clutch * 0.45 + s.top.mechanics * 0.35 + s.top.mentality * 0.2 + d.top * 0.5) * 0.17 +
    (s.jungle.clutch * 0.5 + s.jungle.gameIq * 0.5 + d.jungle * 0.5) * 0.16 +
    (s.support.clutch * 0.5 + s.support.gameIq * 0.5 + d.support * 0.5) * 0.14 +
    syn * 0.08;

  // Até 2 lutas decisivas (Barão + Alma/Ancião)
  let tfWinsA = 0;
  let tfWinsB = 0;
  for (let fight = 0; fight < 2; fight++) {
    const goldEdge = Math.max(-11, Math.min(11, goldDiffA / 680));
    const soulEdge = (objectivesA - objectivesB) * 1.1;
    const tfA = teamfightPower(sA, dayA, synergyA) + goldEdge + soulEdge + gaussianNoise() * 5.8;
    const tfB = teamfightPower(sB, dayB, synergyB) + gaussianNoise() * 5.8;

    if (tfA >= tfB) {
      tfWinsA++;
      goldDiffA += 2200;
      impactA.adc += 4.5;
      impactA.mid += 4;
    } else {
      tfWinsB++;
      goldDiffA -= 2200;
      impactB.adc += 4.5;
      impactB.mid += 4;
    }
  }

  // Luta final pelo Nexus (se empatou 1–1 nas teamfights, decide no Elder / Clutch final!)
  let winner: "a" | "b";
  let durationMin = 31 + Math.floor(Math.random() * 7);
  if (tfWinsA === 2) {
    winner = "a";
  } else if (tfWinsB === 2) {
    winner = "b";
  } else {
    durationMin = 37 + Math.floor(Math.random() * 8);
    const elderA =
      teamfightPower(sA, dayA, synergyA) +
      Math.max(-8, Math.min(8, goldDiffA / 800)) +
      ((sA.adc.clutch + sA.mid.clutch) / 2 - (sB.adc.clutch + sB.mid.clutch) / 2) * 0.25 +
      gaussianNoise() * 6.0;
    const elderB = teamfightPower(sB, dayB, synergyB) + gaussianNoise() * 6.0;
    winner = elderA >= elderB ? "a" : "b";
  }

  const mvp = pickMapMvp(winner === "a" ? sA : sB, winner === "a" ? impactA : impactB);
  return {
    winner,
    durationMin,
    goldDiffA,
    mvpIgn: mvp.ign,
    mvpRole: mvp.role,
    summary: `Decidido na teamfight de late-game com atuação de gala de ${mvp.ign} (${durationMin}m).`,
  };
}

function pickMapMvp(
  starters: Record<PlayerRole, ResolvedStarter>,
  impacts: Record<PlayerRole, number>,
): ResolvedStarter {
  const roles: PlayerRole[] = ["top", "jungle", "mid", "adc", "support"];
  let bestRole: PlayerRole = "mid";
  let bestVal = -Infinity;
  for (const r of roles) {
    const score = impacts[r] + starters[r].mechanics * 0.1 + starters[r].clutch * 0.1;
    if (score > bestVal) {
      bestVal = score;
      bestRole = r;
    }
  }
  return starters[bestRole];
}
