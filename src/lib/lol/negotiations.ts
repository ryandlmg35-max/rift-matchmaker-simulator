import type { Championship, GameId, Player, Team } from "./types";
import { effectiveRating, ensureRoster, pickStarters, playerOverall } from "./players";
import { getPlayerSalary, isPlayerImport } from "./transfers";

export type PromisedRole = "franchise" | "starter" | "rotation";
export type ProjectPitch =
  | "worlds_title"
  | "local_dominance"
  | "youth_protagonism"
  | "high_investment";
export type ReleaseClauseTier = "low" | "standard" | "high";
export type SellStance = "flexible" | "firm" | "ultimatum";

export type PlayerPersonalityId =
  | "title_hunter"
  | "franchise_ego"
  | "rising_ambition"
  | "loyal_veteran"
  | "money_driven";

export interface PlayerNegotiationProfile {
  id: PlayerPersonalityId;
  label: string;
  badge: string;
  summary: string;
  priorities: string[];
  moneyWeight: number; // Quanto o dinheiro sozinho pesa (0.35..0.85)
}

export interface BuyOfferPackage {
  offeredBuyoutK: number;
  sellOnPct: 0 | 10 | 20;
  clubTitleBonusK: 0 | 200 | 500;
  offeredSalaryK: number;
  offeredSplits: number;
  offeredSignOnBonusK: number;
  promisedRole: PromisedRole;
  projectPitch: ProjectPitch;
  starterGuaranteeClause: boolean;
  titleSalaryBonusClause: boolean;
  releaseClauseTier: ReleaseClauseTier;
}

export interface BuyNegotiationBreakdown {
  clubOk: boolean;
  roleOk: boolean;
  projectOk: boolean;
  clausesOk: boolean;
  financeOk: boolean;
}

export interface BuyNegotiationEvaluation {
  decision: "accept" | "counter" | "reject" | "walkout";
  speaker: "Clube Vendedor" | "Agente & Jogador";
  mood: string;
  quote: string;
  reasoning: string;
  nextPatience: number;
  score: number;
  breakdown: BuyNegotiationBreakdown;
  counterOffer?: {
    buyoutK: number;
    salaryK: number;
    splits: number;
    signOnBonusK: number;
    promisedRole: PromisedRole;
    starterGuaranteeClause: boolean;
  };
}

export interface NegotiationLogEntry {
  id: string;
  round: number;
  actor: "user" | "agent" | "club";
  speakerName: string;
  text: string;
  meta?: string;
}

export interface InterestedBuyerClub {
  teamName: string;
  teamTag: string;
  teamLogo?: string;
  region: string;
  strength: number;
  initialOfferK: number;
  maxWillingK: number;
  urgency: "alta" | "media" | "baixa";
  reason: string;
}

export interface SellCounterPackage {
  askingPriceK: number;
  sellOnPct: 0 | 10 | 20;
  performanceBonusK: 0 | 150 | 300;
  stance: SellStance;
}

export interface SellNegotiationEvaluation {
  decision: "accept" | "counter" | "walkout";
  mood: string;
  gmQuote: string;
  reasoning: string;
  nextPatience: number;
  nextOfferK: number;
}

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function getPlayerNegotiationProfile(
  player: Player,
  ovr: number,
  isFree: boolean,
): PlayerNegotiationProfile {
  const age = player.age ?? 22;
  const clutch = player.attrs?.clutch ?? 70;
  const mentality = player.attrs?.mentality ?? 70;
  const h = hashStr(`${player.ign}:${player.role}`);

  if (age <= 21 && ovr >= 76) {
    return {
      id: "rising_ambition",
      label: "Jovem Ambicioso",
      badge: "🚀 Promessa",
      summary: "Quer minutos garantidos, espaço para brilhar e não aceita ficar preso em contrato longo sem protagonismo.",
      priorities: [
        "Papel de Titular ou Protagonista",
        "Projeto de Desenvolvimento / Competitivo",
        "Cláusula de titularidade ou saída acessível",
      ],
      moneyWeight: 0.45,
    };
  }

  if (ovr >= 88 && (clutch >= 84 || age >= 24)) {
    return {
      id: "title_hunter",
      label: "Caçador de Títulos",
      badge: "🏆 Ambicioso",
      summary: "Dinheiro sozinho não o convence: exige um clube competitivo, bônus por título e papel central no elenco.",
      priorities: [
        "Projeto de Título Mundial / Dominância",
        "Clube com elenco forte ou histórico vencedor",
        "Bônus por título e garantia de titularidade",
      ],
      moneyWeight: 0.35,
    };
  }

  if (ovr >= 84 && h % 3 === 0) {
    return {
      id: "franchise_ego",
      label: "Estrela de Ego Alto",
      badge: "👑 Estrela",
      summary: "Quer ser tratado como o rosto da organização. Recusa imediatamente qualquer oferta que o coloque em rotação.",
      priorities: [
        "Status de Estrela / Franchise Player",
        "Salário acima da média + Luvas",
        "Garantia de titularidade em contrato",
      ],
      moneyWeight: 0.55,
    };
  }

  if (!isFree && (mentality >= 82 || age >= 26) && h % 2 === 0) {
    return {
      id: "loyal_veteran",
      label: "Leal ao Clube Atual",
      badge: "🛡️ Leal",
      summary: "Está confortável onde joga. Para sair, exige respeito ao clube atual, projeto sério e segurança contratual.",
      priorities: [
        "Contrato estável (2+ splits)",
        "Projeto esportivo sólido e respeito na multa",
        "Papel de Titular Absoluto",
      ],
      moneyWeight: 0.4,
    };
  }

  return {
    id: "money_driven",
    label: "Foco Financeiro",
    badge: "💰 Pragmático",
    summary: "Valoriza salário alto, luvas à vista e estabilidade, mas ainda exige papel coerente com seu nível.",
    priorities: [
      "Salário competitivo + Luvas à vista",
      "Segurança contratual (2–3 splits)",
      "Papel coerente com seu OVR",
    ],
    moneyWeight: 0.78,
  };
}

/**
 * Avalia uma rodada da mesa de negociação de COMPRA (Clube Vendedor + Agente/Jogador).
 * Dinheiro sozinho tem retorno decrescente — papel, projeto e cláusulas realmente importam!
 */
export function evaluateBuyNegotiationRound(params: {
  player: Player;
  ovr: number;
  marketSalaryK: number;
  baseBuyoutK: number;
  isFree: boolean;
  originTeamName: string;
  buyerTeamName: string;
  buyerStrength: number;
  buyerTitles: number;
  buyerIsSerieB: boolean;
  buyerGoldenRoadCount?: number;
  reluctanceReason?: string;
  offer: BuyOfferPackage;
  round: number;
  currentPatience: number;
}): BuyNegotiationEvaluation {
  const {
    player,
    ovr,
    marketSalaryK,
    baseBuyoutK,
    isFree,
    originTeamName,
    buyerTeamName,
    buyerStrength,
    buyerTitles,
    buyerIsSerieB,
    buyerGoldenRoadCount = 0,
    reluctanceReason,
    offer,
    round,
    currentPatience,
  } = params;

  const profile = getPlayerNegotiationProfile(player, ovr, isFree);

  // 1) AVALIAÇÃO DO CLUBE VENDEDOR (multa + % revenda + bônus por título)
  let clubOk = true;
  let requiredBuyoutK = baseBuyoutK;
  if (!isFree && baseBuyoutK > 0) {
    const sellOnCredit = Math.round(baseBuyoutK * (offer.sellOnPct / 100) * 0.65);
    const titleBonusCredit = Math.round(offer.clubTitleBonusK * 0.45);
    const effectiveClubOffer = offer.offeredBuyoutK + sellOnCredit + titleBonusCredit;
    // Clube vendedor aceita se o pacote efetivo atingir >= 92% da multa (ou >= 86% na rodada 3+)
    const clubThreshold = Math.round(baseBuyoutK * (round >= 3 ? 0.88 : 0.94));
    requiredBuyoutK = Math.max(
      Math.round(baseBuyoutK * 0.7),
      clubThreshold - sellOnCredit - titleBonusCredit,
    );
    clubOk = effectiveClubOffer >= clubThreshold;

    if (!clubOk) {
      const ratio = effectiveClubOffer / Math.max(1, baseBuyoutK);
      const patienceHit = ratio < 0.65 ? 35 : ratio < 0.8 ? 22 : 14;
      const nextPatience = Math.max(0, currentPatience - patienceHit);
      if (nextPatience <= 0) {
        return {
          decision: "walkout",
          speaker: "Clube Vendedor",
          mood: "Irritado",
          quote: `Chega. A ${originTeamName} não vai liberar ${player.ign} por migalhas. Encerramos as conversas por aqui.`,
          reasoning: "A diretoria do clube vendedor perdeu a paciência com propostas muito abaixo da multa.",
          nextPatience: 0,
          score: 20,
          breakdown: {
            clubOk: false,
            roleOk: true,
            projectOk: true,
            clausesOk: true,
            financeOk: false,
          },
        };
      }
      return {
        decision: "counter",
        speaker: "Clube Vendedor",
        mood: ratio < 0.75 ? "Rígido" : "Negociando",
        quote:
          ratio < 0.75
            ? `A ${originTeamName} não libera ${player.ign} por $${offer.offeredBuyoutK}k. Sem melhorar o valor à vista (ou incluir % de revenda e bônus), não há conversa.`
            : `Estamos quase lá na liberação de ${player.ign}. Se a ${buyerTeamName} subir o pagamento para $${requiredBuyoutK}k${
                offer.sellOnPct === 0 ? " (ou oferecer 10–20% de revenda futura)" : ""
              }, liberamos o jogador para assinar.`,
        reasoning: `Pacote ao clube vendedor cobriu ${Math.round(ratio * 100)}% do valor exigido pela ${originTeamName}.`,
        nextPatience,
        score: Math.round(ratio * 70),
        breakdown: {
          clubOk: false,
          roleOk: offer.promisedRole !== "rotation" || ovr < 78,
          projectOk: true,
          clausesOk: true,
          financeOk: offer.offeredSalaryK >= marketSalaryK * 0.95,
        },
        counterOffer: {
          buyoutK: requiredBuyoutK,
          salaryK: Math.max(offer.offeredSalaryK, marketSalaryK),
          splits: offer.offeredSplits,
          signOnBonusK: offer.offeredSignOnBonusK,
          promisedRole: ovr >= 86 ? "franchise" : "starter",
          starterGuaranteeClause: ovr >= 82 ? true : offer.starterGuaranteeClause,
        },
      };
    }
  }

  // 2) AVALIAÇÃO DO PAPEL PROMETIDO (Hard check para estrelas!)
  let roleScore = 0;
  let roleOk = true;
  if (ovr >= 85 && offer.promisedRole === "rotation") {
    roleScore = -38;
    roleOk = false;
  } else if (profile.id === "franchise_ego" && offer.promisedRole !== "franchise") {
    roleScore = -24;
    roleOk = false;
  } else if (ovr >= 78 && offer.promisedRole === "rotation") {
    roleScore = -18;
    roleOk = false;
  } else if (offer.promisedRole === "franchise") {
    roleScore = 16;
  } else if (offer.promisedRole === "starter") {
    roleScore = 10;
  } else {
    roleScore = 2;
  }

  // 3) AVALIAÇÃO DO PROJETO ESPORTIVO (checa contra força REAL do clube!)
  let projectScore = 0;
  let projectOk = true;
  const hasGoldenRoad = buyerGoldenRoadCount > 0;
  const isStrongClub = buyerStrength >= 82 || buyerTitles >= 2 || hasGoldenRoad;
  if (offer.projectPitch === "worlds_title") {
    if (buyerIsSerieB || buyerStrength < 74) {
      projectScore = -22; // Blefe detectado!
      projectOk = false;
    } else if (isStrongClub) {
      projectScore = profile.id === "title_hunter" ? 24 : 14;
    } else {
      projectScore = 6;
    }
  } else if (offer.projectPitch === "local_dominance") {
    if (buyerIsSerieB && ovr >= 83) {
      projectScore = -18;
      projectOk = false;
    } else {
      projectScore = buyerStrength >= 75 ? 14 : 8;
    }
  } else if (offer.projectPitch === "youth_protagonism") {
    if (profile.id === "rising_ambition" || (player.age ?? 22) <= 22) {
      projectScore = 20;
    } else if (profile.id === "title_hunter") {
      projectScore = -10;
      projectOk = false;
    } else {
      projectScore = 8;
    }
  } else {
    // high_investment
    projectScore = profile.id === "money_driven" ? 16 : profile.id === "title_hunter" ? -4 : 9;
    if (profile.id === "title_hunter" && !isStrongClub) projectOk = false;
  }

  if (reluctanceReason) {
    projectScore -= 14;
  }

  // 4) CLÁUSULAS & DURAÇÃO
  let clausesScore = 0;
  let clausesOk = true;
  if (offer.starterGuaranteeClause) {
    clausesScore += profile.id === "franchise_ego" || profile.id === "rising_ambition" ? 14 : 8;
  } else if (ovr >= 85 && (profile.id === "franchise_ego" || profile.id === "rising_ambition")) {
    clausesScore -= 10;
    clausesOk = false;
  }
  if (offer.titleSalaryBonusClause) {
    clausesScore += profile.id === "title_hunter" ? 12 : 6;
  }
  if (offer.releaseClauseTier === "low") {
    clausesScore += profile.id === "rising_ambition" ? 10 : 5;
  } else if (offer.releaseClauseTier === "high") {
    clausesScore -= profile.id === "rising_ambition" ? 12 : 4;
    if (profile.id === "rising_ambition" && offer.offeredSplits >= 3) clausesOk = false;
  }
  if (profile.id === "loyal_veteran" && offer.offeredSplits < 2) {
    clausesScore -= 10;
    clausesOk = false;
  }

  // 5) PACOTE FINANCEIRO (COM RETORNO DECRESCENTE — caminhão de dinheiro NÃO compra tudo sozinho!)
  const salRatio = offer.offeredSalaryK / Math.max(1, marketSalaryK);
  const bonusEquiv = offer.offeredSignOnBonusK / Math.max(1, marketSalaryK * 2.2);
  const effectiveRatio = salRatio + bonusEquiv * 0.45;

  let financeScore = 0;
  if (effectiveRatio < 0.78) {
    financeScore = -35;
  } else if (effectiveRatio < 0.95) {
    financeScore = Math.round((effectiveRatio - 0.95) * 120);
  } else if (effectiveRatio <= 1.25) {
    financeScore = Math.round((effectiveRatio - 0.95) * 85); // até +25
  } else {
    // Retorno decrescente forte acima de 1.25x: teto de +34 mesmo oferecendo 3x!
    financeScore = 25 + Math.min(9, Math.round((effectiveRatio - 1.25) * 14));
  }
  const weightedFinance = Math.round(financeScore * (0.7 + profile.moneyWeight * 0.5));
  const financeOk = effectiveRatio >= (reluctanceReason ? 1.12 : 0.96);

  // Privilégio de Imortal da Golden Road: +12 de aura de prestígio global em negociações
  const goldenRoadAura = hasGoldenRoad ? 12 : 0;
  const totalScore = 50 + roleScore + projectScore + clausesScore + weightedFinance + goldenRoadAura;
  const hardBlocker =
    !roleOk ||
    (profile.id === "title_hunter" && !projectOk) ||
    effectiveRatio < 0.8;

  // ACEITA!
  if (!hardBlocker && totalScore >= 76 && financeOk) {
    return {
      decision: "accept",
      speaker: "Agente & Jogador",
      mood: totalScore >= 90 ? "Empolgado" : "Convencido",
      quote: hasGoldenRoad
        ? `Quando um clube imortal da Golden Road como a ${buyerTeamName} chama, é impossível ignorar o peso dessa camisa. ${player.ign} aceita assinar agora!`
        : totalScore >= 90
          ? `Fechado! A proposta da ${buyerTeamName} acertou em cheio no papel, no projeto e nas condições. ${player.ign} está pronto para assinar agora!`
          : `Conversamos bastante e o pacote faz sentido. ${player.ign} aceita o projeto da ${buyerTeamName} nesses termos.`,
      reasoning: `Perfil ${profile.label}: todos os pilares principais foram atendidos${
        hasGoldenRoad ? " (+12 Aura Golden Road)" : ""
      } (score ${totalScore}/100).`,
      nextPatience: Math.min(100, currentPatience + 8),
      score: Math.min(100, totalScore),
      breakdown: { clubOk, roleOk, projectOk, clausesOk, financeOk },
    };
  }

  // QUEDA DE PACIÊNCIA
  const patienceLoss =
    effectiveRatio < 0.78
      ? 36
      : !roleOk
        ? 28
        : !projectOk
          ? 24
          : 16;
  const nextPatience = Math.max(0, currentPatience - patienceLoss);

  if (nextPatience <= 0 || round >= 4) {
    return {
      decision: "walkout",
      speaker: "Agente & Jogador",
      mood: "Encerrado",
      quote: `Desculpe, mas não chegamos a um denominador comum. O agente de ${player.ign} encerrou a reunião com a ${buyerTeamName}.`,
      reasoning: "A paciência da mesa se esgotou sem consenso nos termos exigidos.",
      nextPatience: 0,
      score: Math.max(0, totalScore),
      breakdown: { clubOk, roleOk, projectOk, clausesOk, financeOk },
    };
  }

  // Monta contraproposta específica e explica o motivo REAL (não só dinheiro!)
  const desiredRole: PromisedRole =
    profile.id === "franchise_ego" || ovr >= 87 ? "franchise" : "starter";
  const desiredSalary = Math.max(
    offer.offeredSalaryK,
    Math.round(marketSalaryK * (reluctanceReason ? 1.18 : 1.05)),
  );
  const desiredBonus = Math.max(
    offer.offeredSignOnBonusK,
    reluctanceReason ? Math.round(marketSalaryK * 0.5) : offer.offeredSignOnBonusK,
  );
  const desiredSplits =
    profile.id === "loyal_veteran"
      ? Math.max(2, offer.offeredSplits)
      : profile.id === "rising_ambition"
        ? Math.min(2, offer.offeredSplits)
        : offer.offeredSplits;
  const desiredStarterClause =
    profile.id === "franchise_ego" || profile.id === "rising_ambition" || ovr >= 85;

  let quote = "";
  let reasoning = "";
  if (!roleOk) {
    quote = `Não é uma questão de dinheiro. ${player.ign} tem nível para ser ${
      desiredRole === "franchise" ? "Estrela / Franchise Player" : "Titular Absoluto"
    } — ele não vai sair para disputar rotação.`;
    reasoning = `Papel prometido incompatível com o perfil ${profile.label} (OVR ${Math.round(ovr)}).`;
  } else if (!projectOk) {
    quote =
      offer.projectPitch === "worlds_title"
        ? `Com todo respeito à ${buyerTeamName}, o discurso de "Título Mundial" ainda não bate com a força atual do elenco. Seja realista no projeto e garanta cláusulas esportivas fortes.`
        : `Para ${player.ign} aceitar esse passo, precisamos de um projeto esportivo mais alinhado ao perfil dele (${profile.label}) e garantias no contrato.`;
    reasoning = `O argumento de projeto escolhido não convenceu um jogador de perfil ${profile.label}.`;
  } else if (!clausesOk) {
    quote =
      profile.id === "rising_ambition"
        ? `${player.ign} quer garantia de titularidade e não aceita ficar preso por muitos splits com multa blindada.`
        : `Os valores estão próximos, mas o agente exige garantia de titularidade e segurança contratual de pelo menos ${desiredSplits} splits.`;
    reasoning = "As cláusulas contratuais não atenderam às exigências do agente.";
  } else {
    quote = `O projeto da ${buyerTeamName} agradou, mas o valor ainda está abaixo do mercado de ${player.ign}. Com $${desiredSalary}k/split${
      desiredBonus > 0 ? ` e $${desiredBonus}k de luvas` : ""
    }, fechamos negócio.`;
    reasoning = "Projeto e papel aprovados; ajuste fino financeiro necessário para assinar.";
  }

  return {
    decision: "counter",
    speaker: "Agente & Jogador",
    mood: !roleOk || !projectOk ? "Cético" : "Aberto a acordo",
    quote,
    reasoning,
    nextPatience,
    score: Math.max(5, Math.min(75, totalScore)),
    breakdown: { clubOk, roleOk, projectOk, clausesOk, financeOk },
    counterOffer: {
      buyoutK: offer.offeredBuyoutK,
      salaryK: desiredSalary,
      splits: desiredSplits,
      signOnBonusK: desiredBonus,
      promisedRole: desiredRole,
      starterGuaranteeClause: desiredStarterClause,
    },
  };
}

/**
 * Mapeia 2 a 4 clubes interessados em comprar um jogador específico do elenco do usuário.
 */
export function scoutInterestedBuyers(params: {
  player: Player;
  sellerTeamName: string;
  sellerRegion: string;
  game: GameId;
  championships: Championship[];
}): InterestedBuyerClub[] {
  const { player, sellerTeamName, sellerRegion, game, championships } = params;
  const ovr = playerOverall(player);
  const baseSalary = getPlayerSalary(player, sellerRegion, undefined, game);
  const marketFee = Math.max(80, Math.round(baseSalary * (ovr >= 88 ? 4.2 : ovr >= 80 ? 3.2 : 2.3)));

  const sellerKey = sellerTeamName.trim().toLowerCase();
  const seen = new Set<string>();
  const candidates: Array<{ club: InterestedBuyerClub; priority: number }> = [];

  for (const c of championships) {
    if ((c.game ?? "lol") !== game) continue;
    if (c.isInternational || (c.internationalLevel ?? "none") !== "none") continue;
    const region = c.region || "CBLOL";

    for (const t of c.teams) {
      const k = t.name.trim().toLowerCase();
      if (!k || k === sellerKey || seen.has(k)) continue;
      seen.add(k);

      const roster = t.roster?.length ? t.roster : (ensureRoster(t) ?? []);
      const starters = pickStarters(roster);
      const currentInRole = starters.find((s) => s.role === player.role);
      const currentRoleOvr = currentInRole ? playerOverall(currentInRole) : 60;
      const upgrade = ovr - currentRoleOvr;

      // Verifica se já estourou limite de 2 imports
      const isImp = isPlayerImport(player, region);
      const curImports = starters.filter((s) => isPlayerImport(s, region)).length;
      const replacingImp = currentInRole ? isPlayerImport(currentInRole, region) : false;
      if (isImp && !replacingImp && curImports >= 2) continue;

      const strength = Math.round(effectiveRating(undefined, roster, t.synergy, t.culture));
      const h = hashStr(`${t.name}:${player.ign}`);

      // Só demonstra interesse real se for upgrade ou estrela de alto nível
      if (upgrade < -2 && ovr < 85) continue;

      const urgency: "alta" | "media" | "baixa" =
        upgrade >= 7 ? "alta" : upgrade >= 2 || ovr >= 86 ? "media" : "baixa";
      const initMult = urgency === "alta" ? 0.94 : urgency === "media" ? 0.84 : 0.75;
      const maxMult = urgency === "alta" ? 1.38 : urgency === "media" ? 1.24 : 1.12;
      const jitter = 0.95 + (h % 11) * 0.01;

      const initialOfferK = Math.max(50, Math.round((marketFee * initMult * jitter) / 10) * 10);
      const maxWillingK = Math.max(
        initialOfferK + 40,
        Math.round((marketFee * maxMult * jitter) / 10) * 10,
      );

      const reason =
        upgrade >= 7
          ? `Carência urgente na rota (${player.role.toUpperCase()}) — upgrade imediato de +${Math.round(upgrade)} OVR.`
          : ovr >= 86
            ? `Busca um reforço de impacto imediato para brigar pelo título da ${region}.`
            : `Vê ${player.ign} como peça estratégica para elevar o nível do elenco na ${region}.`;

      candidates.push({
        priority: upgrade * 3 + (urgency === "alta" ? 20 : urgency === "media" ? 10 : 0) + (h % 7),
        club: {
          teamName: t.name,
          teamTag: t.tag,
          teamLogo: t.logo,
          region,
          strength,
          initialOfferK,
          maxWillingK,
          urgency,
          reason,
        },
      });
    }
  }

  return candidates
    .sort((a, b) => b.priority - a.priority)
    .slice(0, 4)
    .map((x) => x.club);
}

/**
 * Avalia uma rodada de contraproposta na VENDA de um jogador do usuário.
 */
export function evaluateSellNegotiationRound(params: {
  buyerName: string;
  playerIgn: string;
  currentOfferK: number;
  maxWillingK: number;
  urgency: "alta" | "media" | "baixa";
  counter: SellCounterPackage;
  round: number;
  currentPatience: number;
}): SellNegotiationEvaluation {
  const {
    buyerName,
    playerIgn,
    currentOfferK,
    maxWillingK,
    urgency,
    counter,
    round,
    currentPatience,
  } = params;

  // Cláusulas extras (revenda % e bônus por título) custam valor percebido ao comprador
  const clauseCost =
    Math.round(counter.askingPriceK * (counter.sellOnPct / 100) * 0.45) +
    Math.round(counter.performanceBonusK * 0.4);
  const perceivedTotal = counter.askingPriceK + clauseCost;

  const urgencyBonus = urgency === "alta" ? 1.06 : urgency === "media" ? 1.0 : 0.94;
  const effectiveCeiling = Math.round(maxWillingK * urgencyBonus);

  // 1) Se o pedido cabe no teto do comprador → ACEITA A CONTRAPROPOSTA!
  if (perceivedTotal <= effectiveCeiling) {
    return {
      decision: "accept",
      mood: "Acordo Fechado",
      gmQuote: `Fechado! A diretoria da ${buyerName} aceita pagar $${counter.askingPriceK}k${
        counter.sellOnPct > 0 ? ` com ${counter.sellOnPct}% de revenda futura` : ""
      }${
        counter.performanceBonusK > 0 ? ` e bônus de +$${counter.performanceBonusK}k` : ""
      } por ${playerIgn}. Pode assinar a liberação!`,
      reasoning: "Sua pedida ficou dentro do teto estratégico aprovado pela diretoria compradora.",
      nextPatience: Math.min(100, currentPatience + 5),
      nextOfferK: counter.askingPriceK,
    };
  }

  const overRatio = perceivedTotal / Math.max(1, effectiveCeiling);
  const stancePenalty =
    counter.stance === "ultimatum" ? 38 : counter.stance === "firm" ? 22 : 14;
  const overPenalty = overRatio > 1.45 ? 32 : overRatio > 1.22 ? 20 : 10;
  const nextPatience = Math.max(0, currentPatience - stancePenalty - overPenalty);

  // 2) Ultimato acima do teto ou paciência zerada → COMPRADOR DESISTE!
  if (counter.stance === "ultimatum" || nextPatience <= 0 || round >= 4) {
    return {
      decision: "walkout",
      mood: "Retirou Proposta",
      gmQuote:
        counter.stance === "ultimatum"
          ? `Se $${counter.askingPriceK}k é a última palavra, a ${buyerName} está fora. Não vamos estourar nosso teto por ${playerIgn}.`
          : `A negociação ficou cara demais para o nosso orçamento. A ${buyerName} encerrou o interesse em ${playerIgn}.`,
      reasoning: "O valor pedido ultrapassou o limite financeiro do clube comprador e esgotou a paciência da mesa.",
      nextPatience: 0,
      nextOfferK: currentOfferK,
    };
  }

  // 3) Comprador sobe a proposta (aproxima do teto sem estourar)
  const stepFraction = counter.stance === "firm" ? 0.55 : 0.45;
  const targetRaise = Math.min(
    effectiveCeiling - Math.round(clauseCost * 0.5),
    Math.round(currentOfferK + (counter.askingPriceK - currentOfferK) * stepFraction),
  );
  const nextOfferK = Math.max(currentOfferK, Math.round(targetRaise / 10) * 10);

  return {
    decision: "counter",
    mood: nextPatience < 35 ? "Impaciente" : "Negociando",
    gmQuote:
      nextOfferK > currentOfferK
        ? `Não chegamos em $${counter.askingPriceK}k, mas a ${buyerName} consegue fazer um esforço e subir para $${nextOfferK}k à vista por ${playerIgn}. O que acha?`
        : `Chegamos no nosso limite real de $${nextOfferK}k por ${playerIgn}. Reduza um pouco a pedida ou retire alguma cláusula para fecharmos.`,
    reasoning: `A ${buyerName} respondeu subindo a proposta até $${nextOfferK}k (paciência restante: ${nextPatience}%).`,
    nextPatience,
    nextOfferK,
  };
}
