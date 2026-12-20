import { describe, expect, it } from "vitest";
import {
  acceptClubJobOffer,
  advanceCareerRound,
  createNewManagerCareer,
  migrateGameplayCareerSave,
  setCareerFeatureFlag,
  type ManagerCareerState,
} from "@/lib/lol/manager-career";
import {
  BOARD_THRESHOLDS,
  createInitialBoardState,
  evaluateRoundBoardPressure,
  generateClubJobOffers,
  type JobOfferCandidateTeam,
} from "@/lib/lol/gameplay";

function makeBaseCareer(): ManagerCareerState {
  return createNewManagerCareer({
    managerName: "Tester",
    managerCountry: "BR",
    managerAge: 28,
    managerStyle: "tactical",
    mode: "existing",
    existingTeamName: "paiN Gaming",
    existingLeague: "CBLOL",
  });
}

describe("Melhoria #1: Pressão da diretoria, ultimato, demissão e propostas de clubes", () => {
  it("campanha muito ruim percorre aviso -> ultimato -> demissão e gera propostas de outros clubes", () => {
    let state = makeBaseCareer();
    const statusesSeen = new Set<string>();
    let sawWarning = false;
    let sawUltimatum = false;

    // Força derrotas consecutivas da equipe do usuário
    for (let i = 0; i < 16; i++) {
      const league = state.leagues[state.userLeague];
      if (league.stage !== "regular") break;
      const userMatch = league.regularMatches.find(
        (m) =>
          m.round === league.currentRound &&
          !m.winnerId &&
          (m.teamAId === state.userTeamId || m.teamBId === state.userTeamId),
      );
      if (!userMatch || !userMatch.teamAId || !userMatch.teamBId) {
        state = advanceCareerRound(state);
        continue;
      }
      const oppId =
        userMatch.teamAId === state.userTeamId ? userMatch.teamBId : userMatch.teamAId;
      const scoreA = oppId === userMatch.teamAId ? 1 : 0;
      const scoreB = oppId === userMatch.teamBId ? 1 : 0;

      // Simula também desgaste de caixa/torcida
      state = { ...state, fanApproval: Math.max(20, state.fanApproval - 4) };
      state = advanceCareerRound(state, {
        matchId: userMatch.id,
        winnerId: oppId,
        scoreA,
        scoreB,
      });

      const bs = state.boardState!;
      statusesSeen.add(bs.status);
      if (bs.status === "warning") sawWarning = true;
      if (bs.status === "ultimatum") sawUltimatum = true;
      if (bs.fired) break;
    }

    expect(sawWarning).toBe(true);
    expect(sawUltimatum).toBe(true);
    expect(state.boardState?.fired).toBe(true);
    expect(state.boardState?.status).toBe("fired");
    expect(state.boardState?.firedReason).toBeTruthy();
    expect(state.boardState?.jobOffers.length).toBeGreaterThanOrEqual(2);

    // Aceitar uma oferta muda de clube preservando o histórico do manager
    const offer = state.boardState!.jobOffers[0];
    const oldTeamId = state.userTeamId;
    const afterAccept = acceptClubJobOffer(state, offer.id);
    expect(afterAccept.userTeamId).toBe(offer.teamId);
    expect(afterAccept.userTeamId).not.toBe(oldTeamId);
    expect(afterAccept.boardState?.fired).toBe(false);
    expect(afterAccept.manager.matchesCoached).toBe(state.manager.matchesCoached);
  });

  it("ofertas de clubes escalam de acordo com a reputação do manager", () => {
    const candidates: JobOfferCandidateTeam[] = [
      { id: "t_low1", name: "Rebuilders A", tag: "RBA", league: "CBLOL", ovr: 65, leaguePrestige: 70, baseCashK: 1200 },
      { id: "t_low2", name: "Rebuilders B", tag: "RBB", league: "LCP", ovr: 67, leaguePrestige: 68, baseCashK: 1300 },
      { id: "t_mid1", name: "Playoff Squad", tag: "PLF", league: "LCS", ovr: 76, leaguePrestige: 80, baseCashK: 2100 },
      { id: "t_mid2", name: "Euro Contender", tag: "EUC", league: "LEC", ovr: 79, leaguePrestige: 83, baseCashK: 2200 },
      { id: "t_top1", name: "Seoul Giants", tag: "SGT", league: "LCK", ovr: 90, leaguePrestige: 96, baseCashK: 2600 },
      { id: "t_top2", name: "Shanghai Titans", tag: "SHT", league: "LPL", ovr: 91, leaguePrestige: 94, baseCashK: 2800 },
    ];

    const lowRepOffers = generateClubJobOffers({
      candidates,
      currentTeamId: "current",
      managerReputation: 32,
      wasFired: true,
      seedKey: "rep-check",
    });
    const highRepOffers = generateClubJobOffers({
      candidates,
      currentTeamId: "current",
      managerReputation: 88,
      wasFired: false,
      seedKey: "rep-check",
    });

    const avgLow = lowRepOffers.reduce((s, o) => s + o.teamOvr, 0) / lowRepOffers.length;
    const avgHigh = highRepOffers.reduce((s, o) => s + o.teamOvr, 0) / highRepOffers.length;
    expect(avgHigh).toBeGreaterThan(avgLow + 8);
  });

  it("desligar a chave boardPressure impede escalonamento de pressão e demissão", () => {
    let state = makeBaseCareer();
    state = setCareerFeatureFlag(state, "boardPressure", false);

    let board = createInitialBoardState({
      teamOvr: 78,
      leagueSize: 10,
      leagueName: "CBLOL",
      leaguePrestige: 71,
      managerStyle: "tactical",
      splitStartCashK: 1650,
      youthStartersCount: 1,
      seedKey: "disabled-test",
    });

    for (let i = 1; i <= 10; i++) {
      const res = evaluateRoundBoardPressure({
        board,
        step: i,
        splitLabel: "2026 Split 1",
        wonMatch: false,
        currentRank: 10,
        leagueSize: 10,
        cashK: -500,
        fanApproval: 15,
        youthStartersCount: 0,
        enabled: false,
      });
      board = res.board;
    }

    expect(board.fired).toBe(false);
    expect(board.pressure).toBeLessThan(BOARD_THRESHOLDS.warning);
    expect(state.featureFlags?.boardPressure).toBe(false);
  });

  it("saves antigos sem boardState nem featureFlags migram sem erro", () => {
    const state = makeBaseCareer();
    const legacySave = { ...state } as Partial<ManagerCareerState>;
    delete legacySave.boardState;
    delete legacySave.featureFlags;

    const migrated = migrateGameplayCareerSave(legacySave as ManagerCareerState);
    expect(migrated.featureFlags?.boardPressure).toBe(true);
    expect(migrated.boardState?.objectives.length).toBe(3);
    expect(migrated.boardState?.fired).toBe(false);
  });
});
