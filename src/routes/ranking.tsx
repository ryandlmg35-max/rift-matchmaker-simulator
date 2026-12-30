import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ArrowLeft, Crown, Globe, Medal, Trophy, RotateCcw, AlertTriangle, X, Check, Trash2, LineChart as ChartIcon, ChevronDown, ChevronUp, Swords } from "lucide-react";
import { useStore } from "@/lib/lol/store";
import { TeamLogo } from "@/components/lol/team-logo";
import type { Championship, Team } from "@/lib/lol/types";
import { canonicalTournamentName, computeRegionSlots, getOfficialRegionRanking, normalizeRegion } from "@/lib/lol/international";
import { RegionalPowerChart } from "@/components/lol/regional-power-chart";
import { TeamProfileDrawer } from "@/components/lol/team-profile-drawer";
import { Button } from "@/components/ui/button";
import { LolGoatsView } from "@/components/lol/lol-goats-view";
import { BallonDorRankingView } from "@/components/lol/ballon-dor-ranking-view";
import { detectLatestCompletedYear } from "@/lib/lol/ballon-dor";
import { computeHeadToHead } from "@/lib/lol/h2h";
import { computeGoldenRoads } from "@/lib/lol/golden-road";
import { OFFICIAL_REGION_LOGOS } from "@/lib/lol/official-logos";
import { CountryFlag } from "@/components/lol/country-flag";
import { buildTeamFlagLookup, resolveTeamFlag } from "@/lib/lol/team-flag";
import { isHallOfFameChampionshipVisible } from "@/lib/lol/home-championships";

type Search = { game?: "lol" | "cs2"; tab?: "hall" | "goats" | "ballon" };

export const Route = createFileRoute("/ranking")({
  head: () => ({ meta: [{"title": "Hall da Fama e Ranking — LOL Esports"}, {"name": "description", "content": "Consulte o prestígio de clubes, títulos e desempenho das regiões no simulador."}, {"property": "og:title", "content": "Hall da Fama e Ranking — LOL Esports"}, {"property": "og:description", "content": "Consulte o prestígio de clubes, títulos e desempenho das regiões no simulador."}, {"property": "og:type", "content": "website"}, {"name": "twitter:card", "content": "summary_large_image"}] }),
  component: RankingPage,
  validateSearch: (s: Record<string, unknown>): Search => ({
    game: s.game === "cs2" ? "cs2" : "lol",
    tab: s.tab === "goats" ? "goats" : s.tab === "ballon" ? "ballon" : "hall",
  }),
});

function RankingPage() {
  const { game = "lol", tab = "hall" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const activeTab = game === "lol" ? tab : "hall";
  const {
    career,
    championships,
    hydrated,
    resetCareer,
    openBallonDorGala,
    triggerBallonDorCeremony,
  } = useStore();

  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetScope, setResetScope] = useState<"game" | "all">("game");
  const [clearHistory, setClearHistory] = useState(true);
  const [resetSuccess, setResetSuccess] = useState(false);
  const [selectedProfileTeam, setSelectedProfileTeam] = useState<Team | null>(null);
  const [expandedPodium, setExpandedPodium] = useState<Record<string, boolean>>({});
  const [h2hKeyA, setH2hKeyA] = useState<string>("");
  const [h2hKeyB, setH2hKeyB] = useState<string>("");

  const togglePodiumExpand = (champName: string) => {
    setExpandedPodium((prev) => ({
      ...prev,
      [champName]: !prev[champName],
    }));
  };

  const handleConfirmReset = () => {
    resetCareer({
      game: resetScope === "all" ? "all" : game,
      clearChampionshipHistory: clearHistory,
    });
    setResetModalOpen(false);
    setResetSuccess(true);
    setTimeout(() => setResetSuccess(false), 5000);
  };

  // ---------- RANKING DE CARREIRA (permanente — nunca recalculado) ----------
  const table = career[game] ?? {};
  const isNationalTeamName = (name: string) => /^sele[cç][aã]o\b/i.test(name.trim());
  const careerTeams = Object.values(table).filter(
    (t) => (t.played > 0 || t.points !== 0) && !isNationalTeamName(t.name),
  );

  const sortedRanking = [...careerTeams].sort(
    (a, b) => b.points - a.points || b.titles - a.titles || b.wins - a.wins,
  );

  // ---------- Força das Regiões (Ranking Oficial do Hall da Fama) ----------
  const officialRegionRanking = getOfficialRegionRanking(career, game);

  // ---------- VAGAS INTERNACIONAIS (Worlds / MSI) ----------
  // Dinâmicas e proporcionais ao desempenho internacional. A distância da
  // média pesa AO QUADRADO — ganhar/perder pontos move vaga de verdade:
  // 1.0x (média) = 4 vagas · 1.4x satura o teto (8) · 0.6x cai ao piso (1).
  const intlTable = career.international?.[game] ?? {};
  const intlByRegion = new Map<string, number>();
  for (const [region, row] of Object.entries(intlTable)) {
    intlByRegion.set(region, row.points);
  }
  for (const stats of careerTeams) {
    const region = stats.region?.trim().toUpperCase();
    if (region && !intlByRegion.has(region)) intlByRegion.set(region, 0);
  }

  // Mesma fórmula usada pelo planejador do play-in: as vagas da tabela são
  // exatamente as vagas que o MSI/Worlds vão usar.
  const regionSlotTable = computeRegionSlots(career, game, Array.from(intlByRegion.keys()));
  const regionSlot = (region: string): { worlds: number; msi: number; ratio: number } => {
    const info = regionSlotTable.get(normalizeRegion(region, game));
    if (!info) return { worlds: 1, msi: 1, ratio: 0 };
    return { worlds: info.worlds, msi: info.msi, ratio: info.ratio };
  };

  // ---------- Pódio (lista permanente de títulos creditados) ----------
  const isWorldCupTitle = (champName: string) =>
    /copa do mundo|world cup|seleções|selecoes/i.test(champName);
  const podium = new Map<
    string,
    { label: string; teamName: string; teamTag?: string; teamLogo?: string }[]
  >();
  const worldCupPodium: {
    champName: string;
    label: string;
    teamName: string;
    teamTag?: string;
    teamLogo?: string;
  }[] = [];
  for (const t of career.titles ?? []) {
    if ((t.game ?? "lol") !== game) continue;
    if (isWorldCupTitle(t.champName)) {
      worldCupPodium.push({
        champName: t.champName,
        label: t.label,
        teamName: t.teamName,
        teamTag: t.teamTag,
        teamLogo: t.teamLogo,
      });
      continue;
    }
    const champKey = canonicalTournamentName(t.champName);
    if (
      !isHallOfFameChampionshipVisible({ name: t.champName, game }) ||
      !isHallOfFameChampionshipVisible({ name: champKey, game })
    ) {
      continue;
    }
    const arr = podium.get(champKey) || [];
    arr.push({ label: t.label, teamName: t.teamName, teamTag: t.teamTag, teamLogo: t.teamLogo });
    podium.set(champKey, arr);
  }
  // Mais recentes primeiro: ordena pelo ano do rótulo; empates mantêm o último salvo no topo.
  const titleYear = (label: string) => {
    const years = label.match(/\d{4}/g);
    return years ? Math.max(...years.map(Number)) : -Infinity;
  };
  for (const [key, arr] of podium) {
    podium.set(
      key,
      arr
        .map((w, i) => ({ w, i }))
        .sort((a, b) => titleYear(b.w.label) - titleYear(a.w.label) || b.i - a.i)
        .map((x) => x.w),
    );
  }
  const sortedWorldCupPodium = worldCupPodium
    .map((w, i) => ({ w, i }))
    .sort((a, b) => titleYear(b.w.label) - titleYear(a.w.label) || b.i - a.i)
    .map((x) => x.w);

  const teamFromCareer = (c: {
    name: string;
    tag?: string;
    logo?: string;
    region?: string;
  }): Team => ({
    id: `career:${c.name.toLowerCase()}`,
    game,
    name: c.name,
    tag: c.tag ?? "",
    logo: c.logo,
    region: c.region,
  });

  const gameChampionships = useMemo(
    () => championships.filter((c) => (c.game ?? "lol") === game),
    [championships, game],
  );

  const allWorldTeams = useMemo(() => {
    const map = new Map<string, Team>();
    for (const c of sortedRanking) {
      const k = c.name.trim().toLowerCase();
      map.set(k, teamFromCareer(c));
    }
    for (const ch of gameChampionships) {
      const pool = [...ch.teams, ...(ch.serieB?.teams ?? []), ...(ch.formerTeams ?? [])];
      for (const t of pool) {
        const k = t.name.trim().toLowerCase();
        if (!map.has(k)) {
          map.set(k, { ...t, region: t.region || ch.region });
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [sortedRanking, gameChampionships]);

  const effectiveKeyA =
    h2hKeyA ||
    (sortedRanking[0]?.name.trim().toLowerCase() ??
      allWorldTeams[0]?.name.trim().toLowerCase() ??
      "");
  const effectiveKeyB =
    h2hKeyB ||
    (sortedRanking[1]?.name.trim().toLowerCase() ??
      allWorldTeams[1]?.name.trim().toLowerCase() ??
      "");

  const h2hTeamA = allWorldTeams.find((t) => t.name.trim().toLowerCase() === effectiveKeyA) ?? null;
  const h2hTeamB = allWorldTeams.find((t) => t.name.trim().toLowerCase() === effectiveKeyB) ?? null;
  const goldenRoads = useMemo(
    () => computeGoldenRoads(championships, game),
    [championships, game],
  );
  const teamFlagLookup = useMemo(
    () => buildTeamFlagLookup({ championships, career, game }),
    [championships, career, game],
  );

  const h2hStats = useMemo(() => {
    if (!h2hTeamA || !h2hTeamB || h2hTeamA.name.toLowerCase() === h2hTeamB.name.toLowerCase()) {
      return null;
    }
    const baseChamp: Championship = gameChampionships[0] ?? {
      id: "dummy-h2h",
      name: "Histórico Global",
      teams: [],
      phases: [],
    };
    return computeHeadToHead(h2hTeamA, h2hTeamB, baseChamp, gameChampionships);
  }, [h2hTeamA, h2hTeamB, gameChampionships]);

  return (
    <div className="min-h-screen pb-12">
      <header className="sticky top-0 z-40 border-b border-gold/25 bg-ink/85 px-6 py-4 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <Link
              to="/"
              search={{ game }}
              className="flex items-center gap-2 font-display text-sm uppercase tracking-widest text-muted-foreground hover:text-bone"
            >
              <ArrowLeft className="h-4 w-4" /> Voltar
            </Link>
            <div className="flex items-center gap-3 border-l-2 border-gold/30 pl-4">
              <Trophy className="h-5 w-5 text-gold" />
              <span className="font-display text-xl uppercase tracking-[0.2em] text-bone">
                {game === "cs2"
                  ? "Ranking Mundial CS2 (HLTV / VRS) & Hall da Fama"
                  : "Hall da Fama & Ranking Global"}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setResetModalOpen(true)}
            className="flex items-center gap-2 border border-blood/60 bg-blood/10 px-3.5 py-1.5 font-display text-xs uppercase tracking-widest text-blood transition-all hover:bg-blood hover:text-white shadow-sm"
            title="Resetar todos os pontos, títulos e histórico do Hall da Fama"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Resetar Hall da Fama
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-12 px-6 py-10">
        {game === "lol" ? (
          <div className="flex flex-wrap items-center gap-2 border-b border-gold/30 pb-3">
            <Button
              variant="ghost"
              type="button"
              onClick={() => void navigate({ search: { game, tab: "hall" } })}
              className={`flex items-center gap-2 border px-4 py-2 font-display text-xs uppercase tracking-[0.2em] transition-all ${
                activeTab === "hall"
                  ? "border-gold bg-gold text-ink font-bold"
                  : "border-border bg-background/40 text-muted-foreground hover:border-gold/50 hover:text-bone"
              }`}
            >
              <Trophy className="h-4 w-4" /> Hall da Fama & Ranking
            </Button>
            <Button
              variant="ghost"
              type="button"
              onClick={() => void navigate({ search: { game, tab: "goats" } })}
              className={`flex items-center gap-2 border px-4 py-2 font-display text-xs uppercase tracking-[0.2em] transition-all ${
                activeTab === "goats"
                  ? "border-gold bg-gold text-ink font-bold"
                  : "border-border bg-background/40 text-muted-foreground hover:border-gold/50 hover:text-gold"
              }`}
            >
              <Crown className="h-4 w-4" /> GOATs (Lendas Históricas)
            </Button>
            <Button
              variant="ghost"
              type="button"
              onClick={() => void navigate({ search: { game, tab: "ballon" } })}
              className={`flex items-center gap-2 border px-4 py-2 font-display text-xs uppercase tracking-[0.2em] transition-all ${
                activeTab === "ballon"
                  ? "border-[#e5bf52] bg-gradient-to-r from-[#f5d56e] via-[#d4af37] to-[#b28922] text-[#0b0e14] font-bold shadow-[0_0_16px_rgba(212,175,55,0.3)]"
                  : "border-[#d4af37]/35 bg-[#1b160d]/70 text-[#e5bf52] hover:border-[#e5bf52] hover:bg-[#261e11]"
              }`}
            >
              <Medal className="h-4 w-4" /> Bola de Ouro (Melhor do Mundo)
            </Button>
          </div>
        ) : null}

        {activeTab === "goats" ? (
          <LolGoatsView
            career={career}
            championships={championships}
            onSelectTeam={setSelectedProfileTeam}
          />
        ) : activeTab === "ballon" ? (
          <BallonDorRankingView
            history={career.ballonDorHistory ?? []}
            championships={championships}
            career={career}
            latestAvailableYear={detectLatestCompletedYear(championships, career)}
            onWatchGala={openBallonDorGala}
            onTriggerCeremony={(year) => {
              triggerBallonDorCeremony(year, { force: true, openModal: true });
            }}
          />
        ) : (
          <>
        {resetSuccess ? (
          <div className="flex items-center gap-2 border border-emerald-500/60 bg-emerald-500/10 px-4 py-2.5 text-xs font-bold uppercase tracking-widest text-emerald-400 animate-in fade-in">
            <Check className="h-4 w-4 shrink-0" />
            Hall da Fama resetado com sucesso! O histórico foi zerado para iniciar uma nova era com novos times.
          </div>
        ) : null}

        {/* Aviso: o ranking é permanente com opção de reset */}
        <div className="flex flex-wrap items-center justify-between gap-3 border border-gold/40 bg-gold/5 px-4 py-2.5 text-[11px] font-bold uppercase tracking-widest text-gold">
          <div className="flex items-center gap-2">
            <span>🛡️</span>
            <span>
              Hall da Fama (títulos permanentes) · Power Ranking Dinâmico de Clubes (atualizado a cada campeonato local e mundial, sem acúmulo infinito).
            </span>
          </div>
          <button
            type="button"
            onClick={() => setResetModalOpen(true)}
            className="flex items-center gap-1.5 text-blood hover:underline text-xs tracking-wider"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Zerar tudo e recomeçar
          </button>
        </div>

        {/* Imortais da Golden Road & Corrida do Ano */}
        {game === "lol" && (goldenRoads.completed.length > 0 || goldenRoads.activeChasers.length > 0) ? (
          <section className="rounded-xl border-2 border-gold/70 bg-gradient-to-br from-amber-500/15 via-black/70 to-yellow-500/10 p-5 shadow-[0_0_25px_rgba(234,179,8,0.18)] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gold/30 pb-3">
              <div className="flex items-center gap-2.5">
                <Crown className="h-6 w-6 text-gold" />
                <div>
                  <h2 className="font-display text-2xl font-black uppercase tracking-widest text-gold">
                    ✨ Imortais da Golden Road
                  </h2>
                  <p className="font-mono text-[11px] text-amber-200/80">
                    2 Splits da Liga Local + MSI + Worlds no mesmo ano · Privilégio: Aura Imortal (+12 prestígio em negociações) &amp; destaque global
                  </p>
                </div>
              </div>
              <span className="rounded-full border border-gold/60 bg-gold/20 px-3 py-1 font-mono text-xs font-bold text-gold">
                {goldenRoads.completed.length} Golden Road{goldenRoads.completed.length === 1 ? "" : "s"} na história
              </span>
            </div>

            {goldenRoads.completed.length > 0 ? (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {goldenRoads.completed.map((rec) => (
                  <div
                    key={`${rec.teamName}-${rec.year}`}
                    className="flex items-center justify-between gap-3 rounded-xl border border-gold/60 bg-black/55 p-3.5 shadow-[0_0_15px_rgba(234,179,8,0.15)]"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <TeamLogo
                        team={teamFromCareer({ name: rec.teamName, tag: rec.teamTag, logo: rec.teamLogo })}
                        size={38}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate font-display text-lg font-black uppercase tracking-wider text-gold">
                            {rec.teamName}
                          </span>
                          <span className="rounded bg-gold px-1.5 py-0.5 font-mono text-[10px] font-black text-ink">
                            {rec.year}
                          </span>
                        </div>
                        <div className="mt-0.5 font-mono text-[10px] text-amber-100/80">
                          {rec.leagueName} (2+ Splits) · MSI · Worlds
                        </div>
                      </div>
                    </div>
                    <span className="shrink-0 text-xl" title="Golden Road Completa">
                      🏆
                    </span>
                  </div>
                ))}
              </div>
            ) : null}

            {goldenRoads.activeChasers.length > 0 ? (
              <div className="space-y-2">
                <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-amber-300">
                  🔥 Na Corrida pela Golden Road ({goldenRoads.latestYear})
                </div>
                <div className="flex flex-wrap gap-2">
                  {goldenRoads.activeChasers.slice(0, 4).map((ch) => (
                    <div
                      key={`${ch.teamName}-${ch.year}`}
                      className="flex items-center gap-2 rounded-lg border border-gold/35 bg-black/50 px-3 py-1.5 font-mono text-xs"
                    >
                      <span className="font-bold text-bone">{ch.teamName}</span>
                      <span className="text-gold font-bold">{ch.legsCount}/4</span>
                      <span className="text-[10px] text-muted-foreground">
                        ({ch.localSplitsWon.length >= 1 ? "S1✓" : "S1○"} ·{" "}
                        {ch.localSplitsWon.length >= 2 ? "S2✓" : "S2○"} ·{" "}
                        {ch.hasMsi ? "MSI✓" : "MSI○"} · {ch.hasWorlds ? "WLD✓" : "WLD○"})
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </section>
        ) : null}

        {/* Gráfico Interativo de Evolução Regional */}
        <section>
          <RegionalPowerChart career={career} game={game} />
        </section>

        {/* Força das Regiões */}
        <section>
          <div className="mb-5">
            <div className="flex items-center gap-3 pb-2.5">
              <Crown className="h-6 w-6 text-[#e5bf52]" />
              <h2 className="font-display text-2xl font-extrabold uppercase tracking-[0.14em] text-[#e5bf52] sm:text-3xl">
                Força das Regiões
              </h2>
            </div>
            <div className="h-px w-full bg-gradient-to-r from-[#d4af37]/75 via-[#d4af37]/30 to-transparent" />
          </div>

          <div className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#111520] shadow-[0_18px_44px_-18px_rgba(0,0,0,0.88)]">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-white/[0.07] bg-[#161b26] font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#b9a678]/85">
                    <th className="w-20 py-3.5 pl-5 pr-3 text-left">Pos</th>
                    <th className="px-4 py-3.5 text-left">Região</th>
                    <th className="px-4 py-3.5 text-center">Pts Totais</th>
                    <th className="px-4 py-3.5 text-center">Títulos</th>
                    <th className="px-4 py-3.5 text-center">Momento Int.</th>
                    {game === "cs2" ? (
                      <th className="px-4 py-3.5 text-center">Vagas Major (VRS)</th>
                    ) : (
                      <>
                        <th className="px-4 py-3.5 text-center">Vagas Worlds</th>
                        <th className="px-4 py-3.5 text-center">Vagas MSI</th>
                      </>
                    )}
                    <th className="py-3.5 pl-4 pr-5 text-center">Times</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {officialRegionRanking.map((stats) => {
                    const isTop2 = stats.rank <= 2;
                    const regionLogo =
                      game === "lol" ? OFFICIAL_REGION_LOGOS[stats.region.toUpperCase()] : undefined;
                    return (
                      <tr
                        key={stats.region}
                        className={`transition-colors ${
                          isTop2
                            ? "bg-gradient-to-r from-[#2c2414]/95 via-[#1c1a18]/90 to-[#121622] hover:from-[#352b18] hover:via-[#23201b]"
                            : "bg-[#111520] hover:bg-white/[0.03]"
                        }`}
                      >
                        <td className="relative py-3.5 pl-5 pr-3">
                          {isTop2 ? (
                            <span className="absolute inset-y-0 left-0 w-[3px] bg-gradient-to-b from-[#f4d46c] via-[#d4af37] to-[#b58c24]" />
                          ) : null}
                          <span
                            className={`font-display text-lg font-extrabold tabular-nums ${
                              isTop2 ? "text-[#e5bf52]" : "text-slate-300"
                            }`}
                          >
                            #{stats.rank}
                          </span>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-2.5">
                            {regionLogo ? (
                              <img
                                src={regionLogo}
                                alt={stats.region}
                                className="h-6 w-6 shrink-0 object-contain drop-shadow-[0_0_6px_rgba(255,255,255,0.18)]"
                              />
                            ) : null}
                            <span className="font-display text-lg font-extrabold uppercase tracking-[0.08em] text-white">
                              {stats.region}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-center font-mono text-base font-bold tabular-nums text-white">
                          {stats.points}
                        </td>
                        <td className="px-4 py-3.5 text-center font-mono text-sm font-semibold tabular-nums text-slate-200">
                          {stats.titles > 0 ? (
                            <span className="inline-flex items-center justify-center gap-1.5">
                              <span>{stats.titles}</span>
                              <span className="text-sm">🏆</span>
                            </span>
                          ) : (
                            <span className="text-slate-500">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-center font-mono text-sm font-semibold tabular-nums">
                          <div className="inline-flex items-center justify-center gap-2">
                            <span
                              className={
                                stats.momentumScore > 0
                                  ? "text-slate-100"
                                  : stats.momentumScore < 0
                                    ? "text-rose-400"
                                    : "text-slate-500"
                              }
                            >
                              {stats.momentumScore !== 0
                                ? stats.momentumScore > 0
                                  ? `+${stats.momentumScore}`
                                  : stats.momentumScore
                                : "—"}
                            </span>
                            {stats.isTop2 ? (
                              <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-300">
                                🔥 Top 2
                              </span>
                            ) : null}
                          </div>
                        </td>
                        {game === "cs2" ? (
                          <td className="px-4 py-3.5 text-center">
                            <span
                              className={`inline-flex min-w-[40px] items-center justify-center rounded-lg border px-3 py-1 font-mono text-base font-extrabold tabular-nums ${
                                stats.rank <= 2
                                  ? "border-[#d4af37]/75 bg-[#241e10] text-[#f2d06b]"
                                  : stats.rank <= 4
                                    ? "border-[#a68335]/60 bg-[#1d1911] text-[#e5bf52]"
                                    : "border-slate-500/45 bg-[#1a2230] text-slate-300"
                              }`}
                            >
                              {stats.rank === 1 ? 10 : stats.rank === 2 ? 8 : stats.rank === 3 ? 6 : 4}
                            </span>
                          </td>
                        ) : (
                          <>
                            <td className="px-4 py-3.5 text-center">
                              <span
                                title={stats.slotReason ?? "Vagas dinâmicas pela força da região"}
                                className={`inline-flex min-w-[40px] items-center justify-center gap-1 rounded-lg border px-3 py-1 font-mono text-base font-extrabold tabular-nums ${
                                  stats.worldsSlots >= 4 || stats.slotDelta > 0
                                    ? "border-[#d4af37]/75 bg-[#241e10] text-[#f2d06b] shadow-[0_0_12px_rgba(212,175,55,0.14)]"
                                    : stats.worldsSlots >= 3
                                      ? "border-[#a68335]/60 bg-[#1d1911] text-[#e5bf52]"
                                      : "border-slate-500/45 bg-[#1a2230] text-slate-300"
                                }`}
                              >
                                <span>{stats.worldsSlots}</span>
                                {stats.slotDelta !== 0 ? (
                                  <span
                                    className={`font-mono text-xs font-bold ${
                                      stats.slotDelta > 0 ? "text-emerald-400" : "text-rose-400"
                                    }`}
                                  >
                                    {stats.slotDelta > 0 ? `+${stats.slotDelta}` : stats.slotDelta}
                                  </span>
                                ) : null}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 text-center">
                              <span
                                title={stats.slotReason ?? "Vagas dinâmicas pela força da região"}
                                className={`inline-flex min-w-[40px] items-center justify-center rounded-lg border px-3 py-1 font-mono text-base font-extrabold tabular-nums ${
                                  stats.msiSlots >= 3
                                    ? "border-[#d4af37]/75 bg-[#241e10] text-[#f2d06b] shadow-[0_0_12px_rgba(212,175,55,0.14)]"
                                    : stats.msiSlots >= 2
                                      ? "border-rose-500/55 bg-[#26141a] text-rose-400"
                                      : "border-slate-500/45 bg-[#1a2230] text-slate-300"
                                }`}
                              >
                                {stats.msiSlots}
                              </span>
                            </td>
                          </>
                        )}
                        <td className="py-3.5 pl-4 pr-5 text-center font-mono text-sm tabular-nums text-slate-400">
                          {stats.teamsCount}
                        </td>
                      </tr>
                    );
                  })}
                  {officialRegionRanking.length === 0 && (
                    <tr>
                      <td
                        colSpan={game === "cs2" ? 7 : 8}
                        className="px-4 py-8 text-center text-sm text-slate-400"
                      >
                        {hydrated
                          ? game === "cs2"
                            ? "Cadastre a região (ex: EU, CIS, SA, NA, ASIA) nos times para ver este ranking."
                            : "Cadastre a região (ex: CBLOL, LCK) nos times para ver este ranking."
                          : "Carregando…"}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
          <p className="mt-3 font-mono text-[10px] leading-relaxed uppercase tracking-[0.1em] text-slate-400">
            {game === "cs2"
              ? "🌎 RANKING REGIONAL VRS (CS2): A força das 5 regiões competitivas (EU, CIS, SA, NA, ASIA) reflete os pontos VRS/HLTV acumulados e o desempenho recente nos Majors (32 times, 3 Fases Suíças) e grandes LANs internacionais."
              : "🌎 VAGAS POR MERECIMENTO INTERNACIONAL: A posição (#1 ao #6) combina o histórico consolidado com o desempenho das últimas 6 edições internacionais. Um único torneio ruim isolado NÃO derruba a região — ela só perde posição quando confirma má fase em 2+ edições ou quando rivais mantêm superioridade consistente. Top 2 (4 Worlds / 2 MSI) · #3 e #4 (3 Worlds / 2 MSI) · #5 e #6 (2 Worlds / 1 MSI)."}
          </p>
        </section>

        {/* Pódio de Campeões (permanente) */}
        <section>
          <div className="mb-6 flex items-center gap-3 border-b-2 border-gold/30 pb-2">
            <Trophy className="h-6 w-6 text-gold" />
            <h2 className="font-display text-3xl uppercase tracking-widest text-gold">
              Pódio de Campeonatos
            </h2>
          </div>
          {podium.size === 0 ? (
            <div className="border border-dashed border-border bg-card/30 p-10 text-center text-muted-foreground">
              Nenhum campeão registrado ainda. Conclua um campeonato e salve o campeão no histórico
              para que ele apareça aqui!
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {Array.from(podium.entries()).map(([champName, winners]) => {
                const LIMIT = 4;
                const isExpanded = !!expandedPodium[champName];
                const visibleWinners = isExpanded ? winners : winners.slice(0, LIMIT);
                const hasMore = winners.length > LIMIT;
                const isIntlPodium =
                  /worlds|mundial|msi|mid.?season|first stand|intercontinental|demacia|supercopa|rift rivals|global masters|desafiantes|major|iem|esl|blast/i.test(
                    champName,
                  );

                return (
                  <div
                    key={champName}
                    className="flex flex-col border-2 border-ink bg-card shadow-[4px_4px_0_0_var(--gold)]"
                  >
                    <div className="flex items-center justify-between border-b-2 border-ink bg-gold/10 px-4 py-3">
                      <h3 className="font-display text-xl uppercase tracking-widest text-gold truncate mr-2" title={champName}>
                        {champName}
                      </h3>
                      <span className="shrink-0 rounded bg-gold/20 px-2 py-0.5 font-display text-[11px] uppercase tracking-wider text-gold">
                        {winners.length} {winners.length === 1 ? "título" : "títulos"}
                      </span>
                    </div>
                    <div className="flex-1 space-y-4 p-4">
                      {visibleWinners.map((w, i) => {
                        const flagCode = isIntlPodium
                          ? resolveTeamFlag(w.teamName, teamFlagLookup)
                          : null;
                        return (
                          <div
                            key={i}
                            className="flex items-center justify-between border-b border-border/50 pb-3 last:border-0 last:pb-0"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <TeamLogo
                                team={teamFromCareer({
                                  name: w.teamName,
                                  tag: w.teamTag,
                                  logo: w.teamLogo,
                                })}
                                size={32}
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 font-display text-lg uppercase tracking-widest text-bone">
                                  <span className="truncate">{w.teamName}</span>
                                  {flagCode ? <CountryFlag code={flagCode} size="sm" /> : null}
                                </div>
                                <div className="text-[10px] uppercase tracking-widest text-muted-foreground">
                                  {w.label || "Campeão"}
                                </div>
                              </div>
                            </div>
                            <Trophy className="h-5 w-5 shrink-0 text-gold" />
                          </div>
                        );
                      })}
                    </div>
                    {hasMore && (
                      <div className="border-t border-border/50 p-2 bg-ink/40">
                        <button
                          type="button"
                          onClick={() => togglePodiumExpand(champName)}
                          className="flex w-full items-center justify-center gap-1.5 rounded border border-gold/40 bg-gold/5 py-1.5 text-xs font-semibold uppercase tracking-wider text-gold transition-colors hover:bg-gold/15"
                        >
                          {isExpanded ? (
                            <>
                              <ChevronUp className="h-4 w-4" /> Mostrar menos
                            </>
                          ) : (
                            <>
                              <ChevronDown className="h-4 w-4" /> Ver histórico completo (+{winners.length - LIMIT})
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Pódio Exclusivo · Copa do Mundo de Seleções */}
        <section>
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b-2 border-sky-400/40 pb-2">
            <div className="flex items-center gap-3">
              <span className="text-2xl">🌍</span>
              <h2 className="font-display text-3xl uppercase tracking-widest text-sky-300">
                Pódio · Copa do Mundo de Seleções
              </h2>
            </div>
            <span className="border border-sky-400/40 bg-sky-500/10 px-3 py-1 font-display text-[11px] uppercase tracking-widest text-sky-200">
              Separado do Ranking de Clubes & Ligas
            </span>
          </div>
          {worldCupPodium.length === 0 ? (
            <div className="border border-dashed border-sky-400/30 bg-sky-500/5 p-8 text-center text-sm text-muted-foreground">
              Nenhuma seleção campeã registrada ainda. Conclua uma Copa do Mundo de Seleções e salve
              a campeã para consagrá-la aqui sem misturar com o ranking de clubes.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {sortedWorldCupPodium.map((w, i) => (
                <div
                  key={`${w.champName}-${w.label}-${i}`}
                  className="flex items-center justify-between border-2 border-sky-400/50 bg-card p-4 shadow-[4px_4px_0_0_#38bdf8]"
                >
                  <div className="flex items-center gap-3">
                    <TeamLogo
                      team={teamFromCareer({
                        name: w.teamName,
                        tag: w.teamTag,
                        logo: w.teamLogo,
                      })}
                      size={40}
                    />
                    <div>
                      <div className="font-display text-lg uppercase tracking-widest text-bone">
                        {w.teamName}
                      </div>
                      <div className="text-[11px] uppercase tracking-widest text-sky-300">
                        {w.champName} · {w.label || "Campeão"}
                      </div>
                    </div>
                  </div>
                  <Trophy className="h-6 w-6 text-sky-300 shrink-0" />
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Confronto Direto Global (Head-to-Head) */}
        <section>
          <div className="mb-6 flex items-center gap-3 border-b-2 border-gold/30 pb-2">
            <Swords className="h-6 w-6 text-gold" />
            <div>
              <h2 className="font-display text-3xl uppercase tracking-widest text-gold">
                Confronto Direto Global (Head-to-Head)
              </h2>
              <p className="text-xs text-muted-foreground">
                Compare quaisquer dois times do mundo somando todas as séries e mapas já disputados
                na história do seu save{" "}
                {game === "cs2"
                  ? "(ligas regionais, IEMs, ESL Pro League e Majors)."
                  : "(ligas regionais, MSI e Worlds)."}
              </p>
            </div>
          </div>

          <div className="border-2 border-ink bg-card p-6 shadow-[6px_6px_0_0_var(--gold)]">
            <div className="grid gap-4 md:grid-cols-11 md:items-center">
              <div className="md:col-span-5">
                <label className="mb-1.5 block font-display text-xs uppercase tracking-widest text-gold">
                  Time A
                </label>
                <select
                  value={effectiveKeyA}
                  onChange={(e) => setH2hKeyA(e.target.value)}
                  className="w-full border-2 border-gold/40 bg-black/60 px-3 py-2.5 font-display text-sm uppercase tracking-wider text-bone outline-none focus:border-gold"
                >
                  {allWorldTeams.map((t) => (
                    <option key={t.name.toLowerCase()} value={t.name.trim().toLowerCase()}>
                      {t.name} {t.tag ? `(${t.tag})` : ""} {t.region ? `— ${t.region}` : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div className="text-center font-display text-2xl text-gold md:col-span-1">VS</div>

              <div className="md:col-span-5">
                <label className="mb-1.5 block font-display text-xs uppercase tracking-widest text-gold">
                  Time B
                </label>
                <select
                  value={effectiveKeyB}
                  onChange={(e) => setH2hKeyB(e.target.value)}
                  className="w-full border-2 border-gold/40 bg-black/60 px-3 py-2.5 font-display text-sm uppercase tracking-wider text-bone outline-none focus:border-gold"
                >
                  {allWorldTeams.map((t) => (
                    <option key={t.name.toLowerCase()} value={t.name.trim().toLowerCase()}>
                      {t.name} {t.tag ? `(${t.tag})` : ""} {t.region ? `— ${t.region}` : ""}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {h2hStats && h2hTeamA && h2hTeamB ? (
              <div className="mt-6 space-y-5 border-t border-border/60 pt-6">
                <div className="grid grid-cols-11 items-center gap-3 text-center">
                  <div className="col-span-4 flex flex-col items-center gap-2">
                    <TeamLogo team={h2hTeamA} size={48} />
                    <div className="font-display text-xl uppercase tracking-wider text-bone">
                      {h2hTeamA.name}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {h2hStats.teamAGameWins} mapas vencidos
                    </div>
                  </div>

                  <div className="col-span-3">
                    <div className="text-[10px] font-bold uppercase tracking-widest text-gold">
                      Séries Vencidas
                    </div>
                    <div className="mt-1 font-display text-4xl text-bone sm:text-5xl">
                      <span className="text-gold">{h2hStats.teamASeriesWins}</span>
                      <span className="mx-2 text-muted-foreground">×</span>
                      <span className="text-blood">{h2hStats.teamBSeriesWins}</span>
                    </div>
                    <div className="mt-1 text-[11px] uppercase tracking-wider text-muted-foreground">
                      {h2hStats.totalSeries} confronto(s) oficial(is)
                    </div>
                  </div>

                  <div className="col-span-4 flex flex-col items-center gap-2">
                    <TeamLogo team={h2hTeamB} size={48} />
                    <div className="font-display text-xl uppercase tracking-wider text-bone">
                      {h2hTeamB.name}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {h2hStats.teamBGameWins} mapas vencidos
                    </div>
                  </div>
                </div>

                {/* Barra de Dominância */}
                {h2hStats.totalSeries > 0 && (
                  <div>
                    <div className="flex h-3 w-full overflow-hidden border border-border bg-black/50">
                      <div
                        className="bg-gold transition-all"
                        style={{
                          width: `${Math.round(
                            (h2hStats.teamASeriesWins / h2hStats.totalSeries) * 100,
                          )}%`,
                        }}
                      />
                      <div className="flex-1 bg-blood transition-all" />
                    </div>
                    {h2hStats.streakLeader && h2hStats.streakCount >= 2 && (
                      <div className="mt-2 text-center text-xs text-gold">
                        🔥 <strong>{h2hStats.streakLeader}</strong> vem de{" "}
                        <strong>{h2hStats.streakCount}</strong> vitórias seguidas neste confronto!
                      </div>
                    )}
                  </div>
                )}

                {/* Lista de Confrontos */}
                {h2hStats.recentClashes.length === 0 ? (
                  <div className="border border-dashed border-border bg-black/30 p-6 text-center text-xs text-muted-foreground">
                    Estes dois times ainda não se enfrentaram em partidas finalizadas no seu save.
                  </div>
                ) : (
                  <div>
                    <div className="mb-2 text-[10px] font-bold uppercase tracking-widest text-gold">
                      Histórico Completo de Séries ({h2hStats.recentClashes.length})
                    </div>
                    <div className="max-h-64 space-y-2 overflow-y-auto pr-1 text-xs">
                      {h2hStats.recentClashes.map((clash, idx) => (
                        <div
                          key={idx}
                          className="flex flex-wrap items-center justify-between gap-2 border border-border/60 bg-black/45 px-4 py-2.5"
                        >
                          <div>
                            <strong className="text-gold">{clash.tournament}</strong>
                            {clash.season ? (
                              <span className="ml-1.5 text-muted-foreground">
                                ({clash.season})
                              </span>
                            ) : null}
                            <span className="ml-2 border border-border px-1.5 py-0.5 text-[10px] uppercase text-muted-foreground">
                              {clash.roundOrPhase}
                            </span>
                          </div>
                          <div className="font-mono text-sm">
                            <span
                              className={
                                clash.isTeamAWinner
                                  ? "font-bold text-gold"
                                  : "text-muted-foreground"
                              }
                            >
                              {h2hTeamA.tag || h2hTeamA.name} {clash.scoreA}
                            </span>
                            <span className="mx-2 text-muted-foreground">×</span>
                            <span
                              className={
                                !clash.isTeamAWinner
                                  ? "font-bold text-blood"
                                  : "text-muted-foreground"
                              }
                            >
                              {clash.scoreB} {h2hTeamB.tag || h2hTeamB.name}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-4 text-center text-xs text-muted-foreground">
                Selecione dois times diferentes acima para comparar o histórico de confrontos.
              </div>
            )}
          </div>
        </section>

        {/* Power Ranking de Times */}
        <section>
          <div className="mb-5">
            <div className="flex items-center gap-3 pb-2.5">
              <Trophy className="h-6 w-6 text-[#e03e48]" />
              <h2 className="font-display text-2xl font-extrabold uppercase tracking-[0.14em] sm:text-3xl">
                <span className="text-[#e03e48]">Power Ranking</span>{" "}
                <span className="text-white">de Times</span>
              </h2>
            </div>
            <div className="h-px w-full bg-gradient-to-r from-[#e03e48]/75 via-[#e03e48]/25 to-transparent" />
          </div>

          <div className="mb-5 grid grid-cols-1 gap-4 text-xs md:grid-cols-2">
            <div className="rounded-xl border border-sky-400/20 bg-gradient-to-br from-[#121826] to-[#0e121b] p-4 shadow-md">
              <div className="mb-2 flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-sky-300">
                <Trophy className="h-3.5 w-3.5 text-sky-400" />
                <span>Liga Local (Peso 1x)</span>
              </div>
              <ul className="space-y-1 text-[11px] leading-relaxed text-slate-400">
                <li>
                  • Vitória em Grupos/Suíço:{" "}
                  <span className="font-semibold text-emerald-400">+4 pts</span> · Playoffs:{" "}
                  <span className="font-semibold text-emerald-400">+6 pts</span>
                </li>
                <li>
                  • Derrota: <span className="font-semibold text-rose-400">-4 pts</span> (Playoffs:{" "}
                  <span className="font-semibold text-rose-400">-3 pts</span>) · Vice:{" "}
                  <span className="font-semibold text-emerald-400">+8 pts</span> · Campeão:{" "}
                  <span className="font-semibold text-emerald-400">+15 pts</span>
                </li>
                <li className="text-slate-500">
                  • Decaimento: <strong className="text-slate-300">-28%</strong> nos pontos antigos ao fim de cada split local.
                </li>
              </ul>
            </div>

            <div className="rounded-xl border border-[#d4af37]/25 bg-gradient-to-br from-[#1d1912] to-[#0f1219] p-4 shadow-md">
              <div className="mb-2 flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[#e5bf52]">
                <Globe className="h-3.5 w-3.5 text-[#e5bf52]" />
                <span>
                  {game === "cs2"
                    ? "Torneios Internacionais (Peso 3x — Majors / LANs)"
                    : "Torneios Internacionais (Peso 3x — MSI / Worlds)"}
                </span>
              </div>
              <ul className="space-y-1 text-[11px] leading-relaxed text-slate-400">
                <li>
                  • Vitória Grupos/Play-In:{" "}
                  <span className="font-semibold text-[#e5bf52]">+12 pts</span> · Playoffs:{" "}
                  <span className="font-semibold text-[#e5bf52]">+18 pts</span>{" "}
                  <span className="text-slate-300">(+6 vs Top-2)</span>
                </li>
                <li>
                  • Derrota: <span className="font-semibold text-rose-400">-12 pts</span> (Playoffs:{" "}
                  <span className="font-semibold text-rose-400">-9 pts</span>) · Vice:{" "}
                  <span className="font-semibold text-[#e5bf52]">+24 pts</span> · Campeão:{" "}
                  <span className="font-semibold text-[#e5bf52]">+45 pts</span>
                </li>
                <li className="text-slate-500">
                  • Decaimento: <strong className="text-slate-300">-28%</strong> ao fim de cada internacional.
                </li>
              </ul>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#111520] shadow-[0_18px_44px_-18px_rgba(0,0,0,0.88)]">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-white/[0.07] bg-[#161b26] font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                    <th className="w-20 py-3 pl-5 pr-3 text-left">Pos</th>
                    <th className="px-4 py-3 text-left">Time</th>
                    <th className="w-24 px-4 py-3 text-center">Pts</th>
                    <th className="w-28 px-4 py-3 text-center">Títulos</th>
                    <th className="w-28 px-4 py-3 text-center">Partidas</th>
                    <th className="w-36 py-3 pl-4 pr-5 text-center">V - D</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {sortedRanking.map((stats, i) => {
                    const posLabel = String(i + 1).padStart(2, "0");
                    const isFirst = i === 0;
                    const isSecond = i === 1;
                    const isThird = i === 2;
                    const rowSurface = isFirst
                      ? "bg-gradient-to-r from-[#2c2313]/95 via-[#1c1a16]/85 to-[#121622] hover:from-[#362b17]"
                      : isSecond
                        ? "bg-gradient-to-r from-[#202634]/95 via-[#171b26]/85 to-[#121622] hover:from-[#283042]"
                        : isThird
                          ? "bg-gradient-to-r from-[#271b14]/95 via-[#1b1617]/85 to-[#121622] hover:from-[#322219]"
                          : "bg-[#111520] hover:bg-white/[0.035]";
                    const leftBar = isFirst
                      ? "bg-gradient-to-b from-[#f4d46c] via-[#d4af37] to-[#b58c24]"
                      : isSecond
                        ? "bg-gradient-to-b from-slate-200 via-slate-300 to-slate-500"
                        : isThird
                          ? "bg-gradient-to-b from-[#e09862] via-[#c77943] to-[#945024]"
                          : null;
                    const posColor = isFirst
                      ? "text-[#e5bf52]"
                      : isSecond
                        ? "text-slate-200"
                        : isThird
                          ? "text-[#df945d]"
                          : "text-slate-400";

                    return (
                      <tr
                        key={stats.name}
                        onClick={() => setSelectedProfileTeam(teamFromCareer(stats))}
                        className={`group cursor-pointer transition-colors ${rowSurface}`}
                        title={`Clique para ver o perfil completo de ${stats.name}`}
                      >
                        <td className="relative py-3 pl-5 pr-3">
                          {leftBar ? (
                            <span className={`absolute inset-y-0 left-0 w-[3px] ${leftBar}`} />
                          ) : null}
                          <span className={`font-mono text-sm font-extrabold tabular-nums ${posColor}`}>
                            {posLabel}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <TeamLogo team={teamFromCareer(stats)} size={24} />
                            <span className="inline-flex flex-wrap items-center gap-2 font-display text-sm font-bold uppercase tracking-[0.06em] text-slate-100 transition-colors group-hover:text-[#e5bf52] sm:text-[15px]">
                              <span>
                                {stats.tag ? `${stats.tag} · ` : ""}
                                {stats.name}
                              </span>
                              {(() => {
                                const flagCode = resolveTeamFlag(
                                  stats.name,
                                  teamFlagLookup,
                                  stats.region,
                                );
                                return flagCode ? <CountryFlag code={flagCode} size="sm" /> : null;
                              })()}
                              {(() => {
                                const gr = goldenRoads.byTeam.get(stats.name.trim().toLowerCase());
                                if (!gr || gr.length === 0) return null;
                                return (
                                  <span
                                    title={`Imortal da Golden Road (${gr.map((r) => r.year).join(", ")})`}
                                    className="rounded border border-[#d4af37]/60 bg-[#251e10] px-1.5 py-0.5 font-mono text-[10px] font-black uppercase tracking-wider text-[#f2d06b] shadow-[0_0_8px_rgba(212,175,55,0.25)]"
                                  >
                                    ✦ GOLDEN ROAD{gr.length > 1 ? ` ×${gr.length}` : ""}
                                  </span>
                                );
                              })()}
                            </span>
                          </div>
                        </td>
                        <td
                          className={`px-4 py-3 text-center font-mono text-sm font-extrabold tabular-nums ${
                            stats.points < 0
                              ? "text-rose-400"
                              : stats.points > 0
                                ? "text-white"
                                : "text-slate-500"
                          }`}
                        >
                          {stats.points}
                        </td>
                        <td className="px-4 py-3 text-center font-mono text-xs font-bold tabular-nums text-[#e5bf52]">
                          {stats.titles > 0 ? (
                            <span className="inline-flex items-center justify-center gap-1">
                              <span>{stats.titles}</span>
                              <span>🏆</span>
                            </span>
                          ) : (
                            <span className="text-slate-600">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-center font-mono text-xs tabular-nums text-slate-400">
                          {stats.played}
                        </td>
                        <td className="py-3 pl-4 pr-5 text-center">
                          <span className="inline-flex items-center justify-center gap-1 rounded-md border border-white/[0.06] bg-[#161b26] px-2.5 py-0.5 font-mono text-xs font-bold tabular-nums">
                            <span className="text-emerald-400">{stats.wins}V</span>
                            <span className="text-slate-500">-</span>
                            <span className="text-rose-400">{stats.losses}D</span>
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                  {sortedRanking.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-sm text-slate-400">
                        {hydrated
                          ? "Nenhum resultado registrado ainda — jogue partidas!"
                          : "Carregando…"}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
          </>
        )}
      </main>

      {/* Modal de Confirmação para Resetar Hall da Fama */}
      {resetModalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-md border-2 border-blood bg-ink p-6 shadow-[8px_8px_0_0_var(--blood)]">
            <div className="flex items-center justify-between border-b border-border/80 pb-3">
              <div className="flex items-center gap-2.5 font-display text-lg uppercase tracking-wider text-blood">
                <AlertTriangle className="h-5 w-5" />
                Resetar Hall da Fama
              </div>
              <button
                type="button"
                onClick={() => setResetModalOpen(false)}
                className="text-muted-foreground hover:text-bone"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
              Esta ação zera todos os pontos acumulados, títulos conquistados no Pódio de Campeões e a Força das Regiões, permitindo que você recomece tudo do zero com novos times.
            </p>

            <div className="mt-4 space-y-3 rounded-sm border border-border bg-black/40 p-3">
              <span className="block font-display text-xs uppercase tracking-wider text-gold">
                Escopo do Reset:
              </span>
              <label className="flex cursor-pointer items-center gap-2 text-xs text-bone">
                <input
                  type="radio"
                  name="resetScope"
                  checked={resetScope === "game"}
                  onChange={() => setResetScope("game")}
                  className="accent-blood"
                />
                Resetar apenas {game === "lol" ? "League of Legends" : "Counter-Strike 2"}
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-xs text-bone">
                <input
                  type="radio"
                  name="resetScope"
                  checked={resetScope === "all"}
                  onChange={() => setResetScope("all")}
                  className="accent-blood"
                />
                Resetar ambos os jogos (LoL e CS2)
              </label>

              <div className="mt-2 border-t border-border/50 pt-2">
                <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground hover:text-bone">
                  <input
                    type="checkbox"
                    checked={clearHistory}
                    onChange={(e) => setClearHistory(e.target.checked)}
                    className="accent-blood"
                  />
                  Zerar também o histórico de edições passadas gravadas nos campeonatos
                </label>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setResetModalOpen(false)}
                className="border border-border bg-black/40 px-4 py-2 font-display text-xs uppercase tracking-widest text-bone hover:bg-black/60"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmReset}
                className="flex items-center gap-2 border-2 border-blood bg-blood px-4 py-2 font-display text-xs uppercase tracking-widest text-white shadow-md hover:bg-blood/90"
              >
                <Trash2 className="h-4 w-4" /> Sim, Resetar Tudo
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {/* Gaveta de Perfil do Time */}
      {selectedProfileTeam ? (
        <TeamProfileDrawer
          team={selectedProfileTeam}
          career={career}
          game={game}
          allChampionships={championships}
          onClose={() => setSelectedProfileTeam(null)}
        />
      ) : null}
    </div>
  );
}
