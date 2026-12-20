import { describe, expect, it } from "vitest";
import {
  advanceCareerRound,
  createNewManagerCareer,
  getCareerDifficultyContext,
  getUserSponsorIncomePerRoundK,
  migrateGameplayCareerSave,
  type ManagerCareerState,
} from "@/lib/lol/manager-career";
import {
  ALL_DIFFICULTIES,
  DIFFICULTY_PRESETS,
  type CareerGameMode,
  type DifficultyLevel,
} from "@/lib/lol/gameplay";

function createCareerWith(
  difficulty: DifficultyLevel,
  gameMode: CareerGameMode = "standard",
): ManagerCareerState {
  return createNewManagerCareer({
    managerName: "Diff Tester",
    managerCountry: "BR",
    managerAge: 28,
    managerStyle: "tactical",
    mode: "existing",
    existingTeamName: "paiN Gaming",
    existingLeague: "CBLOL",
    difficulty,
    gameMode,
  });
}

describe("Melhoria #4: Níveis de dificuldade e modos de jogo (Padrão / Sandbox / Hardcore)", () => {
  it("cada nível de dificuldade altera números reais medidos (caixa, rivais, receita e pressão da diretoria)", () => {
    const careers = ALL_DIFFICULTIES.map((d) => ({
      level: d,
      state: createCareerWith(d, "standard"),
    }));

    const [easy, normal, hard, legendary] = careers;

    // 1. Caixa inicial decresce estritamente do Fácil ao Lendário (e não é mais 999999999)
    expect(easy.state.cashK).toBeGreaterThan(normal.state.cashK);
    expect(normal.state.cashK).toBeGreaterThan(hard.state.cashK);
    expect(hard.state.cashK).toBeGreaterThan(legendary.state.cashK);
    expect(normal.state.cashK).toBeLessThan(10000);

    // 2. Orçamento médio dos clubes rivais cresce estritamente do Fácil ao Lendário
    const avgRivalBudget = (s: ManagerCareerState) => {
      const rivals = s.teams.filter((t) => !t.isUserTeam);
      return rivals.reduce((sum, t) => sum + t.aiBudgetK, 0) / rivals.length;
    };
    expect(avgRivalBudget(easy.state)).toBeLessThan(avgRivalBudget(normal.state));
    expect(avgRivalBudget(normal.state)).toBeLessThan(avgRivalBudget(hard.state));
    expect(avgRivalBudget(hard.state)).toBeLessThan(avgRivalBudget(legendary.state));

    // 3. Receita por rodada decresce do Fácil ao Lendário
    expect(getUserSponsorIncomePerRoundK(easy.state)).toBeGreaterThan(
      getUserSponsorIncomePerRoundK(normal.state),
    );
    expect(getUserSponsorIncomePerRoundK(normal.state)).toBeGreaterThan(
      getUserSponsorIncomePerRoundK(legendary.state),
    );

    // 4. Pressão da diretoria após a mesma sequência de 4 derrotas sobe mais rápido no Lendário que no Fácil
    const simulate4Losses = (initial: ManagerCareerState) => {
      let s = initial;
      let losses = 0;
      for (let i = 0; i < 10 && losses < 4; i++) {
        const ls = s.leagues[s.userLeague];
        const m = ls.regularMatches.find(
          (x) =>
            x.round === ls.currentRound &&
            !x.winnerId &&
            (x.teamAId === s.userTeamId || x.teamBId === s.userTeamId),
        );
        if (!m || !m.teamAId || !m.teamBId) {
          s = advanceCareerRound(s);
          continue;
        }
        const oppId = m.teamAId === s.userTeamId ? m.teamBId : m.teamAId;
        s = advanceCareerRound(s, {
          matchId: m.id,
          winnerId: oppId,
          scoreA: oppId === m.teamAId ? 1 : 0,
          scoreB: oppId === m.teamBId ? 1 : 0,
        });
        losses++;
      }
      return s.boardState!.pressure;
    };

    const pEasy = simulate4Losses(easy.state);
    const pHard = simulate4Losses(hard.state);
    const pLegendary = simulate4Losses(legendary.state);
    expect(pLegendary).toBeGreaterThan(pEasy);
    expect(pHard).toBeGreaterThan(pEasy);
    expect(DIFFICULTY_PRESETS.legendary.aiMarketAggression).toBeGreaterThan(
      DIFFICULTY_PRESETS.easy.aiMarketAggression,
    );
  });

  it("modo Sandbox protege contra demissão e libera caixa alto; modo Hardcore aperta caixa e bloqueia reinício suave", () => {
    let sandbox = createCareerWith("legendary", "sandbox");
    const hardcore = createCareerWith("normal", "hardcore");
    const standard = createCareerWith("normal", "standard");

    expect(sandbox.cashK).toBe(50000);
    expect(hardcore.cashK).toBeLessThan(standard.cashK);
    expect(getCareerDifficultyContext(hardcore).modeMeta.allowSoftRestart).toBe(false);
    expect(getCareerDifficultyContext(sandbox).boardPressureEnabled).toBe(false);

    // Mesmo perdendo tudo no Sandbox, nunca demite
    for (let i = 0; i < 12; i++) {
      const ls = sandbox.leagues[sandbox.userLeague];
      if (ls.stage !== "regular") break;
      const m = ls.regularMatches.find(
        (x) =>
          x.round === ls.currentRound &&
          !x.winnerId &&
          (x.teamAId === sandbox.userTeamId || x.teamBId === sandbox.userTeamId),
      );
      if (!m || !m.teamAId || !m.teamBId) {
        sandbox = advanceCareerRound(sandbox);
        continue;
      }
      const oppId = m.teamAId === sandbox.userTeamId ? m.teamBId : m.teamAId;
      sandbox = { ...sandbox, fanApproval: 15 };
      sandbox = advanceCareerRound(sandbox, {
        matchId: m.id,
        winnerId: oppId,
        scoreA: oppId === m.teamAId ? 1 : 0,
        scoreB: oppId === m.teamBId ? 1 : 0,
      });
    }
    expect(sandbox.boardState?.fired).toBe(false);
  });

  it("saves antigos sem difficulty/gameMode migram para normal/standard preservando o caixa atual", () => {
    const base = createCareerWith("normal", "standard");
    const legacy = { ...base, cashK: 4321 } as Partial<ManagerCareerState>;
    delete legacy.difficulty;
    delete legacy.gameMode;
    const migrated = migrateGameplayCareerSave(legacy as ManagerCareerState);
    expect(migrated.difficulty).toBe("normal");
    expect(migrated.gameMode).toBe("standard");
    expect(migrated.cashK).toBe(4321);
  });
});
