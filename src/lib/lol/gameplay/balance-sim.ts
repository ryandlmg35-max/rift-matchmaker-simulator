import { createSeededRng, hashSeed } from "../negotiation-engine/rng";
import { winProbability, type MatchSimulationContext } from "../momentum";
import type { BestOf, Player, Team } from "../types";
import { makeCustomPlayer } from "../players";

export const BALANCE_CALIBRATION_SPEC = {
  hostCrowdBonus: 0.035,
  majorRegionBonus: 0.025,
  finalMentalWeight: 0.08,
  finalClutchWeight: 0.08,
  finalMultiplier: 1.4,
  eliteEventBoost: 1.25,
} as const;

export interface SeriesGapMetric {
  ovrGap: number;
  singleMapProb: number;
  bo1WinRate: number;
  bo3WinRate: number;
  bo5WinRate: number;
  sweep30RateInBo5: number;
}

export interface ChampionTierMetric {
  seedRank: number;
  teamName: string;
  ovr: number;
  titles: number;
  titleSharePct: number;
  playoffRatePct: number;
}

export interface BalanceSimulationReport {
  seed: string;
  seasonsSimulated: number;
  seriesPerGap: number;
  regularMatchesTotal: number;
  regularUpsetRatePct: number;
  playoffFavoriteWinRatePct: number;
  championsByTier: ChampionTierMetric[];
  seriesByGap: SeriesGapMetric[];
  calibrationChecks: {
    majorVsMinorProb: number;
    majorHostVsMinorProb: number;
    cs2SaHostVsEuProb: number;
    eliteFinalMentalDelta: number;
  };
}

function makeSimpleRoster(ovr: number, tag: string): Player[] {
  const roles = ["top", "jungle", "mid", "adc", "support"] as const;
  return roles.map((role) =>
    makeCustomPlayer({
      ign: `${tag}_${role}`,
      role,
      overall: ovr,
      age: 22,
      country: "BR",
    }),
  );
}

function simulateSeededSeries(
  bestOf: BestOf,
  baseMapProbA: number,
  rng: ReturnType<typeof createSeededRng>,
): { a: number; b: number } {
  const needed = Math.ceil(bestOf / 2);
  let a = 0;
  let b = 0;
  let lastWinner: "a" | "b" | null = null;
  while (a < needed && b < needed) {
    let p = baseMapProbA;
    // Mesmo ajuste de seleção de lado pós-derrota (+4.5%) do motor de séries
    if (lastWinner === "b") p += 0.045;
    else if (lastWinner === "a") p -= 0.045;
    p = Math.max(0.07, Math.min(0.93, p));
    if (rng.next() < p) {
      a++;
      lastWinner = "a";
    } else {
      b++;
      lastWinner = "b";
    }
  }
  return { a, b };
}

export function runBalanceMonteCarlo(params?: {
  seasons?: number;
  seriesPerGap?: number;
  seed?: string;
}): BalanceSimulationReport {
  const seasons = params?.seasons ?? 2000;
  const seriesPerGap = params?.seriesPerGap ?? 2000;
  const seed = params?.seed ?? "rift-balance-2026-v1";
  const rng = createSeededRng(hashSeed(`balance:${seed}`));

  // 1. Liga de 8 times escalonados (OVR 86 até 66) simulada em N temporadas completas
  const tiers = [
    { name: "Titan #1", ovr: 86 },
    { name: "Contender #2", ovr: 83 },
    { name: "Contender #3", ovr: 80 },
    { name: "Playoff #4", ovr: 77 },
    { name: "Mid-Table #5", ovr: 75 },
    { name: "Mid-Table #6", ovr: 72 },
    { name: "Underdog #7", ovr: 69 },
    { name: "Rebuilder #8", ovr: 66 },
  ];

  const titles = new Array<number>(tiers.length).fill(0);
  const playoffs = new Array<number>(tiers.length).fill(0);
  let regularMatchesTotal = 0;
  let regularUpsetEligible = 0;
  let regularUpsets = 0;
  let playoffSeriesTotal = 0;
  let playoffFavoriteWins = 0;

  for (let s = 0; s < seasons; s++) {
    const wins = new Array<number>(tiers.length).fill(0);
    // Double round-robin BO1 (56 partidas por temporada)
    for (let leg = 0; leg < 2; leg++) {
      for (let i = 0; i < tiers.length; i++) {
        for (let j = i + 1; j < tiers.length; j++) {
          const pI = winProbability(
            undefined,
            undefined,
            50,
            50,
            tiers[i].ovr,
            tiers[j].ovr,
          );
          const iWon = rng.next() < pI;
          regularMatchesTotal++;
          if (iWon) wins[i]++;
          else wins[j]++;

          const gap = Math.abs(tiers[i].ovr - tiers[j].ovr);
          if (gap >= 5) {
            regularUpsetEligible++;
            const favIsI = tiers[i].ovr > tiers[j].ovr;
            if ((favIsI && !iWon) || (!favIsI && iWon)) {
              regularUpsets++;
            }
          }
        }
      }
    }

    const order = tiers
      .map((_, idx) => ({ idx, w: wins[idx], tie: rng.next() }))
      .sort((a, b) => b.w - a.w || b.tie - a.tie);

    const top4 = order.slice(0, 4).map((x) => x.idx);
    for (const idx of top4) playoffs[idx]++;

    // Semifinais MD5: #1 vs #4, #2 vs #3 -> Final MD5
    const playBo5 = (aIdx: number, bIdx: number, isFinal: boolean): number => {
      const pA = winProbability(
        undefined,
        undefined,
        50,
        50,
        tiers[aIdx].ovr,
        tiers[bIdx].ovr,
        { isPlayoff: true, isFinal },
      );
      const res = simulateSeededSeries(5, pA, rng);
      const winner = res.a > res.b ? aIdx : bIdx;
      if (tiers[aIdx].ovr !== tiers[bIdx].ovr) {
        playoffSeriesTotal++;
        const fav = tiers[aIdx].ovr > tiers[bIdx].ovr ? aIdx : bIdx;
        if (winner === fav) playoffFavoriteWins++;
      }
      return winner;
    };

    const f1 = playBo5(top4[0], top4[3], false);
    const f2 = playBo5(top4[1], top4[2], false);
    const champ = playBo5(f1, f2, true);
    titles[champ]++;
  }

  // 2. Curvas de série por diferença de OVR (MD1 vs MD3 vs MD5 + taxa de 3x0)
  const gaps = [0, 3, 6, 10, 15];
  const seriesByGap: SeriesGapMetric[] = gaps.map((gap) => {
    const pMap = winProbability(undefined, undefined, 50, 50, 75 + gap, 75);
    let w1 = 0;
    let w3 = 0;
    let w5 = 0;
    let sweeps30 = 0;
    for (let t = 0; t < seriesPerGap; t++) {
      if (rng.next() < pMap) w1++;
      const r3 = simulateSeededSeries(3, pMap, rng);
      if (r3.a > r3.b) w3++;
      const r5 = simulateSeededSeries(5, pMap, rng);
      if (r5.a > r5.b) w5++;
      if (r5.a === 3 && r5.b === 0) sweeps30++;
    }
    return {
      ovrGap: gap,
      singleMapProb: Number(pMap.toFixed(4)),
      bo1WinRate: Number(((w1 / seriesPerGap) * 100).toFixed(1)),
      bo3WinRate: Number(((w3 / seriesPerGap) * 100).toFixed(1)),
      bo5WinRate: Number(((w5 / seriesPerGap) * 100).toFixed(1)),
      sweep30RateInBo5: Number(((sweeps30 / seriesPerGap) * 100).toFixed(1)),
    };
  });

  // 3. Verificações diretas de calibração internacional / elite
  const team = (name: string, region: string): Team => ({
    id: name,
    name,
    tag: name,
    color: "#000",
    region,
  });
  const majorVsMinorProb = winProbability(undefined, undefined, 50, 50, 50, 50, {
    isIntl: true,
    game: "lol",
    teamA: team("A", "LCK"),
    teamB: team("B", "CBLOL"),
  });
  const majorHostVsMinorProb = winProbability(undefined, undefined, 50, 50, 50, 50, {
    isIntl: true,
    game: "lol",
    teamA: team("A", "LCK"),
    teamB: team("B", "CBLOL"),
    hostRegion: "LCK",
  });
  const cs2SaHostVsEuProb = winProbability(undefined, undefined, 50, 50, 50, 50, {
    isIntl: true,
    game: "cs2",
    teamA: team("A", "SA"),
    teamB: team("B", "EU"),
    hostRegion: "SA",
  });

  const rosterHigh = makeSimpleRoster(80, "HI");
  const rosterLow = makeSimpleRoster(60, "LO");
  const ctxFinal: MatchSimulationContext = {
    isFinal: true,
    rosterA: rosterHigh.map((p) => ({
      ...p,
      attrs: { ...p.attrs, mentality: 80, clutch: 80 },
    })),
    rosterB: rosterLow.map((p) => ({
      ...p,
      attrs: { ...p.attrs, mentality: 60, clutch: 60 },
    })),
  };
  const normalFinal = winProbability(undefined, undefined, 50, 50, 50, 50, ctxFinal);
  const eliteFinal = winProbability(undefined, undefined, 50, 50, 50, 50, {
    ...ctxFinal,
    isEliteEvent: true,
  });

  return {
    seed,
    seasonsSimulated: seasons,
    seriesPerGap,
    regularMatchesTotal,
    regularUpsetRatePct: Number(
      ((regularUpsets / Math.max(1, regularUpsetEligible)) * 100).toFixed(2),
    ),
    playoffFavoriteWinRatePct: Number(
      ((playoffFavoriteWins / Math.max(1, playoffSeriesTotal)) * 100).toFixed(2),
    ),
    championsByTier: tiers.map((t, idx) => ({
      seedRank: idx + 1,
      teamName: t.name,
      ovr: t.ovr,
      titles: titles[idx],
      titleSharePct: Number(((titles[idx] / seasons) * 100).toFixed(2)),
      playoffRatePct: Number(((playoffs[idx] / seasons) * 100).toFixed(1)),
    })),
    seriesByGap,
    calibrationChecks: {
      majorVsMinorProb: Number(majorVsMinorProb.toFixed(4)),
      majorHostVsMinorProb: Number(majorHostVsMinorProb.toFixed(4)),
      cs2SaHostVsEuProb: Number(cs2SaHostVsEuProb.toFixed(4)),
      eliteFinalMentalDelta: Number((eliteFinal - normalFinal).toFixed(4)),
    },
  };
}
