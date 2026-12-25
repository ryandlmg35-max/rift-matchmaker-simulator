import { describe, expect, it } from "vitest";
import {
  applyClubPointsDelta,
  CLUB_POINTS_FLOOR,
  decayClubPoints,
  recalibrateZeroedClubRankingV3,
} from "@/lib/lol/club-ranking";
import type { CareerLedger } from "@/lib/lol/types";

describe("Signed (negative) club ranking points", () => {
  it("allows losing streaks to drop below 0 down to the floor and recover smoothly on wins", () => {
    let pts = 0;
    pts = applyClubPointsDelta(pts, -4);
    expect(pts).toBe(-4);
    pts = applyClubPointsDelta(pts, -16);
    expect(pts).toBe(-20);
    // Vitória sobe gradualmente sem pular direto para 0
    pts = applyClubPointsDelta(pts, 4);
    expect(pts).toBe(-16);
    // Respeita piso mínimo
    expect(applyClubPointsDelta(-195, -30)).toBe(CLUB_POINTS_FLOOR);
  });

  it("decays both positive and negative points toward 0", () => {
    expect(decayClubPoints(100, 0.72)).toBe(72);
    expect(decayClubPoints(-50, 0.72)).toBe(-36);
    expect(decayClubPoints(0, 0.72)).toBe(0);
  });

  it("migrates legacy zeroed clubs in v2 saves into realistic negative points without touching positive clubs", () => {
    const legacy: CareerLedger = {
      rankingModelVersion: 2,
      lol: {
        space: {
          name: "Space",
          tag: "SP",
          region: "CBLOL",
          points: 185,
          rating: 82,
          titles: 10,
          played: 200,
          wins: 180,
          losses: 20,
        },
        fnatic: {
          name: "Fnatic",
          tag: "FNC",
          region: "LEC",
          points: 0,
          rating: 51,
          titles: 9,
          played: 213,
          wins: 122,
          losses: 91,
        },
        cloud9: {
          name: "Cloud9",
          tag: "C9",
          region: "LCS",
          points: 0,
          rating: 44,
          titles: 3,
          played: 241,
          wins: 118,
          losses: 123,
        },
        giantx: {
          name: "GIANTX",
          tag: "GX",
          region: "LEC",
          points: 0,
          rating: 34,
          titles: 2,
          played: 172,
          wins: 59,
          losses: 113,
        },
      },
    };

    const migrated = recalibrateZeroedClubRankingV3(legacy);
    expect(migrated.rankingModelVersion).toBe(3);
    // Clubes positivos ficam intactos
    expect(migrated.lol?.space.points).toBe(185);
    // Clubes antes travados em 0 agora recebem saldo negativo diferenciado
    const fncPts = migrated.lol!.fnatic.points;
    const c9Pts = migrated.lol!.cloud9.points;
    const gxPts = migrated.lol!.giantx.points;
    expect(fncPts).toBeLessThan(0);
    expect(c9Pts).toBeLessThan(fncPts);
    expect(gxPts).toBeLessThan(c9Pts);

    // Idempotente em recarregamentos futuros
    const secondPass = recalibrateZeroedClubRankingV3(migrated);
    expect(secondPass).toBe(migrated);
  });
});
