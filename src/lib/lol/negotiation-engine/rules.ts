/**
 * Regras de negócio puras do motor de negociação:
 * - Personalidades (5 perfis)
 * - Retorno decrescente com teto no dinheiro (salário, luvas e taxa ao clube)
 * - Bloqueios duros do clube e do jogador (dinheiro não compra)
 * - Cláusula de rescisão (regra FC 26: pagamento integral obriga o clube vendedor)
 * - Avaliação de promessas contratuais ao longo dos splits
 */

import {
  SQUAD_ROLE_LABEL,
  SQUAD_ROLE_RANK,
  type ClubOfferInput,
  type ContractPromise,
  type NegotiationClub,
  type NegotiationPlayer,
  type NegotiationReason,
  type PersonalityProfile,
  type PlayerOfferInput,
  type PromiseEvaluationResult,
  type SquadRole,
  type WindowContext,
} from "./types";
import { hashSeed } from "./rng";
import { evaluateSwapCreditK } from "./valuation";

/** Limite de ganho marginal extra acima de 1.20x o salário justo (retorno decrescente com teto). */
export const MAX_SALARY_OVERPAY_BONUS = 8;
export const MAX_SALARY_FINANCE_SCORE = 30; // 22 (até 1.20x) + 8 (teto absoluto acima de 1.20x)

/**
 * Curva côncava de retorno decrescente para dinheiro (salário + luvas).
 * - Abaixo de 0.72x: oferta insultuosa (-38 a -28).
 * - 0.72x..0.96x: abaixo do mercado (-26 a -2).
 * - 0.96x..1.20x: ganho linear justo (0 a +22).
 * - Acima de 1.20x: retorno decrescente logarítmico com teto rígido em +30.
 */
export function computeDiminishingSalaryScore(effectiveRatio: number): {
  rawScore: number;
  overpayBonus: number;
  isInsulting: boolean;
} {
  if (effectiveRatio < 0.72) {
    const rawScore = Math.max(-42, Math.round(-38 + (effectiveRatio - 0.5) * 30));
    return { rawScore, overpayBonus: 0, isInsulting: true };
  }
  if (effectiveRatio < 0.96) {
    const rawScore = Math.round((effectiveRatio - 0.96) * 105);
    return { rawScore, overpayBonus: 0, isInsulting: false };
  }
  if (effectiveRatio <= 1.2) {
    const rawScore = Math.round(((effectiveRatio - 0.96) / 0.24) * 22);
    return { rawScore, overpayBonus: 0, isInsulting: false };
  }
  // Retorno decrescente forte: acima de 1.20x cada dólar adicional rende cada vez menos até o teto de +8
  const excess = effectiveRatio - 1.2;
  const overpayBonus = Math.min(
    MAX_SALARY_OVERPAY_BONUS,
    Math.round(Math.log1p(excess * 1.35) * 4.2 * 10) / 10,
  );
  return {
    rawScore: Math.min(MAX_SALARY_FINANCE_SCORE, Math.round(22 + overpayBonus)),
    overpayBonus,
    isInsulting: false,
  };
}

/**
 * Curva de retorno decrescente para taxa ao clube vendedor acima da pedida.
 * Mesmo 3x o valor de mercado não gera pontuação ilimitada nem rompe bloqueios duros.
 */
export function computeDiminishingClubFeeScore(feeRatio: number): {
  score: number;
  isInsulting: boolean;
} {
  if (feeRatio < 0.65) {
    return { score: Math.max(0, Math.round(feeRatio * 45)), isInsulting: true };
  }
  if (feeRatio < 1.0) {
    return { score: Math.round(30 + ((feeRatio - 0.65) / 0.35) * 52), isInsulting: false };
  }
  const overBonus = Math.min(18, Math.round(Math.log1p((feeRatio - 1.0) * 1.5) * 10));
  return { score: Math.min(100, 82 + overBonus), isInsulting: false };
}

/**
 * Determina o perfil de personalidade de negociação do jogador (5 perfis determinísticos).
 */
export function resolvePersonalityProfile(
  player: NegotiationPlayer,
  isFreeAgent: boolean,
): PersonalityProfile {
  const h = hashSeed(`${player.ign}:${player.role}`);

  if (player.age <= 21 && player.ovr >= 75) {
    return {
      id: "rising_ambition",
      label: "Jovem Ambicioso",
      badge: "🚀 Promessa",
      summary:
        "Quer minutos garantidos, espaço para evoluir e não aceita ficar preso em contrato longo com multa blindada.",
      priorities: [
        "Papel de Titular ou Estrela (ou Promessa se jovem de base)",
        "Projeto de Protagonismo / Competitivo",
        "Garantia de titularidade e cláusula de saída acessível",
      ],
      moneyWeight: 0.45,
    };
  }

  if (player.ovr >= 86 && (player.clutch >= 82 || player.age >= 24)) {
    return {
      id: "title_hunter",
      label: "Caçador de Títulos",
      badge: "🏆 Ambicioso",
      summary:
        "Dinheiro sozinho não o convence: exige clube competitivo, liga de prestígio, bônus por título e papel central.",
      priorities: [
        "Projeto realista de Título Mundial ou Dominância Local",
        "Elenco forte, cultura saudável ou histórico vencedor",
        "Bônus por título e status de Titular/Estrela",
      ],
      moneyWeight: 0.35,
    };
  }

  if (player.ovr >= 83 && h % 3 === 0) {
    return {
      id: "franchise_ego",
      label: "Estrela de Ego Alto",
      badge: "👑 Estrela",
      summary:
        "Quer ser o rosto da organização. Rejeita imediatamente papéis de rotação ou reserva, qualquer que seja o salário.",
      priorities: [
        "Status de Estrela (Crucial)",
        "Salário acima do mercado + Luvas expressivas",
        "Garantia de titularidade em contrato",
      ],
      moneyWeight: 0.55,
    };
  }

  if (!isFreeAgent && (player.oneClubPlayer || player.mentality >= 82 || player.age >= 26) && h % 2 === 0) {
    return {
      id: "loyal_veteran",
      label: "Leal ao Clube Atual",
      badge: "🛡️ Leal",
      summary:
        "Valoriza estabilidade e respeito ao projeto atual. Só muda por projeto superior e segurança contratual.",
      priorities: [
        "Estabilidade contratual (2+ splits, salvo veterano 28+)",
        "Projeto esportivo sólido e cultura positiva",
        "Papel de Titular Absoluto",
      ],
      moneyWeight: 0.4,
    };
  }

  return {
    id: "money_driven",
    label: "Foco Financeiro",
    badge: "💰 Pragmático",
    summary:
      "Valoriza salário alto, luvas à vista e comissão forte ao estafe, mas ainda exige papel coerente com seu nível.",
    priorities: [
      "Salário competitivo + Luvas à vista",
      "Segurança contratual (2–3 splits)",
      "Papel coerente com seu OVR",
    ],
    moneyWeight: 0.78,
  };
}

/**
 * Verifica se o jogador está elegível a pré-contrato (regra Bosman FC 26 adaptada ao LoL:
 * último split restante `contractSplits === 1` e `age >= 20`).
 */
export function isEligibleForPreContract(player: NegotiationPlayer): boolean {
  return player.contractSplits === 1 && player.age >= 20 && !player.lockedInWindow;
}

/**
 * Avalia se o jogador tem motivo esportivo para querer sair do clube atual
 * (preso em time fraco, reserva em liga forte ou vestiário em crise).
 */
export function assessWantsToLeave(
  player: NegotiationPlayer,
  seller: NegotiationClub | null,
): { wantsToLeave: boolean; reason?: string } {
  if (!seller) return { wantsToLeave: true, reason: "Agente livre buscando equipe" };
  if (player.transferRequested) {
    return { wantsToLeave: true, reason: "Pediu oficialmente para ser negociado" };
  }
  if (player.morale <= 38) {
    return { wantsToLeave: true, reason: "Insatisfeito com o momento no clube atual" };
  }
  if (player.isSub && player.ovr >= 72 && seller.leaguePrestige >= 76) {
    return { wantsToLeave: true, reason: "Reserva em liga forte — busca titularidade" };
  }
  if (seller.culture < 36) {
    return { wantsToLeave: true, reason: `Clube atual (${seller.name}) vive crise de vestiário` };
  }
  if (!player.isSub && player.ovr >= 78 && player.ovr >= seller.avgStarterOvr + 4 && seller.strength < 72) {
    return { wantsToLeave: true, reason: `Nível acima do elenco atual da ${seller.name}` };
  }
  return { wantsToLeave: false };
}

export interface HardBlockerCheck {
  blocked: boolean;
  headline: string;
  quote: string;
  primaryReason: string;
  suggestion: string;
  reasons: NegotiationReason[];
  viaReleaseClause?: boolean;
}

/**
 * Verifica TODOS os bloqueios duros da Mesa 1 (Clube Vendedor) que dinheiro NÃO vence.
 * Respeita rigorosamente a regra do EA SPORTS FC 26 para Cláusula de Rescisão:
 * pagar integralmente a cláusula pública obriga o clube vendedor a aceitar (exceto embargo
 * da Riot Global ou trava estrita de rival histórico).
 */
export function checkClubHardBlockers(params: {
  player: NegotiationPlayer;
  buyer: NegotiationClub;
  seller: NegotiationClub | null;
  offer: ClubOfferInput;
  window: WindowContext;
  isImportForBuyer: boolean;
}): HardBlockerCheck {
  const { player, buyer, seller, offer, window, isImportForBuyer } = params;
  const reasons: NegotiationReason[] = [];

  // 1. Embargo da Riot Global
  if (buyer.underTransferBan) {
    const detail = `${buyer.name} está sob embargo oficial de transferências da Riot Global.`;
    return {
      blocked: true,
      headline: "Embargo da Riot Global",
      quote: "A liga bloqueou qualquer registro de reforços para este clube até o fim da punição.",
      primaryReason: detail,
      suggestion: "Aguarde a revogação do decreto da Riot Global.",
      reasons: [{ label: "Embargo Riot Global", impact: "negative", points: -100, detail, isHardBlocker: true }],
    };
  }

  // 2. Jogador já transferido nesta janela (regra do AGENTS.md)
  if (player.lockedInWindow) {
    const detail = `${player.ign} já foi transferido nesta janela e está travado até o próximo mercado.`;
    return {
      blocked: true,
      headline: "Jogador Travado na Janela",
      quote: `${player.ign} já mudou de clube nesta janela de transferências e não pode se transferir novamente agora.`,
      primaryReason: detail,
      suggestion: "Tente novamente na próxima janela de transferências.",
      reasons: [{ label: "Trava de Janela", impact: "negative", points: -100, detail, isHardBlocker: true }],
    };
  }

  // 3. Cooldown ativo após recusa/walkout
  if (typeof player.cooldownUntilStep === "number" && window.currentStep < player.cooldownUntilStep) {
    const remaining = player.cooldownUntilStep - window.currentStep;
    const detail = `Conversas encerradas recentemente; aguarde ${remaining} rodada(s) para reabrir a mesa.`;
    return {
      blocked: true,
      headline: "Em Cooldown de Negociação",
      quote: "Encerramos as conversas há pouco tempo e não vamos reabrir a mesa por enquanto.",
      primaryReason: detail,
      suggestion: `Avance ${remaining} rodada(s) antes de abordar ${player.ign} novamente.`,
      reasons: [{ label: "Cooldown Ativo", impact: "negative", points: -100, detail, isHardBlocker: true }],
    };
  }

  // 4. Janela fechada (apenas agentes livres podem assinar fora da janela)
  const isFree = !seller || player.contractSplits <= 0;
  if (!isFree && window.phase === "closed") {
    const detail = "A janela de transferências está fechada para atletas sob contrato.";
    return {
      blocked: true,
      headline: "Janela de Transferências Fechada",
      quote: "Não é possível registrar transferências entre clubes com o mercado fechado.",
      primaryReason: detail,
      suggestion: "Aguarde a abertura da janela de meio de split ou offseason (ou busque agentes livres).",
      reasons: [{ label: "Janela Fechada", impact: "negative", points: -100, detail, isHardBlocker: true }],
    };
  }

  // 5. Limite oficial de imports da liga (regra do simulador preservada para usuário e IA)
  if (isImportForBuyer && !buyer.currentRoleStarterIsImport && buyer.currentImports >= buyer.importCap) {
    const detail = `${buyer.name} já utiliza ${buyer.currentImports}/${buyer.importCap} estrangeiros titulares permitidos na ${buyer.region}.`;
    return {
      blocked: true,
      headline: "Limite de Imports Atingido",
      quote: "O regulamento da liga impede registrar mais um jogador estrangeiro titular neste elenco.",
      primaryReason: detail,
      suggestion: "Libere/venda um import titular antes ou inclua um import da mesma rota na negociação.",
      reasons: [{ label: "Limite de Imports", impact: "negative", points: -100, detail, isHardBlocker: true }],
    };
  }

  // 6. Pré-contrato: valida elegibilidade (último split + idade >= 20)
  if (offer.dealType === "pre_contract") {
    if (!isEligibleForPreContract(player)) {
      const detail =
        player.contractSplits !== 1
          ? `Pré-contrato só pode ser oferecido no último split de contrato (atual: ${player.contractSplits} split(s)).`
          : `Pré-contrato exige idade mínima de 20 anos (atual: ${player.age} anos).`;
      return {
        blocked: true,
        headline: "Pré-Contrato Indisponível",
        quote: "Este jogador não se enquadra nas regras oficiais de pré-contrato.",
        primaryReason: detail,
        suggestion: "Envie uma proposta de compra definitiva ou empréstimo ao clube atual.",
        reasons: [{ label: "Elegibilidade Pré-Contrato", impact: "negative", points: -100, detail, isHardBlocker: true }],
      };
    }
    return { blocked: false, headline: "", quote: "", primaryReason: "", suggestion: "", reasons };
  }

  if (isFree) {
    return { blocked: false, headline: "", quote: "", primaryReason: "", suggestion: "", reasons };
  }

  // 7. Validação de caixa de transferências do comprador
  const upfrontClubCost = offer.dealType === "loan" ? (offer.loan?.loanFeeK ?? 0) : offer.feeK;
  if (upfrontClubCost > buyer.transferBudgetK) {
    const detail = `Custo imediato ($${upfrontClubCost}k) excede o orçamento de transferências disponível ($${buyer.transferBudgetK}k).`;
    return {
      blocked: true,
      headline: "Orçamento de Transferências Insuficiente",
      quote: "A diretoria financeira bloqueou a oferta por falta de caixa de transferências.",
      primaryReason: detail,
      suggestion: "Reduza o valor à vista, ofereça troca/empréstimo ou realoque orçamento.",
      reasons: [{ label: "Caixa Insuficiente", impact: "negative", points: -100, detail, isHardBlocker: true }],
    };
  }

  // 8. Bloqueio estrito de rival histórico (FC 26 Strict: bloqueia até multa)
  if (window.strictMode && seller.isDirectRival) {
    const detail = `${seller.name} considera a ${buyer.name} rival histórico direto e recusa negociar no modo estrito.`;
    return {
      blocked: true,
      headline: "Rival Direto — Negociação Recusada",
      quote: `"Não fortalecemos um rival direto como a ${buyer.name}. Sem conversa por ${player.ign}."`,
      primaryReason: detail,
      suggestion: "Procure alvos em outras organizações ou aguarde o término do contrato.",
      reasons: [{ label: "Rivalidade Direta", impact: "negative", points: -100, detail, isHardBlocker: true }],
    };
  }

  // 9. CLÁUSULA DE RESCISÃO (FC 26 CONFIRMADO):
  // Se o jogador possui cláusula pública ativa e o comprador oferece >= cláusula em compra definitiva,
  // o clube vendedor É OBRIGADO a liberar — pula direto para a mesa do jogador!
  const hasPublicReleaseClause =
    typeof player.releaseClauseK === "number" && player.releaseClauseK > 0;
  const payingReleaseClause =
    offer.dealType === "permanent" &&
    hasPublicReleaseClause &&
    (offer.triggerReleaseClause || offer.feeK >= player.releaseClauseK!);

  if (payingReleaseClause) {
    if (offer.feeK < player.releaseClauseK!) {
      const detail = `Para acionar a cláusula de rescisão é obrigatório pagar os $${player.releaseClauseK}k integrais à vista.`;
      return {
        blocked: true,
        headline: "Valor Abaixo da Cláusula de Rescisão",
        quote: `A multa rescisória de ${player.ign} é fixa em $${player.releaseClauseK}k à vista.`,
        primaryReason: detail,
        suggestion: `Iguale exatamente $${player.releaseClauseK}k à vista para obrigar a liberação.`,
        reasons: [{ label: "Cláusula de Rescisão", impact: "negative", points: -50, detail, isHardBlocker: true }],
      };
    }
    return {
      blocked: false,
      headline: "Cláusula de Rescisão Acionada!",
      quote: `A ${buyer.name} depositou os $${player.releaseClauseK}k da multa rescisória. A ${seller.name} é obrigada a liberar ${player.ign} para negociar contrato pessoal.`,
      primaryReason: "Pagamento integral da cláusula de rescisão obriga o clube vendedor a aceitar.",
      suggestion: "Negocie agora o contrato pessoal diretamente com o jogador e seu agente.",
      reasons: [
        {
          label: "Cláusula de Rescisão Paga",
          impact: "positive",
          points: 100,
          detail: `Multa de $${player.releaseClauseK}k paga à vista — mesa do clube vencida automaticamente.`,
        },
      ],
      viaReleaseClause: true,
    };
  }

  // 10. Jogador INTRANSFERÍVEL / "Não está à venda" (dinheiro 3x NÃO vence!)
  if (player.untransferable && !player.transferRequested) {
    const detail = `${seller.name} declarou ${player.ign} intransferível nesta temporada — nenhuma proposta de mercado será aceita.`;
    return {
      blocked: true,
      headline: `${player.ign} Não Está à Venda`,
      quote: `"Dinheiro nenhum tira ${player.ign} da ${seller.name} agora. Ele é peça intransferível do nosso projeto."`,
      primaryReason: detail,
      suggestion: hasPublicReleaseClause
        ? `Apenas pagando integralmente a cláusula de rescisão ($${player.releaseClauseK}k) ou aguardando o fim do contrato.`
        : "Aguarde o jogador entrar no último split de contrato (pré-contrato) ou ficar insatisfeito.",
      reasons: [{ label: "Jogador Intransferível", impact: "negative", points: -100, detail, isHardBlocker: true }],
    };
  }

  // 11. One-Club Player com boa moral (FC 26)
  if (player.oneClubPlayer && player.morale >= 60 && !player.transferRequested) {
    const detail = `${player.ign} é ídolo histórico (One-Club Player) da ${seller.name} e o clube não abre negociação.`;
    return {
      blocked: true,
      headline: "Ídolo Intocável do Clube",
      quote: `"${player.ign} representa a história da ${seller.name}. Não temos interesse em vender, seja qual for a oferta."`,
      primaryReason: detail,
      suggestion: "Busque outro alvo — ídolos leais dificilmente deixam seu clube de origem.",
      reasons: [{ label: "One-Club Player", impact: "negative", points: -100, detail, isHardBlocker: true }],
    };
  }

  // 12. Recém-contratado / Recently Joined (FC 26 Strict: bloqueio no 1º split)
  if (player.recentlyJoined && window.strictMode !== false && !player.transferListed) {
    const detail = `${player.ign} acabou de assinar com a ${seller.name} e não pode ser negociado neste split.`;
    return {
      blocked: true,
      headline: "Recém-Contratado pelo Clube Atual",
      quote: `"Acabamos de fechar com ${player.ign}. Não faz sentido negociá-lo antes mesmo de completar o split."`,
      primaryReason: detail,
      suggestion: "Acompanhe o jogador e volte a fazer proposta na próxima janela.",
      reasons: [{ label: "Recém-Contratado", impact: "negative", points: -100, detail, isHardBlocker: true }],
    };
  }

  // 13. Titular essencial no MEIO DO SPLIT (clube não desmonta a line principal no meio do campeonato)
  const isEssentialMidSplit =
    window.phase === "mid_split" &&
    !player.isSub &&
    !player.transferListed &&
    !player.transferRequested &&
    (player.ovr >= 82 || (seller.depthInTargetRole ?? 2) <= 1);

  if (isEssentialMidSplit) {
    const detail = `${seller.name} não vende o titular essencial ${player.ign} no meio do split sem reposição imediata.`;
    return {
      blocked: true,
      headline: "Titular Essencial Protegido no Meio do Split",
      quote: `"Estamos no meio do campeonato e ${player.ign} é fundamental na rota ${player.role.toUpperCase()}. Volte na offseason."`,
      primaryReason: detail,
      suggestion:
        "Tente novamente na offseason, ofereça uma troca direta na mesma rota ou acione a multa rescisória (se existir).",
      reasons: [{ label: "Titular Essencial (Meio de Split)", impact: "negative", points: -100, detail, isHardBlocker: true }],
    };
  }

  // 14. Validação de empréstimo: clube não empresta estrela titular crucial
  if (offer.dealType === "loan") {
    if (!player.isSub && player.ovr >= 82 && !player.transferListed) {
      const detail = `${seller.name} não aceita emprestar um titular de OVR ${Math.round(player.ovr)}; aceita apenas venda definitiva.`;
      return {
        blocked: true,
        headline: "Empréstimo Recusado pelo Clube",
        quote: `"${player.ign} é nosso titular principal. Só conversamos sobre venda definitiva."`,
        primaryReason: detail,
        suggestion: "Mude a modalidade da proposta para Compra Definitiva.",
        reasons: [{ label: "Titular Não Disponível p/ Empréstimo", impact: "negative", points: -80, detail, isHardBlocker: true }],
      };
    }
  }

  // 15. Validação de troca (se incluída): checa se jogador ofertado é válido para o vendedor
  if (offer.swapPlayer) {
    const swapEval = evaluateSwapCreditK({
      swapPlayer: offer.swapPlayer,
      targetPlayer: player,
      seller,
    });
    if (!swapEval.accepted) {
      return {
        blocked: true,
        headline: "Troca Rejeitada pelo Clube Vendedor",
        quote: `"Não temos interesse em incluir ${offer.swapPlayer.ign} nessa negociação. ${swapEval.reason}"`,
        primaryReason: swapEval.reason,
        suggestion: "Retire o jogador da troca ou ofereça um atleta compatível com a carência do vendedor.",
        reasons: [{ label: "Troca Recusada", impact: "negative", points: -60, detail: swapEval.reason, isHardBlocker: true }],
      };
    }
  }

  return { blocked: false, headline: "", quote: "", primaryReason: "", suggestion: "", reasons };
}

/**
 * Verifica TODOS os bloqueios duros da Mesa 2 (Contrato do Jogador) que dinheiro NÃO vence.
 */
export function checkPlayerHardBlockers(params: {
  player: NegotiationPlayer;
  buyer: NegotiationClub;
  seller: NegotiationClub | null;
  offer: PlayerOfferInput;
  expectedRole: SquadRole;
  agreedClubUpfrontK: number;
  isImportForBuyer: boolean;
  isLoan: boolean;
  loanWageSplitPct?: number;
}): HardBlockerCheck {
  const {
    player,
    buyer,
    seller,
    offer,
    expectedRole,
    agreedClubUpfrontK,
    isImportForBuyer,
    isLoan,
    loanWageSplitPct = 100,
  } = params;

  const isFree = !seller || player.contractSplits <= 0;
  const departure = assessWantsToLeave(player, seller);

  // 1. Limite de imports (também checado aqui para agentes livres!)
  if (isImportForBuyer && !buyer.currentRoleStarterIsImport && buyer.currentImports >= buyer.importCap) {
    const detail = `A ${buyer.name} já atingiu o limite de ${buyer.importCap} imports titulares na ${buyer.region}.`;
    return {
      blocked: true,
      headline: "Limite de Imports Estourado",
      quote: "A liga não permite registrar mais um estrangeiro titular nesse elenco.",
      primaryReason: detail,
      suggestion: "Libere uma vaga de import no elenco titular antes de assinar.",
      reasons: [{ label: "Limite de Imports", impact: "negative", points: -100, detail, isHardBlocker: true }],
    };
  }

  // 2. Orçamento de SALÁRIOS separado do orçamento de transferências (FC 26)
  const effectiveWageCost = isLoan
    ? Math.round((offer.salaryK * loanWageSplitPct) / 100)
    : offer.salaryK;
  const projectedPayroll = buyer.currentPayrollK + effectiveWageCost;
  if (projectedPayroll > buyer.wageBudgetCapK) {
    const overK = Math.round(projectedPayroll - buyer.wageBudgetCapK);
    const detail = `Este salário eleva a folha para $${projectedPayroll}k, estourando o teto salarial de $${buyer.wageBudgetCapK}k em $${overK}k.`;
    return {
      blocked: true,
      headline: "Teto da Folha Salarial Estourado",
      quote: "A diretoria financeira bloqueou o contrato por exceder o orçamento de salários do clube.",
      primaryReason: detail,
      suggestion: "Reduza o salário fixo (compense com luvas/bônus por título), venda atletas ou realoque orçamento para salários.",
      reasons: [{ label: "Folha Salarial Estourada", impact: "negative", points: -100, detail, isHardBlocker: true }],
    };
  }

  // 3. Caixa de transferências (taxa + luvas + comissão do agente)
  const agentFeeK = Math.round(((offer.salaryK * offer.splits + offer.signingBonusK) * offer.agentFeePct) / 100);
  const totalUpfrontK = agreedClubUpfrontK + offer.signingBonusK + agentFeeK;
  if (totalUpfrontK > buyer.transferBudgetK) {
    const detail = `Total à vista (taxa + luvas + comissão de $${agentFeeK}k = $${totalUpfrontK}k) supera o caixa disponível ($${buyer.transferBudgetK}k).`;
    return {
      blocked: true,
      headline: "Caixa Insuficiente para Luvas e Comissão",
      quote: "O clube não possui saldo à vista para cobrir taxa de transferência, luvas e comissão do agente.",
      primaryReason: detail,
      suggestion: "Reduza as luvas à vista ou negocie uma taxa menor com o clube vendedor.",
      reasons: [{ label: "Caixa Insuficiente", impact: "negative", points: -100, detail, isHardBlocker: true }],
    };
  }

  // 4. Escudo de Elite da Série A (Decreto Riot Global / regra do simulador): OVR 83+ recusa Série B
  if (buyer.isSerieB && player.ovr >= 83) {
    const detail = `${player.ign} (OVR ${Math.round(player.ovr)}) não aceita jogar na Série B — prioriza ligas Tier 1.`;
    return {
      blocked: true,
      headline: "Estrela Recusa a Série B",
      quote: `"Com todo respeito à ${buyer.name}, não vou jogar a Série B neste nível da minha carreira — nem pelo triplo do salário."`,
      primaryReason: detail,
      suggestion: "Conquiste o acesso à Série A ou mire jogadores até OVR 82.",
      reasons: [{ label: "Escudo Série A (OVR 83+)", impact: "negative", points: -100, detail, isHardBlocker: true }],
    };
  }

  // 5. Papel prometido INCOMPATÍVEL com o OVR (CRITÉRIO DE ACEITE CRÍTICO!)
  // Estrela de OVR alto (>= 85) rejeita rotação, reserva ou promessa QUALQUER QUE SEJA O SALÁRIO.
  const offeredRank = SQUAD_ROLE_RANK[offer.promisedRole];
  const expectedRank = SQUAD_ROLE_RANK[expectedRole];
  const starRefusesRotation =
    (player.ovr >= 85 && offeredRank <= SQUAD_ROLE_RANK.rotation) ||
    (expectedRole === "crucial" && offeredRank <= SQUAD_ROLE_RANK.rotation) ||
    (player.ovr >= 78 && offeredRank <= SQUAD_ROLE_RANK.sporadic);

  if (starRefusesRotation) {
    const detail = `${player.ign} (OVR ${Math.round(player.ovr)}) exige papel de ${SQUAD_ROLE_LABEL[expectedRole]} e rejeita "${SQUAD_ROLE_LABEL[offer.promisedRole]}", independentemente do salário.`;
    return {
      blocked: true,
      headline: "Papel no Elenco Inaceitável",
      quote: `"Não é uma questão de dinheiro. Com ${Math.round(player.ovr)} de OVR eu não saio para ser ${SQUAD_ROLE_LABEL[offer.promisedRole]} — quero status de ${SQUAD_ROLE_LABEL[expectedRole]}."`,
      primaryReason: detail,
      suggestion: `Eleve o papel prometido para pelo menos "${SQUAD_ROLE_LABEL[expectedRole === "crucial" ? "crucial" : "important"]}".`,
      reasons: [{ label: "Papel Incompatível com OVR", impact: "negative", points: -100, detail, isHardBlocker: true }],
    };
  }

  // 6. Estrela recusa queda drástica de liga/prestígio (mesmo com clubes de acordo!)
  if (!isFree && seller && !departure.wantsToLeave) {
    const prestigeDiff = buyer.leaguePrestige - seller.leaguePrestige;
    if (player.ovr >= 86 && prestigeDiff <= -16 && (buyer.goldenRoadCount ?? 0) === 0 && buyer.strength < 85) {
      const sellerDisplay = seller.region === "BR" ? "CBLOL" : seller.region;
      const buyerDisplay = buyer.region === "BR" ? "CBLOL" : buyer.region;
      const fromLeague = sellerDisplay === "CBLOL" ? `o ${sellerDisplay}` : `a ${sellerDisplay}`;
      const toLeague = buyerDisplay === "CBLOL" ? `pelo ${buyerDisplay}` : `pela ${buyerDisplay}`;
      const detail = `${player.ign} (OVR ${Math.round(player.ovr)}) não troca ${fromLeague} ${toLeague} sem um elenco de nível mundial.`;
      return {
        blocked: true,
        headline: "Recusa por Diferença de Prestígio da Liga",
        quote: `"Agradeço o esforço da ${buyer.name}, mas nesta fase da carreira não vou trocar ${fromLeague} ${toLeague}."`,
        primaryReason: detail,
        suggestion: "Eleve a força/títulos do elenco ou mire estrelas insatisfeitas/em fim de contrato.",
        reasons: [{ label: "Queda de Prestígio da Liga", impact: "negative", points: -100, detail, isHardBlocker: true }],
      };
    }
  }

  // 7. Vestiário em crise profunda para estrela
  if (player.ovr >= 82 && buyer.culture < 36 && buyer.titles === 0) {
    const detail = `A cultura de vestiário da ${buyer.name} (${buyer.culture}/100) está em crise — estrelas evitam assinar.`;
    return {
      blocked: true,
      headline: "Vestiário em Crise Afasta o Jogador",
      quote: `"Ouvi relatos ruins sobre o ambiente interno da ${buyer.name}. Preciso de estabilidade esportiva para assinar."`,
      primaryReason: detail,
      suggestion: "Recupere a cultura do vestiário com vitórias ou um psicólogo esportivo antes de abordar estrelas.",
      reasons: [{ label: "Crise de Vestiário", impact: "negative", points: -100, detail, isHardBlocker: true }],
    };
  }

  // Aviso leve se papel está 1 degrau abaixo do esperado (não é hard block, será pontuado)
  const reasons: NegotiationReason[] = [];
  if (offeredRank < expectedRank) {
    reasons.push({
      label: "Papel Abaixo do Esperado",
      impact: "negative",
      points: -14,
      detail: `Esperava papel de ${SQUAD_ROLE_LABEL[expectedRole]}, mas recebeu ${SQUAD_ROLE_LABEL[offer.promisedRole]}.`,
    });
  }

  return { blocked: false, headline: "", quote: "", primaryReason: "", suggestion: "", reasons };
}

/**
 * Avalia promessas contratuais ao fim de um split (papel prometido, garantia de titularidade e bônus de título).
 * Promessas descumpridas derrubam moral, afetam reputação do manager e podem gerar pedido de saída.
 */
export function evaluateContractPromises(params: {
  players: Array<{
    id: string;
    ign: string;
    ovr: number;
    isSub: boolean;
    morale: number;
    activePromise?: ContractPromise;
  }>;
  teamWonTitle: boolean;
  teamHighestOvr: number;
}): PromiseEvaluationResult[] {
  const { players, teamWonTitle, teamHighestOvr } = params;
  const results: PromiseEvaluationResult[] = [];

  for (const p of players) {
    const promise = p.activePromise;
    if (!promise || promise.splitsRemaining <= 0) continue;

    const titleBonusPaidK = teamWonTitle && promise.titleBonusK > 0 ? promise.titleBonusK : 0;

    // Checa se promessa de titularidade / papel foi quebrada
    const promisedStarter =
      promise.starterGuarantee ||
      promise.promisedRole === "crucial" ||
      promise.promisedRole === "important";

    if (promisedStarter && p.isSub) {
      const severe = promise.promisedRole === "crucial" || promise.starterGuarantee;
      results.push({
        playerId: p.id,
        playerIgn: p.ign,
        status: "breached",
        moraleDelta: severe ? -22 : -14,
        reputationDelta: severe ? -4 : -2,
        triggersTransferRequest: severe || p.morale <= 55,
        titleBonusPaidK,
        headline: `Promessa Quebrada: ${p.ign} revoltado no banco`,
        detail: `${p.ign} assinou com promessa de ${SQUAD_ROLE_LABEL[promise.promisedRole]}${
          promise.starterGuarantee ? " e garantia de titularidade" : ""
        }, mas terminou o split como reserva.`,
      });
      continue;
    }

    // Estrela (crucial) cujo OVR caiu muito abaixo do protagonista do time não gera quebra, apenas aviso se sem jogos
    if (promise.promisedRole === "crucial" && !p.isSub && p.ovr < teamHighestOvr - 12 && !teamWonTitle) {
      results.push({
        playerId: p.id,
        playerIgn: p.ign,
        status: "warning",
        moraleDelta: -4,
        reputationDelta: 0,
        triggersTransferRequest: false,
        titleBonusPaidK,
        headline: `Cobrança de Papel: ${p.ign}`,
        detail: `${p.ign} espera continuar como peça central do projeto no próximo split.`,
      });
      continue;
    }

    // Promessa cumprida!
    results.push({
      playerId: p.id,
      playerIgn: p.ign,
      status: "fulfilled",
      moraleDelta: teamWonTitle ? 10 : 5,
      reputationDelta: 1,
      triggersTransferRequest: false,
      titleBonusPaidK,
      headline: `Promessa Cumprida com ${p.ign}`,
      detail: `Papel de ${SQUAD_ROLE_LABEL[promise.promisedRole]} respeitado${
        titleBonusPaidK > 0 ? ` e bônus de título ($${titleBonusPaidK}k) pago.` : "."
      }`,
    });
  }

  return results;
}
