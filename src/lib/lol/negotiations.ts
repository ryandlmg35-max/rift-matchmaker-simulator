/**
 * Camada de compatibilidade do Simulador sobre o motor unificado (`negotiation-engine/`).
 * Toda avaliação de compra, venda, personalidade e olheiro passa pelo núcleo único.
 */

import type { Championship, GameId, Player, Team } from "./types";
import { effectiveRating, ensureRoster, pickStarters, playerOverall } from "./players";
import { getPlayerSalary, getTeamBaseBudget, isPlayerImport } from "./transfers";
import {
  evaluateSellRound,
  normalizeLegacyRole,
  resolvePersonalityProfile,
  startNegotiation,
  submitOffer,
  toNegotiationClubFromSim,
  toNegotiationPlayerFromSim,
  type PersonalityId,
  type PersonalityProfile,
  type ProjectPitch,
  type ReleaseClauseTier,
  type SellStance,
  type SquadRole,
} from "./negotiation-engine";

export type PromisedRole = "franchise" | "starter" | "rotation";
export type { ProjectPitch, ReleaseClauseTier, SellStance, SquadRole };
export type PlayerPersonalityId = PersonalityId;
export type PlayerNegotiationProfile = PersonalityProfile;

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
  /** Orçamento real do clube comprador ($k) — usado pelo motor único como teto real. */
  realBudgetK: number;
  initialOfferK: number;
  maxWillingK: number;
  urgency: "alta" | "media" | "baixa";
  reason: string;
}

export interface SellCounterPackage {
  askingPriceK: number;
  sellOnPct: 0 | 10 | 15 | 20;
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
  buyerMaxAffordableK?: number;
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
  const negPlayer = toNegotiationPlayerFromSim({
    player: { ...player, attrs: { ...player.attrs } },
    isFreeAgent: isFree,
  });
  return resolvePersonalityProfile({ ...negPlayer, ovr: Math.round(ovr) }, isFree);
}

/**
 * Wrapper retrocompatível que executa a avaliação de compra pelo motor unificado (`negotiation-engine`).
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
    offer,
    round,
    currentPatience,
  } = params;

  const negPlayer = {
    ...toNegotiationPlayerFromSim({
      player,
      isFreeAgent: isFree,
      fallbackSalaryK: marketSalaryK,
    }),
    ovr: Math.round(ovr),
  };

  const buyerClub = {
    id: buyerTeamName.toLowerCase(),
    name: buyerTeamName,
    tag: buyerTeamName.slice(0, 3).toUpperCase(),
    region: "CBLOL",
    leaguePrestige: buyerIsSerieB ? 55 : 76,
    strength: buyerStrength,
    avgStarterOvr: buyerStrength,
    culture: 65,
    synergy: 20,
    titles: buyerTitles,
    isSerieB: buyerIsSerieB,
    goldenRoadCount: buyerGoldenRoadCount,
    transferBudgetK: Math.max(50000, offer.offeredBuyoutK + offer.offeredSignOnBonusK + 2000),
    wageBudgetCapK: Math.max(50000, offer.offeredSalaryK * 6),
    currentPayrollK: 0,
    currentImports: 0,
    importCap: 2,
    currentRoleStarterOvr: Math.max(60, Math.round(ovr) - 2),
    currentRoleStarterIsImport: false,
    scoutRating: 78,
  };

  const sellerClub = isFree
    ? null
    : {
        ...buyerClub,
        id: originTeamName.toLowerCase(),
        name: originTeamName,
        tag: originTeamName.slice(0, 3).toUpperCase(),
        isSerieB: false,
      };

  let session = startNegotiation({
    mode: "simulator",
    seed: `${buyerTeamName}:${player.ign}:${round}`,
    player: negPlayer,
    buyer: buyerClub,
    seller: sellerClub,
    window: {
      phase: "offseason",
      deadlineUrgency: 0,
      currentStep: round,
      splitLabel: "Split Atual",
    },
    isImportForBuyer: false,
  });

  // Ajusta referência de askingPrice e paciência para manter paridade com os parâmetros passados
  session = {
    ...session,
    askingPriceK: isFree ? 0 : Math.max(40, baseBuyoutK),
    fairSalaryK: Math.max(40, marketSalaryK),
    clubRound: Math.max(0, round - 1),
    playerRound: Math.max(0, round - 1),
    patience: {
      club: currentPatience,
      player: currentPatience,
      agent: currentPatience,
    },
  };

  if (!isFree && baseBuyoutK > 0) {
    const clubRes = submitOffer(session, {
      stage: "club",
      isImportForBuyer: false,
      clubOffer: {
        dealType: "permanent",
        feeK: offer.offeredBuyoutK,
        sellOnPct: offer.sellOnPct,
        clubTitleBonusK: offer.clubTitleBonusK,
      },
    });
    session = clubRes.session;
    if (clubRes.evaluation.decision !== "accept") {
      const cc = clubRes.evaluation.clubCounter;
      return {
        decision: clubRes.evaluation.decision,
        speaker: "Clube Vendedor",
        mood: clubRes.evaluation.mood,
        quote: clubRes.evaluation.quote,
        reasoning: clubRes.evaluation.primaryReason,
        nextPatience: session.patience.club,
        score: clubRes.evaluation.score,
        breakdown: {
          clubOk: false,
          roleOk: offer.promisedRole !== "rotation" || ovr < 78,
          projectOk: true,
          clausesOk: true,
          financeOk: offer.offeredSalaryK >= marketSalaryK * 0.95,
        },
        counterOffer: cc
          ? {
              buyoutK: cc.feeK,
              salaryK: Math.max(offer.offeredSalaryK, marketSalaryK),
              splits: offer.offeredSplits,
              signOnBonusK: offer.offeredSignOnBonusK,
              promisedRole: ovr >= 86 ? "franchise" : "starter",
              starterGuaranteeClause: ovr >= 82 ? true : offer.starterGuaranteeClause,
            }
          : undefined,
      };
    }
  }

  const mappedRole = normalizeLegacyRole(offer.promisedRole, ovr, false);
  const splits = Math.max(1, Math.min(4, Math.round(offer.offeredSplits))) as 1 | 2 | 3 | 4;
  const playerRes = submitOffer(session, {
    stage: "player",
    isImportForBuyer: false,
    playerOffer: {
      salaryK: offer.offeredSalaryK,
      signingBonusK: offer.offeredSignOnBonusK,
      splits,
      promisedRole: mappedRole,
      projectPitch: offer.projectPitch,
      starterGuarantee: offer.starterGuaranteeClause,
      titleBonusK: offer.titleSalaryBonusClause ? Math.round(offer.offeredSalaryK * 0.2) : 0,
      agentFeePct: 8,
      releaseClauseTier: offer.releaseClauseTier,
    },
  });

  const pc = playerRes.evaluation.playerCounter;
  const roleOk = !playerRes.evaluation.reasons.some(
    (r) => r.label.includes("Papel") && r.impact === "negative",
  );
  const projectOk = !playerRes.evaluation.reasons.some(
    (r) => (r.label.includes("Projeto") || r.label.includes("Série B")) && r.impact === "negative",
  );
  const clausesOk = !playerRes.evaluation.reasons.some(
    (r) => r.label.includes("Cláusulas") && r.impact === "negative",
  );
  const financeOk = !playerRes.evaluation.reasons.some(
    (r) => r.label.includes("Financeiro") && r.impact === "negative",
  );

  return {
    decision: playerRes.evaluation.decision,
    speaker: "Agente & Jogador",
    mood: playerRes.evaluation.mood,
    quote: playerRes.evaluation.quote,
    reasoning: playerRes.evaluation.primaryReason,
    nextPatience: Math.min(playerRes.session.patience.player, playerRes.session.patience.agent),
    score: playerRes.evaluation.score,
    breakdown: {
      clubOk: true,
      roleOk,
      projectOk,
      clausesOk,
      financeOk,
    },
    counterOffer: pc
      ? {
          buyoutK: offer.offeredBuyoutK,
          salaryK: pc.salaryK,
          splits: pc.splits,
          signOnBonusK: pc.signingBonusK,
          promisedRole:
            pc.promisedRole === "crucial"
              ? "franchise"
              : pc.promisedRole === "important"
                ? "starter"
                : "rotation",
          starterGuaranteeClause: pc.starterGuarantee,
        }
      : undefined,
  };
}

/**
 * Mapeia 2 a 4 clubes interessados em comprar um jogador específico do elenco do usuário,
 * usando o ORÇAMENTO REAL de cada clube comprador (não apenas um multiplicador do valor de mercado).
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
  const marketFee = Math.max(80, Math.round(baseSalary * (ovr >= 88 ? 4.0 : ovr >= 80 ? 3.0 : 2.2)));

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

      // Respeita limite de imports do comprador
      const isImp = isPlayerImport(player, region);
      const curImports = starters.filter((s) => isPlayerImport(s, region)).length;
      const replacingImp = currentInRole ? isPlayerImport(currentInRole, region) : false;
      if (isImp && !replacingImp && curImports >= 2) continue;

      const realBudgetK = getTeamBaseBudget(t, region, false, false, undefined, game);
      if (realBudgetK < marketFee * 0.55) continue; // clube não tem caixa real para o jogador!

      const strength = Math.round(effectiveRating(undefined, roster, t.synergy, t.culture));
      const h = hashStr(`${t.name}:${player.ign}`);

      if (upgrade < -2 && ovr < 85) continue;

      const urgency: "alta" | "media" | "baixa" =
        upgrade >= 7 ? "alta" : upgrade >= 2 || ovr >= 86 ? "media" : "baixa";
      const initMult = urgency === "alta" ? 0.92 : urgency === "media" ? 0.82 : 0.74;
      const maxMult = urgency === "alta" ? 1.32 : urgency === "media" ? 1.18 : 1.06;
      const jitter = 0.95 + (h % 11) * 0.01;

      const budgetCap = Math.round((realBudgetK * 0.85) / 10) * 10;
      const initialOfferK = Math.max(
        50,
        Math.min(budgetCap, Math.round((marketFee * initMult * jitter) / 10) * 10),
      );
      const maxWillingK = Math.max(
        initialOfferK,
        Math.min(budgetCap, Math.round((marketFee * maxMult * jitter) / 10) * 10),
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
          realBudgetK,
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
 * Avalia uma rodada de contraproposta na VENDA usando o núcleo único (`evaluateSellRound`).
 */
export function evaluateSellNegotiationRound(params: {
  buyerName: string;
  buyerRealBudgetK?: number;
  playerIgn: string;
  player?: Player;
  currentOfferK: number;
  maxWillingK: number;
  urgency: "alta" | "media" | "baixa";
  counter: SellCounterPackage;
  round: number;
  currentPatience: number;
}): SellNegotiationEvaluation {
  const {
    buyerName,
    buyerRealBudgetK,
    playerIgn,
    player,
    currentOfferK,
    maxWillingK,
    urgency,
    counter,
    round,
    currentPatience,
  } = params;

  const negPlayer = player
    ? toNegotiationPlayerFromSim({ player })
    : {
        id: playerIgn,
        ign: playerIgn,
        role: "mid" as const,
        age: 22,
        ovr: 78,
        potential: 80,
        clutch: 75,
        mentality: 75,
        isSub: false,
        contractSplits: 2,
        currentSalaryK: 150,
        morale: 75,
      };

  const buyerBudget = buyerRealBudgetK ?? Math.round(maxWillingK / 0.85);
  const buyerClub = toNegotiationClubFromSim({
    team: { id: buyerName, name: buyerName, tag: buyerName.slice(0, 3).toUpperCase(), budget: buyerBudget },
    targetRole: negPlayer.role,
    transferBudgetOverrideK: buyerBudget,
  });
  const sellerClub = toNegotiationClubFromSim({
    team: { id: "seller", name: "Clube", tag: "CLB" },
    targetRole: negPlayer.role,
  });

  const res = evaluateSellRound(
    {
      mode: "simulator",
      seed: `${buyerName}:${playerIgn}`,
      player: negPlayer,
      seller: sellerClub,
      buyer: buyerClub,
      initialOfferK: currentOfferK,
      urgency,
      window: {
        phase: "offseason",
        deadlineUrgency: 0,
        currentStep: round,
        splitLabel: "Atual",
      },
    },
    {
      askingPriceK: counter.askingPriceK,
      sellOnPct: counter.sellOnPct,
      performanceBonusK: counter.performanceBonusK,
      stance: counter.stance,
    },
    {
      currentOfferK,
      round,
      currentPatience,
    },
  );

  return {
    decision: res.decision,
    mood: res.mood,
    gmQuote: res.quote,
    reasoning: res.primaryReason,
    nextPatience: res.nextPatience,
    nextOfferK: res.nextOfferK,
    buyerMaxAffordableK: res.buyerMaxAffordableK,
  };
}
