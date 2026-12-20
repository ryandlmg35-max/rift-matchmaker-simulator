import { describe, expect, it } from "vitest";
import {
  buildEndOfSeasonRecapAndUpdateLegacy,
  createInitialLegacyState,
  recordCareerDecision,
} from "@/lib/lol/gameplay";
import {
  createNewManagerCareer,
  dismissLatestSeasonRecap,
  migrateGameplayCareerSave,
  startNextCareerSplit,
  type ManagerCareerState,
} from "@/lib/lol/manager-career";

describe("Melhoria #7: Metas de longo prazo, conquistas, Hall da Fama e resumo de fim de temporada", () => {
  it("resumo de fim de temporada identifica a decisão que mais pesou, atribui nota, desbloqueia conquistas e eterniza jogadores", () => {
    let legacy = createInitialLegacyState();
    legacy = recordCareerDecision(legacy, {
      id: "dec_1",
      step: 3,
      splitLabel: "2026 Split 1",
      category: "press",
      title: "Coletiva (Humilde) vs LLL",
      detail: "Postura calma após vitória apertada.",
      impactScore: 42,
      outcomeSummary: "Moral +2 · Pressão -2",
    });
    legacy = recordCareerDecision(legacy, {
      id: "dec_2",
      step: 7,
      splitLabel: "2026 Split 1",
      category: "squad",
      title: "Vestiário (TitaN): Garantir espaço e bônus de compromisso",
      detail: "Promessa contratual descumprida corrigida antes dos playoffs.",
      impactScore: 86,
      outcomeSummary: "Caixa -$65k · Moral +16 · Retira Pedido de Saída",
    });

    const updated = buildEndOfSeasonRecapAndUpdateLegacy({
      legacy,
      splitLabel: "2026 Split 1",
      teamName: "paiN Gaming",
      league: "CBLOL",
      finalRank: 1,
      wins: 12,
      losses: 2,
      wonLeague: true,
      wonIntl: false,
      qualifiedIntl: true,
      cashDeltaK: 420,
      reputationEnd: 78,
      totalTitles: 1,
      totalIntlTitles: 0,
      totalPlayoffs: 1,
      resolvedSquadEventsCount: 3,
      pressMemoryCount: 6,
      roster: [
        { id: "p1", ign: "TitaN", role: "adc", overall: 86, mvps: 4 },
        { id: "p2", ign: "dyNquedo", role: "mid", overall: 82, mvps: 2 },
      ],
      enabled: true,
    });

    expect(updated.seasonRecaps.length).toBe(1);
    const recap = updated.seasonRecaps[0];
    expect(recap.grade).toBe("S");
    expect(recap.mostImpactfulDecision?.id).toBe("dec_2");
    expect(updated.latestUnreadRecapId).toBe(recap.id);

    // Conquistas desbloqueadas
    expect(updated.achievements.find((a) => a.id === "ach_first_title")?.unlocked).toBe(true);
    expect(updated.achievements.find((a) => a.id === "ach_world_stage")?.unlocked).toBe(true);
    expect(updated.achievements.find((a) => a.id === "ach_locker_master")?.unlocked).toBe(true);
    expect(updated.achievements.find((a) => a.id === "ach_press_master")?.unlocked).toBe(true);

    // Meta de longo prazo concluída (título regional + reputação 75)
    expect(updated.longTermGoals.find((g) => g.id === "ltg_title_1")?.status).toBe("completed");
    expect(updated.longTermGoals.find((g) => g.id === "ltg_rep_75")?.status).toBe("completed");

    // Hall da Fama de jogadores e manager
    expect(updated.playerHallOfFame.some((p) => p.ign === "TitaN")).toBe(true);
    expect(updated.managerHallOfFameScore).toBeGreaterThan(legacy.managerHallOfFameScore);
  });

  it("startNextCareerSplit gera resumo automático e dismissLatestSeasonRecap limpa pendência", () => {
    const base = createNewManagerCareer({
      managerName: "Legacy Coach",
      managerCountry: "BR",
      managerAge: 32,
      managerStyle: "tactical",
      mode: "existing",
      existingTeamName: "paiN Gaming",
      existingLeague: "CBLOL",
    });
    const nextSplit = startNextCareerSplit(base);
    expect(nextSplit.legacyState?.seasonRecaps.length).toBe(1);
    expect(nextSplit.legacyState?.latestUnreadRecapId).toBeTruthy();

    const dismissed = dismissLatestSeasonRecap(nextSplit);
    expect(dismissed.legacyState?.latestUnreadRecapId).toBeNull();
  });

  it("saves antigos sem legacyState migram derivando títulos e reputação existentes", () => {
    const base = createNewManagerCareer({
      managerName: "Old Save",
      managerCountry: "BR",
      managerAge: 35,
      managerStyle: "tycoon",
      mode: "existing",
      existingTeamName: "paiN Gaming",
      existingLeague: "CBLOL",
    });
    const legacySave = {
      ...base,
      manager: { ...base.manager, titlesWon: 2, playoffsReached: 3, reputation: 86 },
    } as Partial<ManagerCareerState>;
    delete legacySave.legacyState;

    const migrated = migrateGameplayCareerSave(legacySave as ManagerCareerState);
    expect(migrated.legacyState?.longTermGoals.find((g) => g.id === "ltg_title_1")?.status).toBe("completed");
    expect(migrated.legacyState?.achievements.find((a) => a.id === "ach_rep_85")?.unlocked).toBe(true);
  });
});
