import { describe, expect, it } from "vitest";
import {
  advanceCareerRound,
  answerCareerPressQuestion,
  createNewManagerCareer,
  migrateGameplayCareerSave,
  setCareerFeatureFlag,
  type ManagerCareerState,
} from "@/lib/lol/manager-career";
import {
  computePressChoiceEffects,
  generateInteractivePressSession,
  resolvePressQuestionAnswer,
} from "@/lib/lol/gameplay";

function makeCareerWithPress(): ManagerCareerState {
  let state = createNewManagerCareer({
    managerName: "Coach Press",
    managerCountry: "BR",
    managerAge: 29,
    managerStyle: "tactical",
    mode: "existing",
    existingTeamName: "paiN Gaming",
    existingLeague: "CBLOL",
  });
  // Avança até o usuário jogar 1 partida
  for (let i = 0; i < 4; i++) {
    state = advanceCareerRound(state);
    if (state.pendingPressSession) break;
  }
  return state;
}

describe("Melhoria #2: Coletiva interativa com escolhas e memória da imprensa", () => {
  it("duas respostas diferentes à mesma pergunta produzem estados diferentes de moral, torcida e diretoria", () => {
    const base = makeCareerWithPress();
    expect(base.pendingPressSession).toBeTruthy();
    const session = base.pendingPressSession!;
    const q1 = session.questions[0];
    const humbleOpt = q1.options.find((o) => o.tone === "humble")!;
    const provokeOpt = q1.options.find((o) => o.tone === "provoke_rival")!;
    const blameOpt = q1.options.find((o) => o.tone === "blame_meta")!;

    const afterHumble = answerCareerPressQuestion(base, q1.id, humbleOpt.id);
    const afterProvoke = answerCareerPressQuestion(base, q1.id, provokeOpt.id);
    const afterBlame = answerCareerPressQuestion(base, q1.id, blameOpt.id);

    // Verifica divergência real em múltiplos indicadores
    const moraleOf = (s: ManagerCareerState) =>
      s.players
        .filter((p) => p.teamId === s.userTeamId)
        .reduce((sum, p) => sum + p.morale, 0);

    expect(afterProvoke.rivalryHeatByTeam?.[session.opponentTag]).not.toBe(
      afterHumble.rivalryHeatByTeam?.[session.opponentTag],
    );
    expect(afterBlame.fanApproval).not.toBe(afterHumble.fanApproval);
    expect(afterBlame.boardState?.pressure).not.toBe(afterHumble.boardState?.pressure);
    expect(moraleOf(afterProvoke) !== moraleOf(afterBlame) || afterProvoke.fanApproval !== afterBlame.fanApproval).toBe(true);
  });

  it("estilo do manager (MANAGER_STYLES) e personalidade alteram os efeitos do mesmo tom", () => {
    const tacticalProtect = computePressChoiceEffects({
      tone: "protect_player",
      wonMatch: false,
      managerStyle: "tactical",
      dominantPersonality: "veteran",
      isMemoryCallback: false,
    });
    const lockerProtect = computePressChoiceEffects({
      tone: "protect_player",
      wonMatch: false,
      managerStyle: "locker_room",
      dominantPersonality: "loyal",
      isMemoryCallback: false,
    });

    expect(lockerProtect.moraleDelta).toBeGreaterThan(tacticalProtect.moraleDelta);
  });

  it("escolha na coletiva #1 é gravada na memória e citada explicitamente em coletiva posterior", () => {
    const s1 = generateInteractivePressSession({
      step: 2,
      splitLabel: "2026 Split 1",
      matchId: "m1",
      teamName: "paiN Gaming",
      opponentName: "LOUD",
      opponentTag: "LLL",
      wonMatch: true,
      scoreLine: "1–0",
      featuredPlayerIgn: "dyNquedo",
      managerStyle: "tactical",
      dominantPersonality: "competitor",
      pressMemory: [],
      seedKey: "press-mem-1",
    });

    const q1 = s1.questions[0];
    const provoke = q1.options.find((o) => o.tone === "provoke_rival")!;
    const answered = resolvePressQuestionAnswer(s1, q1.id, provoke.id)!;
    expect(answered.memoryEntry.quote).toBe(provoke.quote);

    const s2 = generateInteractivePressSession({
      step: 9,
      splitLabel: "2026 Split 2",
      matchId: "m2",
      teamName: "paiN Gaming",
      opponentName: "LOUD",
      opponentTag: "LLL",
      wonMatch: false,
      scoreLine: "0–1",
      featuredPlayerIgn: "dyNquedo",
      managerStyle: "tactical",
      dominantPersonality: "competitor",
      pressMemory: [answered.memoryEntry],
      seedKey: "press-mem-2",
    });

    const callbackQ = s2.questions.find((q) => Boolean(q.citedMemory));
    expect(callbackQ).toBeTruthy();
    expect(callbackQ!.citedMemory?.id).toBe(answered.memoryEntry.id);
    expect(callbackQ!.question).toContain(answered.memoryEntry.quote);
    expect(callbackQ!.question).toContain("2026 Split 1");
  });

  it("desligar interactivePress não gera coletiva pendente e saves antigos migram sem erro", () => {
    let state = createNewManagerCareer({
      managerName: "Silent Coach",
      managerCountry: "BR",
      managerAge: 30,
      managerStyle: "scout",
      mode: "existing",
      existingTeamName: "paiN Gaming",
      existingLeague: "CBLOL",
    });
    state = setCareerFeatureFlag(state, "interactivePress", false);
    state = advanceCareerRound(state);
    expect(state.pendingPressSession).toBeNull();

    const legacy = { ...state } as Partial<ManagerCareerState>;
    delete legacy.pressMemory;
    delete legacy.rivalryHeatByTeam;
    delete legacy.pendingPressSession;
    const migrated = migrateGameplayCareerSave(legacy as ManagerCareerState);
    expect(migrated.pressMemory).toEqual([]);
    expect(migrated.rivalryHeatByTeam).toEqual({});
  });
});
