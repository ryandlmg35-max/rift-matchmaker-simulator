import type { CareerLedger, CareerTeam } from "./types";

/** Piso mínimo de pontos para um clube no Power Ranking (evita queda infinita mas permite saldo negativo). */
export const CLUB_POINTS_FLOOR = -200;

/**
 * Aplica ganho ou perda de pontos no Power Ranking de Clubes permitindo pontuações negativas
 * (ex.: -4, -20, -48) em vez de travar todos os clubes em fase ruim em 0.
 */
export function applyClubPointsDelta(currentPoints: number, delta: number): number {
  const base = Number.isFinite(currentPoints) ? currentPoints : 0;
  return Math.max(CLUB_POINTS_FLOOR, Math.round(base + delta));
}

/**
 * Decaimento anti-acúmulo (-28% por padrão): puxa TANTO pontos positivos quanto negativos
 * de volta na direção de 0 a cada fim de split/torneio internacional.
 */
export function decayClubPoints(currentPoints: number, decayFactor = 0.72): number {
  if (!Number.isFinite(currentPoints) || currentPoints === 0) return 0;
  return Math.round(currentPoints * decayFactor);
}

/**
 * Migração única (v3) para saves antigos onde dezenas de clubes ficaram travados em `0`
 * por causa do antigo `Math.max(0, points)`.
 * - Nunca mexe em clubes que já têm pontos positivos (> 0) ou negativos (< 0).
 * - Recalibra apenas clubes com `points === 0` e partidas jogadas (`played > 0`) usando
 *   o rating ELO atual e o saldo V-D para produzir pontuações negativas diferenciadas.
 */
export function recalibrateZeroedClubRankingV3(ledger: CareerLedger): CareerLedger {
  if ((ledger.rankingModelVersion ?? 1) >= 3) return ledger;

  const recalibrateBucket = (bucket?: Record<string, CareerTeam>) => {
    if (!bucket) return bucket;
    const out: Record<string, CareerTeam> = {};
    for (const [k, t] of Object.entries(bucket)) {
      if ((t.points ?? 0) !== 0 || (t.played ?? 0) <= 0) {
        out[k] = t;
        continue;
      }
      const rating = t.rating ?? 50;
      const netRecord = (t.wins ?? 0) - (t.losses ?? 0);
      // Deriva um saldo negativo realista a partir do ELO atual + saldo histórico V-D
      const eloPenalty = Math.round((rating - 56) * 1.35);
      const recordPenalty =
        netRecord < 0
          ? -Math.min(35, Math.round(Math.abs(netRecord) * 0.42))
          : Math.min(8, Math.round(netRecord * 0.12));
      const raw = eloPenalty + recordPenalty;
      const signedPts = Math.max(-120, Math.min(-2, raw >= -1 ? -Math.max(2, Math.round((62 - rating) * 0.45)) : raw));
      out[k] = {
        ...t,
        points: signedPts,
      };
    }
    return out;
  };

  return {
    ...ledger,
    lol: recalibrateBucket(ledger.lol),
    cs2: recalibrateBucket(ledger.cs2),
    rankingModelVersion: 3,
  };
}
