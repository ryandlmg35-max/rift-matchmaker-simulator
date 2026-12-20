import { describe, expect, it } from "vitest";
import {
  BALANCE_CALIBRATION_SPEC,
  runBalanceMonteCarlo,
} from "@/lib/lol/gameplay";

describe("Melhoria #9: Calibração de equilíbrio e simulação Monte Carlo determinística", () => {
  it("calibração internacional e finais de elite respeitam exatamente a especificação", () => {
    const report = runBalanceMonteCarlo({
      seasons: 400,
      seriesPerGap: 400,
      seed: "balance-spec-check",
    });

    expect(report.calibrationChecks.majorVsMinorProb).toBeCloseTo(
      0.5 + BALANCE_CALIBRATION_SPEC.majorRegionBonus,
      3,
    );
    expect(report.calibrationChecks.majorHostVsMinorProb).toBeCloseTo(
      0.5 +
        BALANCE_CALIBRATION_SPEC.majorRegionBonus +
        BALANCE_CALIBRATION_SPEC.hostCrowdBonus,
      3,
    );
    expect(report.calibrationChecks.cs2SaHostVsEuProb).toBeCloseTo(
      0.5 + BALANCE_CALIBRATION_SPEC.hostCrowdBonus,
      3,
    );
    expect(report.calibrationChecks.eliteFinalMentalDelta).toBeCloseTo(0.0112, 3);
  });

  it("mesma semente produz relatório Monte Carlo 100% idêntico", () => {
    const r1 = runBalanceMonteCarlo({ seasons: 200, seriesPerGap: 200, seed: "det-mc-1" });
    const r2 = runBalanceMonteCarlo({ seasons: 200, seriesPerGap: 200, seed: "det-mc-1" });
    expect(r1).toEqual(r2);
  });

  it("curvas de temporada e séries mantêm competitividade saudável (MD5 > MD3 > MD1 para favorito, zebras presentes sem caos)", () => {
    const report = runBalanceMonteCarlo({
      seasons: 1000,
      seriesPerGap: 1000,
      seed: "balance-health-1000",
    });

    // Top seed vence mais títulos, mas não 100% (liga viva, sem monopólio absoluto)
    const top1 = report.championsByTier[0];
    const bottom = report.championsByTier[report.championsByTier.length - 1];
    expect(top1.titleSharePct).toBeGreaterThan(35);
    expect(top1.titleSharePct).toBeLessThan(85);
    expect(top1.titleSharePct).toBeGreaterThan(bottom.titleSharePct);

    // Zebras na temporada regular (BO1, gap >= 5 OVR) ficam em faixa realista (8% a 34%)
    expect(report.regularUpsetRatePct).toBeGreaterThan(8);
    expect(report.regularUpsetRatePct).toBeLessThan(34);

    // Favorito vence a maioria das séries de playoff MD5 (60% a 95%)
    expect(report.playoffFavoriteWinRatePct).toBeGreaterThan(60);
    expect(report.playoffFavoriteWinRatePct).toBeLessThan(95);

    // Para gap +6 OVR, MD5 amplia a chance do favorito sobre MD1, e 3x0 não é 100% das séries
    const gap6 = report.seriesByGap.find((g) => g.ovrGap === 6)!;
    expect(gap6.bo5WinRate).toBeGreaterThan(gap6.bo1WinRate);
    expect(gap6.sweep30RateInBo5).toBeLessThan(55);
  });
});
