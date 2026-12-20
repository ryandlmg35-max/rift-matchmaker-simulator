import { describe, expect, it } from "vitest";
import {
  DEFAULT_NO_REPEAT_WINDOW,
  advanceOngoingStorylines,
  pickLivingText,
  type OngoingStoryline,
} from "@/lib/lol/gameplay";
import {
  createNewManagerCareer,
  migrateGameplayCareerSave,
  type ManagerCareerState,
} from "@/lib/lol/manager-career";

describe("Melhoria #5: Textos vivos anti-repetição e arcos narrativos multi-split", () => {
  it("em 3 splits seguidos (45 ocorrências), nenhuma frase se repete dentro da janela configurada", () => {
    const windowSize = DEFAULT_NO_REPEAT_WINDOW; // 18
    let recentIds: string[] = [];
    const sequence: string[] = [];

    // 3 splits × 15 rodadas = 45 ocorrências consecutivas
    for (let split = 1; split <= 3; split++) {
      for (let round = 1; round <= 15; round++) {
        const won = (split * 17 + round) % 3 !== 0;
        const mood = won ? (round % 2 === 0 ? "hot" : "dominant") : "crisis";
        const res = pickLivingText({
          context: won ? "match_win" : "match_loss",
          mood,
          recentIds,
          noRepeatWindow: windowSize,
          vars: {
            team: "paiN Gaming",
            teamTag: "PNG",
            opponent: "LOUD",
            opponentTag: "LLL",
            score: won ? "1–0" : "0–1",
            round,
            splitLabel: `2026 Split ${split}`,
            mvp: "TitaN",
          },
          seedKey: `3splits:${split}:${round}`,
        });

        // Garante que o template escolhido NÃO apareceu nos últimos `windowSize` eventos!
        const recentSlice = sequence.slice(-windowSize);
        expect(recentSlice).not.toContain(res.templateId);

        sequence.push(res.templateId);
        recentIds = res.nextRecentIds;
      }
    }

    expect(sequence.length).toBe(45);
    expect(new Set(sequence).size).toBeGreaterThanOrEqual(24);
  });

  it("mesma semente produz exatamente a mesma sequência de textos", () => {
    const run = () => {
      let recent: string[] = [];
      const out: string[] = [];
      for (let i = 1; i <= 10; i++) {
        const r = pickLivingText({
          context: "match_win",
          mood: "hot",
          recentIds: recent,
          vars: {
            team: "T1",
            teamTag: "T1",
            opponent: "Gen.G",
            opponentTag: "GEN",
            score: "2–1",
            round: i,
            splitLabel: "2026 Split 1",
            mvp: "Faker",
          },
          seedKey: `det:${i}`,
        });
        out.push(`${r.templateId}:${r.headline}`);
        recent = r.nextRecentIds;
      }
      return out;
    };

    expect(run()).toEqual(run());
  });

  it("arcos narrativos multi-split nascem, evoluem por 3 splits e se resolvem", () => {
    let storylines: OngoingStoryline[] = [];
    const roster = [
      { ign: "RookieGod", age: 19, overall: 82, sub: false },
      { ign: "OldLegend", age: 28, overall: 84, sub: false },
    ];

    // Split 1: inicia arcos (promessa + rivalidade)
    const s1 = advanceOngoingStorylines({
      currentStorylines: storylines,
      splitLabel: "2026 Split 1",
      userTeamName: "paiN Gaming",
      userRank: 3,
      wonLeague: false,
      roster,
      rivalryHeatByTeam: { LLL: 48 },
      seedKey: "arc-test-1",
    });
    storylines = s1.storylines;
    expect(storylines.length).toBeGreaterThanOrEqual(2);
    expect(storylines.every((a) => a.chapter === 1 && a.status === "active")).toBe(true);

    // Split 2: avança para capítulo 2
    const s2 = advanceOngoingStorylines({
      currentStorylines: storylines,
      splitLabel: "2026 Split 2",
      userTeamName: "paiN Gaming",
      userRank: 2,
      wonLeague: false,
      roster,
      rivalryHeatByTeam: { LLL: 62 },
      seedKey: "arc-test-2",
    });
    storylines = s2.storylines;
    expect(storylines.some((a) => a.chapter === 2)).toBe(true);

    // Split 3: conclui capítulo 3 -> resolved
    const s3 = advanceOngoingStorylines({
      currentStorylines: storylines,
      splitLabel: "2027 Split 1",
      userTeamName: "paiN Gaming",
      userRank: 1,
      wonLeague: true,
      roster,
      rivalryHeatByTeam: { LLL: 80 },
      seedKey: "arc-test-3",
    });
    storylines = s3.storylines;
    expect(storylines.some((a) => a.status === "resolved" && a.chapter >= 3)).toBe(true);
  });

  it("saves antigos migram com recentNarrativeIds e activeStorylines vazios", () => {
    const base = createNewManagerCareer({
      managerName: "Narrator",
      managerCountry: "BR",
      managerAge: 30,
      managerStyle: "tactical",
      mode: "existing",
      existingTeamName: "paiN Gaming",
      existingLeague: "CBLOL",
    });
    const legacy = { ...base } as Partial<ManagerCareerState>;
    delete legacy.recentNarrativeIds;
    delete legacy.activeStorylines;
    const migrated = migrateGameplayCareerSave(legacy as ManagerCareerState);
    expect(migrated.recentNarrativeIds).toEqual([]);
    expect(migrated.activeStorylines).toEqual([]);
  });
});
