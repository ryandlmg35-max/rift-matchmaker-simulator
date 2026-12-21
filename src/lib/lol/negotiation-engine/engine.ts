/**
 * Núcleo puro e determinístico do motor de negociação (EA SPORTS FC 26 → LoL).
 *
 * Funções principais:
 * - startNegotiation: abre uma sessão em 2 mesas (Clube → Jogador) com semente determinística.
 * - submitOffer: avalia uma rodada na mesa ativa (Clube ou Jogador) e atualiza paciência, humor, falas e estado.
 * - advanceNegotiation: executa ações rápidas (aceitar contraproposta, pagar multa rescisória, encerrar, deadline).
 * - evaluateSellRound: mesa de venda multi-rodadas (usada em SellNegotiationModal e contrapropostas de IncomingTransferOffer).
 * - resolveCompetingOffers: disputa multi-clube onde o jogador escolhe o melhor pacote total (não apenas a maior cifra).
 * - negotiateAiTransfer: executa negociações autônomas da IA através das EXATAS MESMAS regras do usuário.
 */

import { createSeededRng, createSeededRngFromState, hashSeed, type SeededRng } from "./rng";
import {
  assessWantsToLeave,
  checkClubHardBlockers,
  checkPlayerHardBlockers,
  computeDiminishingClubFeeScore,
  computeDiminishingSalaryScore,
  isEligibleForPreContract,
  resolvePersonalityProfile,
} from "./rules";
import {
  SQUAD_ROLE_LABEL,
  SQUAD_ROLE_RANK,
  type ClubOfferInput,
  type CompetingBid,
  type CompetingBidOutcome,
  type ContractPromise,
  type NegotiationClub,
  type NegotiationEvaluation,
  type NegotiationMode,
  type NegotiationPlayer,
  type NegotiationReason,
  type NegotiationSession,
  type NegotiationTranscriptEntry,
  type PlayerOfferInput,
  type SellCounterInput,
  type SellRoundResult,
  type SellSessionInput,
  type SquadRole,
  type TransferDealType,
  type WindowContext,
} from "./types";
import {
  computeClubAskingPriceK,
  computeContractReleaseClauseK,
  computeExpectedSquadRole,
  computeScoutReport,
  computeUnifiedFairSalaryK,
  computeUnifiedMarketValueK,
  evaluateSwapCreditK,
} from "./valuation";

export interface StartNegotiationParams {
  mode: NegotiationMode;
  seed: string | number;
  player: NegotiationPlayer;
  buyer: NegotiationClub;
  seller: NegotiationClub | null;
  window: WindowContext;
  dealType?: TransferDealType;
  isImportForBuyer: boolean;
}

/**
 * Inicia uma sessão determinística de negociação em 2 mesas (Clube → Jogador).
 * - Jogadores sem clube (Free Agents) ou em pré-contrato pulam direto para a Mesa 2 ("player").
 * - Jogadores sob contrato começam na Mesa 1 ("club").
 */
export function startNegotiation(params: StartNegotiationParams): NegotiationSession {
  const { mode, player, buyer, seller, window, isImportForBuyer } = params;
  const rng = createSeededRng(params.seed);

  const isFreeAgent = !seller || player.contractSplits <= 0;
  const requestedDealType: TransferDealType =
    isFreeAgent
      ? "permanent"
      : params.dealType === "pre_contract" && isEligibleForPreContract(player)
        ? "pre_contract"
        : params.dealType ?? "permanent";
  const isPreContract = requestedDealType === "pre_contract";

  const profile = resolvePersonalityProfile(player, isFreeAgent);
  const fairMarketValueK = isFreeAgent
    ? 0
    : computeUnifiedMarketValueK({
        ovr: player.ovr,
        age: player.age,
        potential: player.potential,
        role: player.role,
        contractSplits: player.contractSplits,
        leaguePrestige: seller?.leaguePrestige ?? buyer.leaguePrestige,
        clubPrestige: seller?.strength ?? 55,
        isSub: player.isSub,
        mode,
      });

  const askingPriceK = isFreeAgent || isPreContract
    ? 0
    : computeClubAskingPriceK({
        player,
        seller,
        fairMarketValueK,
        deadlineUrgency: window.deadlineUrgency,
        isMidSplit: window.phase === "mid_split",
      });

  const isImportPremium =
    isImportForBuyer && seller !== null && seller.leaguePrestige > buyer.leaguePrestige + 6;
  const fairSalaryK = computeUnifiedFairSalaryK({
    ovr: player.ovr,
    age: player.age,
    potential: player.potential,
    role: player.role,
    leaguePrestige: buyer.leaguePrestige,
    clubPrestige: buyer.strength,
    isImportPremium,
    mode,
  });

  const expectedRole = computeExpectedSquadRole(player, buyer);

  const scoutReport = computeScoutReport({
    player,
    buyer,
    askingPriceK,
    fairSalaryK,
    seed: rng.initialSeed,
  });

  // Pressão de Deadline Day reduz limite de rodadas e paciência inicial (FC 26)
  const maxRoundsPerStage =
    window.deadlineUrgency >= 0.85 ? 2 : window.deadlineUrgency >= 0.5 ? 3 : 4;
  const startingPatience = window.deadlineUrgency >= 0.75 ? 85 : 100;

  const initialStage = isFreeAgent || isPreContract ? "player" : "club";
  const sessionId = `neg_${rng.initialSeed.toString(36)}_${hashSeed(`${buyer.id}:${player.id}:${window.currentStep}`).toString(36)}`;

  const openingTranscript: NegotiationTranscriptEntry[] = [];
  if (isFreeAgent) {
    openingTranscript.push({
      id: `${sessionId}_open`,
      round: 0,
      stage: "player",
      actor: "agent",
      speakerName: `Agente de ${player.ign} (${profile.label})`,
      mood: "Aberto",
      text: `${player.ign} está sem contrato e disponível para assinar imediatamente. ${profile.summary}`,
      meta: `Papel esperado: ${SQUAD_ROLE_LABEL[expectedRole]} · Prioridades: ${profile.priorities.join(" · ")}`,
    });
  } else if (isPreContract) {
    openingTranscript.push({
      id: `${sessionId}_open`,
      round: 0,
      stage: "player",
      actor: "agent",
      speakerName: `Agente de ${player.ign} (${profile.label})`,
      mood: "Receptivo",
      text: `Como ${player.ign} está no último split de contrato na ${seller?.name}, podemos negociar um pré-contrato gratuito diretamente.`,
      meta: `Pré-contrato (sem taxa de transferência) · Papel esperado: ${SQUAD_ROLE_LABEL[expectedRole]}`,
    });
  } else {
    const clauseNote =
      typeof player.releaseClauseK === "number" && player.releaseClauseK > 0
        ? ` Cláusula de rescisão pública: $${player.releaseClauseK}k.`
        : "";
    openingTranscript.push({
      id: `${sessionId}_open`,
      round: 0,
      stage: "club",
      actor: "club",
      speakerName: `Diretoria · ${seller?.name}`,
      mood: player.untransferable ? "Fechado" : player.transferListed ? "Flexível" : "Firme",
      text: player.untransferable
        ? `Aviso da diretoria: ${player.ign} faz parte do núcleo intransferível da ${seller?.name}.${clauseNote}`
        : player.transferListed
          ? `A ${seller?.name} colocou ${player.ign} na lista de transferências e escuta ofertas pelo passe.${clauseNote}`
          : `Mesa aberta com a ${seller?.name} pela liberação de ${player.ign} (${player.contractSplits} split(s) restantes).${clauseNote}`,
      meta: `Relatório do Olheiro (${scoutReport.accuracyLabel}): pedida estimada $${scoutReport.askingRangeK.min}k–$${scoutReport.askingRangeK.max}k`,
    });
  }

  return {
    id: sessionId,
    mode,
    seed: rng.initialSeed,
    rngState: rng.getState(),
    stage: initialStage,
    dealType: requestedDealType,
    isFreeAgent,
    isPreContract,
    round: 0,
    maxRoundsPerStage,
    clubRound: 0,
    playerRound: 0,
    patience: {
      club: startingPatience,
      player: startingPatience,
      agent: startingPatience,
    },
    player,
    buyer,
    seller,
    window,
    profile,
    scoutReport,
    fairMarketValueK,
    askingPriceK,
    fairSalaryK,
    expectedRole,
    agreedClubTerms:
      isFreeAgent || isPreContract
        ? {
            dealType: requestedDealType,
            feeK: 0,
            sellOnPct: 0,
            clubTitleBonusK: 0,
            viaReleaseClause: false,
          }
        : undefined,
    transcript: openingTranscript,
  };
}

/**
 * Avalia uma rodada na Mesa 1 (Clube Vendedor).
 */
function evaluateClubTableRound(
  session: NegotiationSession,
  offer: ClubOfferInput,
  isImportForBuyer: boolean,
  rng: SeededRng,
): { session: NegotiationSession; evaluation: NegotiationEvaluation } {
  const { player, buyer, seller, window } = session;
  const nextClubRound = session.clubRound + 1;
  const nextRound = session.round + 1;

  // 1. Checa bloqueios duros (intransferível, meio de split, rival, embargo, imports, multa rescisória)
  const hard = checkClubHardBlockers({
    player,
    buyer,
    seller,
    offer,
    window,
    isImportForBuyer,
  });

  // Se acionou cláusula de rescisão válida -> CLUBE OBRIGADO A ACEITAR (FC 26)!
  if (hard.viaReleaseClause) {
    const evaluation: NegotiationEvaluation = {
      stage: "club",
      decision: "accept",
      hardBlocked: false,
      speaker: `Diretoria · ${seller?.name ?? "Clube"}`,
      mood: "Sem Escolha (Multa Paga)",
      headline: hard.headline,
      quote: hard.quote,
      primaryReason: hard.primaryReason,
      suggestion: hard.suggestion,
      score: 100,
      reasons: hard.reasons,
      releaseClauseTriggered: true,
    };

    const nextSession: NegotiationSession = {
      ...session,
      rngState: rng.getState(),
      stage: "player",
      dealType: "permanent",
      round: nextRound,
      clubRound: nextClubRound,
      agreedClubTerms: {
        dealType: "permanent",
        feeK: player.releaseClauseK!,
        sellOnPct: 0,
        clubTitleBonusK: 0,
        viaReleaseClause: true,
      },
      lastEvaluation: evaluation,
      transcript: [
        ...session.transcript,
        {
          id: `${session.id}_u_${nextRound}`,
          round: nextRound,
          stage: "club",
          actor: "user",
          speakerName: `Diretoria · ${buyer.name}`,
          text: `Acionamos a cláusula de rescisão de ${player.ign} depositando $${player.releaseClauseK}k à vista.`,
          meta: "Cláusula de Rescisão Acionada",
        },
        {
          id: `${session.id}_c_${nextRound}`,
          round: nextRound,
          stage: "club",
          actor: "club",
          speakerName: evaluation.speaker,
          mood: evaluation.mood,
          text: evaluation.quote,
          meta: evaluation.primaryReason,
        },
        {
          id: `${session.id}_sys_${nextRound}`,
          round: nextRound,
          stage: "player",
          actor: "agent",
          speakerName: `Agente de ${player.ign} (${session.profile.label})`,
          mood: "Aberto",
          text: `A multa foi paga! Agora precisamos acertar o contrato pessoal de ${player.ign}. ${session.profile.summary}`,
          meta: `Mesa 2 (Jogador) aberta · Papel esperado: ${SQUAD_ROLE_LABEL[session.expectedRole]}`,
        },
      ],
    };
    return { session: nextSession, evaluation };
  }

  // Bloqueio duro do clube -> RECUSA IMEDIATA COM MOTIVO (dinheiro não compra!)
  if (hard.blocked) {
    const isTerminal =
      player.untransferable ||
      player.oneClubPlayer ||
      player.lockedInWindow ||
      (window.strictMode && seller?.isDirectRival) ||
      buyer.underTransferBan;
    const evaluation: NegotiationEvaluation = {
      stage: "club",
      decision: "reject",
      hardBlocked: true,
      speaker: `Diretoria · ${seller?.name ?? "Liga"}`,
      mood: "Irredutível",
      headline: hard.headline,
      quote: hard.quote,
      primaryReason: hard.primaryReason,
      suggestion: hard.suggestion,
      score: 0,
      reasons: hard.reasons,
    };

    const nextSession: NegotiationSession = {
      ...session,
      rngState: rng.getState(),
      stage: isTerminal ? "failed" : session.stage,
      round: nextRound,
      clubRound: nextClubRound,
      patience: {
        ...session.patience,
        club: isTerminal ? 0 : Math.max(10, session.patience.club - 20),
      },
      cooldownUntilStep: isTerminal ? window.currentStep + 3 : session.cooldownUntilStep,
      lastEvaluation: evaluation,
      transcript: [
        ...session.transcript,
        {
          id: `${session.id}_u_${nextRound}`,
          round: nextRound,
          stage: "club",
          actor: "user",
          speakerName: `Diretoria · ${buyer.name}`,
          text:
            offer.dealType === "loan"
              ? `Propomos empréstimo de ${player.ign} (taxa $${offer.loan?.loanFeeK ?? 0}k, opção $${offer.loan?.optionBuyFeeK ?? 0}k).`
              : `Oferecemos $${offer.feeK}k à vista por ${player.ign}.`,
        },
        {
          id: `${session.id}_c_${nextRound}`,
          round: nextRound,
          stage: "club",
          actor: "club",
          speakerName: evaluation.speaker,
          mood: evaluation.mood,
          text: evaluation.quote,
          meta: `Bloqueio: ${evaluation.primaryReason}`,
        },
      ],
    };
    return { session: nextSession, evaluation };
  }

  // Pré-contrato válido pula direto para a Mesa 2
  if (offer.dealType === "pre_contract") {
    const evaluation: NegotiationEvaluation = {
      stage: "club",
      decision: "accept",
      hardBlocked: false,
      speaker: "Regulamento da Liga",
      mood: "Autorizado",
      headline: "Pré-Contrato Liberado",
      quote: `${player.ign} está no último split de contrato. Você pode negociar o pré-contrato diretamente com o agente.`,
      primaryReason: "Pré-contrato elegível dispensa taxa ao clube atual.",
      suggestion: "Proponha salário, papel e duração na aba Jogador.",
      score: 100,
      reasons: [
        {
          label: "Pré-Contrato (Último Split)",
          impact: "positive",
          points: 100,
          detail: "Transferência gratuita agendada para o fim do split atual.",
        },
      ],
    };
    return {
      session: {
        ...session,
        rngState: rng.getState(),
        stage: "player",
        dealType: "pre_contract",
        isPreContract: true,
        round: nextRound,
        clubRound: nextClubRound,
        agreedClubTerms: {
          dealType: "pre_contract",
          feeK: 0,
          sellOnPct: 0,
          clubTitleBonusK: 0,
          viaReleaseClause: false,
        },
        lastEvaluation: evaluation,
      },
      evaluation,
    };
  }

  // 2. Avaliação comercial do pacote (Permanent ou Loan)
  const reasons: NegotiationReason[] = [];
  const askingK = Math.max(40, session.askingPriceK);
  const jitter = 0.98 + rng.next() * 0.04; // ±2% determinístico pela semente

  if (offer.dealType === "loan") {
    const loan = offer.loan ?? { durationSplits: 1, loanFeeK: 0, wageSplitPct: 80 };
    const expectedLoanFeeK = Math.max(0, Math.round((askingK * 0.16) / 10) * 10);
    const expectedOptionK = Math.round((askingK * 1.05) / 10) * 10;
    const wageCredit = loan.wageSplitPct >= 80 ? 15 : loan.wageSplitPct >= 60 ? 5 : -18;
    const feeScore = loan.loanFeeK >= expectedLoanFeeK ? 30 : Math.round((loan.loanFeeK / Math.max(1, expectedLoanFeeK)) * 25);
    const optionScore =
      loan.optionBuyFeeK === undefined
        ? 15
        : loan.optionBuyFeeK >= expectedOptionK * 0.92
          ? 28
          : Math.round((loan.optionBuyFeeK / Math.max(1, expectedOptionK)) * 20) - 10;
    const obligationBonus = loan.obligationToBuy && (loan.optionBuyFeeK ?? 0) >= expectedOptionK * 0.9 ? 12 : 0;
    const loanScore = Math.max(0, Math.min(100, Math.round((30 + wageCredit + feeScore + optionScore + obligationBonus) * jitter)));

    reasons.push(
      {
        label: "Divisão Salarial no Empréstimo",
        impact: wageCredit >= 5 ? "positive" : "negative",
        points: wageCredit,
        detail: `Comprador assume ${loan.wageSplitPct}% do salário durante o empréstimo.`,
      },
      {
        label: "Taxa de Empréstimo",
        impact: loan.loanFeeK >= expectedLoanFeeK ? "positive" : "neutral",
        points: feeScore - 15,
        detail: `Oferecido $${loan.loanFeeK}k (clube espera ~$${expectedLoanFeeK}k).`,
      },
    );
    if (loan.optionBuyFeeK !== undefined) {
      reasons.push({
        label: loan.obligationToBuy ? "Obrigação de Compra Futura" : "Opção de Compra Futura",
        impact: loan.optionBuyFeeK >= expectedOptionK * 0.92 ? "positive" : "negative",
        points: optionScore - 15 + obligationBonus,
        detail: `Compra futura fixada em $${loan.optionBuyFeeK}k (referência $${expectedOptionK}k).`,
      });
    }

    const acceptThreshold = nextClubRound >= 3 ? 66 : 72;
    if (loanScore >= acceptThreshold) {
      const evaluation: NegotiationEvaluation = {
        stage: "club",
        decision: "accept",
        hardBlocked: false,
        speaker: `Diretoria · ${seller?.name}`,
        mood: "Acordo de Empréstimo",
        headline: `${seller?.name} aceitou o empréstimo de ${player.ign}!`,
        quote: `"Aceitamos emprestar ${player.ign} até o fim do split com ${loan.wageSplitPct}% do salário coberto${
          loan.optionBuyFeeK ? ` e opção de compra em $${loan.optionBuyFeeK}k` : ""
        }. Podem conversar com o jogador."`,
        primaryReason: "Condições financeiras do empréstimo satisfizeram o clube vendedor.",
        suggestion: "Avance para a aba Jogador para fechar o acordo pessoal.",
        score: loanScore,
        reasons,
      };
      return {
        session: {
          ...session,
          rngState: rng.getState(),
          stage: "player",
          dealType: "loan",
          round: nextRound,
          clubRound: nextClubRound,
          agreedClubTerms: {
            dealType: "loan",
            feeK: loan.loanFeeK,
            sellOnPct: 0,
            clubTitleBonusK: 0,
            loan,
            viaReleaseClause: false,
          },
          lastEvaluation: evaluation,
          transcript: [
            ...session.transcript,
            {
              id: `${session.id}_u_${nextRound}`,
              round: nextRound,
              stage: "club",
              actor: "user",
              speakerName: `Diretoria · ${buyer.name}`,
              text: `Propomos empréstimo de ${player.ign} por 1 split (${loan.wageSplitPct}% salário, taxa $${loan.loanFeeK}k${
                loan.optionBuyFeeK ? `, opção de compra $${loan.optionBuyFeeK}k` : ""
              }).`,
            },
            {
              id: `${session.id}_c_${nextRound}`,
              round: nextRound,
              stage: "club",
              actor: "club",
              speakerName: evaluation.speaker,
              mood: evaluation.mood,
              text: evaluation.quote,
              meta: evaluation.primaryReason,
            },
          ],
        },
        evaluation,
      };
    }

    const patienceHit = loanScore < 42 ? 38 : 22;
    const nextClubPatience = Math.max(0, session.patience.club - patienceHit);
    const isWalkout = nextClubPatience <= 0 || nextClubRound >= session.maxRoundsPerStage;
    const evaluation: NegotiationEvaluation = {
      stage: "club",
      decision: isWalkout ? "walkout" : "counter",
      hardBlocked: false,
      speaker: `Diretoria · ${seller?.name}`,
      mood: isWalkout ? "Encerrado" : nextClubPatience < 40 ? "Impaciente" : "Negociando",
      headline: isWalkout
        ? `${seller?.name} encerrou a conversa de empréstimo`
        : `${seller?.name} fez contraproposta de empréstimo`,
      quote: isWalkout
        ? `"Não vamos ceder ${player.ign} nessas condições de empréstimo. Conversa encerrada."`
        : `"Só liberamos por empréstimo se a ${buyer.name} assumir ao menos 80% do salário, pagar $${expectedLoanFeeK}k de taxa e fixar compra em $${expectedOptionK}k."`,
      primaryReason: "Empréstimo abaixo da cobertura salarial ou taxa esperada pelo clube.",
      suggestion: `Suba a divisão salarial para 80%+ e ajuste a taxa para $${expectedLoanFeeK}k.`,
      score: loanScore,
      reasons,
      clubCounter: isWalkout
        ? undefined
        : {
            dealType: "loan",
            feeK: expectedLoanFeeK,
            sellOnPct: 0,
            clubTitleBonusK: 0,
            loan: {
              durationSplits: 1,
              loanFeeK: expectedLoanFeeK,
              wageSplitPct: Math.max(80, loan.wageSplitPct),
              optionBuyFeeK: expectedOptionK,
              obligationToBuy: loan.obligationToBuy,
            },
          },
    };
    return {
      session: {
        ...session,
        rngState: rng.getState(),
        stage: isWalkout ? "failed" : "club",
        round: nextRound,
        clubRound: nextClubRound,
        patience: { ...session.patience, club: nextClubPatience },
        cooldownUntilStep: isWalkout ? window.currentStep + 3 : session.cooldownUntilStep,
        lastEvaluation: evaluation,
        transcript: [
          ...session.transcript,
          {
            id: `${session.id}_u_${nextRound}`,
            round: nextRound,
            stage: "club",
            actor: "user",
            speakerName: `Diretoria · ${buyer.name}`,
            text: `Propomos empréstimo de ${player.ign} (${loan.wageSplitPct}% salário, taxa $${loan.loanFeeK}k).`,
          },
          {
            id: `${session.id}_c_${nextRound}`,
            round: nextRound,
            stage: "club",
            actor: "club",
            speakerName: evaluation.speaker,
            mood: evaluation.mood,
            text: evaluation.quote,
            meta: evaluation.primaryReason,
          },
        ],
      },
      evaluation,
    };
  }

  // Compra definitiva: taxa à vista + troca + cláusula de revenda + bônus por título
  let swapCreditK = 0;
  if (offer.swapPlayer && seller) {
    const sw = evaluateSwapCreditK({
      swapPlayer: offer.swapPlayer,
      targetPlayer: player,
      seller,
    });
    swapCreditK = sw.creditK;
    reasons.push({
      label: `Troca: ${offer.swapPlayer.ign}`,
      impact: "positive",
      points: Math.min(24, Math.round((swapCreditK / askingK) * 35)),
      detail: sw.reason,
    });
  }

  const sellOnCreditK = Math.round(askingK * (offer.sellOnPct / 100) * 0.55);
  const titleBonusCreditK = Math.round(offer.clubTitleBonusK * 0.42);
  const effectivePackageK = offer.feeK + swapCreditK + sellOnCreditK + titleBonusCreditK;

  // Desconto leve do olheiro bom e flexibilidade na rodada final
  const scoutDiscount = buyer.scoutRating && buyer.scoutRating >= 75 ? 0.96 : 1.0;
  const roundFlex = nextClubRound >= 3 ? 0.92 : nextClubRound === 2 ? 0.96 : 1.0;
  const effectiveTargetK = Math.round(askingK * scoutDiscount * roundFlex * jitter);

  const ratio = effectivePackageK / Math.max(1, effectiveTargetK);
  const { score: feeScore, isInsulting } = computeDiminishingClubFeeScore(ratio);

  reasons.unshift({
    label: "Valor Oferecido ao Clube",
    impact: ratio >= 1 ? "positive" : ratio >= 0.85 ? "neutral" : "negative",
    points: Math.round((ratio - 0.85) * 60),
    detail: `Pacote total avaliado em $${effectivePackageK}k frente à pedida efetiva de ~$${effectiveTargetK}k (${Math.round(ratio * 100)}%).`,
  });

  if (offer.sellOnPct > 0) {
    reasons.push({
      label: `Cláusula de Revenda (${offer.sellOnPct}%)`,
      impact: "positive",
      points: offer.sellOnPct >= 15 ? 8 : 5,
      detail: `Abate aproximadamente $${sellOnCreditK}k da exigência imediata do clube vendedor.`,
    });
  }
  if (offer.clubTitleBonusK > 0) {
    reasons.push({
      label: "Bônus ao Clube por Título",
      impact: "positive",
      points: Math.min(8, Math.round(offer.clubTitleBonusK / 80)),
      detail: `Adiciona +$${titleBonusCreditK}k de valor esperado ao pacote.`,
    });
  }

  // CLUBE ACEITA!
  if (effectivePackageK >= effectiveTargetK) {
    const evaluation: NegotiationEvaluation = {
      stage: "club",
      decision: "accept",
      hardBlocked: false,
      speaker: `Diretoria · ${seller?.name}`,
      mood: ratio >= 1.12 ? "Satisfeito" : "Acordo Fechado",
      headline: `${seller?.name} aceitou a proposta por ${player.ign}!`,
      quote: `"Aceitamos liberar ${player.ign} por $${offer.feeK}k à vista${
        offer.swapPlayer ? ` + ${offer.swapPlayer.ign} na troca` : ""
      }${offer.sellOnPct > 0 ? ` e ${offer.sellOnPct}% de revenda futura` : ""}. Vocês estão autorizados a negociar o contrato pessoal com o atleta."`,
      primaryReason: `Proposta cobriu ${Math.round(ratio * 100)}% do valor exigido pela ${seller?.name}.`,
      suggestion: "Negocie agora salário, papel, luvas e cláusulas na aba Jogador.",
      score: feeScore,
      reasons,
    };

    const nextSession: NegotiationSession = {
      ...session,
      rngState: rng.getState(),
      stage: "player",
      dealType: "permanent",
      round: nextRound,
      clubRound: nextClubRound,
      patience: { ...session.patience, club: Math.min(100, session.patience.club + 5) },
      agreedClubTerms: {
        dealType: "permanent",
        feeK: offer.feeK,
        sellOnPct: offer.sellOnPct,
        clubTitleBonusK: offer.clubTitleBonusK,
        swapPlayer: offer.swapPlayer ?? null,
        viaReleaseClause: false,
      },
      lastEvaluation: evaluation,
      transcript: [
        ...session.transcript,
        {
          id: `${session.id}_u_${nextRound}`,
          round: nextRound,
          stage: "club",
          actor: "user",
          speakerName: `Diretoria · ${buyer.name}`,
          text: `Oferecemos $${offer.feeK}k à vista${offer.swapPlayer ? ` + ${offer.swapPlayer.ign}` : ""}${
            offer.sellOnPct > 0 ? ` + ${offer.sellOnPct}% revenda` : ""
          } por ${player.ign}.`,
        },
        {
          id: `${session.id}_c_${nextRound}`,
          round: nextRound,
          stage: "club",
          actor: "club",
          speakerName: evaluation.speaker,
          mood: evaluation.mood,
          text: evaluation.quote,
          meta: evaluation.primaryReason,
        },
        {
          id: `${session.id}_p_open_${nextRound}`,
          round: nextRound,
          stage: "player",
          actor: "agent",
          speakerName: `Agente de ${player.ign} (${session.profile.label})`,
          mood: "Pronto p/ Ouvir",
          text: `Os clubes se acertaram! Agora quero ouvir o projeto da ${buyer.name} para ${player.ign}. ${session.profile.summary}`,
          meta: `Papel esperado: ${SQUAD_ROLE_LABEL[session.expectedRole]}`,
        },
      ],
    };
    return { session: nextSession, evaluation };
  }

  // Queda de paciência do clube (oferta insultuosa derruba drasticamente / walkout imediato < 0.55)
  const instantInsultWalkout = ratio < 0.52;
  const patienceDrop = instantInsultWalkout
    ? 100
    : isInsulting
      ? 48
      : ratio < 0.8
        ? 28
        : 18;
  const nextClubPatience = Math.max(0, session.patience.club - patienceDrop);
  const isWalkout = nextClubPatience <= 0 || nextClubRound >= session.maxRoundsPerStage;

  const requiredFeeK = Math.max(
    40,
    Math.round(Math.max(askingK * 0.72, effectiveTargetK - swapCreditK - sellOnCreditK - titleBonusCreditK) / 10) * 10,
  );

  const evaluation: NegotiationEvaluation = {
    stage: "club",
    decision: isWalkout ? "walkout" : "counter",
    hardBlocked: false,
    speaker: `Diretoria · ${seller?.name}`,
    mood: isWalkout ? "Ofendido / Encerrado" : isInsulting ? "Irritado" : "Firme",
    headline: isWalkout
      ? `${seller?.name} abandonou a mesa de negociação`
      : `${seller?.name} contra-propôs $${requiredFeeK}k por ${player.ign}`,
    quote: isWalkout
      ? instantInsultWalkout
        ? `"$${offer.feeK}k por ${player.ign} é um insulto. Esta reunião acabou agora."`
        : `"Não vamos chegar a um acordo. A ${seller?.name} encerra as negociações por ${player.ign}."`
      : isInsulting
        ? `"Essa oferta está muito longe da realidade de ${player.ign}. Só voltamos a conversar perto de $${requiredFeeK}k."`
        : `"Estamos aproximando os números. Se a ${buyer.name} subir para $${requiredFeeK}k${
            offer.sellOnPct === 0 ? " (ou incluir 10%–15% de revenda)" : ""
          }, fechamos a liberação."`,
    primaryReason: isInsulting
      ? `Oferta considerada insultuosa (${Math.round(ratio * 100)}% do valor exigido pela ${seller?.name}).`
      : `Faltaram ~$${Math.max(10, requiredFeeK - offer.feeK)}k para atingir a pedida da ${seller?.name}.`,
    suggestion: isWalkout
      ? "Aguarde o cooldown expirar ou procure outro alvo na mesma rota."
      : `Suba a taxa para $${requiredFeeK}k ou adicione cláusula de revenda/troca.`,
    score: feeScore,
    reasons,
    clubCounter: isWalkout
      ? undefined
      : {
          dealType: "permanent",
          feeK: requiredFeeK,
          sellOnPct: offer.sellOnPct > 0 ? offer.sellOnPct : 10,
          clubTitleBonusK: offer.clubTitleBonusK,
        },
  };

  return {
    session: {
      ...session,
      rngState: rng.getState(),
      stage: isWalkout ? "failed" : "club",
      round: nextRound,
      clubRound: nextClubRound,
      patience: { ...session.patience, club: nextClubPatience },
      cooldownUntilStep: isWalkout ? window.currentStep + 3 : session.cooldownUntilStep,
      lastEvaluation: evaluation,
      transcript: [
        ...session.transcript,
        {
          id: `${session.id}_u_${nextRound}`,
          round: nextRound,
          stage: "club",
          actor: "user",
          speakerName: `Diretoria · ${buyer.name}`,
          text: `Oferecemos $${offer.feeK}k à vista${offer.swapPlayer ? ` + ${offer.swapPlayer.ign}` : ""} por ${player.ign}.`,
        },
        {
          id: `${session.id}_c_${nextRound}`,
          round: nextRound,
          stage: "club",
          actor: "club",
          speakerName: evaluation.speaker,
          mood: evaluation.mood,
          text: evaluation.quote,
          meta: evaluation.primaryReason,
        },
      ],
    },
    evaluation,
  };
}

/**
 * Avalia uma rodada na Mesa 2 (Contrato Pessoal com Jogador & Agente).
 */
function evaluatePlayerTableRound(
  session: NegotiationSession,
  offer: PlayerOfferInput,
  isImportForBuyer: boolean,
  rng: SeededRng,
): { session: NegotiationSession; evaluation: NegotiationEvaluation } {
  const { player, buyer, seller, profile, expectedRole, window } = session;
  const nextPlayerRound = session.playerRound + 1;
  const nextRound = session.round + 1;
  const isLoan = session.agreedClubTerms?.dealType === "loan";
  const agreedClubUpfrontK = session.agreedClubTerms?.feeK ?? 0;

  // 1. Checa bloqueios duros do jogador (papel incompatível, folha estourada, Série B, imports, etc.)
  const hard = checkPlayerHardBlockers({
    player,
    buyer,
    seller,
    offer,
    expectedRole,
    agreedClubUpfrontK,
    isImportForBuyer,
    isLoan,
    loanWageSplitPct: session.agreedClubTerms?.loan?.wageSplitPct,
  });

  if (hard.blocked) {
    const isRoleInsult = hard.headline.includes("Papel");
    const nextPlayerPatience = isRoleInsult
      ? Math.max(0, session.patience.player - 40)
      : Math.max(0, session.patience.player - 25);
    const isFinanceBlock =
      hard.headline.includes("Folha") ||
      hard.headline.includes("Caixa") ||
      hard.headline.includes("Imports");
    const isWalkout = !isFinanceBlock && (nextPlayerPatience <= 0 || nextPlayerRound >= session.maxRoundsPerStage || hard.headline.includes("Série B") || hard.headline.includes("Prestígio"));

    const evaluation: NegotiationEvaluation = {
      stage: "player",
      decision: isWalkout ? "walkout" : "reject",
      hardBlocked: true,
      speaker: isFinanceBlock ? "Diretoria Financeira" : `Agente de ${player.ign}`,
      mood: isWalkout ? "Recusa Definitiva" : "Bloqueado",
      headline: hard.headline,
      quote: hard.quote,
      primaryReason: hard.primaryReason,
      suggestion: hard.suggestion,
      score: 0,
      reasons: hard.reasons,
    };

    return {
      session: {
        ...session,
        rngState: rng.getState(),
        stage: isWalkout ? "failed" : "player",
        round: nextRound,
        playerRound: nextPlayerRound,
        patience: {
          ...session.patience,
          player: isFinanceBlock ? session.patience.player : nextPlayerPatience,
          agent: isFinanceBlock ? session.patience.agent : Math.max(0, session.patience.agent - 25),
        },
        cooldownUntilStep: isWalkout ? window.currentStep + 3 : session.cooldownUntilStep,
        lastEvaluation: evaluation,
        transcript: [
          ...session.transcript,
          {
            id: `${session.id}_up_${nextRound}`,
            round: nextRound,
            stage: "player",
            actor: "user",
            speakerName: `Diretoria · ${buyer.name}`,
            text: `Proposta pessoal: $${offer.salaryK}k, ${offer.splits} split(s), papel "${SQUAD_ROLE_LABEL[offer.promisedRole]}", luvas $${offer.signingBonusK}k.`,
          },
          {
            id: `${session.id}_pp_${nextRound}`,
            round: nextRound,
            stage: "player",
            actor: "agent",
            speakerName: evaluation.speaker,
            mood: evaluation.mood,
            text: evaluation.quote,
            meta: `Bloqueio: ${evaluation.primaryReason}`,
          },
        ],
      },
      evaluation,
    };
  }

  // 2. Pontuação ponderada de todos os pilares
  const reasons: NegotiationReason[] = [];
  const departure = assessWantsToLeave(player, seller);
  let totalScore = 44; // base neutra

  // A) Papel Prometido
  const offeredRank = SQUAD_ROLE_RANK[offer.promisedRole];
  const expectedRank = SQUAD_ROLE_RANK[expectedRole];
  let rolePts = 0;
  if (offer.promisedRole === "crucial") {
    rolePts = profile.id === "franchise_ego" ? 20 : 14;
  } else if (offeredRank >= expectedRank) {
    rolePts = 10;
  } else {
    rolePts = -16;
  }
  totalScore += rolePts;
  reasons.push({
    label: `Papel: ${SQUAD_ROLE_LABEL[offer.promisedRole]}`,
    impact: rolePts >= 8 ? "positive" : rolePts < 0 ? "negative" : "neutral",
    points: rolePts,
    detail:
      rolePts >= 8
        ? `Papel de ${SQUAD_ROLE_LABEL[offer.promisedRole]} atende às ambições esportivas de ${player.ign}.`
        : `${player.ign} esperava status de ${SQUAD_ROLE_LABEL[expectedRole]}.`,
  });

  // B) Prestígio da Liga e Projeto Esportivo (checa contra força REAL do clube!)
  const prestigeDiff = seller ? buyer.leaguePrestige - seller.leaguePrestige : 12;
  let leaguePts = 0;
  if (session.isFreeAgent) {
    leaguePts = 12;
  } else if (prestigeDiff >= 6) {
    leaguePts = Math.min(20, Math.round(prestigeDiff * 0.9));
  } else if (prestigeDiff <= -8) {
    leaguePts = departure.wantsToLeave ? -6 : Math.max(-24, Math.round(prestigeDiff * 0.95));
  } else {
    leaguePts = 3;
  }
  totalScore += leaguePts;
  const formatLeague = (reg?: string, cap = false): string => {
    const clean = (reg || "CBLOL").trim().toUpperCase();
    const display = clean === "BR" || clean === "BRASIL" ? "CBLOL" : clean;
    const isMasc = display === "CBLOL";
    const art = isMasc ? (cap ? "O" : "o") : cap ? "A" : "a";
    return `${art} ${display}`;
  };
  const formatLeagueTo = (reg?: string): string => {
    const clean = (reg || "CBLOL").trim().toUpperCase();
    const display = clean === "BR" || clean === "BRASIL" ? "CBLOL" : clean;
    return display === "CBLOL" ? `ao ${display}` : `à ${display}`;
  };

  reasons.push({
    label: session.isFreeAgent ? "Agente Livre" : "Prestígio da Liga",
    impact: leaguePts >= 5 ? "positive" : leaguePts < 0 ? "negative" : "neutral",
    points: leaguePts,
    detail: session.isFreeAgent
      ? `${player.ign} está livre e motivado para voltar a competir.`
      : prestigeDiff >= 6
        ? `${formatLeague(buyer.region, true)} oferece vitrine maior que ${formatLeague(seller?.region)}.`
        : prestigeDiff <= -8
          ? `${formatLeague(buyer.region, true)} tem prestígio inferior ${formatLeagueTo(seller?.region)}.`
          : `Nível competitivo equivalente à liga atual.`,
  });

  const hasGoldenRoad = (buyer.goldenRoadCount ?? 0) > 0;
  const isContender = buyer.strength >= 82 || buyer.titles >= 2 || hasGoldenRoad;
  let projectPts = 0;
  let projectBluff = false;
  if (offer.projectPitch === "worlds_title") {
    if (buyer.isSerieB || buyer.strength < 73) {
      projectPts = -18;
      projectBluff = true;
    } else if (isContender) {
      projectPts = profile.id === "title_hunter" ? 20 : 12;
    } else {
      projectPts = 5;
    }
  } else if (offer.projectPitch === "local_dominance") {
    projectPts = buyer.strength >= 74 ? 12 : buyer.isSerieB && player.ovr >= 78 ? -12 : 6;
  } else if (offer.projectPitch === "youth_protagonism") {
    projectPts =
      profile.id === "rising_ambition" || player.age <= 21
        ? 16
        : profile.id === "title_hunter"
          ? -10
          : 5;
  } else {
    projectPts = profile.id === "money_driven" ? 13 : profile.id === "title_hunter" ? -6 : 6;
  }
  if (hasGoldenRoad) projectPts += 10;
  if (buyer.leagueRank && buyer.leagueSize) {
    if (buyer.leagueRank <= 2) projectPts += 6;
    else if (buyer.leagueRank > Math.ceil(buyer.leagueSize * 0.65)) projectPts -= 6;
  }
  totalScore += projectPts;
  reasons.push({
    label: "Projeto Esportivo & Elenco",
    impact: projectPts >= 5 ? "positive" : projectPts < 0 ? "negative" : "neutral",
    points: projectPts,
    detail: projectBluff
      ? `O discurso de "Título Mundial" não bate com a força atual da ${buyer.name} (${buyer.strength} OVR).`
      : hasGoldenRoad
        ? `Aura da Golden Road e força do elenco (${buyer.strength}) elevam muito o apelo.`
        : `Elenco de força ${buyer.strength} e cultura ${buyer.culture}/100.`,
  });

  // C) Finanças com RETORNO DECRESCENTE E TETO (salário + luvas + bônus título)
  const expectedSalaryK = Math.max(
    1,
    Math.round(
      session.fairSalaryK *
        (prestigeDiff <= -8 && !departure.wantsToLeave ? 1.18 : 1.0) *
        (offer.promisedRole === "rotation" && player.ovr >= 76 ? 1.12 : 1.0),
    ),
  );

  // Luvas reduzem pressão sobre o salário base (como no FC 26), com retorno decrescente
  const signingBonusEquiv = offer.signingBonusK / Math.max(1, expectedSalaryK * (session.mode === "career" ? 6 : 2.5));
  const titleBonusEquiv = offer.titleBonusK / Math.max(1, expectedSalaryK * (session.mode === "career" ? 12 : 4.5));
  const effectiveRatio =
    offer.salaryK / expectedSalaryK +
    Math.min(0.28, signingBonusEquiv * 0.45) +
    Math.min(0.14, titleBonusEquiv * 0.35);

  const { rawScore: rawFinanceScore, overpayBonus, isInsulting } =
    computeDiminishingSalaryScore(effectiveRatio);
  const weightedFinancePts = Math.round(rawFinanceScore * (0.68 + profile.moneyWeight * 0.45));
  totalScore += weightedFinancePts;
  reasons.push({
    label: "Pacote Financeiro (Retorno Decrescente)",
    impact: weightedFinancePts >= 4 ? "positive" : weightedFinancePts < 0 ? "negative" : "neutral",
    points: weightedFinancePts,
    detail:
      effectiveRatio > 1.25
        ? `Salário ($${offer.salaryK}k) + luvas superam o mercado (~$${expectedSalaryK}k), com ganho extra limitado pelo teto de retorno decrescente (+${Math.round(overpayBonus)} pts).`
        : effectiveRatio >= 0.96
          ? `Oferta de $${offer.salaryK}k alinhada ao valor justo (~$${expectedSalaryK}k).`
          : `Oferta abaixo da referência salarial de mercado (~$${expectedSalaryK}k).`,
  });

  // D) Cláusulas, Duração (1–4 splits) e Comissão do Agente
  let clausePts = 0;
  if (offer.starterGuarantee) {
    clausePts += profile.id === "franchise_ego" || profile.id === "rising_ambition" ? 10 : 6;
  } else if (player.ovr >= 84 && (profile.id === "franchise_ego" || profile.id === "rising_ambition")) {
    clausePts -= 8;
  }
  if (offer.titleBonusK > 0) {
    clausePts += profile.id === "title_hunter" ? 9 : 4;
  }
  // Duração 1–4 splits (veteranos 27+ evitam contratos longos; leais evitam 1 split)
  if (player.age >= 27 && offer.splits >= 4) {
    clausePts -= 9;
  } else if (profile.id === "loyal_veteran" && offer.splits === 1) {
    clausePts -= 8;
  } else if (profile.id === "rising_ambition" && offer.splits >= 3 && offer.releaseClauseTier === "high") {
    clausePts -= 11;
  } else if (offer.splits >= 2 && offer.splits <= 3) {
    clausePts += 4;
  }
  // Cláusula de rescisão do jogador (baixa atrai promessas/estrelas; sem multa exige compensação)
  if (offer.releaseClauseTier === "low") {
    clausePts += profile.id === "rising_ambition" ? 8 : 4;
  } else if (offer.releaseClauseTier === "none" && player.ovr >= 82 && effectiveRatio < 1.12) {
    clausePts -= 5;
  }

  // Comissão do agente (5%..15%; agente espera >= 8% para estrelas, >= 6% para demais)
  const expectedAgentPct = player.ovr >= 84 ? 10 : 7;
  let agentPts = 0;
  if (offer.agentFeePct < expectedAgentPct - 2) agentPts = -8;
  else if (offer.agentFeePct >= expectedAgentPct + 2) agentPts = 5;
  else if (offer.agentFeePct >= expectedAgentPct) agentPts = 2;

  totalScore += clausePts + agentPts;
  reasons.push({
    label: "Cláusulas, Duração & Agente",
    impact: clausePts + agentPts >= 3 ? "positive" : clausePts + agentPts < 0 ? "negative" : "neutral",
    points: clausePts + agentPts,
    detail: `${offer.splits} split(s) · comissão do agente ${offer.agentFeePct}% (esperado ~${expectedAgentPct}%) · multa ${offer.releaseClauseTier}.`,
  });

  // E) Poder de convencimento (Olheiro + Reputação do Manager + Vontade de sair)
  const repPull = Math.round(((buyer.managerReputation ?? 55) - 55) * 0.18);
  const scoutPull = buyer.scoutRating ? Math.round(Math.max(0, buyer.scoutRating - 62) * 0.22) : 0;
  const stylePull = buyer.managerStyleBonus ?? 0;
  const departurePull = departure.wantsToLeave ? 8 : 0;
  const pullTotal = repPull + scoutPull + stylePull + departurePull;
  if (pullTotal !== 0) {
    totalScore += pullTotal;
    reasons.push({
      label: "Convencimento & Contexto",
      impact: pullTotal > 0 ? "positive" : "negative",
      points: pullTotal,
      detail: departure.wantsToLeave
        ? `${departure.reason}. Reputação e scouting reforçam a proposta.`
        : `Reputação do manager e atuação do olheiro no fechamento.`,
    });
  }

  // Ruído leve determinístico (±2 pts) pela semente
  const seedNudge = Math.round((rng.next() - 0.5) * 4);
  const finalScore = Math.max(0, Math.min(100, Math.round(totalScore + seedNudge)));

  const financeMinimumMet = effectiveRatio >= (prestigeDiff <= -8 && !departure.wantsToLeave ? 1.08 : 0.94);
  const titleHunterBlocked = profile.id === "title_hunter" && projectBluff;
  const accepted = finalScore >= 72 && financeMinimumMet && !titleHunterBlocked;

  if (accepted) {
    const agentFeeK = Math.round(((offer.salaryK * offer.splits + offer.signingBonusK) * offer.agentFeePct) / 100);
    const playerReleaseClauseK = computeContractReleaseClauseK(
      session.fairMarketValueK,
      offer.releaseClauseTier,
      offer.salaryK,
    );
    const promise: ContractPromise = {
      promisedRole: offer.promisedRole,
      starterGuarantee: offer.starterGuarantee,
      titleBonusK: offer.titleBonusK,
      promisedAtSplit: window.splitLabel,
      splitsRemaining: offer.splits,
    };

    const evaluation: NegotiationEvaluation = {
      stage: "player",
      decision: "accept",
      hardBlocked: false,
      speaker: `${player.ign} & Agente`,
      mood: finalScore >= 86 ? "Empolgado" : "Convencido",
      headline: `${player.ign} aceitou assinar com a ${buyer.name}!`,
      quote:
        finalScore >= 86
          ? `"O pacote da ${buyer.name} acertou em cheio no papel de ${SQUAD_ROLE_LABEL[offer.promisedRole]}, no projeto e nas condições. Fechado!"`
          : `"Avaliamos os termos e o projeto faz sentido para minha carreira. Aceito assinar por ${offer.splits} split(s)."`,
      primaryReason: `Proposta completa aprovada pelo perfil ${profile.label} (pontuação ${finalScore}/100).`,
      suggestion: "Assine o contrato para registrar o reforço no elenco.",
      score: finalScore,
      reasons,
    };

    return {
      session: {
        ...session,
        rngState: rng.getState(),
        stage: "completed",
        round: nextRound,
        playerRound: nextPlayerRound,
        patience: {
          ...session.patience,
          player: Math.min(100, session.patience.player + 10),
          agent: Math.min(100, session.patience.agent + 8),
        },
        agreedPlayerTerms: {
          ...offer,
          agentFeeK,
          playerReleaseClauseK,
          promise,
        },
        lastEvaluation: evaluation,
        transcript: [
          ...session.transcript,
          {
            id: `${session.id}_up_${nextRound}`,
            round: nextRound,
            stage: "player",
            actor: "user",
            speakerName: `Diretoria · ${buyer.name}`,
            text: `Oferecemos $${offer.salaryK}k (${offer.splits} split(s)), luvas $${offer.signingBonusK}k, papel ${SQUAD_ROLE_LABEL[offer.promisedRole]} e ${offer.agentFeePct}% de comissão.`,
          },
          {
            id: `${session.id}_pp_${nextRound}`,
            round: nextRound,
            stage: "player",
            actor: "player",
            speakerName: evaluation.speaker,
            mood: evaluation.mood,
            text: evaluation.quote,
            meta: evaluation.primaryReason,
          },
        ],
      },
      evaluation,
    };
  }

  // Queda de paciência separada (Jogador vs. Agente)
  const playerPatienceDrop = isInsulting ? 46 : projectBluff ? 32 : offeredRank < expectedRank ? 28 : 20;
  const agentPatienceDrop = offer.agentFeePct < expectedAgentPct - 2 ? 34 : isInsulting ? 42 : 18;
  const nextPlayerPatience = Math.max(0, session.patience.player - playerPatienceDrop);
  const nextAgentPatience = Math.max(0, session.patience.agent - agentPatienceDrop);

  const isWalkout =
    nextPlayerPatience <= 0 ||
    nextAgentPatience <= 0 ||
    nextPlayerRound >= session.maxRoundsPerStage ||
    effectiveRatio < 0.6;

  // Identifica o pior fator para explicar exatamente o porquê e sugerir ajuste
  const worst = [...reasons].sort((a, b) => a.points - b.points)[0];
  const counterSalaryK = Math.max(
    offer.salaryK,
    Math.round(expectedSalaryK * (prestigeDiff <= -8 ? 1.18 : 1.06)),
  );
  const counterSplits: 1 | 2 | 3 | 4 =
    player.age >= 27
      ? (Math.min(2, offer.splits) as 1 | 2)
      : profile.id === "loyal_veteran"
        ? (Math.max(2, offer.splits) as 2 | 3 | 4)
        : profile.id === "rising_ambition"
          ? 2
          : offer.splits;
  const counterRole: SquadRole =
    offeredRank < expectedRank ? expectedRole : offer.promisedRole;

  let quote = "";
  let primaryReason = worst?.detail ?? "Pacote ainda abaixo das expectativas do atleta.";
  let suggestion = `Ajuste o salário para ~$${counterSalaryK}k e mantenha o papel de ${SQUAD_ROLE_LABEL[counterRole]}.`;

  if (isWalkout) {
    quote = `"Não chegamos a um acordo justo para ${player.ign}. Encerramos as conversas com a ${buyer.name}."`;
    primaryReason = "Paciência do jogador ou do agente se esgotou sem consenso.";
    suggestion = "Aguarde o fim do cooldown para tentar reabrir negociações.";
  } else if (projectBluff) {
    quote = `"Falar em título mundial com o elenco atual não convence. Seja realista no projeto e compense com garantias reais no contrato."`;
    suggestion = `Troque o discurso do projeto, ofereça bônus por título e salário perto de $${counterSalaryK}k.`;
  } else if (offeredRank < expectedRank) {
    quote = `"${player.ign} quer espaço de ${SQUAD_ROLE_LABEL[expectedRole]}. Suba o papel no elenco e podemos fechar."`;
    suggestion = `Altere o papel prometido para ${SQUAD_ROLE_LABEL[expectedRole]}.`;
  } else if (offer.agentFeePct < expectedAgentPct - 2) {
    quote = `"Os termos do atleta estão próximos, mas a comissão do nosso escritório (${offer.agentFeePct}%) está abaixo do padrão de ${expectedAgentPct}%."`;
    suggestion = `Suba a comissão do agente para ${expectedAgentPct}%.`;
  } else {
    quote = `"Gostamos da ideia, mas precisamos chegar perto de $${counterSalaryK}k por ${counterSplits} split(s) com papel de ${SQUAD_ROLE_LABEL[counterRole]} para assinar."`;
  }

  const evaluation: NegotiationEvaluation = {
    stage: "player",
    decision: isWalkout ? "walkout" : "counter",
    hardBlocked: false,
    speaker: `Agente de ${player.ign}`,
    mood: isWalkout ? "Encerrado" : nextPlayerPatience < 40 ? "Impaciente" : "Negociando",
    headline: isWalkout
      ? `Agente de ${player.ign} encerrou a reunião`
      : `Contraproposta de ${player.ign}: $${counterSalaryK}k · ${SQUAD_ROLE_LABEL[counterRole]}`,
    quote,
    primaryReason,
    suggestion,
    score: finalScore,
    reasons,
    playerCounter: isWalkout
      ? undefined
      : {
          salaryK: counterSalaryK,
          signingBonusK: Math.max(offer.signingBonusK, Math.round(counterSalaryK * (session.mode === "career" ? 1.5 : 0.35))),
          splits: counterSplits,
          promisedRole: counterRole,
          starterGuarantee:
            profile.id === "franchise_ego" || profile.id === "rising_ambition" || player.ovr >= 84,
          titleBonusK:
            profile.id === "title_hunter"
              ? Math.max(offer.titleBonusK, Math.round(counterSalaryK * (session.mode === "career" ? 2 : 0.4)))
              : offer.titleBonusK,
          agentFeePct: Math.max(offer.agentFeePct, expectedAgentPct),
          releaseClauseTier: profile.id === "rising_ambition" ? "low" : offer.releaseClauseTier,
        },
  };

  return {
    session: {
      ...session,
      rngState: rng.getState(),
      stage: isWalkout ? "failed" : "player",
      round: nextRound,
      playerRound: nextPlayerRound,
      patience: {
        ...session.patience,
        player: nextPlayerPatience,
        agent: nextAgentPatience,
      },
      cooldownUntilStep: isWalkout ? window.currentStep + 3 : session.cooldownUntilStep,
      lastEvaluation: evaluation,
      transcript: [
        ...session.transcript,
        {
          id: `${session.id}_up_${nextRound}`,
          round: nextRound,
          stage: "player",
          actor: "user",
          speakerName: `Diretoria · ${buyer.name}`,
          text: `Proposta pessoal: $${offer.salaryK}k (${offer.splits} split(s)), papel ${SQUAD_ROLE_LABEL[offer.promisedRole]}, luvas $${offer.signingBonusK}k.`,
        },
        {
          id: `${session.id}_pp_${nextRound}`,
          round: nextRound,
          stage: "player",
          actor: "agent",
          speakerName: evaluation.speaker,
          mood: evaluation.mood,
          text: evaluation.quote,
          meta: evaluation.primaryReason,
        },
      ],
    },
    evaluation,
  };
}

/**
 * Submete uma oferta na mesa ativa da sessão (`stage === "club"` ou `stage === "player"`).
 * Totalmente pura e determinística a partir do `rngState` salvo na sessão.
 */
export function submitOffer(
  session: NegotiationSession,
  offer:
    | { stage: "club"; clubOffer: ClubOfferInput; isImportForBuyer: boolean }
    | { stage: "player"; playerOffer: PlayerOfferInput; isImportForBuyer: boolean },
): { session: NegotiationSession; evaluation: NegotiationEvaluation } {
  const rng = createSeededRngFromState(session.seed, session.rngState);

  if (session.stage === "completed" || session.stage === "failed") {
    const fallback: NegotiationEvaluation = session.lastEvaluation ?? {
      stage: offer.stage,
      decision: session.stage === "completed" ? "accept" : "walkout",
      hardBlocked: session.stage === "failed",
      speaker: "Mesa de Negociação",
      mood: session.stage === "completed" ? "Fechado" : "Encerrado",
      headline: session.stage === "completed" ? "Negociação já concluída" : "Negociação encerrada",
      quote: "Esta negociação já foi finalizada.",
      primaryReason: "Sessão finalizada.",
      suggestion: "Feche a mesa de negociação.",
      score: session.stage === "completed" ? 100 : 0,
      reasons: [],
    };
    return { session, evaluation: fallback };
  }

  // Impede tentar pular a mesa do clube enquanto ela não foi vencida!
  if (offer.stage === "player" && session.stage === "club") {
    const blockedEval: NegotiationEvaluation = {
      stage: "club",
      decision: "reject",
      hardBlocked: true,
      speaker: `Diretoria · ${session.seller?.name ?? "Clube"}`,
      mood: "Bloqueado",
      headline: "Feche Primeiro com o Clube Vendedor",
      quote: "Você só pode negociar contrato pessoal com o jogador após acordo com o clube atual (ou pagando a cláusula de rescisão).",
      primaryReason: "A Mesa 1 (Clube) ainda não foi aprovada.",
      suggestion: "Envie uma oferta aceitável ao clube vendedor ou acione a multa rescisória.",
      score: 0,
      reasons: [
        {
          label: "Etapa Clube Pendente",
          impact: "negative",
          points: -100,
          detail: "Acordo entre clubes é obrigatório antes da mesa pessoal.",
          isHardBlocker: true,
        },
      ],
    };
    return { session: { ...session, lastEvaluation: blockedEval }, evaluation: blockedEval };
  }

  if (offer.stage === "club") {
    return evaluateClubTableRound(session, offer.clubOffer, offer.isImportForBuyer, rng);
  }
  return evaluatePlayerTableRound(session, offer.playerOffer, offer.isImportForBuyer, rng);
}

/**
 * Avança a sessão com ações de fluxo rápido:
 * - `"pay_release_clause"`: aciona a multa rescisória pública integralmente.
 * - `"accept_counter"`: aceita imediatamente a última contraproposta da mesa ativa.
 * - `"walk_away"`: encerra voluntariamente a mesa.
 * - `"deadline_expired"`: encerra por fim do prazo da janela.
 */
export function advanceNegotiation(
  session: NegotiationSession,
  action:
    | { type: "pay_release_clause"; isImportForBuyer: boolean }
    | { type: "accept_counter"; isImportForBuyer: boolean; projectPitch?: PlayerOfferInput["projectPitch"] }
    | { type: "walk_away" }
    | { type: "deadline_expired" },
): { session: NegotiationSession; evaluation?: NegotiationEvaluation } {
  if (action.type === "walk_away" || action.type === "deadline_expired") {
    const isDeadline = action.type === "deadline_expired";
    const evaluation: NegotiationEvaluation = {
      stage: session.stage === "club" ? "club" : "player",
      decision: "walkout",
      hardBlocked: false,
      speaker: isDeadline ? "Relógio da Janela" : `Diretoria · ${session.buyer.name}`,
      mood: isDeadline ? "Prazo Encerrado" : "Desistência",
      headline: isDeadline ? "Janela Encerrada — Negócio Colapsou" : "Negociação Encerrada",
      quote: isDeadline
        ? "O relógio da janela zerou antes da assinatura final e o acordo foi cancelado."
        : "Você optou por encerrar a reunião e sair da mesa.",
      primaryReason: isDeadline ? "Tempo da janela esgotado." : "Encerrado pelo manager.",
      suggestion: "Procure alternativas no mercado ou retome na próxima janela.",
      score: 0,
      reasons: [],
    };
    return {
      session: {
        ...session,
        stage: "failed",
        lastEvaluation: evaluation,
        transcript: [
          ...session.transcript,
          {
            id: `${session.id}_end_${session.round + 1}`,
            round: session.round + 1,
            stage: "system",
            actor: "system",
            speakerName: evaluation.speaker,
            text: evaluation.quote,
          },
        ],
      },
      evaluation,
    };
  }

  if (action.type === "pay_release_clause") {
    const clauseK = session.player.releaseClauseK ?? 0;
    return submitOffer(session, {
      stage: "club",
      isImportForBuyer: action.isImportForBuyer,
      clubOffer: {
        dealType: "permanent",
        feeK: clauseK,
        sellOnPct: 0,
        clubTitleBonusK: 0,
        triggerReleaseClause: true,
      },
    });
  }

  // accept_counter
  if (session.stage === "club" && session.lastEvaluation?.clubCounter) {
    const cc = session.lastEvaluation.clubCounter;
    return submitOffer(session, {
      stage: "club",
      isImportForBuyer: action.isImportForBuyer,
      clubOffer: {
        dealType: cc.dealType,
        feeK: cc.feeK,
        sellOnPct: cc.sellOnPct,
        clubTitleBonusK: cc.clubTitleBonusK,
        loan: cc.loan,
      },
    });
  }

  if (session.stage === "player" && session.lastEvaluation?.playerCounter) {
    const pc = session.lastEvaluation.playerCounter;
    return submitOffer(session, {
      stage: "player",
      isImportForBuyer: action.isImportForBuyer,
      playerOffer: {
        salaryK: pc.salaryK,
        signingBonusK: pc.signingBonusK,
        splits: pc.splits,
        promisedRole: pc.promisedRole,
        projectPitch: action.projectPitch ?? (session.buyer.strength >= 82 ? "worlds_title" : "local_dominance"),
        starterGuarantee: pc.starterGuarantee,
        titleBonusK: pc.titleBonusK,
        agentFeePct: pc.agentFeePct,
        releaseClauseTier: pc.releaseClauseTier,
      },
    });
  }

  return { session, evaluation: session.lastEvaluation };
}

/**
 * Avalia uma rodada de contraproposta na VENDA de um jogador (usuário vendendo ou
 * respondendo uma IncomingTransferOffer). Usa o orçamento REAL do comprador (`buyer.transferBudgetK`).
 */
export function evaluateSellRound(
  input: SellSessionInput,
  counter: SellCounterInput,
  state: { currentOfferK: number; round: number; currentPatience: number },
): SellRoundResult {
  const { player, buyer, urgency } = input;
  const rng = createSeededRng(`${input.seed}:sell:${state.round}`);

  const marketVal = Math.max(
    60,
    computeUnifiedMarketValueK({
      ovr: player.ovr,
      age: player.age,
      potential: player.potential,
      role: player.role,
      contractSplits: Math.max(1, player.contractSplits),
      leaguePrestige: input.seller.leaguePrestige,
      clubPrestige: input.seller.strength,
      isSub: player.isSub,
      mode: input.mode,
    }),
  );

  // Teto REAL do comprador = menor entre avaliação estratégica (urgência * valor) e caixa disponível REAL!
  const urgencyMult = urgency === "alta" ? 1.32 : urgency === "media" ? 1.18 : 1.05;
  const strategicCeiling = Math.round((Math.max(marketVal, input.initialOfferK) * urgencyMult) / 10) * 10;
  const buyerMaxAffordableK = Math.max(
    state.currentOfferK,
    Math.min(strategicCeiling, Math.max(state.currentOfferK, Math.round(buyer.transferBudgetK * 0.85))),
  );

  // FC 26: % de revenda muito alta irrita o comprador e pesa forte no custo percebido
  const sellOnCostK = Math.round(counter.askingPriceK * (counter.sellOnPct / 100) * 0.52);
  const bonusCostK = Math.round(counter.performanceBonusK * 0.42);
  const perceivedTotalK = counter.askingPriceK + sellOnCostK + bonusCostK;

  const reasons: NegotiationReason[] = [
    {
      label: "Orçamento Real do Comprador",
      impact: perceivedTotalK <= buyerMaxAffordableK ? "positive" : "negative",
      points: perceivedTotalK <= buyerMaxAffordableK ? 20 : -24,
      detail: `${buyer.name} trabalha com teto estimado de ~$${buyerMaxAffordableK}k (caixa disponível $${buyer.transferBudgetK}k).`,
    },
  ];
  if (counter.sellOnPct >= 20) {
    reasons.push({
      label: "Cláusula de Revenda Elevada",
      impact: "negative",
      points: -12,
      detail: `Pedir ${counter.sellOnPct}% de revenda futura reduz o apetite do comprador (regra FC 26).`,
    });
  }

  // Aceita se couber no teto real do comprador
  if (perceivedTotalK <= buyerMaxAffordableK) {
    return {
      decision: "accept",
      mood: "Acordo Fechado",
      quote: `"Fechado! A diretoria da ${buyer.name} aceita pagar $${counter.askingPriceK}k${
        counter.sellOnPct > 0 ? ` com ${counter.sellOnPct}% de revenda futura` : ""
      }${
        counter.performanceBonusK > 0 ? ` e bônus de +$${counter.performanceBonusK}k` : ""
      } por ${player.ign}."`,
      primaryReason: "Sua contraproposta coube no orçamento e teto estratégico da diretoria compradora.",
      suggestion: "Assine a liberação para receber o valor à vista no caixa.",
      reasons,
      nextPatience: Math.min(100, state.currentPatience + 5),
      nextOfferK: counter.askingPriceK,
      buyerMaxAffordableK,
    };
  }

  const overRatio = perceivedTotalK / Math.max(1, buyerMaxAffordableK);
  const stanceHit = counter.stance === "ultimatum" ? 42 : counter.stance === "firm" ? 24 : 15;
  const overHit = overRatio > 1.45 ? 34 : overRatio > 1.2 ? 20 : 10;
  const sellOnHit = counter.sellOnPct >= 20 ? 12 : 0;
  const nextPatience = Math.max(0, state.currentPatience - stanceHit - overHit - sellOnHit);
  const maxRounds = input.window.deadlineUrgency >= 0.8 ? 3 : 4;

  if (counter.stance === "ultimatum" || nextPatience <= 0 || state.round >= maxRounds) {
    return {
      decision: "walkout",
      mood: "Retirou Proposta",
      quote:
        counter.stance === "ultimatum"
          ? `"Se $${counter.askingPriceK}k é a última palavra, a ${buyer.name} sai da disputa. Não estouramos nosso orçamento."`
          : `"O negócio ficou inviável para o orçamento da ${buyer.name}. Retiramos nossa oferta por ${player.ign}."`,
      primaryReason: `Pedida efetiva ($${perceivedTotalK}k) superou o teto real da ${buyer.name} ($${buyerMaxAffordableK}k) e zerou a paciência.`,
      suggestion: "Negocie com outro clube interessado ou reduza a exigência na próxima oferta.",
      reasons,
      nextPatience: 0,
      nextOfferK: state.currentOfferK,
      buyerMaxAffordableK,
    };
  }

  // Comprador sobe a oferta até o teto real
  const stepFraction = (counter.stance === "firm" ? 0.52 : 0.44) + rng.range(-0.04, 0.04);
  const maxCashRoom = Math.max(state.currentOfferK, buyerMaxAffordableK - Math.round((sellOnCostK + bonusCostK) * 0.5));
  const proposed = Math.min(
    maxCashRoom,
    Math.round(state.currentOfferK + (counter.askingPriceK - state.currentOfferK) * stepFraction),
  );
  const nextOfferK = Math.max(state.currentOfferK, Math.round(proposed / 10) * 10);

  return {
    decision: "counter",
    mood: nextPatience < 35 ? "Impaciente" : "Negociando",
    quote:
      nextOfferK > state.currentOfferK
        ? `"Não chegamos em $${counter.askingPriceK}k, mas a ${buyer.name} consegue subir para $${nextOfferK}k à vista por ${player.ign}."`
        : `"Batemos no nosso limite financeiro real de $${nextOfferK}k. Reduza a pedida ou retire cláusulas para fecharmos."`,
    primaryReason: `A ${buyer.name} elevou a proposta até $${nextOfferK}k, próxima do limite real do clube.`,
    suggestion: `Aceite $${nextOfferK}k agora ou peça até $${buyerMaxAffordableK}k com postura flexível.`,
    reasons,
    nextPatience,
    nextOfferK,
    buyerMaxAffordableK,
  };
}

/**
 * Concorrência multi-clube na janela:
 * Múltiplos clubes disputam o mesmo alvo. Cada proposta passa pelo motor completo (Clube + Jogador).
 * Entre os clubes aprovados pelo clube vendedor e pelo jogador, o atleta escolhe a
 * MELHOR OFERTA TOTAL (papel + projeto + liga + salário com retorno decrescente + cláusulas),
 * e NÃO automaticamente o maior valor em dinheiro!
 */
export function resolveCompetingOffers(params: {
  mode: NegotiationMode;
  seed: string | number;
  player: NegotiationPlayer;
  seller: NegotiationClub | null;
  window: WindowContext;
  bids: Array<CompetingBid & { isImportForBuyer: boolean }>;
}): CompetingBidOutcome {
  const { mode, seed, player, seller, window, bids } = params;
  const ranked: CompetingBidOutcome["rankedBids"] = [];
  let bestBid: (CompetingBid & { isImportForBuyer: boolean }) | undefined;
  let bestScore = -1;

  for (let i = 0; i < bids.length; i++) {
    const bid = bids[i];
    const bidSeed = `${seed}:bid:${bid.club.id}:${i}`;
    let session = startNegotiation({
      mode,
      seed: bidSeed,
      player,
      buyer: bid.club,
      seller,
      window,
      dealType: bid.clubOffer.dealType,
      isImportForBuyer: bid.isImportForBuyer,
    });

    let acceptedByClub = session.stage === "player";
    let rejectionReason: string | undefined;

    if (session.stage === "club") {
      const clubRes = submitOffer(session, {
        stage: "club",
        clubOffer: bid.clubOffer,
        isImportForBuyer: bid.isImportForBuyer,
      });
      session = clubRes.session;
      acceptedByClub = session.stage === "player";
      if (!acceptedByClub) {
        rejectionReason = clubRes.evaluation.primaryReason;
      }
    }

    let acceptedByPlayer = false;
    let playerScore = 0;
    let summary = rejectionReason ?? "Clube vendedor recusou a proposta.";

    if (acceptedByClub) {
      const playerRes = submitOffer(session, {
        stage: "player",
        playerOffer: bid.playerOffer,
        isImportForBuyer: bid.isImportForBuyer,
      });
      acceptedByPlayer = playerRes.evaluation.decision === "accept";
      playerScore = playerRes.evaluation.score;
      summary = acceptedByPlayer
        ? `Aceito (${playerScore}/100 · ${SQUAD_ROLE_LABEL[bid.playerOffer.promisedRole]} · $${bid.playerOffer.salaryK}k)`
        : playerRes.evaluation.primaryReason;
      if (!acceptedByPlayer) {
        rejectionReason = playerRes.evaluation.primaryReason;
      }
    }

    ranked.push({
      clubId: bid.club.id,
      clubName: bid.club.name,
      clubTag: bid.club.tag,
      region: bid.club.region,
      acceptedByClub,
      acceptedByPlayer,
      score: playerScore,
      salaryK: bid.playerOffer.salaryK,
      feeK: bid.clubOffer.feeK,
      promisedRole: bid.playerOffer.promisedRole,
      summary,
      rejectionReason,
    });

    if (acceptedByClub && acceptedByPlayer && playerScore > bestScore) {
      bestScore = playerScore;
      bestBid = bid;
    }
  }

  ranked.sort((a, b) => {
    const aOk = a.acceptedByClub && a.acceptedByPlayer ? 1 : 0;
    const bOk = b.acceptedByClub && b.acceptedByPlayer ? 1 : 0;
    if (aOk !== bOk) return bOk - aOk;
    return b.score - a.score;
  });

  if (!bestBid) {
    return {
      winnerClubId: null,
      winnerClubName: null,
      winningScore: 0,
      winningSummary: `Nenhum dos ${bids.length} clube(s) interessados fechou acordo por ${player.ign}.`,
      rankedBids: ranked,
    };
  }

  const rivals = ranked.filter((r) => r.clubId !== bestBid!.club.id).map((r) => r.clubTag);
  return {
    winnerClubId: bestBid.club.id,
    winnerClubName: bestBid.club.name,
    winningScore: bestScore,
    winningOffer: bestBid,
    winningSummary:
      rivals.length > 0
        ? `${player.ign} escolheu ${bestBid.club.name} (pacote total ${bestScore}/100) superando ${rivals.join(", ")}.`
        : `${player.ign} fechou com ${bestBid.club.name} (pacote total ${bestScore}/100).`,
    rankedBids: ranked,
  };
}

/**
 * Executa uma tentativa de contratação da IA passando EXATAMENTE pelas mesmas mesas e
 * bloqueios duros que o usuário enfrenta (nenhuma contratação da IA viola regra do usuário!).
 */
export function negotiateAiTransfer(params: {
  mode: NegotiationMode;
  seed: string | number;
  player: NegotiationPlayer;
  buyer: NegotiationClub;
  seller: NegotiationClub | null;
  window: WindowContext;
  isImportForBuyer: boolean;
  /** Permite à IA usar empréstimo se não tiver caixa para compra definitiva. */
  allowLoanFallback?: boolean;
}): {
  accepted: boolean;
  session: NegotiationSession;
  agreedFeeK: number;
  agreedSalaryK: number;
  agreedSplits: 1 | 2 | 3 | 4;
  promisedRole: SquadRole;
  dealType: TransferDealType;
  rejectionReason?: string;
} {
  const { mode, seed, player, buyer, seller, window, isImportForBuyer } = params;
  const rng = createSeededRng(seed);

  const isFree = !seller || player.contractSplits <= 0;
  const canPreContract = !isFree && isEligibleForPreContract(player) && window.phase === "mid_split";
  const initialDealType: TransferDealType = canPreContract ? "pre_contract" : "permanent";

  let session = startNegotiation({
    mode,
    seed: rng.int(1, 0x7fffffff),
    player,
    buyer: { ...buyer, isAi: true },
    seller,
    window,
    dealType: initialDealType,
    isImportForBuyer,
  });

  // Mesa 1 (Clube) — IA tenta até 2 rodadas respeitando orçamento real de transferências
  if (session.stage === "club") {
    const targetFee = Math.min(
      buyer.transferBudgetK,
      Math.max(40, Math.round((session.askingPriceK * 0.96) / 10) * 10),
    );
    const shouldTriggerClause =
      typeof player.releaseClauseK === "number" &&
      player.releaseClauseK > 0 &&
      player.releaseClauseK <= buyer.transferBudgetK &&
      player.releaseClauseK <= session.askingPriceK * 1.05;

    let clubRes = submitOffer(session, {
      stage: "club",
      isImportForBuyer,
      clubOffer: {
        dealType: "permanent",
        feeK: shouldTriggerClause ? player.releaseClauseK! : targetFee,
        sellOnPct: targetFee < session.askingPriceK ? 10 : 0,
        clubTitleBonusK: 0,
        triggerReleaseClause: shouldTriggerClause,
      },
    });
    session = clubRes.session;

    // Se o clube contra-propôs e cabe no caixa da IA, aceita contraproposta
    if (
      session.stage === "club" &&
      clubRes.evaluation.decision === "counter" &&
      clubRes.evaluation.clubCounter &&
      clubRes.evaluation.clubCounter.feeK <= buyer.transferBudgetK
    ) {
      clubRes = advanceNegotiation(session, {
        type: "accept_counter",
        isImportForBuyer,
      }) as { session: NegotiationSession; evaluation: NegotiationEvaluation };
      session = clubRes.session;
    }

    if (session.stage !== "player") {
      return {
        accepted: false,
        session,
        agreedFeeK: 0,
        agreedSalaryK: 0,
        agreedSplits: 2,
        promisedRole: session.expectedRole,
        dealType: session.dealType,
        rejectionReason: clubRes.evaluation.primaryReason,
      };
    }
  }

  // Mesa 2 (Jogador) — IA propõe papel coerente, projeto honesto e salário dentro do teto de folha!
  const remainingWageRoom = Math.max(0, buyer.wageBudgetCapK - buyer.currentPayrollK);
  const desiredSalary = Math.min(
    remainingWageRoom,
    Math.max(1, Math.round(session.fairSalaryK * 1.06)),
  );
  const splits: 1 | 2 | 3 | 4 =
    player.age >= 27 ? 2 : player.ovr >= 82 ? 3 : 2;
  const projectPitch: PlayerOfferInput["projectPitch"] =
    buyer.isSerieB
      ? "youth_protagonism"
      : buyer.strength >= 82
        ? "worlds_title"
        : buyer.strength >= 74
          ? "local_dominance"
          : "youth_protagonism";
  const agentFeePct = player.ovr >= 84 ? 10 : 7;
  const remainingCash = Math.max(0, buyer.transferBudgetK - (session.agreedClubTerms?.feeK ?? 0));
  const rawSigningBonus = Math.round(desiredSalary * (mode === "career" ? 1.2 : 0.25));
  const signingBonusK = Math.min(
    rawSigningBonus,
    Math.max(0, Math.floor((remainingCash * 0.6) / 10) * 10),
  );

  let playerRes = submitOffer(session, {
    stage: "player",
    isImportForBuyer,
    playerOffer: {
      salaryK: desiredSalary,
      signingBonusK,
      splits,
      promisedRole: session.expectedRole,
      projectPitch,
      starterGuarantee: session.expectedRole === "crucial" || player.ovr >= 82,
      titleBonusK: session.profile.id === "title_hunter" ? Math.round(desiredSalary * 0.35) : 0,
      agentFeePct,
      releaseClauseTier: session.profile.id === "rising_ambition" ? "low" : "standard",
    },
  });
  session = playerRes.session;

  // Se o jogador contra-propôs e cabe no teto salarial + caixa da IA, aceita contraproposta
  if (
    session.stage === "player" &&
    playerRes.evaluation.decision === "counter" &&
    playerRes.evaluation.playerCounter
  ) {
    const pc = playerRes.evaluation.playerCounter;
    const pcAgentFee = Math.round(((pc.salaryK * pc.splits + pc.signingBonusK) * pc.agentFeePct) / 100);
    const fitsWage = buyer.currentPayrollK + pc.salaryK <= buyer.wageBudgetCapK;
    const fitsCash = (session.agreedClubTerms?.feeK ?? 0) + pc.signingBonusK + pcAgentFee <= buyer.transferBudgetK;
    if (fitsWage && fitsCash) {
      playerRes = advanceNegotiation(session, {
        type: "accept_counter",
        isImportForBuyer,
        projectPitch,
      }) as { session: NegotiationSession; evaluation: NegotiationEvaluation };
      session = playerRes.session;
    }
  }

  const accepted = session.stage === "completed" && !!session.agreedPlayerTerms;
  return {
    accepted,
    session,
    agreedFeeK: session.agreedClubTerms?.feeK ?? 0,
    agreedSalaryK: session.agreedPlayerTerms?.salaryK ?? desiredSalary,
    agreedSplits: session.agreedPlayerTerms?.splits ?? splits,
    promisedRole: session.agreedPlayerTerms?.promisedRole ?? session.expectedRole,
    dealType: session.agreedClubTerms?.dealType ?? session.dealType,
    rejectionReason: accepted ? undefined : playerRes.evaluation.primaryReason,
  };
}
