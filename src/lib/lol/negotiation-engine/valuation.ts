/**
 * Fonte ÚNICA de avaliação de valor de mercado, salário justo, valor pedido pelo clube,
 * papel esperado no elenco e relatório de olheiro (com margem de erro determinística).
 */

import type { PlayerRole } from "../types";
import { createSeededRng, hashSeed } from "./rng";
import type {
  NegotiationClub,
  NegotiationMode,
  NegotiationPlayer,
  PotentialTag,
  ScoutReport,
  SquadRole,
} from "./types";

/**
 * Multiplicador posicional leve (análogo ao FC 26, onde posições de carry ofensivo
 * — Mid/ADC no LoL — carregam leve ágio de mercado sobre Support/Top no mesmo OVR).
 */
export function getRoleMarketMultiplier(role: PlayerRole): number {
  switch (role) {
    case "mid":
      return 1.09;
    case "adc":
      return 1.06;
    case "jungle":
      return 1.03;
    case "top":
      return 0.99;
    case "support":
      return 0.94;
  }
}

/**
 * Tag de potencial estilo EA SPORTS FC 26 (GTN Scouting para jovens <= 22 anos).
 */
export function getPotentialTag(age: number, potential: number): PotentialTag {
  if (age >= 23) return "Consolidado";
  if (potential >= 91) return "Talento Geracional";
  if (potential >= 86) return "Promessa Empolgante";
  if (potential >= 80) return "Grande Potencial";
  return "Consolidado";
}

/**
 * Salário justo unificado ($k).
 * - Em `mode === "simulator"`: valor em $k por split (escala histórica do simulador: 45k..850k+).
 * - Em `mode === "career"`: valor em $k por rodada (~1/10 do split: 6k..120k+).
 */
export function computeUnifiedFairSalaryK(params: {
  ovr: number;
  age: number;
  potential: number;
  role: PlayerRole;
  leaguePrestige: number;
  clubPrestige?: number;
  isImportPremium?: boolean;
  mode: NegotiationMode;
}): number {
  const {
    ovr,
    age,
    potential,
    role,
    leaguePrestige,
    clubPrestige = 55,
    isImportPremium = false,
    mode,
  } = params;

  // Base de salário por split (em $k) — suporta saves sem teto de OVR (100+)
  let splitSalary = 60;
  if (ovr >= 100) {
    splitSalary = 850 + Math.round((ovr - 100) * 12);
  } else if (ovr >= 90) {
    splitSalary = 500 + (ovr - 90) * 35;
  } else if (ovr >= 84) {
    splitSalary = 280 + (ovr - 84) * 32;
  } else if (ovr >= 78) {
    splitSalary = 160 + (ovr - 78) * 19;
  } else if (ovr >= 70) {
    splitSalary = 90 + (ovr - 70) * 8.5;
  } else {
    splitSalary = 45 + Math.max(0, ovr - 50) * 2.1;
  }

  // Prêmio de potencial jovem (sub-21 com potencial alto já pede salário de aposta séria)
  const potUpside = Math.max(0, potential - ovr);
  if (age <= 21 && potUpside >= 4) {
    splitSalary *= 1 + Math.min(0.16, potUpside * 0.015);
  } else if (age >= 28) {
    splitSalary *= 0.92;
  }

  // Prestígio da liga e do clube + peso da função
  const leagueFactor = 0.82 + (Math.max(40, Math.min(100, leaguePrestige)) - 40) * 0.0055; // ~0.82..1.15
  const clubFactor = 0.94 + (Math.max(30, Math.min(100, clubPrestige)) - 30) * 0.0018;
  splitSalary *= leagueFactor * clubFactor * getRoleMarketMultiplier(role);

  if (isImportPremium) {
    splitSalary *= 1.35;
  }

  if (mode === "career") {
    // Na Carreira o salário é pago POR RODADA (~10 rodadas por split)
    const perRound = splitSalary / 9.2;
    return Math.max(6, Math.round(perRound));
  }

  return Math.max(40, Math.round(splitSalary / 5) * 5);
}

/**
 * Valor de mercado justo unificado ($k à vista) para compra definitiva.
 * Considera OVR, potencial, idade, splits restantes de contrato, liga, função e prestígio do clube.
 * Para jogadores sem contrato (`contractSplits <= 0`), o valor de transferência é 0.
 */
export function computeUnifiedMarketValueK(params: {
  ovr: number;
  age: number;
  potential: number;
  role: PlayerRole;
  contractSplits: number;
  leaguePrestige: number;
  clubPrestige?: number;
  isSub?: boolean;
  mode: NegotiationMode;
}): number {
  const {
    ovr,
    age,
    potential,
    role,
    contractSplits,
    leaguePrestige,
    clubPrestige = 55,
    isSub = false,
    mode,
  } = params;

  if (contractSplits <= 0) return 0;

  const splitSalary = computeUnifiedFairSalaryK({
    ovr,
    age,
    potential,
    role,
    leaguePrestige,
    clubPrestige,
    mode: "simulator",
  });

  // Base proporcional ao salário anual + curva de contrato (1..4 splits)
  const contractFactor = 0.72 + Math.min(4, contractSplits) * 0.52; // 1.24 (1 split) .. 2.80 (4 splits)

  // Curva de idade/potencial inspirada no FC 26 (adaptada ao ciclo do LoL)
  let agePotMult = 1.0;
  if (age <= 20) agePotMult = 1.22;
  else if (age <= 22) agePotMult = 1.12;
  else if (age >= 28) agePotMult = 0.72;
  else if (age >= 26) agePotMult = 0.86;

  const potGap = Math.max(0, potential - ovr);
  if (age <= 22 && potGap >= 3) {
    agePotMult += Math.min(0.32, potGap * 0.032);
  }

  const subFactor = isSub ? 0.55 : 1.0;
  let valueK = splitSalary * contractFactor * agePotMult * subFactor;

  // Escala do Modo Carreira (~0.85x para caber na economia de caixa por rodada)
  if (mode === "career") {
    valueK *= 0.85;
  }

  return Math.max(40, Math.round(valueK / 10) * 10);
}

/**
 * Calcula o valor pedido (Asking Price) do clube vendedor — diverge do Valor de Mercado
 * conforme importância no elenco, falta de reposição, status transferListed, hostilidade
 * e pressão do prazo (exatamente como no EA SPORTS FC 26).
 */
export function computeClubAskingPriceK(params: {
  player: NegotiationPlayer;
  seller: NegotiationClub | null;
  fairMarketValueK: number;
  deadlineUrgency: number;
  isMidSplit: boolean;
}): number {
  const { player, seller, fairMarketValueK, deadlineUrgency, isMidSplit } = params;
  if (!seller || player.contractSplits <= 0 || fairMarketValueK <= 0) return 0;

  let mult = 1.05;

  // Jogador listado para venda reduz poder de barganha do clube (FC 26)
  if (player.transferListed) {
    mult -= 0.22;
  }
  // Jogador pediu transferência (quer sair) pressiona o clube a negociar
  if (player.transferRequested) {
    mult -= 0.12;
  }
  // Estrela / titular crucial custa ágio elevado
  if (!player.isSub && player.ovr >= 88) {
    mult += 0.28;
  } else if (!player.isSub && player.ovr >= 82) {
    mult += 0.16;
  }
  // Pouca profundidade na posição (sem reserva na rota) encarece saída
  if (!player.isSub && (seller.depthInTargetRole ?? 2) <= 1) {
    mult += 0.22;
  }
  // Último split de contrato derruba pedida (risco de sair de graça)
  if (player.contractSplits === 1) {
    mult -= 0.24;
  }
  // Meio de split encarece tirar titular
  if (isMidSplit && !player.isSub) {
    mult += 0.18;
  }
  // Pressão de Deadline Day encarece reposição de última hora
  if (deadlineUrgency >= 0.7 && !player.transferListed) {
    mult += 0.12 * deadlineUrgency;
  }
  // Hostilidade / rivalidade histórica
  const hostility = seller.hostilityLevel ?? 0;
  if (hostility >= 3) mult += 0.75;
  else if (hostility === 2) mult += 0.45;
  else if (hostility === 1) mult += 0.22;
  else if (seller.isDirectRival) mult += 0.25;

  // Taxa de luxo da Riot Global
  const riotTax = seller.riotTaxMultiplier ?? 1;
  mult *= Math.max(1, riotTax);

  const raw = Math.round((fairMarketValueK * Math.max(0.55, mult)) / 10) * 10;

  // Se existe cláusula de rescisão pública menor que a pedida emocional, o teto efetivo é a cláusula
  if (typeof player.releaseClauseK === "number" && player.releaseClauseK > 0) {
    return Math.min(raw, player.releaseClauseK);
  }
  return Math.max(40, raw);
}

/**
 * Calcula o papel esperado pelo jogador no elenco comprador comparando seu OVR
 * ao titular atual da mesma rota e à média dos titulares do clube (anti-exploit FC 26).
 */
export function computeExpectedSquadRole(
  player: NegotiationPlayer,
  buyer: NegotiationClub,
): SquadRole {
  const starterOvr = buyer.currentRoleStarterOvr;
  const teamAvg = buyer.avgStarterOvr;
  const diffVsStarter = starterOvr > 0 ? player.ovr - starterOvr : 6;
  const diffVsTeam = player.ovr - teamAvg;

  if (player.ovr >= 87 || (diffVsStarter >= 4 && diffVsTeam >= 3)) {
    return "crucial";
  }
  if (player.ovr >= 78 || diffVsStarter >= 0 || diffVsTeam >= -2) {
    return "important";
  }
  if (player.age <= 20 && player.potential >= 80 && diffVsStarter < -3) {
    return "prospect";
  }
  if (diffVsStarter >= -5) {
    return "rotation";
  }
  return "sporadic";
}

/**
 * Calcula o relatório determinístico do Olheiro (GTN Scouting + Fog of War do FC 26).
 * Quanto maior o `scoutRating` (0..97), menor a margem de erro sobre OVR, potencial e valores.
 */
export function computeScoutReport(params: {
  player: NegotiationPlayer;
  buyer: NegotiationClub;
  askingPriceK: number;
  fairSalaryK: number;
  seed: string | number;
}): ScoutReport {
  const { player, buyer, askingPriceK, fairSalaryK, seed } = params;
  const scoutRating = Math.max(0, Math.min(99, buyer.scoutRating ?? 0));

  // Margem de erro determinística conforme qualidade do olheiro
  let ovrMargin = 6;
  let potentialMargin = 8;
  let valueNoisePct = 0.24;
  let accuracyLabel: ScoutReport["accuracyLabel"] = "Neblina";

  if (scoutRating >= 90) {
    ovrMargin = 0;
    potentialMargin = 1;
    valueNoisePct = 0.04;
    accuracyLabel = "Exato";
  } else if (scoutRating >= 78) {
    ovrMargin = 1;
    potentialMargin = 2;
    valueNoisePct = 0.09;
    accuracyLabel = "Confiável";
  } else if (scoutRating >= 65) {
    ovrMargin = 3;
    potentialMargin = 4;
    valueNoisePct = 0.15;
    accuracyLabel = "Aproximado";
  } else if (scoutRating > 0) {
    ovrMargin = 4;
    potentialMargin = 6;
    valueNoisePct = 0.2;
    accuracyLabel = "Aproximado";
  }

  const rng = createSeededRng(hashSeed(`scout:${seed}:${player.id}:${buyer.id}:${scoutRating}`));
  const ovrBias = ovrMargin > 0 ? rng.int(-ovrMargin, ovrMargin) : 0;
  const potBias = potentialMargin > 0 ? rng.int(-potentialMargin, potentialMargin) : 0;

  const estimatedOvr = Math.max(40, Math.round(player.ovr + ovrBias));
  const ovrMin = Math.max(40, Math.round(player.ovr - ovrMargin));
  const ovrMax = Math.round(player.ovr + ovrMargin);

  const truePot = Math.max(player.ovr, player.potential);
  const estimatedPotential = Math.max(estimatedOvr, Math.round(truePot + potBias));
  const potentialMin = Math.max(ovrMin, Math.round(truePot - potentialMargin));
  const potentialMax = Math.round(truePot + potentialMargin);

  const askingMin = Math.max(0, Math.round((askingPriceK * (1 - valueNoisePct)) / 10) * 10);
  const askingMax = Math.max(askingMin, Math.round((askingPriceK * (1 + valueNoisePct)) / 10) * 10);

  const salMin = Math.max(1, Math.round(fairSalaryK * (1 - valueNoisePct)));
  const salMax = Math.max(salMin, Math.round(fairSalaryK * (1 + valueNoisePct)));

  return {
    scoutRating,
    estimatedOvr,
    ovrMin,
    ovrMax,
    ovrMargin,
    estimatedPotential,
    potentialMin,
    potentialMax,
    potentialMargin,
    potentialTag: getPotentialTag(player.age, truePot),
    askingRangeK: { min: askingMin, max: askingMax },
    expectedSalaryRangeK: { min: salMin, max: salMax },
    accuracyLabel,
  };
}

/**
 * Calcula o valor efetivo de um jogador ofertado em troca (Swap) aos olhos do clube vendedor.
 */
export function evaluateSwapCreditK(params: {
  swapPlayer: {
    ovr: number;
    marketValueK: number;
    role: PlayerRole;
    isImportForSeller: boolean;
    willingToJoinSeller: boolean;
  };
  targetPlayer: NegotiationPlayer;
  seller: NegotiationClub;
}): { accepted: boolean; creditK: number; reason: string } {
  const { swapPlayer, targetPlayer, seller } = params;

  if (!swapPlayer.willingToJoinSeller) {
    return {
      accepted: false,
      creditK: 0,
      reason: "O jogador ofertado em troca recusou se transferir para o clube vendedor.",
    };
  }

  // Checa limite de imports do vendedor se o jogador oferecido for import e o vendido não for
  if (swapPlayer.isImportForSeller && seller.currentImports >= seller.importCap) {
    return {
      accepted: false,
      creditK: 0,
      reason: `A troca violaria o limite de imports (${seller.importCap}) do clube vendedor.`,
    };
  }

  // Clube vendedor só valoriza troca que faça sentido esportivo (mesma rota ou nível competitivo próximo)
  const sameRole = swapPlayer.role === targetPlayer.role;
  const ovrGap = swapPlayer.ovr - targetPlayer.ovr;
  if (!sameRole && swapPlayer.ovr < seller.avgStarterOvr - 4) {
    return {
      accepted: false,
      creditK: 0,
      reason: `O clube vendedor não tem interesse técnico em um ${swapPlayer.role.toUpperCase()} de OVR ${Math.round(swapPlayer.ovr)}.`,
    };
  }
  if (sameRole && ovrGap < -10) {
    return {
      accepted: false,
      creditK: 0,
      reason: `Queda técnica grande demais (${Math.round(swapPlayer.ovr)} vs ${Math.round(targetPlayer.ovr)} OVR) para aceitar a troca.`,
    };
  }

  const fitFactor = sameRole ? 0.9 : 0.72;
  const creditK = Math.max(0, Math.round((swapPlayer.marketValueK * fitFactor) / 10) * 10);
  return {
    accepted: true,
    creditK,
    reason: sameRole
      ? `Reposição direta na rota ${swapPlayer.role.toUpperCase()} avaliada em $${creditK}k.`
      : `Peça útil para o elenco vendedor avaliada em $${creditK}k.`,
  };
}

/**
 * Calcula o teto de cláusula de rescisão do jogador no novo contrato conforme o tier escolhido.
 * FC 26: 2x–3x o valor de mercado é a faixa padrão/alta; baixa deixa vulnerável mas atrai jovens.
 */
export function computeContractReleaseClauseK(
  fairMarketValueK: number,
  tier: "none" | "low" | "standard" | "high",
  fallbackSalaryK = 100,
): number | undefined {
  if (tier === "none") return undefined;
  const base = Math.max(fairMarketValueK, fallbackSalaryK * 2.5);
  const mult = tier === "low" ? 1.4 : tier === "standard" ? 2.1 : 2.9;
  return Math.max(80, Math.round((base * mult) / 10) * 10);
}
