import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  FastForward,
  Pause,
  Play,
  Radio,
  Sparkles,
  Swords,
  Trophy,
  X,
  Zap,
} from "lucide-react";
import type { CareerTeam, Championship, Match, Player, Team } from "@/lib/lol/types";
import { TeamLogo } from "./team-logo";
import { PlayerAvatar } from "./player-avatar";
import { GrandFinalCinematic, TrophyArt } from "./grand-final-cinematic";
import {
  getMomentumState,
  seasonRecords,
  winProbability,
  type MatchSimulationContext,
} from "@/lib/lol/momentum";
import { effectiveRating, ensureRoster, pickStarters, rosterAverageAttrs } from "@/lib/lol/players";
import { useStore } from "@/lib/lol/store";
import { seriesRanking } from "@/lib/lol/promotion";
import { detectEliteEventType, getEliteArena } from "@/lib/lol/international";
import worldsArena from "@/assets/worlds-arena.jpg.asset.json";
import msiArena from "@/assets/msi-arena.jpg.asset.json";
import { Button } from "@/components/ui/button";
import {
  buildSimulatorUniverseContext,
  generateFinalTeaserWithAI,
  generateFinalsMvpSpeechWithAI,
  generateTrashTalkWithAI,
  isGeminiEnabled,
  type AITrashTalk,
} from "@/lib/lol/ai-brain";
import { buildMatchStorylineDossier } from "@/lib/lol/teaser-storylines";
import {
  cacheSeriesReport,
  simulateMapByPlayers,
  type LivePlayerSnapshot,
  type SimulatedMapOutcome,
  type TacticalCall,
} from "@/lib/lol/match-engine";

interface LiveFeedItem {
  id: string;
  timeLabel: string;
  side: "A" | "B" | "neutral";
  text: string;
  important?: boolean;
}

interface FinishedMapSummary {
  mapNumber: number;
  winnerSide: "A" | "B";
  detail: string;
  mvpName?: string;
  mvpChampion?: string;
  wasUpset?: boolean;
  wasComeback?: boolean;
  hadBaronSteal?: boolean;
}

interface MapStepSnapshot {
  inGameA: number;
  inGameB: number;
  clockMins: number;
  liveProbA: number;
  goldA?: number;
  goldB?: number;
  goldDiffA?: number;
  towersA?: number;
  towersB?: number;
  drakesA?: number;
  drakesB?: number;
  baronsA?: number;
  baronsB?: number;
  playersA?: LivePlayerSnapshot[];
  playersB?: LivePlayerSnapshot[];
}

interface MapPlan {
  mapNumber: number;
  winnerSide: "A" | "B";
  gameProbA: number;
  isSilverScrapes: boolean;
  isComeback: boolean;
  adaptNote?: string;
  durationMins: number;
  targetKillsA: number;
  targetKillsB: number;
  targetRoundsA: number;
  targetRoundsB: number;
  mvpName?: string;
  lolReport?: SimulatedMapOutcome;
  snapshots: MapStepSnapshot[]; // índice 0..10
  events: { atStep: number; timeLabel: string; side: "A" | "B" | "neutral"; text: string; important?: boolean }[];
}

function pickStarPlayer(team: Team, preferAttr: keyof Player["attrs"] = "mechanics"): Player | undefined {
  const roster = ensureRoster(team);
  if (!roster || roster.length === 0) return undefined;
  const starters = pickStarters(roster);
  const pool = starters.length > 0 ? starters : roster;
  return [...pool].sort((a, b) => (b.attrs[preferAttr] ?? 60) - (a.attrs[preferAttr] ?? 60))[0];
}

function pickRandomStarter(team: Team): Player | undefined {
  const roster = ensureRoster(team);
  if (!roster || roster.length === 0) return undefined;
  const starters = pickStarters(roster);
  const pool = starters.length > 0 ? starters : roster;
  return pool[Math.floor(Math.random() * pool.length)];
}

function clampProb(p: number): number {
  return Math.max(0.06, Math.min(0.94, p));
}

function buildMapPlan(params: {
  mapNumber: number;
  scoreA: number;
  scoreB: number;
  needed: number;
  baseProbA: number;
  lastWinner: "A" | "B" | null;
  teamA: Team;
  teamB: Team;
  isCs2: boolean;
  isGrandFinal: boolean;
  ctx: MatchSimulationContext;
  tacticA?: TacticalCall;
  tacticB?: TacticalCall;
  psychBonusA?: number;
  psychBonusB?: number;
  seriesBansA?: string[];
  seriesBansB?: string[];
}): MapPlan {
  const {
    mapNumber,
    scoreA,
    scoreB,
    needed,
    baseProbA,
    lastWinner,
    teamA,
    teamB,
    isCs2,
    isGrandFinal,
    ctx,
    tacticA,
    tacticB,
    psychBonusA,
    psychBonusB,
    seriesBansA,
    seriesBansB,
  } = params;

  const isSilverScrapes = scoreA === needed - 1 && scoreB === needed - 1 && needed > 1;

  // =========================================================================
  // LEAGUE OF LEGENDS: MOTOR REAL MINUTO A MINUTO DOS 10 JOGADORES!
  // Draft real, campeões, composições, rotas, ganks, objetivos, Barão 50/50,
  // Ancião, ouro/itens/KDA dos 10 titulares e destruição real do Nexus.
  // =========================================================================
  if (!isCs2) {
    const lolReport = simulateMapByPlayers({
      rosterA: ctx.rosterA,
      rosterB: ctx.rosterB,
      teamA,
      teamB,
      isIntl: ctx.isIntl,
      isPlayoff: ctx.isPlayoff,
      isFinal: isGrandFinal || ctx.isFinal,
      isEliteEvent: ctx.isEliteEvent,
      formA: ctx.formA,
      formB: ctx.formB,
      gameNumber: mapNumber,
      scoreA,
      scoreB,
      needed,
      isEliminationGame: scoreA === needed - 1 || scoreB === needed - 1,
      lastWinner: lastWinner === "A" ? "a" : lastWinner === "B" ? "b" : undefined,
      seriesBansA,
      seriesBansB,
      tacticA,
      tacticB,
      psychBonusA,
      psychBonusB,
    });

    const winnerSide: "A" | "B" = lolReport.winner === "a" ? "A" : "B";
    const adaptNote =
      mapNumber > 1 && lastWinner
        ? `${lastWinner === "A" ? teamB.tag : teamA.tag} escolheu Lado Azul e adaptou os bans (${
            lastWinner === "A"
              ? (seriesBansA?.slice(-1)[0] ? `baniu ${seriesBansA.slice(-1)[0]}` : "novo plano de draft")
              : (seriesBansB?.slice(-1)[0] ? `baniu ${seriesBansB.slice(-1)[0]}` : "novo plano de draft")
          })`
        : undefined;

    const snapshots: MapStepSnapshot[] = lolReport.snapshots.map((s) => ({
      inGameA: s.killsA,
      inGameB: s.killsB,
      clockMins: s.clockMins,
      liveProbA: s.liveProbA,
      goldA: s.goldA,
      goldB: s.goldB,
      goldDiffA: s.goldDiffA,
      towersA: s.towersA,
      towersB: s.towersB,
      drakesA: s.drakesA,
      drakesB: s.drakesB,
      baronsA: s.baronsA,
      baronsB: s.baronsB,
      playersA: s.playersA,
      playersB: s.playersB,
    }));

    const events: MapPlan["events"] = [];
    if (isSilverScrapes) {
      events.push({
        atStep: 1,
        timeLabel: "00:00",
        side: "neutral",
        text: `⚡ SILVER SCRAPES! Jogo decisivo (${scoreA}×${scoreB}) — Clutch e Mentalidade no limite!`,
        important: true,
      });
    } else if (adaptNote) {
      events.push({
        atStep: 1,
        timeLabel: "00:00",
        side: "neutral",
        text: `📋 Adaptação Mapa ${mapNumber}: ${adaptNote}`,
      });
    }

    for (const ev of lolReport.events) {
      events.push({
        atStep: ev.atStep,
        timeLabel: ev.timeLabel,
        side: ev.side,
        text: ev.text,
        important: ev.important,
      });
    }

    return {
      mapNumber,
      winnerSide,
      gameProbA: baseProbA,
      isSilverScrapes,
      isComeback: lolReport.wasComeback,
      adaptNote,
      durationMins: lolReport.durationMin,
      targetKillsA: lolReport.killsA,
      targetKillsB: lolReport.killsB,
      targetRoundsA: 0,
      targetRoundsB: 0,
      mvpName: lolReport.mvpIgn,
      lolReport,
      snapshots,
      events,
    };
  }

  let gameProbA = baseProbA;
  let adaptNote: string | undefined;
  const attrsA = ctx.rosterA ? rosterAverageAttrs(ctx.rosterA) : undefined;
  const attrsB = ctx.rosterB ? rosterAverageAttrs(ctx.rosterB) : undefined;

  if (attrsA && attrsB && mapNumber > 1 && lastWinner) {
    if (lastWinner === "B") {
      const adaptBonus = (attrsA.adaptability / 100) * 0.05;
      const tiltPenalty = attrsA.mentality < 50 ? 0.03 : 0;
      gameProbA += adaptBonus - tiltPenalty;
      if (adaptBonus - tiltPenalty >= 0.02) {
        adaptNote = `${teamA.tag} ajustou o draft pós-derrota (+Adaptabilidade)`;
      } else if (tiltPenalty > 0) {
        adaptNote = `${teamA.tag} sentiu a pressão da derrota anterior`;
      }
    } else {
      const adaptBonus = (attrsB.adaptability / 100) * 0.05;
      const tiltPenalty = attrsB.mentality < 50 ? 0.03 : 0;
      gameProbA -= adaptBonus - tiltPenalty;
      if (adaptBonus - tiltPenalty >= 0.02) {
        adaptNote = `${teamB.tag} leu o plano adversário e respondeu no draft`;
      } else if (tiltPenalty > 0) {
        adaptNote = `${teamB.tag} entrou pressionado após perder o mapa`;
      }
    }
  }

  if (isSilverScrapes && attrsA && attrsB) {
    const clutchEdge = ((attrsA.clutch - attrsB.clutch) / 100) * 0.08;
    const mentEdge = ((attrsA.mentality - attrsB.mentality) / 100) * 0.06;
    gameProbA += clutchEdge + mentEdge;
  }

  gameProbA = Math.max(0.02, Math.min(0.98, gameProbA));

  // ---------- SIMULAÇÃO DINÂMICA POR FASES DO MAPA ----------
  // O vencedor do mapa respeita a probabilidade real do elenco (`gameProbA`);
  // a narrativa Early -> Mid -> Late cria stomps, jogos táticos e viradas épicas
  // sem inflar zebras irreais contra supertimes.
  const aggroEdgeA = attrsA && attrsB ? ((attrsA.aggression - attrsB.aggression) / 100) * 0.08 : 0;
  const iqEdgeA = attrsA && attrsB ? ((attrsA.gameIq - attrsB.gameIq) / 100) * 0.06 : 0;
  const clutchEdgeA = attrsA && attrsB ? ((attrsA.clutch - attrsB.clutch) / 100) * 0.06 : 0;

  const dominance = Math.abs(gameProbA - 0.5) * 2; // 0 = equilibrado, 1 = abismo técnico
  const roll = Math.random();
  const archetype: "comeback" | "brawl" | "tactical" | "stomp" =
    dominance >= 0.72
      ? roll < 0.55
        ? "stomp"
        : roll < 0.80
          ? "tactical"
          : roll < 0.92
            ? "brawl"
            : "comeback"
      : roll < 0.25
        ? "comeback"
        : roll < 0.50
          ? "brawl"
          : roll < 0.78
            ? "tactical"
            : "stomp";

  // Define vencedor final respeitando a probabilidade real ajustada apenas de leve por clutch/macro em jogos parelhos
  const parityScale = Math.max(0.15, 1 - dominance);
  const finalProbA = Math.max(
    0.015,
    Math.min(0.985, gameProbA + (iqEdgeA * 0.5 + clutchEdgeA * 0.5) * parityScale),
  );
  const winnerSide: "A" | "B" = Math.random() < finalProbA ? "A" : "B";
  const loserSide: "A" | "B" = winnerSide === "A" ? "B" : "A";

  const earlyProbA = clampProb(gameProbA + aggroEdgeA + (Math.random() - 0.5) * 0.16);
  let earlyLeader: "A" | "B" = Math.random() < earlyProbA ? "A" : "B";
  let midLeader: "A" | "B" = earlyLeader;

  if (archetype === "stomp") {
    earlyLeader = winnerSide;
    midLeader = winnerSide;
  } else if (archetype === "comeback") {
    // O vencedor saiu atrás no início e buscou a virada no mid/late
    earlyLeader = loserSide;
    midLeader = Math.random() < 0.55 ? loserSide : winnerSide;
  } else if (archetype === "brawl") {
    midLeader = Math.random() < 0.5 ? earlyLeader : winnerSide;
  } else {
    midLeader = Math.random() < 0.7 ? winnerSide : earlyLeader;
  }
  const earlyTrailer: "A" | "B" = earlyLeader === "A" ? "B" : "A";

  const isComeback = earlyLeader !== winnerSide;
  const winnerTeam = winnerSide === "A" ? teamA : teamB;
  const loserTeam = winnerSide === "A" ? teamB : teamA;
  const earlyLeaderTeam = earlyLeader === "A" ? teamA : teamB;
  const earlyTrailerTeam = earlyTrailer === "A" ? teamA : teamB;

  const starAggroW = pickStarPlayer(winnerTeam, "aggression");
  const starClutchW = pickStarPlayer(winnerTeam, "clutch");
  const starIqW = pickStarPlayer(winnerTeam, "gameIq");
  const starAggroL = pickStarPlayer(loserTeam, "aggression");
  const starClutchL = pickStarPlayer(loserTeam, "clutch");
  const randomWinnerPlayer = pickRandomStarter(winnerTeam);
  const randomLoserPlayer = pickRandomStarter(loserTeam);

  const durationMins = isCs2
    ? 34 + Math.floor(Math.random() * 14)
    : archetype === "stomp"
      ? 25 + Math.floor(Math.random() * 6)
      : archetype === "brawl" || isComeback
        ? 34 + Math.floor(Math.random() * 12)
        : 29 + Math.floor(Math.random() * 9);

  const events: MapPlan["events"] = [];
  const snapshots: MapStepSnapshot[] = [];

  if (isSilverScrapes) {
    events.push({
      atStep: 1,
      timeLabel: isCs2 ? "R1" : "00:00",
      side: "neutral",
      text: `⚡ SILVER SCRAPES! Jogo decisivo (${scoreA}×${scoreB}) — Clutch e Mentalidade no limite!`,
      important: true,
    });
  } else if (adaptNote) {
    events.push({
      atStep: 1,
      timeLabel: isCs2 ? "R1" : "00:00",
      side: "neutral",
      text: `📋 Draft do Mapa ${mapNumber}: ${adaptNote}`,
    });
  } else {
    events.push({
      atStep: 1,
      timeLabel: isCs2 ? "R1" : "00:00",
      side: "neutral",
      text: isGrandFinal
        ? `🎬 Começa o Mapa ${mapNumber} da Grande Final!`
        : `🎬 Começa o Mapa ${mapNumber}!`,
    });
  }

  let targetKillsA = 0;
  let targetKillsB = 0;
  let targetRoundsA = 0;
  let targetRoundsB = 0;

  if (isCs2) {
    const overtime = archetype === "brawl" || (isComeback && Math.random() < 0.45);
    const winRounds = overtime ? 16 : 13;
    const loseRounds = overtime
      ? 12 + Math.floor(Math.random() * 3)
      : archetype === "stomp"
        ? 4 + Math.floor(Math.random() * 4)
        : 8 + Math.floor(Math.random() * 4);

    targetRoundsA = winnerSide === "A" ? winRounds : loseRounds;
    targetRoundsB = winnerSide === "B" ? winRounds : loseRounds;

    // Constrói progressão realista de rounds em 10 passos (ex: líder inicial abre 7x3 e sofre virada para 11x13)
    const halfWinEarly = isComeback ? 8 + Math.floor(Math.random() * 2) : archetype === "stomp" ? 9 : 6 + Math.floor(Math.random() * 2);
    const halfLoseEarly = 12 - halfWinEarly;
    const halfA = earlyLeader === "A" ? halfWinEarly : halfLoseEarly;
    const halfB = earlyLeader === "B" ? halfWinEarly : halfLoseEarly;

    for (let s = 0; s <= 10; s++) {
      let rA = 0;
      let rB = 0;
      if (s <= 5) {
        const t = s / 5;
        rA = Math.round(halfA * t);
        rB = Math.round(halfB * t);
      } else {
        const t = (s - 5) / 5;
        rA = Math.round(halfA + (targetRoundsA - halfA) * t);
        rB = Math.round(halfB + (targetRoundsB - halfB) * t);
      }
      const roundDiff = rA - rB;
      const liveProbA = s === 10
        ? (winnerSide === "A" ? 0.99 : 0.01)
        : clampProb(gameProbA + roundDiff * 0.045);
      snapshots.push({
        inGameA: rA,
        inGameB: rB,
        clockMins: Math.round((durationMins * s) / 10),
        liveProbA,
      });
    }

    const firstPlayer = earlyLeader === winnerSide ? starAggroW : starAggroL;
    events.push({
      atStep: 2,
      timeLabel: "R3",
      side: earlyLeader,
      text: `🔫 ${earlyLeaderTeam.tag} vence o Pistol e os ecos iniciais!${firstPlayer ? ` ${firstPlayer.ign} abre 3 abates rápidos.` : ""}`,
    });

    if (isComeback) {
      events.push({
        atStep: 5,
        timeLabel: "R12",
        side: earlyLeader,
        text: `📊 Fim de metade: ${earlyLeaderTeam.tag} abre vantagem de ${Math.max(halfA, halfB)}×${Math.min(halfA, halfB)} na troca de lados.`,
      });
      events.push({
        atStep: 7,
        timeLabel: `R${Math.min(22, halfA + halfB + 5)}`,
        side: winnerSide,
        text: `🔥 VIRADA EM CURSO! ${starClutchW ? `${starClutchW.ign} vence 1v3 impossível no eco` : `${winnerTeam.tag} encaixa 5 rounds seguidos`} e quebra a economia rival!`,
        important: true,
      });
    } else {
      events.push({
        atStep: 5,
        timeLabel: "R12",
        side: midLeader,
        text: `🔄 Virada de lado equilibrada (${halfA}×${halfB})! Tudo aberto para a segunda metade.`,
      });
      events.push({
        atStep: 7,
        timeLabel: `R${Math.min(22, halfA + halfB + 6)}`,
        side: winnerSide,
        text: `💣 ${starClutchW ? `${starClutchW.ign} garante clutch decisivo no bombsite` : `${winnerTeam.tag} encaixa execução perfeita`} e assume o controle!`,
        important: true,
      });
    }

    events.push({
      atStep: 9,
      timeLabel: `R${targetRoundsA + targetRoundsB - 1}`,
      side: winnerSide,
      text: overtime
        ? `⚡ PRORROGAÇÃO ÉPICA! ${winnerTeam.tag} fecha no limite (${targetRoundsA}×${targetRoundsB})!`
        : `🏆 ${winnerTeam.tag} converte o match point e fecha o mapa (${targetRoundsA}×${targetRoundsB})!`,
      important: true,
    });
  } else {
    // ---------- LEAGUE OF LEGENDS: ABATES PASSO A PASSO COM VIRADAS E CONTRA-VIRADAS ----------
    // Em jogos difíceis ou de virada, o vencedor pode até terminar com MENOS kills que o perdedor,
    // e um time que vira nos abates no mid-game pode sofrer contra-virada no Barão/Ancião!
    const loserSide: "A" | "B" = winnerSide === "A" ? "B" : "A";
    const macroStealWin = isComeback && Math.random() < 0.45;
    const falseComeback = !isComeback && archetype !== "stomp" && Math.random() < 0.45;
    let curA = 0;
    let curB = 0;
    snapshots.push({ inGameA: 0, inGameB: 0, clockMins: 0, liveProbA: gameProbA });

    const sideKills = (side: "A" | "B", n: number) => {
      if (side === "A") curA += n;
      else curB += n;
    };

    for (let s = 1; s <= 10; s++) {
      const clockMins = Math.round((durationMins * s) / 10);

      if (s === 1) {
        // Minuto 3: lane phase tranquila ou invade
        if (Math.random() < 0.45) sideKills(earlyLeader, 1);
      } else if (s === 2 || s === 3) {
        // Early game (6-11 min): quem saiu na frente abre vantagem real em kills
        const burst = archetype === "stomp" ? 2 + Math.floor(Math.random() * 2) : 1 + Math.floor(Math.random() * 2);
        sideKills(earlyLeader, burst);
        if (Math.random() < 0.45) sideKills(earlyTrailer, 1);
      } else if (s === 4 || s === 5) {
        // Mid game inicial (12-18 min)
        if (isComeback || falseComeback) {
          // O líder inicial abre ou sustenta vantagem no placar de kills
          sideKills(earlyLeader, 1 + Math.floor(Math.random() * 2));
          if (Math.random() < 0.55) sideKills(earlyTrailer, 1);
        } else if (archetype === "brawl") {
          sideKills("A", 1 + Math.floor(Math.random() * 2));
          sideKills("B", 1 + Math.floor(Math.random() * 2));
        } else {
          sideKills(midLeader, 1 + Math.floor(Math.random() * 2));
          if (Math.random() < 0.5) sideKills(midLeader === "A" ? "B" : "A", 1);
        }
      } else if (s === 6 || s === 7) {
        // Luta por dragão/barão (20-26 min): ponto de inflexão!
        if (isComeback) {
          // Time que estava atrás começa a reagir em teamfights!
          sideKills(winnerSide, 2 + Math.floor(Math.random() * 3));
          if (Math.random() < 0.55) sideKills(loserSide, 1);
        } else if (falseComeback) {
          // Falsa virada: o perdedor reage no mid-game e PASSA À FRENTE em kills!
          sideKills(loserSide, 3 + Math.floor(Math.random() * 2));
          if (Math.random() < 0.45) sideKills(winnerSide, 1);
        } else if (archetype === "brawl") {
          sideKills("A", 2 + Math.floor(Math.random() * 2));
          sideKills("B", 2 + Math.floor(Math.random() * 2));
        } else if (archetype === "tactical") {
          sideKills(winnerSide, 1 + Math.floor(Math.random() * 2));
          if (Math.random() < 0.4) sideKills(loserSide, 1);
        } else {
          sideKills(winnerSide, 2 + Math.floor(Math.random() * 2));
        }
      } else if (s === 8 || s === 9) {
        // Late game / Barão / Ancião (28-36 min)
        if (falseComeback && s === 8) {
          // O time que virou em kills ainda segura vantagem no minuto 29 antes da luta final
          sideKills(loserSide, 1 + Math.floor(Math.random() * 2));
          sideKills(winnerSide, 1);
        } else if (macroStealWin) {
          // Vence por macro/roubo de Barão + backdoor/base push mesmo sem atropelar em kills
          sideKills(winnerSide, 1 + Math.floor(Math.random() * 2));
          sideKills(loserSide, 1);
        } else if (isComeback || falseComeback) {
          // Grande teamfight decisiva (ACE / Barão / Ancião)
          sideKills(winnerSide, 3 + Math.floor(Math.random() * 2));
          if (Math.random() < 0.4) sideKills(loserSide, 1);
        } else {
          sideKills(winnerSide, 2 + Math.floor(Math.random() * 3));
          if (archetype === "brawl") sideKills(loserSide, 1 + Math.floor(Math.random() * 2));
        }
      } else if (s === 10) {
        // Push final pro Nexus
        sideKills(winnerSide, macroStealWin ? 2 : 3 + Math.floor(Math.random() * 2));
        if (!macroStealWin && isComeback && !falseComeback) {
          // Em parte das viradas tradicionais, o vencedor encosta no placar sem precisar sempre passar
          const winNow = winnerSide === "A" ? curA : curB;
          const loseNow = winnerSide === "A" ? curB : curA;
          if (winNow < loseNow - 3) {
            sideKills(winnerSide, Math.max(1, loseNow - winNow - 1));
          }
        }
      }

      const killDiff = curA - curB;
      let liveProbA: number;
      if (s === 10) {
        liveProbA = winnerSide === "A" ? 0.99 : 0.01;
      } else {
        // A probabilidade ao vivo reage aos abates atuais + escala conforme se aproxima do late game
        const killInfluence = killDiff * 0.038;
        const latePull = s >= 7 ? ((winnerSide === "A" ? 0.14 : -0.14) * ((s - 6) / 3)) : 0;
        liveProbA = clampProb(gameProbA + killInfluence + latePull);
      }

      snapshots.push({
        inGameA: curA,
        inGameB: curB,
        clockMins,
        liveProbA,
      });
    }

    targetKillsA = curA;
    targetKillsB = curB;

    // ---------- NARRAÇÃO VARIADA CONFORME O QUE REALMENTE ACONTECEU ----------
    const fbPlayer = earlyLeader === winnerSide ? starAggroW : starAggroL;
    events.push({
      atStep: 2,
      timeLabel: `${String(snapshots[2].clockMins).padStart(2, "0")}:15`,
      side: earlyLeader,
      text: `🩸 FIRST BLOOD! ${fbPlayer ? `${fbPlayer.ign} (${earlyLeaderTeam.tag})` : earlyLeaderTeam.tag} garante o primeiro abate e pressiona o mapa!`,
    });

    if (falseComeback) {
      events.push({
        atStep: 4,
        timeLabel: `${String(snapshots[4].clockMins).padStart(2, "0")}:25`,
        side: earlyLeader,
        text: `⚡ ${winnerTeam.tag} começa forte (${snapshots[4].inGameA}×${snapshots[4].inGameB}) e controla os primeiros objetivos.`,
      });
      events.push({
        atStep: 6,
        timeLabel: `${String(snapshots[6].clockMins).padStart(2, "0")}:45`,
        side: loserSide,
        text: `🔥 VIRADA PARCIAL! ${starClutchL ? `${starClutchL.ign} (${loserTeam.tag})` : loserTeam.tag} vence luta no Dragão e PASSA À FRENTE nos abates (${snapshots[6].inGameA}×${snapshots[6].inGameB})!`,
        important: true,
      });
      events.push({
        atStep: 9,
        timeLabel: `${String(snapshots[9].clockMins).padStart(2, "0")}:15`,
        side: winnerSide,
        text: `🤯 CONTRA-VIRADA DECISIVA! ${starClutchW ? `${starClutchW.ign} (${winnerTeam.tag})` : winnerTeam.tag} garante o Barão/Ancião no momento crítico e retoma o controle do jogo!`,
        important: true,
      });
    } else if (isComeback) {
      const earlyScoreText = `${snapshots[4].inGameA}×${snapshots[4].inGameB}`;
      events.push({
        atStep: 4,
        timeLabel: `${String(snapshots[4].clockMins).padStart(2, "0")}:30`,
        side: earlyLeader,
        text: `⚡ Pressão total da ${earlyLeaderTeam.tag}! Abre vantagem (${earlyScoreText}) nos abates e derruba as torres externas.`,
      });
      events.push({
        atStep: 6,
        timeLabel: `${String(snapshots[6].clockMins).padStart(2, "0")}:45`,
        side: winnerSide,
        text: `🛡️ Defesa heróica! ${starClutchW ? `${starClutchW.ign} segura o cerco da ${winnerTeam.tag}` : `${winnerTeam.tag} segura a base`} e pune o avanço rival — o jogo esquenta!`,
        important: true,
      });
      events.push({
        atStep: 8,
        timeLabel: `${String(snapshots[8].clockMins).padStart(2, "0")}:20`,
        side: winnerSide,
        text: macroStealWin
          ? `🤯 ROUBO HISTÓRICO DE BARÃO! ${randomWinnerPlayer ? `${randomWinnerPlayer.ign} (${winnerTeam.tag})` : winnerTeam.tag} rouba o objetivo no 50/50 mesmo atrás no placar!`
          : `🔥 VIRADA INACREDITÁVEL! ${starClutchW ? `${starClutchW.ign} (Clutch ${Math.round(starClutchW.attrs.clutch)}) destrói a teamfight` : `${winnerTeam.tag} aplica ACE`} e vira o momento do jogo!`,
        important: true,
      });
    } else if (archetype === "brawl") {
      events.push({
        atStep: 4,
        timeLabel: `${String(snapshots[4].clockMins).padStart(2, "0")}:10`,
        side: "neutral",
        text: `⚔️ Jogo sangrento! ${teamA.tag} e ${teamB.tag} trocam abates sem parar (${snapshots[4].inGameA}×${snapshots[4].inGameB}) pela Alma do Dragão.`,
      });
      events.push({
        atStep: 6,
        timeLabel: `${String(snapshots[6].clockMins).padStart(2, "0")}:50`,
        side: earlyTrailer,
        text: `🐉 ${starClutchL && earlyTrailer !== winnerSide ? starClutchL.ign : earlyTrailerTeam.tag} responde com pickoff no mid e impede o snowball!`,
      });
      events.push({
        atStep: 8,
        timeLabel: `${String(snapshots[8].clockMins).padStart(2, "0")}:40`,
        side: winnerSide,
        text: `👾 DRAGÃO ANCIÃO & BARÃO! ${starClutchW ? `${starClutchW.ign} brilha na luta final` : `${winnerTeam.tag} vence a luta decisiva`} após partida duríssima!`,
        important: true,
      });
    } else if (archetype === "tactical") {
      events.push({
        atStep: 5,
        timeLabel: `${String(snapshots[5].clockMins).padStart(2, "0")}:20`,
        side: midLeader,
        text: `🧭 Partida estudada! ${starIqW && midLeader === winnerSide ? `${starIqW.ign} dita o macro da ${winnerTeam.tag}` : `${midLeader === "A" ? teamA.tag : teamB.tag} controla a visão`} no rio (${snapshots[5].inGameA}×${snapshots[5].inGameB}).`,
      });
      events.push({
        atStep: 8,
        timeLabel: `${String(snapshots[8].clockMins).padStart(2, "0")}:15`,
        side: winnerSide,
        text: `👾 BARÃO! ${starClutchW ? `${starClutchW.ign} encontra o engage perfeito` : `${winnerTeam.tag} força o Barão`} e quebra a linha de frente adversária!`,
        important: true,
      });
    } else {
      events.push({
        atStep: 5,
        timeLabel: `${String(snapshots[5].clockMins).padStart(2, "0")}:20`,
        side: winnerSide,
        text: `🐉 Controle absoluto! ${starIqW ? `${starIqW.ign} comanda o ritmo da ${winnerTeam.tag}` : winnerTeam.tag} vence a luta no dragão e amplia a vantagem.`,
      });
      events.push({
        atStep: 8,
        timeLabel: `${String(snapshots[8].clockMins).padStart(2, "0")}:35`,
        side: winnerSide,
        text: `👾 BARÃO! ${starClutchW ? `${starClutchW.ign} fecha a porta` : `${winnerTeam.tag} garante o Barão`} e marcha para os inibidores.`,
        important: true,
      });
    }

    const finalDiff = Math.abs(targetKillsA - targetKillsB);
    const wonBehindInKills =
      (winnerSide === "A" && targetKillsA < targetKillsB) ||
      (winnerSide === "B" && targetKillsB < targetKillsA);

    events.push({
      atStep: 10,
      timeLabel: `${durationMins}:00`,
      side: winnerSide,
      text: wonBehindInKills
        ? `💥 NEXUS DESTRUÍDO! Mesmo atrás nos abates (${targetKillsA}×${targetKillsB}), ${winnerTeam.tag} vence o Mapa ${mapNumber} no macro!`
        : isComeback
          ? `💥 VIRADA HISTÓRICA! ${winnerTeam.tag} busca o impossível e vence o Mapa ${mapNumber} (${targetKillsA}×${targetKillsB})!`
          : finalDiff <= 3
            ? `💥 NO DETALHE! ${winnerTeam.tag} vence um Mapa ${mapNumber} equilibradíssimo (${targetKillsA}×${targetKillsB})!`
            : `💥 NEXUS DESTRUÍDO! ${winnerTeam.tag} vence o Mapa ${mapNumber} (${targetKillsA}×${targetKillsB})!`,
      important: true,
    });
  }

  return {
    mapNumber,
    winnerSide,
    gameProbA,
    isSilverScrapes,
    isComeback,
    adaptNote,
    durationMins,
    targetKillsA,
    targetKillsB,
    targetRoundsA,
    targetRoundsB,
    mvpName:
      isComeback
        ? (starClutchW?.ign ?? randomWinnerPlayer?.ign ?? starAggroW?.ign)
        : (starClutchW?.ign ?? starAggroW?.ign ?? randomLoserPlayer?.ign),
    snapshots,
    events,
  };
}

export function LiveFinalModal({
  championship,
  match,
  teamA,
  teamB,
  career,
  isGrandFinal = true,
  onFinish,
  onClose,
}: {
  championship: Championship;
  match: Match;
  teamA: Team;
  teamB: Team;
  career?: Record<string, CareerTeam>;
  isGrandFinal?: boolean;
  onFinish: (winnerId: string, score: { a: number; b: number }) => void;
  onClose: () => void;
}) {
  const { championships, career: storeCareer } = useStore();
  const isCs2 = (championship.game ?? "lol") === "cs2";
  const needed = Math.ceil(match.bestOf / 2);

  const controlledName = storeCareer.controlledClub?.teamName?.trim().toLowerCase() ?? "";
  const userSide: "A" | "B" | null =
    controlledName && teamA.name.trim().toLowerCase() === controlledName
      ? "A"
      : controlledName && teamB.name.trim().toLowerCase() === controlledName
        ? "B"
        : null;

  const { seedA, seedB } = useMemo(() => {
    const isCurrentIntl =
      championship.internationalLevel === "minor" ||
      championship.internationalLevel === "major" ||
      championship.isInternational === true ||
      /copa do mundo|world cup|seleções|selecoes|world|msi|global master|supercopa|desafiante|rift|kickoff|first stand/i.test(
        championship.name ?? "",
      );

    const findSeed = (team: Team): number | null => {
      if (!isCurrentIntl) {
        const ranked = seriesRanking(championship.phases, championship.teams);
        const idx = ranked.findIndex((r) => r.id === team.id);
        return idx >= 0 ? idx + 1 : null;
      }
      const normName = team.name.trim().toLowerCase();
      const localLeagues = championships
        .filter(
          (c) =>
            (c.game ?? "lol") === (championship.game ?? "lol") &&
            c.internationalLevel !== "major" &&
            c.internationalLevel !== "minor" &&
            !c.isInternational &&
            !/copa do mundo|world cup|seleções|selecoes|world|msi|global master|supercopa|desafiante|rift|kickoff|first stand/i.test(
              c.name ?? "",
            ),
        )
        .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));

      for (const league of localLeagues) {
        const localTeam = league.teams.find((t) => t.name.trim().toLowerCase() === normName);
        if (!localTeam) continue;
        const ranked = seriesRanking(league.phases, league.teams);
        const idx = ranked.findIndex((r) => r.id === localTeam.id);
        if (idx >= 0) return idx + 1;
      }
      return null;
    };

    return { seedA: findSeed(teamA), seedB: findSeed(teamB) };
  }, [championship, championships, teamA, teamB]);

  // Calcula probabilidade inicial exatamente com a mesma engine do simulador
  const simContext = useMemo(() => {
    const rec = seasonRecords(championship.phases);
    const m = championship.momentum ?? {};
    const ratingFor = (t: Team): number => {
      const ledger = t.name ? (career?.[t.name.trim().toLowerCase()]?.rating ?? 50) : 50;
      return effectiveRating(ledger, ensureRoster(t), t.synergy, t.culture);
    };
    const isIntl =
      championship.internationalLevel === "minor" ||
      championship.internationalLevel === "major" ||
      /world|msi|global master|supercopa|desafiante|rift|kickoff|first stand/i.test(
        championship.name ?? "",
      );
    const ctx: MatchSimulationContext = {
      isIntl: !!isIntl,
      isEliteEvent: championship.game !== "cs2" && !!detectEliteEventType(championship.name),
      isPlayoff: true,
      isFinal: isGrandFinal,
      hostRegion: championship.hostRegion,
      game: championship.game ?? "lol",
      rosterA: ensureRoster(teamA),
      rosterB: ensureRoster(teamB),
      teamA,
      teamB,
      formA: getMomentumState(m, teamA.id).form,
      formB: getMomentumState(m, teamB.id).form,
    };
    const baseProbA = winProbability(
      rec.get(teamA.id),
      rec.get(teamB.id),
      getMomentumState(m, teamA.id).form,
      getMomentumState(m, teamB.id).form,
      ratingFor(teamA),
      ratingFor(teamB),
      ctx,
    );
    return {
      baseProbA,
      ctx,
      ratingA: Math.round(ratingFor(teamA)),
      ratingB: Math.round(ratingFor(teamB)),
    };
  }, [championship, career, teamA, teamB]);

  const [showPreMatch, setShowPreMatch] = useState(true);
  // Abertura cinematográfica em TODAS as Grandes Finais (Worlds/MSI épica completa; demais ligas versão ágil)
  const detectedElite =
    championship.game !== "cs2" ? detectEliteEventType(championship.name) : null;
  const cinematicKind: "worlds" | "msi" | "regional" | null = isGrandFinal
    ? (detectedElite ?? "regional")
    : null;
  const [showCinematic, setShowCinematic] = useState(cinematicKind !== null);
  const [tactic, setTactic] = useState<TacticalCall>("neutral");
  const tacticSide: "A" | "B" = userSide ?? "A";
  const effectiveTactic: TacticalCall = userSide ? tactic : "neutral";
  const [aiTeaser, setAiTeaser] = useState<{ title: string; monologue: string; keyStoryline: string } | null>(null);
  const [aiTeaserLoading, setAiTeaserLoading] = useState(false);
  const [aiMvpSpeech, setAiMvpSpeech] = useState<{ quote: string; crowdReaction: string } | null>(null);
  const [aiMvpLoading, setAiMvpLoading] = useState(false);
  const [trashTalk, setTrashTalk] = useState<AITrashTalk | null>(null);
  const [trashTalkLoading, setTrashTalkLoading] = useState(false);
  const [trashTalkChoice, setTrashTalkChoice] = useState<"provoke" | "calm" | "pressure" | null>(null);

  const starA = useMemo(() => pickStarPlayer(teamA, "mechanics"), [teamA]);
  const starB = useMemo(() => pickStarPlayer(teamB, "mechanics"), [teamB]);

  // Identifica com precisão qual etapa do campeonato esta partida pertence (Grupos, Play-In, Suíça, Playoffs ou Final)
  const stageLabel = useMemo(() => {
    if (isGrandFinal) return "Grande Final";
    const allPhases = [...championship.phases, ...(championship.serieB?.phases ?? [])];
    const ownerPhase = allPhases.find((p) => p.matches.some((m) => m.id === match.id));
    const phaseTitle = ownerPhase?.name?.trim() || "";
    const roundTitle = match.roundName?.trim() || "";
    if (phaseTitle && roundTitle) return `${phaseTitle} — ${roundTitle}`;
    return phaseTitle || roundTitle || "Partida Oficial";
  }, [isGrandFinal, championship.phases, championship.serieB, match.id, match.roundName]);

  // Dossiê histórico real dos dois clubes (títulos, retrospecto H2H em todo o save, elencos)
  const historyDossier = useMemo(() => {
    const normA = teamA.name.trim().toLowerCase();
    const normB = teamB.name.trim().toLowerCase();
    const titlesA = career?.[normA]?.titles ?? 0;
    const titlesB = career?.[normB]?.titles ?? 0;
    let h2hWinsA = 0;
    let h2hWinsB = 0;

    for (const c of championships) {
      if ((c.game ?? "lol") !== (championship.game ?? "lol")) continue;
      const teamById = new Map<string, string>();
      for (const t of [...c.teams, ...(c.serieB?.teams ?? [])]) {
        teamById.set(t.id, t.name.trim().toLowerCase());
      }
      for (const ph of c.phases) {
        for (const m of ph.matches) {
          if (!m.winnerId || !m.teamAId || !m.teamBId) continue;
          const nA = teamById.get(m.teamAId);
          const nB = teamById.get(m.teamBId);
          if ((nA === normA && nB === normB) || (nA === normB && nB === normA)) {
            const winName = teamById.get(m.winnerId);
            if (winName === normA) h2hWinsA++;
            else if (winName === normB) h2hWinsB++;
          }
        }
      }
    }

    const rosterA = pickStarters(ensureRoster(teamA) ?? []).map((p) => p.ign);
    const rosterB = pickStarters(ensureRoster(teamB) ?? []).map((p) => p.ign);

    return { titlesA, titlesB, h2hWinsA, h2hWinsB, rosterA, rosterB };
  }, [championships, championship.game, career, teamA, teamB]);

  const trashTalkBonusForSide =
    trashTalkChoice === "provoke"
      ? 0.03
      : trashTalkChoice === "pressure"
        ? 0.025
        : trashTalkChoice === "calm"
          ? 0.02
          : 0;
  const trashTalkDeltaA =
    userSide && trashTalkBonusForSide > 0
      ? userSide === "A"
        ? trashTalkBonusForSide
        : -trashTalkBonusForSide
      : 0;

  const computeTacticalProbA = (call: TacticalCall, side: "A" | "B", curA: number, curB: number) => {
    const baseWithTalk = clampProb(simContext.baseProbA + trashTalkDeltaA);
    if (call === "neutral") return baseWithTalk;
    let delta = 0.035;
    if (call === "star") delta = 0.045;
    if (call === "mental" && ((side === "A" && curA < curB) || (side === "B" && curB < curA) || (curA === needed - 1 && curB === needed - 1))) {
      delta = 0.055;
    }
    return clampProb(baseWithTalk + (side === "A" ? delta : -delta));
  };

  const handleGenerateTrashTalk = async () => {
    if (!userSide || trashTalkLoading) return;
    setTrashTalkLoading(true);
    setTrashTalkChoice(null);
    const userTeam = userSide === "A" ? teamA : teamB;
    const rivalTeam = userSide === "A" ? teamB : teamA;
    const userStar = (userSide === "A" ? starA : starB)?.ign ?? userTeam.tag;
    const rivalStar = (userSide === "A" ? starB : starA)?.ign ?? rivalTeam.tag;
    const h2hText =
      historyDossier.h2hWinsA + historyDossier.h2hWinsB > 0
        ? `${teamA.name} ${historyDossier.h2hWinsA} × ${historyDossier.h2hWinsB} ${teamB.name}`
        : "Primeiro confronto oficial";
    try {
      if (isGeminiEnabled()) {
        const universeContext = buildSimulatorUniverseContext({
          championships,
          career: storeCareer,
          game: (championship.game ?? "lol") as "lol" | "cs2",
          focusTeamNames: [teamA.name, teamB.name],
        });
        const res = await generateTrashTalkWithAI({
          championshipName: championship.name,
          stageLabel,
          game: (championship.game ?? "lol") as "lol" | "cs2",
          userTeamName: userTeam.name,
          userStarIgn: userStar,
          rivalTeamName: rivalTeam.name,
          rivalStarIgn: rivalStar,
          h2hText,
          universeContext,
        });
        setTrashTalk(res);
      } else {
        setTrashTalk({
          rivalSpeaker: rivalStar,
          rivalQuote: `A ${userTeam.name} fala muito fora do servidor, mas hoje contra a ${rivalTeam.name} vai ser choque de realidade.`,
          replies: {
            provoke: {
              label: "🔥 Provocar de volta",
              quote: `Guarda esse discurso pro pós-jogo, ${rivalStar}. Hoje a gente passa o carro.`,
              reaction: "A arena explode em vaias e gritos — clima de guerra total!",
            },
            calm: {
              label: "🧊 Manter a frieza",
              quote: `A gente responde dentro do jogo. Sem barulho, só resultado.`,
              reaction: "Postura fria impressiona a bancada e tira o ritmo do rival.",
            },
            pressure: {
              label: "🎯 Jogar pressão neles",
              quote: `A obrigação hoje é toda da ${rivalTeam.name}. Se perderem, quero ver a desculpa.`,
              reaction: "A pressão vira toda pro lado rival antes mesmo do draft.",
            },
          },
        });
      }
    } catch {
      setTrashTalk(null);
    } finally {
      setTrashTalkLoading(false);
    }
  };

  const [scoreA, setScoreA] = useState(0);
  const [scoreB, setScoreB] = useState(0);
  const [paused, setPaused] = useState(true);
  const [speed, setSpeed] = useState<1 | 2 | 4>(1);
  const [step, setStep] = useState(0); // 0..10 dentro do mapa atual
  const [finishedMaps, setFinishedMaps] = useState<FinishedMapSummary[]>([]);
  const [feed, setFeed] = useState<LiveFeedItem[]>([]);
  const [showLiveTab, setShowLiveTab] = useState(true);
  const completedLolMapsRef = useRef<SimulatedMapOutcome[]>([]);
  const seriesBansARef = useRef<string[]>([]);
  const seriesBansBRef = useRef<string[]>([]);

  const resolveTacticParams = () => ({
    tacticA: userSide === "A" ? effectiveTactic : ("neutral" as TacticalCall),
    tacticB: userSide === "B" ? effectiveTactic : ("neutral" as TacticalCall),
    psychBonusA: userSide === "A" && trashTalkBonusForSide > 0 ? trashTalkBonusForSide * 45 : 0,
    psychBonusB: userSide === "B" && trashTalkBonusForSide > 0 ? trashTalkBonusForSide * 45 : 0,
  });

  const [currentPlan, setCurrentPlan] = useState<MapPlan>(() =>
    buildMapPlan({
      mapNumber: 1,
      scoreA: 0,
      scoreB: 0,
      needed,
      baseProbA: simContext.baseProbA,
      lastWinner: null,
      teamA,
      teamB,
      isCs2,
      isGrandFinal,
      ctx: simContext.ctx,
    }),
  );

  const seriesWinnerSide: "A" | "B" | null =
    scoreA >= needed ? "A" : scoreB >= needed ? "B" : null;
  const committedRef = useRef(false);

  const finalsMvpName = useMemo(() => {
    if (!seriesWinnerSide) return null;
    const winTeam = seriesWinnerSide === "A" ? teamA : teamB;
    const counts = new Map<string, number>();
    for (const m of finishedMaps) {
      if (m.winnerSide === seriesWinnerSide && m.mvpName) {
        counts.set(m.mvpName, (counts.get(m.mvpName) ?? 0) + 1);
      }
    }
    let best: string | null = null;
    let bestCount = 0;
    for (const [name, cnt] of counts.entries()) {
      if (cnt > bestCount) {
        best = name;
        bestCount = cnt;
      }
    }
    return best ?? pickStarPlayer(winTeam, "clutch")?.ign ?? pickStarPlayer(winTeam, "mechanics")?.ign ?? winTeam.tag;
  }, [seriesWinnerSide, finishedMaps, teamA, teamB]);

  const handleStartBroadcast = () => {
    setShowPreMatch(false);
    completedLolMapsRef.current = [];
    seriesBansARef.current = [];
    seriesBansBRef.current = [];
    setCurrentPlan(
      buildMapPlan({
        mapNumber: 1,
        scoreA: 0,
        scoreB: 0,
        needed,
        baseProbA: computeTacticalProbA(effectiveTactic, tacticSide, 0, 0),
        lastWinner: null,
        teamA,
        teamB,
        isCs2,
        isGrandFinal,
        ctx: simContext.ctx,
        ...resolveTacticParams(),
      }),
    );
    setPaused(false);
  };

  const storylineDossier = useMemo(
    () =>
      buildMatchStorylineDossier({
        championship,
        championships,
        career: storeCareer,
        teamA,
        teamB,
        starA: starA?.ign,
        starB: starB?.ign,
        titlesA: historyDossier.titlesA,
        titlesB: historyDossier.titlesB,
        h2hWinsA: historyDossier.h2hWinsA,
        h2hWinsB: historyDossier.h2hWinsB,
        stageLabel,
        isGrandFinal,
      }),
    [
      championship,
      championships,
      storeCareer,
      teamA,
      teamB,
      starA?.ign,
      starB?.ign,
      historyDossier.titlesA,
      historyDossier.titlesB,
      historyDossier.h2hWinsA,
      historyDossier.h2hWinsB,
      stageLabel,
      isGrandFinal,
    ],
  );

  const handleGenerateTeaser = async () => {
    if (!isGeminiEnabled()) return;
    setAiTeaserLoading(true);
    try {
      const eventType = championship.game === "cs2" ? null : detectEliteEventType(championship.name);
      const arenaInfo = eventType ? getEliteArena(championship.hostCity, eventType) : null;
      const universeContext = buildSimulatorUniverseContext({
        career: storeCareer,
        championships,
        game: championship.game ?? "lol",
        focusTeamNames: [teamA.name, teamB.name],
        focusPlayerIgns: [...historyDossier.rosterA, ...historyDossier.rosterB],
      });
      const res = await generateFinalTeaserWithAI({
        championshipName: championship.name,
        season: championship.season,
        stageLabel,
        bestOf: match.bestOf,
        arenaName: arenaInfo?.arena,
        hostCity: championship.hostCity,
        teamAName: teamA.name,
        teamBName: teamB.name,
        regionA: storylineDossier.regionA || teamA.region,
        regionB: storylineDossier.regionB || teamB.region,
        titlesA: historyDossier.titlesA,
        titlesB: historyDossier.titlesB,
        ratingA: simContext.ratingA,
        ratingB: simContext.ratingB,
        seedA,
        seedB,
        h2hWinsA: historyDossier.h2hWinsA,
        h2hWinsB: historyDossier.h2hWinsB,
        rosterA: historyDossier.rosterA,
        rosterB: historyDossier.rosterB,
        starA: starA?.ign,
        starB: starB?.ign,
        isGrandFinal,
        game: championship.game ?? "lol",
        storylineFacts: storylineDossier.storylineFacts,
        universeContext,
      });
      setAiTeaser(res);
    } catch {
      /* fallback silencioso para teaser local */
    } finally {
      setAiTeaserLoading(false);
    }
  };

  // Auto-gera o teaser personalizado com IA assim que a final abre (quando a IA Gemini está ativa)
  const autoTeaserTriggeredRef = useRef(false);
  useEffect(() => {
    if (showPreMatch && isGeminiEnabled() && !autoTeaserTriggeredRef.current) {
      autoTeaserTriggeredRef.current = true;
      void handleGenerateTeaser();
    }
  }, [showPreMatch]);

  const handleGenerateMvpSpeech = async () => {
    if (!isGeminiEnabled() || !seriesWinnerSide || !finalsMvpName) return;
    setAiMvpLoading(true);
    try {
      const winTeam = seriesWinnerSide === "A" ? teamA : teamB;
      const loseTeam = seriesWinnerSide === "A" ? teamB : teamA;
      const eventType = championship.game === "cs2" ? null : detectEliteEventType(championship.name);
      const arenaInfo = eventType ? getEliteArena(championship.hostCity, eventType) : null;
      const universeContext = buildSimulatorUniverseContext({
        career: storeCareer,
        championships,
        game: championship.game ?? "lol",
        focusTeamNames: [winTeam.name, loseTeam.name],
        focusPlayerIgns: [finalsMvpName],
      });
      const res = await generateFinalsMvpSpeechWithAI({
        championshipName: championship.name,
        stageLabel,
        isGrandFinal,
        championName: winTeam.name,
        opponentName: loseTeam.name,
        scoreLabel: `${scoreA} × ${scoreB}`,
        mvpIgn: finalsMvpName,
        arenaName: arenaInfo?.arena,
        wasSilverScrapes: scoreA + scoreB === match.bestOf,
        game: championship.game ?? "lol",
        universeContext,
      });
      setAiMvpSpeech(res);
    } catch {
      /* ignore */
    } finally {
      setAiMvpLoading(false);
    }
  };

  // Auto-gera o discurso do Finals MVP quando o campeão é definido
  const autoMvpTriggeredRef = useRef(false);
  useEffect(() => {
    if (seriesWinnerSide && finalsMvpName && isGeminiEnabled() && !autoMvpTriggeredRef.current) {
      autoMvpTriggeredRef.current = true;
      void handleGenerateMvpSpeech();
    }
  }, [seriesWinnerSide, finalsMvpName]);

  // Avança os ticks ao vivo do mapa atual
  useEffect(() => {
    if (paused || seriesWinnerSide) return;

    const tickMs = speed === 4 ? 140 : speed === 2 ? 300 : 580;
    const timer = window.setInterval(() => {
      setStep((prevStep) => {
        const nextStep = prevStep + 1;

        // Publica eventos programados para esse tick
        const matchingEvents = currentPlan.events.filter((e) => e.atStep === nextStep);
        if (matchingEvents.length > 0) {
          setFeed((prevFeed) => [
            ...matchingEvents.map((ev, idx) => ({
              id: `${currentPlan.mapNumber}-${nextStep}-${idx}`,
              timeLabel: `M${currentPlan.mapNumber} · ${ev.timeLabel}`,
              side: ev.side,
              text: ev.text,
              important: ev.important,
            })),
            ...prevFeed,
          ]);
        }

        if (nextStep >= 10) {
          // Finaliza o mapa atual e atualiza o placar da série ao vivo!
          const newA = scoreA + (currentPlan.winnerSide === "A" ? 1 : 0);
          const newB = scoreB + (currentPlan.winnerSide === "B" ? 1 : 0);
          const winTeam = currentPlan.winnerSide === "A" ? teamA : teamB;

          if (currentPlan.lolReport) {
            completedLolMapsRef.current.push(currentPlan.lolReport);
            if (currentPlan.lolReport.winner === "a") {
              if (!seriesBansARef.current.includes(currentPlan.lolReport.mvpChampion)) {
                seriesBansARef.current.push(currentPlan.lolReport.mvpChampion);
              }
            } else {
              if (!seriesBansBRef.current.includes(currentPlan.lolReport.mvpChampion)) {
                seriesBansBRef.current.push(currentPlan.lolReport.mvpChampion);
              }
            }
          }

          setScoreA(newA);
          setScoreB(newB);
          setFinishedMaps((prev) => [
            ...prev,
            {
              mapNumber: currentPlan.mapNumber,
              winnerSide: currentPlan.winnerSide,
              detail: isCs2
                ? `${currentPlan.targetRoundsA} × ${currentPlan.targetRoundsB}`
                : `${currentPlan.targetKillsA} × ${currentPlan.targetKillsB} abates (${currentPlan.durationMins}:00)`,
              mvpName: currentPlan.mvpName,
              mvpChampion: currentPlan.lolReport?.mvpChampion,
              wasUpset: currentPlan.lolReport?.wasUpset,
              wasComeback: currentPlan.lolReport?.wasComeback,
              hadBaronSteal: currentPlan.lolReport?.hadBaronSteal,
            },
          ]);

          if (newA < needed && newB < needed) {
            setCurrentPlan(
              buildMapPlan({
                mapNumber: currentPlan.mapNumber + 1,
                scoreA: newA,
                scoreB: newB,
                needed,
                baseProbA: computeTacticalProbA(effectiveTactic, tacticSide, newA, newB),
                lastWinner: currentPlan.winnerSide,
                teamA,
                teamB,
                isCs2,
                isGrandFinal,
                ctx: simContext.ctx,
                ...resolveTacticParams(),
                seriesBansA: [...seriesBansARef.current],
                seriesBansB: [...seriesBansBRef.current],
              }),
            );
            return 0;
          } else {
            setFeed((prevFeed) => [
              {
                id: `champ-${Date.now()}`,
                timeLabel: "FIM DE JOGO",
                side: currentPlan.winnerSide,
                text: isGrandFinal
                  ? `🏆 ${winTeam.name.toUpperCase()} VENCE A GRANDE FINAL POR ${newA} × ${newB} E CONQUISTA O TÍTULO!`
                  : `🏆 ${winTeam.name.toUpperCase()} VENCE A SÉRIE POR ${newA} × ${newB}!`,
                important: true,
              },
              ...prevFeed,
            ]);
            return 10;
          }
        }
        return nextStep;
      });
    }, tickMs);

    return () => window.clearInterval(timer);
  }, [paused, speed, seriesWinnerSide, currentPlan, scoreA, scoreB, needed, teamA, teamB, isCs2, simContext, effectiveTactic]);

  const finishCurrentMapNow = () => {
    if (seriesWinnerSide) return;
    const newA = scoreA + (currentPlan.winnerSide === "A" ? 1 : 0);
    const newB = scoreB + (currentPlan.winnerSide === "B" ? 1 : 0);
    const winTeam = currentPlan.winnerSide === "A" ? teamA : teamB;

    if (currentPlan.lolReport) {
      completedLolMapsRef.current.push(currentPlan.lolReport);
      if (currentPlan.lolReport.winner === "a") {
        if (!seriesBansARef.current.includes(currentPlan.lolReport.mvpChampion)) {
          seriesBansARef.current.push(currentPlan.lolReport.mvpChampion);
        }
      } else {
        if (!seriesBansBRef.current.includes(currentPlan.lolReport.mvpChampion)) {
          seriesBansBRef.current.push(currentPlan.lolReport.mvpChampion);
        }
      }
    }

    setScoreA(newA);
    setScoreB(newB);
    setFinishedMaps((prev) => [
      ...prev,
      {
        mapNumber: currentPlan.mapNumber,
        winnerSide: currentPlan.winnerSide,
        detail: isCs2
          ? `${currentPlan.targetRoundsA} × ${currentPlan.targetRoundsB}`
          : `${currentPlan.targetKillsA} × ${currentPlan.targetKillsB} abates (${currentPlan.durationMins}:00)`,
        mvpName: currentPlan.mvpName,
        mvpChampion: currentPlan.lolReport?.mvpChampion,
        wasUpset: currentPlan.lolReport?.wasUpset,
        wasComeback: currentPlan.lolReport?.wasComeback,
        hadBaronSteal: currentPlan.lolReport?.hadBaronSteal,
      },
    ]);
    setFeed((prev) => [
      {
        id: `skip-${currentPlan.mapNumber}-${Date.now()}`,
        timeLabel: `M${currentPlan.mapNumber}`,
        side: currentPlan.winnerSide,
        text: `💥 ${winTeam.tag} vence o Mapa ${currentPlan.mapNumber}! Placar da série: ${newA} × ${newB}`,
        important: true,
      },
      ...prev,
    ]);
    if (newA < needed && newB < needed) {
      setCurrentPlan(
        buildMapPlan({
          mapNumber: currentPlan.mapNumber + 1,
          scoreA: newA,
          scoreB: newB,
          needed,
          baseProbA: computeTacticalProbA(effectiveTactic, tacticSide, newA, newB),
          lastWinner: currentPlan.winnerSide,
          teamA,
          teamB,
          isCs2,
          isGrandFinal,
          ctx: simContext.ctx,
          ...resolveTacticParams(),
          seriesBansA: [...seriesBansARef.current],
          seriesBansB: [...seriesBansBRef.current],
        }),
      );
      setStep(0);
    } else {
      setStep(10);
    }
  };

  const handleConfirmAndClose = () => {
    if (seriesWinnerSide && !committedRef.current) {
      committedRef.current = true;
      const winnerId = seriesWinnerSide === "A" ? teamA.id : teamB.id;
      // Grava o Boxscore completo da transmissão ao vivo no cache da sessão (inclui o MVP real!)
      if (!isCs2 && completedLolMapsRef.current.length > 0) {
        const maps = completedLolMapsRef.current;
        const winSideKey = seriesWinnerSide === "A" ? "a" : "b";
        const winTeam = seriesWinnerSide === "A" ? teamA : teamB;
        const agg = new Map<
          string,
          { playerId?: string; ign: string; role: Player["role"]; k: number; d: number; a: number; rSum: number; mvpCount: number; champ: string; bestR: number }
        >();
        for (const mp of maps) {
          const list = winSideKey === "a" ? mp.playersA : mp.playersB;
          for (const p of list) {
            const cur = agg.get(p.ign) ?? {
              playerId: p.playerId,
              ign: p.ign,
              role: p.role,
              k: 0,
              d: 0,
              a: 0,
              rSum: 0,
              mvpCount: 0,
              champ: p.champion,
              bestR: -1,
            };
            cur.k += p.kills;
            cur.d += p.deaths;
            cur.a += p.assists;
            cur.rSum += p.rating;
            if (p.isMvp && mp.winner === winSideKey) cur.mvpCount++;
            if (p.rating > cur.bestR) {
              cur.bestR = p.rating;
              cur.champ = p.champion;
            }
            agg.set(p.ign, cur);
          }
        }
        const best = [...agg.values()].sort(
          (x, y) =>
            y.rSum / maps.length * 10 + y.mvpCount * 8 + y.k - y.d -
            (x.rSum / maps.length * 10 + x.mvpCount * 8 + x.k - x.d),
        )[0];

        cacheSeriesReport(match.id, {
          a: scoreA,
          b: scoreB,
          winner: winSideKey,
          teamATag: teamA.tag,
          teamBTag: teamB.tag,
          teamAName: teamA.name,
          teamBName: teamB.name,
          maps,
          mvp: best
            ? {
                playerId: best.playerId,
                playerName: best.ign,
                role: best.role,
                teamId: winTeam.id,
                teamTag: winTeam.tag,
                kda: `${best.k}/${best.d}/${best.a}`,
                rating: Number(Math.min(9.9, Math.max(7.8, best.rSum / maps.length)).toFixed(1)),
                champion: best.champ,
                highlight: `MVP da transmissão ao vivo jogando de ${best.champ}.`,
              }
            : undefined,
        });
      }
      onFinish(winnerId, { a: scoreA, b: scoreB });
    }
    onClose();
  };

  // Placar parcial e probabilidade dinâmica dentro do mapa atual (step 0..10)
  const snapshot = currentPlan.snapshots[Math.min(step, currentPlan.snapshots.length - 1)] ?? {
    inGameA: 0,
    inGameB: 0,
    clockMins: 0,
    liveProbA: currentPlan.gameProbA,
  };
  const liveInGameA = snapshot.inGameA;
  const liveInGameB = snapshot.inGameB;
  const liveClockMins = snapshot.clockMins;
  const probAPct = Math.round(snapshot.liveProbA * 100);
  const eliteEventType = championship.game === "cs2" ? null : detectEliteEventType(championship.name);
  const eliteArena = eliteEventType ? getEliteArena(championship.hostCity, eliteEventType) : null;

  const modalContent = (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/85 p-4 backdrop-blur-sm">
      {showCinematic && cinematicKind ? (
        <GrandFinalCinematic
          kind={cinematicKind}
          title={`${championship.name}${
            championship.season && !championship.name.includes(championship.season)
              ? ` ${championship.season}`
              : ""
          }`}
          arenaUrl={
            cinematicKind === "worlds"
              ? worldsArena.url
              : cinematicKind === "msi"
                ? msiArena.url
                : undefined
          }
          arenaLabel={
            eliteArena
              ? `${eliteArena.arena}${championship.hostCity ? ` · ${championship.hostCity}` : ""}`
              : championship.region
                ? `Final Oficial · ${championship.region}`
                : "Grande Final Oficial"
          }
          accentColor={championship.accentColor}
          isInternational={
            Boolean(simContext.ctx.isIntl) ||
            championship.isInternational === true ||
            championship.internationalLevel === "major" ||
            championship.internationalLevel === "minor"
          }
          bestOf={match.bestOf}
          teamA={teamA}
          teamB={teamB}
          titlesA={historyDossier.titlesA}
          titlesB={historyDossier.titlesB}
          seedA={seedA}
          seedB={seedB}
          onEnter={() => setShowCinematic(false)}
        />
      ) : null}
      <div role="dialog" aria-modal="true" aria-label={`Transmissão ao vivo — ${championship.name}`} data-arena={eliteEventType ?? undefined}
        className={`relative flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden border-2 border-gold bg-background text-foreground ${eliteEventType ? "elite-arena live-elite-arena" : ""}`}>
        {eliteEventType ? <img aria-hidden="true" alt="" src={eliteEventType === "worlds" ? worldsArena.url : msiArena.url} className="pointer-events-none absolute inset-0 -z-10 h-full w-full object-cover opacity-20" /> : null}
        {/* Top Broadcast Bar */}
        <div className={`flex items-center justify-between gap-2 border-b border-gold/30 px-5 py-3 ${eliteEventType ? "elite-arena-heading" : "bg-gradient-to-r from-blood/25 via-gold/10 to-blood/25"}`}>
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            {!seriesWinnerSide ? (
              <span className="inline-flex items-center gap-1.5 rounded bg-primary px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest text-primary-foreground">
                <Radio className="h-3 w-3 animate-pulse" /> AO VIVO
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded bg-gold px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest text-ink">
                <Trophy className="h-3 w-3" /> FINALIZADA
              </span>
            )}
            <div>
              <p className="font-display text-sm font-bold uppercase tracking-widest text-gold">
                {championship.name} {championship.season ? `· ${championship.season}` : ""}
              </p>
              <p className="text-[10px] uppercase tracking-widest text-muted-foreground">
                {isGrandFinal ? "Grande Final" : match.roundName || "Partida Oficial"} • Melhor de {match.bestOf} (Vence quem fizer {needed})
                {eliteArena ? ` • ${eliteArena.arena}${championship.hostCity ? ` (${championship.hostCity})` : ""}` : ""}
              </p>
            </div>
          </div>
          <Button variant="ghost" size="icon"
            type="button"
            onClick={handleConfirmAndClose}
            className="rounded border border-border p-1.5 text-muted-foreground transition-colors hover:border-gold hover:text-bone"
            title={
              seriesWinnerSide
                ? isGrandFinal
                  ? "Salvar título e fechar"
                  : "Salvar resultado e fechar"
                : "Fechar transmissão"
            }
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        {/* Main Scoreboard */}
        <div className="border-b border-border/60 bg-card/70 px-3 py-5 sm:px-6">
          <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1 sm:gap-4">
            {/* Team A */}
            <div className="flex flex-col items-center text-center">
              <div
                className={`rounded-xl border-2 p-2 transition-all ${
                  seriesWinnerSide === "A"
                    ? "border-gold bg-gold/15 shadow-[0_0_24px_rgba(200,170,110,0.4)]"
                    : "border-border/70 bg-black/40"
                }`}
              >
                <TeamLogo team={teamA} size={56} />
              </div>
              <span className="mt-2 font-display text-xl font-bold uppercase tracking-wider text-bone">
                {teamA.name}
              </span>
              <div className="mt-0.5 flex flex-wrap items-center justify-center gap-1.5 text-[10px] font-mono text-muted-foreground">
                <span>{teamA.region || "REG"}</span>
                {seedA ? (
                  <>
                    <span>•</span>
                    <span className="font-semibold text-sky-300">Seed #{seedA}</span>
                  </>
                ) : null}
                <span>•</span>
                <span className="text-gold">Força {simContext.ratingA}</span>
              </div>
              {/* Pips de vitória */}
              <div className="mt-2 flex gap-1.5">
                {Array.from({ length: needed }).map((_, i) => (
                  <span
                    key={i}
                    className={`h-2.5 w-6 rounded-sm border transition-all ${
                      i < scoreA
                        ? "border-gold bg-gold shadow-[0_0_8px_rgba(200,170,110,0.7)]"
                        : "border-border bg-black/50"
                    }`}
                  />
                ))}
              </div>
            </div>

            {/* Placar Gigante da Série */}
            <div className="flex flex-col items-center">
              <div className="flex items-center gap-3 rounded-xl border border-gold/40 bg-black/70 px-5 py-3 shadow-inner">
                <span
                  className={`font-display text-5xl font-black tabular-nums transition-all ${
                    seriesWinnerSide === "A" ? "text-gold" : "text-bone"
                  }`}
                >
                  {scoreA}
                </span>
                <span className="font-display text-2xl text-gold/60">×</span>
                <span
                  className={`font-display text-5xl font-black tabular-nums transition-all ${
                    seriesWinnerSide === "B" ? "text-gold" : "text-bone"
                  }`}
                >
                  {scoreB}
                </span>
              </div>
              {!seriesWinnerSide ? (
                <div className="mt-2.5 flex flex-col items-center gap-1">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-widest ${
                      currentPlan.isSilverScrapes
                        ? "border border-gold bg-gold/20 text-gold animate-pulse"
                        : "border border-border bg-black/60 text-muted-foreground"
                    }`}
                  >
                    {currentPlan.isSilverScrapes
                      ? `⚡ Mapa ${currentPlan.mapNumber} · Silver Scrapes`
                      : `Mapa ${currentPlan.mapNumber} em andamento`}
                  </span>
                  <div className="flex items-center gap-2 font-mono text-xs text-bone/90">
                    <span className="text-gold">{teamA.tag}</span>
                    <span className="rounded bg-white/10 px-2 py-0.5 font-bold">
                      {liveInGameA} × {liveInGameB}
                    </span>
                    <span className="text-gold">{teamB.tag}</span>
                    <span className="text-[10px] text-muted-foreground">
                      {isCs2 ? "(Rounds)" : `(${String(liveClockMins).padStart(2, "0")}:00)`}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="mt-3 flex items-center gap-1.5 rounded-full border border-gold bg-gold/20 px-3 py-1 text-xs font-bold uppercase tracking-wider text-gold">
                  <Trophy className="h-3.5 w-3.5" />
                  {isGrandFinal ? "Campeão" : "Vencedor"}: {seriesWinnerSide === "A" ? teamA.name : teamB.name}
                </div>
              )}
            </div>

            {/* Team B */}
            <div className="flex flex-col items-center text-center">
              <div
                className={`rounded-xl border-2 p-2 transition-all ${
                  seriesWinnerSide === "B"
                    ? "border-gold bg-gold/15 shadow-[0_0_24px_rgba(200,170,110,0.4)]"
                    : "border-border/70 bg-black/40"
                }`}
              >
                <TeamLogo team={teamB} size={56} />
              </div>
              <span className="mt-2 font-display text-xl font-bold uppercase tracking-wider text-bone">
                {teamB.name}
              </span>
              <div className="mt-0.5 flex flex-wrap items-center justify-center gap-1.5 text-[10px] font-mono text-muted-foreground">
                <span>{teamB.region || "REG"}</span>
                {seedB ? (
                  <>
                    <span>•</span>
                    <span className="font-semibold text-sky-300">Seed #{seedB}</span>
                  </>
                ) : null}
                <span>•</span>
                <span className="text-gold">Força {simContext.ratingB}</span>
              </div>
              <div className="mt-2 flex gap-1.5">
                {Array.from({ length: needed }).map((_, i) => (
                  <span
                    key={i}
                    className={`h-2.5 w-6 rounded-sm border transition-all ${
                      i < scoreB
                        ? "border-gold bg-gold shadow-[0_0_8px_rgba(200,170,110,0.7)]"
                        : "border-border bg-black/50"
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Banner Épico de Silver Scrapes (Jogo 5 Decisivo) */}
          {!showPreMatch && !seriesWinnerSide && currentPlan.isSilverScrapes ? (
            <div className="mt-3 rounded-lg border-2 border-gold bg-gradient-to-r from-blood/40 via-gold/25 to-blood/40 px-4 py-2 text-center shadow-[0_0_25px_rgba(234,179,8,0.3)] animate-pulse">
              <span className="font-display text-xs sm:text-sm font-black uppercase tracking-[0.25em] text-gold">
                ⚡ SILVER SCRAPES — JOGO {currentPlan.mapNumber} DECISIVO! TUDO OU NADA NA ARENA ⚡
              </span>
            </div>
          ) : null}

          {/* Barra de Progresso do Mapa + Probabilidade ao Vivo */}
          {!showPreMatch && !seriesWinnerSide ? (
            <div className="mt-4 space-y-1.5">
              <div className="flex justify-between text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
                <span>
                  Chance no Mapa {currentPlan.mapNumber}: {teamA.tag} {probAPct}%
                </span>
                <span>Progresso do Mapa: {step * 10}%</span>
                <span>
                  {100 - probAPct}% {teamB.tag}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-black/60 border border-border/50">
                <div
                  className="h-full bg-gradient-to-r from-blood via-gold to-emerald-400 transition-all duration-300"
                  style={{ width: `${step * 10}%` }}
                />
              </div>

              {/* Telemetria ao Vivo de Summoner's Rift (Draft, Ouro, Torres, Dragões, Barões) */}
              {!isCs2 && currentPlan.lolReport ? (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 bg-black/55 px-3 py-1.5 font-mono text-[10px]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${
                        currentPlan.lolReport.blueSide === "a"
                          ? "bg-sky-500/20 text-sky-300 border border-sky-400/40"
                          : "bg-rose-500/20 text-rose-300 border border-rose-400/40"
                      }`}
                    >
                      {teamA.tag}: {currentPlan.lolReport.compLabelA}
                    </span>
                    <span className="text-muted-foreground">vs</span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${
                        currentPlan.lolReport.blueSide === "b"
                          ? "bg-sky-500/20 text-sky-300 border border-sky-400/40"
                          : "bg-rose-500/20 text-rose-300 border border-rose-400/40"
                      }`}
                    >
                      {teamB.tag}: {currentPlan.lolReport.compLabelB}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 text-bone/90">
                    <span className="text-gold font-bold">
                      💰 {((snapshot.goldA ?? 2500) / 1000).toFixed(1)}k × {((snapshot.goldB ?? 2500) / 1000).toFixed(1)}k
                      {Math.abs(snapshot.goldDiffA ?? 0) >= 400 ? (
                        <span className="ml-1 text-[9px] text-emerald-300">
                          ({(snapshot.goldDiffA ?? 0) > 0 ? teamA.tag : teamB.tag} +
                          {(Math.abs(snapshot.goldDiffA ?? 0) / 1000).toFixed(1)}k)
                        </span>
                      ) : null}
                    </span>
                    <span>🗼 {snapshot.towersA ?? 0}×{snapshot.towersB ?? 0}</span>
                    <span>🐉 {snapshot.drakesA ?? 0}×{snapshot.drakesB ?? 0}</span>
                    <span>👾 {snapshot.baronsA ?? 0}×{snapshot.baronsB ?? 0}</span>
                    <button
                      type="button"
                      onClick={() => setShowLiveTab((v) => !v)}
                      className={`rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase transition-colors ${
                        showLiveTab
                          ? "border-gold bg-gold/20 text-gold"
                          : "border-border/50 bg-black/40 text-muted-foreground hover:text-bone"
                      }`}
                    >
                      {showLiveTab ? "Ocultar TAB 5v5" : "Mostrar TAB 5v5"}
                    </button>
                  </div>
                </div>
              ) : null}

              {/* Intervenção Tática do Coach — aparece SOMENTE quando o clube controlado pelo usuário está jogando */}
              {userSide ? (
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/50 bg-black/40 px-3 py-2 text-[10px] font-mono">
                  <div className="flex items-center gap-1.5 text-muted-foreground">
                    <span className="font-bold uppercase text-gold">
                      📋 Postura ({userSide === "A" ? teamA.tag : teamB.tag}):
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    {(
                      [
                        { id: "neutral", label: "Equilibrado" },
                        { id: "early", label: "🔥 Early Agressivo" },
                        { id: "scaling", label: "🛡️ Late / Scaling" },
                        { id: "star", label: "⭐ Focar Craque" },
                        { id: "mental", label: "🧊 Acalmar Mental" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setTactic(opt.id)}
                        className={`rounded border px-2 py-0.5 transition-colors ${
                          tactic === opt.id
                            ? "border-gold bg-gold/20 text-gold font-bold"
                            : "border-border/40 bg-black/30 text-muted-foreground hover:text-bone"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* PRÉ-JOGO: Cerimônia de Abertura & Teaser Oficial */}
        {showPreMatch ? (
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            <div className="rounded-xl border border-gold/40 bg-gradient-to-b from-gold/10 via-black/70 to-black/80 p-5 space-y-4 text-center">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-gold/50 bg-gold/15 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-widest text-gold">
                <Sparkles className="h-3.5 w-3.5" />{" "}
                {isGrandFinal
                  ? `Cerimônia de Abertura · ${eliteArena?.arena ?? "Palco Principal"}`
                  : `Pré-Jogo Ao Vivo · ${stageLabel}`}
              </div>

              <h3 className="font-display text-2xl sm:text-3xl font-black uppercase tracking-wider text-bone">
                {aiTeaser?.title ?? storylineDossier.localTeaser.title}
              </h3>

              {storylineDossier.badges.length > 0 && (
                <div className="flex flex-wrap items-center justify-center gap-1.5">
                  {storylineDossier.badges.map((badge) => (
                    <span
                      key={badge}
                      className="rounded-full border border-gold/50 bg-gold/15 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-gold"
                    >
                      {badge}
                    </span>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-center gap-2 text-[10px] font-mono text-muted-foreground">
                <span className="rounded border border-border/60 bg-black/50 px-2 py-0.5">
                  H2H Histórico:{" "}
                  <strong className="text-bone">
                    {teamA.tag} {historyDossier.h2hWinsA} × {historyDossier.h2hWinsB} {teamB.tag}
                  </strong>
                </span>
                <span className="rounded border border-border/60 bg-black/50 px-2 py-0.5">
                  Títulos:{" "}
                  <strong className="text-gold">
                    {teamA.tag} ({historyDossier.titlesA}) vs {teamB.tag} ({historyDossier.titlesB})
                  </strong>
                </span>
                {(storylineDossier.regionA || teamA.region) && (storylineDossier.regionB || teamB.region) && (
                  <span className="rounded border border-border/60 bg-black/50 px-2 py-0.5">
                    Regiões:{" "}
                    <strong className="text-sky-300">
                      {storylineDossier.regionA || teamA.region} × {storylineDossier.regionB || teamB.region}
                    </strong>
                  </span>
                )}
              </div>

              {aiTeaserLoading ? (
                <p className="mx-auto max-w-xl text-xs font-mono text-gold animate-pulse py-2">
                  ✨ IA Gemini lendo a história completa, jejuns regionais e retrospecto de {teamA.name} × {teamB.name}...
                </p>
              ) : (
                <p className="mx-auto max-w-xl text-xs sm:text-sm italic leading-relaxed text-bone/90">
                  “{aiTeaser?.monologue ?? storylineDossier.localTeaser.monologue}”
                </p>
              )}

              {(aiTeaser?.keyStoryline ?? storylineDossier.localTeaser.keyStoryline) && (
                <p className="text-[11px] font-mono text-gold/90">
                  🎬 {aiTeaser?.keyStoryline ?? storylineDossier.localTeaser.keyStoryline}
                </p>
              )}

              {/* Duelo-Chave de Estrelas */}
              {(starA || starB) && (
                <div className="mx-auto max-w-md rounded-xl border border-border/60 bg-black/50 p-3">
                  <div className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground mb-2">
                    ⚔️ Duelo-Chave da Série
                  </div>
                  <div className="flex items-center justify-between gap-3 text-xs font-mono">
                    <div className="text-left">
                      <div className="font-display text-sm font-bold text-gold">{starA?.ign ?? teamA.tag}</div>
                      <div className="text-[10px] text-muted-foreground">
                        {teamA.tag} · {starA?.role.toUpperCase()} · MEC {Math.round(starA?.attrs.mechanics ?? 75)}
                      </div>
                    </div>
                    <span className="font-display text-base font-black text-blood">VS</span>
                    <div className="text-right">
                      <div className="font-display text-sm font-bold text-gold">{starB?.ign ?? teamB.tag}</div>
                      <div className="text-[10px] text-muted-foreground">
                        {teamB.tag} · {starB?.role.toUpperCase()} · MEC {Math.round(starB?.attrs.mechanics ?? 75)}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Trash Talk Pré-Jogo — exclusivo quando o clube controlado está jogando */}
              {userSide && (
                <div className="mx-auto max-w-xl rounded-xl border border-rose-500/40 bg-rose-950/20 p-3.5 text-left space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-rose-300">
                      🔥 Trash Talk Pré-Jogo
                    </span>
                    {!trashTalk && (
                      <button
                        type="button"
                        disabled={trashTalkLoading}
                        onClick={handleGenerateTrashTalk}
                        className="rounded border border-rose-400/50 bg-rose-500/15 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-rose-200 hover:bg-rose-500/30 disabled:opacity-50"
                      >
                        {trashTalkLoading ? "Ouvindo rival..." : "🎙️ Ouvir provocação rival"}
                      </button>
                    )}
                  </div>

                  {trashTalk ? (
                    <div className="space-y-2.5">
                      <div className="flex items-start gap-2.5 rounded-lg border border-border/50 bg-black/45 p-2.5">
                        <PlayerAvatar
                          ign={trashTalk.rivalSpeaker}
                          role={(userSide === "A" ? starB : starA)?.role}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="font-mono text-[10px] font-bold uppercase text-rose-300">
                            {trashTalk.rivalSpeaker} ({(userSide === "A" ? teamB : teamA).tag})
                          </div>
                          <p className="text-xs italic text-bone/90">“{trashTalk.rivalQuote}”</p>
                        </div>
                      </div>

                      {trashTalkChoice ? (
                        <div className="rounded-lg border border-emerald-400/40 bg-emerald-500/10 p-2.5 space-y-1">
                          <div className="font-mono text-[10px] font-bold uppercase text-emerald-300">
                            ✓ {(userSide === "A" ? starA : starB)?.ign ?? (userSide === "A" ? teamA : teamB).tag} respondeu ({trashTalk.replies[trashTalkChoice].label}):
                          </div>
                          <p className="text-xs italic text-bone">
                            “{trashTalk.replies[trashTalkChoice].quote}”
                          </p>
                          <p className="font-mono text-[10px] text-gold">
                            📣 {trashTalk.replies[trashTalkChoice].reaction} (Bônus psicológico ativo na série!)
                          </p>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                          {(["provoke", "calm", "pressure"] as const).map((key) => (
                            <button
                              key={key}
                              type="button"
                              onClick={() => setTrashTalkChoice(key)}
                              className="rounded-lg border border-border/60 bg-black/50 px-2.5 py-2 text-left text-[11px] font-bold text-bone transition-colors hover:border-gold hover:bg-gold/15 hover:text-gold"
                            >
                              {trashTalk.replies[key].label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="text-[11px] text-muted-foreground">
                      Encare a provocação do craque rival antes de entrar no servidor — sua resposta dá bônus psicológico na série!
                    </p>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                {isGeminiEnabled() && (
                  <button
                    type="button"
                    disabled={aiTeaserLoading}
                    onClick={handleGenerateTeaser}
                    className="rounded-lg border border-gold/50 bg-gold/10 px-4 py-2 text-xs font-bold uppercase tracking-wider text-gold hover:bg-gold/20 disabled:opacity-50"
                  >
                    {aiTeaserLoading ? "✨ Escrevendo teaser..." : "✨ Gerar Teaser com IA (Gemini)"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleStartBroadcast}
                  className="inline-flex items-center gap-2 rounded-lg border-2 border-gold bg-gold px-6 py-2.5 font-display text-sm font-black uppercase tracking-widest text-ink shadow-[0_0_25px_rgba(234,179,8,0.4)] hover:bg-gold/90 transition-transform hover:scale-[1.02]"
                >
                  <Play className="h-4 w-4" /> Iniciar Transmissão — Mapa 1
                </button>
              </div>
            </div>
          </div>
        ) : (
        /* Feed Ao Vivo + Mapas Concluídos */
        <div className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto p-5 md:grid-cols-5">
          {/* Consagração Oficial & Finals MVP quando a série termina */}
          {seriesWinnerSide && finalsMvpName ? (
            <div className="md:col-span-5 rounded-xl border-2 border-gold bg-gradient-to-r from-gold/20 via-black/80 to-gold/15 p-4 space-y-3 shadow-[0_0_30px_rgba(234,179,8,0.2)]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-16 w-12 items-center justify-center">
                    {isGrandFinal ? (
                      <TrophyArt
                        kind={eliteEventType ?? "regional"}
                        className="h-16 w-12"
                      />
                    ) : (
                      <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-gold bg-gold/20 text-gold">
                        <Trophy className="h-6 w-6" />
                      </div>
                    )}
                  </div>
                  <div>
                    <div className="text-[10px] font-mono font-bold uppercase tracking-widest text-gold">
                      {isGrandFinal
                        ? "🏆 Campeão Oficial · Finals MVP Eleito"
                        : `⭐ Vencedor (${stageLabel}) · MVP da Partida`}
                    </div>
                    <div className="font-display text-lg font-black uppercase text-bone">
                      {(seriesWinnerSide === "A" ? teamA : teamB).name} ({scoreA} × {scoreB}) —{" "}
                      <span className="text-gold">MVP: {finalsMvpName}</span>
                    </div>
                  </div>
                </div>
                {isGeminiEnabled() && !aiMvpSpeech && (
                  <button
                    type="button"
                    disabled={aiMvpLoading}
                    onClick={handleGenerateMvpSpeech}
                    className="rounded-lg border border-gold/60 bg-gold/20 px-3 py-1.5 text-xs font-bold uppercase text-gold hover:bg-gold/30 disabled:opacity-50"
                  >
                    {aiMvpLoading
                      ? "🎙️ Pegando microfone..."
                      : isGrandFinal
                        ? "🎙️ Discurso do Finals MVP (IA)"
                        : "🎙️ Entrevista do MVP (IA)"}
                  </button>
                )}
              </div>

              {aiMvpSpeech && (
                <div className="rounded-lg border border-gold/30 bg-black/60 p-3 space-y-1 text-xs">
                  <p className="italic text-bone leading-relaxed">
                    <strong className="not-italic text-gold">{finalsMvpName}:</strong> “{aiMvpSpeech.quote}”
                  </p>
                  <p className="text-[11px] font-mono text-emerald-300">🏟️ {aiMvpSpeech.crowdReaction}</p>
                </div>
              )}
            </div>
          ) : null}
          {/* Placar TAB Ao Vivo dos 10 Jogadores (Campeão, Nível, KDA, CS, Ouro e Itens) */}
          {!isCs2 && showLiveTab && snapshot.playersA && snapshot.playersB ? (
            <div className="md:col-span-5 grid grid-cols-1 gap-2 lg:grid-cols-2">
              {[
                { label: teamA.tag, isBlue: currentPlan.lolReport?.blueSide === "a", list: snapshot.playersA },
                { label: teamB.tag, isBlue: currentPlan.lolReport?.blueSide === "b", list: snapshot.playersB },
              ].map((side) => (
                <div
                  key={side.label}
                  className="overflow-hidden rounded-lg border border-border/60 bg-black/50"
                >
                  <div className="flex items-center justify-between border-b border-border/40 bg-black/60 px-2.5 py-1 font-mono text-[10px]">
                    <span className="font-bold text-bone">
                      {side.label}{" "}
                      <span className={side.isBlue ? "text-sky-300" : "text-rose-300"}>
                        ({side.isBlue ? "BLUE" : "RED"})
                      </span>
                    </span>
                    <span className="text-[9px] text-muted-foreground">CAMP · KDA · CS · OURO · ITENS</span>
                  </div>
                  <div className="divide-y divide-border/25 font-mono text-[10px]">
                    {side.list.map((p) => (
                      <div
                        key={`${side.label}-${p.role}`}
                        className="flex items-center justify-between gap-1.5 px-2.5 py-1 hover:bg-white/5"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="w-7 shrink-0 text-[9px] font-bold uppercase text-muted-foreground">
                            {p.role === "jungle" ? "JNG" : p.role === "support" ? "SUP" : p.role.toUpperCase()}
                          </span>
                          <span className="truncate font-semibold text-bone">{p.ign}</span>
                          <span className="truncate text-[9px] text-sky-300/90">
                            {p.champion} <span className="text-muted-foreground">Lv{p.level}</span>
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-2 text-[10px] tabular-nums">
                          <span className="font-bold text-bone">
                            {p.kills}/{p.deaths}/{p.assists}
                          </span>
                          <span className="w-8 text-right text-muted-foreground">{p.cs}cs</span>
                          <span className="w-10 text-right text-gold">{(p.gold / 1000).toFixed(1)}k</span>
                          <span className="w-7 text-right text-emerald-300">{p.items}it</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          {/* Lado Esquerdo: Narração ao Vivo */}
          <div className="flex flex-col md:col-span-3">
            <h4 className="mb-2 flex items-center gap-1.5 font-display text-xs font-bold uppercase tracking-widest text-gold">
              <Zap className="h-3.5 w-3.5" /> Transmissão Minuto a Minuto
            </h4>
            <div className="flex-1 space-y-2 overflow-y-auto rounded-lg border border-border/60 bg-black/40 p-3 max-h-60">
              {feed.length === 0 ? (
                <p className="py-8 text-center text-xs text-muted-foreground">
                  Times entrando em Summoner&apos;s Rift... preparando transmissão ao vivo!
                </p>
              ) : (
                feed.map((item) => (
                  <div
                    key={item.id}
                    className={`rounded border px-3 py-2 text-xs transition-all ${
                      item.important
                        ? "border-gold/60 bg-gold/10 text-bone font-medium"
                        : "border-border/40 bg-card/40 text-muted-foreground"
                    }`}
                  >
                    <span className="mr-2 rounded bg-black/60 px-1.5 py-0.5 font-mono text-[10px] font-bold text-gold">
                      {item.timeLabel}
                    </span>
                    <span>{item.text}</span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Lado Direito: Resumo dos Mapas */}
          <div className="flex flex-col md:col-span-2">
            <h4 className="mb-2 flex items-center gap-1.5 font-display text-xs font-bold uppercase tracking-widest text-gold">
              <Swords className="h-3.5 w-3.5" /> Placar por Mapa
            </h4>
            <div className="space-y-2 rounded-lg border border-border/60 bg-black/40 p-3 max-h-60 overflow-y-auto">
              {finishedMaps.length === 0 ? (
                <p className="py-8 text-center text-xs text-muted-foreground">
                  Nenhum mapa finalizado ainda.
                </p>
              ) : (
                finishedMaps.map((m) => {
                  const wTeam = m.winnerSide === "A" ? teamA : teamB;
                  return (
                    <div
                      key={m.mapNumber}
                      className="flex items-center justify-between rounded border border-border/50 bg-card/50 px-3 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[10px] text-muted-foreground">
                          M{m.mapNumber}
                        </span>
                        <TeamLogo team={wTeam} size={20} />
                        <div>
                          <div className="flex flex-wrap items-center gap-1 font-bold text-bone">
                            <span>{wTeam.tag} venceu</span>
                            {m.wasUpset ? (
                              <span className="rounded bg-amber-500/20 px-1 text-[8px] font-bold text-amber-300">ZEBRA</span>
                            ) : null}
                            {m.hadBaronSteal ? (
                              <span className="rounded bg-purple-500/20 px-1 text-[8px] font-bold text-purple-300">STEAL</span>
                            ) : m.wasComeback ? (
                              <span className="rounded bg-emerald-500/20 px-1 text-[8px] font-bold text-emerald-300">VIRADA</span>
                            ) : null}
                          </div>
                          <div className="text-[10px] text-muted-foreground">{m.detail}</div>
                        </div>
                      </div>
                      {m.mvpName ? (
                        <span className="rounded bg-gold/15 px-1.5 py-0.5 font-mono text-[10px] text-gold whitespace-nowrap">
                          ★ {m.mvpName}{m.mvpChampion ? ` (${m.mvpChampion})` : ""}
                        </span>
                      ) : null}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
        )}

        {/* Footer Controls */}
        {!showPreMatch && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gold/30 bg-[#0f121a] px-5 py-3">
          {!seriesWinnerSide ? (
            <>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPaused((p) => !p)}
                  className="inline-flex items-center gap-1.5 rounded border border-gold/50 bg-gold/10 px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-gold hover:bg-gold/20"
                >
                  {paused ? (
                    <>
                      <Play className="h-3.5 w-3.5" /> Retomar
                    </>
                  ) : (
                    <>
                      <Pause className="h-3.5 w-3.5" /> Pausar
                    </>
                  )}
                </button>
                <div className="flex overflow-hidden rounded border border-border">
                  {([1, 2, 4] as const).map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => setSpeed(spd)}
                      className={`px-2.5 py-1.5 font-mono text-xs font-bold transition-colors ${
                        speed === spd
                          ? "bg-gold text-ink"
                          : "bg-black/40 text-muted-foreground hover:text-bone"
                      }`}
                    >
                      {spd}x
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={finishCurrentMapNow}
                className="inline-flex items-center gap-1.5 rounded border border-border bg-black/40 px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground hover:border-gold hover:text-gold"
              >
                <FastForward className="h-3.5 w-3.5" /> Pular para fim do Mapa {currentPlan.mapNumber}
              </button>
            </>
          ) : (
            <div className="flex w-full items-center justify-between gap-3">
              <span className="text-xs font-semibold text-emerald-400">
                {isGrandFinal
                  ? `✓ Grande Final concluída (${scoreA} × ${scoreB})! Clique ao lado para gravar e celebrar.`
                  : `✓ Série concluída (${scoreA} × ${scoreB})! Clique ao lado para registrar o placar.`}
              </span>
              <button
                type="button"
                onClick={handleConfirmAndClose}
                className="inline-flex items-center gap-2 rounded border-2 border-gold bg-gold px-4 py-2 font-display text-xs font-black uppercase tracking-widest text-ink shadow-md hover:bg-gold/90"
              >
                <Sparkles className="h-4 w-4" />{" "}
                {isGrandFinal ? "Confirmar Título & Celebrar" : "Confirmar Resultado"}
              </button>
            </div>
          )}
        </div>
        )}
      </div>
    </div>
  );

  if (typeof document === "undefined") return modalContent;
  return createPortal(modalContent, document.body);
}
