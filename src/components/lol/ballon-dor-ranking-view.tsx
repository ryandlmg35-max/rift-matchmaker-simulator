import { useMemo, useState } from "react";
import {
  Award,
  Calendar,
  Crown,
  MapPin,
  Medal,
  Play,
  Shield,
  Sparkles,
  Trophy,
} from "lucide-react";
import type {
  BallonDorEdition,
  BallonDorPlayerNominee,
  BallonDorTeamNominee,
  CareerLedger,
  Championship,
  Player,
  PlayerRole,
  Team,
} from "@/lib/lol/types";
import { buildTeamFlagLookup, resolveTeamFlag } from "@/lib/lol/team-flag";
import { TeamLogo } from "./team-logo";
import { PlayerAvatar } from "./player-avatar";
import { CountryFlag } from "./country-flag";
import { PlayerProfileDrawer } from "./player-profile-drawer";

export interface BallonDorRankingViewProps {
  history: BallonDorEdition[];
  championships: Championship[];
  career: CareerLedger;
  latestAvailableYear?: string | null;
  onWatchGala: (edition: BallonDorEdition) => void;
  onTriggerCeremony: (year: string) => void;
}

interface RankedBallonDorPlayer {
  rank: number;
  ign: string;
  real?: string;
  role: PlayerRole;
  country?: string;
  age?: number;
  trophies: number;
  secondPlaces: number;
  thirdPlaces: number;
  topFiveFinishes: number;
  yearsWon: string[];
  podiumYears: string[];
  peakOverall: number;
  latestYearNum: number;
  latestTeamName: string;
  latestTeamTag?: string;
  latestTeamLogo?: string;
  latestRegion?: string;
  retired: boolean;
}

interface ResolvedPlayerProfile {
  player: Player;
  team: Team | null;
}

const ROLE_LABEL: Record<PlayerRole, string> = {
  top: "TOP",
  jungle: "JG",
  mid: "MID",
  adc: "ADC",
  support: "SUP",
};

function normalizeKey(value?: string | null): string {
  return (value ?? "").trim().toLowerCase();
}

function parseYearNumber(year: string): number {
  const match = year.match(/\d{4}/);
  if (match) return Number(match[0]);
  const n = Number(year);
  return Number.isFinite(n) ? n : 0;
}

function compareYearsDesc(a: string, b: string): number {
  const diff = parseYearNumber(b) - parseYearNumber(a);
  if (diff !== 0) return diff;
  return b.localeCompare(a, "pt-BR");
}

/**
 * Agrega exclusivamente o prêmio máximo (Melhor Jogador do Mundo / Bola de Ouro)
 * a partir do histórico de edições de LoL.
 */
function aggregateWorldBestPlayerRanking(
  history: BallonDorEdition[],
  championships: Championship[],
  career: CareerLedger,
): {
  editions: BallonDorEdition[];
  ranking: RankedBallonDorPlayer[];
} {
  const lolEditions = history.filter((e) => e.game === "lol" && e.worldBestPlayer?.winner);

  // Deduplica edições do mesmo ano mantendo a mais recente (por createdAt / posição).
  const byYear = new Map<string, BallonDorEdition>();
  for (const ed of lolEditions) {
    const yearKey = ed.year.trim();
    const existing = byYear.get(yearKey);
    if (!existing) {
      byYear.set(yearKey, ed);
    } else {
      const prevTs = Date.parse(existing.createdAt || "") || 0;
      const nextTs = Date.parse(ed.createdAt || "") || 0;
      if (nextTs >= prevTs) {
        byYear.set(yearKey, ed);
      }
    }
  }

  const editions = Array.from(byYear.values()).sort((a, b) => compareYearsDesc(a.year, b.year));

  // Identifica jogadores ativos e aposentados para exibir badge de legado sem falso positivo.
  const activeIgns = new Set<string>();
  const retiredIgns = new Set<string>();

  for (const c of championships) {
    if ((c.game ?? "lol") !== "lol") continue;
    for (const t of [...c.teams, ...(c.serieB?.teams ?? [])]) {
      for (const p of [...(t.roster ?? []), ...(t.academyRoster ?? [])]) {
        const k = normalizeKey(p.ign);
        if (k) activeIgns.add(k);
      }
    }
    for (const r of c.retiredPlayers ?? []) {
      const k = normalizeKey(r.ign);
      if (k) retiredIgns.add(k);
    }
  }

  for (const intlPlayer of Object.values(career.intlPlayers ?? {})) {
    if (intlPlayer.retired) {
      const k = normalizeKey(intlPlayer.ign);
      if (k) retiredIgns.add(k);
    }
  }

  const map = new Map<string, Omit<RankedBallonDorPlayer, "rank">>();

  const upsertNominee = (
    nominee: BallonDorPlayerNominee,
    editionYear: string,
    yearNum: number,
    placement: 1 | 2 | 3 | 4 | 5,
  ) => {
    const key = normalizeKey(nominee.ign);
    if (!key) return;

    const existing = map.get(key);
    if (!existing) {
      map.set(key, {
        ign: nominee.ign.trim(),
        real: nominee.real,
        role: nominee.role,
        country: nominee.country,
        age: nominee.age,
        trophies: placement === 1 ? 1 : 0,
        secondPlaces: placement === 2 ? 1 : 0,
        thirdPlaces: placement === 3 ? 1 : 0,
        topFiveFinishes: 1,
        yearsWon: placement === 1 ? [editionYear] : [],
        podiumYears: placement <= 3 ? [editionYear] : [],
        peakOverall: nominee.overall ?? 0,
        latestYearNum: yearNum,
        latestTeamName: nominee.teamName,
        latestTeamTag: nominee.teamTag,
        latestTeamLogo: nominee.teamLogo,
        latestRegion: nominee.region,
        retired: retiredIgns.has(key) && !activeIgns.has(key),
      });
      return;
    }

    if (placement === 1) {
      existing.trophies += 1;
      if (!existing.yearsWon.includes(editionYear)) {
        existing.yearsWon.push(editionYear);
      }
    } else if (placement === 2) {
      existing.secondPlaces += 1;
    } else if (placement === 3) {
      existing.thirdPlaces += 1;
    }

    if (placement <= 3 && !existing.podiumYears.includes(editionYear)) {
      existing.podiumYears.push(editionYear);
    }

    existing.topFiveFinishes += 1;
    existing.peakOverall = Math.max(existing.peakOverall, nominee.overall ?? 0);

    if (yearNum >= existing.latestYearNum) {
      existing.latestYearNum = yearNum;
      existing.ign = nominee.ign.trim() || existing.ign;
      existing.role = nominee.role ?? existing.role;
      existing.latestTeamName = nominee.teamName || existing.latestTeamName;
      existing.latestTeamTag = nominee.teamTag ?? existing.latestTeamTag;
      existing.latestTeamLogo = nominee.teamLogo ?? existing.latestTeamLogo;
      existing.latestRegion = nominee.region ?? existing.latestRegion;
      if (nominee.country) existing.country = nominee.country;
      if (nominee.real) existing.real = nominee.real;
      if (nominee.age) existing.age = nominee.age;
    } else {
      if (!existing.country && nominee.country) existing.country = nominee.country;
      if (!existing.real && nominee.real) existing.real = nominee.real;
      if (!existing.latestTeamLogo && nominee.teamLogo) existing.latestTeamLogo = nominee.teamLogo;
    }
  };

  for (const ed of editions) {
    const wbp = ed.worldBestPlayer;
    if (!wbp?.winner) continue;
    const yearNum = parseYearNumber(ed.year);

    // Constrói Top 5 deduplicado garantindo que o vencedor ocupe a posição 1
    // e que 2º e 3º nunca dupliquem o vencedor.
    const seenInEdition = new Set<string>();
    const topFive: BallonDorPlayerNominee[] = [];

    const pushUnique = (candidate?: BallonDorPlayerNominee) => {
      if (!candidate?.ign) return;
      const k = normalizeKey(candidate.ign);
      if (!k || seenInEdition.has(k)) return;
      seenInEdition.add(k);
      topFive.push(candidate);
    };

    pushUnique(wbp.winner);
    for (const n of wbp.nominees ?? []) {
      if (topFive.length >= 5) break;
      pushUnique(n);
    }

    topFive.forEach((nominee, idx) => {
      const placement = (idx + 1) as 1 | 2 | 3 | 4 | 5;
      upsertNominee(nominee, ed.year, yearNum, placement);
    });
  }

  const sorted = Array.from(map.values())
    .map((entry) => ({
      ...entry,
      yearsWon: [...entry.yearsWon].sort(compareYearsDesc),
      podiumYears: [...entry.podiumYears].sort(compareYearsDesc),
    }))
    .sort((a, b) => {
      if (b.trophies !== a.trophies) return b.trophies - a.trophies;
      if (b.secondPlaces !== a.secondPlaces) return b.secondPlaces - a.secondPlaces;
      if (b.thirdPlaces !== a.thirdPlaces) return b.thirdPlaces - a.thirdPlaces;
      if (b.topFiveFinishes !== a.topFiveFinishes) return b.topFiveFinishes - a.topFiveFinishes;
      if (b.peakOverall !== a.peakOverall) return b.peakOverall - a.peakOverall;
      return a.ign.localeCompare(b.ign, "pt-BR", { sensitivity: "base" });
    })
    .map((entry, idx) => ({
      ...entry,
      rank: idx + 1,
    }));

  return { editions, ranking: sorted };
}

function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) {
    return (
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#f5d56e] via-[#d4af37] to-[#b28922] font-display text-sm font-black text-[#0b0e14] shadow-[0_0_14px_rgba(212,175,55,0.4)]">
        #1
      </div>
    );
  }
  if (rank === 2) {
    return (
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-slate-100 via-slate-300 to-slate-400 font-display text-sm font-black text-[#0b0e14] shadow-[0_0_10px_rgba(203,213,225,0.24)]">
        #2
      </div>
    );
  }
  if (rank === 3) {
    return (
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#e49d67] via-[#c77943] to-[#945024] font-display text-sm font-black text-[#0b0e14] shadow-[0_0_10px_rgba(199,121,67,0.24)]">
        #3
      </div>
    );
  }
  return (
    <div className="flex h-9 w-9 shrink-0 items-center justify-center font-display text-sm font-bold tabular-nums text-slate-400">
      #{rank}
    </div>
  );
}

export interface RankedBestTeam {
  rank: number;
  teamName: string;
  teamTag?: string;
  teamLogo?: string;
  region?: string;
  trophies: number;
  secondPlaces: number;
  thirdPlaces: number;
  topFourFinishes: number;
  goldenRoads: number;
  yearsWon: string[];
  podiumYears: string[];
  bestScore: number;
  latestYearNum: number;
}

/**
 * Agrega o ranking histórico de Melhor Time do Ano a partir de todas as edições
 * da Cerimônia Bola de Ouro (vencedor + indicados Top 4 por ano).
 */
export function aggregateBestTeamRanking(editions: BallonDorEdition[]): RankedBestTeam[] {
  const map = new Map<string, Omit<RankedBestTeam, "rank">>();

  const upsertTeam = (
    nominee: BallonDorTeamNominee,
    editionYear: string,
    yearNum: number,
    placement: 1 | 2 | 3 | 4,
  ) => {
    const key = normalizeKey(nominee.teamName);
    if (!key) return;

    const isGoldenRoad = Boolean(nominee.stats?.goldenRoad) && placement === 1;
    const existing = map.get(key);
    if (!existing) {
      map.set(key, {
        teamName: nominee.teamName.trim(),
        teamTag: nominee.teamTag,
        teamLogo: nominee.teamLogo,
        region: nominee.region,
        trophies: placement === 1 ? 1 : 0,
        secondPlaces: placement === 2 ? 1 : 0,
        thirdPlaces: placement === 3 ? 1 : 0,
        topFourFinishes: 1,
        goldenRoads: isGoldenRoad ? 1 : 0,
        yearsWon: placement === 1 ? [editionYear] : [],
        podiumYears: placement <= 3 ? [editionYear] : [],
        bestScore: nominee.score ?? 0,
        latestYearNum: yearNum,
      });
      return;
    }

    if (placement === 1) {
      existing.trophies += 1;
      if (!existing.yearsWon.includes(editionYear)) existing.yearsWon.push(editionYear);
      if (isGoldenRoad) existing.goldenRoads += 1;
    } else if (placement === 2) {
      existing.secondPlaces += 1;
    } else if (placement === 3) {
      existing.thirdPlaces += 1;
    }

    if (placement <= 3 && !existing.podiumYears.includes(editionYear)) {
      existing.podiumYears.push(editionYear);
    }

    existing.topFourFinishes += 1;
    existing.bestScore = Math.max(existing.bestScore, nominee.score ?? 0);

    if (yearNum >= existing.latestYearNum) {
      existing.latestYearNum = yearNum;
      existing.teamName = nominee.teamName.trim() || existing.teamName;
      existing.teamTag = nominee.teamTag ?? existing.teamTag;
      existing.teamLogo = nominee.teamLogo ?? existing.teamLogo;
      existing.region = nominee.region ?? existing.region;
    } else if (!existing.teamLogo && nominee.teamLogo) {
      existing.teamLogo = nominee.teamLogo;
    }
  };

  for (const ed of editions) {
    const bt = ed.bestTeam;
    if (!bt?.winner) continue;
    const yearNum = parseYearNumber(ed.year);

    const seenInEdition = new Set<string>();
    const topFour: BallonDorTeamNominee[] = [];
    const pushUnique = (cand?: BallonDorTeamNominee) => {
      if (!cand?.teamName) return;
      const k = normalizeKey(cand.teamName);
      if (!k || seenInEdition.has(k)) return;
      seenInEdition.add(k);
      topFour.push(cand);
    };

    pushUnique(bt.winner);
    for (const n of bt.nominees ?? []) {
      if (topFour.length >= 4) break;
      pushUnique(n);
    }

    topFour.forEach((nominee, idx) => {
      upsertTeam(nominee, ed.year, yearNum, (idx + 1) as 1 | 2 | 3 | 4);
    });
  }

  return Array.from(map.values())
    .map((entry) => ({
      ...entry,
      yearsWon: [...entry.yearsWon].sort(compareYearsDesc),
      podiumYears: [...entry.podiumYears].sort(compareYearsDesc),
    }))
    .sort((a, b) => {
      if (b.trophies !== a.trophies) return b.trophies - a.trophies;
      if (b.secondPlaces !== a.secondPlaces) return b.secondPlaces - a.secondPlaces;
      if (b.thirdPlaces !== a.thirdPlaces) return b.thirdPlaces - a.thirdPlaces;
      if (b.goldenRoads !== a.goldenRoads) return b.goldenRoads - a.goldenRoads;
      if (b.topFourFinishes !== a.topFourFinishes) return b.topFourFinishes - a.topFourFinishes;
      if (b.bestScore !== a.bestScore) return b.bestScore - a.bestScore;
      return a.teamName.localeCompare(b.teamName, "pt-BR");
    })
    .map((entry, idx) => ({ ...entry, rank: idx + 1 }));
}

function TrophyPillGroup({ count }: { count: number }) {
  if (count <= 0) {
    return <span className="font-mono text-xs text-slate-600">—</span>;
  }

  const visibleIcons = Math.min(count, 5);
  return (
    <div className="inline-flex items-center gap-1.5 rounded-full border border-[#d4af37]/50 bg-gradient-to-r from-[#2c2210] to-[#1c160b] px-2.5 py-1 shadow-[0_0_12px_rgba(212,175,55,0.16)]">
      <span className="inline-flex items-center gap-0.5 text-[#f0cc5c]">
        {Array.from({ length: visibleIcons }).map((_, idx) => (
          <Trophy key={idx} className="h-3.5 w-3.5" />
        ))}
      </span>
      <span className="font-display text-sm font-black tabular-nums text-[#f5d56e]">
        {count}
      </span>
    </div>
  );
}

export function BallonDorRankingView({
  history,
  championships,
  career,
  latestAvailableYear,
  onWatchGala,
  onTriggerCeremony,
}: BallonDorRankingViewProps) {
  const [rankingTab, setRankingTab] = useState<"players" | "teams">("players");
  const [filterMode, setFilterMode] = useState<"all" | "winners">("all");
  const [teamFilterMode, setTeamFilterMode] = useState<"all" | "winners">("all");
  const [selectedProfile, setSelectedProfile] = useState<ResolvedPlayerProfile | null>(null);

  const { editions, ranking } = useMemo(
    () => aggregateWorldBestPlayerRanking(history, championships, career),
    [history, championships, career],
  );

  const teamRanking = useMemo(() => aggregateBestTeamRanking(editions), [editions]);
  const totalTeamWinners = useMemo(
    () => teamRanking.filter((t) => t.trophies > 0).length,
    [teamRanking],
  );
  const visibleTeamRanking = useMemo(
    () =>
      teamFilterMode === "winners" ? teamRanking.filter((t) => t.trophies > 0) : teamRanking,
    [teamRanking, teamFilterMode],
  );
  const topThreeTeams = useMemo(() => teamRanking.slice(0, 3), [teamRanking]);

  const flagLookup = useMemo(
    () => buildTeamFlagLookup({ championships, career, game: "lol" }),
    [championships, career],
  );

  const latestEdition = editions[0] ?? null;
  const totalWinners = useMemo(
    () => ranking.filter((p) => p.trophies > 0).length,
    [ranking],
  );

  const visibleRanking = useMemo(
    () => (filterMode === "winners" ? ranking.filter((p) => p.trophies > 0) : ranking),
    [ranking, filterMode],
  );

  const topThree = useMemo(() => ranking.slice(0, 3), [ranking]);

  // Índice de clubes e jogadores ativos/arquivados para abrir PlayerProfileDrawer fiel.
  const lookupIndex = useMemo(() => {
    const livePlayerByIgn = new Map<string, { player: Player; team: Team }>();
    const teamByName = new Map<string, Team>();

    for (const c of championships) {
      if ((c.game ?? "lol") !== "lol") continue;
      const activeTeams = [...c.teams, ...(c.serieB?.teams ?? [])];
      const allTeams = [...activeTeams, ...(c.formerTeams ?? [])];

      for (const t of allTeams) {
        const tk = normalizeKey(t.name);
        if (tk && (!teamByName.has(tk) || (!teamByName.get(tk)?.logo && t.logo))) {
          teamByName.set(tk, t);
        }
      }

      for (const t of activeTeams) {
        for (const p of [...(t.roster ?? []), ...(t.academyRoster ?? [])]) {
          const pk = normalizeKey(p.ign);
          if (pk && !livePlayerByIgn.has(pk)) {
            livePlayerByIgn.set(pk, { player: p, team: t });
          }
        }
      }
    }

    return { livePlayerByIgn, teamByName };
  }, [championships]);

  const buildTeamRef = (
    teamName: string,
    teamTag?: string,
    teamLogo?: string,
    region?: string,
  ): Team => {
    const tk = normalizeKey(teamName);
    const matched = lookupIndex.teamByName.get(tk);
    if (matched) return matched;
    const careerTeam = career.lol?.[tk];
    return {
      id: `ballon-dor-team:${tk || "club"}`,
      game: "lol",
      name: teamName || "Clube",
      tag: teamTag || careerTeam?.tag || (teamName || "CLB").slice(0, 3).toUpperCase(),
      logo: teamLogo || careerTeam?.logo,
      region: region || careerTeam?.region,
    };
  };

  const openPlayerProfile = (info: {
    ign: string;
    real?: string;
    role: PlayerRole;
    country?: string;
    age?: number;
    overall: number;
    teamName: string;
    teamTag?: string;
    teamLogo?: string;
    region?: string;
  }) => {
    const pk = normalizeKey(info.ign);
    const live = lookupIndex.livePlayerByIgn.get(pk);
    if (live) {
      setSelectedProfile({ player: live.player, team: live.team });
      return;
    }

    const ovr = Math.max(60, Math.min(99, Math.round(info.overall || 90)));
    const syntheticPlayer: Player = {
      id: `ballon-dor:${pk}`,
      ign: info.ign,
      real: info.real,
      role: info.role,
      country: info.country,
      age: info.age ?? 24,
      attrs: {
        mechanics: ovr,
        gameIq: ovr,
        clutch: Math.min(99, ovr + 2),
        consistency: ovr,
        intlExperience: Math.min(99, ovr + 2),
        mentality: ovr,
      },
    };
    const resolvedTeam = buildTeamRef(
      info.teamName,
      info.teamTag,
      info.teamLogo,
      info.region,
    );
    setSelectedProfile({ player: syntheticPlayer, team: resolvedTeam });
  };

  const latestYearAlreadyAwarded = Boolean(
    latestAvailableYear &&
      editions.some((ed) => ed.year.trim() === latestAvailableYear.trim()),
  );

  // Ordem visual de pódio no desktop: #2 esquerda, #1 centro elevado, #3 direita.
  const podiumSlots = useMemo(() => {
    if (topThree.length === 0) return [];
    if (topThree.length === 1) {
      return [{ player: topThree[0], orderCls: "order-1", offsetCls: "" }];
    }
    if (topThree.length === 2) {
      return [
        { player: topThree[0], orderCls: "order-1", offsetCls: "" },
        { player: topThree[1], orderCls: "order-2", offsetCls: "md:mt-5" },
      ];
    }
    return [
      { player: topThree[0], orderCls: "order-1 md:order-2", offsetCls: "md:mt-0" },
      { player: topThree[1], orderCls: "order-2 md:order-1", offsetCls: "md:mt-7" },
      { player: topThree[2], orderCls: "order-3 md:order-3", offsetCls: "md:mt-10" },
    ];
  }, [topThree]);

  return (
    <div className="space-y-9">
      {/* 1. PRESTIGE GOLDEN HEADER BANNER */}
      <div className="relative overflow-hidden rounded-2xl border border-[#d4af37]/30 bg-gradient-to-r from-[#241c0e] via-[#121620] to-[#0e1118] p-6 shadow-[0_18px_46px_-18px_rgba(0,0,0,0.92)]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-24 -top-24 h-64 w-64 rounded-full bg-[#d4af37]/12 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-28 right-12 h-56 w-56 rounded-full bg-[#e5bf52]/8 blur-3xl"
        />

        <div className="relative flex flex-wrap items-start justify-between gap-5">
          <div className="max-w-3xl space-y-2.5">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#d4af37]/40 bg-[#231c0f]/90 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#e5bf52]">
              <Crown className="h-3.5 w-3.5" />
              Prêmio Máximo Individual · Hall Mundial
            </div>

            <div className="flex items-center gap-3">
              <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#d4af37]/50 bg-gradient-to-br from-[#352912] to-[#1a1409] text-[#f5d56e] shadow-[0_0_20px_rgba(212,175,55,0.28)]">
                <Trophy className="h-6 w-6" />
              </span>
              <h2 className="font-display text-xl font-black uppercase tracking-[0.12em] text-[#f5d56e] sm:text-2xl lg:text-[26px]">
                Ranking Bola de Ouro · Melhor Jogador do Mundo
              </h2>
            </div>

            <p className="text-xs leading-relaxed text-slate-300/90 sm:text-[13px]">
              Ranking histórico <strong className="text-[#f5d56e]">exclusivo do prêmio máximo</strong>{" "}
              (Melhor Jogador do Mundo), contabilizando troféus da Bola de Ouro, pódios (2º e 3º
              lugares) e aparições no Top 5 mundial. As demais categorias anuais (Melhor Liga, Melhor
              Time e 5 Posições) podem ser assistidas dentro da cerimônia de cada edição.
            </p>

            {editions.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2 pt-1 font-mono text-[10px] font-bold uppercase tracking-[0.12em]">
                <span className="inline-flex items-center gap-1.5 rounded-md border border-[#d4af37]/35 bg-[#1e180d] px-2.5 py-1 text-[#e5bf52]">
                  <Calendar className="h-3.5 w-3.5" />
                  {editions.length} {editions.length === 1 ? "Edição" : "Edições"}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-[#151a26] px-2.5 py-1 text-slate-200">
                  <Trophy className="h-3.5 w-3.5 text-[#e5bf52]" />
                  {totalWinners} {totalWinners === 1 ? "Vencedor" : "Vencedores"}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-[#151a26] px-2.5 py-1 text-slate-300">
                  <Medal className="h-3.5 w-3.5 text-slate-400" />
                  {ranking.length} no Top 5 Histórico
                </span>
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {latestEdition ? (
              <button
                type="button"
                onClick={() => onWatchGala(latestEdition)}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#f3d168] via-[#d4af37] to-[#be9325] px-4 py-2.5 font-display text-xs font-black uppercase tracking-[0.12em] text-[#0b0e14] shadow-[0_0_24px_rgba(212,175,55,0.34)] transition-all hover:brightness-110 active:scale-[0.99]"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                Assistir Gala {latestEdition.year}
              </button>
            ) : null}

            {latestAvailableYear ? (
              <button
                type="button"
                onClick={() => onTriggerCeremony(latestAvailableYear)}
                className={
                  latestEdition && latestYearAlreadyAwarded
                    ? "inline-flex items-center gap-2 rounded-xl border border-[#d4af37]/45 bg-[#1b1710]/90 px-4 py-2.5 font-display text-xs font-extrabold uppercase tracking-[0.11em] text-[#f0cc5c] transition-all hover:border-[#f3d168] hover:bg-[#272013]"
                    : "inline-flex items-center gap-2 rounded-xl border border-[#f5d56e]/60 bg-gradient-to-r from-[#2e2411] via-[#3a2d14] to-[#261d0d] px-4 py-2.5 font-display text-xs font-black uppercase tracking-[0.11em] text-[#f5d56e] shadow-[0_0_20px_rgba(212,175,55,0.22)] transition-all hover:border-[#f5d56e] hover:brightness-110"
                }
              >
                <Sparkles className="h-3.5 w-3.5" />
                Realizar Cerimônia {latestAvailableYear}
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {/* 2. EMPTY STATE */}
      {editions.length === 0 ? (
        <div className="relative overflow-hidden rounded-2xl border border-dashed border-[#d4af37]/35 bg-gradient-to-b from-[#151822] to-[#0e1118] px-6 py-14 text-center shadow-[0_16px_40px_-20px_rgba(0,0,0,0.9)]">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-1/2 top-0 h-44 w-72 -translate-x-1/2 rounded-full bg-[#d4af37]/10 blur-3xl"
          />
          <div className="relative mx-auto flex max-w-xl flex-col items-center">
            <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-[#d4af37]/45 bg-gradient-to-br from-[#2d2310] to-[#14110b] text-[#f0cc5c] shadow-[0_0_30px_rgba(212,175,55,0.22)]">
              <Trophy className="h-8 w-8" />
            </div>
            <h3 className="font-display text-xl font-black uppercase tracking-[0.12em] text-white sm:text-2xl">
              Nenhuma Bola de Ouro Entregue Ainda
            </h3>
            <p className="mt-2.5 text-xs leading-relaxed text-slate-400 sm:text-sm">
              A <strong className="text-[#e5bf52]">Cerimônia Bola de Ouro</strong> acontece
              automaticamente ao fim de cada temporada após o Worlds / Intercontinental, coroando o
              grande <strong className="text-slate-200">Melhor Jogador do Mundo</strong> e
              imortalizando cada troféu e pódio neste ranking histórico.
            </p>

            {latestAvailableYear ? (
              <button
                type="button"
                onClick={() => onTriggerCeremony(latestAvailableYear)}
                className="mt-6 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#f5d56e] via-[#d4af37] to-[#be9325] px-5 py-3 font-display text-xs font-black uppercase tracking-[0.14em] text-[#0b0e14] shadow-[0_0_28px_rgba(212,175,55,0.38)] transition-all hover:brightness-110 active:scale-[0.99]"
              >
                <Sparkles className="h-4 w-4" />
                Realizar Cerimônia {latestAvailableYear || "2026"} Agora
              </button>
            ) : (
              <div className="mt-5 inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#141925] px-3.5 py-2 font-mono text-[11px] text-slate-400">
                <Calendar className="h-3.5 w-3.5 text-[#e5bf52]" />
                Simule uma temporada para liberar a primeira Gala Bola de Ouro.
              </div>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* SELETOR: BOLA DE OU (JOGADORES) vs TIMES DO ANO */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#d4af37]/25 bg-[#0e1118]/90 p-2">
            <div className="inline-flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setRankingTab("players")}
                className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 font-display text-xs font-extrabold uppercase tracking-[0.12em] transition-all ${
                  rankingTab === "players"
                    ? "border-[#d4af37]/60 bg-gradient-to-r from-[#2e2411] to-[#20190c] text-[#f5d56e] shadow-[0_0_16px_rgba(212,175,55,0.18)]"
                    : "border-transparent text-slate-400 hover:bg-white/[0.04] hover:text-slate-200"
                }`}
              >
                <Trophy className="h-3.5 w-3.5" />
                Bola de Ouro · Jogadores ({ranking.length})
              </button>
              <button
                type="button"
                onClick={() => setRankingTab("teams")}
                className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 font-display text-xs font-extrabold uppercase tracking-[0.12em] transition-all ${
                  rankingTab === "teams"
                    ? "border-[#d4af37]/60 bg-gradient-to-r from-[#2e2411] to-[#20190c] text-[#f5d56e] shadow-[0_0_16px_rgba(212,175,55,0.18)]"
                    : "border-transparent text-slate-400 hover:bg-white/[0.04] hover:text-slate-200"
                }`}
              >
                <Shield className="h-3.5 w-3.5" />
                Times do Ano ({teamRanking.length})
              </button>
            </div>
            <span className="px-2 font-mono text-[10px] uppercase tracking-wider text-slate-400">
              {editions.length} {editions.length === 1 ? "edição" : "edições"} · Histórico permanente
            </span>
          </div>

          {rankingTab === "teams" ? (
            <>
              {/* PÓDIO HISTÓRICO · TOP 3 MELHORES TIMES DO ANO */}
              {topThreeTeams.length > 0 ? (
                <section>
                  <div className="mb-4 flex items-center gap-3">
                    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#d4af37]/35 bg-[#221c10] text-[#e5bf52]">
                      <Crown className="h-5 w-5" />
                    </span>
                    <div>
                      <h3 className="font-display text-lg font-extrabold uppercase tracking-[0.12em] text-[#e5bf52] sm:text-xl">
                        Pódio Histórico · Melhores Times do Ano
                      </h3>
                      <p className="text-xs text-slate-400">
                        Os clubes que mais vezes conquistaram o prêmio de Melhor Time do Ano na Gala Bola de Ouro.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                    {topThreeTeams.map((t) => {
                      const teamRef = buildTeamRef(t.teamName, t.teamTag, t.teamLogo, t.region);
                      const flag = resolveTeamFlag(t.teamName, flagLookup, t.region);
                      const isFirst = t.rank === 1;
                      const isSecond = t.rank === 2;

                      const cardTone = isFirst
                        ? "border-[#d4af37]/65 bg-gradient-to-b from-[#2b2210]/95 via-[#181611] to-[#10131c] shadow-[0_0_32px_rgba(212,175,55,0.18)]"
                        : isSecond
                          ? "border-slate-300/35 bg-gradient-to-b from-[#1e2330]/95 via-[#141822] to-[#0f131b]"
                          : "border-[#cd7f32]/40 bg-gradient-to-b from-[#231912]/95 via-[#16151b] to-[#0f121a]";

                      const rankBadgeTone = isFirst
                        ? "border-[#d4af37] bg-[#d4af37] text-[#0b0e14]"
                        : isSecond
                          ? "border-slate-300/70 bg-slate-200 text-[#0b0e14]"
                          : "border-[#cd7f32]/80 bg-[#cd7f32] text-[#0b0e14]";

                      return (
                        <div
                          key={t.teamName}
                          className={`relative flex flex-col items-center rounded-2xl border p-5 text-center transition-all ${cardTone}`}
                        >
                          <span
                            className={`absolute left-3.5 top-3.5 inline-flex h-7 w-7 items-center justify-center rounded-lg border font-display text-xs font-black ${rankBadgeTone}`}
                          >
                            #{t.rank}
                          </span>

                          {t.goldenRoads > 0 ? (
                            <span className="absolute right-3.5 top-3.5 rounded-md border border-[#d4af37]/50 bg-[#2a210f] px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-[#f5d56e]">
                              Golden Road ×{t.goldenRoads}
                            </span>
                          ) : null}

                          <div className="mt-4 flex h-20 w-20 items-center justify-center rounded-2xl border border-white/10 bg-black/40 p-2">
                            <TeamLogo team={teamRef} size={60} />
                          </div>

                          <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
                            {flag ? <CountryFlag code={flag} size="sm" /> : null}
                            <span className="font-display text-xl font-black uppercase tracking-[0.06em] text-white">
                              {t.teamName}
                            </span>
                          </div>

                          {t.region ? (
                            <div className="mt-1 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
                              {t.region}
                              {t.teamTag ? ` · ${t.teamTag}` : ""}
                            </div>
                          ) : null}

                          <div
                            className={`mt-4 flex w-full items-center justify-center gap-2 rounded-xl border px-3 py-2.5 ${
                              t.trophies > 0
                                ? "border-[#d4af37]/45 bg-gradient-to-r from-[#2c2210]/90 via-[#221b0e] to-[#2c2210]/90"
                                : "border-white/[0.07] bg-black/25"
                            }`}
                          >
                            <Trophy className={`h-5 w-5 ${t.trophies > 0 ? "text-[#f5d56e]" : "text-slate-500"}`} />
                            <span className={`font-display text-2xl font-black tabular-nums leading-none ${t.trophies > 0 ? "text-[#f5d56e]" : "text-slate-300"}`}>
                              ×{t.trophies}
                            </span>
                            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-slate-300">
                              {t.trophies === 1 ? "Time do Ano" : "Times do Ano"}
                            </span>
                          </div>

                          <div className="mt-3 grid w-full grid-cols-3 gap-1.5 font-mono text-[11px]">
                            <div className="rounded-lg border border-white/[0.06] bg-black/25 px-2 py-1.5">
                              <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                                2º Lugar
                              </div>
                              <div className="mt-0.5 font-display text-sm font-black tabular-nums text-slate-200">
                                {t.secondPlaces}
                              </div>
                            </div>
                            <div className="rounded-lg border border-white/[0.06] bg-black/25 px-2 py-1.5">
                              <div className="text-[9px] font-bold uppercase tracking-wider text-[#d99360]">
                                3º Lugar
                              </div>
                              <div className="mt-0.5 font-display text-sm font-black tabular-nums text-[#e6a473]">
                                {t.thirdPlaces}
                              </div>
                            </div>
                            <div className="rounded-lg border border-white/[0.06] bg-black/25 px-2 py-1.5">
                              <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                                Top 4
                              </div>
                              <div className="mt-0.5 font-display text-sm font-black tabular-nums text-slate-200">
                                {t.topFourFinishes}
                              </div>
                            </div>
                          </div>

                          <div className="mt-3 flex min-h-[26px] flex-wrap items-center justify-center gap-1.5">
                            {t.yearsWon.length > 0 ? (
                              t.yearsWon.map((yr) => (
                                <span
                                  key={yr}
                                  className="rounded-md border border-[#d4af37]/45 bg-[#261e0f] px-2 py-0.5 font-mono text-[10px] font-bold tabular-nums text-[#f5d56e]"
                                >
                                  {yr}
                                </span>
                              ))
                            ) : (
                              <span className="font-mono text-[10px] text-slate-500">
                                Pódio em {t.podiumYears.join(", ") || "—"}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ) : null}

              {/* TABELA COMPLETA · RANKING DE TIMES DO ANO */}
              <section>
                <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#d4af37]/35 bg-[#221c10] text-[#e5bf52]">
                      <Shield className="h-5 w-5" />
                    </span>
                    <div>
                      <h3 className="font-display text-lg font-extrabold uppercase tracking-[0.12em] text-[#e5bf52] sm:text-xl">
                        Tabela Completa · Ranking de Times do Ano
                      </h3>
                      <p className="text-xs text-slate-400">
                        Classificação histórica dos clubes indicados e campeões da categoria Melhor Time do Ano.
                      </p>
                    </div>
                  </div>

                  <div className="inline-flex rounded-lg border border-white/10 bg-[#0e1118] p-1 font-mono text-[10px] font-bold uppercase tracking-[0.1em]">
                    <button
                      type="button"
                      onClick={() => setTeamFilterMode("all")}
                      className={`rounded-md px-3 py-1.5 transition-colors ${
                        teamFilterMode === "all"
                          ? "bg-[#261f10] text-[#f5d56e] shadow-inner"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      Todos ({teamRanking.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setTeamFilterMode("winners")}
                      className={`rounded-md px-3 py-1.5 transition-colors ${
                        teamFilterMode === "winners"
                          ? "bg-[#261f10] text-[#f5d56e] shadow-inner"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      Vencedores ({totalTeamWinners})
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#0e1118]">
                  <table className="w-full min-w-[680px] border-collapse text-left">
                    <thead>
                      <tr className="border-b border-white/[0.07] bg-black/40 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">
                        <th className="px-4 py-3 w-14">#</th>
                        <th className="px-4 py-3">Clube</th>
                        <th className="px-3 py-3 text-center">Prêmios</th>
                        <th className="px-3 py-3 text-center">2º</th>
                        <th className="px-3 py-3 text-center">3º</th>
                        <th className="px-3 py-3 text-center">Top 4</th>
                        <th className="px-4 py-3">Anos Vencidos</th>
                        <th className="px-4 py-3 text-right">Golden Road / Nota</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05]">
                      {visibleTeamRanking.map((t) => {
                        const teamRef = buildTeamRef(t.teamName, t.teamTag, t.teamLogo, t.region);
                        const flag = resolveTeamFlag(t.teamName, flagLookup, t.region);
                        return (
                          <tr
                            key={t.teamName}
                            className={`transition-colors hover:bg-[#d4af37]/[0.05] ${
                              t.rank === 1 ? "bg-[#d4af37]/[0.04]" : ""
                            }`}
                          >
                            <td className="px-4 py-3 font-display text-sm font-black tabular-nums text-[#e5bf52]">
                              #{t.rank}
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2.5">
                                <TeamLogo team={teamRef} size={30} />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 font-display text-sm font-bold text-white">
                                    {flag ? <CountryFlag code={flag} size="xs" /> : null}
                                    <span className="truncate">{t.teamName}</span>
                                    {t.teamTag ? (
                                      <span className="font-mono text-[10px] text-slate-400">
                                        {t.teamTag}
                                      </span>
                                    ) : null}
                                  </div>
                                  {t.region ? (
                                    <div className="font-mono text-[10px] uppercase text-slate-400">
                                      {t.region}
                                    </div>
                                  ) : null}
                                </div>
                              </div>
                            </td>
                            <td className="px-3 py-3 text-center">
                              <TrophyPillGroup count={t.trophies} />
                            </td>
                            <td className="px-3 py-3 text-center font-mono text-xs font-bold text-slate-200">
                              {t.secondPlaces || "—"}
                            </td>
                            <td className="px-3 py-3 text-center font-mono text-xs font-bold text-[#e6a473]">
                              {t.thirdPlaces || "—"}
                            </td>
                            <td className="px-3 py-3 text-center font-mono text-xs text-slate-300">
                              {t.topFourFinishes}
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex flex-wrap gap-1">
                                {t.yearsWon.length > 0 ? (
                                  t.yearsWon.map((yr) => (
                                    <span
                                      key={yr}
                                      className="rounded border border-[#d4af37]/40 bg-[#261e0f] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#f5d56e]"
                                    >
                                      {yr}
                                    </span>
                                  ))
                                ) : (
                                  <span className="font-mono text-[10px] text-slate-500">—</span>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-xs">
                              {t.goldenRoads > 0 ? (
                                <span className="mr-2 rounded border border-[#d4af37]/50 bg-[#2a210f] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#f5d56e]">
                                  GR ×{t.goldenRoads}
                                </span>
                              ) : null}
                              <span className="font-bold text-slate-300 tabular-nums">
                                {Math.round(t.bestScore)}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                      {visibleTeamRanking.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="py-10 text-center text-xs text-slate-400">
                            Nenhum clube encontrado neste filtro.
                          </td>
                        </tr>
                      ) : null}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* LINHA DO TEMPO DAS EDIÇÕES · MELHOR TIME DE CADA ANO */}
              <section>
                <div className="mb-4 flex items-center gap-3">
                  <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#d4af37]/35 bg-[#221c10] text-[#e5bf52]">
                    <Calendar className="h-5 w-5" />
                  </span>
                  <div>
                    <h3 className="font-display text-lg font-extrabold uppercase tracking-[0.12em] text-[#e5bf52] sm:text-xl">
                      Melhor Time de Cada Edição
                    </h3>
                    <p className="text-xs text-slate-400">
                      Campanha anual, títulos e elenco de cada vencedor da categoria Melhor Time do Ano.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                  {editions.map((ed, edIdx) => {
                    const winner = ed.bestTeam?.winner;
                    if (!winner) return null;
                    const winnerRef = buildTeamRef(
                      winner.teamName,
                      winner.teamTag,
                      winner.teamLogo,
                      winner.region,
                    );
                    const winnerFlag = resolveTeamFlag(winner.teamName, flagLookup, winner.region);
                    const runnersUp = (ed.bestTeam.nominees ?? []).filter(
                      (n) => normalizeKey(n.teamName) !== normalizeKey(winner.teamName),
                    );
                    const isLatest = edIdx === 0;
                    const titleParts: string[] = [];
                    if (winner.stats.worldsTitles > 0) titleParts.push(`${winner.stats.worldsTitles}× Worlds`);
                    if (winner.stats.msiTitles > 0) titleParts.push(`${winner.stats.msiTitles}× MSI`);
                    if (winner.stats.intercontinentalTitles > 0)
                      titleParts.push(`${winner.stats.intercontinentalTitles}× Inter`);
                    if (winner.stats.domesticTitles > 0)
                      titleParts.push(`${winner.stats.domesticTitles}× Local`);

                    return (
                      <div
                        key={`team-ed-${ed.id}`}
                        className={`flex flex-col justify-between gap-4 rounded-xl border p-4 transition-all ${
                          isLatest
                            ? "border-[#d4af37]/55 bg-gradient-to-r from-[#241d10]/90 via-[#151822] to-[#111520] shadow-[0_0_24px_rgba(212,175,55,0.12)]"
                            : "border-white/[0.08] bg-[#111520] hover:border-[#d4af37]/35"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-3">
                          <div className="flex items-center gap-2.5">
                            <span className="rounded-lg border border-[#d4af37]/50 bg-[#251e0f] px-2.5 py-1 font-display text-sm font-black tabular-nums tracking-wider text-[#f5d56e]">
                              {ed.year}
                            </span>
                            <div className="flex items-center gap-1.5 text-xs text-slate-300">
                              <MapPin className="h-3.5 w-3.5 text-[#e5bf52]/80" />
                              <span className="font-medium">{ed.hostCity}</span>
                              {ed.hostCountry ? <CountryFlag code={ed.hostCountry} size="xs" /> : null}
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            {winner.stats.goldenRoad ? (
                              <span className="rounded border border-[#d4af37]/50 bg-[#2a210f] px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-[#f5d56e]">
                                Golden Road
                              </span>
                            ) : null}
                            <span className="rounded border border-white/10 bg-black/35 px-2 py-0.5 font-mono text-[10px] font-bold tabular-nums text-[#e5bf52]">
                              {winner.voteSharePct.toFixed(1)}% votos
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex min-w-0 flex-1 items-center gap-3">
                            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#d4af37]/35 bg-black/40 p-1.5">
                              <TeamLogo team={winnerRef} size={36} />
                            </div>
                            <div className="min-w-0">
                              <div className="font-mono text-[9px] font-bold uppercase tracking-[0.16em] text-[#e5bf52]">
                                Time do Ano {ed.year}
                              </div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                                {winnerFlag ? <CountryFlag code={winnerFlag} size="xs" /> : null}
                                <span className="truncate font-display text-base font-black uppercase tracking-[0.06em] text-white">
                                  {winner.teamName}
                                </span>
                                {winner.region ? (
                                  <span className="font-mono text-[10px] uppercase text-slate-400">
                                    · {winner.region}
                                  </span>
                                ) : null}
                              </div>
                              <div className="mt-1 font-mono text-[10px] text-slate-300">
                                {winner.stats.wins}V-{winner.stats.losses}D ({winner.stats.winRatePct}%)
                                {titleParts.length > 0 ? ` · ${titleParts.join(" · ")}` : ""}
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => onWatchGala(ed)}
                            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#d4af37]/45 bg-[#201a0e] px-3 py-2 font-display text-[11px] font-extrabold uppercase tracking-[0.1em] text-[#f5d56e] transition-all hover:border-[#f5d56e] hover:bg-[#2c2311]"
                          >
                            <Play className="h-3 w-3 fill-current" />
                            Reassistir
                          </button>
                        </div>

                        {runnersUp.length > 0 ? (
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-white/[0.05] pt-2.5 font-mono text-[11px] text-slate-400">
                            {runnersUp[0] ? (
                              <span>
                                <strong className="text-slate-200">2º</strong> {runnersUp[0].teamName} (
                                {runnersUp[0].voteSharePct.toFixed(1)}%)
                              </span>
                            ) : null}
                            {runnersUp[1] ? (
                              <span>
                                <strong className="text-[#e49d67]">3º</strong> {runnersUp[1].teamName} (
                                {runnersUp[1].voteSharePct.toFixed(1)}%)
                              </span>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </section>
            </>
          ) : (
            <>
          {/* 3. PÓDIO HISTÓRICO (TOP 3 MAIORES VENCEDORES DA BOLA DE OURO) */}
          {topThree.length > 0 ? (
            <section>
              <div className="mb-4 flex items-center gap-3">
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#d4af37]/35 bg-[#221c10] text-[#e5bf52]">
                  <Crown className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="font-display text-lg font-extrabold uppercase tracking-[0.12em] text-[#e5bf52] sm:text-xl">
                    Pódio Histórico · Maiores Bolas de Ouro
                  </h3>
                  <p className="text-xs text-slate-400">
                    Os 3 maiores ícones da premiação de Melhor Jogador do Mundo — clique para abrir
                    a ficha completa de carreira.
                  </p>
                </div>
              </div>

              <div
                className={`grid grid-cols-1 gap-4 ${
                  podiumSlots.length === 1
                    ? "mx-auto max-w-md"
                    : podiumSlots.length === 2
                      ? "md:grid-cols-2"
                      : "md:grid-cols-3"
                }`}
              >
                {podiumSlots.map(({ player: p, orderCls, offsetCls }) => {
                  const isFirst = p.rank === 1;
                  const isSecond = p.rank === 2;
                  const teamRef = buildTeamRef(
                    p.latestTeamName,
                    p.latestTeamTag,
                    p.latestTeamLogo,
                    p.latestRegion,
                  );

                  const cardTone = isFirst
                    ? "border-[#d4af37]/80 bg-gradient-to-b from-[#2f2511] via-[#191714] to-[#111520] shadow-[0_0_34px_rgba(212,175,55,0.2)] hover:border-[#f5d56e]"
                    : isSecond
                      ? "border-slate-300/35 bg-gradient-to-b from-[#202633] via-[#151a24] to-[#111520] shadow-[0_10px_28px_-14px_rgba(148,163,184,0.25)] hover:border-slate-300/60"
                      : "border-[#c77943]/40 bg-gradient-to-b from-[#261b14] via-[#17161d] to-[#111520] shadow-[0_10px_28px_-14px_rgba(199,121,67,0.22)] hover:border-[#e49d67]/65";

                  const badgeTone = isFirst
                    ? "bg-gradient-to-r from-[#f5d56e] via-[#d4af37] to-[#b88d22] text-[#0b0e14]"
                    : isSecond
                      ? "bg-gradient-to-r from-slate-100 via-slate-300 to-slate-400 text-[#0b0e14]"
                      : "bg-gradient-to-r from-[#e49d67] via-[#c77943] to-[#9c5728] text-[#0b0e14]";

                  return (
                    <button
                      key={p.ign}
                      type="button"
                      onClick={() =>
                        openPlayerProfile({
                          ign: p.ign,
                          real: p.real,
                          role: p.role,
                          country: p.country,
                          age: p.age,
                          overall: p.peakOverall,
                          teamName: p.latestTeamName,
                          teamTag: p.latestTeamTag,
                          teamLogo: p.latestTeamLogo,
                          region: p.latestRegion,
                        })
                      }
                      className={`group relative flex flex-col items-center rounded-2xl border p-5 text-center transition-all ${cardTone} ${orderCls} ${offsetCls}`}
                    >
                      <div className="mb-4 flex w-full items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-display text-[11px] font-black uppercase tracking-[0.12em] ${badgeTone}`}
                        >
                          {isFirst ? <Crown className="h-3.5 w-3.5" /> : null}#{p.rank}{" "}
                          {isFirst ? "Líder Histórico" : isSecond ? "Vice-Líder" : "3º Lugar"}
                        </span>
                        <span className="rounded border border-white/10 bg-black/35 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-300">
                          OVR {p.peakOverall}
                        </span>
                      </div>

                      <div className="relative mb-3">
                        <PlayerAvatar
                          ign={p.ign}
                          role={p.role}
                          country={p.country}
                          size="lg"
                          highlight={isFirst}
                          className="rounded-xl"
                        />
                        {isFirst ? (
                          <span className="absolute -right-2 -top-2 flex h-7 w-7 items-center justify-center rounded-full border border-[#f5d56e] bg-[#1e170a] text-[#f5d56e] shadow-[0_0_12px_rgba(212,175,55,0.5)]">
                            <Trophy className="h-3.5 w-3.5" />
                          </span>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center justify-center gap-1.5">
                        <span className="font-display text-xl font-black uppercase tracking-[0.06em] text-white transition-colors group-hover:text-[#f5d56e]">
                          {p.ign}
                        </span>
                        {p.country ? <CountryFlag code={p.country} size="sm" /> : null}
                        <span className="rounded border border-[#d4af37]/45 bg-[#251f11] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-[#e5bf52]">
                          {ROLE_LABEL[p.role]}
                        </span>
                      </div>

                      {p.real ? (
                        <div className="mt-0.5 text-[11px] text-slate-400">{p.real}</div>
                      ) : null}

                      <div className="mt-2 inline-flex items-center gap-2 rounded-lg border border-white/[0.07] bg-black/30 px-2.5 py-1">
                        <TeamLogo team={teamRef} size={20} />
                        <span className="max-w-[160px] truncate font-mono text-[11px] font-semibold text-slate-200">
                          {p.latestTeamName}
                        </span>
                        {p.latestRegion ? (
                          <span className="font-mono text-[10px] font-bold uppercase text-slate-400">
                            · {p.latestRegion}
                          </span>
                        ) : null}
                      </div>

                      {/* Troféu Bola de Ouro em destaque */}
                      <div
                        className={`mt-4 flex w-full items-center justify-center gap-2 rounded-xl border px-3 py-2.5 ${
                          p.trophies > 0
                            ? "border-[#d4af37]/45 bg-gradient-to-r from-[#2c2210]/90 via-[#221b0e] to-[#2c2210]/90"
                            : "border-white/[0.07] bg-black/25"
                        }`}
                      >
                        <Trophy
                          className={`h-5 w-5 ${
                            p.trophies > 0 ? "text-[#f5d56e]" : "text-slate-500"
                          }`}
                        />
                        <span
                          className={`font-display text-2xl font-black tabular-nums leading-none ${
                            p.trophies > 0 ? "text-[#f5d56e]" : "text-slate-300"
                          }`}
                        >
                          ×{p.trophies}
                        </span>
                        <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-slate-300">
                          {p.trophies === 1 ? "Bola de Ouro" : "Bolas de Ouro"}
                        </span>
                      </div>

                      {/* Contadores de Pódio e Top 5 */}
                      <div className="mt-3 grid w-full grid-cols-3 gap-1.5 font-mono text-[11px]">
                        <div className="rounded-lg border border-white/[0.06] bg-black/25 px-2 py-1.5">
                          <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                            2º Lugar
                          </div>
                          <div className="mt-0.5 font-display text-sm font-black tabular-nums text-slate-200">
                            {p.secondPlaces}
                          </div>
                        </div>
                        <div className="rounded-lg border border-white/[0.06] bg-black/25 px-2 py-1.5">
                          <div className="text-[9px] font-bold uppercase tracking-wider text-[#d99360]">
                            3º Lugar
                          </div>
                          <div className="mt-0.5 font-display text-sm font-black tabular-nums text-[#e6a473]">
                            {p.thirdPlaces}
                          </div>
                        </div>
                        <div className="rounded-lg border border-white/[0.06] bg-black/25 px-2 py-1.5">
                          <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                            Top 5
                          </div>
                          <div className="mt-0.5 font-display text-sm font-black tabular-nums text-slate-200">
                            {p.topFiveFinishes}
                          </div>
                        </div>
                      </div>

                      {/* Anos Vencidos */}
                      <div className="mt-3 flex min-h-[26px] flex-wrap items-center justify-center gap-1.5">
                        {p.yearsWon.length > 0 ? (
                          p.yearsWon.map((yr) => (
                            <span
                              key={yr}
                              className="rounded-md border border-[#d4af37]/45 bg-[#261e0f] px-2 py-0.5 font-mono text-[10px] font-bold tabular-nums text-[#f5d56e]"
                            >
                              {yr}
                            </span>
                          ))
                        ) : (
                          <span className="font-mono text-[10px] text-slate-500">
                            Pódio em {p.podiumYears.join(", ") || "—"}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          ) : null}

          {/* 4. TABELA COMPLETA · RANKING BOLA DE OURO (MELHOR JOGADOR DO MUNDO) */}
          <section>
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#d4af37]/35 bg-[#221c10] text-[#e5bf52]">
                  <Award className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="font-display text-lg font-extrabold uppercase tracking-[0.12em] text-[#e5bf52] sm:text-xl">
                    Tabela Completa · Ranking Bola de Ouro
                  </h3>
                  <p className="text-xs text-slate-400">
                    Classificação exclusiva do Melhor Jogador do Mundo — desempate por Bolas de
                    Ouro, 2º lugar, 3º lugar, Top 5 e OVR pico.
                  </p>
                </div>
              </div>

              <div className="inline-flex rounded-lg border border-white/10 bg-[#0e1118] p-1 font-mono text-[10px] font-bold uppercase tracking-[0.1em]">
                <button
                  type="button"
                  onClick={() => setFilterMode("all")}
                  className={`rounded-md px-3 py-1.5 transition-colors ${
                    filterMode === "all"
                      ? "bg-[#261f10] text-[#f5d56e] shadow-inner"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Todos ({ranking.length})
                </button>
                <button
                  type="button"
                  onClick={() => setFilterMode("winners")}
                  className={`rounded-md px-3 py-1.5 transition-colors ${
                    filterMode === "winners"
                      ? "bg-[#261f10] text-[#f5d56e] shadow-inner"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Vencedores ({totalWinners})
                </button>
              </div>
            </div>

            <div className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#111520] shadow-[0_14px_38px_-18px_rgba(0,0,0,0.85)]">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[780px] border-collapse text-left">
                  <thead>
                    <tr className="border-b border-white/[0.08] bg-[#0e1118] font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
                      <th className="w-16 px-4 py-3 text-center">#</th>
                      <th className="px-4 py-3">Jogador</th>
                      <th className="px-4 py-3">Clube</th>
                      <th className="px-4 py-3 text-center text-[#e5bf52]">Bolas de Ouro</th>
                      <th className="w-16 px-3 py-3 text-center text-slate-300">2º</th>
                      <th className="w-16 px-3 py-3 text-center text-[#e49d67]">3º</th>
                      <th className="w-20 px-3 py-3 text-center">Top 5</th>
                      <th className="px-4 py-3">Anos Vencidos</th>
                      <th className="w-24 px-4 py-3 text-right">OVR Pico</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {visibleRanking.map((p) => {
                      const isTop1 = p.rank === 1;
                      const teamRef = buildTeamRef(
                        p.latestTeamName,
                        p.latestTeamTag,
                        p.latestTeamLogo,
                        p.latestRegion,
                      );

                      return (
                        <tr
                          key={p.ign}
                          tabIndex={0}
                          role="button"
                          onClick={() =>
                            openPlayerProfile({
                              ign: p.ign,
                              real: p.real,
                              role: p.role,
                              country: p.country,
                              age: p.age,
                              overall: p.peakOverall,
                              teamName: p.latestTeamName,
                              teamTag: p.latestTeamTag,
                              teamLogo: p.latestTeamLogo,
                              region: p.latestRegion,
                            })
                          }
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              openPlayerProfile({
                                ign: p.ign,
                                real: p.real,
                                role: p.role,
                                country: p.country,
                                age: p.age,
                                overall: p.peakOverall,
                                teamName: p.latestTeamName,
                                teamTag: p.latestTeamTag,
                                teamLogo: p.latestTeamLogo,
                                region: p.latestRegion,
                              });
                            }
                          }}
                          className={`group cursor-pointer transition-colors focus:outline-none focus:ring-1 focus:ring-inset focus:ring-[#d4af37]/60 ${
                            isTop1
                              ? "bg-gradient-to-r from-[#28200f]/80 via-[#181614]/65 to-transparent hover:from-[#322712]/90"
                              : "hover:bg-[#171c2a]"
                          }`}
                        >
                          <td className="px-4 py-3">
                            <div className="flex justify-center">
                              <RankBadge rank={p.rank} />
                            </div>
                          </td>

                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <PlayerAvatar
                                ign={p.ign}
                                role={p.role}
                                country={p.country}
                                size="sm"
                                highlight={isTop1}
                              />
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="truncate font-display text-sm font-extrabold uppercase tracking-[0.06em] text-white transition-colors group-hover:text-[#f5d56e]">
                                    {p.ign}
                                  </span>
                                  {p.country ? <CountryFlag code={p.country} size="xs" /> : null}
                                  <span className="rounded border border-[#d4af37]/40 bg-[#251f11] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-[#e5bf52]">
                                    {ROLE_LABEL[p.role]}
                                  </span>
                                  {p.retired ? (
                                    <span className="rounded border border-white/15 bg-white/5 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-slate-400">
                                      Aposentado
                                    </span>
                                  ) : null}
                                </div>
                                {p.real ? (
                                  <div className="mt-0.5 truncate text-[11px] text-slate-400">
                                    {p.real}
                                  </div>
                                ) : null}
                              </div>
                            </div>
                          </td>

                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <TeamLogo team={teamRef} size={20} />
                              <div className="min-w-0">
                                <div className="truncate text-xs font-semibold text-slate-200">
                                  {p.latestTeamName}
                                </div>
                                {p.latestRegion ? (
                                  <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                    {p.latestRegion}
                                  </div>
                                ) : null}
                              </div>
                            </div>
                          </td>

                          <td className="px-4 py-3 text-center">
                            <TrophyPillGroup count={p.trophies} />
                          </td>

                          <td className="px-3 py-3 text-center">
                            {p.secondPlaces > 0 ? (
                              <span className="inline-flex min-w-[28px] items-center justify-center rounded-md border border-slate-300/30 bg-slate-200/10 px-2 py-0.5 font-display text-sm font-black tabular-nums text-slate-200">
                                {p.secondPlaces}
                              </span>
                            ) : (
                              <span className="font-mono text-xs text-slate-600">0</span>
                            )}
                          </td>

                          <td className="px-3 py-3 text-center">
                            {p.thirdPlaces > 0 ? (
                              <span className="inline-flex min-w-[28px] items-center justify-center rounded-md border border-[#c77943]/40 bg-[#c77943]/12 px-2 py-0.5 font-display text-sm font-black tabular-nums text-[#e49d67]">
                                {p.thirdPlaces}
                              </span>
                            ) : (
                              <span className="font-mono text-xs text-slate-600">0</span>
                            )}
                          </td>

                          <td className="px-3 py-3 text-center">
                            <span className="font-mono text-xs font-bold tabular-nums text-slate-300">
                              {p.topFiveFinishes}
                            </span>
                          </td>

                          <td className="px-4 py-3">
                            {p.yearsWon.length > 0 ? (
                              <div className="flex flex-wrap gap-1">
                                {p.yearsWon.map((yr) => (
                                  <span
                                    key={yr}
                                    className="rounded border border-[#d4af37]/45 bg-[#241d0f] px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums text-[#f5d56e]"
                                  >
                                    {yr}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span className="font-mono text-xs text-slate-600">—</span>
                            )}
                          </td>

                          <td className="px-4 py-3 text-right">
                            <span
                              className={`font-display text-lg font-black tabular-nums ${
                                p.peakOverall >= 95
                                  ? "text-[#f5d56e]"
                                  : p.peakOverall >= 90
                                    ? "text-slate-100"
                                    : "text-slate-300"
                              }`}
                            >
                              {p.peakOverall}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          {/* 5. GALERIA DE CERIMÔNIAS POR ANO */}
          <section>
            <div className="mb-4 flex items-center gap-3">
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#d4af37]/35 bg-[#221c10] text-[#e5bf52]">
                <Calendar className="h-5 w-5" />
              </span>
              <div>
                <h3 className="font-display text-lg font-extrabold uppercase tracking-[0.12em] text-[#e5bf52] sm:text-xl">
                  Galeria de Cerimônias por Ano ({editions.length})
                </h3>
                <p className="text-xs text-slate-400">
                  Reassista a gala completa de qualquer temporada — incluindo Melhor Liga, Melhor
                  Time, 5 Posições e a entrega da Bola de Ouro.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
              {editions.map((ed, idx) => {
                const winner = ed.worldBestPlayer.winner;
                const winnerKey = normalizeKey(winner.ign);
                const runnersUp = (ed.worldBestPlayer.nominees ?? [])
                  .filter((n) => normalizeKey(n.ign) !== winnerKey)
                  .slice(0, 2);
                const winnerTeamRef = buildTeamRef(
                  winner.teamName,
                  winner.teamTag,
                  winner.teamLogo,
                  winner.region,
                );
                const isLatest = idx === 0;

                return (
                  <div
                    key={ed.id || ed.year}
                    className={`flex flex-col justify-between gap-4 rounded-xl border p-4 transition-all ${
                      isLatest
                        ? "border-[#d4af37]/55 bg-gradient-to-r from-[#241d10]/90 via-[#151822] to-[#111520] shadow-[0_0_24px_rgba(212,175,55,0.12)]"
                        : "border-white/[0.08] bg-[#111520] hover:border-[#d4af37]/35"
                    }`}
                  >
                    {/* Topo: Ano + Cidade-sede + Bandeira */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-3">
                      <div className="flex items-center gap-2.5">
                        <span className="rounded-lg border border-[#d4af37]/50 bg-[#251e0f] px-2.5 py-1 font-display text-sm font-black tabular-nums tracking-wider text-[#f5d56e]">
                          {ed.year}
                        </span>
                        <div className="flex items-center gap-1.5 text-xs text-slate-300">
                          <MapPin className="h-3.5 w-3.5 text-[#e5bf52]/80" />
                          <span className="font-medium">{ed.hostCity}</span>
                          {ed.hostCountry ? <CountryFlag code={ed.hostCountry} size="xs" /> : null}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {winner.stats?.goldenRoad ? (
                          <span className="rounded border border-[#d4af37]/50 bg-[#2a210f] px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-[#f5d56e]">
                            Golden Road
                          </span>
                        ) : null}
                        <span className="rounded border border-white/10 bg-black/35 px-2 py-0.5 font-mono text-[10px] font-bold tabular-nums text-[#e5bf52]">
                          {winner.voteSharePct.toFixed(1)}% votos
                        </span>
                      </div>
                    </div>

                    {/* Vencedor da Bola de Ouro + Ação Reassistir */}
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          openPlayerProfile({
                            ign: winner.ign,
                            real: winner.real,
                            role: winner.role,
                            country: winner.country,
                            age: winner.age,
                            overall: winner.overall,
                            teamName: winner.teamName,
                            teamTag: winner.teamTag,
                            teamLogo: winner.teamLogo,
                            region: winner.region,
                          })
                        }
                        className="group flex min-w-0 flex-1 items-center gap-3 text-left"
                      >
                        <PlayerAvatar
                          ign={winner.ign}
                          role={winner.role}
                          country={winner.country}
                          size="md"
                          highlight
                        />
                        <div className="min-w-0">
                          <div className="font-mono text-[9px] font-bold uppercase tracking-[0.16em] text-[#e5bf52]">
                            Bola de Ouro {ed.year}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                            <span className="truncate font-display text-base font-black uppercase tracking-[0.06em] text-white transition-colors group-hover:text-[#f5d56e]">
                              {winner.ign}
                            </span>
                            {winner.country ? <CountryFlag code={winner.country} size="xs" /> : null}
                            <span className="rounded border border-[#d4af37]/40 bg-[#251f11] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-[#e5bf52]">
                              {ROLE_LABEL[winner.role]}
                            </span>
                          </div>
                          <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-300">
                            <TeamLogo team={winnerTeamRef} size={18} />
                            <span className="truncate">{winner.teamName}</span>
                            {winner.region ? (
                              <span className="font-mono text-[10px] uppercase text-slate-400">
                                · {winner.region}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => onWatchGala(ed)}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#d4af37]/45 bg-[#201a0e] px-3 py-2 font-display text-[11px] font-extrabold uppercase tracking-[0.1em] text-[#f5d56e] transition-all hover:border-[#f5d56e] hover:bg-[#2c2311]"
                      >
                        <Play className="h-3 w-3 fill-current" />
                        Reassistir Cerimônia
                      </button>
                    </div>

                    {/* Pódio secundário daquela edição (2º e 3º do Melhor Jogador do Mundo) */}
                    {runnersUp.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-white/[0.05] pt-2.5 font-mono text-[11px] text-slate-400">
                        {runnersUp[0] ? (
                          <span>
                            <strong className="text-slate-200">2º</strong> {runnersUp[0].ign} (
                            {runnersUp[0].voteSharePct.toFixed(1)}%)
                          </span>
                        ) : null}
                        {runnersUp[1] ? (
                          <span>
                            <strong className="text-[#e49d67]">3º</strong> {runnersUp[1].ign} (
                            {runnersUp[1].voteSharePct.toFixed(1)}%)
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </section>
            </>
          )}
        </>
      )}

      {/* Drawer de Perfil Completo do Jogador */}
      {selectedProfile ? (
        <PlayerProfileDrawer
          player={selectedProfile.player}
          team={selectedProfile.team}
          game="lol"
          onClose={() => setSelectedProfile(null)}
        />
      ) : null}
    </div>
  );
}
