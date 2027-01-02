import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowRightCircle,
  ArrowRightLeft,
  BookOpen,
  CalendarPlus,
  Download,
  Dumbbell,
  Globe,
  Info,
  Medal,
  Mic,
  Pencil,
  Radio,
  RotateCcw,
  Sparkles,
  Trophy,
  Upload,
  Users,
  ChevronDown,
  ChevronUp,
  Zap,
} from "lucide-react";
import { Dices } from "lucide-react";
import { isInternationalChamp, useStore } from "@/lib/lol/store";
import { TransferWindowFeed } from "@/components/lol/transfer-window-feed";
import { StandingsTable } from "@/components/lol/standings";
import { RivalriesPanel } from "@/components/lol/rivalries-panel";
import { TeamLogo } from "@/components/lol/team-logo";
import { TeamRosterInline } from "@/components/lol/team-roster-inline";
import { rosterStrength } from "@/lib/lol/players";
import { PlayInClassification } from "@/components/lol/play-in-classification";
import { MatchCard } from "@/components/lol/match-card";
import { BracketView } from "@/components/lol/bracket-view";
import { EditChampionshipDialog } from "@/components/lol/edit-championship";
import { ConfirmDialog } from "@/components/lol/confirm-dialog";
import { useConfirm } from "@/components/lol/use-confirm";
import { PromotionSection } from "@/components/lol/promotion-section";
import { MomentumPanel } from "@/components/lol/momentum-panel";
import { ScrimLogDrawer } from "@/components/lol/scrim-log-drawer";
import { SwissStageView } from "@/components/lol/swiss-stage-view";
import { ChampionCelebrationModal } from "@/components/lol/champion-celebration-modal";
import { LiveFinalModal } from "@/components/lol/live-final-modal";
import { PressConferenceModal } from "@/components/lol/press-conference-modal";
import { EliteEventPanel } from "@/components/lol/elite-event-panel";
import worldsArena from "@/assets/worlds-arena.jpg.asset.json";
import msiArena from "@/assets/msi-arena.jpg.asset.json";
import { OffseasonMarketDialog } from "@/components/lol/offseason-market";
import { TitleFavoritesPanel } from "@/components/lol/title-favorites-panel";
import { ChampionshipRankingPanel } from "@/components/lol/championship-ranking-panel";
import { LeagueMediaHub } from "@/components/lol/league-media-hub";
import { CblolConferencesModal } from "@/components/lol/cblol-conferences-modal";
import { BrTier2Modal } from "@/components/lol/br-tier2-panel";
import {
  isBrazilianGuestTeam,
  isCblolChampionship,
  isLcsChampionship,
  resolveOfficialLeagueChampion,
} from "@/lib/lol/lcs-br-guests";
import {
  getDemaciaCupRegionQuotas,
  isCopaGlobalChampName,
  isDemaciaCupChampName,
  isIntercontinentalChampName,
  isThreeStageSwissFormat,
} from "@/lib/lol/circuit";
import { TeamProfileDrawer } from "@/components/lol/team-profile-drawer";
import { CountryFlag } from "@/components/lol/country-flag";
import { buildTeamFlagLookup, resolveTeamFlag } from "@/lib/lol/team-flag";
import { PlayerAvatar } from "@/components/lol/player-avatar";
import type { Championship, GroupsConfig, Phase, Team } from "@/lib/lol/types";
import {
  automaticPlayInAdvanceCount,
  getQualifiers,
  groupMatchRounds,
  isPhaseComplete,
  pendingSlotCount,
} from "@/lib/lol/generate";
import {
  canonicalTournamentName,
  detectEliteEventType,
  isPlayInPhase,
  phaseTeamIdsInOrder,
  planInternationalField,
} from "@/lib/lol/international";
import { nextSeasonLabel, seriesBottomN } from "@/lib/lol/promotion";
import { buildLast5, simulateForMatch } from "@/lib/lol/momentum";
import { computeChampionshipAwards } from "@/lib/lol/mvp";

export const Route = createFileRoute("/championship/$id")({
  head: () => ({ meta: [{"title": "Partidas e Classificação — LOL Esports"}, {"name": "description", "content": "Simule partidas, acompanhe a classificação e consulte os elencos do campeonato."}, {"property": "og:title", "content": "Partidas e Classificação — LOL Esports"}, {"property": "og:description", "content": "Simule partidas, acompanhe a classificação e consulte os elencos do campeonato."}, {"property": "og:type", "content": "website"}, {"name": "twitter:card", "content": "summary_large_image"}] }),
  component: ChampionshipPage,
  notFoundComponent: () => (
    <div className="flex min-h-screen items-center justify-center text-muted-foreground">
      Campeonato não encontrado.
    </div>
  ),
});

function ChampionshipPage() {
  const { id } = Route.useParams();
  const { getChampionship } = useStore();
  const championship = getChampionship(id);
  if (!championship) {
    return (
      <div className="flex min-h-screen items-center justify-center text-muted-foreground">
        Carregando…
      </div>
    );
  }
  return <LoadedChampionshipPage championship={championship} />;
}

function LoadedChampionshipPage({ championship }: { championship: Championship }) {
  const navigate = useNavigate();
  const {
    resetPhase,
    advanceToPhase,
    setMatchResult,
    batchSetMatchResults,
    saveChampionToHistory,
    seedPhaseTeams,
    syncChampionshipRosters,
    runScrimBlock,
    inviteScrim,
    toggleAutoScrims,
    clearScrimLog,
    redrawSwiss,
    redrawGroups,
    syncBrTier2,
    championships,
    career,
    exportChampionship,
    importChampionship,
    updateChampionship,
    advanceToNextSplit,
    createNextSplit,
    advanceInternationalEdition,
    seedCopaGlobalFromRanking,
    seedIntercontinentalFromChampions,
    seedDemaciaCupFromWorstTeams,
  } = useStore();
  const isIntl = championship ? isInternationalChamp(championship) : false;
  const [activePhaseId, setActivePhaseId] = useState<string | null>(null);
  const [showTeamsTab, setShowTeamsTab] = useState(false);
  const [showFavoritesTab, setShowFavoritesTab] = useState(false);
  const [showRankingTab, setShowRankingTab] = useState(false);
  const [showMediaTab, setShowMediaTab] = useState(false);
  const [showConferencesModal, setShowConferencesModal] = useState(false);
  const [showBrTier2Modal, setShowBrTier2Modal] = useState(false);
  const [groupRoundByKey, setGroupRoundByKey] = useState<Record<string, number | "all">>({});
  const [expandedRosterTeamId, setExpandedRosterTeamId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [savingHistory, setSavingHistory] = useState(false);
  const [splitLabel, setSplitLabel] = useState("");
  const [showCelebration, setShowCelebration] = useState(false);
  const [celebrationSeenFor, setCelebrationSeenFor] = useState<string | null>(null);
  const [offseasonOpen, setOffseasonOpen] = useState(false);
  const [liveFinalOpen, setLiveFinalOpen] = useState(false);
  const [pressConferenceOpen, setPressConferenceOpen] = useState(false);
  const [selectedTeamProfile, setSelectedTeamProfile] = useState<Team | null>(null);
  const [showAllLeagueHistory, setShowAllLeagueHistory] = useState(false);
  const [scrimLogOpen, setScrimLogOpen] = useState(false);

  const [activeDivision, setActiveDivision] = useState<1 | 2>(1);

  // Sincronização silenciosa do Tier 2 BR oculto (retira eventuais convidados BR antigos da LCS
  // e garante que todos os times brasileiros fora do CBLOL estejam ativos no Tier 2).
  const autoTier2SyncRef = useRef<string>("");
  useEffect(() => {
    if (!championship || !isCblolChampionship(championship)) return;
    const hasLcsGuests = championships.some(
      (c) => isLcsChampionship(c) && c.teams.some(isBrazilianGuestTeam),
    );
    const missingTier2 = !championship.brTier2 || championship.brTier2.teams.length === 0;
    if (!hasLcsGuests && !missingTier2) return;
    const key = `${championship.id}:${hasLcsGuests ? "evac" : "init"}:${championship.season ?? ""}`;
    if (autoTier2SyncRef.current === key) return;
    autoTier2SyncRef.current = key;
    syncBrTier2(championship.id, { forceRefresh: true, evacuateLcs: true });
  }, [championship, championships, syncBrTier2]);

  // Confirmação no estilo do app (substitui o `confirm()` nativo do browser).
  const { confirm, confirmDialog } = useConfirm();

  // ---------- BACKUP JSON ----------
  const fileInputRef = useRef<HTMLInputElement>(null);
  const handleExport = () => {
    if (!championship) {
      toast.error("Nada para exportar.");
      return;
    }
    const json = exportChampionship(championship.id);
    if (!json) {
      toast.error("Nada para exportar.");
      return;
    }
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${(championship.name || "campeonato").replace(/[^\p{L}\p{N}_-]+/gu, "_")}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    toast.success("Backup exportado.");
  };
  const handleImportFile = async (file: File) => {
    try {
      const result = importChampionship(await file.text());
      if (result.ok) toast.success("Campeonato importado como nova edição.");
      else toast.error(result.error ?? "Arquivo inválido.");
    } catch {
      toast.error("Não foi possível ler o arquivo.");
    }
  };

  const handleNextEdition = async () => {
    if (!championship) return;
    const nextSeason = nextSeasonLabel(championship.season);
    const champName = champion ? champion.name : null;

    if (isIntl) {
      // Torneio Internacional (Worlds, MSI, First Stand, etc.):
      // Arquiva o campeão atual, limpa os times antigos e abre a tela de criação/configuração para puxar os classificados manualmente!
      const ok = await confirm({
        title: `Nova Edição Internacional (${nextSeason})`,
        message: champName
          ? `O campeão atual (${champName}) será gravado no Histórico permanente da competição. Os times antigos serão limpos para você puxar manualmente os novos classificados das ligas regionais!`
          : `A edição atual ainda não teve campeão definido. Ao avançar para ${nextSeason}, a edição será preparada para você puxar os novos classificados manualmente. Deseja continuar?`,
        confirmLabel: `Avançar para ${nextSeason}`,
        tone: "gold",
      });

      if (!ok) return;

      const success = advanceInternationalEdition(championship.id);
      if (success) {
        toast.success(`Edição ${nextSeason} preparada! Agora selecione os novos times classificados.`);
        navigate({
          to: "/create",
          search: {
            game: championship.game ?? "lol",
            name: championship.name,
          },
        });
      } else {
        toast.error("Não foi possível avançar a edição internacional.");
      }
      return;
    }

    // Liga Doméstica / Local (CBLOL, LCK, etc.):
    // Mantém os times da liga, evolui elencos, roda mercado autônomo e reseta a tabela para o próximo split
    const ok = await confirm({
      title: `Iniciar ${nextSeason}?`,
      message: champName
        ? `O campeão atual (${champName}) será gravado no Histórico permanente. Todos os elencos evoluirão no recesso e realizarão transferências autônomas no mercado. O formato de fases, grupos e regras será 100% preservado.`
        : `A edição atual ainda não teve campeão definido. Ao avançar para ${nextSeason}, os elencos evoluirão e os confrontos serão reiniciados mantendo exatamente o mesmo formato. Deseja continuar?`,
      confirmLabel: `Avançar para ${nextSeason}`,
      tone: "gold",
    });

    if (!ok) return;

    const success = advanceToNextSplit(championship.id);
    if (success) {
      toast.success(`Temporada ${nextSeason} iniciada! Histórico preservado.`);
      setActivePhaseId(null);
    } else {
      toast.error("Não foi possível avançar a temporada.");
    }
  };

  // Hooks precisam vir antes de qualquer return — computed do valor seguro.
  const last5 = useMemo(
    () =>
      buildLast5(
        championship
          ? activeDivision === 1
            ? championship.phases
            : (championship.serieB?.phases ?? [])
          : [],
      ),
    [championship, activeDivision],
  );

  // Histórico da LIGA: os títulos desta edição + os salvos nas outras edições
  // do mesmo campeonato (ex.: MSI 2025 aparece na página do MSI 2026). Cada
  // título continua contando UMA vez só no ranking (são campeonatos distintos).
  const leagueHistory = useMemo(() => {
    if (!championship) return [];
    const own = (activeDivision === 1 ? championship.history : championship.serieB?.history) ?? [];
    const canon = canonicalTournamentName(championship.name);
    const others = championships
      .filter((c) => c.id !== championship.id && canonicalTournamentName(c.name) === canon)
      .flatMap((c) => (activeDivision === 1 ? c.history : c.serieB?.history) ?? []);
    return [...own, ...others].sort((a, b) => (b.savedAt ?? "").localeCompare(a.savedAt ?? ""));
  }, [championships, championship, activeDivision]);

  // Mini ranking de maiores campeões: agrega TODOS os títulos da liga por
  // time (ordem cronológica descendente já vem do leagueHistory). A
  // contagem é automática — títulos, sequência vigente e dinastia
  // (>=3 títulos) aparecem sozinhas, sem registro manual.
  const championsRanking = useMemo(() => {
    const byTeam = new Map<
      string,
      {
        teamName: string;
        teamTag: string;
        teamLogo?: string;
        titles: number;
        lastSplit: string;
        lastAt: string;
        splits: string[];
      }
    >();
    for (const e of leagueHistory) {
      const key = e.teamName.trim().toLowerCase();
      const row = byTeam.get(key);
      if (!row) {
        byTeam.set(key, {
          teamName: e.teamName,
          teamTag: e.teamTag,
          teamLogo: e.teamLogo,
          titles: 1,
          lastSplit: e.splitLabel,
          lastAt: e.savedAt ?? "",
          splits: [e.splitLabel],
        });
      } else {
        row.titles += 1;
        row.splits.push(e.splitLabel);
        // A primeira entrada vista é a mais recente (lista ordenada desc):
        // só completa o logo se faltar.
        if (!row.teamLogo && e.teamLogo) row.teamLogo = e.teamLogo;
      }
    }
    // Sequência VIGENTE: títulos seguidos contando do mais recente pra trás.
    const streakOf = (key: string) => {
      let n = 0;
      for (const e of leagueHistory) {
        if (e.teamName.trim().toLowerCase() === key) n++;
        else if (n > 0) break;
      }
      return n;
    };
    return Array.from(byTeam.entries())
      .map(([key, row]) => ({ ...row, key, streak: streakOf(key) }))
      .sort(
        (a, b) =>
          b.titles - a.titles ||
          b.lastAt.localeCompare(a.lastAt) ||
          a.teamName.localeCompare(b.teamName),
      );
  }, [leagueHistory]);

  const teamFlagLookup = useMemo(
    () =>
      buildTeamFlagLookup({
        championships,
        career,
        game: (championship.game ?? "lol") as "lol" | "cs2",
      }),
    [championships, career, championship.game],
  );

  // Top 3 bandeiras (regiões/países) com mais títulos na história deste campeonato.
  const topChampionFlags = useMemo(() => {
    const gameKey = (championship.game ?? "lol") as "lol" | "cs2";
    const careerTable = career[gameKey] ?? {};

    // Mapa auxiliar de região doméstica por nome do time
    const regionByTeam = new Map<string, string>();
    for (const c of championships) {
      if ((c.game ?? "lol") !== gameKey) continue;
      const isDomestic = !isInternationalChamp(c);
      for (const t of [...c.teams, ...(c.serieB?.teams ?? []), ...(c.formerTeams ?? [])]) {
        const k = t.name.trim().toLowerCase();
        const candidate = t.region || (isDomestic ? c.region : undefined);
        if (candidate && (!regionByTeam.has(k) || isDomestic)) {
          regionByTeam.set(k, candidate);
        }
      }
    }

    const resolveFlagBucket = (
      rawRegion?: string,
    ): { code: string; shortLabel: string } | null => {
      const r = (rawRegion ?? "").trim().toUpperCase();
      if (!r) return null;
      if (r.includes("LPL") || r === "CN" || r.includes("CHINA")) return { code: "CN", shortLabel: "LPL" };
      if (r.includes("LCK") || r === "KR" || r.includes("KOREA") || r.includes("COREIA")) return { code: "KR", shortLabel: "LCK" };
      if (r.includes("LEC") || r === "EU" || r.includes("EMEA") || r.includes("EUROP")) return { code: "EU", shortLabel: "EU" };
      if (r.includes("LCS") || r === "NA" || r === "US" || r === "USA" || r.includes("LTA NORTH")) return { code: "US", shortLabel: "LCS" };
      if (r.includes("CBLOL") || r === "BR" || r.includes("BRASIL") || r.includes("BRAZIL") || r.includes("LTA SOUTH")) return { code: "BR", shortLabel: "BR" };
      if (
        r.includes("PCS") ||
        r.includes("LCP") ||
        r.includes("APAC") ||
        r.includes("PACIFIC") ||
        r === "TW" ||
        r === "VN" ||
        r === "JP" ||
        r === "OCE"
      ) {
        return { code: "PCS", shortLabel: "PCS" };
      }
      if (r.includes("LLA") || r.includes("LATAM") || r === "AR") return { code: "AR", shortLabel: "LLA" };
      if (r.length === 2) return { code: r, shortLabel: r };
      return null;
    };

    const counts = new Map<string, { code: string; shortLabel: string; titles: number; lastAt: string }>();
    for (const e of leagueHistory) {
      const key = e.teamName.trim().toLowerCase();
      const rawRegion =
        regionByTeam.get(key) ||
        careerTable[key]?.region ||
        (!isInternationalChamp(championship) ? championship.region : undefined);
      const bucket = resolveFlagBucket(rawRegion);
      if (!bucket) continue;
      const cur = counts.get(bucket.code);
      if (!cur) {
        counts.set(bucket.code, {
          code: bucket.code,
          shortLabel: bucket.shortLabel,
          titles: 1,
          lastAt: e.savedAt ?? "",
        });
      } else {
        cur.titles += 1;
      }
    }

    return Array.from(counts.values())
      .sort((a, b) => b.titles - a.titles || b.lastAt.localeCompare(a.lastAt))
      .slice(0, 3);
  }, [leagueHistory, championships, championship, career]);

  // Topo do ranking + alerta de dinastia (automático: >=3 títulos).
  const topChampion = championsRanking[0];
  const dynasty =
    topChampion && topChampion.titles >= 3
      ? {
          ...topChampion,
          label:
            topChampion.streak >= 2
              ? `${topChampion.titles} títulos · ${topChampion.streak} seguidos`
              : `${topChampion.titles} títulos`,
        }
      : null;

  // Todas as edições com o mesmo nome vivem na mesma "janela" visual. A
  // edição mais recente é aberta pela home; as anteriores ficam arquivadas e
  // podem ser consultadas sem aparecerem como cards duplicados.
  const editions = useMemo(() => {
    if (!championship) return [];
    const canon = canonicalTournamentName(championship.name);
    return championships
      .filter(
        (c) =>
          c.id !== championship.id &&
          (c.game ?? "lol") === (championship.game ?? "lol") &&
          canonicalTournamentName(c.name) === canon,
      )
      .concat(championship)
      .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  }, [championships, championship]);

  // ---------- CÁLCULOS MEMOIZADOS (antes do early return) ----------
  // As divisões são COMPLETEMENTE separadas: cada aba lê apenas o próprio
  // conjunto de times e fases. Nada da Série B aparece na Série A e vice-versa.
  const divPhases = useMemo(
    () =>
      championship
        ? activeDivision === 1
          ? championship.phases
          : (championship.serieB?.phases ?? [])
        : [],
    [championship, activeDivision],
  );
  const divTeams = useMemo(
    () =>
      championship
        ? activeDivision === 1
          ? championship.teams
          : (championship.serieB?.teams ?? [])
        : [],
    [championship, activeDivision],
  );

  const phaseIdResolved =
    activePhaseId && divPhases.some((p) => p.id === activePhaseId)
      ? activePhaseId
      : divPhases[0]?.id;
  const phaseResolved = divPhases.find((p) => p.id === phaseIdResolved);
  const phaseIndexResolved = divPhases.findIndex((p) => p.id === phaseIdResolved);
  const prevPhaseResolved = phaseIndexResolved > 0 ? divPhases[phaseIndexResolved - 1] : undefined;
  const prevIdsResolved = prevPhaseResolved ? phaseTeamIdsInOrder(prevPhaseResolved) : [];
  const qualifierLimitResolved =
    prevPhaseResolved?.advanceCount ??
    (prevPhaseResolved && isPlayInPhase(prevPhaseResolved)
      ? automaticPlayInAdvanceCount(prevIdsResolved.length)
      : undefined);

  // Classificados da fase anterior — antes recalculado a CADA render (o
  // `getQualifiers` reconstrói a classificação completa da chave).
  const previousQualified = useMemo(
    () => (prevPhaseResolved ? getQualifiers(prevPhaseResolved, qualifierLimitResolved) : []),
    [prevPhaseResolved, qualifierLimitResolved],
  );

  // Vagas RESERVADAS para o classificado do play-in (Worlds/MSI): o evento
  // principal começa em paralelo ao play-in, com a vaga marcada como TBD.
  const reservedSlots = useMemo(
    () => (phaseResolved ? pendingSlotCount(phaseResolved.matches) : 0),
    [phaseResolved],
  );

  // Classificação do play-in internacional: quem classifica e quem é
  // eliminado (o play-in é fase de ELIMINAÇÃO — quem não passa fica fora).
  // Só é definitiva quando o play-in ACABOU: no meio da fase a ordem por
  // vitórias ainda pode virar (e no GSL o winner da chave ainda joga a
  // partida de classificação), então não se marca ninguém antes da hora.
  const playInClassification = useMemo(() => {
    const map: Record<string, "qualified" | "eliminated"> = {};
    if (!phaseResolved?.internationalPlayIn || phaseResolved.skipped) return map;
    if (!isPhaseComplete(phaseResolved)) return map;
    const limit = phaseResolved.advanceCount ?? 0;
    const qualified = getQualifiers(phaseResolved, limit);
    const qualifiedSet = new Set(qualified);
    for (const id of qualified) map[id] = "qualified";
    for (const id of phaseTeamIdsInOrder(phaseResolved)) {
      if (!qualifiedSet.has(id)) map[id] = "eliminated";
    }
    return map;
  }, [phaseResolved]);

  // Plano internacional (Worlds/MSI): classifica regiões, vagas e seeds.
  // Era o cálculo mais caro da página e rodava a cada render.
  const intlPlan = useMemo(() => {
    if (!championship || divPhases.length < 2) return null;
    return planInternationalField({
      teams: divTeams,
      phases: divPhases,
      game: championship.game ?? "lol",
      career,
      fallbackRegion: championship.region,
      championshipName: championship.name,
    });
  }, [championship, divPhases, divTeams, career]);

  const hasSecondDivision = !!championship.hasSecondDivision;

  const poolPhases = divPhases;
  const poolTeams = divTeams;

  const currentPhaseId = phaseIdResolved;
  const currentPhase = phaseResolved;
  const currentPhaseIndex = phaseIndexResolved;
  const previousPhase = prevPhaseResolved;
  const targetIds = currentPhase ? phaseTeamIdsInOrder(currentPhase) : [];
  const previousIds = prevIdsResolved;
  const qualifierLimit = qualifierLimitResolved;
  // Partidas já jogadas com resultado real (não bye) na fase alvo.
  const hasRealTargetResult =
    !!currentPhase && currentPhase.matches.some((m) => m.winnerId && !m.bye);

  // O pull só é bloqueado por falta de vaga reservada se a fase alvo JÁ começou a ser jogada,
  // pois refazer a chave apagaria confrontos jogados. Se ainda não foi jogada (ou se for fase suíça),
  // os classificados entram perfeitamente via re-seeding!
  const pullBlockedByMissingReserved =
    !!previousPhase?.internationalPlayIn &&
    !previousPhase.skipped &&
    reservedSlots === 0 &&
    hasRealTargetResult;
  const previousReady =
    !!previousPhase &&
    isPhaseComplete(previousPhase) &&
    !pullBlockedByMissingReserved &&
    // Quando a fase anterior já está concluída, nunca bloqueamos por um `advanceCount`
    // antigo maior do que a quantidade real de classificados da fase (ex.: 6 classificados
    // dos grupos com um advanceCount legado de 8).
    (previousPhase.internationalPlayIn
      ? previousQualified.length > 0
      : previousQualified.length > 0 &&
        previousQualified.length + (currentPhase?.directTeamIds?.length ?? 0) >= 2);
  const missingQualifiers =
    previousReady && previousQualified.some((teamId) => !targetIds.includes(teamId));
  const targetEmpty = !!currentPhase && currentPhase.matches.every((m) => !m.teamAId && !m.teamBId);
  const needsSeeding =
    !!currentPhase && currentPhaseIndex > 0 && (targetEmpty || missingQualifiers);
  // Primeira fase da série que ainda não tem os times dela dentro: pode ser
  // uma fase nova (vazia) ou uma fase "fantasma" migrada da versão antiga,
  // cujos confrontos referenciam times de outra série. Nas duas situações,
  // oferecemos preencher com os times da própria série.
  const currentPhasePlan = currentPhaseIndex === 0 ? intlPlan : null;
  const expectedFirstPhaseIds = currentPhasePlan?.active
    ? currentPhasePlan.playInTeamIds
    : poolTeams.map((team) => team.id);
  const currentPhaseTeamIds = currentPhase ? phaseTeamIdsInOrder(currentPhase) : [];
  const hasExpectedFirstPhaseTeams = expectedFirstPhaseIds.every((teamId) =>
    currentPhaseTeamIds.includes(teamId),
  );
  const hasLaterPhaseResults = poolPhases
    .slice(1)
    .some((phase) => phase.matches.some((match) => match.winnerId));
  const canSeedFirstPhase =
    currentPhase &&
    currentPhaseIndex === 0 &&
    poolTeams.length >= 2 &&
    (!currentPhasePlan?.active || expectedFirstPhaseIds.length > 0) &&
    (!hasExpectedFirstPhaseTeams || currentPhase.matches.every((m) => !m.teamAId && !m.teamBId));
  const canReseedPlayIn =
    !!currentPhase &&
    currentPhaseIndex === 0 &&
    poolPhases.length > 1 &&
    poolTeams.length >= 2 &&
    isPlayInPhase(currentPhase);

  const champion = (() => {
    // Campeão da série que está sendo vista (A ou B, independentes) — a busca
    // inclui times arquivados: quem saiu do elenco continua sendo o campeão
    // daquela edição.
    const lookup = [
      ...poolTeams,
      ...championship.teams,
      ...(championship.serieB?.teams ?? []),
      ...(championship.formerTeams ?? []),
    ];
    const finalPhase = poolPhases[poolPhases.length - 1];
    if (finalPhase?.kind !== "bracket") return null;
    const last = [...finalPhase.matches].sort((a, b) => {
      const pA =
        a.bracketSide === "reset" ? 4 : a.bracketSide === "grand" ? 3 : !a.nextMatchId ? 2 : 0;
      const pB =
        b.bracketSide === "reset" ? 4 : b.bracketSide === "grand" ? 3 : !b.nextMatchId ? 2 : 0;
      if (pA !== pB) return pB - pA;
      return (b.round ?? 0) - (a.round ?? 0);
    })[0];
    if (!last?.winnerId) return null;
    const rawWinner = lookup.find((t) => t.id === last.winnerId) ?? null;
    if (!rawWinner) return null;
    if (rawWinner.guestInLeague) {
      return resolveOfficialLeagueChampion(lookup, poolPhases, rawWinner).officialChampion;
    }
    return rawWinner;
  })();

  const runnerUp = useMemo(() => {
    if (!champion) return undefined;
    const finalPhase = poolPhases[poolPhases.length - 1];
    if (finalPhase?.kind !== "bracket") return undefined;
    const last = [...finalPhase.matches].sort((a, b) => {
      const pA =
        a.bracketSide === "reset" ? 4 : a.bracketSide === "grand" ? 3 : !a.nextMatchId ? 2 : 0;
      const pB =
        b.bracketSide === "reset" ? 4 : b.bracketSide === "grand" ? 3 : !b.nextMatchId ? 2 : 0;
      if (pA !== pB) return pB - pA;
      return (b.round ?? 0) - (a.round ?? 0);
    })[0];
    if (!last?.winnerId || !last.teamAId || !last.teamBId) return undefined;
    const runnerUpId = last.winnerId === last.teamAId ? last.teamBId : last.teamAId;
    const lookup = [
      ...poolTeams,
      ...championship.teams,
      ...(championship.serieB?.teams ?? []),
      ...(championship.formerTeams ?? []),
    ];
    return lookup.find((t) => t.id === runnerUpId);
  }, [champion, poolPhases, poolTeams, championship.formerTeams]);

  const finalDecisiveMatch = useMemo(() => {
    const finalPhase = poolPhases[poolPhases.length - 1];
    if (finalPhase?.kind !== "bracket") return undefined;
    const last = [...finalPhase.matches].sort((a, b) => {
      const pA =
        a.bracketSide === "reset" ? 4 : a.bracketSide === "grand" ? 3 : !a.nextMatchId ? 2 : 0;
      const pB =
        b.bracketSide === "reset" ? 4 : b.bracketSide === "grand" ? 3 : !b.nextMatchId ? 2 : 0;
      if (pA !== pB) return pB - pA;
      return (b.round ?? 0) - (a.round ?? 0);
    })[0];
    return last?.winnerId ? last : undefined;
  }, [poolPhases]);

  const finalMvp = finalDecisiveMatch?.mvp;
  const relegateTeamIds = useMemo(
    () =>
      hasSecondDivision && activeDivision === 1 && championship
        ? seriesBottomN(championship.phases, championship.teams, 3).map((t) => t.id)
        : undefined,
    [hasSecondDivision, activeDivision, championship?.phases, championship?.teams],
  );

  const seasonAwards = useMemo(
    () => computeChampionshipAwards(championship, activeDivision),
    [championship, activeDivision],
  );

  useEffect(() => {
    if (champion && celebrationSeenFor !== champion.id) {
      setShowCelebration(true);
      setCelebrationSeenFor(champion.id);
    }
  }, [champion, celebrationSeenFor]);

  // Auto-correção de qualquer campeonato de 3 Stages Suíços mesmo após sincronização da nuvem:
  // se todos os times caíram no Stage 1 (ou >16 times) sem nenhum jogo disputado, redivide #17+ / #9-#16 / #1-#8.
  const syncedRostersOnceRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const hasPlayed = championship.phases.some((p) => p.matches.some((m) => Boolean(m.winnerId)));
    const isThreeStage =
      isCopaGlobalChampName(championship.name) || isThreeStageSwissFormat(championship.phases);

    // Sincroniza elencos das ligas regionais automaticamente em torneios internacionais / 3 stages
    // ainda não iniciados (corrige elencos aleatórios vindos de importações antigas do Ranking).
    if (
      !hasPlayed &&
      (isIntl || isThreeStage) &&
      !syncedRostersOnceRef.current.has(championship.id)
    ) {
      syncedRostersOnceRef.current.add(championship.id);
      syncChampionshipRosters(championship.id);
    }

    if (!isThreeStage || championship.teams.length < 12 || championship.phases.length < 3) {
      return;
    }
    if (hasPlayed) return;
    const p0 = championship.phases[0];
    const p1 = championship.phases[1];
    const p2 = championship.phases[2];
    const stage1Ids = new Set(
      p0.matches.flatMap((m) => [m.teamAId, m.teamBId]).filter((x): x is string => Boolean(x)),
    );
    const missingDirectSeeds =
      (p1?.directTeamIds?.length ?? 0) === 0 || (p2?.directTeamIds?.length ?? 0) === 0;
    if (stage1Ids.size > 16 || (stage1Ids.size >= championship.teams.length && missingDirectSeeds)) {
      seedPhaseTeams(championship.id, p0.id);
    }
  }, [championship, isIntl, seedPhaseTeams, syncChampionshipRosters]);

  // Arquivados primeiro, elenco ativo por último: em qualquer Map(id -> Team),
  // times ativos da liga SEMPRE prevalecem sobre antigos times em formerTeams.
  const matchLookupTeams = [
    ...(championship.formerTeams ?? []),
    ...(championship.serieB?.teams ?? []),
    ...championship.teams,
    ...poolTeams,
  ];

  // Detecta se a Grande Final da série atual já está pronta e aguardando campeão
  const readyGrandFinal = useMemo(() => {
    const finalPhase = poolPhases[poolPhases.length - 1];
    if (!finalPhase || finalPhase.kind !== "bracket" || currentPhase?.id !== finalPhase.id) {
      return null;
    }
    const last = [...finalPhase.matches].sort((a, b) => {
      const pA =
        a.bracketSide === "reset" ? 4 : a.bracketSide === "grand" ? 3 : !a.nextMatchId ? 2 : 0;
      const pB =
        b.bracketSide === "reset" ? 4 : b.bracketSide === "grand" ? 3 : !b.nextMatchId ? 2 : 0;
      return pB - pA || (b.round ?? 0) - (a.round ?? 0);
    })[0];
    if (!last || last.winnerId || !last.teamAId || !last.teamBId) return null;
    const teamA = matchLookupTeams.find((t) => t.id === last.teamAId);
    const teamB = matchLookupTeams.find((t) => t.id === last.teamBId);
    if (!teamA || !teamB) return null;
    return { phaseId: finalPhase.id, match: last, teamA, teamB };
  }, [poolPhases, currentPhase?.id, matchLookupTeams]);

  const divisionLabel = activeDivision === 1 ? "A" : "B";
  const eliteEventType = championship.game === "cs2" ? null : detectEliteEventType(championship.name);

  return (
    <div className={`relative min-h-screen ${eliteEventType ? "elite-arena text-foreground" : ""}`} data-arena={eliteEventType ?? undefined}>
      {eliteEventType ? (
        <div aria-hidden="true" className="elite-arena-backdrop pointer-events-none fixed inset-0 -z-10">
          <img src={eliteEventType === "worlds" ? worldsArena.url : msiArena.url} alt="" className="h-full w-full object-cover object-center opacity-45" />
        </div>
      ) : null}
      <ConfirmDialog {...confirmDialog} />
      <header className="border-b border-border/60 bg-card/60 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3">
          <Link
            to="/"
            search={{ game: championship.game ?? "lol" }}
            className="flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" /> Todos os campeonatos
          </Link>
          <div className="flex flex-wrap items-center justify-end gap-3">
            <button
              type="button"
              onClick={handleNextEdition}
              className="inline-flex items-center gap-1.5 rounded-md border border-gold bg-gold/15 px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-gold transition-colors hover:bg-gold/30 shadow-sm"
              title={
                isIntl
                  ? "Arquiva o campeão atual no histórico, remove os times da edição anterior e puxa os novos classificados das ligas regionais mantendo o formato oficial exato!"
                  : "Avança esta liga para o próximo split: arquiva o campeão no histórico, roda mercado autônomo, evolui elencos e mantém 100% do formato!"
              }
            >
              {isIntl ? (
                <>
                  <Globe className="h-3.5 w-3.5" /> Nova Edição Internacional
                </>
              ) : (
                <>
                  <CalendarPlus className="h-3.5 w-3.5" /> Próximo Split
                </>
              )}
            </button>
            {!isIntl ? (
              <button
                type="button"
                onClick={() => setOffseasonOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-md border border-gold/60 bg-gold/10 px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-gold transition-colors hover:bg-gold/20"
                title="Consultar elencos, orçamentos e histórico da janela de transferências"
              >
                <ArrowRightLeft className="h-3 w-3" /> Elencos &amp; Mercado
              </button>
            ) : null}
            {champion ? (
              <>
                <button
                  type="button"
                  onClick={() => setShowCelebration(true)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-gold bg-gold px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-ink transition-colors hover:bg-gold/90 shadow-md"
                  title="Ver celebração do campeão, line-up e baixar pôster"
                >
                  <Sparkles className="h-3 w-3" /> Celebração & Pôster
                </button>
                {runnerUp && finalDecisiveMatch ? (
                  <button
                    type="button"
                    onClick={() => setPressConferenceOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-gold bg-gold/15 px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-gold transition-colors hover:bg-gold/30 shadow-sm"
                    title="Abrir Coletiva de Imprensa Pós-Título e Pós-Vice"
                  >
                    <Mic className="h-3.5 w-3.5" /> Coletiva Pós-Título
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    setSplitLabel(championship.season ?? "");
                    setSavingHistory(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md border border-gold/60 bg-gold/10 px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-gold transition-colors hover:bg-gold/20"
                >
                  <Medal className="h-3 w-3" /> Salvar no Histórico
                </button>
              </>
            ) : null}
            {!isIntl && (championship.game ?? "lol") === "lol" ? (
              <button
                type="button"
                onClick={() => setShowConferencesModal(true)}
                className="inline-flex items-center gap-1.5 rounded-md border border-gold/50 bg-gold/10 px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-gold transition-colors hover:bg-gold/20"
              >
                🏛️ {championship.conferencesEnabled ? "Conferências & Parceiras" : "Criar Conferências"}
              </button>
            ) : null}
            {!isIntl && isCblolChampionship(championship) ? (
              <button
                type="button"
                onClick={() => setShowBrTier2Modal(true)}
                title="Abrir Tier 2 BR oculto (todos os times brasileiros fora do CBLOL · sem título oficial)"
                className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/35 bg-emerald-500/[0.06] px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-300/90 transition-colors hover:bg-emerald-500/15"
              >
                🇧🇷 Tier 2
                {championship.brTier2?.teams.length ? (
                  <span className="font-mono text-[10px] text-emerald-200/70">
                    ({championship.brTier2.teams.length})
                  </span>
                ) : null}
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-muted/30 px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
            >
              <Pencil className="h-3 w-3" /> Editar
            </button>
            <button
              type="button"
              onClick={handleExport}
              title="Baixar backup em JSON"
              aria-label="Exportar campeonato em JSON"
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-muted/30 px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
            >
              <Download className="h-3 w-3" /> JSON
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Importar campeonato de um backup JSON"
              aria-label="Importar campeonato de JSON"
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-muted/30 px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
            >
              <Upload className="h-3 w-3" /> Importar
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void handleImportFile(file);
              }}
            />
          </div>
        </div>
      </header>

      {/* Save to History Dialog */}
      {savingHistory && champion ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-md border-2 border-gold bg-card p-6">
            <h3 className="mb-1 flex items-center gap-2 font-display text-2xl uppercase tracking-wider text-gold">
              <Medal className="h-5 w-5" /> Salvar no Histórico
            </h3>
            <p className="mb-4 text-sm text-muted-foreground">
              O campeão <span className="font-bold text-bone">{champion.name}</span> será registrado
              permanentemente no histórico
              {hasSecondDivision ? ` da Série ${divisionLabel}` : " desta liga"}.
            </p>
            <label className="mb-4 block">
              <span className="mb-1 block font-display text-xs uppercase tracking-widest text-gold">
                Nome do Split / Temporada
              </span>
              <input
                className="w-full border-2 border-border bg-input px-3 py-2 text-bone focus:border-gold focus:outline-none"
                placeholder="Ex: 2026 Split 1"
                value={splitLabel}
                onChange={(e) => setSplitLabel(e.target.value)}
                autoFocus
              />
            </label>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => {
                  saveChampionToHistory(
                    championship.id,
                    {
                      teamName: champion.name,
                      teamTag: champion.tag,
                      teamLogo: champion.logo,
                      splitLabel:
                        (splitLabel.trim() || "Split Sem Nome") +
                        (activeDivision === 2 ? " (Série B)" : ""),
                    },
                    activeDivision,
                  );
                  setSavingHistory(false);
                  setSplitLabel("");
                }}
                className="flex-1 border-2 border-gold bg-gold py-2 font-display text-lg uppercase tracking-widest text-ink hover:bg-gold/90"
              >
                Confirmar
              </button>
              <button
                type="button"
                onClick={() => setSavingHistory(false)}
                className="border-2 border-border bg-input px-4 py-2 font-display text-sm uppercase tracking-widest text-muted-foreground hover:border-blood hover:text-blood"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {editing ? (
        <EditChampionshipDialog championship={championship} onClose={() => setEditing(false)} />
      ) : null}

      <section
        className={`border-b border-border/60 ${eliteEventType ? "elite-arena-heading" : ""}`}
        style={eliteEventType ? undefined : {
          background: `linear-gradient(180deg, ${championship.accentColor ?? "oklch(0.28 0.06 240)"}22 0%, transparent 100%)`,
        }}
      >
        <div className="mx-auto w-full max-w-[1920px] px-4 sm:px-6 lg:px-8 py-8">
          <div className="flex items-center gap-4">
            {championship.logo ? (
              <img
                src={championship.logo}
                alt=""
                className="h-16 w-16 shrink-0 rounded-sm object-contain drop-shadow-[0_4px_12px_rgba(0,0,0,0.8)]"
              />
            ) : null}
            <div className="min-w-0">
              <div className="flex flex-wrap items-baseline gap-3">
                <h1
                  className="font-display text-4xl font-bold uppercase tracking-normal text-foreground"
                  style={eliteEventType ? undefined : { color: championship.accentColor }}
                >
                  {championship.name}
                </h1>
                <span className="text-sm uppercase tracking-widest text-muted-foreground">
                  {championship.region} · {championship.season}
                </span>
                {championship.hostCity && (
                  <span className="inline-flex items-center gap-1.5 rounded border border-border/60 bg-background/30 px-2 py-0.5 text-xs font-mono text-muted-foreground">
                    {championship.hostCountry ? (
                      <CountryFlag code={championship.hostCountry} size="xs" />
                    ) : null}
                    <span>{championship.hostCity}</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          {hasSecondDivision ? (
            <div className="mt-6 flex border-b border-border">
              <button
                type="button"
                onClick={() => {
                  setActiveDivision(1);
                  setActivePhaseId(null);
                }}
                className={`px-4 py-2 font-display text-sm uppercase tracking-widest transition-colors ${
                  activeDivision === 1
                    ? "border-b-2 border-gold text-gold"
                    : "text-muted-foreground hover:text-bone"
                }`}
              >
                1ª Divisão (Série A) · {championship.teams.length} times
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveDivision(2);
                  setActivePhaseId(null);
                }}
                className={`px-4 py-2 font-display text-sm uppercase tracking-widest transition-colors ${
                  activeDivision === 2
                    ? "border-b-2 border-blood text-blood"
                    : "text-muted-foreground hover:text-bone"
                }`}
              >
                2ª Divisão (Série B) · {championship.serieB?.teams.length ?? 0} times
              </button>
            </div>
          ) : null}

          <div className="mt-4 flex flex-wrap gap-1">
            {poolPhases.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setShowTeamsTab(false);
                  setShowFavoritesTab(false);
                  setShowRankingTab(false);
                  setShowMediaTab(false);
                  setActivePhaseId(p.id);
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold uppercase tracking-wider transition-colors ${
                  !showTeamsTab && !showFavoritesTab && !showRankingTab && !showMediaTab && p.id === currentPhaseId
                    ? "bg-primary text-primary-foreground"
                    : "border border-border bg-muted/30 text-muted-foreground hover:bg-muted/60"
                }`}
              >
                {p.name}
                {p.skipped ? (
                  <span className="ml-1.5 text-[9px] uppercase opacity-70">dispensada</span>
                ) : null}
                {p.internationalPlayIn && !p.skipped ? (
                  <span className="ml-1.5 text-[9px] uppercase opacity-70">0 pts</span>
                ) : null}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setShowTeamsTab(true);
                setShowFavoritesTab(false);
                setShowRankingTab(false);
                setShowMediaTab(false);
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold uppercase tracking-wider transition-colors ${
                showTeamsTab
                  ? "bg-gold text-ink"
                  : "border border-gold/40 bg-gold/10 text-gold hover:bg-gold/20"
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              Times ({poolTeams.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setShowFavoritesTab(true);
                setShowRankingTab(false);
                setShowTeamsTab(false);
                setShowMediaTab(false);
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold uppercase tracking-wider transition-colors ${
                showFavoritesTab
                  ? "bg-amber-400 text-ink shadow-[0_0_14px_rgba(251,191,36,0.35)]"
                  : "border border-amber-400/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20"
              }`}
            >
              <Trophy className="h-3.5 w-3.5" />
              Favoritos ao Título
            </button>
            <button
              type="button"
              onClick={() => {
                setShowRankingTab(true);
                setShowFavoritesTab(false);
                setShowTeamsTab(false);
                setShowMediaTab(false);
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold uppercase tracking-wider transition-colors ${
                showRankingTab
                  ? "bg-sky-400 text-ink shadow-[0_0_14px_rgba(56,189,248,0.35)]"
                  : "border border-sky-400/40 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20"
              }`}
            >
              <Medal className="h-3.5 w-3.5" />
              Ranking
            </button>
            <button
              type="button"
              onClick={() => {
                setShowMediaTab(true);
                setShowFavoritesTab(false);
                setShowRankingTab(false);
                setShowTeamsTab(false);
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold uppercase tracking-wider transition-colors ${
                showMediaTab
                  ? "bg-rose-500 text-white shadow-[0_0_14px_rgba(244,63,94,0.45)]"
                  : "border border-rose-500/40 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
              }`}
            >
              🔥 Mídia &amp; Drama
            </button>
            <button
              type="button"
              onClick={() => setScrimLogOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold uppercase tracking-wider transition-colors ${
                scrimLogOpen
                  ? "bg-emerald-600 text-white shadow-[0_0_14px_rgba(16,185,129,0.4)]"
                  : "border border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
              }`}
              title="Abrir ou fechar o log lateral de treinos (scrims) e evolução"
            >
              <Dumbbell className="h-3.5 w-3.5" />
              Treinos
              {(championship.scrimLog?.length ?? 0) > 0 ? (
                <span className="rounded bg-black/35 px-1.5 py-0.2 font-mono text-[10px]">
                  {championship.scrimLog?.length}
                </span>
              ) : null}
            </button>
            {poolPhases.length === 0 ? (
              <span className="rounded-md border border-dashed border-border bg-muted/20 px-3 py-1.5 text-xs uppercase tracking-widest text-muted-foreground">
                Nenhuma fase nesta série — adicione em Editar
              </span>
            ) : null}
          </div>
          {editions.length > 1 ? (
            <div className="mt-5 border-t border-gold/20 pt-4">
              <div className="mb-2 flex items-center gap-2 font-display text-xs uppercase tracking-widest text-muted-foreground">
                <BookOpen className="h-3.5 w-3.5 text-gold" />
                Edições deste campeonato
              </div>
              <div className="flex flex-wrap gap-2">
                {editions.map((edition, index) => (
                  <Link
                    key={edition.id}
                    to="/championship/$id"
                    params={{ id: edition.id }}
                    className={`border px-3 py-1.5 font-display text-xs uppercase tracking-widest transition-colors ${
                      edition.id === championship.id
                        ? "border-gold bg-gold text-ink"
                        : "border-border bg-black/30 text-muted-foreground hover:border-gold/60 hover:text-gold"
                    }`}
                  >
                    {index === 0 ? "Atual · " : "Arquivo · "}
                    {edition.season || `Edição ${editions.length - index}`}
                  </Link>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </section>

      <main className="mx-auto w-full max-w-[1920px] px-4 sm:px-6 lg:px-8 py-6">
        {showMediaTab ? (
          <LeagueMediaHub
            championship={championship}
            teams={poolTeams}
            phases={poolPhases}
          />
        ) : showFavoritesTab ? (
          <TitleFavoritesPanel
            championship={championship}
            teams={poolTeams}
            phases={poolPhases}
            careerTable={career[championship.game ?? "lol"]}
            onSelectTeam={(t) => setSelectedTeamProfile(t)}
          />
        ) : showRankingTab ? (
          <ChampionshipRankingPanel
            championship={championship}
            teams={poolTeams}
            phases={poolPhases}
            allChampionships={championships}
            career={career}
            onSelectTeam={(t) => setSelectedTeamProfile(t)}
          />
        ) : showTeamsTab ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gold/30 pb-2">
              <h2 className="font-display text-lg font-semibold uppercase tracking-wider text-gold">
                Times ({poolTeams.length})
              </h2>
            </div>
            <div className="space-y-2">
              {poolTeams.map((t) => {
                const isExpanded = expandedRosterTeamId === t.id;
                const strength = rosterStrength(t.roster);
                return (
                  <div
                    key={t.id}
                    className="overflow-hidden border-2 border-ink bg-card shadow-[3px_3px_0_0_var(--ink)]"
                  >
                    <button
                      type="button"
                      onClick={() => setExpandedRosterTeamId(isExpanded ? null : t.id)}
                      className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-gold/10"
                    >
                      <div className="flex items-center gap-3">
                        <TeamLogo team={t} size={32} />
                        <div>
                          <div className="font-display text-base uppercase tracking-wider text-bone">
                            {t.name}
                          </div>
                          <div className="flex items-center gap-2 text-[11px] uppercase tracking-widest text-muted-foreground">
                            <span>{t.tag}</span>
                            {t.region ? <span>· {t.region}</span> : null}
                            {t.coach ? <span>· Técnico: {t.coach}</span> : null}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        {strength != null ? (
                          <span className="border border-gold/40 bg-gold/10 px-2 py-0.5 font-display text-xs text-gold">
                            EL {Math.round(strength)}
                          </span>
                        ) : null}
                        <span className="rounded border border-border/60 bg-black/40 p-1.5 text-muted-foreground">
                          {isExpanded ? (
                            <ChevronUp className="h-4 w-4 text-gold" />
                          ) : (
                            <ChevronDown className="h-4 w-4" />
                          )}
                        </span>
                      </div>
                    </button>
                    {isExpanded ? (
                      <div className="border-t border-gold/30">
                        <TeamRosterInline team={t} game={championship.game} />
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        ) : currentPhase ? (
          <div className="space-y-6">
            <EliteEventPanel championship={championship} currentPhase={currentPhase} />
            {/copa global|global open|64 times|grand slam/i.test(championship.name ?? "") && (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-4 py-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded border border-cyan-400/50 bg-cyan-500/20 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-widest text-cyan-300">
                    Mega Copa · {championship.teams.length} Clubes
                  </span>
                  <span className="font-semibold text-foreground">
                    O maior torneio em número de clubes da história!
                  </span>
                </div>
                <span className="font-mono text-[11px] text-cyan-200">
                  Em jogo: Super Premiação ($900k Campeão / $450k Vice / $220k Playoffs) + Pontos Internacionais
                </span>
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                {currentPhase.kind === "groups" ? (
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[#d4af37]/35 bg-[#d4af37]/10 text-[#e5bf52]">
                    <Sparkles className="h-4 w-4" />
                  </span>
                ) : null}
                <div>
                  <h2 className="font-display text-lg font-extrabold uppercase tracking-[0.12em] text-white sm:text-xl">
                    {currentPhase.name}
                  </h2>
                  {hasSecondDivision ? (
                    <span
                      className={`mt-0.5 inline-flex items-center gap-1 text-xs font-bold uppercase tracking-widest ${
                        activeDivision === 1 ? "text-gold" : "text-blood"
                      }`}
                    >
                      {activeDivision === 1 ? "▲ 1ª Divisão — Série A" : "▼ 2ª Divisão — Série B"}
                    </span>
                  ) : null}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {readyGrandFinal ? (
                  <button
                    type="button"
                    onClick={() => setLiveFinalOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-blood bg-blood px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-white shadow-md transition-all hover:bg-blood/90"
                    title="Transmitir e simular a Grande Final ao vivo mapa a mapa"
                  >
                    <Radio className="h-3.5 w-3.5 animate-pulse" /> Simular Grande Final Ao Vivo ({readyGrandFinal.teamA.tag} × {readyGrandFinal.teamB.tag})
                  </button>
                ) : null}
                {canSeedFirstPhase && !currentPhasePlan?.active ? (
                  <button
                    type="button"
                    onClick={async () => {
                      const hasResults = currentPhase.matches.some((match) => match.winnerId);
                      if (hasResults || hasLaterPhaseResults) {
                        const ok = await confirm({
                          title: "Refazer a primeira fase?",
                          message:
                            "Os confrontos e resultados das fases seguintes também serão apagados.",
                          confirmLabel: "Refazer",
                        });
                        if (!ok) return;
                      }
                      seedPhaseTeams(championship.id, currentPhase.id);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-primary-foreground transition-colors hover:opacity-90"
                  >
                    <Users className="h-3 w-3" /> Preencher com os {expectedFirstPhaseIds.length}{" "}
                    times da Série {divisionLabel}
                  </button>
                ) : null}
                {currentPhasePlan?.active && (canSeedFirstPhase || canReseedPlayIn) ? (
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await confirm({
                        title: "Reorganizar o play-in?",
                        message:
                          "Recalcula as vagas do Hall da Fama, os grupos do play-in e as vagas reservadas do evento principal. Os confrontos e resultados desta fase e das seguintes serão refeitos.",
                        confirmLabel: "Reorganizar",
                        tone: "gold",
                      });
                      if (ok) seedPhaseTeams(championship.id, currentPhase.id);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md border border-gold/60 bg-gold/10 px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-gold transition-colors hover:bg-gold/20"
                    title="Recalcula as vagas do Hall da Fama, os grupos do play-in e as vagas reservadas do evento principal"
                  >
                    <Users className="h-3 w-3" /> Reorganizar play-in
                  </button>
                ) : null}
                {isIntl || isThreeStageSwissFormat(championship.phases) ? (
                  <button
                    type="button"
                    onClick={() => {
                      const count = syncChampionshipRosters(championship.id);
                      if (count > 0) {
                        toast.success(`Elencos sincronizados das ligas regionais (${count} time${count > 1 ? "s" : ""} atualizado${count > 1 ? "s" : ""}).`);
                      } else {
                        toast.info("Todos os elencos já estão iguais aos das ligas regionais.");
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground transition-colors hover:border-gold hover:text-gold"
                    title="Puxa os elencos reais atuais de cada clube a partir das ligas regionais (CBLOL, LCK, LPL, LEC, etc.)"
                  >
                    <Users className="h-3 w-3" /> Sincronizar elencos
                  </button>
                ) : null}
                {currentPhaseIndex > 0 && !isIntercontinentalChampName(championship.name) ? (
                  <button
                    type="button"
                    onClick={async () => {
                      if (hasRealTargetResult && reservedSlots === 0) {
                        const ok = await confirm({
                          title: "Substituir confrontos desta fase?",
                          message: `Esta fase já possui partidas finalizadas. Puxar os ${previousQualified.length} classificados irá refazer a chave com os novos classificados e apagar os resultados atuais desta fase.`,
                          confirmLabel: "Puxar classificados",
                          tone: "gold",
                        });
                        if (!ok) return;
                        advanceToPhase(championship.id, currentPhase.id, true);
                        return;
                      }
                      advanceToPhase(championship.id, currentPhase.id);
                    }}
                    disabled={!previousReady}
                    title={
                      previousReady
                        ? `Levar os ${previousQualified.length} classificado(s) para esta fase`
                        : pullBlockedByMissingReserved
                          ? "Esta fase já possui resultados jogados e não tem vagas reservadas do play-in"
                          : previousPhase?.internationalPlayIn
                            ? "Conclua o play-in (todos os confrontos) para puxar os classificados"
                            : "Finalize a fase anterior primeiro"
                    }
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold uppercase tracking-wider transition-colors ${
                      needsSeeding
                        ? "bg-primary text-primary-foreground hover:opacity-90"
                        : "border border-border bg-muted/30 text-muted-foreground"
                    } disabled:cursor-not-allowed disabled:opacity-50`}
                  >
                    <ArrowRightCircle className="h-3 w-3" /> Puxar classificados
                    {previousQualified.length > 0 ? ` (${previousQualified.length})` : ""}
                  </button>
                ) : null}
                {currentPhase.kind === "swiss" ? (
                  <button
                    type="button"
                    onClick={async () => {
                      const played = currentPhase.matches.some((m) => m.winnerId);
                      if (played) {
                        const ok = await confirm({
                          title: "Re-sortear os confrontos?",
                          message: "Os resultados desta fase serão descartados.",
                          confirmLabel: "Sortear de novo",
                          tone: "gold",
                        });
                        if (!ok) return;
                      }
                      redrawSwiss(championship.id, currentPhase.id);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md border border-gold/60 bg-gold/10 px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-gold transition-colors hover:bg-gold/20"
                  >
                    <Dices className="h-3 w-3" /> Sortear confrontos
                  </button>
                ) : null}
                {currentPhase.kind === "groups" && (currentPhase.groups?.length ?? 0) >= 2 ? (
                  <button
                    type="button"
                    onClick={async () => {
                      const played = currentPhase.matches.some((m) => m.winnerId);
                      if (played) {
                        const ok = await confirm({
                          title: "Sortear os grupos novamente?",
                          message:
                            "Os resultados desta fase serão descartados e os times serão redistribuídos aleatoriamente entre os grupos.",
                          confirmLabel: "Sortear grupos",
                          tone: "gold",
                        });
                        if (!ok) return;
                      }
                      redrawGroups(championship.id, currentPhase.id);
                      toast.success("🎲 Grupos sorteados! Os confrontos da fase foram atualizados.");
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#d4af37]/55 bg-[#231d11] px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-[#e5bf52] transition-colors hover:bg-[#d4af37]/20"
                  >
                    <Dices className="h-3.5 w-3.5" /> Sortear grupos
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await confirm({
                      title: "Resetar todos os resultados desta fase?",
                      message:
                        "Placar, evolução dos jogadores e a forma acumulada NESTA fase voltam ao estado anterior.",
                      confirmLabel: "Resetar fase",
                    });
                    if (ok) resetPhase(championship.id, currentPhase.id);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#121620] px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-rose-500/50 hover:text-rose-300"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Resetar fase
                </button>
              </div>
            </div>

            <RoundSimulator
              phase={currentPhase}
              onSimulate={(ids) => {
                const careerTable = career[championship.game ?? "lol"];
                const batch: Array<{
                  matchId: string;
                  winnerId: string;
                  score: { a: number; b: number };
                }> = [];
                for (const m of currentPhase.matches) {
                  if (!ids.includes(m.id) || !m.teamAId || !m.teamBId || m.winnerId) continue;
                  // Simulação usa momentum + rating ELO: nível real conta.
                  const r = simulateForMatch(championship, m, careerTable);
                  const winnerId = r.a > r.b ? m.teamAId : m.teamBId;
                  batch.push({ matchId: m.id, winnerId, score: r });
                }
                if (batch.length > 0) {
                  batchSetMatchResults(championship.id, currentPhase.id, batch);
                }
              }}
            />

            {isDemaciaCupChampName(championship.name) &&
            !championship.phases.some((p) => p.matches.some((m) => Boolean(m.winnerId))) ? (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-400/50 bg-blue-950/30 px-4 py-3">
                <div className="space-y-1">
                  <div className="font-display text-base font-bold uppercase tracking-wider text-blue-300">
                    🛡️ Demacia Cup · Piores dos Splits (Vagas pelo Hall da Fama)
                  </div>
                  <p className="text-[11px] font-mono text-blue-200/80">
                    Identifica e puxa automaticamente os piores times do split de cada liga local, da melhor região do Hall da Fama até a pior:{" "}
                    {getDemaciaCupRegionQuotas(career)
                      .map((q) => `#${q.rank} ${q.region}: ${q.quota}`)
                      .join(" · ")}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const res = seedDemaciaCupFromWorstTeams(championship.id);
                    if (res.count > 0) {
                      toast.success(
                        `🛡️ Demacia Cup atualizada com os ${res.count} piores times dos splits (${res.summary})!`,
                      );
                    } else {
                      toast.error("Nenhuma liga local encontrada para puxar os piores times.");
                    }
                  }}
                  className="rounded-lg border border-blue-400 bg-blue-500/20 px-4 py-1.5 font-display text-xs font-bold uppercase tracking-wider text-blue-200 transition-colors hover:bg-blue-500/35"
                >
                  {championship.teams.length > 0
                    ? "Atualizar Piores dos Splits (Auto)"
                    : "Puxar Piores dos Splits (Auto)"}
                </button>
              </div>
            ) : null}

            {isIntercontinentalChampName(championship.name) &&
            !championship.phases.some((p) => p.matches.some((m) => Boolean(m.winnerId))) ? (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/50 bg-amber-950/25 px-4 py-3">
                <div>
                  <div className="font-display text-base font-bold uppercase tracking-wider text-amber-300">
                    🏆 Copa Intercontinental · Playoffs Continentais (Américas · Ásia · Europa) → Mundial 6 Times
                  </div>
                  <p className="text-[11px] font-mono text-amber-200/80">
                    Aba 1: Playoffs das Américas (Top 2 CBLOL + Top 2 LCS → 2 vagas) · Aba 2: Playoffs da Ásia (LCK/LPL/LCP → 2 vagas) · Aba 3: Playoffs da Europa (Top 4 LEC → 2 vagas) · Aba 4: Mundial de 6 Times (Quartas → Semis com Top 2 Campeões Continentais → Final MD5)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const count = seedIntercontinentalFromChampions(championship.id);
                    if (count > 0) {
                      toast.success(`🏆 ${count} equipes puxadas para os 3 Playoffs Continentais (Américas, Ásia e Europa)!`);
                    } else {
                      toast.error("Nenhuma liga local encontrada para puxar os times.");
                    }
                  }}
                  className="rounded-lg border border-amber-400 bg-amber-500/20 px-4 py-1.5 font-display text-xs font-bold uppercase tracking-wider text-amber-200 transition-colors hover:bg-amber-500/35"
                >
                  Puxar 12 Times (Playoffs Continentais)
                </button>
              </div>
            ) : null}

            {isCopaGlobalChampName(championship.name) &&
            !championship.phases.some((p) => p.matches.some((m) => Boolean(m.winnerId))) ? (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cyan-400/50 bg-cyan-950/25 px-4 py-3">
                <div className="font-display text-base font-bold uppercase tracking-wider text-cyan-300">
                  🌍 Top 32 · Ranking Global (#17–#32 → #9–#16 → Top 8)
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const count = seedCopaGlobalFromRanking(championship.id);
                    if (count > 0) {
                      toast.success(`🌍 Top ${count} classificados pelo Ranking Global!`);
                    }
                  }}
                  className="rounded-lg border border-cyan-400 bg-cyan-500/20 px-4 py-1.5 font-display text-xs font-bold uppercase tracking-wider text-cyan-200 transition-colors hover:bg-cyan-500/35"
                >
                  Puxar Top 32
                </button>
              </div>
            ) : null}

            {/* Times pré-classificados esperando no Stage 2 / Stage 3 antes da fase começar */}
            {currentPhase.kind === "swiss" &&
            currentPhase.matches.length === 0 &&
            (currentPhase.directTeamIds?.length ?? 0) > 0 ? (
              <div className="mb-4 rounded-xl border border-gold/35 bg-black/40 p-4 space-y-3">
                <div className="font-display text-sm font-bold uppercase tracking-wider text-gold">
                  ⏳ Pré-classificados ({currentPhase.directTeamIds!.length})
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {currentPhase.directTeamIds!.map((tid, idx) => {
                    const tm = poolTeams.find((x) => x.id === tid);
                    if (!tm) return null;
                    return (
                      <div
                        key={tid}
                        className="flex items-center gap-2 rounded-lg border border-border/60 bg-card/60 px-2.5 py-2"
                      >
                        <TeamLogo team={tm} size={26} />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold text-bone">{tm.name}</div>
                          <div className="font-mono text-[10px] text-gold">
                            Seed #{idx + 1} · {tm.region || "INTL"}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {currentPhase.internationalPlayIn && !currentPhase.skipped ? (
              <div className="mb-4">
                <PlayInClassification
                  phase={currentPhase}
                  teams={poolTeams}
                  targetName={divPhases[currentPhaseIndex + 1]?.name ?? "evento principal"}
                />
              </div>
            ) : null}

            {currentPhase.kind === "groups" && currentPhase.groups
              ? (currentPhase.config as GroupsConfig).format === "gsl"
                ? currentPhase.groups.map((g) => {
                    const groupMatches = currentPhase.matches.filter((m) => m.groupId === g.id);
                    const r1 = groupMatches.filter((m) => (m.round ?? 0) === 0);
                    const wm = groupMatches.find(
                      (m) => (m.round ?? 0) === 1 && m.bracketSide === "upper",
                    );
                    const lm = groupMatches.find(
                      (m) => (m.round ?? 0) === 1 && m.bracketSide === "lower",
                    );
                    const dm = groupMatches.find((m) => (m.round ?? 0) === 2);
                    return (
                      <div
                        key={g.id}
                        className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#0e1118] shadow-[0_14px_38px_-14px_rgba(0,0,0,0.85)]"
                      >
                        <div className="flex items-center justify-between border-b border-white/10 bg-gradient-to-r from-[#8f1d24] via-[#7c1920] to-[#561116] px-4 py-2.5 text-white">
                          <h3 className="font-display text-base font-extrabold uppercase tracking-[0.14em] sm:text-lg">
                            {g.name}
                          </h3>
                          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-white/75">
                            Formato GSL · Eliminação Dupla
                          </span>
                        </div>
                        <div className="grid grid-cols-1 gap-4 p-4 md:grid-cols-3">
                          <div className="space-y-2">
                            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#e5bf52]">
                              Rodada 1
                            </div>
                            {r1.map((m) => (
                              <MatchCard
                                key={m.id}
                                championshipId={championship.id}
                                teams={poolTeams}
                                allTeams={matchLookupTeams}
                                phaseId={currentPhase.id}
                                match={m}
                                compact
                                variant="broadcast"
                              />
                            ))}
                          </div>
                          <div className="space-y-2">
                            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#e5bf52]">
                              Rodada 2
                            </div>
                            {wm ? (
                              <MatchCard
                                key={wm.id}
                                championshipId={championship.id}
                                teams={poolTeams}
                                allTeams={matchLookupTeams}
                                phaseId={currentPhase.id}
                                match={wm}
                                compact
                                variant="broadcast"
                              />
                            ) : null}
                          </div>
                          <div className="space-y-2">
                            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-rose-400">
                              Chave dos Perdedores
                            </div>
                            {lm ? (
                              <MatchCard
                                key={lm.id}
                                championshipId={championship.id}
                                teams={poolTeams}
                                allTeams={matchLookupTeams}
                                phaseId={currentPhase.id}
                                match={lm}
                                compact
                                variant="broadcast"
                              />
                            ) : null}
                            {dm ? (
                              <MatchCard
                                key={dm.id}
                                championshipId={championship.id}
                                teams={poolTeams}
                                allTeams={matchLookupTeams}
                                phaseId={currentPhase.id}
                                match={dm}
                                compact
                                variant="broadcast"
                              />
                            ) : null}
                          </div>
                        </div>
                      </div>
                    );
                  })
                : (() => {
                    const renderFilteredMatches = (
                      filterKey: string,
                      allMatches: typeof currentPhase.matches,
                      label: string,
                      wideGrid = false,
                    ) => {
                      const rounds = Array.from(
                        new Set(allMatches.map((m) => m.round ?? 0)),
                      ).sort((a, b) => a - b);
                      const firstPendingRound =
                        rounds.find((r) =>
                          allMatches.some((m) => (m.round ?? 0) === r && !m.winnerId),
                        ) ?? rounds[rounds.length - 1] ?? 0;
                      const selectedRound =
                        groupRoundByKey[filterKey] !== undefined
                          ? groupRoundByKey[filterKey]
                          : rounds.length > 1
                            ? firstPendingRound
                            : "all";
                      const visibleMatches =
                        selectedRound === "all"
                          ? allMatches
                          : allMatches.filter((m) => (m.round ?? 0) === selectedRound);

                      return (
                        <div
                          className={
                            wideGrid
                              ? "w-full"
                              : "flex w-full flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-[#0e1118] p-3 shadow-[0_14px_38px_-14px_rgba(0,0,0,0.85)] lg:w-[325px] xl:w-[345px]"
                          }
                        >
                          <div className="mb-2.5 space-y-2 border-b border-white/[0.06] pb-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-slate-300">
                                {label} ({visibleMatches.length}/{allMatches.length})
                              </span>
                            </div>
                            {rounds.length > 1 ? (
                              <div className="flex flex-wrap gap-1">
                                {rounds.map((r, idx) => {
                                  const hasOpen = allMatches.some(
                                    (m) => (m.round ?? 0) === r && !m.winnerId,
                                  );
                                  const active = selectedRound === r;
                                  return (
                                    <button
                                      key={r}
                                      type="button"
                                      onClick={() =>
                                        setGroupRoundByKey((prev) => ({ ...prev, [filterKey]: r }))
                                      }
                                      className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold transition-colors ${
                                        active
                                          ? "bg-[#d4af37] text-[#0b0e14] shadow-[0_0_10px_rgba(212,175,55,0.28)]"
                                          : hasOpen
                                            ? "border border-[#d4af37]/30 bg-[#171a24] text-[#e5bf52] hover:border-[#d4af37]/70"
                                            : "border border-white/[0.05] bg-[#131722] text-slate-400 hover:border-white/15 hover:text-slate-200"
                                      }`}
                                    >
                                      R{idx + 1}
                                    </button>
                                  );
                                })}
                                <button
                                  type="button"
                                  onClick={() =>
                                    setGroupRoundByKey((prev) => ({ ...prev, [filterKey]: "all" }))
                                  }
                                  className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold transition-colors ${
                                    selectedRound === "all"
                                      ? "bg-[#d4af37] text-[#0b0e14]"
                                      : "border border-white/[0.06] bg-[#131722] text-slate-400 hover:border-white/15 hover:text-slate-200"
                                  }`}
                                >
                                  Todas
                                </button>
                              </div>
                            ) : null}
                          </div>
                          <div
                            className={
                              wideGrid
                                ? "grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3"
                                : "grid max-h-[560px] grid-cols-1 gap-2.5 overflow-y-auto pr-1"
                            }
                          >
                            {visibleMatches.map((m) => (
                              <MatchCard
                                key={m.id}
                                championshipId={championship.id}
                                teams={poolTeams}
                                allTeams={matchLookupTeams}
                                phaseId={currentPhase.id}
                                match={m}
                                variant="broadcast"
                              />
                            ))}
                          </div>
                        </div>
                      );
                    };

                    const crossMatches = currentPhase.matches.filter(
                      (m) => m.groupId === "cross-conference",
                    );

                    return (
                      <div className="space-y-6">
                        {currentPhase.groups.map((g) => {
                          const gMatches = currentPhase.matches.filter((m) => m.groupId === g.id);
                          return (
                            <div
                              key={g.id}
                              className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[1fr_auto]"
                            >
                              <StandingsTable
                                teams={matchLookupTeams}
                                phase={currentPhase}
                                group={g}
                                qualifySlots={
                                  currentPhase.config?.kind === "groups"
                                    ? currentPhase.config.qualifiersPerGroup
                                    : 0
                                }
                                classification={playInClassification}
                                relegateTeamIds={relegateTeamIds}
                                last5={last5}
                              />
                              {renderFilteredMatches(`${currentPhase.id}:${g.id}`, gMatches, "Partidas")}
                            </div>
                          );
                        })}

                        {crossMatches.length > 0 ? (
                          <div className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#0e1118] shadow-[0_14px_38px_-14px_rgba(0,0,0,0.85)]">
                            <div className="flex items-center justify-between border-b border-white/10 bg-gradient-to-r from-[#241d11] via-[#1b1610] to-[#121620] px-4 py-2.5">
                              <div className="flex items-center gap-2">
                                <span className="h-2 w-2 rounded-full bg-[#e5bf52]" />
                                <h3 className="font-display text-sm font-extrabold uppercase tracking-[0.14em] text-[#e5bf52]">
                                  Confrontos Inter-Conferência (Norte × Sul)
                                </h3>
                              </div>
                              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">
                                Formato NFL · Cruzamento
                              </span>
                            </div>
                            <div className="p-3.5">
                              {renderFilteredMatches(
                                `${currentPhase.id}:cross-conference`,
                                crossMatches,
                                "Inter-Conferência",
                                true,
                              )}
                            </div>
                          </div>
                        ) : null}
                      </div>
                    );
                  })()
              : null}

            {currentPhase.internationalPlayIn ? (
              <div className="mb-4 flex items-start gap-2 border border-gold/40 bg-gold/5 px-3 py-2">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-gold" />
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  <span className="font-display uppercase tracking-wider text-gold">
                    Play-in internacional
                  </span>
                  {currentPhase.skipped
                    ? " — nenhum time entrou na disputa. Fase dispensada: todos seguem direto para o evento principal."
                    : ` — disputam o play-in: nas regiões fora do top 2 do ranking do Hall da Fama, o pior seed de cada região (região com 1 vaga vai direto pro play-in). As 2 melhores regiões (${(intlPlan?.playInExemptRegions ?? []).join(", ") || "—"}) são isentas: todos os times delas vão direto. As vagas em disputa completam o evento principal (${intlPlan?.mainTargetSlots ?? 0} vagas no total, soma das vagas do Hall da Fama por região). Não vale pontos, ELO nem histórico no Hall da Fama.`}
                </p>
              </div>
            ) : null}

            {currentPhase.internationalPlayIn &&
            currentPhase.groups &&
            currentPhase.groups.length > 1 &&
            currentPhase.groups.every((g) => g.teamIds.length <= 2) ? (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border border-amber-500/50 bg-amber-500/10 p-3">
                <div className="flex items-start gap-2">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  <p className="text-xs leading-relaxed text-amber-200">
                    <span className="font-display font-semibold uppercase tracking-wider text-amber-300">
                      Formato antigo com poucos jogos detectado:
                    </span>{" "}
                    os times foram divididos em grupos de 2 times (apenas 1 confronto cada). Clique para colocar todos os times em Grupo Único onde todos se enfrentam!
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await confirm({
                      title: "Reorganizar para Grupo Único?",
                      message:
                        "Todos os times se enfrentarão em turno único (confrontos todos contra todos). Os confrontos desta fase serão refeitos.",
                      confirmLabel: "Reorganizar agora",
                      tone: "gold",
                    });
                    if (ok) seedPhaseTeams(championship.id, currentPhase.id);
                  }}
                  className="shrink-0 rounded border border-amber-500/40 bg-amber-500/20 px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-amber-300 transition-colors hover:bg-amber-500/30"
                >
                  Colocar todos contra todos
                </button>
              </div>
            ) : null}

            {previousPhase?.internationalPlayIn && reservedSlots === 0 && !currentPhase.skipped && hasRealTargetResult ? (
              <div className="mb-4 flex items-start gap-2 border border-blood/50 bg-blood/5 px-3 py-2">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-blood" />
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  <span className="font-display uppercase tracking-wider text-blood">
                    Sem vagas reservadas
                  </span>
                  {" — esta fase já possui resultados jogados e foi montada sem as vagas do play-in. Volte à fase do play-in e clique em "}
                  <span className="font-display uppercase tracking-wider text-gold">
                    Reorganizar play-in
                  </span>
                  {" para recalcular o formato (isso apaga os resultados do play-in)."}
                </p>
              </div>
            ) : null}

            {reservedSlots > 0 ? (
              <div className="mb-4 flex items-start gap-2 border border-gold/40 bg-gold/5 px-3 py-2">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-gold" />
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  <span className="font-display uppercase tracking-wider text-gold">
                    Vaga do play-in
                  </span>{" "}
                  — {reservedSlots} vaga(s) deste evento estão reservadas para o classificado do
                  play-in. Os diretos já jogam em paralelo; o classificado entra na vaga assim que o
                  play-in terminar.
                </p>
              </div>
            ) : null}

            {currentPhase.kind === "bracket" && currentPhase.skipped ? (
              <div className="border border-dashed border-border bg-black/20 p-8 text-center text-[11px] uppercase tracking-widest text-muted-foreground">
                Fase dispensada — nenhum time inscrito.
              </div>
            ) : null}

            {currentPhase.kind === "bracket" && !currentPhase.skipped ? (
              <BracketView
                championshipId={championship.id}
                teams={poolTeams}
                allTeams={matchLookupTeams}
                phase={currentPhase}
              />
            ) : null}

            {currentPhase.kind === "swiss" ? (
              <SwissStageView
                championship={championship}
                phase={currentPhase}
                teams={poolTeams}
                renderMatch={(matchId) => {
                  const m = currentPhase.matches.find((x) => x.id === matchId);
                  if (!m) return null;
                  return (
                    <MatchCard
                      championshipId={championship.id}
                      teams={poolTeams}
                      allTeams={matchLookupTeams}
                      phaseId={currentPhase.id}
                      match={m}
                      variant="broadcast"
                    />
                  );
                }}
              />
            ) : null}
          </div>
        ) : null}

        {/* Prêmios da Temporada: MVP do Split & Seleção All-Pro */}
        {seasonAwards.hasMatches && seasonAwards.splitMvp ? (
          <section className="mt-10 border-t-2 border-gold/25 pt-8">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <Sparkles className="h-5 w-5 text-gold" />
                <div>
                  <h2 className="font-display text-2xl uppercase tracking-widest text-gold">
                    {seasonAwards.isCompleted
                      ? "Prêmios Oficiais da Temporada (All-Pro & MVP)"
                      : "Corrida pelo MVP & Seleção do Campeonato (Parcial)"}
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Eleição automática baseada em MVPs de série, vitórias da equipe, playoffs e
                    desempenho individual. Clique em qualquer time para abrir o perfil completo.
                  </p>
                </div>
              </div>
              <span
                className={`border px-3 py-1 font-display text-xs uppercase tracking-widest ${
                  seasonAwards.isCompleted
                    ? "border-gold bg-gold/20 text-gold"
                    : "border-border bg-black/40 text-muted-foreground"
                }`}
              >
                {seasonAwards.isCompleted ? "🏆 Premiação Finalizada" : "Em Disputa"}
              </span>
            </div>

            {/* Card Principal do MVP do Split */}
            <div className="mb-4 flex flex-wrap items-center justify-between gap-4 border-2 border-gold bg-[radial-gradient(ellipse_at_left,rgba(212,175,55,0.18),transparent_70%)] bg-card p-5 shadow-[4px_4px_0_0_var(--gold)]">
              <div className="flex items-center gap-4">
                <div className="flex h-14 w-14 shrink-0 flex-col items-center justify-center border-2 border-gold bg-gold font-display text-ink">
                  <Trophy className="h-6 w-6" />
                  <span className="text-[9px] font-bold uppercase tracking-widest">MVP</span>
                </div>
                <PlayerAvatar
                  ign={seasonAwards.splitMvp.ign}
                  role={seasonAwards.splitMvp.role}
                  size="lg"
                  highlight
                />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="bg-gold px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest text-ink">
                      {seasonAwards.splitMvp.role.toUpperCase()}
                    </span>
                    <CountryFlag code={seasonAwards.splitMvp.country} size="md" />
                    <span className="font-display text-2xl uppercase tracking-wider text-bone sm:text-3xl">
                      {seasonAwards.splitMvp.ign}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const found = matchLookupTeams.find(
                          (t) => t.id === seasonAwards.splitMvp?.teamId,
                        );
                        if (found) setSelectedTeamProfile(found);
                      }}
                      className="border border-gold/50 bg-black/50 px-2.5 py-0.5 font-display text-xs uppercase tracking-wider text-gold hover:bg-gold hover:text-ink"
                    >
                      {seasonAwards.splitMvp.teamName} ({seasonAwards.splitMvp.teamTag})
                    </button>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {seasonAwards.splitMvp.real ? `${seasonAwards.splitMvp.real} · ` : ""}
                    Overall <strong className="text-gold">{seasonAwards.splitMvp.overall}</strong> ·{" "}
                    <strong className="text-bone">{seasonAwards.splitMvp.mvpCount}×</strong> MVP de
                    Série · <strong className="text-bone">{seasonAwards.splitMvp.teamWins}</strong>{" "}
                    vitórias na competição
                  </p>
                </div>
              </div>
              <div className="text-right">
                <div className="text-[10px] font-bold uppercase tracking-widest text-gold">
                  Pontuação All-Pro
                </div>
                <div className="font-display text-3xl text-gold">
                  {seasonAwards.splitMvp.score}
                </div>
              </div>
            </div>

            {/* Seleção do Campeonato (5 Rotas: TOP, JG, MID, ADC, SUP) */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {(["top", "jungle", "mid", "adc", "support"] as const).map((role) => {
                const w = seasonAwards.allPro[role];
                const roleLabel =
                  role === "top"
                    ? "TOP LANER"
                    : role === "jungle"
                      ? "JUNGLER"
                      : role === "mid"
                        ? "MID LANER"
                        : role === "adc"
                          ? "BOT / ADC"
                          : "SUPPORT";
                return (
                  <div
                    key={role}
                    className="flex flex-col justify-between border-2 border-ink bg-card p-3.5 shadow-[3px_3px_0_0_var(--gold)]"
                  >
                    <div>
                      <div className="flex items-center justify-between border-b border-border/60 pb-1.5">
                        <span className="font-display text-[11px] font-bold uppercase tracking-widest text-gold">
                          {roleLabel}
                        </span>
                        {w ? (
                          <span className="font-display text-sm font-bold text-gold">
                            {w.overall} OVR
                          </span>
                        ) : null}
                      </div>
                      {w ? (
                        <div className="mt-2.5 flex items-center gap-2.5">
                          <PlayerAvatar ign={w.ign} role={role} size="md" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <CountryFlag code={w.country} size="sm" />
                              <span className="truncate font-display text-xl uppercase tracking-wide text-bone">
                                {w.ign}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                const found = matchLookupTeams.find((t) => t.id === w.teamId);
                                if (found) setSelectedTeamProfile(found);
                              }}
                              className="mt-0.5 truncate text-left text-xs font-semibold text-gold hover:underline"
                            >
                              {w.teamName}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="mt-2 text-xs text-muted-foreground">A definir</div>
                      )}
                    </div>
                    {w ? (
                      <div className="mt-3 flex items-center justify-between border-t border-border/40 pt-2 text-[10px] uppercase tracking-wider text-muted-foreground">
                        <span>{w.mvpCount} MVPs</span>
                        <span>{w.teamWins} Vitórias</span>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </section>
        ) : null}

        {/* Histórico da série (A ou B, separados) + ranking de maiores campeões */}
        {leagueHistory.length > 0 ? (
          <section className="mt-10 border-t-2 border-gold/20 pt-8">
            <div className="mb-5 flex flex-wrap items-center gap-3">
              <BookOpen className="h-5 w-5 text-gold" />
              <h2 className="font-display text-2xl uppercase tracking-widest text-gold">
                Histórico{hasSecondDivision ? ` — Série ${divisionLabel}` : " da Liga"}
              </h2>
              <span className="font-display text-xs uppercase tracking-widest text-muted-foreground">
                {leagueHistory.length} título(s) registrado(s)
              </span>
            </div>
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_20rem]">
              <div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {(showAllLeagueHistory ? leagueHistory : leagueHistory.slice(0, 6)).map((entry, i) => (
                    <div
                      key={entry.id}
                      className="flex items-center gap-3 border-2 border-ink bg-card p-3 shadow-[3px_3px_0_0_var(--gold)]"
                    >
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center font-display text-2xl font-bold text-gold/60">
                        #{i + 1}
                      </div>
                      {entry.teamLogo ? (
                        <img
                          src={entry.teamLogo}
                          alt=""
                          className="h-10 w-10 shrink-0 object-contain"
                        />
                      ) : (
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center bg-blood font-display text-sm font-bold text-bone">
                          {entry.teamTag.slice(0, 3)}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <Trophy className="h-3 w-3 shrink-0 text-gold" />
                          <span className="truncate font-display text-base uppercase tracking-wide text-bone">
                            {entry.teamName}
                          </span>
                          {isIntl ? (() => {
                            const flagCode = resolveTeamFlag(entry.teamName, teamFlagLookup);
                            return flagCode ? <CountryFlag code={flagCode} size="sm" /> : null;
                          })() : null}
                        </div>
                        <div className="text-xs uppercase tracking-widest text-muted-foreground">
                          {entry.splitLabel}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
                {leagueHistory.length > 6 && (
                  <button
                    type="button"
                    onClick={() => setShowAllLeagueHistory((prev) => !prev)}
                    className="mt-3 flex w-full items-center justify-center gap-2 border border-gold/40 bg-gold/5 py-2 text-xs font-semibold uppercase tracking-wider text-gold transition-colors hover:bg-gold/15"
                  >
                    {showAllLeagueHistory ? (
                      <>
                        <ChevronUp className="h-4 w-4" /> Mostrar menos
                      </>
                    ) : (
                      <>
                        <ChevronDown className="h-4 w-4" /> Ver histórico completo (+{leagueHistory.length - 6} títulos)
                      </>
                    )}
                  </button>
                )}
              </div>

              {/* Mini ranking — maiores campeões da história da liga */}
              <aside className="h-fit border-2 border-ink bg-card p-4 shadow-[3px_3px_0_0_var(--gold)]">
                <div className="mb-3 flex items-center gap-2">
                  <Medal className="h-4 w-4 text-gold" />
                  <h3 className="font-display text-sm uppercase tracking-widest text-gold">
                    Maiores Campeões
                  </h3>
                </div>
                {dynasty ? (
                  <div className="mb-3 border border-gold/50 bg-gold/10 px-3 py-2">
                    <div className="flex items-center gap-1.5">
                      <Trophy className="h-3.5 w-3.5 text-gold" />
                      <span className="font-display text-xs uppercase tracking-widest text-gold">
                        👑 Dinastia
                      </span>
                    </div>
                    <div className="mt-1 truncate text-xs text-muted-foreground">
                      <span className="font-semibold text-bone">{dynasty.teamName}</span> domina a
                      história: {dynasty.label}
                    </div>
                  </div>
                ) : null}
                {topChampionFlags.length > 0 ? (
                  <div className="mb-3 rounded border border-white/10 bg-black/30 px-2.5 py-2">
                    <div className="mb-1.5 font-mono text-[9px] font-bold uppercase tracking-widest text-muted-foreground">
                      Top Bandeiras Campeãs
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {topChampionFlags.map((f, idx) => (
                        <div
                          key={f.code}
                          className={`inline-flex items-center gap-1.5 rounded border px-2 py-1 ${
                            idx === 0
                              ? "border-gold/50 bg-gold/10 text-gold"
                              : "border-white/10 bg-white/[0.03] text-bone"
                          }`}
                        >
                          <CountryFlag code={f.code} size="md" />
                          <span className="font-display text-xs font-bold uppercase tracking-wider">
                            {f.shortLabel}
                          </span>
                          <span className="font-mono text-[10px] font-bold opacity-85">
                            {f.titles}×
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
                <ol className="space-y-1.5">
                  {championsRanking.slice(0, 10).map((row, i) => (
                    <li
                      key={row.key}
                      className={`flex items-center gap-2.5 px-2 py-1.5 ${
                        i === 0 ? "bg-gold/10" : ""
                      }`}
                    >
                      <span
                        className={`w-5 shrink-0 text-center font-display text-sm font-bold ${
                          i === 0 ? "text-gold" : "text-muted-foreground"
                        }`}
                      >
                        {i + 1}
                      </span>
                      {row.teamLogo ? (
                        <img
                          src={row.teamLogo}
                          alt=""
                          className="h-6 w-6 shrink-0 object-contain"
                        />
                      ) : (
                        <div className="flex h-6 w-6 shrink-0 items-center justify-center bg-blood font-display text-[10px] font-bold text-bone">
                          {row.teamTag.slice(0, 3)}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate font-display text-sm uppercase tracking-wide text-bone">
                            {row.teamName}
                          </span>
                          {isIntl ? (() => {
                            const flagCode = resolveTeamFlag(row.teamName, teamFlagLookup);
                            return flagCode ? <CountryFlag code={flagCode} size="xs" /> : null;
                          })() : null}
                          {row.streak >= 2 ? (
                            <span
                              title={`${row.streak} títulos seguidos`}
                              className="shrink-0 border border-gold/60 px-1 font-mono text-[9px] font-bold text-gold"
                            >
                              {row.streak}× seguidos
                            </span>
                          ) : null}
                        </div>
                        <div className="truncate text-[10px] uppercase tracking-widest text-muted-foreground">
                          {row.titles} título(s) · último {row.lastSplit}
                        </div>
                      </div>
                    </li>
                  ))}
                </ol>
                {championsRanking.length === 0 ? (
                  <div className="text-xs text-muted-foreground">Nenhum título registrado.</div>
                ) : null}
              </aside>
            </div>
          </section>
        ) : null}

        {/* Rivalidades, Paternidades ("É Pai") & Místicas (destaque em internacionais, discreto em ligas locais) */}
        <RivalriesPanel
          championship={championship}
          allChampionships={championships}
          poolTeams={poolTeams}
          careerTable={career[championship.game ?? "lol"]}
          isInternational={isIntl}
        />

        {/* Painel de momentum (recolhido por padrão) */}
        <MomentumPanel championship={championship} division={activeDivision} teams={poolTeams} />

        {/* Promoção & Rebaixamento entre as séries */}
        <PromotionSection championship={championship} />
      </main>

      {/* Transmissão Ao Vivo da Grande Final */}
      {liveFinalOpen && readyGrandFinal ? (
        <LiveFinalModal
          championship={championship}
          match={readyGrandFinal.match}
          teamA={readyGrandFinal.teamA}
          teamB={readyGrandFinal.teamB}
          career={career[championship.game ?? "lol"]}
          onFinish={(winnerId, score) => {
            setMatchResult(
              championship.id,
              readyGrandFinal.phaseId,
              readyGrandFinal.match.id,
              winnerId,
              score,
            );
          }}
          onClose={() => setLiveFinalOpen(false)}
        />
      ) : null}

      {/* Modal de Celebração de Campeão & Pôster */}
      {showCelebration && champion ? (
        <ChampionCelebrationModal
          champion={champion}
          runnerUp={runnerUp}
          championship={championship}
          division={activeDivision}
          mvp={finalMvp}
          onSaveHistory={(label) => {
            saveChampionToHistory(
              championship.id,
              {
                teamName: champion.name,
                teamTag: champion.tag,
                teamLogo: champion.logo,
                splitLabel: label,
              },
              activeDivision,
            );
            toast.success("Título salvo com sucesso no Hall da Fama!");
          }}
          onGoToOffseason={
            !isIntl
              ? () => {
                  setShowCelebration(false);
                  setOffseasonOpen(true);
                }
              : undefined
          }
          onOpenPressConference={
            runnerUp && finalDecisiveMatch
              ? () => {
                  setShowCelebration(false);
                  setPressConferenceOpen(true);
                }
              : undefined
          }
          onClose={() => setShowCelebration(false)}
        />
      ) : null}

      {/* Coletiva de Imprensa Pós-Título / Pós-Vice */}
      {pressConferenceOpen && champion && runnerUp && finalDecisiveMatch ? (
        <PressConferenceModal
          championship={championship}
          match={finalDecisiveMatch}
          winnerTeam={champion}
          loserTeam={runnerUp}
          isGrandFinal
          initialTab="winner"
          career={career[championship.game ?? "lol"]}
          onClose={() => setPressConferenceOpen(false)}
        />
      ) : null}

      {/* Visor de Elencos, Orçamentos e Janela de Transferências */}
      {offseasonOpen ? (
        <OffseasonMarketDialog
          championship={championship}
          onClose={() => setOffseasonOpen(false)}
        />
      ) : null}

      {/* Modal de Conferências & Equipes Parceiras */}
      {showConferencesModal ? (
        <CblolConferencesModal
          championship={championship}
          onClose={() => setShowConferencesModal(false)}
        />
      ) : null}

      {/* Modal Oculto do Tier 2 BR (todos os times BR fora do CBLOL · sem título oficial) */}
      {showBrTier2Modal ? (
        <BrTier2Modal
          championship={championship}
          onClose={() => setShowBrTier2Modal(false)}
          onSelectTeam={(t) => {
            setShowBrTier2Modal(false);
            setSelectedTeamProfile(t);
          }}
        />
      ) : null}

      {/* Perfil do Time */}
      {selectedTeamProfile ? (
        <TeamProfileDrawer
          team={selectedTeamProfile}
          championship={championship}
          career={career}
          game={championship.game ?? "lol"}
          allChampionships={championships}
          onClose={() => setSelectedTeamProfile(null)}
        />
      ) : null}

      {/* Painel lateral da Janela de Transferências (substitui o chat de mídia ao vivo) */}
      <TransferWindowFeed championship={championship} isInternational={isIntl} />

      {/* Log lateral de Treinos / Scrims (só aparece quando o usuário abrir) */}
      <ScrimLogDrawer
        open={scrimLogOpen}
        onClose={() => setScrimLogOpen(false)}
        championship={championship}
        career={career}
        division={activeDivision}
        isInternational={isIntl}
        poolTeams={poolTeams}
        poolPhases={poolPhases}
        currentPhaseName={currentPhase?.name}
        onRunScrimBlock={(label) => runScrimBlock(championship.id, activeDivision, label)}
        onInviteScrim={(inviterId, inviteeId, label) =>
          inviteScrim(championship.id, activeDivision, inviterId, inviteeId, label)
        }
        onToggleAutoScrims={(enabled) => toggleAutoScrims(championship.id, enabled)}
        onClearLog={() => clearScrimLog(championship.id)}
      />
    </div>
  );
}
function RoundSimulator({
  phase,
  onSimulate,
}: {
  phase: Phase;
  onSimulate: (ids: string[]) => void;
}) {
  const rounds =
    phase.kind === "groups" && (phase.config as GroupsConfig).format !== "gsl"
      ? groupMatchRounds(phase)
      : new Map(phase.matches.map((m) => [m.id, m.round ?? 0]));
  const list = Array.from(new Set(rounds.values())).sort((a, b) => a - b);
  const playable = (r: number) =>
    phase.matches.filter((m) => rounds.get(m.id) === r && m.teamAId && m.teamBId && !m.winnerId);
  const next = list.find((r) => playable(r).length > 0);
  const allOpen = phase.matches.filter((m) => m.teamAId && m.teamBId && !m.winnerId);
  if (list.length === 0) return null;
  const btn =
    "inline-flex items-center gap-1 rounded-md border px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.12em] transition-all disabled:cursor-not-allowed disabled:opacity-30";
  return (
    <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#0e1118]/95 px-3.5 py-2.5 shadow-[0_10px_28px_-14px_rgba(0,0,0,0.85)]">
      <span className="mr-1.5 inline-flex items-center gap-1 font-mono text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#e5bf52]">
        <Zap className="h-3.5 w-3.5 fill-[#e5bf52]" /> Simular
      </span>
      <button
        type="button"
        disabled={next === undefined}
        onClick={() => next !== undefined && onSimulate(playable(next).map((m) => m.id))}
        className={`${btn} border-[#e5bf52] bg-[#d4af37] text-[#0b0e14] shadow-[0_0_14px_rgba(212,175,55,0.22)] hover:bg-[#e5bf52]`}
      >
        Próxima rodada{next !== undefined ? ` (R${next + 1})` : ""}
      </button>
      {list.map((r) => (
        <button
          key={r}
          type="button"
          disabled={playable(r).length === 0}
          onClick={() => onSimulate(playable(r).map((m) => m.id))}
          className={`${btn} border-white/[0.08] bg-[#151924] text-slate-300 hover:border-[#d4af37]/50 hover:text-[#e5bf52]`}
        >
          Rodada {r + 1}
        </button>
      ))}
      <button
        type="button"
        disabled={allOpen.length === 0}
        onClick={() => onSimulate(allOpen.map((m) => m.id))}
        className={`${btn} border-white/15 bg-[#181d2a] text-slate-200 hover:border-rose-500/60 hover:bg-rose-600/20 hover:text-rose-200`}
      >
        Todo o Torneio
      </button>
    </div>
  );
}
