import { describe, expect, it } from "vitest";
import {
  advanceNegotiation,
  computeDiminishingSalaryScore,
  computeScoutReport,
  evaluateContractPromises,
  evaluateSellRound,
  MAX_SALARY_FINANCE_SCORE,
  MAX_SALARY_OVERPAY_BONUS,
  migrateManagerCareerSave,
  migrateSimulatorChampionshipSave,
  negotiateAiTransfer,
  resolveCompetingOffers,
  startNegotiation,
  submitOffer,
  toNegotiationClubFromSim,
  toNegotiationPlayerFromSim,
  type NegotiationClub,
  type NegotiationPlayer,
  type WindowContext,
} from "../../src/lib/lol/negotiation-engine";
import {
  completeCareerNegotiation,
  counterIncomingOffer,
  createNewManagerCareer,
  getUserWageBudgetPerRoundK,
  reallocateCareerBudget,
  startCareerNegotiation,
  type ManagerCareerState,
} from "../../src/lib/lol/manager-career";
import { evaluateBuyNegotiationRound } from "../../src/lib/lol/negotiations";
import type { Championship, Player, Team } from "../../src/lib/lol/types";

function makePlayer(overrides: Partial<NegotiationPlayer> = {}): NegotiationPlayer {
  return {
    id: "p_star",
    ign: "FakerSim",
    role: "mid",
    country: "BR",
    age: 23,
    ovr: 88,
    potential: 91,
    clutch: 90,
    mentality: 86,
    isSub: false,
    contractSplits: 2,
    currentSalaryK: 360,
    morale: 82,
    ...overrides,
  };
}

function makeClub(overrides: Partial<NegotiationClub> = {}): NegotiationClub {
  return {
    id: "club_buyer",
    name: "Alpha Esports",
    tag: "ALP",
    region: "CBLOL",
    leaguePrestige: 82,
    strength: 84,
    avgStarterOvr: 82,
    culture: 74,
    synergy: 24,
    titles: 2,
    isSerieB: false,
    transferBudgetK: 15000,
    wageBudgetCapK: 6000,
    currentPayrollK: 1200,
    currentImports: 0,
    importCap: 2,
    currentRoleStarterOvr: 77,
    currentRoleStarterIsImport: false,
    depthInTargetRole: 2,
    scoutRating: 85,
    managerReputation: 75,
    ...overrides,
  };
}

function makeWindow(overrides: Partial<WindowContext> = {}): WindowContext {
  return {
    phase: "offseason",
    deadlineUrgency: 0.2,
    currentStep: 5,
    splitLabel: "2026 Split 1",
    strictMode: true,
    ...overrides,
  };
}

describe("Motor Unificado de Negociações (EA SPORTS FC 26 → LoL)", () => {
  // -------------------------------------------------------------------------
  // CRITÉRIO 1: Oferta 3× o valor de mercado por jogador intransferível é recusada com motivo
  // -------------------------------------------------------------------------
  it("1. recusa oferta de 3x o valor de mercado por jogador intransferível e explica o motivo", () => {
    const player = makePlayer({ untransferable: true, releaseClauseK: undefined });
    const buyer = makeClub({ transferBudgetK: 50000 });
    const seller = makeClub({ id: "club_seller", name: "Titan Gaming", tag: "TTN" });

    const session = startNegotiation({
      mode: "simulator",
      seed: "untransferable-test",
      player,
      buyer,
      seller,
      window: makeWindow(),
      isImportForBuyer: false,
    });

    const threeTimesFee = Math.max(3000, session.fairMarketValueK * 3);
    const { session: after, evaluation } = submitOffer(session, {
      stage: "club",
      isImportForBuyer: false,
      clubOffer: {
        dealType: "permanent",
        feeK: threeTimesFee,
        sellOnPct: 20,
        clubTitleBonusK: 500,
      },
    });

    expect(evaluation.decision).toBe("reject");
    expect(evaluation.hardBlocked).toBe(true);
    expect(after.stage).toBe("failed");
    expect(evaluation.primaryReason.toLowerCase()).toContain("intransfer");
    expect(evaluation.reasons.some((r) => r.isHardBlocker)).toBe(true);
  });

  // -------------------------------------------------------------------------
  // CRITÉRIO 2: Estrela OVR alto rejeita papel de rotação qualquer que seja o salário, mesmo com clubes de acordo
  // -------------------------------------------------------------------------
  it("2. estrela de OVR alto rejeita papel de rotação mesmo após acordo entre clubes e com 5x salário", () => {
    const star = makePlayer({ ovr: 90, potential: 92 });
    const buyer = makeClub({ transferBudgetK: 40000, wageBudgetCapK: 20000 });
    const seller = makeClub({ id: "club_seller", name: "Origin Club", tag: "ORG" });

    const session = startNegotiation({
      mode: "simulator",
      seed: "star-rotation-test",
      player: star,
      buyer,
      seller,
      window: makeWindow(),
      isImportForBuyer: false,
    });

    // Passo 1: fecha acordo com o clube vendedor
    const clubStep = submitOffer(session, {
      stage: "club",
      isImportForBuyer: false,
      clubOffer: {
        dealType: "permanent",
        feeK: Math.round(session.askingPriceK * 1.2),
        sellOnPct: 0,
        clubTitleBonusK: 0,
      },
    });
    expect(clubStep.evaluation.decision).toBe("accept");
    expect(clubStep.session.stage).toBe("player");

    // Passo 2: oferece 5x o salário justo, mas com papel "rotation"
    const playerStep = submitOffer(clubStep.session, {
      stage: "player",
      isImportForBuyer: false,
      playerOffer: {
        salaryK: session.fairSalaryK * 5,
        signingBonusK: 1000,
        splits: 2,
        promisedRole: "rotation",
        projectPitch: "worlds_title",
        starterGuarantee: false,
        titleBonusK: 400,
        agentFeePct: 12,
        releaseClauseTier: "low",
      },
    });

    expect(playerStep.evaluation.decision).not.toBe("accept");
    expect(playerStep.evaluation.hardBlocked).toBe(true);
    expect(playerStep.evaluation.primaryReason.toLowerCase()).toContain("rotação");
  });

  // -------------------------------------------------------------------------
  // CRITÉRIO 3: Retorno decrescente com teto acima do salário justo
  // -------------------------------------------------------------------------
  it("3. aplica retorno decrescente com teto estrito acima do salário justo", () => {
    const atFair = computeDiminishingSalaryScore(1.0);
    const at120 = computeDiminishingSalaryScore(1.2);
    const at200 = computeDiminishingSalaryScore(2.0);
    const at500 = computeDiminishingSalaryScore(5.0);
    const at1000 = computeDiminishingSalaryScore(10.0);

    // Ganho entre 1.0x e 1.2x (+0.2x) é maior que o ganho marginal entre 2.0x e 5.0x (+3.0x)!
    const gainFairTo120 = at120.rawScore - atFair.rawScore;
    const gain200To500 = at500.rawScore - at200.rawScore;
    expect(gainFairTo120).toBeGreaterThan(gain200To500);

    // Teto absoluto respeitado mesmo em 10x o salário justo
    expect(at500.overpayBonus).toBeLessThanOrEqual(MAX_SALARY_OVERPAY_BONUS);
    expect(at1000.rawScore).toBeLessThanOrEqual(MAX_SALARY_FINANCE_SCORE);
    expect(at1000.rawScore - at500.rawScore).toBeLessThanOrEqual(1);
  });

  // -------------------------------------------------------------------------
  // CRITÉRIO 4: Rodadas, paciência, walkout e cooldown por alvo
  // -------------------------------------------------------------------------
  it("4. reduz paciência em contrapropostas, encerra por limite de rodadas/insulto e impõe cooldown", () => {
    const player = makePlayer({ ovr: 82 });
    const buyer = makeClub();
    const seller = makeClub({ id: "seller_1", name: "Seller Club", tag: "SEL" });

    // A) Oferta insultuosa derruba paciência severamente e fecha em 1–2 rodadas com cooldown
    let s = startNegotiation({
      mode: "simulator",
      seed: "patience-test",
      player,
      buyer,
      seller,
      window: makeWindow({ currentStep: 10, deadlineUrgency: 0.9 }), // Deadline Day: maxRounds = 2
      isImportForBuyer: false,
    });
    expect(s.maxRoundsPerStage).toBe(2);
    expect(s.patience.club).toBe(85);

    const r1 = submitOffer(s, {
      stage: "club",
      isImportForBuyer: false,
      clubOffer: {
        dealType: "permanent",
        feeK: Math.round(s.askingPriceK * 0.6),
        sellOnPct: 0,
        clubTitleBonusK: 0,
      },
    });
    expect(r1.session.patience.club).toBeLessThan(s.patience.club);

    const r2 = submitOffer(r1.session, {
      stage: "club",
      isImportForBuyer: false,
      clubOffer: {
        dealType: "permanent",
        feeK: Math.round(s.askingPriceK * 0.62),
        sellOnPct: 0,
        clubTitleBonusK: 0,
      },
    });
    expect(r2.evaluation.decision).toBe("walkout");
    expect(r2.session.stage).toBe("failed");
    expect(r2.session.cooldownUntilStep).toBe(13);

    // B) Tentar reabordar durante o cooldown é bloqueado com motivo explícito
    const retrySession = startNegotiation({
      mode: "simulator",
      seed: "patience-retry",
      player: { ...player, cooldownUntilStep: r2.session.cooldownUntilStep },
      buyer,
      seller,
      window: makeWindow({ currentStep: 11 }),
      isImportForBuyer: false,
    });
    const retryRes = submitOffer(retrySession, {
      stage: "club",
      isImportForBuyer: false,
      clubOffer: {
        dealType: "permanent",
        feeK: retrySession.askingPriceK,
        sellOnPct: 0,
        clubTitleBonusK: 0,
      },
    });
    expect(retryRes.evaluation.hardBlocked).toBe(true);
    expect(retryRes.evaluation.headline).toContain("Cooldown");
  });

  // -------------------------------------------------------------------------
  // CRITÉRIO 5: Determinismo por semente (mesma semente -> mesmo resultado exato)
  // -------------------------------------------------------------------------
  it("5. produz resultados idênticos para a mesma semente em todas as etapas", () => {
    const runFull = (seed: string) => {
      const player = makePlayer({ ovr: 84 });
      const buyer = makeClub();
      const seller = makeClub({ id: "sel", name: "Rival Org", tag: "RVL" });
      const s0 = startNegotiation({
        mode: "simulator",
        seed,
        player,
        buyer,
        seller,
        window: makeWindow(),
        isImportForBuyer: false,
      });
      const r1 = submitOffer(s0, {
        stage: "club",
        isImportForBuyer: false,
        clubOffer: {
          dealType: "permanent",
          feeK: Math.round(s0.askingPriceK * 0.82),
          sellOnPct: 10,
          clubTitleBonusK: 0,
        },
      });
      const r2 = advanceNegotiation(r1.session, {
        type: "accept_counter",
        isImportForBuyer: false,
      });
      return {
        asking: s0.askingPriceK,
        scout: s0.scoutReport,
        eval1: r1.evaluation,
        eval2: r2.evaluation,
        finalRngState: r2.session.rngState,
      };
    };

    const runA = runFull("deterministic-seed-42");
    const runB = runFull("deterministic-seed-42");
    expect(runA).toEqual(runB);
  });

  // -------------------------------------------------------------------------
  // CRITÉRIO 6: Cláusula de rescisão (regra FC 26: pagar obriga venda, mas jogador ainda decide)
  // -------------------------------------------------------------------------
  it("6. cláusula de rescisão obriga clube vendedor a liberar mesmo sendo intransferível, mas jogador ainda pode recusar", () => {
    const player = makePlayer({
      ovr: 88,
      untransferable: true,
      releaseClauseK: 2400,
    });
    const buyer = makeClub({ transferBudgetK: 10000, isSerieB: true });
    const seller = makeClub({ id: "sel_rc", name: "Giant Org", tag: "GNT" });

    const session = startNegotiation({
      mode: "simulator",
      seed: "release-clause-fc26",
      player,
      buyer,
      seller,
      window: makeWindow(),
      isImportForBuyer: false,
    });

    // Pagar a cláusula obriga o clube a liberar (pula mesa do clube!)
    const clubRes = advanceNegotiation(session, {
      type: "pay_release_clause",
      isImportForBuyer: false,
    });
    expect(clubRes.evaluation?.decision).toBe("accept");
    expect(clubRes.evaluation?.releaseClauseTriggered).toBe(true);
    expect(clubRes.session.stage).toBe("player");

    // Porém o jogador (OVR 88) ainda recusa jogar a Série B na mesa pessoal!
    const playerRes = submitOffer(clubRes.session, {
      stage: "player",
      isImportForBuyer: false,
      playerOffer: {
        salaryK: session.fairSalaryK * 2,
        signingBonusK: 200,
        splits: 2,
        promisedRole: "crucial",
        projectPitch: "high_investment",
        starterGuarantee: true,
        titleBonusK: 0,
        agentFeePct: 10,
        releaseClauseTier: "low",
      },
    });
    expect(playerRes.evaluation.decision).not.toBe("accept");
    expect(playerRes.evaluation.hardBlocked).toBe(true);
  });

  // -------------------------------------------------------------------------
  // CRITÉRIO 7: Nenhuma contratação da IA viola regra que o usuário também enfrenta
  // -------------------------------------------------------------------------
  it("7. bloqueia a IA pelas exatas mesmas regras do usuário (intransferível, imports, folha, meio de split e Série B)", () => {
    const seller = makeClub({ id: "sel_ai", name: "Seller AI", tag: "SAI", depthInTargetRole: 1 });

    // a) Intransferível
    const dealUntransferable = negotiateAiTransfer({
      mode: "simulator",
      seed: "ai-untransferable",
      player: makePlayer({ untransferable: true, releaseClauseK: undefined }),
      buyer: makeClub({ isAi: true, transferBudgetK: 50000 }),
      seller,
      window: makeWindow(),
      isImportForBuyer: false,
    });
    expect(dealUntransferable.accepted).toBe(false);

    // b) Limite de imports estourado
    const dealImportCap = negotiateAiTransfer({
      mode: "simulator",
      seed: "ai-import-cap",
      player: makePlayer({ contractSplits: 0, country: "KR" }),
      buyer: makeClub({ isAi: true, currentImports: 2, importCap: 2, currentRoleStarterIsImport: false }),
      seller: null,
      window: makeWindow(),
      isImportForBuyer: true,
    });
    expect(dealImportCap.accepted).toBe(false);
    expect(dealImportCap.rejectionReason?.toLowerCase()).toContain("imports");

    // c) Folha salarial sem espaço (mesmo com caixa de transferências alto!)
    const dealWageCap = negotiateAiTransfer({
      mode: "simulator",
      seed: "ai-wage-cap",
      player: makePlayer({ contractSplits: 0, ovr: 84 }),
      buyer: makeClub({ isAi: true, transferBudgetK: 20000, wageBudgetCapK: 1300, currentPayrollK: 1290 }),
      seller: null,
      window: makeWindow(),
      isImportForBuyer: false,
    });
    expect(dealWageCap.accepted).toBe(false);

    // d) Escudo Série A (OVR 83+ na Série B)
    const dealSerieB = negotiateAiTransfer({
      mode: "simulator",
      seed: "ai-serie-b",
      player: makePlayer({ contractSplits: 0, ovr: 85 }),
      buyer: makeClub({ isAi: true, isSerieB: true, transferBudgetK: 5000 }),
      seller: null,
      window: makeWindow(),
      isImportForBuyer: false,
    });
    expect(dealSerieB.accepted).toBe(false);

    // e) Titular essencial no meio do split
    const dealMidSplit = negotiateAiTransfer({
      mode: "simulator",
      seed: "ai-mid-split",
      player: makePlayer({ ovr: 86, isSub: false, contractSplits: 2 }),
      buyer: makeClub({ isAi: true, transferBudgetK: 30000 }),
      seller,
      window: makeWindow({ phase: "mid_split" }),
      isImportForBuyer: false,
    });
    expect(dealMidSplit.accepted).toBe(false);
  });

  // -------------------------------------------------------------------------
  // CRITÉRIO 8: Modo Simulador e Modo Carreira usam o mesmo núcleo (+ concorrência, olheiro, promessas, contraproposta)
  // -------------------------------------------------------------------------
  it("8. compartilha o mesmo núcleo entre Simulador e Carreira, incluindo concorrência multi-clube, olheiro, promessas e orçamento de salários", () => {
    // A) Modo Carreira usa o núcleo unificado (startCareerNegotiation + completeCareerNegotiation + budget slider)
    const career = createNewManagerCareer({
      managerName: "CoachTeste",
      managerCountry: "BR",
      managerAge: 30,
      managerStyle: "scout",
      mode: "existing",
      existingLeague: "CBLOL",
    });

    const initialCap = getUserWageBudgetPerRoundK(career);
    const boosted = reallocateCareerBudget(career, 20);
    expect(getUserWageBudgetPerRoundK(boosted)).toBe(initialCap + 20);
    expect(boosted.cashK).toBe(career.cashK - 200);

    const freeAgent = boosted.players.find((p) => !p.teamId && p.overall <= 79)!;
    const careerSession = startCareerNegotiation(boosted, freeAgent.id, "permanent", "career-core-seed");
    expect(careerSession.mode).toBe("career");
    expect(careerSession.stage).toBe("player"); // Free Agent pula mesa do clube!

    const signedRes = submitOffer(careerSession, {
      stage: "player",
      isImportForBuyer: false,
      playerOffer: {
        salaryK: Math.round(careerSession.fairSalaryK * 1.15),
        signingBonusK: careerSession.fairSalaryK * 2,
        splits: 3,
        promisedRole: careerSession.expectedRole,
        projectPitch: "local_dominance",
        starterGuarantee: true,
        titleBonusK: 30,
        agentFeePct: 10,
        releaseClauseTier: "standard",
      },
    });
    expect(signedRes.evaluation.decision).toBe("accept");

    const updatedCareer = completeCareerNegotiation(boosted, signedRes.session);
    const signedInCareer = updatedCareer.players.find((p) => p.id === freeAgent.id)!;
    expect(signedInCareer.teamId).toBe(updatedCareer.userTeamId);
    expect(signedInCareer.contractSplits).toBe(3);
    expect(updatedCareer.lockedPlayerIdsInWindow).toContain(freeAgent.id);

    // B) Contraproposta em proposta recebida no Modo Carreira
    const userStarter = updatedCareer.players.find((p) => p.teamId === updatedCareer.userTeamId && !p.sub)!;
    const rivalTeam = updatedCareer.teams.find((t) => t.id !== updatedCareer.userTeamId)!;
    const careerWithOffer: ManagerCareerState = {
      ...updatedCareer,
      incomingOffers: [
        {
          id: "inc_1",
          playerId: userStarter.id,
          playerIgn: userStarter.ign,
          playerRole: userStarter.role,
          playerOvr: userStarter.overall,
          fromTeamId: rivalTeam.id,
          fromTeamName: rivalTeam.name,
          fromTeamTag: rivalTeam.tag,
          fromLeague: rivalTeam.league,
          offeredFeeK: 200,
          offeredSalaryK: userStarter.salaryPerRoundK + 5,
          reason: "Teste",
          playerDesire: "open",
          createdAtStep: 1,
          expiresAtStep: 5,
        },
      ],
    };
    const counterRes = counterIncomingOffer(careerWithOffer, "inc_1", {
      askingPriceK: 230,
      sellOnPct: 10,
      performanceBonusK: 0,
      stance: "flexible",
    });
    expect(counterRes.result).not.toBeNull();
    expect(["accept", "counter"]).toContain(counterRes.result!.decision);

    // C) Modo Simulador usa o mesmo núcleo (evaluateBuyNegotiationRound delega ao motor único)
    const simPlayer: Player = {
      id: "sim_p1",
      ign: "SimStar",
      role: "mid",
      country: "BR",
      age: 22,
      attrs: { mechanics: 88, gameIq: 86, clutch: 89, mentality: 85, intlExperience: 82 },
    };
    const simEval = evaluateBuyNegotiationRound({
      player: simPlayer,
      ovr: 88,
      marketSalaryK: 300,
      baseBuyoutK: 0,
      isFree: true,
      originTeamName: "Agente Livre",
      buyerTeamName: "Sim Buyer",
      buyerStrength: 84,
      buyerTitles: 2,
      buyerIsSerieB: false,
      offer: {
        offeredBuyoutK: 0,
        sellOnPct: 0,
        clubTitleBonusK: 0,
        offeredSalaryK: 900, // 3x salário
        offeredSplits: 2,
        offeredSignOnBonusK: 300,
        promisedRole: "rotation", // bloqueio duro de papel!
        projectPitch: "worlds_title",
        starterGuaranteeClause: false,
        titleSalaryBonusClause: true,
        releaseClauseTier: "low",
      },
      round: 1,
      currentPatience: 100,
    });
    expect(simEval.decision).not.toBe("accept");

    // D) Concorrência multi-clube: jogador escolhe MELHOR PACOTE TOTAL, não apenas maior dinheiro!
    const target = makePlayer({ id: "fa_bid", ign: "TopFA", ovr: 86, contractSplits: 0, clutch: 90, age: 25 });
    const richWeakClub = makeClub({
      id: "rich_weak",
      name: "Money FC",
      tag: "MNY",
      strength: 70,
      avgStarterOvr: 70,
      titles: 0,
      leaguePrestige: 70,
      transferBudgetK: 20000,
    });
    const contenderClub = makeClub({
      id: "contender",
      name: "Champions Org",
      tag: "CHP",
      strength: 89,
      avgStarterOvr: 87,
      titles: 4,
      goldenRoadCount: 1,
      leaguePrestige: 94,
      transferBudgetK: 10000,
    });
    const comp = resolveCompetingOffers({
      mode: "simulator",
      seed: "bidding-war-1",
      player: target,
      seller: null,
      window: makeWindow(),
      bids: [
        {
          club: richWeakClub,
          isImportForBuyer: false,
          clubOffer: { dealType: "permanent", feeK: 0, sellOnPct: 0, clubTitleBonusK: 0 },
          playerOffer: {
            salaryK: 1200, // Muito mais dinheiro, mas projeto fraco + blefe de mundial
            signingBonusK: 300,
            splits: 2,
            promisedRole: "crucial",
            projectPitch: "worlds_title",
            starterGuarantee: true,
            titleBonusK: 0,
            agentFeePct: 10,
            releaseClauseTier: "standard",
          },
        },
        {
          club: contenderClub,
          isImportForBuyer: false,
          clubOffer: { dealType: "permanent", feeK: 0, sellOnPct: 0, clubTitleBonusK: 0 },
          playerOffer: {
            salaryK: 480, // Menor dinheiro, mas projeto campeão real + bônus por título
            signingBonusK: 100,
            splits: 2,
            promisedRole: "crucial",
            projectPitch: "worlds_title",
            starterGuarantee: true,
            titleBonusK: 200,
            agentFeePct: 10,
            releaseClauseTier: "standard",
          },
        },
      ],
    });
    expect(comp.winnerClubId).toBe("contender");

    // E) Olheiro: margem de erro diminui conforme qualidade do olheiro
    const weakScout = computeScoutReport({
      player: target,
      buyer: makeClub({ scoutRating: 0 }),
      askingPriceK: 1000,
      fairSalaryK: 300,
      seed: "scout-err",
    });
    const eliteScout = computeScoutReport({
      player: target,
      buyer: makeClub({ scoutRating: 93 }),
      askingPriceK: 1000,
      fairSalaryK: 300,
      seed: "scout-err",
    });
    expect(eliteScout.ovrMargin).toBeLessThan(weakScout.ovrMargin);
    expect(eliteScout.potentialMargin).toBeLessThan(weakScout.potentialMargin);

    // F) Promessas cobradas nos splits seguintes
    const promiseResults = evaluateContractPromises({
      players: [
        {
          id: "p_benched",
          ign: "BenchedStar",
          ovr: 86,
          isSub: true,
          morale: 70,
          activePromise: {
            promisedRole: "crucial",
            starterGuarantee: true,
            titleBonusK: 100,
            promisedAtSplit: "2026 Split 1",
            splitsRemaining: 2,
          },
        },
      ],
      teamWonTitle: false,
      teamHighestOvr: 86,
    });
    expect(promiseResults[0].status).toBe("breached");
    expect(promiseResults[0].moraleDelta).toBeLessThan(0);
    expect(promiseResults[0].triggersTransferRequest).toBe(true);
  });

  // -------------------------------------------------------------------------
  // CRITÉRIO 9: Saves antigos carregam sem erro (Simulador + Carreira) e preservam manualRoster e CS2
  // -------------------------------------------------------------------------
  it("9. migra saves antigos do Simulador e da Carreira sem erro, preservando manualRoster e isolamento de CS2", () => {
    // Save antigo do Simulador sem wageBudgetCapK, morale ou promisedRole
    const oldLolChamp: Championship = {
      id: "old_cblol",
      name: "CBLOL 2025",
      game: "lol",
      region: "CBLOL",
      teams: [
        {
          id: "t_manual",
          name: "Manual Empty",
          tag: "MAN",
          region: "CBLOL",
          manualRoster: true,
          roster: [],
        },
        {
          id: "t_legacy",
          name: "Legacy Org",
          tag: "LEG",
          region: "CBLOL",
          roster: [
            {
              id: "leg_mid",
              ign: "OldMid",
              role: "mid",
              country: "BR",
              attrs: { mechanics: 80, gameIq: 80, clutch: 80 },
            },
          ],
        },
      ],
      phases: [],
    };
    const migratedLol = migrateSimulatorChampionshipSave(oldLolChamp);
    expect(migratedLol.teams[0].roster).toEqual([]); // manualRoster vazio preservado!
    expect(migratedLol.teams[0].wageBudgetCapK).toBeGreaterThan(0);
    expect(migratedLol.teams[1].roster![0].morale).toBe(75);
    expect(migratedLol.teams[1].roster![0].promisedRole).toBe("important");

    // Isolamento CS2: campeonato de CS2 sai intacto
    const cs2Champ: Championship = {
      id: "cs2_major",
      name: "Major CS2",
      game: "cs2",
      region: "EU",
      teams: [{ id: "cs_t1", name: "CS Team", tag: "CST", roster: [] }],
      phases: [],
    };
    expect(migrateSimulatorChampionshipSave(cs2Champ)).toBe(cs2Champ);

    // Save antigo do Modo Carreira sem wageBudgetPerRoundK / lockedPlayerIdsInWindow / promisedRole
    const freshCareer = createNewManagerCareer({
      managerName: "LegacyMgr",
      managerCountry: "BR",
      managerAge: 28,
      managerStyle: "tactical",
      mode: "existing",
      existingLeague: "CBLOL",
    });
    const strippedLegacyCareer = {
      ...freshCareer,
      wageBudgetPerRoundK: undefined,
      lockedPlayerIdsInWindow: undefined,
      players: freshCareer.players.map((p) => {
        const clone = { ...p };
        delete clone.promisedRole;
        return clone;
      }),
    } as ManagerCareerState;

    const migratedCareer = migrateManagerCareerSave(strippedLegacyCareer);
    expect(migratedCareer.wageBudgetPerRoundK).toBeGreaterThan(0);
    expect(Array.isArray(migratedCareer.lockedPlayerIdsInWindow)).toBe(true);
    expect(migratedCareer.players.every((p) => Boolean(p.promisedRole))).toBe(true);
  });

  // Verificação extra: venda respeita orçamento REAL do clube comprador
  it("venda respeita o orçamento real do clube comprador e recusa ultimato acima do teto", () => {
    const sellerTeam: Team = { id: "s", name: "Seller", tag: "SEL", region: "CBLOL", budget: 2000 };
    const poorBuyerTeam: Team = { id: "b", name: "Poor Buyer", tag: "PBR", region: "CBLOL", budget: 500 };
    const p: Player = {
      id: "p_sell",
      ign: "StarToSell",
      role: "adc",
      country: "BR",
      age: 22,
      attrs: { mechanics: 84, gameIq: 82, clutch: 82 },
    };
    const res = evaluateSellRound(
      {
        mode: "simulator",
        seed: "sell-real-budget",
        player: toNegotiationPlayerFromSim({ player: p }),
        seller: toNegotiationClubFromSim({ team: sellerTeam, targetRole: "adc" }),
        buyer: toNegotiationClubFromSim({ team: poorBuyerTeam, targetRole: "adc", transferBudgetOverrideK: 500 }),
        initialOfferK: 300,
        urgency: "alta",
        window: makeWindow(),
      },
      {
        askingPriceK: 1500,
        sellOnPct: 20,
        performanceBonusK: 300,
        stance: "ultimatum",
      },
      { currentOfferK: 300, round: 1, currentPatience: 100 },
    );
    expect(res.buyerMaxAffordableK).toBeLessThanOrEqual(430);
    expect(res.decision).toBe("walkout");
  });
});
