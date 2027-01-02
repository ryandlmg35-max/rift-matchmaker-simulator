import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  Trophy,
  Medal,
  Users,
  Swords,
  Flame,
  Award,
  X,
  TrendingUp,
  Shield,
  Activity,
  Globe,
  Calendar,
  SlidersHorizontal,
  UserPlus,
  UserMinus,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Search,
} from "lucide-react";
import type { CareerLedger, Championship, GameId, Player, PlayerRole, Team } from "@/lib/lol/types";
import { TeamLogo } from "./team-logo";
import { CountryFlag } from "./country-flag";
import { PlayerAvatar } from "./player-avatar";
import { PlayerProfileDrawer } from "./player-profile-drawer";
import { appendPlayerTeamHistory, ensureRoster, pickStarters, playerOverall, rosterStrength } from "@/lib/lol/players";
import {
  buildTeamChampionshipPerformances,
  summarizeTeamChampionships,
} from "@/lib/lol/team-championship-history";
import { buildTeamCompetitionHistory } from "@/lib/lol/team-match-history";
import {
  COACH_STYLE_META,
  coachOverall,
  ensureTeamCoach,
  getAvailableCoachesForHire,
} from "@/lib/lol/coaches";
import { evaluateCoachObjective } from "@/lib/lol/coach-objectives";
import { REAL_ROSTERS } from "@/lib/lol/real-rosters";
import { CS2_ALL_TEAMS_DB, getCs2TeamRoster } from "@/lib/lol/cs2-seed";
import {
  collectRetiredIgns,
  evaluatePlayerTransferInterest,
  getLocalIdentityStatus,
  getPlayerBuyout,
  getPlayerContractSplits,
  getPlayerSalary,
  getTeamBaseBudget,
  getEffectiveImportCap,
  isPlayerImport,
} from "@/lib/lol/transfers";
import { uid } from "@/lib/lol/generate";
import { evaluateTransferBanForSigning } from "@/lib/lol/riot-global-rules";
import { canonicalTournamentName, extractSeasonFromChampName } from "@/lib/lol/international";
import { useStore } from "@/lib/lol/store";
import { computeTeamDivisionMovements } from "@/lib/lol/promotion";
import { getPlayerCareerAwards } from "@/lib/lol/mvp";
import { getTeamGoldenRoads } from "@/lib/lol/golden-road";
import {
  buildSimulatorUniverseContext,
  evaluateContractWithAI,
  evaluateTradeWithAI,
  generateRivalRaidReactionWithAI,
  isGeminiEnabled,
  type ContractNegotiationAIResult,
  type TradeEvaluationAIResult,
} from "@/lib/lol/ai-brain";
import {
  evaluateBuyNegotiationRound,
  getPlayerNegotiationProfile,
  type BuyNegotiationEvaluation,
  type NegotiationLogEntry,
  type ProjectPitch,
  type PromisedRole,
  type ReleaseClauseTier,
} from "@/lib/lol/negotiations";
import {
  SellNegotiationModal,
  type IncomingOfferTarget,
} from "./sell-negotiation-modal";
import { SimBuyNegotiationModal } from "./sim-buy-negotiation-modal";
import type { NegotiationSession } from "@/lib/lol/negotiation-engine";
import { toast } from "sonner";

export function TeamProfileDrawer({
  team,
  championship,
  career,
  game = "lol",
  allChampionships = [],
  onClose,
}: {
  team: Team;
  championship?: Championship;
  career?: CareerLedger;
  game?: GameId;
  allChampionships?: Championship[];
  onClose: () => void;
}) {
  const {
    championships: storeChampionships,
    career: storeCareer,
    controlTeamRoster,
    claimControlledClub,
    releaseControlledClub,
    adjustControlledCash,
    donateToSerieBTeam,
    recordClubRaid,
    executePlayerTrade,
    respondClubOffer,
    completePlayerSale,
    dismissClubAlert,
    hireClubCoach,
  } = useStore();
  const effectiveChampionships = allChampionships && allChampionships.length > 0 ? allChampionships : storeChampionships;
  const [activeTab, setActiveTab] = useState<"trophies" | "roster" | "stats" | "history">("trophies");
  const [statsSubTab, setStatsSubTab] = useState<"overview" | "championships">("overview");
  const [champFilter, setChampFilter] = useState<"all" | "intl" | "local" | "serieB">("all");
  const [historyCompKey, setHistoryCompKey] = useState<string>("");
  const [historyMatchFilter, setHistoryMatchFilter] = useState<
    "all" | "played" | "upcoming" | "win" | "loss"
  >("all");
  const [selectedPlayer, setSelectedPlayer] = useState<Player | null>(null);
  const [manageMode, setManageMode] = useState(false);
  const [showClubLedger, setShowClubLedger] = useState(false);
  const [showDonatePanel, setShowDonatePanel] = useState(false);
  const [donateTargetName, setDonateTargetName] = useState("");
  const [donateAmountK, setDonateAmountK] = useState<number>(500);
  const [hireMode, setHireMode] = useState<"market" | "custom">("market");
  const [marketFilter, setMarketFilter] = useState<"accessible" | "free" | "all">("accessible");
  const [marketRoleFilter, setMarketRoleFilter] = useState<"all" | PlayerRole>("all");
  const [marketLimit, setMarketLimit] = useState(40);
  const [marketQuery, setMarketQuery] = useState("");
  const [marketView, setMarketView] = useState<"players" | "teams">("players");
  const [browseTeamKey, setBrowseTeamKey] = useState<string | null>(null);
  const [teamQuery, setTeamQuery] = useState("");
  const [rivalRageBanner, setRivalRageBanner] = useState<{
    teamName: string;
    level: number;
    headline: string;
    quote: string;
    counterAttackIgn?: string;
  } | null>(null);

  // --- Modal de Troca de Jogadores (Trade) ---
  const [tradeTargetItem, setTradeTargetItem] = useState<MarketItem | null>(null);
  const [tradeOfferedIgn, setTradeOfferedIgn] = useState<string>("");
  const [tradeCashK, setTradeCashK] = useState<number>(0);
  const [tradeThinking, setTradeThinking] = useState(false);
  const [tradeResult, setTradeResult] = useState<TradeEvaluationAIResult | null>(null);
  const [tradeError, setTradeError] = useState<string | null>(null);
  const [customIgn, setCustomIgn] = useState("");
  const [customRole, setCustomRole] = useState<PlayerRole>("mid");
  const [customOvr, setCustomOvr] = useState<number>(100);
  const [customSplits, setCustomSplits] = useState<number>(2);
  const [showCoachMarket, setShowCoachMarket] = useState(false);
  const [coachQuery, setCoachQuery] = useState("");

  // Modal de Negociação Contratual (Compra Multi-Rodadas)
  const [negotiatingItem, setNegotiatingItem] = useState<MarketItem | null>(null);
  const [contractSplits, setContractSplits] = useState<number>(2);
  const [offeredSalary, setOfferedSalary] = useState<number>(100);
  const [signOnBonus, setSignOnBonus] = useState<number>(0);
  const [offeredBuyout, setOfferedBuyout] = useState<number>(0);
  const [buySellOnPct, setBuySellOnPct] = useState<0 | 10 | 20>(0);
  const [buyClubTitleBonus, setBuyClubTitleBonus] = useState<0 | 200 | 500>(0);
  const [promisedRole, setPromisedRole] = useState<PromisedRole>("starter");
  const [projectPitch, setProjectPitch] = useState<ProjectPitch>("local_dominance");
  const [starterGuaranteeClause, setStarterGuaranteeClause] = useState<boolean>(true);
  const [titleSalaryBonusClause, setTitleSalaryBonusClause] = useState<boolean>(false);
  const [releaseClauseTier, setReleaseClauseTier] = useState<ReleaseClauseTier>("standard");
  const [buyPatience, setBuyPatience] = useState<number>(100);
  const [buyRound, setBuyRound] = useState<number>(1);
  const [buyLog, setBuyLog] = useState<NegotiationLogEntry[]>([]);
  const [buyEval, setBuyEval] = useState<BuyNegotiationEvaluation | null>(null);
  const [aiThinking, setAiThinking] = useState(false);
  const [aiDecision, setAiDecision] = useState<ContractNegotiationAIResult | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  // Modal de Negociação de Venda (Proposta Recebida ou Venda Ativa)
  const [sellingTarget, setSellingTarget] = useState<{
    player: Player;
    incomingOffer?: IncomingOfferTarget;
  } | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const normKey = team.name.trim().toLowerCase();
  const normTag = (team.tag ?? "").trim().toLowerCase();
  const activeGame =
    championship?.game ??
    (["EU", "CIS", "SA", "NA", "ASIA"].includes((team.region ?? "").trim().toUpperCase())
      ? "cs2"
      : game);

  const controlledClub = storeCareer.controlledClub;
  const isMyClub =
    !!controlledClub &&
    controlledClub.game === activeGame &&
    controlledClub.teamName.trim().toLowerCase() === normKey;
  const anotherClubControlled = !!controlledClub && !isMyClub;
  const isEffectiveManage = isMyClub || manageMode;

  const liveChamp = useMemo(
    () =>
      (championship
        ? storeChampionships.find((c) => c.id === championship.id)
        : undefined) ?? championship,
    [championship, storeChampionships],
  );

  const liveTeam =
    (liveChamp
      ? [...liveChamp.teams, ...(liveChamp.serieB?.teams ?? [])].find(
          (t) => t.name.trim().toLowerCase() === normKey,
        )
      : undefined) ??
    [...storeChampionships]
      .filter((c) => (c.game ?? "lol") === activeGame)
      .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
      .flatMap((c) => [...c.teams, ...(c.serieB?.teams ?? [])])
      .find((t) => t.name.trim().toLowerCase() === normKey) ??
    team;

  const teamGoldenRoad = useMemo(
    () => getTeamGoldenRoads(liveTeam.name, effectiveChampionships, activeGame),
    [liveTeam.name, effectiveChampionships, activeGame],
  );

  const roster = liveTeam.roster && liveTeam.roster.length > 0
    ? liveTeam.roster
    : isEffectiveManage
      ? []
      : (ensureRoster(liveTeam) ?? []);
  const starters = pickStarters(roster);
  const starterIds = new Set(starters.map((p) => p.id));
  const subs = roster.filter((p) => !starterIds.has(p.id));
  const currentStrength = rosterStrength(roster) ?? 0;

  const roleLabel = (role: PlayerRole) => {
    if (activeGame === "cs2") {
      switch (role) {
        case "top":
          return "ENTRY";
        case "jungle":
          return "SUP";
        case "mid":
          return "RIFLER";
        case "adc":
          return "AWPER";
        case "support":
          return "IGL";
      }
    }
    return role.toUpperCase();
  };

  const handleFirePlayer = (playerId: string) => {
    if (!isMyClub) return;
    const fired = roster.find((p) => p.id === playerId);
    let next = roster.filter((p) => p.id !== playerId);
    // Se demitiu um titular e existe reserva na mesma posição, promove o melhor reserva automaticamente
    if (fired && !fired.sub) {
      const hasAnotherStarter = next.some((p) => !p.sub && p.role === fired.role);
      if (!hasAnotherStarter) {
        const subsInRole = next
          .filter((p) => p.sub && p.role === fired.role)
          .sort((a, b) => playerOverall(b) - playerOverall(a));
        if (subsInRole.length > 0) {
          const promotedId = subsInRole[0].id;
          next = next.map((p) => (p.id === promotedId ? { ...p, sub: false } : p));
        }
      }
    }
    controlTeamRoster(activeGame, liveTeam.name, next);
    if (fired) {
      const salary = getPlayerSalary(fired, teamRegionEff, career, activeGame);
      const saved = Math.round(salary * 0.25);
      if (saved > 0) {
        adjustControlledCash(saved, `Economia na dispensa de ${fired.ign}`);
      }
    }
  };

  const handleToggleSub = (player: Player) => {
    if (!isMyClub) return;
    let next: Player[];
    if (player.sub) {
      // Promover reserva -> rebaixa o titular atual da mesma posição para reserva
      next = roster.map((p) => {
        if (p.id === player.id) return { ...p, sub: false };
        if (p.role === player.role && !p.sub) return { ...p, sub: true };
        return p;
      });
    } else {
      // Mover titular para reserva -> se houver outro reserva na posição, promove-o para titular
      const otherSub = roster
        .filter((p) => p.id !== player.id && p.role === player.role && p.sub)
        .sort((a, b) => playerOverall(b) - playerOverall(a))[0];
      next = roster.map((p) => {
        if (p.id === player.id) return { ...p, sub: true };
        if (otherSub && p.id === otherSub.id) return { ...p, sub: false };
        return p;
      });
    }
    controlTeamRoster(activeGame, liveTeam.name, next);
  };

  const openNegotiation = (item: MarketItem) => {
    const profile = getPlayerNegotiationProfile(item.player, item.ovr, item.isFree);
    setNegotiatingItem(item);
    setContractSplits(2);
    setOfferedSalary(item.salary);
    setSignOnBonus(0);
    setOfferedBuyout(item.buyout);
    setBuySellOnPct(0);
    setBuyClubTitleBonus(0);
    setPromisedRole(item.ovr >= 86 ? "franchise" : "starter");
    setProjectPitch(
      isSerieB
        ? "youth_protagonism"
        : currentStrength >= 82
          ? "worlds_title"
          : "local_dominance",
    );
    setStarterGuaranteeClause(item.ovr >= 80);
    setTitleSalaryBonusClause(profile.id === "title_hunter");
    setReleaseClauseTier(profile.id === "rising_ambition" ? "low" : "standard");
    setBuyPatience(100);
    setBuyRound(1);
    setBuyEval(null);
    setBuyLog([
      {
        id: `open-${item.player.ign}`,
        round: 0,
        actor: "agent",
        speakerName: `Agente de ${item.player.ign} (${profile.label})`,
        text: item.isFree
          ? `${item.player.ign} está livre no mercado e escuta propostas. ${profile.summary}`
          : `${item.player.ign} tem contrato com a ${item.teamName} (multa base $${item.buyout}k). ${profile.summary}`,
        meta: `Prioridades: ${profile.priorities.join(" · ")}`,
      },
    ]);
    setAiDecision(null);
    setAiError(null);
  };

  const handleSubmitBuyRound = async () => {
    if (!negotiatingItem || buyEval?.decision === "walkout") return;

    const evalRes = evaluateBuyNegotiationRound({
      player: negotiatingItem.player,
      ovr: negotiatingItem.ovr,
      marketSalaryK: negotiatingItem.salary,
      baseBuyoutK: negotiatingItem.buyout,
      isFree: negotiatingItem.isFree,
      originTeamName: negotiatingItem.teamName,
      buyerTeamName: liveTeam.name,
      buyerStrength: currentStrength,
      buyerTitles: careerEntry?.titles ?? 0,
      buyerIsSerieB: isSerieB,
      buyerGoldenRoadCount: teamGoldenRoad.records.length,
      reluctanceReason: negotiatingItem.status === "uninterested" ? negotiatingItem.reason : undefined,
      offer: {
        offeredBuyoutK: negotiatingItem.isFree ? 0 : offeredBuyout,
        sellOnPct: buySellOnPct,
        clubTitleBonusK: buyClubTitleBonus,
        offeredSalaryK: offeredSalary,
        offeredSplits: contractSplits,
        offeredSignOnBonusK: signOnBonus,
        promisedRole,
        projectPitch,
        starterGuaranteeClause,
        titleSalaryBonusClause,
        releaseClauseTier,
      },
      round: buyRound,
      currentPatience: buyPatience,
    });

    const roleLabel =
      promisedRole === "franchise"
        ? "Estrela / Franchise"
        : promisedRole === "starter"
          ? "Titular Absoluto"
          : "Rotação";
    const pitchLabel =
      projectPitch === "worlds_title"
        ? "Título Mundial"
        : projectPitch === "local_dominance"
          ? "Dominar Liga"
          : projectPitch === "youth_protagonism"
            ? "Protagonismo"
            : "Investimento Alto";

    const userEntry: NegotiationLogEntry = {
      id: `buy-u-${buyRound}`,
      round: buyRound,
      actor: "user",
      speakerName: `Diretoria · ${liveTeam.name}`,
      text: `Oferecemos papel de ${roleLabel}, projeto "${pitchLabel}", $${offeredSalary}k/split por ${contractSplits} split(s)${
        signOnBonus > 0 ? ` + $${signOnBonus}k luvas` : ""
      }${!negotiatingItem.isFree ? ` e $${offeredBuyout}k ao clube vendedor` : ""}.`,
      meta: [
        starterGuaranteeClause ? "Titularidade garantida" : null,
        titleSalaryBonusClause ? "Bônus +15% título" : null,
        buySellOnPct > 0 ? `${buySellOnPct}% revenda` : null,
        buyClubTitleBonus > 0 ? `+$${buyClubTitleBonus}k bônus clube` : null,
      ]
        .filter(Boolean)
        .join(" · ") || "Cláusulas padrão",
    };

    const replyEntry: NegotiationLogEntry = {
      id: `buy-r-${buyRound}`,
      round: buyRound,
      actor: evalRes.speaker === "Clube Vendedor" ? "club" : "agent",
      speakerName: `${evalRes.speaker} (${evalRes.mood})`,
      text: evalRes.quote,
      meta: evalRes.reasoning,
    };

    setBuyLog((prev) => [...prev, userEntry, replyEntry]);
    setBuyPatience(evalRes.nextPatience);
    setBuyEval(evalRes);
    setBuyRound((r) => r + 1);

    // Se o Gemini estiver ativo e a avaliação local não foi walkout/bloqueio de clube,
    // consulta a IA em paralelo para enriquecer o diálogo mantendo as regras da mesa.
    if (isGeminiEnabled() && evalRes.speaker !== "Clube Vendedor" && evalRes.decision !== "walkout") {
      setAiThinking(true);
      setAiError(null);
      try {
        const originTeam = storeChampionships
          .filter((c) => (c.game ?? "lol") === activeGame)
          .flatMap((c) => [...c.teams, ...(c.serieB?.teams ?? [])])
          .find((t) => t.name.trim().toLowerCase() === negotiatingItem.teamName.trim().toLowerCase());
        const pAwards = getPlayerCareerAwards(negotiatingItem.player.ign, effectiveChampionships);
        const titlesCount = pAwards.splitMvpTitles.length + pAwards.allProSelections.length;
        const isHof = negotiatingItem.ovr >= 85 || pAwards.splitMvpTitles.length >= 2;
        const universeContext = buildSimulatorUniverseContext({
          career: storeCareer,
          championships: storeChampionships,
          game: activeGame,
          focusTeamNames: [liveTeam.name, negotiatingItem.teamName],
          focusPlayerIgns: [negotiatingItem.player.ign],
        });
        const res = await evaluateContractWithAI({
          game: activeGame,
          player: negotiatingItem.player,
          playerOvr: negotiatingItem.ovr,
          currentTeamName: negotiatingItem.teamName,
          currentRegion: originTeam?.region || negotiatingItem.player.country,
          isFreeAgent: negotiatingItem.isFree,
          playerTitlesCount: titlesCount,
          playerIsHallOfFame: isHof,
          buyerTeamName: liveTeam.name,
          buyerRegion: teamRegionEff,
          buyerStrength: currentStrength,
          buyerTitlesCount: careerEntry?.titles ?? 0,
          buyerIsSerieB: isSerieB,
          marketSalaryK: negotiatingItem.salary,
          buyoutK: offeredBuyout,
          offeredSalaryK: offeredSalary,
          offeredSplits: contractSplits,
          offeredSignOnBonusK: signOnBonus,
          reluctanceReason: negotiatingItem.status === "uninterested" ? negotiatingItem.reason : undefined,
          universeContext,
        });
        setAiDecision(res);
      } catch {
        /* fallback já exibido pelo motor local detalhado */
      } finally {
        setAiThinking(false);
      }
    }
  };

  const confirmHire = (
    item: MarketItem,
    splits: number,
    salary: number,
    bonus: number,
    customBuyoutK?: number,
  ) => {
    if (!isMyClub) return;
    const candidate = item.player;
    const finalBuyout = item.isFree ? 0 : (customBuyoutK ?? item.buyout);
    const immediateCost = finalBuyout + bonus;
    if (immediateCost > availableBudget) return;
    const existingIds = new Set(roster.map((p) => p.ign.trim().toLowerCase()));
    if (existingIds.has(candidate.ign.trim().toLowerCase())) return;
    const hasStarterInRole = roster.some((p) => !p.sub && p.role === candidate.role);
    const hired: Player = appendPlayerTeamHistory(
      {
        ...candidate,
        id: candidate.id || uid(),
        sub: hasStarterInRole && !starterGuaranteeClause,
        contractSplits: splits,
        salary: salary,
      },
      !item.isFree ? item.teamName : undefined,
      liveTeam.name,
    );
    const nextRoster =
      hasStarterInRole && starterGuaranteeClause
        ? [
            ...roster.map((p) =>
              !p.sub && p.role === candidate.role ? { ...p, sub: true } : p,
            ),
            hired,
          ]
        : [...roster, hired];
    controlTeamRoster(activeGame, liveTeam.name, nextRoster, {
      removePlayerIgnFromOthers: candidate.ign,
    });
    adjustControlledCash(
      -immediateCost,
      `Contratação: ${candidate.ign} (${splits} splits · $${salary}k/split${
        finalBuyout > 0 ? ` · Multa $${finalBuyout}k` : ""
      }${bonus > 0 ? ` · Luvas $${bonus}k` : ""})`,
    );

    // Se tirou jogador de outro clube ativo, o clube rival fica PUTO (e pode revidar!)
    if (!item.isFree && item.teamName) {
      const victimKey = item.teamName.trim().toLowerCase();
      const prevHost = storeCareer.controlledClub?.hostility?.[victimKey];
      const nextRaided = Array.from(new Set([...(prevHost?.raidedPlayers ?? []), candidate.ign]));
      // Escolhe um titular nosso como alvo de revide caso chegue no nível 2 (Guerra)
      const myStarters = pickStarters(roster).filter(
        (p) => p.ign.trim().toLowerCase() !== candidate.ign.trim().toLowerCase(),
      );
      const revideTarget =
        myStarters.length > 0
          ? [...myStarters].sort((a, b) => playerOverall(b) - playerOverall(a))[0]
          : undefined;
      const revideOfferK = revideTarget
        ? Math.round(getPlayerSalary(revideTarget, teamRegionEff, career, activeGame) * 3.5)
        : 0;

      const nextLevel = recordClubRaid({
        victimTeamName: item.teamName,
        playerIgn: candidate.ign,
        playerOvr: item.ovr,
        counterTarget: revideTarget
          ? { playerIgn: revideTarget.ign, role: revideTarget.role, offerK: revideOfferK }
          : undefined,
      });

      const fallbackHeadline =
        nextLevel >= 3
          ? `⛔ ${item.teamName.toUpperCase()} ROMPE RELAÇÕES COM A ${liveTeam.name.toUpperCase()}!`
          : nextLevel === 2
            ? `🔥 DIRETORIA DA ${item.teamName.toUpperCase()} DECLARA GUERRA!`
            : `😠 ${item.teamName.toUpperCase()} FURIOSA COM ASSÉDIO POR ${candidate.ign.toUpperCase()}`;
      const fallbackQuote =
        nextLevel >= 3
          ? `O que a ${liveTeam.name} está fazendo é vergonhoso. Não negociamos mais em condições normais com esse clube — multa triplicada!`
          : nextLevel === 2
            ? `Tirar ${candidate.ign} foi a gota d'água. A ${liveTeam.name} quer guerra de dinheiro? Então vamos atrás dos titulares deles também!`
            : `A ${liveTeam.name} acha que pode comprar todo mundo no cheque. Perdemos ${candidate.ign}, mas não vai sair barato da próxima vez!`;

      setRivalRageBanner({
        teamName: item.teamName,
        level: nextLevel,
        headline: fallbackHeadline,
        quote: fallbackQuote,
        counterAttackIgn: nextLevel >= 2 ? revideTarget?.ign : undefined,
      });

      if (isGeminiEnabled()) {
        void generateRivalRaidReactionWithAI({
          victimTeamName: item.teamName,
          buyerTeamName: liveTeam.name,
          playerIgn: candidate.ign,
          hostilityLevel: nextLevel,
          raidedPlayers: nextRaided,
          game: activeGame,
        })
          .then((aiRes) => {
            if (aiRes?.ceoQuote) {
              setRivalRageBanner((prev) =>
                prev && prev.teamName === item.teamName
                  ? { ...prev, headline: aiRes.headline || prev.headline, quote: aiRes.ceoQuote }
                  : prev,
              );
            }
          })
          .catch(() => undefined);
      }
    }

    setNegotiatingItem(null);
  };

  const openTradeModal = (item: MarketItem) => {
    setTradeTargetItem(item);
    // Seleciona por padrão um jogador da mesma rota (se existir), senão o primeiro do elenco
    const sameRole = roster.find((p) => p.role === item.player.role);
    const defaultPick = sameRole ?? roster[0];
    setTradeOfferedIgn(defaultPick?.ign ?? "");
    const ovrDiff = (defaultPick ? Math.round(playerOverall(defaultPick)) : 70) - Math.round(item.ovr);
    setTradeCashK(ovrDiff < 0 ? Math.min(1500, Math.abs(ovrDiff) * 40) : 0);
    setTradeResult(null);
    setTradeError(null);
    setTradeThinking(false);
  };

  const handleSubmitTradeToAI = async () => {
    if (!tradeTargetItem) return;
    const offered = roster.find((p) => p.ign === tradeOfferedIgn);
    if (!offered) return;
    const offeredOvr = Math.round(playerOverall(offered));
    const targetOvr = Math.round(tradeTargetItem.ovr);
    const hostLevel = tradeTargetItem.hostilityLevel ?? 0;

    setTradeThinking(true);
    setTradeError(null);
    try {
      if (isGeminiEnabled()) {
        const universeContext = buildSimulatorUniverseContext({
          championships: storeChampionships,
          career: storeCareer,
          game: activeGame,
          focusTeamNames: [liveTeam.name, tradeTargetItem.teamName],
          focusPlayerIgns: [offered.ign, tradeTargetItem.player.ign],
        });
        const res = await evaluateTradeWithAI({
          game: activeGame,
          myTeamName: liveTeam.name,
          rivalTeamName: tradeTargetItem.teamName,
          offeredPlayer: {
            ign: offered.ign,
            role: offered.role,
            ovr: offeredOvr,
            age: offered.age ?? 21,
            country: offered.country,
          },
          targetPlayer: {
            ign: tradeTargetItem.player.ign,
            role: tradeTargetItem.player.role,
            ovr: targetOvr,
            age: tradeTargetItem.player.age ?? 21,
            country: tradeTargetItem.player.country,
          },
          cashPaidByMeK: tradeCashK,
          hostilityLevel: hostLevel,
          universeContext,
        });
        setTradeResult(res);
      } else {
        // Avaliação local justa caso IA Gemini esteja desligada
        const penalty = hostLevel * 180;
        const neededCash = Math.max(0, (targetOvr - offeredOvr) * 45 + penalty);
        if (tradeCashK >= neededCash) {
          setTradeResult({
            decision: "accept",
            gmQuote: `Fechado! Acreditamos que ${offered.ign} encaixa muito bem no nosso projeto na ${tradeTargetItem.teamName}.`,
            reasoning: "Troca equilibrada para ambos os clubes.",
          });
        } else if (targetOvr - offeredOvr <= 12) {
          setTradeResult({
            decision: "counter",
            gmQuote: `Para liberar ${tradeTargetItem.player.ign} nessa troca por ${offered.ign}, precisamos de uma compensação financeira maior.`,
            reasoning: "Diferença de valor de mercado entre os atletas.",
            counterCashK: Math.round(neededCash),
          });
        } else {
          setTradeResult({
            decision: "reject",
            gmQuote: `Sem chance. Não vamos abrir mão de ${tradeTargetItem.player.ign} por essa proposta.`,
            reasoning: "Proposta muito abaixo do valor do jogador alvo.",
          });
        }
      }
    } catch (err) {
      setTradeError(err instanceof Error ? err.message : "Erro ao consultar GM rival.");
    } finally {
      setTradeThinking(false);
    }
  };

  const confirmTrade = (cashPaidByMeK: number) => {
    if (!tradeTargetItem || !tradeOfferedIgn) return;
    if (cashPaidByMeK > availableBudget) {
      setTradeError(`Caixa insuficiente ($${cashPaidByMeK}k > $${availableBudget}k disponíveis).`);
      return;
    }
    const ok = executePlayerTrade({
      game: activeGame,
      myTeamName: liveTeam.name,
      rivalTeamName: tradeTargetItem.teamName,
      myPlayerIgn: tradeOfferedIgn,
      rivalPlayerIgn: tradeTargetItem.player.ign,
      cashPaidByMeK,
    });
    if (ok) {
      toast.success(
        `🔄 Troca concluída! ${tradeTargetItem.player.ign} chegou à ${liveTeam.name} e ${tradeOfferedIgn} foi para ${tradeTargetItem.teamName}.`,
      );
      setTradeTargetItem(null);
      setTradeResult(null);
    }
  };

  const handleHireCustom = () => {
    if (!isMyClub) return;
    const ign = customIgn.trim();
    if (!ign || customEstimatedSalary > availableBudget) return;
    const clamped = Math.max(20, Math.min(98, Math.round(customOvr)));
    const hasStarterInRole = roster.some((p) => !p.sub && p.role === customRole);
    const newPlayer: Player = {
      id: uid(),
      ign,
      role: customRole,
      age: 21,
      sub: hasStarterInRole,
      custom: true,
      contractSplits: customSplits,
      salary: customEstimatedSalary,
      attrs: {
        mechanics: clamped,
        gameIq: Math.max(20, Math.min(98, clamped - 1)),
        clutch: Math.max(20, Math.min(98, clamped - 2)),
        consistency: clamped,
        aggression: clamped,
        adaptability: clamped,
        intlExperience: Math.max(15, Math.min(95, clamped - 10)),
        mentality: clamped,
      },
    };
    controlTeamRoster(activeGame, liveTeam.name, [...roster, newPlayer]);
    adjustControlledCash(-customEstimatedSalary, `Contratação: ${ign} (${customSplits} splits)`);
    setCustomIgn("");
  };

  const careerEntry = career?.[activeGame]?.[normKey];

  const isSerieB = useMemo(() => {
    if (championship?.serieB?.teams.some((t) => t.name.trim().toLowerCase() === normKey)) {
      return true;
    }
    return storeChampionships.some(
      (c) =>
        (c.game ?? "lol") === activeGame &&
        c.serieB?.teams.some((t) => t.name.trim().toLowerCase() === normKey),
    );
  }, [championship, storeChampionships, activeGame, normKey]);

  const teamBudget = useMemo(
    () =>
      getTeamBaseBudget(
        liveTeam,
        liveTeam.region || championship?.region,
        (careerEntry?.titles ?? 0) > 0,
        isSerieB,
        career,
        activeGame,
      ),
    [liveTeam, championship?.region, careerEntry?.titles, isSerieB, career, activeGame],
  );

  const currentPayroll = useMemo(
    () =>
      roster.reduce(
        (sum, p) => sum + getPlayerSalary(p, liveTeam.region || championship?.region, career, activeGame),
        0,
      ),
    [roster, liveTeam.region, championship?.region, career, activeGame],
  );

  const availableBudget = isMyClub && controlledClub
    ? controlledClub.cash
    : Math.max(0, teamBudget - currentPayroll);
  const teamRegionEff = liveTeam.region || championship?.region;
  const currentStarterImports = useMemo(
    () => starters.filter((p) => isPlayerImport(p, teamRegionEff)).length,
    [starters, teamRegionEff],
  );
  const localIdentity = useMemo(
    () => getLocalIdentityStatus(starters, teamRegionEff),
    [starters, teamRegionEff],
  );

  type MarketStatus = "accessible" | "expensive" | "uninterested";
  interface MarketItem {
    player: Player;
    teamName: string;
    isFree: boolean;
    ovr: number;
    salary: number;
    buyout: number;
    contractSplits: number;
    status: MarketStatus;
    reason?: string;
    hostilityLevel?: number;
  }

  const evaluatedMarket = useMemo<MarketItem[]>(() => {
    if (!isEffectiveManage) return [];
    const currentIgns = new Set(roster.map((p) => p.ign.trim().toLowerCase()));
    const retiredIgns = collectRetiredIgns(storeChampionships, activeGame);
    const seen = new Set<string>(retiredIgns);
    const raw: { player: Player; currentTeam: Team | null; teamName: string; isFree: boolean }[] = [];

    // 1. Jogadores nos campeonatos ativos do jogo
    for (const c of storeChampionships) {
      if ((c.game ?? "lol") !== activeGame) continue;
      for (const t of [...c.teams, ...(c.serieB?.teams ?? [])]) {
        if (t.name.trim().toLowerCase() === normKey) continue;
        for (const p of t.roster ?? []) {
          const key = p.ign.trim().toLowerCase();
          if (!key || currentIgns.has(key) || seen.has(key)) continue;
          seen.add(key);
          raw.push({
            player: p,
            currentTeam: t,
            teamName: t.name,
            isFree: false,
          });
        }
      }
    }

    // 2. Banco completo do jogo (ligas não abertas ou jogadores demitidos -> agentes livres)
    if (activeGame === "lol") {
      for (const [reg, teams] of Object.entries(REAL_ROSTERS)) {
        for (const st of teams) {
          const built = ensureRoster({ id: "", name: st.name, tag: "", region: reg }) ?? [];
          for (const p of built) {
            const key = p.ign.trim().toLowerCase();
            if (!key || currentIgns.has(key) || seen.has(key)) continue;
            seen.add(key);
            raw.push({
              player: { ...p, sub: false },
              currentTeam: null,
              teamName: `Livre (${reg})`,
              isFree: true,
            });
          }
        }
      }
    } else {
      for (const spec of CS2_ALL_TEAMS_DB) {
        const built = getCs2TeamRoster(spec.name, spec.tag) ?? [];
        for (const p of built) {
          const key = p.ign.trim().toLowerCase();
          if (!key || currentIgns.has(key) || seen.has(key)) continue;
          seen.add(key);
          raw.push({
            player: { ...p, sub: false },
            currentTeam: null,
            teamName: `Livre (${spec.region})`,
            isFree: true,
          });
        }
      }
    }

    return raw.map(({ player, currentTeam, teamName, isFree }) => {
      const ovr = playerOverall(player);
      const salary = getPlayerSalary(player, teamRegionEff, career, activeGame);
      const contractSplits = isFree ? 0 : getPlayerContractSplits(player);
      const rawBuyout = isFree
        ? 0
        : getPlayerBuyout(player, currentTeam?.region || teamRegionEff, career, activeGame);
      const victimHost = !isFree
        ? storeCareer.controlledClub?.hostility?.[teamName.trim().toLowerCase()]
        : undefined;
      const hostilityLevel = victimHost?.level ?? 0;
      const antiPoachMult =
        hostilityLevel >= 3 ? 3.5 : hostilityLevel === 2 ? 2.5 : hostilityLevel === 1 ? 1.6 : 1;
      const riotTaxMult = storeCareer.riotGlobal?.taxMultiplier ?? 1;
      const buyout = Math.round(rawBuyout * antiPoachMult * riotTaxMult);
      const totalCost = salary + buyout;
      const isImp = isPlayerImport(player, teamRegionEff);
      const replacingStarter = starters.find((s) => s.role === player.role);
      const replacingIsImp = replacingStarter ? isPlayerImport(replacingStarter, teamRegionEff) : false;
      const projectedImports =
        currentStarterImports + (isImp && !replacingIsImp ? 1 : 0);
      const effectiveImportCap = getEffectiveImportCap(storeCareer);
      const violatesRiotImportCap =
        isImp && projectedImports > effectiveImportCap;
      const banCheck = evaluateTransferBanForSigning({
        clubName: liveTeam.name,
        currentRoster: roster,
        candidateRole: player.role,
        isCandidateFreeAgent: isFree,
        riotGlobal: storeCareer.riotGlobal,
      });

      let uninterestedReason: string | undefined;
      let departureNote: string | undefined;

      if (!banCheck.allowed) {
        uninterestedReason = banCheck.reason;
      } else if (violatesRiotImportCap) {
        uninterestedReason = `⚖️ Limite oficial de estrangeiros: máx ${effectiveImportCap} imports titulares`;
      } else {
        const evalRes = evaluatePlayerTransferInterest({
          player,
          targetTeam: liveTeam,
          targetStarters: starters,
          replacedStarter: replacingStarter,
          fromTeam: currentTeam ?? undefined,
          fromStarters: currentTeam ? pickStarters(currentTeam.roster ?? []) : undefined,
          fromRegion: currentTeam?.region,
          isImport: isImp,
          isSerieB,
          career,
          game: activeGame,
        });
        if (!evalRes.accepts) {
          uninterestedReason = evalRes.rejectionReason;
        } else {
          departureNote = banCheck.exemptionNote
            ? evalRes.departureNote
              ? `${banCheck.exemptionNote} · ${evalRes.departureNote}`
              : banCheck.exemptionNote
            : evalRes.departureNote;
        }
      }

      const hostilityNote =
        hostilityLevel >= 3
          ? `⛔ ${teamName} em EMBARGO contra você (multa +250%)`
          : hostilityLevel === 2
            ? `🔥 ${teamName} em GUERRA com você (multa +150%)`
            : hostilityLevel === 1
              ? `😠 ${teamName} irritada com você (multa +60%)`
              : undefined;

      if (uninterestedReason) {
        return {
          player,
          teamName,
          isFree,
          ovr,
          salary,
          buyout,
          contractSplits,
          status: "uninterested" as const,
          reason: hostilityNote ? `${hostilityNote} · ${uninterestedReason}` : uninterestedReason,
          hostilityLevel,
        };
      }

      if (totalCost > availableBudget) {
        return {
          player,
          teamName,
          isFree,
          ovr,
          salary,
          buyout,
          contractSplits,
          status: "expensive" as const,
          reason:
            buyout > 0
              ? `Sem orçamento (Salário $${salary}k + Multa $${buyout}k > $${availableBudget}k)`
              : `Sem orçamento ($${salary}k > $${availableBudget}k)`,
          hostilityLevel,
        };
      }

      return {
        player,
        teamName,
        isFree,
        ovr,
        salary,
        buyout,
        contractSplits,
        status: "accessible" as const,
        reason: hostilityNote ?? departureNote,
        hostilityLevel,
      };
    });
  }, [
    isEffectiveManage,
    roster,
    storeChampionships,
    activeGame,
    normKey,
    teamRegionEff,
    career,
    careerEntry,
    liveTeam.culture,
    currentStrength,
    starters,
    currentStarterImports,
    isSerieB,
    availableBudget,
    storeCareer.controlledClub?.hostility,
    storeCareer.riotGlobal?.importCap,
    storeCareer.riotGlobal?.taxMultiplier,
    storeCareer.riotGlobal?.bannedClubs,
    storeCareer.riotGlobal?.emergencyExemptions,
  ]);

  const marketCounts = useMemo(
    () => ({
      accessible: evaluatedMarket.filter((m) => m.status === "accessible").length,
      free: evaluatedMarket.filter((m) => m.isFree).length,
      all: evaluatedMarket.length,
    }),
    [evaluatedMarket],
  );

  const filteredMarket = useMemo(() => {
    const q = marketQuery.trim().toLowerCase();
    return evaluatedMarket
      .filter((item) => {
        if (marketFilter === "accessible" && item.status !== "accessible") return false;
        if (marketFilter === "free" && !item.isFree) return false;
        if (marketRoleFilter !== "all" && item.player.role !== marketRoleFilter) return false;
        if (!q) return true;
        return (
          item.player.ign.toLowerCase().includes(q) ||
          item.teamName.toLowerCase().includes(q) ||
          (item.player.country ?? "").toLowerCase().includes(q) ||
          roleLabel(item.player.role).toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const rank = (s: MarketStatus) => (s === "accessible" ? 0 : s === "expensive" ? 1 : 2);
        if (marketFilter === "all") {
          const rDiff = rank(a.status) - rank(b.status);
          if (rDiff !== 0) return rDiff;
        }
        return b.ovr - a.ovr;
      });
  }, [evaluatedMarket, marketFilter, marketRoleFilter, marketQuery, activeGame]);

  // ---------- Navegação do mercado POR TIME (clica no time e vê o elenco) ----------
  interface MarketTeamEntry {
    key: string;
    team: Team;
    region: string;
    items: MarketItem[];
    strength: number;
    accessible: number;
  }

  const marketTeams = useMemo<MarketTeamEntry[]>(() => {
    if (!isEffectiveManage) return [];
    const teamByKey = new Map<string, Team>();
    for (const c of storeChampionships) {
      if ((c.game ?? "lol") !== activeGame) continue;
      for (const t of [...c.teams, ...(c.serieB?.teams ?? [])]) {
        const k = t.name.trim().toLowerCase();
        if (k === normKey) continue;
        // Prefere a versão com elenco estruturado
        const prev = teamByKey.get(k);
        if (!prev || ((t.roster?.length ?? 0) > (prev.roster?.length ?? 0))) teamByKey.set(k, t);
      }
    }
    const grouped = new Map<string, MarketItem[]>();
    for (const item of evaluatedMarket) {
      if (item.isFree) continue;
      const k = item.teamName.trim().toLowerCase();
      const arr = grouped.get(k) ?? [];
      arr.push(item);
      grouped.set(k, arr);
    }
    const out: MarketTeamEntry[] = [];
    for (const [k, items] of grouped) {
      const t = teamByKey.get(k);
      if (!t) continue;
      out.push({
        key: k,
        team: t,
        region: t.region || "—",
        items,
        strength: Math.round(rosterStrength(t.roster) ?? 0),
        accessible: items.filter((i) => i.status === "accessible").length,
      });
    }
    return out.sort(
      (a, b) =>
        a.region.localeCompare(b.region) || b.strength - a.strength || a.team.name.localeCompare(b.team.name),
    );
  }, [isEffectiveManage, storeChampionships, activeGame, normKey, evaluatedMarket]);

  const visibleMarketTeams = useMemo(() => {
    const q = teamQuery.trim().toLowerCase();
    if (!q) return marketTeams;
    return marketTeams.filter(
      (e) =>
        e.team.name.toLowerCase().includes(q) ||
        e.team.tag.toLowerCase().includes(q) ||
        e.region.toLowerCase().includes(q) ||
        e.items.some((i) => i.player.ign.toLowerCase().includes(q)),
    );
  }, [marketTeams, teamQuery]);

  const browsedTeam = useMemo(
    () => marketTeams.find((e) => e.key === browseTeamKey) ?? null,
    [marketTeams, browseTeamKey],
  );

  const renderMarketRow = (item: MarketItem) => (
    <div
      key={`${item.teamName}-${item.player.id}-${item.player.ign}`}
      className={`flex items-center justify-between gap-2 rounded border px-2.5 py-1.5 ${
        item.status === "accessible"
          ? "border-border/50 bg-black/25"
          : "border-border/30 bg-black/15 opacity-75"
      }`}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <PlayerAvatar ign={item.player.ign} role={item.player.role} country={item.player.country} size="sm" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="rounded bg-muted/50 px-1 py-0.5 text-[10px] font-mono text-muted-foreground shrink-0">
              {roleLabel(item.player.role)}
            </span>
            <CountryFlag code={item.player.country} size="xs" />
            <span className="truncate text-xs font-bold text-foreground">{item.player.ign}</span>
            {item.player.sub ? (
              <span className="shrink-0 rounded border border-border/50 px-1 text-[9px] font-mono text-muted-foreground">
                RES
              </span>
            ) : null}
            <span className="truncate text-[10px] text-muted-foreground">· {item.teamName}</span>
          </div>
          {item.reason && (
            <p className="mt-0.5 truncate text-[10px] text-muted-foreground">{item.reason}</p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <span className="text-[10px] font-mono text-muted-foreground">
          ${item.salary}k{item.buyout > 0 ? ` + $${item.buyout}k multa` : ""}
        </span>
        <span className="text-[11px] font-mono font-bold text-gold">{Math.round(item.ovr)}</span>
        <button
          type="button"
          onClick={() => openNegotiation(item)}
          title={
            item.status === "uninterested"
              ? "Negociação difícil — tente convencer com uma proposta forte"
              : "Abrir negociação de contrato"
          }
          className={`rounded border px-2.5 py-1 text-[10px] font-bold uppercase transition-all ${
            item.status === "uninterested"
              ? "border-rose-500/40 bg-rose-500/10 text-rose-300 hover:bg-rose-500/25"
              : item.status === "expensive"
                ? "border-amber-500/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25"
                : "border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
          }`}
        >
          {item.status === "uninterested" ? "Tentar Negociar" : "Negociar"}
        </button>
        {!item.isFree && roster.length > 0 && (
          <button
            type="button"
            onClick={() => openTradeModal(item)}
            title={`Oferecer um jogador seu para ${item.teamName} em troca de ${item.player.ign}`}
            className="rounded border border-sky-400/50 bg-sky-500/15 px-2 py-1 text-[10px] font-bold uppercase text-sky-300 transition-all hover:bg-sky-500/30"
          >
            🔄 Trocar
          </button>
        )}
      </div>
    </div>
  );

  const customEstimatedSalary = useMemo(() => {
    const clamped = Math.max(20, Math.min(98, Math.round(customOvr)));
    return getPlayerSalary(
      {
        id: "tmp",
        ign: customIgn || "Novo",
        role: customRole,
        attrs: { mechanics: clamped, gameIq: clamped, clutch: clamped, mentality: clamped },
      },
      teamRegionEff,
      career,
      activeGame,
    );
  }, [customOvr, customIgn, customRole, teamRegionEff, career, activeGame]);

  const matchTeam = (name?: string, tag?: string) => {
    if (!name) return false;
    const n = name.trim().toLowerCase();
    const t = (tag ?? "").trim().toLowerCase();
    return n === normKey || (normTag !== "" && t !== "" && t === normTag);
  };

  const formatConquestDate = (dateStr?: string): string => {
    if (!dateStr) return "Temporada Oficial";
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      return d.toLocaleDateString("pt-BR", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      });
    } catch {
      return dateStr;
    }
  };

  interface DetailedTitle {
    key: string;
    titleName: string;
    tourney: string;
    split: string;
    dateFormatted: string;
    rawDate?: string;
  }

  const normTitleSplit = (s: string) =>
    s
      .replace(/\s*\(Série B\)\s*$/i, "")
      .replace(/[·\-_/]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();

  const titleMap = new Map<string, DetailedTitle>();

  // 1. Títulos registrados no Hall da Fama permanente da Carreira (career.titles)
  for (const t of career?.titles ?? []) {
    if ((t.game ?? "lol") !== activeGame) continue;
    if (matchTeam(t.teamName, t.teamTag)) {
      const tourney = canonicalTournamentName(t.champName || championship?.name || "Campeonato Oficial");
      const split = t.label || "Edição Oficial";
      const key = `${tourney.toLowerCase()}:::${normTitleSplit(split)}`;
      titleMap.set(key, {
        key,
        titleName: `Campeão do ${tourney}`,
        tourney,
        split,
        dateFormatted: formatConquestDate(t.at),
        rawDate: t.at,
      });
    }
  }

  // 2. Títulos salvos no histórico das edições (championship.history)
  const allPool = (championship ? [championship, ...effectiveChampionships] : effectiveChampionships)
    .filter((c) => (c.game ?? "lol") === activeGame);
  for (const c of allPool) {
    const listA = (c.history ?? []).map((h) => ({ h, div: "Série A", cName: c.name }));
    const listB = (c.serieB?.history ?? []).map((h) => ({ h, div: "Série B", cName: `${c.name} (Série B)` }));
    for (const { h, cName } of [...listA, ...listB]) {
      if (matchTeam(h.teamName, h.teamTag)) {
        const tourney = canonicalTournamentName(cName || "Campeonato Oficial");
        const rawSplit = h.splitLabel || c.season || "Split Oficial";
        const canonicalSplit = extractSeasonFromChampName(cName, rawSplit);
        const key = `${tourney.toLowerCase()}:::${normTitleSplit(canonicalSplit)}`;
        const altKey = `${tourney.toLowerCase()}:::${normTitleSplit(rawSplit)}`;
        const existingKey = titleMap.has(key) ? key : titleMap.has(altKey) ? altKey : key;
        if (!titleMap.has(existingKey) || h.savedAt) {
          titleMap.set(existingKey, {
            key: existingKey,
            titleName: `Campeão do ${tourney}`,
            tourney,
            split: rawSplit,
            dateFormatted: formatConquestDate(h.savedAt),
            rawDate: h.savedAt,
          });
        }
      }
    }
  }

  // 3. Se a pontuação de carreira tiver títulos históricos anteriores
  const expectedTotal = careerEntry?.titles ?? 0;
  if (expectedTotal > titleMap.size) {
    const diff = expectedTotal - titleMap.size;
    const defaultLeague = championship?.name || team.region || "Liga Oficial";
    for (let i = 0; i < diff; i++) {
      const tourney = defaultLeague;
      const split = `Split ${i + 1}`;
      const key = `hist-${i}-${tourney.toLowerCase()}`;
      titleMap.set(key, {
        key,
        titleName: `Campeão da ${tourney}`,
        tourney,
        split,
        dateFormatted: "Conquistado nesta carreira",
      });
    }
  }

  const titleList = Array.from(titleMap.values()).sort((a, b) => {
    if (a.rawDate && b.rawDate) return b.rawDate.localeCompare(a.rawDate);
    return 0;
  });

  // Estatísticas calculadas (CareerTeam usa wins/losses/played; fallback para campos legados matchesWon/matchesLost)
  const rating = careerEntry?.rating ?? 50;
  const points = careerEntry?.points ?? 0;
  const matchesWon = careerEntry?.wins ?? careerEntry?.matchesWon ?? 0;
  const matchesLost = careerEntry?.losses ?? careerEntry?.matchesLost ?? 0;
  const totalMatches = Math.max(careerEntry?.played ?? 0, matchesWon + matchesLost);
  const winRate = totalMatches > 0 ? Math.round((matchesWon / totalMatches) * 100) : 0;

  // Momentum no campeonato atual
  const teamMomentum = championship?.momentum?.[team.id];
  const form = teamMomentum?.form ?? 50;
  const streak = teamMomentum?.streak ?? 0;

  // Histórico de acessos (subiu) e rebaixamentos (caiu) — exibido apenas dentro do perfil ao clicar
  const divisionMovements = useMemo(
    () =>
      computeTeamDivisionMovements(
        liveTeam,
        activeGame,
        career ?? storeCareer,
        allPool,
      ),
    [liveTeam, activeGame, career, storeCareer, championship, effectiveChampionships],
  );

  // Desempenho detalhado do time em todos os campeonatos disputados (colocação + V-D)
  const teamChampPerformances = useMemo(
    () =>
      buildTeamChampionshipPerformances({
        team: liveTeam,
        game: activeGame,
        championships: allPool,
        career: career ?? storeCareer,
      }),
    [liveTeam, activeGame, championship, effectiveChampionships, career, storeCareer],
  );

  const teamChampSummary = useMemo(
    () => summarizeTeamChampionships(teamChampPerformances),
    [teamChampPerformances],
  );

  const hasIntlChamps = teamChampPerformances.some((e) => e.isInternational);
  const hasLocalChamps = teamChampPerformances.some((e) => e.division === "serieA");
  const hasSerieBChamps = teamChampPerformances.some((e) => e.division === "serieB");

  const filteredChampPerformances = useMemo(() => {
    if (champFilter === "intl") return teamChampPerformances.filter((e) => e.isInternational);
    if (champFilter === "local") return teamChampPerformances.filter((e) => e.division === "serieA");
    if (champFilter === "serieB") return teamChampPerformances.filter((e) => e.division === "serieB");
    return teamChampPerformances;
  }, [teamChampPerformances, champFilter]);

  // Histórico de confrontos por competição (atuais, agendados e splits antigos arquivados)
  const competitionGroups = useMemo(
    () =>
      buildTeamCompetitionHistory({
        team: liveTeam,
        game: activeGame,
        championships: allPool,
        currentChampionshipId: championship?.id,
      }),
    [liveTeam, activeGame, championship, effectiveChampionships],
  );

  const selectedCompetition = useMemo(() => {
    if (competitionGroups.length === 0) return null;
    if (historyCompKey) {
      const found = competitionGroups.find((g) => g.key === historyCompKey);
      if (found) return found;
    }
    return competitionGroups[0];
  }, [competitionGroups, historyCompKey]);

  const filteredHistoryMatches = useMemo(() => {
    if (!selectedCompetition) return [];
    return selectedCompetition.matches.filter((m) => {
      if (historyMatchFilter === "played") return m.outcome === "win" || m.outcome === "loss";
      if (historyMatchFilter === "upcoming") return m.outcome === "upcoming";
      if (historyMatchFilter === "win") return m.outcome === "win";
      if (historyMatchFilter === "loss") return m.outcome === "loss";
      return true;
    });
  }, [selectedCompetition, historyMatchFilter]);

  // Lista de todos os clubes da Série B disponíveis para receber doação do clube controlado
  const serieBTargets = useMemo(() => {
    if (!controlledClub || controlledClub.game !== activeGame) return [];
    const myKey = controlledClub.teamName.trim().toLowerCase();
    const map = new Map<string, { name: string; tag: string; leagueName: string; budget: number }>();
    for (const c of storeChampionships) {
      if ((c.game ?? "lol") !== activeGame || !c.serieB) continue;
      for (const t of c.serieB.teams) {
        const k = t.name.trim().toLowerCase();
        if (k === myKey || map.has(k)) continue;
        map.set(k, {
          name: t.name,
          tag: t.tag,
          leagueName: c.name,
          budget: getTeamBaseBudget(t, c.region, false, true, career ?? storeCareer, activeGame),
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [controlledClub, activeGame, storeChampionships, career, storeCareer]);

  const effectiveDonateTarget =
    donateTargetName && serieBTargets.some((t) => t.name === donateTargetName)
      ? donateTargetName
      : (serieBTargets[0]?.name ?? "");

  const drawerContent = (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-sm animate-in fade-in"
      onClick={onClose}
    >
      <div
        className="h-full w-full max-w-xl border-l border-border bg-[#0b0c10] shadow-2xl flex flex-col overflow-hidden text-foreground animate-in slide-in-from-right duration-300"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header do Perfil */}
        <div
          className="relative border-b border-border p-6"
          style={{
            background: `linear-gradient(180deg, ${team.color || "oklch(0.28 0.06 240)"}33 0%, transparent 100%)`,
          }}
        >
          <button
            type="button"
            onClick={onClose}
            className="absolute top-4 right-4 rounded-lg p-2 text-muted-foreground hover:bg-muted/40 hover:text-foreground transition-colors"
          >
            <X className="h-5 w-5" />
          </button>

          <div className="flex items-center gap-4">
            <div className="relative rounded-2xl border border-border bg-card/60 p-2 shadow-xl">
              <TeamLogo team={team} className="h-20 w-20" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display text-2xl sm:text-3xl font-extrabold uppercase tracking-tight text-foreground">
                  {team.name}
                </h2>
                <span className="rounded bg-muted px-2 py-0.5 text-xs font-mono font-bold uppercase text-muted-foreground">
                  {team.tag}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2.5 text-xs text-muted-foreground">
                {team.guestInLeague ? (
                  <span className="inline-flex items-center gap-1.5 rounded border border-emerald-500/45 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-emerald-300">
                    <CountryFlag code={team.originRegion || "BR"} size="xs" />
                    Convidado BR · De favor na LCS
                  </span>
                ) : team.region ? (
                  <span className="flex items-center gap-1 font-semibold uppercase">
                    <Globe className="h-3.5 w-3.5" /> {team.region}
                  </span>
                ) : null}
                <span>·</span>
                <span className="font-semibold text-gold">
                  {titleList.length} Título(s)
                </span>
              </div>

              {/* Badges de Força & ELO */}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-1 rounded-md border border-gold/40 bg-gold/10 px-2.5 py-1 text-xs font-bold text-gold">
                  <TrendingUp className="h-3.5 w-3.5" /> ELO {Math.round(rating)}
                </div>
                <div className="inline-flex items-center gap-1 rounded-md border border-primary/40 bg-primary/10 px-2.5 py-1 text-xs font-bold text-primary">
                  <Activity className="h-3.5 w-3.5" /> Forma {form}%
                </div>
                {streak !== 0 ? (
                  <div
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-bold ${
                      streak > 0
                        ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/40"
                        : "bg-blood/20 text-blood border border-blood/40"
                    }`}
                  >
                    <Flame className="h-3.5 w-3.5" /> {streak > 0 ? `+${streak} V` : `${streak} D`}
                  </div>
                ) : null}
                {divisionMovements.promotions > 0 ? (
                  <div className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 py-1 text-xs font-bold text-emerald-400">
                    <ArrowUp className="h-3.5 w-3.5" /> Subiu {divisionMovements.promotions}x
                  </div>
                ) : null}
                {divisionMovements.relegations > 0 ? (
                  <div className="inline-flex items-center gap-1 rounded-md border border-rose-500/40 bg-rose-500/15 px-2 py-1 text-xs font-bold text-rose-400">
                    <ArrowDown className="h-3.5 w-3.5" /> Caiu {divisionMovements.relegations}x
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </div>

        {/* Abas */}
        <div className="flex overflow-x-auto border-b border-border bg-card/40 px-3 text-xs font-bold uppercase tracking-wider">
          <button
            type="button"
            onClick={() => setActiveTab("trophies")}
            className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 py-3 px-3 transition-colors ${
              activeTab === "trophies"
                ? "border-gold text-gold"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <Trophy className="h-4 w-4" /> Troféus ({titleList.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("roster")}
            className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 py-3 px-3 transition-colors ${
              activeTab === "roster"
                ? "border-gold text-gold"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <Users className="h-4 w-4" /> Elenco ({roster.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("stats")}
            className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 py-3 px-3 transition-colors ${
              activeTab === "stats"
                ? "border-gold text-gold"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <Shield className="h-4 w-4" /> Estatísticas
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("history")}
            className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 py-3 px-3 transition-colors ${
              activeTab === "history"
                ? "border-gold text-gold"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <Calendar className="h-4 w-4" /> Histórico ({competitionGroups.length})
          </button>
        </div>

        {/* Conteúdo das Abas */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* TAB 1: TROFÉUS */}
          {activeTab === "trophies" && (
            <div className="space-y-4">
              {teamGoldenRoad.records.length > 0 ? (
                <div className="rounded-xl border-2 border-gold/70 bg-gradient-to-r from-amber-500/20 via-yellow-400/15 to-amber-500/20 p-4 text-gold shadow-[0_0_20px_rgba(234,179,8,0.2)] space-y-2">
                  <div className="flex items-center gap-3">
                    <Trophy className="h-8 w-8 shrink-0 text-gold" />
                    <div>
                      <h4 className="font-display text-sm font-black uppercase tracking-wider">
                        ✨ Imortal da Golden Road ({teamGoldenRoad.records.map((r) => r.year).join(", ")})
                      </h4>
                      <p className="text-xs text-amber-100/90">
                        Venceu os 2 Splits da Liga Local, o MSI e o Worlds no mesmo ano.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 font-mono text-[10px] text-amber-200">
                    <span className="rounded border border-gold/50 bg-black/40 px-2 py-0.5">
                      👑 Privilégio: +12 Aura de Prestígio em Negociações
                    </span>
                    <span className="rounded border border-gold/50 bg-black/40 px-2 py-0.5">
                      ✨ Badge Global ✨ GR nas Tabelas e Ranking
                    </span>
                  </div>
                </div>
              ) : teamGoldenRoad.currentTracker &&
                teamGoldenRoad.currentTracker.alive &&
                teamGoldenRoad.currentTracker.legsCount >= 1 ? (
                <div className="rounded-xl border border-gold/40 bg-gold/10 p-3.5 space-y-2">
                  <div className="flex items-center justify-between font-mono text-[11px] font-bold uppercase text-gold">
                    <span>🔥 Corrida pela Golden Road ({teamGoldenRoad.currentTracker.year})</span>
                    <span>{teamGoldenRoad.currentTracker.legsCount}/4 Títulos</span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5 font-mono text-[10px]">
                    {[
                      { label: "Split 1", done: teamGoldenRoad.currentTracker.localSplitsWon.length >= 1 },
                      { label: "Split 2", done: teamGoldenRoad.currentTracker.localSplitsWon.length >= 2 },
                      { label: "MSI", done: teamGoldenRoad.currentTracker.hasMsi },
                      { label: "Worlds", done: teamGoldenRoad.currentTracker.hasWorlds },
                    ].map((leg) => (
                      <div
                        key={leg.label}
                        className={`rounded border px-2 py-1 text-center font-bold ${
                          leg.done
                            ? "border-gold/60 bg-gold/20 text-gold"
                            : "border-white/10 bg-black/30 text-muted-foreground"
                        }`}
                      >
                        {leg.done ? "✓" : "○"} {leg.label}
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {titleList.length >= 3 ? (
                <div className="flex items-center gap-3 rounded-xl border border-gold/50 bg-gold/15 p-4 text-gold">
                  <Award className="h-8 w-8 shrink-0" />
                  <div>
                    <h4 className="font-display text-sm font-black uppercase tracking-wider">
                      Dinastia Consagrada ({titleList.length} Títulos)
                    </h4>
                    <p className="text-xs text-gold/80">
                      Esta equipe construiu uma era dominante na história do cenário competitivo.
                    </p>
                  </div>
                </div>
              ) : null}

              <div className="space-y-2.5">
                {titleList.length === 0 ? (
                  <div className="rounded-xl border border-border/60 bg-card/20 p-8 text-center text-xs text-muted-foreground">
                    <Trophy className="mx-auto h-8 w-8 opacity-30 mb-2" />
                    Esta equipe ainda busca seu primeiro título oficial.
                  </div>
                ) : (
                  titleList.map((t, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between rounded-xl border border-gold/30 bg-card/40 p-3.5 hover:bg-card/70 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="rounded-xl bg-gold/20 p-2 text-gold shrink-0 border border-gold/40 shadow">
                          <Trophy className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <span className="font-display text-sm font-bold text-foreground block truncate">
                            {t.titleName}
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-xs text-muted-foreground">
                            <span className="font-semibold text-gold/90">{t.tourney}</span>
                            <span>·</span>
                            <span className="text-foreground/80 font-medium">{t.split}</span>
                            <span>·</span>
                            <span className="inline-flex items-center gap-1 font-mono text-[11px] text-muted-foreground">
                              <Calendar className="h-3 w-3 text-gold/80" /> {t.dateFormatted}
                            </span>
                          </div>
                        </div>
                      </div>
                      <span className="rounded bg-gold/20 border border-gold/40 px-2.5 py-1 text-xs font-mono font-bold text-gold shrink-0">
                        🏆 1º Lugar
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* TAB 2: ELENCO */}
          {activeTab === "roster" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-gold">
                    Titulares
                  </span>
                  <span className="rounded border border-border/60 bg-black/30 px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground">
                    Força {currentStrength}
                  </span>
                  {isMyClub && controlledClub && (
                    <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-mono font-bold text-emerald-300">
                      Seu Clube · Caixa ${controlledClub.cash}k
                    </span>
                  )}
                </div>

                {anotherClubControlled ? (
                  <span className="text-[10px] font-mono text-muted-foreground">
                    Você controla: <strong className="text-gold">{controlledClub?.teamName}</strong>
                  </span>
                ) : !controlledClub ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (claimControlledClub(activeGame, liveTeam, isSerieB)) {
                        setManageMode(true);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded border border-gold/50 bg-gold/10 px-2.5 py-1 text-[11px] font-mono font-bold text-gold transition-colors hover:bg-gold/20"
                  >
                    <SlidersHorizontal className="h-3 w-3" />
                    Assumir e controlar time
                  </button>
                ) : isMyClub ? (
                  <span className="inline-flex items-center gap-1.5 rounded border border-emerald-500/50 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-mono font-bold uppercase tracking-wider text-emerald-300">
                    👑 Seu Clube Oficial
                  </span>
                ) : null}
              </div>

              {!isMyClub && isSerieB && (
                <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/5 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                    <div>
                      <span className="text-muted-foreground">Orçamento de mercado: </span>
                      <strong className="text-gold">${teamBudget.toLocaleString("pt-BR")}k</strong>
                      {controlledClub && controlledClub.game === activeGame && (
                        <>
                          <span className="mx-2 text-border">|</span>
                          <span className="text-foreground">
                            Caixa da <strong>{controlledClub.teamName}</strong>:{" "}
                            <strong className="text-emerald-300">
                              ${controlledClub.cash.toLocaleString("pt-BR")}k
                            </strong>
                          </span>
                        </>
                      )}
                    </div>
                    {controlledClub && controlledClub.game === activeGame && (
                      <button
                        type="button"
                        onClick={() => setShowDonatePanel((v) => !v)}
                        className="rounded border border-emerald-500/50 bg-emerald-500/15 px-2.5 py-1 text-[10px] font-bold text-emerald-300 hover:bg-emerald-500/25 transition-colors"
                      >
                        {showDonatePanel ? "Fechar" : `💸 Doar p/ ${liveTeam.name}`}
                      </button>
                    )}
                  </div>

                  {showDonatePanel && controlledClub && controlledClub.game === activeGame && (
                    <div className="space-y-2 border-t border-emerald-500/20 pt-2 text-[11px] font-mono">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {[500, 2000, 10000, 50000].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setDonateAmountK(Math.min(preset, controlledClub.cash))}
                            disabled={controlledClub.cash <= 0}
                            className="rounded border border-border/60 bg-black/35 px-2 py-0.5 text-[10px] text-gold hover:border-gold/60 disabled:opacity-40"
                          >
                            ${preset >= 1000 ? `${preset / 1000}M` : `${preset}k`}
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={1}
                          max={Math.max(1, controlledClub.cash)}
                          value={donateAmountK}
                          onChange={(e) => setDonateAmountK(Math.max(0, Number(e.target.value) || 0))}
                          className="w-32 rounded border border-border bg-black/40 px-2 py-1 text-xs text-foreground"
                          placeholder="Valor ($k)"
                        />
                        <span className="text-[10px] text-muted-foreground">mil dólares ($k)</span>
                        <button
                          type="button"
                          disabled={donateAmountK <= 0 || donateAmountK > controlledClub.cash}
                          onClick={() => {
                            if (
                              donateToSerieBTeam({
                                targetTeamName: liveTeam.name,
                                amountK: donateAmountK,
                                game: activeGame,
                                championshipId: liveChamp?.id,
                              })
                            ) {
                              setShowDonatePanel(false);
                            }
                          }}
                          className="ml-auto rounded border border-emerald-500/50 bg-emerald-500/20 px-3 py-1 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/30 disabled:opacity-40"
                        >
                          Enviar Doação
                        </button>
                      </div>
                    </div>
                  )}

                  {(() => {
                    const recentMoves = (liveChamp?.transferHistory ?? [])
                      .filter(
                        (n) =>
                          (n.toTeam ?? "").trim().toLowerCase() === normKey ||
                          (n.fromTeam ?? "").trim().toLowerCase() === normKey,
                      )
                      .slice(0, 3);
                    if (recentMoves.length === 0) return null;
                    return (
                      <div className="space-y-1 border-t border-emerald-500/20 pt-2 text-[10px] font-mono text-muted-foreground">
                        <span className="block font-bold uppercase tracking-wider text-gold/90">
                          Últimas movimentações do clube:
                        </span>
                        {recentMoves.map((mv) => (
                          <p key={mv.id} className="leading-snug text-foreground/85">
                            • {mv.headline}
                          </p>
                        ))}
                      </div>
                    );
                  })()}
                </div>
              )}

              {isMyClub && controlledClub && (
                <div className="space-y-3">
                  {/* Painel financeiro real do clube (Patrocínio + Premiação + Caixa) */}
                  <div className="rounded-xl border border-emerald-500/30 bg-card/50 p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                      <div>
                        <span className="text-muted-foreground">Caixa do Clube: </span>
                        <strong className="text-emerald-300 text-xs">${controlledClub.cash}k</strong>
                        <span className="mx-2 text-border">|</span>
                        <span className="text-muted-foreground">
                          Patrocínio <strong className="text-foreground">{controlledClub.sponsorName}</strong>:{" "}
                          <strong className="text-gold">+${controlledClub.sponsorPerSplit}k/split</strong>
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => adjustControlledCash(999999999, "Aporte da Diretoria (Caixa Infinito)")}
                          className="rounded border border-amber-500/50 bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-300 hover:bg-amber-500/30 transition-colors"
                          title="Adicionar $999.999.999k ao caixa do clube"
                        >
                          💰 +$999M (Caixa Infinito)
                        </button>
                        {serieBTargets.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setShowDonatePanel((v) => !v)}
                            className="rounded border border-emerald-500/50 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300 hover:bg-emerald-500/25 transition-colors"
                            title="Doar dinheiro do seu caixa para qualquer clube da Série B"
                          >
                            💸 Doar p/ Série B
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setShowClubLedger((v) => !v)}
                          className="rounded border border-border/60 bg-black/30 px-2 py-0.5 text-[10px] text-muted-foreground hover:text-gold"
                        >
                          {showClubLedger ? "Ocultar extrato" : "Extrato"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm(`Tem certeza que deseja renunciar e deixar o cargo de dono da equipe ${liveTeam.name}?`)) {
                              releaseControlledClub();
                              setManageMode(false);
                            }
                          }}
                          className="rounded border border-blood/40 bg-blood/10 px-2 py-0.5 text-[10px] text-blood hover:bg-blood/20"
                        >
                          Deixar cargo
                        </button>
                      </div>
                    </div>

                    {showDonatePanel && serieBTargets.length > 0 && (
                      <div className="space-y-2 border-t border-emerald-500/25 pt-2.5 text-[11px] font-mono">
                        <div className="flex items-center justify-between">
                          <span className="font-bold uppercase tracking-wider text-emerald-300">
                            💸 Doar dinheiro para clube da Série B
                          </span>
                          <button
                            type="button"
                            onClick={() => setShowDonatePanel(false)}
                            className="text-[10px] text-muted-foreground hover:text-foreground"
                          >
                            Fechar
                          </button>
                        </div>
                        <select
                          value={effectiveDonateTarget}
                          onChange={(e) => setDonateTargetName(e.target.value)}
                          className="w-full rounded border border-border bg-black/50 px-2.5 py-1.5 text-xs text-foreground"
                        >
                          {serieBTargets.map((t) => (
                            <option key={t.name} value={t.name}>
                              {t.name} ({t.leagueName}) · Orçamento atual: ${t.budget.toLocaleString("pt-BR")}k
                            </option>
                          ))}
                        </select>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {[250, 500, 1000, 5000].map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => setDonateAmountK(Math.min(preset, controlledClub.cash))}
                              disabled={controlledClub.cash <= 0}
                              className="rounded border border-border/60 bg-black/35 px-2 py-0.5 text-[10px] text-gold hover:border-gold/60 disabled:opacity-40"
                            >
                              ${preset >= 1000 ? `${preset / 1000}M` : `${preset}k`}
                            </button>
                          ))}
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min={1}
                            max={Math.max(1, controlledClub.cash)}
                            value={donateAmountK}
                            onChange={(e) => setDonateAmountK(Math.max(0, Number(e.target.value) || 0))}
                            className="w-32 rounded border border-border bg-black/40 px-2 py-1 text-xs text-foreground"
                            placeholder="Valor ($k)"
                          />
                          <span className="text-[10px] text-muted-foreground">mil dólares ($k)</span>
                          <button
                            type="button"
                            disabled={
                              !effectiveDonateTarget ||
                              donateAmountK <= 0 ||
                              donateAmountK > controlledClub.cash
                            }
                            onClick={() => {
                              if (
                                donateToSerieBTeam({
                                  targetTeamName: effectiveDonateTarget,
                                  amountK: donateAmountK,
                                  game: activeGame,
                                  championshipId: liveChamp?.id,
                                })
                              ) {
                                setShowDonatePanel(false);
                              }
                            }}
                            className="ml-auto rounded border border-emerald-500/50 bg-emerald-500/20 px-3 py-1 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/30 disabled:opacity-40"
                          >
                            Enviar Doação
                          </button>
                        </div>
                      </div>
                    )}

                    {showClubLedger && (controlledClub.ledgerLog?.length ?? 0) > 0 && (
                      <div className="max-h-32 space-y-1 overflow-y-auto border-t border-border/40 pt-2 text-[10px] font-mono">
                        {controlledClub.ledgerLog!.map((entry) => (
                          <div key={entry.id} className="flex items-center justify-between">
                            <span className="truncate text-muted-foreground">{entry.label}</span>
                            <span
                              className={
                                entry.delta >= 0 ? "text-emerald-300 font-bold" : "text-blood font-bold"
                              }
                            >
                              {entry.delta >= 0 ? `+$${entry.delta}k` : `-$${Math.abs(entry.delta)}k`}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Propostas recebidas e Insatisfações do vestiário */}
                  {(controlledClub.offers.length > 0 || controlledClub.alerts.length > 0) && (
                    <div className="rounded-xl border border-amber-500/35 bg-amber-500/5 p-3 space-y-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300 block">
                        Escritório &amp; Vestiário ({controlledClub.offers.length + controlledClub.alerts.length})
                      </span>

                      {controlledClub.offers.map((offer) => (
                        <div
                          key={offer.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gold/40 bg-black/35 px-2.5 py-2 text-xs"
                        >
                          <div>
                            <span className="font-bold text-gold">Proposta por {offer.playerIgn}</span>
                            <p className="text-[11px] text-muted-foreground">
                              <strong>{offer.fromTeamName}</strong> oferece{" "}
                              <strong className="text-emerald-300">+${offer.amount}k</strong> pelo passe.
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                const targetP = roster.find(
                                  (p) =>
                                    p.ign.trim().toLowerCase() ===
                                    offer.playerIgn.trim().toLowerCase(),
                                );
                                if (!targetP) {
                                  respondClubOffer(offer.id, true);
                                  return;
                                }
                                setSellingTarget({
                                  player: targetP,
                                  incomingOffer: {
                                    offerId: offer.id,
                                    fromTeamName: offer.fromTeamName,
                                    amountK: offer.amount,
                                    isBiggerClub: offer.isBiggerClub,
                                  },
                                });
                              }}
                              className="rounded border border-gold/50 bg-gold/20 px-2 py-0.5 text-[10px] font-bold uppercase text-gold hover:bg-gold/30"
                            >
                              🤝 Negociar
                            </button>
                            <button
                              type="button"
                              onClick={() => respondClubOffer(offer.id, true)}
                              className="rounded border border-emerald-500/40 bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-300 hover:bg-emerald-500/30"
                            >
                              Aceitar
                            </button>
                            <button
                              type="button"
                              onClick={() => respondClubOffer(offer.id, false)}
                              className="rounded border border-blood/40 bg-blood/15 px-2 py-0.5 text-[10px] font-bold uppercase text-blood hover:bg-blood/25"
                            >
                              Recusar
                            </button>
                          </div>
                        </div>
                      ))}

                      {controlledClub.alerts.map((alert) => (
                        <div
                          key={alert.id}
                          className="flex items-start justify-between gap-2 rounded-lg border border-border/50 bg-black/30 px-2.5 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <span
                              className={`font-bold ${
                                alert.kind === "prize" || alert.kind === "sponsor"
                                  ? "text-emerald-300"
                                  : "text-amber-300"
                              }`}
                            >
                              {alert.title}
                            </span>
                            <p className="text-[11px] text-muted-foreground">{alert.message}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => dismissClubAlert(alert.id)}
                            className="shrink-0 rounded border border-border/60 px-2 py-0.5 text-[10px] font-mono text-muted-foreground hover:text-foreground"
                          >
                            Ok
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="rounded-xl border border-gold/30 bg-card/50 p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-gold inline-flex items-center gap-1.5">
                      <UserPlus className="h-3.5 w-3.5" /> Contratar jogador
                    </span>
                    <div className="flex items-center gap-1 rounded bg-black/30 p-0.5 text-[10px] font-mono">
                      <button
                        type="button"
                        onClick={() => setHireMode("market")}
                        className={`rounded px-2 py-0.5 ${
                          hireMode === "market"
                            ? "bg-gold/20 text-gold"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        Mercado
                      </button>
                      <button
                        type="button"
                        onClick={() => setHireMode("custom")}
                        className={`rounded px-2 py-0.5 ${
                          hireMode === "custom"
                            ? "bg-gold/20 text-gold"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        Criar novo
                      </button>
                    </div>
                  </div>

                  {hireMode === "market" ? (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-border/50 bg-black/30 px-2.5 py-1.5 text-[10px] font-mono">
                        <span className="text-muted-foreground">
                          Orçamento: <strong className="text-foreground">${teamBudget}k</strong> · Folha:{" "}
                          <strong className="text-foreground">${currentPayroll}k</strong>
                        </span>
                        <span>
                          Livre:{" "}
                          <strong className={availableBudget > 80 ? "text-emerald-300" : "text-amber-300"}>
                            ${availableBudget}k
                          </strong>{" "}
                          · Imports:{" "}
                          <strong
                            className={
                              localIdentity.level === "crisis"
                                ? "text-blood"
                                : localIdentity.level === "divided"
                                  ? "text-amber-300"
                                  : "text-foreground"
                            }
                            title={localIdentity.description}
                          >
                            {currentStarterImports} ({localIdentity.label})
                          </strong>
                        </span>
                      </div>

                      {/* Banner de Reação Furiosa da Diretoria Rival após compra de jogador */}
                      {rivalRageBanner && (
                        <div className="rounded-lg border-2 border-rose-500/70 bg-gradient-to-r from-rose-950/70 via-black/80 to-amber-950/40 p-3 space-y-1.5 shadow-[0_0_24px_-6px_rgba(244,63,94,0.6)]">
                          <div className="flex items-start justify-between gap-2">
                            <div className="font-display text-sm font-black uppercase tracking-wider text-rose-300">
                              {rivalRageBanner.headline}
                            </div>
                            <button
                              type="button"
                              onClick={() => setRivalRageBanner(null)}
                              className="text-muted-foreground hover:text-bone"
                              aria-label="Fechar aviso"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <p className="text-xs italic text-bone/95">
                            “{rivalRageBanner.quote}” — <span className="not-italic text-rose-300 font-semibold">CEO da {rivalRageBanner.teamName}</span>
                          </p>
                          <div className="flex flex-wrap items-center gap-2 pt-0.5 font-mono text-[10px]">
                            <span className="rounded border border-rose-400/50 bg-rose-500/20 px-2 py-0.5 font-bold text-rose-200">
                              {rivalRageBanner.level >= 3
                                ? "⛔ EMBARGO · Multa +250%"
                                : rivalRageBanner.level === 2
                                  ? "🔥 EM GUERRA · Multa +150%"
                                  : "😠 IRRITADO · Multa +60%"}
                            </span>
                            {rivalRageBanner.counterAttackIgn && (
                              <span className="rounded border border-amber-400/50 bg-amber-500/15 px-2 py-0.5 font-bold text-amber-200">
                                ⚔️ REVIDE: Enviaram proposta pra roubar {rivalRageBanner.counterAttackIgn}!
                              </span>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Alternar entre lista de jogadores e navegação por time */}
                      <div className="flex items-center gap-1 text-[10px] font-mono">
                        {[
                          { id: "players" as const, label: "👤 Jogadores" },
                          { id: "teams" as const, label: `🏟️ Por Time (${marketTeams.length})` },
                        ].map((v) => (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => {
                              setMarketView(v.id);
                              if (v.id === "players") setBrowseTeamKey(null);
                            }}
                            className={`rounded border px-2.5 py-1 font-bold uppercase tracking-wider ${
                              marketView === v.id
                                ? "border-gold bg-gold/20 text-gold"
                                : "border-border/50 text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            {v.label}
                          </button>
                        ))}
                      </div>

                      {marketView === "teams" ? (
                        browsedTeam ? (
                          <div className="space-y-2">
                            <div className="flex items-center justify-between gap-2 rounded border border-gold/30 bg-black/30 px-2.5 py-2">
                              <div className="flex min-w-0 items-center gap-2.5">
                                <TeamLogo team={browsedTeam.team} size={36} />
                                <div className="min-w-0">
                                  <div className="truncate font-display text-sm font-bold uppercase tracking-wider text-foreground">
                                    {browsedTeam.team.name}
                                  </div>
                                  <div className="text-[10px] font-mono text-muted-foreground">
                                    {browsedTeam.region} · Elenco {browsedTeam.strength} ·{" "}
                                    {browsedTeam.accessible}/{browsedTeam.items.length} acessíveis
                                  </div>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => setBrowseTeamKey(null)}
                                className="shrink-0 rounded border border-border/60 bg-black/40 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground hover:border-gold/50 hover:text-gold"
                              >
                                ← Todos os times
                              </button>
                            </div>
                            <div className="max-h-72 space-y-1 overflow-y-auto pr-1">
                              {[...browsedTeam.items]
                                .sort(
                                  (a, b) =>
                                    Number(!!a.player.sub) - Number(!!b.player.sub) ||
                                    (
                                      ["top", "jungle", "mid", "adc", "support"] as PlayerRole[]
                                    ).indexOf(a.player.role) -
                                      (
                                        ["top", "jungle", "mid", "adc", "support"] as PlayerRole[]
                                      ).indexOf(b.player.role) ||
                                    b.ovr - a.ovr,
                                )
                                .map(renderMarketRow)}
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-2">
                            <div className="relative">
                              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                              <input
                                type="text"
                                value={teamQuery}
                                onChange={(e) => setTeamQuery(e.target.value)}
                                placeholder="Buscar time, sigla, região ou jogador..."
                                className="w-full rounded border border-border/60 bg-black/30 py-1.5 pl-8 pr-2.5 text-xs text-foreground placeholder:text-muted-foreground focus:border-gold/50 focus:outline-none"
                              />
                            </div>
                            <div className="grid max-h-72 grid-cols-1 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2">
                              {visibleMarketTeams.length === 0 ? (
                                <p className="col-span-full py-3 text-center text-[11px] text-muted-foreground">
                                  Nenhum time encontrado.
                                </p>
                              ) : (
                                visibleMarketTeams.map((e) => {
                                  const host = storeCareer.controlledClub?.hostility?.[e.key];
                                  return (
                                  <button
                                    key={e.key}
                                    type="button"
                                    onClick={() => setBrowseTeamKey(e.key)}
                                    className={`flex items-center gap-2.5 rounded border px-2.5 py-2 text-left transition-colors ${
                                      host && host.level >= 2
                                        ? "border-rose-500/60 bg-rose-950/20 hover:border-rose-400"
                                        : host && host.level === 1
                                          ? "border-amber-500/50 bg-amber-950/15 hover:border-amber-400"
                                          : "border-border/50 bg-black/25 hover:border-gold/50 hover:bg-gold/5"
                                    }`}
                                  >
                                    <TeamLogo team={e.team} size={32} />
                                    <div className="min-w-0 flex-1">
                                      <div className="flex items-center gap-1.5">
                                        <span className="truncate text-xs font-bold uppercase text-foreground">
                                          {e.team.name}
                                        </span>
                                        {host && host.level >= 1 && (
                                          <span
                                            className={`shrink-0 rounded px-1 py-0.5 font-mono text-[8px] font-bold uppercase ${
                                              host.level >= 3
                                                ? "bg-rose-500/30 text-rose-200"
                                                : host.level === 2
                                                  ? "bg-rose-500/20 text-rose-300"
                                                  : "bg-amber-500/20 text-amber-300"
                                            }`}
                                          >
                                            {host.level >= 3 ? "⛔ Inimigo" : host.level === 2 ? "🔥 Guerra" : "😠 Puto"}
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-[10px] font-mono text-muted-foreground">
                                        {e.region} · {e.items.length} jogadores
                                      </div>
                                    </div>
                                    <div className="shrink-0 text-right">
                                      <div className="text-[11px] font-mono font-bold text-gold">
                                        {e.strength}
                                      </div>
                                      <div className="text-[9px] font-mono text-emerald-300/80">
                                        {e.accessible} acessíveis
                                      </div>
                                    </div>
                                  </button>
                                  );
                                })
                              )}
                            </div>
                          </div>
                        )
                      ) : (
                        <>
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1 text-[10px] font-mono">
                          {[
                            { id: "accessible" as const, label: `Acessíveis (${marketCounts.accessible})` },
                            { id: "free" as const, label: `Livres (${marketCounts.free})` },
                            { id: "all" as const, label: `Todos (${marketCounts.all})` },
                          ].map((tab) => (
                            <button
                              key={tab.id}
                              type="button"
                              onClick={() => {
                                setMarketFilter(tab.id);
                                setMarketLimit(40);
                              }}
                              className={`rounded border px-2 py-0.5 ${
                                marketFilter === tab.id
                                  ? "border-gold/60 bg-gold/20 text-gold"
                                  : "border-border/50 text-muted-foreground hover:text-foreground"
                              }`}
                            >
                              {tab.label}
                            </button>
                          ))}
                        </div>
                        <select
                          value={marketRoleFilter}
                          onChange={(e) => setMarketRoleFilter(e.target.value as "all" | PlayerRole)}
                          className="rounded border border-border/60 bg-black/30 px-2 py-0.5 text-[10px] font-mono text-foreground focus:border-gold/50 focus:outline-none"
                        >
                          <option value="all">Todas funções</option>
                          {(["top", "jungle", "mid", "adc", "support"] as PlayerRole[]).map((r) => (
                            <option key={r} value={r}>
                              {roleLabel(r)}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="relative">
                        <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                        <input
                          type="text"
                          value={marketQuery}
                          onChange={(e) => {
                            setMarketQuery(e.target.value);
                            setMarketLimit(40);
                          }}
                          placeholder="Buscar jogador por nick, time, país ou função..."
                          className="w-full rounded border border-border/60 bg-black/30 py-1.5 pl-8 pr-2.5 text-xs text-foreground placeholder:text-muted-foreground focus:border-gold/50 focus:outline-none"
                        />
                      </div>

                      <div className="max-h-56 space-y-1 overflow-y-auto pr-1">
                        {filteredMarket.length === 0 ? (
                          <p className="py-3 text-center text-[11px] text-muted-foreground">
                            {marketFilter === "accessible"
                              ? "Nenhum jogador acessível com esse filtro. Demita alguém para liberar folha ou veja a aba Todos."
                              : "Nenhum jogador encontrado."}
                          </p>
                        ) : (
                          <>
                            {filteredMarket.slice(0, marketLimit).map(renderMarketRow)}
                            {filteredMarket.length > marketLimit && (
                              <button
                                type="button"
                                onClick={() => setMarketLimit((l) => l + 40)}
                                className="w-full rounded border border-border/50 bg-black/25 py-1.5 text-[10px] font-mono uppercase tracking-wider text-muted-foreground hover:border-gold/40 hover:text-gold"
                              >
                                Mostrar mais ({filteredMarket.length - marketLimit} restantes)
                              </button>
                            )}
                          </>
                        )}
                      </div>
                        </>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-border/50 bg-black/30 px-2.5 py-1.5 text-[10px] font-mono">
                        <span className="text-muted-foreground">
                          Salário estimado: <strong className="text-gold">${customEstimatedSalary}k</strong>
                        </span>
                        <span>
                          Livre:{" "}
                          <strong
                            className={
                              customEstimatedSalary <= availableBudget
                                ? "text-emerald-300"
                                : "text-blood"
                            }
                          >
                            ${availableBudget}k
                          </strong>
                        </span>
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <input
                          type="text"
                          value={customIgn}
                          onChange={(e) => setCustomIgn(e.target.value)}
                          placeholder="Nick (IGN)"
                          className="rounded border border-border/60 bg-black/30 px-2.5 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus:border-gold/50 focus:outline-none"
                        />
                        <select
                          value={customRole}
                          onChange={(e) => setCustomRole(e.target.value as PlayerRole)}
                          className="rounded border border-border/60 bg-black/30 px-2 py-1.5 text-xs text-foreground focus:border-gold/50 focus:outline-none"
                        >
                          {(["top", "jungle", "mid", "adc", "support"] as PlayerRole[]).map((r) => (
                            <option key={r} value={r}>
                              {roleLabel(r)}
                            </option>
                          ))}
                        </select>
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-mono text-muted-foreground">OVR</span>
                          <input
                            type="number"
                            min={20}
                            max={98}
                            value={customOvr}
                            onChange={(e) => setCustomOvr(Number(e.target.value) || 50)}
                            className="w-full rounded border border-border/60 bg-black/30 px-2 py-1.5 text-xs font-mono text-gold focus:border-gold/50 focus:outline-none"
                          />
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-[11px] font-mono text-muted-foreground">
                          <span>Duração:</span>
                          {[1, 2, 3, 4].map((s) => (
                            <button
                              key={s}
                              type="button"
                              onClick={() => setCustomSplits(s)}
                              className={`rounded border px-2 py-0.5 text-[10px] font-bold ${
                                customSplits === s
                                  ? "border-gold bg-gold/20 text-gold"
                                  : "border-border/50 text-muted-foreground hover:text-foreground"
                              }`}
                            >
                              {s} {s === 1 ? "split" : "splits"}
                            </button>
                          ))}
                        </div>
                        <div className="flex items-center gap-1 text-[10px] font-mono">
                          {[
                            { label: "Médio 62", val: 62 },
                            { label: "Forte 78", val: 78 },
                            { label: "Craque 90", val: 90 },
                          ].map((preset) => (
                            <button
                              key={preset.val}
                              type="button"
                              onClick={() => setCustomOvr(preset.val)}
                              className={`rounded border px-1.5 py-0.5 ${
                                customOvr === preset.val
                                  ? "border-gold/60 bg-gold/20 text-gold"
                                  : "border-border/50 text-muted-foreground hover:text-foreground"
                              }`}
                            >
                              {preset.label}
                            </button>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={handleHireCustom}
                          disabled={!customIgn.trim() || customEstimatedSalary > availableBudget}
                          className="rounded border border-emerald-500/40 bg-emerald-500/20 px-3 py-1 text-[11px] font-bold uppercase text-emerald-300 hover:bg-emerald-500/30 disabled:opacity-40"
                        >
                          {customEstimatedSalary > availableBudget ? "Sem orçamento" : `Contratar (${customSplits} splits)`}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
                </div>
              )}

              {activeGame === "lol" && (() => {
                const liveCoach = ensureTeamCoach(liveTeam, teamRegionEff);
                const cOvr = coachOverall(liveCoach);
                const styleMeta = COACH_STYLE_META[liveCoach.style];
                const objectiveChamp =
                  liveChamp &&
                  (liveChamp.game ?? "lol") === "lol" &&
                  !liveChamp.isInternational &&
                  (!liveChamp.internationalLevel || liveChamp.internationalLevel === "none")
                    ? liveChamp
                    : storeChampionships.find(
                        (c) =>
                          (c.game ?? "lol") === "lol" &&
                          !c.isInternational &&
                          (!c.internationalLevel || c.internationalLevel === "none") &&
                          (c.teams.some((t) => t.name.trim().toLowerCase() === normKey) ||
                            (c.serieB?.teams ?? []).some(
                              (t) => t.name.trim().toLowerCase() === normKey,
                            )),
                      );
                const objectiveDivision: 1 | 2 =
                  objectiveChamp?.serieB?.teams.some(
                    (t) => t.name.trim().toLowerCase() === normKey,
                  )
                    ? 2
                    : 1;
                const coachObjective = objectiveChamp
                  ? evaluateCoachObjective({
                      team: liveTeam,
                      championship: objectiveChamp,
                      division: objectiveDivision,
                    })
                  : null;
                const objectiveStatusClass =
                  coachObjective?.status === "achieved"
                    ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-300"
                    : coachObjective?.status === "on_track"
                      ? "border-sky-400/45 bg-sky-500/15 text-sky-300"
                      : coachObjective?.status === "at_risk"
                        ? "border-amber-400/50 bg-amber-500/15 text-amber-300"
                        : "border-rose-400/50 bg-rose-500/15 text-rose-300";
                const leagueAvgForCoach =
                  starters.length > 0
                    ? starters.reduce((s, p) => s + playerOverall(p), 0) / starters.length
                    : 100;
                const coachMarketList = showCoachMarket
                  ? getAvailableCoachesForHire({
                      championships: storeChampionships,
                      currentTeamName: liveTeam.name,
                      region: teamRegionEff,
                      leagueAvgOvr: leagueAvgForCoach,
                    }).filter((item) => {
                      const q = coachQuery.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        item.coach.name.toLowerCase().includes(q) ||
                        (item.currentTeamName ?? "livre").toLowerCase().includes(q) ||
                        COACH_STYLE_META[item.coach.style].label.toLowerCase().includes(q)
                      );
                    })
                  : [];

                return (
                  <div className="mb-3 rounded-xl border border-gold/40 bg-gradient-to-r from-[#1d1810] via-[#131722] to-[#111520] p-3.5 shadow-md">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-lg border border-gold/50 bg-gold/15 text-gold">
                          <span className="font-mono text-[8px] font-bold uppercase tracking-widest text-gold/80">
                            COACH
                          </span>
                          <span className="font-display text-base font-extrabold leading-none">
                            {cOvr}
                          </span>
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <CountryFlag code={liveCoach.country} size="xs" />
                            <span className="font-display text-sm font-extrabold uppercase tracking-wider text-bone">
                              {liveCoach.name}
                            </span>
                            <span className="font-mono text-[10px] text-muted-foreground">
                              {liveCoach.age}a
                            </span>
                            <span
                              className={`rounded border px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase ${styleMeta.badgeClass}`}
                              title={styleMeta.description}
                            >
                              {styleMeta.label}
                            </span>
                            {(liveCoach.titles ?? 0) > 0 ? (
                              <span className="rounded border border-gold/40 bg-gold/10 px-1.5 py-0.5 font-mono text-[9px] font-bold text-gold">
                                🏆 {liveCoach.titles}
                              </span>
                            ) : null}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[10px] text-muted-foreground">
                            <span>DRF <strong className="text-sky-300">{liveCoach.attrs.draft}</strong></span>
                            <span>·</span>
                            <span>MAC <strong className="text-emerald-300">{liveCoach.attrs.macro}</strong></span>
                            <span>·</span>
                            <span>DEV <strong className="text-violet-300">{liveCoach.attrs.development}</strong></span>
                            <span>·</span>
                            <span>LID <strong className="text-amber-300">{liveCoach.attrs.leadership}</strong></span>
                            {((liveCoach.wins ?? 0) + (liveCoach.losses ?? 0)) > 0 ? (
                              <>
                                <span>·</span>
                                <span className="text-slate-300">
                                  {liveCoach.wins ?? 0}V–{liveCoach.losses ?? 0}D
                                </span>
                              </>
                            ) : null}
                          </div>
                          <p className="mt-1 text-[10px] text-muted-foreground/90">
                            {styleMeta.description} · Peso de 1/6 (equivalente a um titular) em campo, draft e evolução.
                          </p>
                        </div>
                      </div>

                      {isEffectiveManage ? (
                        <button
                          type="button"
                          onClick={() => setShowCoachMarket((v) => !v)}
                          className="shrink-0 rounded-lg border border-gold/50 bg-gold/15 px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-gold transition-colors hover:bg-gold hover:text-ink"
                        >
                          {showCoachMarket ? "Fechar Mercado" : "📋 Trocar Coach"}
                        </button>
                      ) : null}
                    </div>

                    {coachObjective ? (
                      <div className="mt-3 rounded-lg border border-gold/25 bg-[#0f131c]/85 px-3 py-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-[9px] font-bold uppercase tracking-widest text-gold/80">
                              Objetivo do Coach
                            </span>
                            <span className="text-[11px] font-bold text-bone">
                              {coachObjective.emoji} {coachObjective.label}
                            </span>
                            {objectiveChamp && objectiveChamp.id !== liveChamp?.id ? (
                              <span className="rounded border border-slate-600/60 bg-slate-800/60 px-1.5 py-0.5 font-mono text-[8px] uppercase text-slate-300">
                                {objectiveChamp.name}
                              </span>
                            ) : null}
                          </div>
                          <span
                            className={`rounded border px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider ${objectiveStatusClass}`}
                          >
                            {coachObjective.statusLabel}
                          </span>
                        </div>
                        <p className="mt-1 text-[10px] leading-relaxed text-slate-300/95">
                          {coachObjective.reasoning}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[9px] text-muted-foreground">
                          <span className="text-sky-300/90">
                            {coachObjective.scrimStrategyLabel}
                          </span>
                          <span className="hidden sm:inline">·</span>
                          <span className="text-violet-300/90">
                            Treino: {coachObjective.focusLabel}
                          </span>
                        </div>
                      </div>
                    ) : null}

                    {isEffectiveManage && showCoachMarket ? (
                      <div className="mt-3 space-y-2 border-t border-gold/25 pt-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-gold">
                            Mercado de Head Coaches ({coachMarketList.length})
                          </span>
                          <input
                            type="text"
                            value={coachQuery}
                            onChange={(e) => setCoachQuery(e.target.value)}
                            placeholder="Buscar coach, estilo ou clube..."
                            className="w-56 rounded border border-border bg-black/50 px-2 py-1 text-xs text-foreground placeholder:text-muted-foreground/60 focus:border-gold focus:outline-none"
                          />
                        </div>
                        <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                          {coachMarketList.slice(0, 30).map((item) => {
                            const sm = COACH_STYLE_META[item.coach.style];
                            const canAfford = !isMyClub || item.totalCostK <= availableBudget;
                            return (
                              <div
                                key={`${item.coach.id}-${item.currentTeamName ?? "fa"}`}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/50 bg-black/40 px-2.5 py-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="rounded bg-gold/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-gold">
                                      OVR {item.overall}
                                    </span>
                                    <CountryFlag code={item.coach.country} size="xs" />
                                    <span className="font-display font-bold text-bone">
                                      {item.coach.name}
                                    </span>
                                    <span className="font-mono text-[10px] text-muted-foreground">
                                      ({item.coach.age}a)
                                    </span>
                                    <span className={`rounded border px-1 py-0.5 font-mono text-[9px] font-bold ${sm.badgeClass}`}>
                                      {sm.shortLabel}
                                    </span>
                                  </div>
                                  <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-[10px] text-muted-foreground">
                                    <span>{item.isFree ? "Agente Livre" : `Clube: ${item.currentTeamName}`}</span>
                                    <span>·</span>
                                    <span>
                                      DRF {item.coach.attrs.draft} · MAC {item.coach.attrs.macro} · DEV {item.coach.attrs.development} · LID {item.coach.attrs.leadership}
                                    </span>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2">
                                  <span className="font-mono text-[10px] text-emerald-300">
                                    ${item.totalCostK}k
                                  </span>
                                  <button
                                    type="button"
                                    disabled={!canAfford}
                                    onClick={() => {
                                      const ok = hireClubCoach({
                                        teamName: liveTeam.name,
                                        coach: item.coach,
                                        fromTeamName: item.currentTeamName,
                                        costK: isMyClub ? item.totalCostK : 0,
                                        game: "lol",
                                      });
                                      if (ok) setShowCoachMarket(false);
                                    }}
                                    className="rounded border border-emerald-500/50 bg-emerald-500/20 px-2.5 py-1 font-mono text-[10px] font-bold uppercase text-emerald-300 hover:bg-emerald-500/30 disabled:opacity-40"
                                  >
                                    {canAfford ? "Contratar" : "Sem caixa"}
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ) : null}
                  </div>
                );
              })()}

              <div>
                <div className="space-y-2">
                  {starters.map((player) => {
                    const pAwards = getPlayerCareerAwards(player.ign, allPool);
                    return (
                      <div
                        key={player.id}
                        onClick={() => setSelectedPlayer(player)}
                        className="cursor-pointer rounded-xl border border-border/60 bg-card/40 p-3 transition-colors hover:border-gold/50 hover:bg-card/70"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <PlayerAvatar ign={player.ign} role={player.role} country={player.country} size="sm" />
                            <span className="w-12 text-center rounded bg-muted/60 px-1.5 py-1 text-xs font-mono font-bold uppercase text-muted-foreground">
                              {roleLabel(player.role)}
                            </span>
                            <div>
                              <div className="flex items-center gap-2">
                                <CountryFlag code={player.country} size="xs" />
                                <span className="font-display text-sm font-bold text-foreground">
                                  {player.ign}
                                </span>
                                {player.country ? (
                                  <span className="text-[11px] text-muted-foreground font-mono">
                                    {player.country}
                                  </span>
                                ) : null}
                              </div>
                              {player.real ? (
                                <span className="text-[11px] text-muted-foreground">
                                  {player.real}
                                </span>
                              ) : null}
                              <div className="flex items-center gap-2 mt-0.5 text-[10px] font-mono text-muted-foreground">
                                <span className="text-emerald-300 font-semibold">
                                  ${getPlayerSalary(player, liveTeam.region, career, activeGame)}k/split
                                </span>
                                <span>·</span>
                                <span>
                                  Contrato: <strong className="text-foreground">{getPlayerContractSplits(player)}</strong> {getPlayerContractSplits(player) === 1 ? "split" : "splits"}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-3 text-right">
                            <div>
                              <span className="text-[10px] uppercase text-muted-foreground block font-mono">
                                OVR
                              </span>
                              <span className="font-display text-xs font-bold text-gold">
                                {playerOverall(player)}
                              </span>
                            </div>
                            <div>
                              <span className="text-[10px] uppercase text-muted-foreground block font-mono">
                                Mecânica
                              </span>
                              <span className="font-display text-xs font-bold text-foreground">
                                {player.attrs.mechanics}
                              </span>
                            </div>
                            <div>
                              <span className="text-[10px] uppercase text-muted-foreground block font-mono">
                                Clutch
                              </span>
                              <span className="font-display text-xs font-bold text-foreground">
                                {player.attrs.clutch}
                              </span>
                            </div>
                            {isEffectiveManage && (
                              <div
                                className="flex items-center gap-1 pl-1 border-l border-border/50"
                                onClick={(e) => e.stopPropagation()}
                              >
                                {isMyClub && (
                                  <button
                                    type="button"
                                    title="Negociar venda deste jogador no mercado"
                                    onClick={() => setSellingTarget({ player })}
                                    className="rounded border border-emerald-500/40 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-emerald-300 hover:bg-emerald-500/25"
                                  >
                                    Vender
                                  </button>
                                )}
                                <button
                                  type="button"
                                  title="Mover para reserva"
                                  onClick={() => handleToggleSub(player)}
                                  className="rounded border border-border/50 p-1 text-muted-foreground hover:border-gold/50 hover:text-gold"
                                >
                                  <ArrowUpDown className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  title="Demitir jogador"
                                  onClick={() => handleFirePlayer(player.id)}
                                  className="rounded border border-border/50 p-1 text-muted-foreground hover:border-blood/60 hover:text-blood"
                                >
                                  <UserMinus className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            )}
                          </div>
                        </div>

                        {(pAwards.splitMvpTitles.length > 0 ||
                          pAwards.allProSelections.length > 0 ||
                          pAwards.matchMvpCount > 0) && (
                          <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-border/40 pt-2">
                            {pAwards.splitMvpTitles.length > 0 && (
                              <span
                                title={pAwards.splitMvpTitles.join(", ")}
                                className="inline-flex items-center gap-1 rounded border border-gold bg-gold/20 px-2 py-0.5 text-[10px] font-bold uppercase text-gold"
                              >
                                🏆 {pAwards.splitMvpTitles.length}× MVP do Split
                              </span>
                            )}
                            {pAwards.allProSelections.length > 0 && (
                              <span
                                title={pAwards.allProSelections.join(", ")}
                                className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-300"
                              >
                                ⭐ {pAwards.allProSelections.length}× Seleção All-Pro
                              </span>
                            )}
                            {pAwards.matchMvpCount > 0 && (
                              <span className="inline-flex items-center gap-1 rounded border border-border bg-black/40 px-2 py-0.5 text-[10px] font-mono text-muted-foreground">
                                🎖️ {pAwards.matchMvpCount}× MVP de Série
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {subs.length > 0 ? (
                <div>
                  <span className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground mb-2 block">
                    Reservas
                  </span>
                  <div className="space-y-2">
                    {subs.map((player) => (
                      <div
                        key={player.id}
                        onClick={() => setSelectedPlayer(player)}
                        className="flex cursor-pointer items-center justify-between rounded-xl border border-border/40 bg-card/20 p-2.5 opacity-80 transition-colors hover:border-gold/40 hover:opacity-100"
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="w-12 text-center rounded bg-muted/40 px-1 py-0.5 text-[11px] font-mono uppercase text-muted-foreground">
                            {roleLabel(player.role)}
                          </span>
                          <div>
                            <span className="font-display text-xs font-semibold text-foreground block">
                              {player.ign}
                            </span>
                            <span className="text-[10px] font-mono text-muted-foreground block">
                              ${getPlayerSalary(player, liveTeam.region, career, activeGame)}k · {getPlayerContractSplits(player)}s
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono text-muted-foreground">
                            OVR {playerOverall(player)}
                          </span>
                          {isEffectiveManage && (
                            <div
                              className="flex items-center gap-1 pl-1 border-l border-border/50"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {isMyClub && (
                                <button
                                  type="button"
                                  title="Negociar venda deste jogador no mercado"
                                  onClick={() => setSellingTarget({ player })}
                                  className="rounded border border-emerald-500/40 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-emerald-300 hover:bg-emerald-500/25"
                                >
                                  Vender
                                </button>
                              )}
                              <button
                                type="button"
                                title="Promover para titular"
                                onClick={() => handleToggleSub(player)}
                                className="rounded border border-border/50 p-1 text-muted-foreground hover:border-gold/50 hover:text-gold"
                              >
                                <ArrowUpDown className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                title="Demitir jogador"
                                onClick={() => handleFirePlayer(player.id)}
                                className="rounded border border-border/50 p-1 text-muted-foreground hover:border-blood/60 hover:text-blood"
                              >
                                <UserMinus className="h-3 w-3" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          )}

          {/* TAB 3: ESTATÍSTICAS */}
          {activeTab === "stats" && (
            <div className="space-y-4">
              {/* Sub-abas dentro de Estatísticas */}
              <div className="flex items-center gap-1.5 rounded-xl border border-border/60 bg-card/40 p-1">
                <button
                  type="button"
                  onClick={() => setStatsSubTab("overview")}
                  className={`flex-1 rounded-lg px-3 py-2 text-[11px] font-bold uppercase tracking-wider transition-colors ${
                    statsSubTab === "overview"
                      ? "bg-gold/15 text-gold border border-gold/40"
                      : "text-muted-foreground hover:text-foreground border border-transparent"
                  }`}
                >
                  Resumo Geral
                </button>
                <button
                  type="button"
                  onClick={() => setStatsSubTab("championships")}
                  className={`flex-1 rounded-lg px-3 py-2 text-[11px] font-bold uppercase tracking-wider transition-colors ${
                    statsSubTab === "championships"
                      ? "bg-gold/15 text-gold border border-gold/40"
                      : "text-muted-foreground hover:text-foreground border border-transparent"
                  }`}
                >
                  Campeonatos ({teamChampPerformances.length})
                </button>
              </div>

              {statsSubTab === "overview" ? (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-xl border border-border/60 bg-card/40 p-4">
                      <span className="text-xs font-semibold uppercase text-muted-foreground">
                        Pontos no Hall da Fama
                      </span>
                      <span className="mt-1 block font-display text-3xl font-extrabold text-gold">
                        {points}
                      </span>
                    </div>
                    <div className="rounded-xl border border-border/60 bg-card/40 p-4">
                      <span className="text-xs font-semibold uppercase text-muted-foreground">
                        Aproveitamento Geral
                      </span>
                      <span className="mt-1 block font-display text-3xl font-extrabold text-foreground">
                        {winRate}%
                      </span>
                    </div>
                  </div>

                  <div className="rounded-xl border border-border/60 bg-card/40 p-4 space-y-3">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                      Registros Históricos
                    </h4>
                    <div className="flex justify-between text-xs py-1.5 border-b border-border/40">
                      <span className="text-muted-foreground">Partidas Oficiais Jogadas</span>
                      <span className="font-bold text-foreground">{totalMatches}</span>
                    </div>
                    <div className="flex justify-between text-xs py-1.5 border-b border-border/40">
                      <span className="text-muted-foreground">Vitórias Registradas</span>
                      <span className="font-bold text-emerald-400">{matchesWon}</span>
                    </div>
                    <div className="flex justify-between text-xs py-1.5">
                      <span className="text-muted-foreground">Derrotas Registradas</span>
                      <span className="font-bold text-blood">{matchesLost}</span>
                    </div>
                    {divisionMovements.promotions > 0 ? (
                      <div className="flex justify-between text-xs py-1.5 border-t border-border/40">
                        <span className="text-muted-foreground">Acessos à Série A (Subiu)</span>
                        <span className="font-bold text-emerald-400">
                          {divisionMovements.promotions}x
                        </span>
                      </div>
                    ) : null}
                    {divisionMovements.relegations > 0 ? (
                      <div className="flex justify-between text-xs py-1.5 border-t border-border/40">
                        <span className="text-muted-foreground">Rebaixamentos (Caiu)</span>
                        <span className="font-bold text-rose-400">
                          {divisionMovements.relegations}x
                        </span>
                      </div>
                    ) : null}
                  </div>

                  {divisionMovements.events.length > 0 ? (
                    <div className="rounded-xl border border-border/60 bg-card/40 p-4 space-y-2">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                        Histórico de Divisão
                      </h4>
                      <div className="space-y-1.5">
                        {divisionMovements.events.map((ev) => (
                          <div
                            key={ev.id}
                            className="flex items-center justify-between text-xs py-1 border-b border-border/30 last:border-b-0"
                          >
                            <span
                              className={`inline-flex items-center gap-1.5 font-semibold ${
                                ev.kind === "promoted" ? "text-emerald-400" : "text-rose-400"
                              }`}
                            >
                              {ev.kind === "promoted" ? (
                                <ArrowUp className="h-3.5 w-3.5" />
                              ) : (
                                <ArrowDown className="h-3.5 w-3.5" />
                              )}
                              {ev.kind === "promoted" ? "Subiu para a Série A" : "Caiu para a Série B"}
                            </span>
                            <span className="font-mono text-[11px] text-muted-foreground">
                              {ev.champName} · {ev.splitLabel}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </>
              ) : (
                <div className="space-y-4">
                  {/* Resumo compacto de todas as campanhas */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="rounded-xl border border-border/60 bg-card/40 p-3">
                      <span className="block text-[10px] font-bold uppercase text-muted-foreground">
                        Disputados
                      </span>
                      <span className="mt-0.5 block font-display text-2xl font-extrabold text-foreground">
                        {teamChampSummary.played}
                      </span>
                    </div>
                    <div className="rounded-xl border border-gold/30 bg-gold/5 p-3">
                      <span className="block text-[10px] font-bold uppercase text-gold/80">
                        Títulos
                      </span>
                      <span className="mt-0.5 block font-display text-2xl font-extrabold text-gold">
                        {teamChampSummary.titles}
                      </span>
                    </div>
                    <div className="rounded-xl border border-border/60 bg-card/40 p-3">
                      <span className="block text-[10px] font-bold uppercase text-muted-foreground">
                        Melhor Pos.
                      </span>
                      <span className="mt-0.5 block font-display text-2xl font-extrabold text-foreground">
                        {teamChampSummary.bestPositionLabel}
                      </span>
                    </div>
                    <div className="rounded-xl border border-border/60 bg-card/40 p-3">
                      <span className="block text-[10px] font-bold uppercase text-muted-foreground">
                        V–D Total
                      </span>
                      <span className="mt-0.5 block font-mono text-sm font-extrabold text-foreground leading-tight pt-1">
                        <span className="text-emerald-400">{teamChampSummary.totalWins}V</span>
                        {" - "}
                        <span className="text-rose-400">{teamChampSummary.totalLosses}D</span>
                      </span>
                      <span className="block text-[10px] font-mono text-muted-foreground">
                        {teamChampSummary.totalWins + teamChampSummary.totalLosses > 0
                          ? `${teamChampSummary.winRate}% aprov.`
                          : "—"}
                      </span>
                    </div>
                  </div>

                  {/* Filtros rápidos */}
                  {Number(hasIntlChamps) + Number(hasLocalChamps) + Number(hasSerieBChamps) > 1 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          { id: "all", label: `Todos (${teamChampPerformances.length})`, show: true },
                          {
                            id: "intl",
                            label: "Internacionais",
                            show: hasIntlChamps,
                          },
                          {
                            id: "local",
                            label: "Ligas Locais",
                            show: hasLocalChamps,
                          },
                          {
                            id: "serieB",
                            label: "Série B",
                            show: hasSerieBChamps,
                          },
                        ] as const
                      )
                        .filter((f) => f.show)
                        .map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => setChampFilter(f.id)}
                            className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider border transition-colors ${
                              champFilter === f.id
                                ? "border-gold/50 bg-gold/15 text-gold"
                                : "border-border/60 bg-card/30 text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
                    </div>
                  ) : null}

                  {/* Lista de campeonatos */}
                  {filteredChampPerformances.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-border/60 bg-card/20 p-6 text-center text-xs text-muted-foreground">
                      Nenhuma campanha registrada neste filtro ainda. Assim que o time disputar partidas oficiais, a colocação e o saldo de vitórias/derrotas aparecerão aqui.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {filteredChampPerformances.map((entry) => {
                        const isChamp = entry.status === "champion";
                        const isRunnerUp = entry.status === "runnerUp";
                        const isAlive = entry.isOngoing;
                        const borderClass = isChamp
                          ? "border-gold/50 bg-gold/5"
                          : isRunnerUp
                            ? "border-slate-400/40 bg-slate-500/5"
                            : isAlive
                              ? "border-emerald-500/35 bg-emerald-500/5"
                              : "border-border/60 bg-card/40";
                        const posBadgeClass = isChamp
                          ? "bg-gold/20 text-gold border-gold/50"
                          : isRunnerUp
                            ? "bg-slate-400/15 text-slate-200 border-slate-400/40"
                            : entry.position === 3
                              ? "bg-amber-700/20 text-amber-300 border-amber-600/40"
                              : isAlive
                                ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"
                                : "bg-muted/40 text-muted-foreground border-border/60";
                        const hasRecord = entry.wins !== null && entry.losses !== null;
                        return (
                          <div
                            key={entry.key}
                            className={`rounded-xl border p-3 flex items-center gap-3 ${borderClass}`}
                          >
                            {/* Posição */}
                            <div
                              className={`shrink-0 min-w-[54px] rounded-lg border px-2 py-1.5 text-center ${posBadgeClass}`}
                            >
                              <div className="font-display text-base font-extrabold leading-none">
                                {entry.positionLabel}
                              </div>
                              {entry.totalTeams ? (
                                <div className="mt-0.5 text-[9px] font-mono opacity-80">
                                  de {entry.totalTeams}
                                </div>
                              ) : null}
                            </div>

                            {/* Nome + split + fase */}
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                {entry.champLogo ? (
                                  <img
                                    src={entry.champLogo}
                                    alt={entry.champName}
                                    className="h-4 w-4 shrink-0 rounded object-contain bg-black/40"
                                  />
                                ) : null}
                                <span className="truncate text-xs font-extrabold text-foreground">
                                  {entry.champName}
                                </span>
                              </div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] text-muted-foreground">
                                <span className="font-mono">{entry.splitLabel}</span>
                                <span>·</span>
                                <span
                                  className={
                                    isChamp
                                      ? "font-bold text-gold"
                                      : isAlive
                                        ? "font-semibold text-emerald-400"
                                        : "font-medium"
                                  }
                                >
                                  {isAlive ? `Em andamento · ${entry.stageDetail}` : entry.stageDetail}
                                </span>
                              </div>
                              <div className="mt-1 flex flex-wrap items-center gap-1">
                                {entry.isInternational ? (
                                  <span className="rounded bg-amber-500/15 border border-amber-500/30 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-300">
                                    Internacional
                                  </span>
                                ) : entry.division === "serieB" ? (
                                  <span className="rounded bg-rose-500/15 border border-rose-500/30 px-1.5 py-0.5 text-[9px] font-bold uppercase text-rose-300">
                                    Série B
                                  </span>
                                ) : (
                                  <span className="rounded bg-muted/40 border border-border/50 px-1.5 py-0.5 text-[9px] font-bold uppercase text-muted-foreground">
                                    Liga Local
                                  </span>
                                )}
                                {entry.source === "title" ? (
                                  <span className="rounded bg-gold/10 border border-gold/25 px-1.5 py-0.5 text-[9px] font-semibold text-gold/90">
                                    Hall da Fama
                                  </span>
                                ) : null}
                              </div>
                            </div>

                            {/* Vitórias / Derrotas */}
                            <div className="shrink-0 text-right">
                              {hasRecord ? (
                                <>
                                  <div className="font-mono text-xs font-extrabold whitespace-nowrap">
                                    <span className="text-emerald-400">{entry.wins}V</span>
                                    <span className="text-muted-foreground mx-0.5">-</span>
                                    <span className="text-rose-400">{entry.losses}D</span>
                                  </div>
                                  <div className="mt-0.5 font-mono text-[10px] text-muted-foreground whitespace-nowrap">
                                    {entry.winRate !== null ? `${entry.winRate}%` : "—"}
                                    {entry.gameDiff !== null
                                      ? ` · ${entry.gameDiff > 0 ? `+${entry.gameDiff}` : entry.gameDiff}`
                                      : ""}
                                  </div>
                                </>
                              ) : (
                                <span className="font-mono text-[11px] text-muted-foreground">
                                  —
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
          {/* TAB 4: HISTÓRICO DE CONFRONTOS POR COMPETIÇÃO */}
          {activeTab === "history" && (
            <div className="space-y-4">
              {competitionGroups.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border/60 bg-card/20 p-6 text-center text-xs text-muted-foreground">
                  Nenhum confronto registrado ou agendado para {liveTeam.name} ainda. Assim que o time entrar em um campeonato, os jogos passados, atuais e futuros aparecerão aqui.
                </div>
              ) : (
                <>
                  {/* Seletor de competição */}
                  <div className="space-y-2">
                    <label
                      htmlFor="team-history-comp-select"
                      className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground"
                    >
                      Escolher competição
                    </label>
                    <select
                      id="team-history-comp-select"
                      value={selectedCompetition?.key ?? ""}
                      onChange={(e) => {
                        setHistoryCompKey(e.target.value);
                        setHistoryMatchFilter("all");
                      }}
                      className="w-full rounded-xl border border-border/70 bg-[#12141b] px-3 py-2.5 text-xs font-bold text-foreground focus:border-gold/60 focus:outline-none"
                    >
                      {competitionGroups.map((g) => (
                        <option key={g.key} value={g.key}>
                          {g.label}
                          {g.archived ? " (Arquivado)" : ""} — {g.wins}V/{g.losses}D
                          {g.upcoming > 0 ? ` · ${g.upcoming} agend.` : ""}
                        </option>
                      ))}
                    </select>

                    {/* Chips rápidos para alternar entre competições */}
                    {competitionGroups.length > 1 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {competitionGroups.slice(0, 8).map((g) => {
                          const active = selectedCompetition?.key === g.key;
                          return (
                            <button
                              key={g.key}
                              type="button"
                              onClick={() => {
                                setHistoryCompKey(g.key);
                                setHistoryMatchFilter("all");
                              }}
                              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-bold transition-colors ${
                                active
                                  ? "border-gold/60 bg-gold/15 text-gold"
                                  : "border-border/60 bg-card/30 text-muted-foreground hover:text-foreground"
                              }`}
                            >
                              {g.champLogo ? (
                                <img
                                  src={g.champLogo}
                                  alt={g.champName}
                                  className="h-3.5 w-3.5 rounded object-contain"
                                />
                              ) : null}
                              <span className="max-w-[140px] truncate">{g.champName}</span>
                              <span className="font-mono opacity-75">{g.splitLabel}</span>
                            </button>
                          );
                        })}
                      </div>
                    ) : null}
                  </div>

                  {selectedCompetition ? (
                    <>
                      {/* Resumo da competição selecionada */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <div className="rounded-xl border border-border/60 bg-card/40 p-3">
                          <span className="block text-[10px] font-bold uppercase text-muted-foreground">
                            Total
                          </span>
                          <span className="mt-0.5 block font-display text-2xl font-extrabold text-foreground">
                            {selectedCompetition.total}
                          </span>
                        </div>
                        <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/15 p-3">
                          <span className="block text-[10px] font-bold uppercase text-emerald-300/80">
                            Vitórias
                          </span>
                          <span className="mt-0.5 block font-display text-2xl font-extrabold text-emerald-400">
                            {selectedCompetition.wins}
                          </span>
                        </div>
                        <div className="rounded-xl border border-rose-500/30 bg-rose-950/15 p-3">
                          <span className="block text-[10px] font-bold uppercase text-rose-300/80">
                            Derrotas
                          </span>
                          <span className="mt-0.5 block font-display text-2xl font-extrabold text-rose-400">
                            {selectedCompetition.losses}
                          </span>
                        </div>
                        <div className="rounded-xl border border-amber-500/30 bg-amber-950/15 p-3">
                          <span className="block text-[10px] font-bold uppercase text-amber-300/80">
                            Agendados
                          </span>
                          <span className="mt-0.5 block font-display text-2xl font-extrabold text-amber-300">
                            {selectedCompetition.upcoming}
                          </span>
                        </div>
                      </div>

                      {/* Filtros de confrontos */}
                      <div className="flex flex-wrap gap-1.5">
                        {(
                          [
                            { id: "all", label: `Todos (${selectedCompetition.total})` },
                            {
                              id: "played",
                              label: `Disputados (${selectedCompetition.wins + selectedCompetition.losses})`,
                            },
                            { id: "upcoming", label: `Agendados (${selectedCompetition.upcoming})` },
                            { id: "win", label: `Vitórias (${selectedCompetition.wins})` },
                            { id: "loss", label: `Derrotas (${selectedCompetition.losses})` },
                          ] as const
                        ).map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => setHistoryMatchFilter(f.id)}
                            className={`rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider transition-colors ${
                              historyMatchFilter === f.id
                                ? "border-gold/50 bg-gold/15 text-gold"
                                : "border-border/60 bg-card/30 text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>

                      {/* Lista de confrontos */}
                      {filteredHistoryMatches.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-border/60 bg-card/20 p-5 text-center text-xs text-muted-foreground">
                          Nenhum confronto neste filtro.
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {filteredHistoryMatches.map((m) => {
                            const isWin = m.outcome === "win";
                            const isLoss = m.outcome === "loss";
                            const rowCls = isWin
                              ? "border-emerald-500/35 bg-emerald-950/15"
                              : isLoss
                                ? "border-rose-500/30 bg-rose-950/15"
                                : "border-amber-500/30 bg-card/40";
                            const badgeCls = isWin
                              ? "border-emerald-500/50 bg-emerald-500/20 text-emerald-300"
                              : isLoss
                                ? "border-rose-500/45 bg-rose-500/15 text-rose-300"
                                : "border-amber-500/40 bg-amber-500/15 text-amber-200";
                            const badgeText = isWin
                              ? "Vitória"
                              : isLoss
                                ? "Derrota"
                                : m.isTbdOpponent
                                  ? "A definir"
                                  : "Agendado";
                            return (
                              <div
                                key={m.id}
                                className={`rounded-xl border p-3 space-y-2 ${rowCls}`}
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                                  <div className="flex flex-wrap items-center gap-1.5 text-muted-foreground">
                                    <span className="font-bold uppercase text-foreground/85">
                                      {m.phaseName}
                                    </span>
                                    <span>·</span>
                                    <span className="font-mono">{m.roundLabel}</span>
                                    {m.bestOf ? (
                                      <span className="rounded bg-black/40 border border-border/50 px-1 py-0.5 font-mono text-[9px] uppercase">
                                        MD{m.bestOf}
                                      </span>
                                    ) : null}
                                    {m.archived ? (
                                      <span className="rounded bg-gold/10 border border-gold/30 px-1 py-0.5 font-mono text-[9px] uppercase text-gold">
                                        Antigo
                                      </span>
                                    ) : null}
                                  </div>
                                  <span
                                    className={`rounded border px-1.5 py-0.5 font-mono text-[9px] font-black uppercase ${badgeCls}`}
                                  >
                                    {badgeText}
                                  </span>
                                </div>

                                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                                  {/* Meu time */}
                                  <div className="flex min-w-0 items-center gap-2">
                                    <TeamLogo team={liveTeam} size={22} />
                                    <span className="truncate text-xs font-bold text-foreground">
                                      {liveTeam.name}
                                    </span>
                                  </div>

                                  {/* Placar */}
                                  <div className="shrink-0 rounded-lg border border-border/60 bg-black/50 px-2.5 py-1 font-mono text-xs font-black tabular-nums">
                                    {m.outcome === "upcoming" ? (
                                      <span className="text-muted-foreground">VS</span>
                                    ) : (
                                      <>
                                        <span className={isWin ? "text-emerald-400" : "text-foreground/80"}>
                                          {m.teamScore}
                                        </span>
                                        <span className="mx-1 text-muted-foreground">×</span>
                                        <span className={isLoss ? "text-rose-400" : "text-foreground/80"}>
                                          {m.opponentScore}
                                        </span>
                                      </>
                                    )}
                                  </div>

                                  {/* Adversário */}
                                  <div className="flex min-w-0 items-center justify-end gap-2">
                                    <span
                                      className={`truncate text-right text-xs font-bold ${
                                        m.isTbdOpponent ? "text-muted-foreground italic" : "text-foreground"
                                      }`}
                                    >
                                      {m.opponentName}
                                    </span>
                                    {m.opponentTeam ? (
                                      <TeamLogo team={m.opponentTeam} size={22} />
                                    ) : (
                                      <span className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded bg-black/40 border border-border/50 font-mono text-[9px] text-muted-foreground">
                                        ?
                                      </span>
                                    )}
                                  </div>
                                </div>

                                {m.mvp ? (
                                  <div className="text-[10px] font-mono text-gold/90">
                                    ★ MVP: {m.mvp}
                                  </div>
                                ) : null}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </>
                  ) : null}
                </>
              )}
            </div>
          )}
        </div>
      </div>
      {selectedPlayer ? (
        <PlayerProfileDrawer
          player={selectedPlayer}
          team={liveTeam}
          game={activeGame}
          onClose={() => setSelectedPlayer(null)}
        />
      ) : null}

      {negotiatingItem && (
        <SimBuyNegotiationModal
          item={{
            player: negotiatingItem.player,
            ovr: negotiatingItem.ovr,
            salary: negotiatingItem.salary,
            buyout: negotiatingItem.buyout,
            isFree: negotiatingItem.isFree,
            teamName: negotiatingItem.teamName,
          }}
          buyerTeam={liveTeam}
          buyerRegion={teamRegionEff || "CBLOL"}
          buyerIsSerieB={isSerieB}
          buyerCashK={availableBudget}
          buyerGoldenRoadCount={teamGoldenRoad.records.length}
          championships={storeChampionships}
          career={storeCareer}
          game={activeGame}
          onSigned={(session: NegotiationSession) => {
            const pt = session.agreedPlayerTerms;
            const ct = session.agreedClubTerms;
            if (!pt) return;
            setStarterGuaranteeClause(pt.starterGuarantee);
            confirmHire(
              negotiatingItem,
              pt.splits,
              pt.salaryK,
              pt.signingBonusK + pt.agentFeeK,
              ct?.feeK ?? 0,
            );
          }}
          onClose={() => setNegotiatingItem(null)}
        />
      )}

      {sellingTarget && isMyClub && (
        <SellNegotiationModal
          player={sellingTarget.player}
          sellerTeamName={liveTeam.name}
          sellerRegion={teamRegionEff || "CBLOL"}
          game={activeGame}
          championships={storeChampionships}
          incomingOffer={sellingTarget.incomingOffer}
          onCompleteSale={(params) => completePlayerSale(params)}
          onRejectIncomingOffer={(offerId) => respondClubOffer(offerId, false)}
          onClose={() => setSellingTarget(null)}
        />
      )}

      {/* Modal de Troca de Jogadores (Trade) */}
      {tradeTargetItem && (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in"
          onClick={() => setTradeTargetItem(null)}
        >
          <div
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-sky-400/50 bg-[#0d0e12] p-5 shadow-2xl space-y-4 text-foreground"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-border/60 pb-3">
              <div>
                <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-sky-300">
                  🔄 Proposta Oficial de Troca (Trade)
                </div>
                <h3 className="font-display text-lg font-bold uppercase tracking-wider text-bone">
                  {liveTeam.name} ⇄ {tradeTargetItem.teamName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setTradeTargetItem(null)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-white/10 hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {(tradeTargetItem.hostilityLevel ?? 0) >= 1 && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-[11px] font-mono text-rose-200">
                ⚠️ A diretoria da <strong>{tradeTargetItem.teamName}</strong> está irritada com você — eles vão exigir mais valor nessa troca!
              </div>
            )}

            {/* Comparativo Visual da Troca */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {/* Você envia */}
              <div className="rounded-xl border border-border/60 bg-black/40 p-3 space-y-2">
                <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-rose-300">
                  📤 Você envia ({liveTeam.tag})
                </div>
                <select
                  value={tradeOfferedIgn}
                  onChange={(e) => {
                    setTradeOfferedIgn(e.target.value);
                    setTradeResult(null);
                  }}
                  className="w-full rounded-lg border border-border/70 bg-card px-2.5 py-1.5 text-xs font-mono text-bone focus:border-sky-400 focus:outline-none"
                >
                  {roster.map((p) => (
                    <option key={p.id || p.ign} value={p.ign}>
                      {p.ign} ({roleLabel(p.role)} · {Math.round(playerOverall(p))})
                      {p.sub ? " [RES]" : ""}
                    </option>
                  ))}
                </select>
                {(() => {
                  const sel = roster.find((p) => p.ign === tradeOfferedIgn);
                  if (!sel) return null;
                  return (
                    <div className="flex items-center gap-2.5 pt-1">
                      <PlayerAvatar ign={sel.ign} role={sel.role} size="sm" />
                      <div className="min-w-0 text-xs">
                        <div className="truncate font-bold text-bone">{sel.ign}</div>
                        <div className="font-mono text-[10px] text-muted-foreground">
                          {roleLabel(sel.role)} · {sel.age ?? 21}a ·{" "}
                          <strong className="text-gold">{Math.round(playerOverall(sel))}</strong>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Você recebe */}
              <div className="rounded-xl border border-sky-400/40 bg-sky-950/20 p-3 space-y-2">
                <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                  📥 Você recebe ({tradeTargetItem.teamName})
                </div>
                <div className="flex items-center gap-2.5 pt-1">
                  <PlayerAvatar
                    ign={tradeTargetItem.player.ign}
                    role={tradeTargetItem.player.role}
                    size="md"
                    highlight
                  />
                  <div className="min-w-0 text-xs">
                    <div className="truncate font-display text-base font-bold uppercase text-bone">
                      {tradeTargetItem.player.ign}
                    </div>
                    <div className="font-mono text-[10px] text-muted-foreground">
                      {roleLabel(tradeTargetItem.player.role)} · {tradeTargetItem.player.age ?? 21}a ·{" "}
                      <strong className="text-gold">{Math.round(tradeTargetItem.ovr)}</strong>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Compensação financeira */}
            <div className="rounded-xl border border-border/50 bg-black/35 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs font-mono">
                <span className="text-muted-foreground">Compensação financeira:</span>
                <span
                  className={`font-bold ${
                    tradeCashK > 0
                      ? "text-amber-300"
                      : tradeCashK < 0
                        ? "text-emerald-300"
                        : "text-bone"
                  }`}
                >
                  {tradeCashK > 0
                    ? `Você paga +$${tradeCashK}k`
                    : tradeCashK < 0
                      ? `Você recebe +$${Math.abs(tradeCashK)}k`
                      : "Troca pura ($0)"}
                </span>
              </div>
              <input
                type="range"
                min={-500}
                max={2000}
                step={25}
                value={tradeCashK}
                onChange={(e) => {
                  setTradeCashK(Number(e.target.value));
                  setTradeResult(null);
                }}
                className="w-full accent-sky-400"
              />
              <div className="flex justify-between font-mono text-[10px] text-muted-foreground">
                <span>Pedir $500k</span>
                <span>$0 (Pura)</span>
                <span>Pagar +$2.000k</span>
              </div>
            </div>

            {tradeError && (
              <div className="rounded-lg border border-blood/50 bg-blood/10 p-2.5 text-xs font-mono text-red-300">
                ⚠️ {tradeError}
              </div>
            )}

            {/* Resposta do GM Rival */}
            {tradeResult && (
              <div
                className={`rounded-xl border p-3.5 space-y-2 ${
                  tradeResult.decision === "accept"
                    ? "border-emerald-500/50 bg-emerald-950/30"
                    : tradeResult.decision === "counter"
                      ? "border-amber-500/50 bg-amber-950/30"
                      : "border-blood/50 bg-blood/10"
                }`}
              >
                <div className="flex items-center justify-between font-mono text-xs font-bold uppercase">
                  <span
                    className={
                      tradeResult.decision === "accept"
                        ? "text-emerald-300"
                        : tradeResult.decision === "counter"
                          ? "text-amber-300"
                          : "text-red-300"
                    }
                  >
                    {tradeResult.decision === "accept"
                      ? `✅ GM da ${tradeTargetItem.teamName} ACEITOU!`
                      : tradeResult.decision === "counter"
                        ? `🤝 GM da ${tradeTargetItem.teamName} fez CONTRAPROPOSTA`
                        : `❌ GM da ${tradeTargetItem.teamName} RECUSOU`}
                  </span>
                </div>
                <p className="text-xs italic text-bone/95">“{tradeResult.gmQuote}”</p>
                <p className="text-[11px] font-mono text-muted-foreground">{tradeResult.reasoning}</p>

                {tradeResult.decision === "counter" && typeof tradeResult.counterCashK === "number" && (
                  <button
                    type="button"
                    disabled={tradeResult.counterCashK > availableBudget}
                    onClick={() => confirmTrade(tradeResult.counterCashK!)}
                    className="w-full rounded-lg border border-emerald-400 bg-emerald-500/20 py-2 text-xs font-bold text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-40"
                  >
                    🤝 Aceitar Contraproposta (Pagar +${tradeResult.counterCashK}k e Trocar Agora)
                  </button>
                )}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 border-t border-border/50 pt-3">
              <button
                type="button"
                onClick={() => setTradeTargetItem(null)}
                className="rounded-lg border border-border/60 px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground"
              >
                Cancelar
              </button>
              {tradeResult?.decision === "accept" ? (
                <button
                  type="button"
                  disabled={tradeCashK > availableBudget}
                  onClick={() => confirmTrade(tradeCashK)}
                  className="rounded-lg border border-emerald-400 bg-emerald-500/20 px-4 py-1.5 text-xs font-bold text-emerald-200 hover:bg-emerald-500/35 disabled:opacity-40"
                >
                  ✅ Concluir Troca Oficial
                </button>
              ) : (
                <button
                  type="button"
                  disabled={tradeThinking || !tradeOfferedIgn || tradeCashK > availableBudget}
                  onClick={handleSubmitTradeToAI}
                  className="rounded-lg border border-sky-400 bg-sky-500/20 px-4 py-1.5 text-xs font-bold text-sky-200 hover:bg-sky-500/35 disabled:opacity-40"
                >
                  {tradeThinking
                    ? "🧠 GM analisando troca..."
                    : tradeResult
                      ? "🔄 Enviar Nova Proposta"
                      : "🤖 Enviar Proposta de Troca"}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );

  if (typeof document === "undefined") return drawerContent;
  return createPortal(drawerContent, document.body);
}
