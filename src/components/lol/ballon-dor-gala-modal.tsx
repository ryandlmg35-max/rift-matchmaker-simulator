import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Award,
  BarChart3,
  Check,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Crown,
  Flame,
  Globe,
  HeartHandshake,
  Lock,
  MailOpen,
  Pause,
  Play,
  Quote,
  Shield,
  Sparkles,
  Star,
  Swords,
  Trees,
  Trophy,
  Users,
  X,
  Zap,
} from "lucide-react";
import type {
  BallonDorEdition,
  BallonDorLeagueNominee,
  BallonDorPlayerNominee,
  BallonDorTeamNominee,
  GameId,
  PlayerRole,
  Team,
} from "@/lib/lol/types";
import { OFFICIAL_REGION_LOGOS, detectLeaguePreset } from "@/lib/lol/official-logos";
import { TeamLogo } from "./team-logo";
import { PlayerAvatar } from "./player-avatar";
import { CountryFlag } from "./country-flag";

export interface BallonDorGalaModalProps {
  edition: BallonDorEdition;
  /** Histórico completo de edições para mostrar contagem de Bolas de Ouro do vencedor (ex.: 1ª, 2ª, 3ª Bola de Ouro). */
  history?: BallonDorEdition[];
  onClose: () => void;
  onOpenRanking?: () => void;
}

type ChapterId =
  | "opening"
  | "best_league"
  | "best_team"
  | "role_top"
  | "role_jungle"
  | "role_mid"
  | "role_adc"
  | "role_support"
  | "all_pro_team"
  | "world_top5"
  | "world_top3"
  | "world_winner"
  | "recap";

type ChapterPhase = "nominees" | "revealed" | "single";

interface ChapterDef {
  id: ChapterId;
  shortLabel: string;
  actBadge: string;
  title: string;
  twoPhase: boolean;
  nomineesMs?: number;
  revealedMs?: number;
  singleMs?: number;
  role?: PlayerRole;
}

const CHAPTERS: ChapterDef[] = [
  {
    id: "opening",
    shortLabel: "Abertura",
    actBadge: "TAPETE VERMELHO",
    title: "Cerimônia Oficial · Bola de Ouro",
    twoPhase: false,
    singleMs: 11000,
  },
  {
    id: "best_league",
    shortLabel: "Liga",
    actBadge: "ATO I · CATEGORIA REGIONAL",
    title: "Melhor Liga do Ano",
    twoPhase: true,
    nomineesMs: 6000,
    revealedMs: 10000,
  },
  {
    id: "best_team",
    shortLabel: "Time",
    actBadge: "ATO II · EXCELÊNCIA COLETIVA",
    title: "Melhor Time do Ano",
    twoPhase: true,
    nomineesMs: 6500,
    revealedMs: 11000,
  },
  {
    id: "role_top",
    shortLabel: "TOP",
    actBadge: "ATO III · ROTA SUPERIOR",
    title: "Melhor Top Laner do Ano",
    twoPhase: true,
    nomineesMs: 5500,
    revealedMs: 8500,
    role: "top",
  },
  {
    id: "role_jungle",
    shortLabel: "JG",
    actBadge: "ATO III · SELVA",
    title: "Melhor Jungler do Ano",
    twoPhase: true,
    nomineesMs: 5500,
    revealedMs: 8500,
    role: "jungle",
  },
  {
    id: "role_mid",
    shortLabel: "MID",
    actBadge: "ATO III · ROTA DO MEIO",
    title: "Melhor Mid Laner do Ano",
    twoPhase: true,
    nomineesMs: 5500,
    revealedMs: 8500,
    role: "mid",
  },
  {
    id: "role_adc",
    shortLabel: "ADC",
    actBadge: "ATO III · ROTA INFERIOR",
    title: "Melhor Atirador (ADC) do Ano",
    twoPhase: true,
    nomineesMs: 5500,
    revealedMs: 8500,
    role: "adc",
  },
  {
    id: "role_support",
    shortLabel: "SUP",
    actBadge: "ATO III · SUPORTE",
    title: "Melhor Suporte do Ano",
    twoPhase: true,
    nomineesMs: 5500,
    revealedMs: 8500,
    role: "support",
  },
  {
    id: "all_pro_team",
    shortLabel: "Seleção",
    actBadge: "SELEÇÃO MUNDIAL",
    title: "Seleção do Ano · All-Pro",
    twoPhase: false,
    singleMs: 13000,
  },
  {
    id: "world_top5",
    shortLabel: "Top 5",
    actBadge: "ATO IV · FINALISTAS",
    title: "Bola de Ouro · Posições #5 e #4",
    twoPhase: false,
    singleMs: 12000,
  },
  {
    id: "world_top3",
    shortLabel: "Pódio",
    actBadge: "ATO IV · O PÓDIO FINAL",
    title: "Top 3 Mundial · Envelope Dourado",
    twoPhase: false,
    singleMs: 11000,
  },
  {
    id: "world_winner",
    shortLabel: "Bola de Ouro",
    actBadge: "O GRANDE CLÍMAX",
    title: "Bola de Ouro · Melhor Jogador do Mundo",
    twoPhase: false,
    singleMs: 18000,
  },
  {
    id: "recap",
    shortLabel: "Resumo",
    actBadge: "ENCERRAMENTO",
    title: "Anuário Dourado da Temporada",
    twoPhase: false,
    singleMs: 0,
  },
];

const ROLE_ORDER: PlayerRole[] = ["top", "jungle", "mid", "adc", "support"];

interface RoleMeta {
  label: string;
  short: string;
  tagline: string;
  accent: string;
  softBg: string;
  borderTint: string;
  textTint: string;
}

const ROLE_META: Record<PlayerRole, RoleMeta> = {
  top: {
    label: "Top Laner",
    short: "TOP",
    tagline: "Domínio da ilha, pressão lateral e presença inabalável nas lutas decisivas.",
    accent: "#f59e0b",
    softBg: "rgba(245, 158, 11, 0.12)",
    borderTint: "border-amber-400/40",
    textTint: "text-amber-300",
  },
  jungle: {
    label: "Jungler",
    short: "JG",
    tagline: "Leitura de mapa cirúrgica, controle de objetivos neutros e ritmo implacável.",
    accent: "#10b981",
    softBg: "rgba(16, 185, 129, 0.12)",
    borderTint: "border-emerald-400/40",
    textTint: "text-emerald-300",
  },
  mid: {
    label: "Mid Laner",
    short: "MID",
    tagline: "O coração estratégico do Rift: mecânica letal e frieza sob os holofotes mundiais.",
    accent: "#38bdf8",
    softBg: "rgba(56, 189, 248, 0.12)",
    borderTint: "border-sky-400/40",
    textTint: "text-sky-300",
  },
  adc: {
    label: "Atirador (ADC)",
    short: "ADC",
    tagline: "Posicionamento perfeito e dano cirúrgico nos momentos que definem campeonatos.",
    accent: "#fb7185",
    softBg: "rgba(251, 113, 133, 0.13)",
    borderTint: "border-rose-400/40",
    textTint: "text-rose-300",
  },
  support: {
    label: "Suporte",
    short: "SUP",
    tagline: "Arquitetura de visão, iniciações geniais e a mente por trás das grandes vitórias.",
    accent: "#a78bfa",
    softBg: "rgba(167, 139, 250, 0.13)",
    borderTint: "border-violet-400/40",
    textTint: "text-violet-300",
  },
};

function RoleIcon({ role, className = "h-4 w-4" }: { role: PlayerRole; className?: string }) {
  switch (role) {
    case "top":
      return <Shield className={className} />;
    case "jungle":
      return <Trees className={className} />;
    case "mid":
      return <Flame className={className} />;
    case "adc":
      return <Crosshair className={className} />;
    case "support":
      return <HeartHandshake className={className} />;
  }
}

function toTeamStub(
  teamName: string,
  teamTag?: string,
  teamLogo?: string,
  region?: string,
  game: GameId = "lol",
): Team {
  const fallbackTag =
    teamTag?.trim() ||
    teamName
      .replace(/[^A-Za-z0-9]/g, "")
      .slice(0, 3)
      .toUpperCase() ||
    "PRO";
  return {
    id: `bd-stub-${teamName.toLowerCase().replace(/\s+/g, "-")}`,
    game,
    name: teamName,
    tag: fallbackTag,
    logo: teamLogo,
    region,
  };
}

function resolveLeagueLogo(league: BallonDorLeagueNominee): string | undefined {
  if (league.logo) return league.logo;
  if (OFFICIAL_REGION_LOGOS[league.region]) return OFFICIAL_REGION_LOGOS[league.region];
  if (OFFICIAL_REGION_LOGOS[league.leagueName]) return OFFICIAL_REGION_LOGOS[league.leagueName];
  const preset = detectLeaguePreset(league.leagueName) || detectLeaguePreset(league.region);
  return preset?.logo;
}

function LeagueCrest({
  league,
  size = 56,
  highlight = false,
}: {
  league: BallonDorLeagueNominee;
  size?: number;
  highlight?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const src = resolveLeagueLogo(league);

  useEffect(() => {
    setFailed(false);
  }, [src, league.region]);

  if (src && !failed) {
    return (
      <div
        className={`flex shrink-0 items-center justify-center rounded-xl p-2 ${
          highlight
            ? "border-2 border-[#e5bf52] bg-[#d4af37]/15 shadow-[0_0_28px_rgba(212,175,55,0.35)]"
            : "border border-white/10 bg-black/50"
        }`}
        style={{ width: size, height: size }}
      >
        <img
          src={src}
          alt={league.leagueName}
          onError={() => setFailed(true)}
          className="h-full w-full object-contain"
          loading="lazy"
        />
      </div>
    );
  }

  return (
    <div
      className={`flex shrink-0 items-center justify-center rounded-xl font-display font-black uppercase tracking-wider ${
        highlight
          ? "border-2 border-[#e5bf52] bg-gradient-to-br from-[#d4af37]/30 to-[#7f1d1d]/30 text-[#f5d56e] shadow-[0_0_28px_rgba(212,175,55,0.35)]"
          : "border border-white/15 bg-black/60 text-zinc-200"
      }`}
      style={{ width: size, height: size, fontSize: Math.max(12, size * 0.28) }}
    >
      {(league.region || league.leagueName).slice(0, 4)}
    </div>
  );
}

function countTotalPlayerTitles(p: BallonDorPlayerNominee): number {
  const s = p.stats;
  return (
    s.worldsTitles +
    s.msiTitles +
    s.intercontinentalTitles +
    s.minorIntlTitles +
    s.domesticTitles
  );
}

function countTotalTeamTitles(t: BallonDorTeamNominee): number {
  const s = t.stats;
  return (
    s.worldsTitles +
    s.msiTitles +
    s.intercontinentalTitles +
    s.minorIntlTitles +
    s.domesticTitles
  );
}

function formatWinRate(wins: number, losses: number): number {
  const total = wins + losses;
  if (total <= 0) return 0;
  return Math.round((wins / total) * 100);
}

function formatPct(value: number): string {
  const clamped = Math.max(0, Math.min(100, value));
  return clamped % 1 === 0 ? `${clamped.toFixed(0)}%` : `${clamped.toFixed(1)}%`;
}

function computeCareerBallonDorStats(
  winnerIgn: string,
  currentEdition: BallonDorEdition,
  history: BallonDorEdition[],
): { count: number; years: string[]; label: string } {
  const norm = (s: string) => s.trim().toLowerCase();
  const target = norm(winnerIgn);

  const byKey = new Map<string, BallonDorEdition>();
  for (const ed of history) {
    const key = ed.id || `${ed.game}-${ed.year}`;
    byKey.set(key, ed);
  }
  byKey.set(currentEdition.id || `${currentEdition.game}-${currentEdition.year}`, currentEdition);

  const currentYearNum = Number(currentEdition.year);
  const matchingYears: string[] = [];

  for (const ed of byKey.values()) {
    const edYearNum = Number(ed.year);
    const isUpToCurrent =
      Number.isFinite(currentYearNum) && Number.isFinite(edYearNum)
        ? edYearNum <= currentYearNum
        : true;
    if (!isUpToCurrent) continue;
    if (ed.worldBestPlayer?.winner?.ign && norm(ed.worldBestPlayer.winner.ign) === target) {
      matchingYears.push(ed.year);
    }
  }

  matchingYears.sort((a, b) => Number(a) - Number(b));
  const count = Math.max(1, matchingYears.length);

  let label = "1ª Bola de Ouro da Carreira";
  if (count === 2) label = "Bicampeão da Bola de Ouro · 2×";
  else if (count === 3) label = "Tricampeão da Bola de Ouro · 3× · Imortal";
  else if (count >= 4) label = `${count}× Bola de Ouro · Lenda Eterna`;

  return { count, years: matchingYears, label };
}

function getOrderedWorldFinalists(edition: BallonDorEdition): BallonDorPlayerNominee[] {
  const winner = edition.worldBestPlayer.winner;
  const seen = new Set<string>();
  const ordered: BallonDorPlayerNominee[] = [];

  if (winner) {
    seen.add(winner.ign.trim().toLowerCase());
    ordered.push(winner);
  }

  const rest = [...(edition.worldBestPlayer.nominees || [])]
    .filter((n) => {
      const k = n.ign.trim().toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .sort((a, b) => b.voteSharePct - a.voteSharePct || b.score - a.score);

  return [...ordered, ...rest].slice(0, 5);
}

/** Deterministic non-spoiling podium ordering so Top 3 cards don't reveal who #1 is early. */
function scrambleTop3(top3: BallonDorPlayerNominee[], salt: string): BallonDorPlayerNominee[] {
  const hash = (s: string) => {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  };
  return [...top3].sort((a, b) => hash(`${salt}:${a.ign}`) - hash(`${salt}:${b.ign}`));
}

const CONFETTI_PIECES = Array.from({ length: 42 }, (_, i) => {
  const left = (i * 23.7 + 5) % 98;
  const delay = ((i * 0.17) % 2.8).toFixed(2);
  const duration = (3.4 + ((i * 0.41) % 2.6)).toFixed(2);
  const sizeW = 6 + (i % 5) * 2;
  const sizeH = i % 3 === 0 ? sizeW : sizeW * 2.1;
  const drift = ((i % 7) - 3) * 18;
  const palette = ["#f5d56e", "#d4af37", "#fff4c2", "#b8860b", "#dc2626", "#fde68a"];
  const color = palette[i % palette.length];
  return { id: i, left, delay, duration, sizeW, sizeH, drift, color };
});

const DUST_MOTES = Array.from({ length: 22 }, (_, i) => ({
  id: i,
  left: (i * 19.3 + 4) % 96,
  top: (i * 29.7 + 8) % 90,
  size: 2 + (i % 3),
  delay: ((i * 0.55) % 6).toFixed(2),
  duration: (7 + (i % 5) * 1.8).toFixed(2),
}));

function GoldConfettiShower({ intense = false }: { intense?: boolean }) {
  const pieces = intense ? CONFETTI_PIECES : CONFETTI_PIECES.slice(0, 22);
  return (
    <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden" aria-hidden="true">
      {pieces.map((p) => (
        <span
          key={p.id}
          className="bd-confetti-piece"
          style={{
            left: `${p.left}%`,
            width: `${p.sizeW}px`,
            height: `${p.sizeH}px`,
            backgroundColor: p.color,
            animationDelay: `${p.delay}s`,
            animationDuration: `${p.duration}s`,
            ["--bd-drift" as string]: `${p.drift}px`,
          }}
        />
      ))}
    </div>
  );
}

function TrophyPills({
  worlds,
  msi,
  intercontinental,
  minorIntl,
  domestic,
  goldenRoad,
}: {
  worlds: number;
  msi: number;
  intercontinental: number;
  minorIntl: number;
  domestic: number;
  goldenRoad?: boolean;
}) {
  const items: { label: string; cls: string }[] = [];
  if (goldenRoad) {
    items.push({
      label: "GOLDEN ROAD",
      cls: "border-[#f5d56e]/70 bg-gradient-to-r from-[#d4af37]/30 to-[#b45309]/30 text-[#fef08a] shadow-[0_0_12px_rgba(212,175,55,0.3)]",
    });
  }
  if (worlds > 0) {
    items.push({
      label: worlds > 1 ? `${worlds}× Worlds` : "Campeão Worlds",
      cls: "border-sky-400/50 bg-sky-500/15 text-sky-200",
    });
  }
  if (msi > 0) {
    items.push({
      label: msi > 1 ? `${msi}× MSI` : "Campeão MSI",
      cls: "border-[#e5bf52]/50 bg-[#d4af37]/15 text-[#f5d56e]",
    });
  }
  if (intercontinental > 0) {
    items.push({
      label: `${intercontinental}× Intercontinental`,
      cls: "border-purple-400/40 bg-purple-500/15 text-purple-200",
    });
  }
  if (minorIntl > 0) {
    items.push({
      label: `${minorIntl}× Torneio Intl`,
      cls: "border-cyan-400/35 bg-cyan-500/10 text-cyan-200",
    });
  }
  if (domestic > 0) {
    items.push({
      label: domestic > 1 ? `${domestic}× Regional` : "1× Regional",
      cls: "border-white/15 bg-white/5 text-zinc-200",
    });
  }

  if (items.length === 0) {
    return (
      <span className="inline-flex items-center rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[11px] font-medium text-zinc-400">
        Temporada de Alto Nível
      </span>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {items.map((item) => (
        <span
          key={item.label}
          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider ${item.cls}`}
        >
          <Trophy className="h-3 w-3 shrink-0" />
          {item.label}
        </span>
      ))}
    </div>
  );
}

function VoteShareBar({
  pct,
  isWinner,
  shrouded = false,
  accentColor = "#e5bf52",
  label,
}: {
  pct: number;
  isWinner?: boolean;
  shrouded?: boolean;
  accentColor?: string;
  label?: string;
}) {
  const clamped = Math.max(0, Math.min(100, pct));
  return (
    <div className="w-full">
      <div className="mb-1 flex items-center justify-between text-[11px]">
        <span className="font-mono uppercase tracking-wider text-zinc-400">
          {label ?? (shrouded ? "Votação do Júri · Em Sigilo" : "Votos do Júri")}
        </span>
        <span
          className={`font-mono font-bold ${
            shrouded
              ? "text-zinc-500"
              : isWinner
                ? "text-[#f5d56e]"
                : "text-zinc-300"
          }`}
        >
          {shrouded ? "••• %" : formatPct(clamped)}
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
        {shrouded ? (
          <div className="bd-shroud-bar h-full w-full rounded-full" />
        ) : (
          <div
            className="bd-bar-grow h-full rounded-full transition-all duration-700"
            style={{
              width: `${Math.max(4, clamped)}%`,
              background: isWinner
                ? "linear-gradient(90deg, #b8860b 0%, #e5bf52 55%, #fff1b8 100%)"
                : `linear-gradient(90deg, ${accentColor}66, ${accentColor}cc)`,
              boxShadow: isWinner ? "0 0 14px rgba(229,191,82,0.55)" : "none",
            }}
          />
        )}
      </div>
    </div>
  );
}

export function BallonDorGalaModal({
  edition,
  history = [],
  onClose,
  onOpenRanking,
}: BallonDorGalaModalProps) {
  const [mounted, setMounted] = useState(false);
  const [chapterIdx, setChapterIdx] = useState(0);
  const [phase, setPhase] = useState<ChapterPhase>("single");
  const [isPlaying, setIsPlaying] = useState(true);
  const [speed, setSpeed] = useState<1 | 1.5>(1);
  const [elapsedMs, setElapsedMs] = useState(0);

  const stageScrollRef = useRef<HTMLDivElement | null>(null);
  const activeStepRef = useRef<HTMLButtonElement | null>(null);

  const chapter = CHAPTERS[chapterIdx] ?? CHAPTERS[0];

  const currentStepDurationMs = useMemo(() => {
    const base = chapter.twoPhase
      ? phase === "nominees"
        ? (chapter.nomineesMs ?? 5500)
        : (chapter.revealedMs ?? 9000)
      : (chapter.singleMs ?? 0);
    if (base <= 0) return 0;
    return Math.round(base / speed);
  }, [chapter, phase, speed]);

  const worldFinalists = useMemo(() => getOrderedWorldFinalists(edition), [edition]);
  const worldWinner = worldFinalists[0] ?? edition.worldBestPlayer.winner;
  const worldTop3Scrambled = useMemo(
    () => scrambleTop3(worldFinalists.slice(0, 3), `${edition.id}-${edition.year}`),
    [worldFinalists, edition.id, edition.year],
  );
  const careerBallonDor = useMemo(
    () => computeCareerBallonDorStats(worldWinner.ign, edition, history),
    [worldWinner.ign, edition, history],
  );

  // SSR-safe mount & body scroll lock
  useEffect(() => {
    setMounted(true);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  // Scroll stage back to top on chapter change & keep active stepper pill visible
  useEffect(() => {
    if (stageScrollRef.current) {
      stageScrollRef.current.scrollTo({ top: 0, behavior: "smooth" });
    }
    activeStepRef.current?.scrollIntoView({
      behavior: "smooth",
      inline: "center",
      block: "nearest",
    });
  }, [chapterIdx]);

  const jumpToChapter = useCallback((idx: number) => {
    const safeIdx = Math.max(0, Math.min(CHAPTERS.length - 1, idx));
    const target = CHAPTERS[safeIdx];
    setChapterIdx(safeIdx);
    setPhase(target.twoPhase ? "nominees" : "single");
    setElapsedMs(0);
    if (safeIdx === CHAPTERS.length - 1) {
      setIsPlaying(false);
    }
  }, []);

  const revealCurrentEnvelope = useCallback(() => {
    if (chapter.twoPhase && phase === "nominees") {
      setPhase("revealed");
      setElapsedMs(0);
    } else if (chapter.id === "world_top3") {
      jumpToChapter(chapterIdx + 1);
    }
  }, [chapter.id, chapter.twoPhase, chapterIdx, jumpToChapter, phase]);

  const handleNext = useCallback(() => {
    if (chapter.twoPhase && phase === "nominees") {
      setPhase("revealed");
      setElapsedMs(0);
      return;
    }
    if (chapterIdx < CHAPTERS.length - 1) {
      jumpToChapter(chapterIdx + 1);
    }
  }, [chapter.twoPhase, chapterIdx, jumpToChapter, phase]);

  const handlePrev = useCallback(() => {
    if (chapter.twoPhase && phase === "revealed") {
      setPhase("nominees");
      setElapsedMs(0);
      return;
    }
    if (chapterIdx > 0) {
      jumpToChapter(chapterIdx - 1);
    }
  }, [chapter.twoPhase, chapterIdx, jumpToChapter, phase]);

  // Auto-play progression timer
  useEffect(() => {
    if (!mounted || !isPlaying || currentStepDurationMs <= 0) return;
    const tickMs = 50;
    const timer = window.setInterval(() => {
      setElapsedMs((prev) => prev + tickMs);
    }, tickMs);
    return () => window.clearInterval(timer);
  }, [mounted, isPlaying, currentStepDurationMs]);

  useEffect(() => {
    if (!isPlaying || currentStepDurationMs <= 0) return;
    if (elapsedMs < currentStepDurationMs) return;

    if (chapter.twoPhase && phase === "nominees") {
      setPhase("revealed");
      setElapsedMs(0);
    } else if (chapterIdx < CHAPTERS.length - 1) {
      const nextIdx = chapterIdx + 1;
      const nextChap = CHAPTERS[nextIdx];
      setChapterIdx(nextIdx);
      setPhase(nextChap.twoPhase ? "nominees" : "single");
      setElapsedMs(0);
      if (nextIdx === CHAPTERS.length - 1) {
        setIsPlaying(false);
      }
    } else {
      setIsPlaying(false);
    }
  }, [elapsedMs, currentStepDurationMs, isPlaying, chapter.twoPhase, phase, chapterIdx]);

  // Keyboard shortcuts: ArrowRight / Enter = advance, ArrowLeft = back, Space = play/pause, Escape = close
  useEffect(() => {
    if (!mounted) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === "ArrowRight") {
        e.preventDefault();
        handleNext();
        return;
      }
      if (e.key === "Enter") {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === "BUTTON" || tag === "A") return;
        e.preventDefault();
        handleNext();
        return;
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        handlePrev();
        return;
      }
      if (e.code === "Space" || e.key === " ") {
        e.preventDefault();
        setIsPlaying((p) => {
          if (!p && chapterIdx === CHAPTERS.length - 1) {
            jumpToChapter(0);
            return true;
          }
          return !p;
        });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mounted, onClose, handleNext, handlePrev, chapterIdx, jumpToChapter]);

  if (!mounted || typeof document === "undefined") return null;

  const stepProgressPct =
    currentStepDurationMs > 0
      ? Math.min(100, Math.max(0, (elapsedMs / currentStepDurationMs) * 100))
      : 100;

  const overallProgressPct = ((chapterIdx + (phase === "revealed" ? 0.5 : 0)) / (CHAPTERS.length - 1)) * 100;

  const remainingSeconds =
    currentStepDurationMs > 0
      ? Math.max(0, Math.ceil((currentStepDurationMs - elapsedMs) / 1000))
      : 0;

  const isRevealCelebration =
    (chapter.twoPhase && phase === "revealed") || chapter.id === "world_winner";
  const isGrandClimax = chapter.id === "world_winner";

  const activeRoleMeta = chapter.role ? ROLE_META[chapter.role] : null;
  const stageKey = `${chapter.id}-${phase}`;

  const renderOpening = () => (
    <div key={stageKey} className="bd-stage-enter mx-auto flex max-w-5xl flex-col items-center text-center">
      {/* Ornate Golden Crest */}
      <div className="relative mb-6 flex items-center justify-center">
        <div className="bd-rays-slow pointer-events-none absolute h-56 w-56 rounded-full opacity-35" />
        <div className="relative flex h-28 w-28 sm:h-32 sm:w-32 items-center justify-center rounded-full border-2 border-[#e5bf52]/80 bg-gradient-to-b from-[#2b2109] via-[#120e07] to-[#080706] shadow-[0_0_60px_rgba(212,175,55,0.4)]">
          <div className="absolute inset-1.5 rounded-full border border-[#d4af37]/35" />
          <Trophy className="h-14 w-14 sm:h-16 sm:w-16 text-[#f5d56e] drop-shadow-[0_0_18px_rgba(245,213,110,0.65)]" />
          <Sparkles className="absolute -top-2 -right-2 h-6 w-6 text-[#fef08a] animate-pulse" />
        </div>
      </div>

      <div className="inline-flex items-center gap-2 rounded-full border border-[#d4af37]/40 bg-[#d4af37]/10 px-4 py-1 text-[11px] font-bold uppercase tracking-[0.28em] text-[#f5d56e]">
        <span>CERIMÔNIA OFICIAL DE GALA</span>
        <span className="h-1 w-1 rounded-full bg-[#e5bf52]" />
        <span>TEMPORADA {edition.year}</span>
      </div>

      <h1 className="mt-4 bg-gradient-to-b from-[#fff7d6] via-[#f5d56e] to-[#b8860b] bg-clip-text font-display text-4xl font-black uppercase tracking-tight text-transparent sm:text-6xl lg:text-7xl drop-shadow-[0_6px_28px_rgba(212,175,55,0.28)]">
        BOLA DE OURO {edition.year}
      </h1>

      <div className="mt-3 flex flex-wrap items-center justify-center gap-2.5 text-sm text-zinc-300">
        <span className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-black/50 px-3 py-1.5 font-medium">
          <CountryFlag code={edition.hostCountry} size="sm" />
          <span className="text-zinc-100">{edition.hostCity}</span>
        </span>
        <span className="text-zinc-600">·</span>
        <span className="font-mono text-xs uppercase tracking-[0.2em] text-[#e5bf52]/90">
          LoL Esports Global Awards
        </span>
      </div>

      <p className="mt-5 max-w-2xl text-sm leading-relaxed text-zinc-300 sm:text-base">
        A noite mais aguardada do calendário competitivo chegou. Diante das maiores lendas do
        cenário mundial, celebramos a excelência absoluta de <strong className="text-[#f5d56e]">{edition.year}</strong> — da
        liga dominante e do clube campeão às cinco rotas da Seleção Mundial, culminando na entrega do
        troféu supremo: a <strong className="text-[#f5d56e]">Bola de Ouro</strong>.
      </p>

      {/* 4 Grand Category Preview Cards */}
      <div className="mt-8 grid w-full grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            act: "Ato I",
            title: "Melhor Liga do Ano",
            desc: "A região que impôs respeito no palco internacional.",
            icon: Globe,
            targetIdx: 1,
          },
          {
            act: "Ato II",
            title: "Melhor Time do Ano",
            desc: "A dinastia coletiva que dominou a temporada.",
            icon: Shield,
            targetIdx: 2,
          },
          {
            act: "Ato III",
            title: "Seleção das 5 Rotas",
            desc: "TOP · JG · MID · ADC · SUP — os mestres de cada posição.",
            icon: Swords,
            targetIdx: 3,
          },
          {
            act: "Ato IV",
            title: "Melhor Jogador do Mundo",
            desc: "O troféu máximo. A imortalidade da Bola de Ouro.",
            icon: Crown,
            targetIdx: 9,
            featured: true,
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.title}
              type="button"
              onClick={() => jumpToChapter(card.targetIdx)}
              className={`group relative flex flex-col items-start rounded-xl border p-4 text-left transition-all duration-300 hover:-translate-y-0.5 ${
                card.featured
                  ? "border-[#e5bf52]/60 bg-gradient-to-br from-[#d4af37]/20 via-[#1a1408]/90 to-[#2b0b0e]/80 shadow-[0_0_30px_rgba(212,175,55,0.18)] hover:border-[#f5d56e]"
                  : "border-white/10 bg-[#0d0d11]/85 hover:border-[#d4af37]/50 hover:bg-[#14120c]"
              }`}
            >
              <div className="flex w-full items-center justify-between">
                <span
                  className={`font-mono text-[10px] font-bold uppercase tracking-[0.22em] ${
                    card.featured ? "text-[#f5d56e]" : "text-[#d4af37]/80"
                  }`}
                >
                  {card.act}
                </span>
                <Icon
                  className={`h-4 w-4 transition-transform group-hover:scale-110 ${
                    card.featured ? "text-[#f5d56e]" : "text-zinc-400 group-hover:text-[#e5bf52]"
                  }`}
                />
              </div>
              <h3 className="mt-2 font-display text-lg font-bold uppercase tracking-wide text-zinc-100">
                {card.title}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-zinc-400">{card.desc}</p>
            </button>
          );
        })}
      </div>

      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={handleNext}
          className="bd-shimmer-btn inline-flex items-center gap-2.5 rounded-xl border border-[#f5d56e] bg-gradient-to-r from-[#b8860b] via-[#e5bf52] to-[#c9971c] px-6 py-3 font-display text-sm font-black uppercase tracking-[0.16em] text-[#090806] shadow-[0_0_30px_rgba(212,175,55,0.45)] transition-transform hover:scale-[1.02] active:scale-[0.98]"
        >
          <Sparkles className="h-4 w-4" />
          Iniciar Cerimônia · Ato I
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );

  const renderBestLeague = () => {
    const { winner, nominees } = edition.bestLeague;
    const isRevealed = phase === "revealed";
    const list = nominees.length > 0 ? nominees : [winner];

    return (
      <div key={stageKey} className="bd-stage-enter mx-auto max-w-5xl">
        <div className="text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-[#d4af37]/40 bg-[#d4af37]/10 px-3.5 py-1 font-mono text-[11px] font-bold uppercase tracking-[0.24em] text-[#f5d56e]">
            <Globe className="h-3.5 w-3.5" />
            {chapter.actBadge}
          </span>
          <h2 className="mt-3 font-display text-3xl font-black uppercase tracking-tight text-zinc-50 sm:text-5xl">
            Melhor Liga do Ano
          </h2>
          <p className="mt-1.5 text-sm text-zinc-400">
            {isRevealed
              ? `O júri internacional consagrou a liga mais dominante de ${edition.year}.`
              : "Conheça as ligas indicadas pelo desempenho coletivo nos torneios internacionais."}
          </p>
        </div>

        {!isRevealed ? (
          <div className="mt-7">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {list.map((lg, idx) => (
                <div
                  key={`${lg.region}-${lg.leagueName}-${idx}`}
                  className="group relative flex flex-col justify-between rounded-2xl border border-[#d4af37]/25 bg-gradient-to-b from-[#15130f]/95 to-[#0b0b0f]/95 p-5 shadow-lg transition-all hover:border-[#e5bf52]/60"
                >
                  <div>
                    <div className="flex items-center gap-3.5">
                      <LeagueCrest league={lg} size={58} />
                      <div className="min-w-0">
                        <span className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#d4af37]">
                          Indicado #{idx + 1}
                        </span>
                        <h3 className="truncate font-display text-2xl font-black uppercase tracking-wide text-zinc-100">
                          {lg.leagueName}
                        </h3>
                        <p className="font-mono text-xs text-zinc-400">Região · {lg.region}</p>
                      </div>
                    </div>

                    <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-white/5 bg-black/40 p-2.5 text-center">
                      <div>
                        <div className="font-display text-lg font-bold text-[#f5d56e]">
                          {lg.stats.intlTitles}
                        </div>
                        <div className="text-[10px] uppercase tracking-wider text-zinc-400">
                          Títulos Intl
                        </div>
                      </div>
                      <div>
                        <div className="font-display text-lg font-bold text-zinc-100">
                          {lg.stats.intlFinals}
                        </div>
                        <div className="text-[10px] uppercase tracking-wider text-zinc-400">
                          Finais Intl
                        </div>
                      </div>
                      <div>
                        <div className="font-display text-lg font-bold text-emerald-300">
                          {Math.round(lg.stats.intlWinRatePct)}%
                        </div>
                        <div className="text-[10px] uppercase tracking-wider text-zinc-400">
                          Winrate
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4">
                    <VoteShareBar pct={lg.voteSharePct} shrouded />
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-7 flex justify-center">
              <button
                type="button"
                onClick={revealCurrentEnvelope}
                className="bd-envelope-pulse inline-flex items-center gap-2.5 rounded-xl border border-[#f5d56e] bg-gradient-to-r from-[#a67c00] via-[#e5bf52] to-[#b8860b] px-6 py-3 font-display text-sm font-black uppercase tracking-[0.16em] text-[#0b0906] shadow-[0_0_32px_rgba(212,175,55,0.45)] transition-transform hover:scale-[1.03]"
              >
                <MailOpen className="h-4 w-4" />
                Abrir Envelope · Revelar Melhor Liga
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-7 space-y-6">
            {/* Winner Showcase */}
            <div className="bd-winner-card relative overflow-hidden rounded-2xl border-2 border-[#e5bf52]/80 bg-gradient-to-br from-[#231b09] via-[#110f0c] to-[#1a090d] p-6 sm:p-8 shadow-[0_0_60px_rgba(212,175,55,0.28)]">
              <div className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full bg-[#d4af37]/20 blur-3xl" />
              <div className="relative flex flex-col items-center gap-6 md:flex-row md:items-center">
                <div className="relative flex flex-col items-center">
                  <LeagueCrest league={winner} size={108} highlight />
                  <span className="mt-3 inline-flex items-center gap-1 rounded-full border border-[#f5d56e]/60 bg-[#d4af37]/20 px-3 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#fef08a]">
                    <Crown className="h-3 w-3" /> Vencedora {edition.year}
                  </span>
                </div>

                <div className="flex-1 text-center md:text-left">
                  <div className="font-mono text-xs font-bold uppercase tracking-[0.26em] text-[#e5bf52]">
                    🏆 MELHOR LIGA DO MUNDO · {winner.region}
                  </div>
                  <h3 className="mt-1 bg-gradient-to-r from-[#fff8dc] via-[#f5d56e] to-[#d4af37] bg-clip-text font-display text-4xl font-black uppercase tracking-tight text-transparent sm:text-5xl">
                    {winner.leagueName}
                  </h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-zinc-200">{winner.highlight}</p>

                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2 md:justify-start">
                    {winner.stats.worldsTitle ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-sky-400/50 bg-sky-500/15 px-3 py-1 text-xs font-bold text-sky-200">
                        <Trophy className="h-3.5 w-3.5" /> Título do Worlds
                      </span>
                    ) : null}
                    {winner.stats.msiTitle ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-[#e5bf52]/50 bg-[#d4af37]/15 px-3 py-1 text-xs font-bold text-[#f5d56e]">
                        <Trophy className="h-3.5 w-3.5" /> Título do MSI
                      </span>
                    ) : null}
                    {winner.stats.topTeamName ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-semibold text-zinc-200">
                        <Star className="h-3.5 w-3.5 text-[#f5d56e]" /> Principal Clube:{" "}
                        <strong className="text-white">{winner.stats.topTeamName}</strong>
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>

              {/* Stats Grid */}
              <div className="relative mt-6 grid grid-cols-2 gap-3 border-t border-[#d4af37]/25 pt-5 sm:grid-cols-4">
                {[
                  { label: "Títulos Internacionais", value: String(winner.stats.intlTitles) },
                  { label: "Finais Internacionais", value: String(winner.stats.intlFinals) },
                  {
                    label: "Aproveitamento Intl",
                    value: `${Math.round(winner.stats.intlWinRatePct)}%`,
                  },
                  { label: "Equipes Ativas", value: String(winner.stats.activeTeams) },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-xl border border-white/10 bg-black/45 p-3 text-center"
                  >
                    <div className="font-display text-2xl font-black text-[#f5d56e]">
                      {stat.value}
                    </div>
                    <div className="mt-0.5 text-[11px] uppercase tracking-wider text-zinc-400">
                      {stat.label}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Jury Vote Breakdown */}
            <div className="rounded-2xl border border-white/10 bg-[#0d0d11]/90 p-5">
              <div className="mb-3.5 flex items-center justify-between">
                <span className="font-mono text-xs font-bold uppercase tracking-[0.2em] text-[#e5bf52]">
                  Apuração Oficial do Júri
                </span>
                <span className="font-mono text-[11px] text-zinc-400">
                  {list.length} Ligas Indicadas
                </span>
              </div>
              <div className="space-y-3">
                {list.map((lg, i) => {
                  const isWin =
                    lg.leagueName === winner.leagueName && lg.region === winner.region;
                  return (
                    <div key={`${lg.leagueName}-${i}`} className="flex items-center gap-3">
                      <span
                        className={`w-6 text-center font-mono text-xs font-bold ${
                          isWin ? "text-[#f5d56e]" : "text-zinc-500"
                        }`}
                      >
                        #{i + 1}
                      </span>
                      <LeagueCrest league={lg} size={34} highlight={isWin} />
                      <div className="min-w-0 flex-1">
                        <VoteShareBar
                          pct={lg.voteSharePct}
                          isWinner={isWin}
                          label={`${lg.leagueName} (${lg.region})`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderBestTeam = () => {
    const { winner, nominees } = edition.bestTeam;
    const isRevealed = phase === "revealed";
    const list = (nominees.length > 0 ? nominees : [winner]).slice(0, 4);

    return (
      <div key={stageKey} className="bd-stage-enter mx-auto max-w-5xl">
        <div className="text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-[#d4af37]/40 bg-[#d4af37]/10 px-3.5 py-1 font-mono text-[11px] font-bold uppercase tracking-[0.24em] text-[#f5d56e]">
            <Shield className="h-3.5 w-3.5" />
            {chapter.actBadge}
          </span>
          <h2 className="mt-3 font-display text-3xl font-black uppercase tracking-tight text-zinc-50 sm:text-5xl">
            Melhor Time do Ano
          </h2>
          <p className="mt-1.5 text-sm text-zinc-400">
            {isRevealed
              ? `O clube que escreveu seu nome na história competitiva de ${edition.year}.`
              : "Os quatro grandes clubes finalistas que definiram o mais alto nível da temporada."}
          </p>
        </div>

        {!isRevealed ? (
          <div className="mt-7">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {list.map((tm, idx) => (
                <div
                  key={`${tm.teamName}-${idx}`}
                  className="flex flex-col justify-between rounded-2xl border border-[#d4af37]/25 bg-gradient-to-b from-[#15130f]/95 to-[#0b0b0f]/95 p-5 shadow-lg transition-all hover:border-[#e5bf52]/60"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3.5">
                        <div className="rounded-xl border border-white/10 bg-black/55 p-2">
                          <TeamLogo
                            team={toTeamStub(
                              tm.teamName,
                              tm.teamTag,
                              tm.teamLogo,
                              tm.region,
                              edition.game,
                            )}
                            size={52}
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#d4af37]">
                              Finalista #{idx + 1}
                            </span>
                            {tm.region ? (
                              <span className="rounded border border-white/10 bg-white/5 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-zinc-300">
                                {tm.region}
                              </span>
                            ) : null}
                          </div>
                          <h3 className="mt-0.5 truncate font-display text-2xl font-black uppercase tracking-wide text-zinc-100">
                            {tm.teamName}
                          </h3>
                          <div className="mt-0.5 font-mono text-xs text-zinc-400">
                            {tm.stats.wins}V – {tm.stats.losses}D ·{" "}
                            <span className="text-emerald-300">
                              {Math.round(tm.stats.winRatePct)}% WR
                            </span>
                          </div>
                        </div>
                      </div>

                      {tm.stats.goldenRoad ? (
                        <span className="shrink-0 rounded-full border border-[#f5d56e]/60 bg-[#d4af37]/20 px-2.5 py-1 font-mono text-[10px] font-black uppercase tracking-wider text-[#fef08a]">
                          GOLDEN ROAD
                        </span>
                      ) : null}
                    </div>

                    <div className="mt-3.5">
                      <TrophyPills
                        worlds={tm.stats.worldsTitles}
                        msi={tm.stats.msiTitles}
                        intercontinental={tm.stats.intercontinentalTitles}
                        minorIntl={tm.stats.minorIntlTitles}
                        domestic={tm.stats.domesticTitles}
                      />
                    </div>
                  </div>

                  <div className="mt-4">
                    <VoteShareBar pct={tm.voteSharePct} shrouded />
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-7 flex justify-center">
              <button
                type="button"
                onClick={revealCurrentEnvelope}
                className="bd-envelope-pulse inline-flex items-center gap-2.5 rounded-xl border border-[#f5d56e] bg-gradient-to-r from-[#a67c00] via-[#e5bf52] to-[#b8860b] px-6 py-3 font-display text-sm font-black uppercase tracking-[0.16em] text-[#0b0906] shadow-[0_0_32px_rgba(212,175,55,0.45)] transition-transform hover:scale-[1.03]"
              >
                <MailOpen className="h-4 w-4" />
                Abrir Envelope · Revelar Melhor Time
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-7 space-y-6">
            <div className="bd-winner-card relative overflow-hidden rounded-2xl border-2 border-[#e5bf52]/85 bg-gradient-to-br from-[#261c08] via-[#110f0c] to-[#1e090d] p-6 sm:p-8 shadow-[0_0_65px_rgba(212,175,55,0.3)]">
              <div className="pointer-events-none absolute -top-28 -right-24 h-72 w-72 rounded-full bg-[#d4af37]/25 blur-3xl" />

              <div className="relative flex flex-col items-center gap-6 md:flex-row">
                <div className="relative flex flex-col items-center">
                  <div className="relative rounded-2xl border-2 border-[#f5d56e] bg-black/60 p-4 shadow-[0_0_40px_rgba(229,191,82,0.38)]">
                    <TeamLogo
                      team={toTeamStub(
                        winner.teamName,
                        winner.teamTag,
                        winner.teamLogo,
                        winner.region,
                        edition.game,
                      )}
                      size={96}
                    />
                    <div className="absolute -top-3 -right-3 flex h-8 w-8 items-center justify-center rounded-full border border-[#fff3c4] bg-[#e5bf52] text-[#0b0906] shadow-lg">
                      <Crown className="h-4 w-4" />
                    </div>
                  </div>
                  {winner.region ? (
                    <span className="mt-3 rounded-full border border-[#d4af37]/50 bg-[#d4af37]/15 px-3 py-0.5 font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-[#f5d56e]">
                      {winner.region}
                    </span>
                  ) : null}
                </div>

                <div className="flex-1 text-center md:text-left">
                  <div className="font-mono text-xs font-bold uppercase tracking-[0.25em] text-[#e5bf52]">
                    🏆 CLUBE DO ANO · {edition.year}
                  </div>
                  <h3 className="mt-1 bg-gradient-to-r from-[#fff8dc] via-[#f5d56e] to-[#d4af37] bg-clip-text font-display text-4xl font-black uppercase tracking-tight text-transparent sm:text-5xl">
                    {winner.teamName}
                  </h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-zinc-200">{winner.highlight}</p>

                  <div className="mt-4 flex flex-wrap justify-center gap-2 md:justify-start">
                    <TrophyPills
                      worlds={winner.stats.worldsTitles}
                      msi={winner.stats.msiTitles}
                      intercontinental={winner.stats.intercontinentalTitles}
                      minorIntl={winner.stats.minorIntlTitles}
                      domestic={winner.stats.domesticTitles}
                      goldenRoad={winner.stats.goldenRoad}
                    />
                  </div>
                </div>
              </div>

              {/* Championship Roster Tags */}
              {winner.rosterIgns && winner.rosterIgns.length > 0 ? (
                <div className="relative mt-6 rounded-xl border border-[#d4af37]/25 bg-black/45 p-4">
                  <div className="mb-2.5 flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-[0.22em] text-[#e5bf52]">
                    <Users className="h-3.5 w-3.5" />
                    Escalação Campeã da Temporada
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {winner.rosterIgns.map((ign, idx) => (
                      <span
                        key={`${ign}-${idx}`}
                        className="inline-flex items-center gap-2 rounded-lg border border-[#d4af37]/35 bg-[#19150c] px-3 py-1.5 font-display text-sm font-bold tracking-wide text-zinc-100"
                      >
                        <span className="font-mono text-[10px] font-bold text-[#e5bf52]">
                          {ROLE_ORDER[idx] ? ROLE_META[ROLE_ORDER[idx]].short : `P${idx + 1}`}
                        </span>
                        {ign}
                      </span>
                    ))}
                  </div>
                </div>
              ) : null}

              {/* Team Trophy Shelf & Record */}
              <div className="relative mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  { label: "Campanha", value: `${winner.stats.wins}V–${winner.stats.losses}D` },
                  { label: "Winrate Anual", value: `${Math.round(winner.stats.winRatePct)}%` },
                  { label: "Total de Títulos", value: String(countTotalTeamTitles(winner)) },
                  { label: "Votos do Júri", value: formatPct(winner.voteSharePct) },
                ].map((s) => (
                  <div
                    key={s.label}
                    className="rounded-xl border border-white/10 bg-black/45 p-3 text-center"
                  >
                    <div className="font-display text-2xl font-black text-[#f5d56e]">{s.value}</div>
                    <div className="mt-0.5 text-[11px] uppercase tracking-wider text-zinc-400">
                      {s.label}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Vote Breakdown */}
            <div className="rounded-2xl border border-white/10 bg-[#0d0d11]/90 p-5">
              <div className="mb-3.5 font-mono text-xs font-bold uppercase tracking-[0.2em] text-[#e5bf52]">
                Votação Final · Melhor Time do Ano
              </div>
              <div className="space-y-3">
                {list.map((tm, i) => {
                  const isWin = tm.teamName === winner.teamName;
                  return (
                    <div key={`${tm.teamName}-${i}`} className="flex items-center gap-3">
                      <span
                        className={`w-6 text-center font-mono text-xs font-bold ${
                          isWin ? "text-[#f5d56e]" : "text-zinc-500"
                        }`}
                      >
                        #{i + 1}
                      </span>
                      <TeamLogo
                        team={toTeamStub(
                          tm.teamName,
                          tm.teamTag,
                          tm.teamLogo,
                          tm.region,
                          edition.game,
                        )}
                        size={30}
                      />
                      <div className="min-w-0 flex-1">
                        <VoteShareBar
                          pct={tm.voteSharePct}
                          isWinner={isWin}
                          label={`${tm.teamName}${tm.region ? ` · ${tm.region}` : ""}`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderRoleChapter = (role: PlayerRole) => {
    const roleData = edition.bestByRole[role];
    const meta = ROLE_META[role];
    const isRevealed = phase === "revealed";
    const winner = roleData?.winner;
    const nominees = (roleData?.nominees?.length ? roleData.nominees : winner ? [winner] : []).slice(
      0,
      3,
    );

    if (!winner) {
      return (
        <div key={stageKey} className="py-12 text-center text-zinc-400">
          Sem dados registrados para {meta.label}.
        </div>
      );
    }

    return (
      <div key={stageKey} className="bd-stage-enter mx-auto max-w-5xl">
        <div className="text-center">
          <span
            className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1 font-mono text-[11px] font-bold uppercase tracking-[0.24em] ${meta.borderTint} ${meta.textTint}`}
            style={{ backgroundColor: meta.softBg }}
          >
            <RoleIcon role={role} className="h-3.5 w-3.5" />
            {chapter.actBadge}
          </span>
          <h2 className="mt-3 font-display text-3xl font-black uppercase tracking-tight text-zinc-50 sm:text-5xl">
            Melhor {meta.label}
          </h2>
          <p className="mt-1.5 text-sm text-zinc-400">{meta.tagline}</p>
        </div>

        {!isRevealed ? (
          <div className="mt-7">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {nominees.map((player, idx) => (
                <div
                  key={`${player.ign}-${idx}`}
                  className="flex flex-col justify-between rounded-2xl border border-white/10 bg-gradient-to-b from-[#141318]/95 to-[#0a0a0e]/95 p-5 shadow-xl transition-all hover:border-[#e5bf52]/50"
                  style={{
                    boxShadow: `inset 0 1px 0 ${meta.accent}33`,
                  }}
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-zinc-400">
                        Indicado #{idx + 1}
                      </span>
                      <span className="rounded-md border border-[#d4af37]/35 bg-[#d4af37]/10 px-2 py-0.5 font-mono text-xs font-black text-[#f5d56e]">
                        OVR {Math.round(player.overall)}
                      </span>
                    </div>

                    <div className="mt-4 flex flex-col items-center text-center">
                      <PlayerAvatar
                        ign={player.ign}
                        role={player.role}
                        country={player.country}
                        size="lg"
                      />
                      <div className="mt-3 flex items-center gap-2">
                        <CountryFlag code={player.country} size="sm" />
                        <h3 className="font-display text-2xl font-black uppercase tracking-wide text-zinc-50">
                          {player.ign}
                        </h3>
                      </div>
                      {player.real ? (
                        <p className="text-xs text-zinc-400">{player.real}</p>
                      ) : null}

                      <div className="mt-2.5 inline-flex items-center gap-2 rounded-lg border border-white/10 bg-black/50 px-2.5 py-1">
                        <TeamLogo
                          team={toTeamStub(
                            player.teamName,
                            player.teamTag,
                            player.teamLogo,
                            player.region,
                            edition.game,
                          )}
                          size={20}
                        />
                        <span className="text-xs font-semibold text-zinc-200">
                          {player.teamName}
                        </span>
                      </div>
                    </div>

                    <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-white/5 bg-black/45 p-2.5 text-center">
                      <div>
                        <div className="font-display text-lg font-bold text-[#f5d56e]">
                          {countTotalPlayerTitles(player)}
                        </div>
                        <div className="text-[10px] uppercase text-zinc-400">Títulos</div>
                      </div>
                      <div>
                        <div className="font-display text-lg font-bold text-zinc-100">
                          {player.stats.mvps}
                        </div>
                        <div className="text-[10px] uppercase text-zinc-400">MVPs</div>
                      </div>
                      <div>
                        <div className="font-display text-lg font-bold text-emerald-300">
                          {formatWinRate(player.stats.wins, player.stats.losses)}%
                        </div>
                        <div className="text-[10px] uppercase text-zinc-400">Winrate</div>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4">
                    <VoteShareBar pct={player.voteSharePct} shrouded accentColor={meta.accent} />
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-7 flex justify-center">
              <button
                type="button"
                onClick={revealCurrentEnvelope}
                className="bd-envelope-pulse inline-flex items-center gap-2.5 rounded-xl border border-[#f5d56e] bg-gradient-to-r from-[#a67c00] via-[#e5bf52] to-[#b8860b] px-6 py-3 font-display text-sm font-black uppercase tracking-[0.16em] text-[#0b0906] shadow-[0_0_32px_rgba(212,175,55,0.45)] transition-transform hover:scale-[1.03]"
              >
                <MailOpen className="h-4 w-4" />
                Abrir Envelope · Melhor {meta.short}
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-7 space-y-6">
            <div
              className="bd-winner-card relative overflow-hidden rounded-2xl border-2 border-[#e5bf52]/85 bg-gradient-to-br from-[#231a08] via-[#100f12] to-[#1a0a10] p-6 sm:p-8 shadow-[0_0_60px_rgba(212,175,55,0.28)]"
            >
              <div
                className="pointer-events-none absolute -top-24 -left-24 h-64 w-64 rounded-full blur-3xl opacity-25"
                style={{ backgroundColor: meta.accent }}
              />
              <div className="pointer-events-none absolute -bottom-24 -right-24 h-64 w-64 rounded-full bg-[#d4af37]/20 blur-3xl" />

              <div className="relative flex flex-col items-center gap-6 md:flex-row">
                <div className="relative flex flex-col items-center">
                  <div className="relative rounded-2xl border-2 border-[#f5d56e] bg-black/60 p-2 shadow-[0_0_35px_rgba(229,191,82,0.4)]">
                    <PlayerAvatar
                      ign={winner.ign}
                      role={winner.role}
                      country={winner.country}
                      size="lg"
                      highlight
                      className="h-24 w-24 sm:h-28 sm:w-28"
                    />
                    <div className="absolute -top-3 -right-3 flex h-8 w-8 items-center justify-center rounded-full border border-[#fff3c4] bg-[#e5bf52] text-[#090806] shadow-lg">
                      <Trophy className="h-4 w-4" />
                    </div>
                  </div>
                  <div className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-[#e5bf52]/50 bg-[#d4af37]/15 px-3 py-0.5 font-mono text-xs font-black text-[#f5d56e]">
                    OVR {Math.round(winner.overall)}
                  </div>
                </div>

                <div className="flex-1 text-center md:text-left">
                  <div className="flex flex-wrap items-center justify-center gap-2 md:justify-start">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.2em] ${meta.borderTint} ${meta.textTint}`}
                      style={{ backgroundColor: meta.softBg }}
                    >
                      <RoleIcon role={role} className="h-3 w-3" />
                      MELHOR {meta.short} DE {edition.year}
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/50 px-2.5 py-0.5 text-xs font-semibold text-zinc-200">
                      <TeamLogo
                        team={toTeamStub(
                          winner.teamName,
                          winner.teamTag,
                          winner.teamLogo,
                          winner.region,
                          edition.game,
                        )}
                        size={18}
                      />
                      {winner.teamName}
                    </span>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center justify-center gap-2.5 md:justify-start">
                    <CountryFlag code={winner.country} size="md" />
                    <h3 className="bg-gradient-to-r from-[#fff8dc] via-[#f5d56e] to-[#d4af37] bg-clip-text font-display text-4xl font-black uppercase tracking-tight text-transparent sm:text-5xl">
                      {winner.ign}
                    </h3>
                  </div>

                  {winner.real ? (
                    <p className="mt-0.5 text-xs font-medium text-zinc-400">
                      {winner.real}
                      {winner.age ? ` · ${winner.age} anos` : ""}
                    </p>
                  ) : null}

                  <p className="mt-3 text-sm leading-relaxed text-zinc-200">{winner.highlight}</p>

                  <div className="mt-4 flex flex-wrap justify-center gap-2 md:justify-start">
                    <TrophyPills
                      worlds={winner.stats.worldsTitles}
                      msi={winner.stats.msiTitles}
                      intercontinental={winner.stats.intercontinentalTitles}
                      minorIntl={winner.stats.minorIntlTitles}
                      domestic={winner.stats.domesticTitles}
                      goldenRoad={winner.stats.goldenRoad}
                    />
                  </div>
                </div>
              </div>

              <div className="relative mt-6 grid grid-cols-2 gap-3 border-t border-[#d4af37]/25 pt-5 sm:grid-cols-4">
                {[
                  { label: "Títulos na Temporada", value: String(countTotalPlayerTitles(winner)) },
                  {
                    label: "MVPs (Intl)",
                    value: `${winner.stats.mvps} (${winner.stats.intlMvps})`,
                  },
                  { label: "Campanha", value: `${winner.stats.wins}V–${winner.stats.losses}D` },
                  { label: "Votos do Júri", value: formatPct(winner.voteSharePct) },
                ].map((s) => (
                  <div
                    key={s.label}
                    className="rounded-xl border border-white/10 bg-black/45 p-3 text-center"
                  >
                    <div className="font-display text-2xl font-black text-[#f5d56e]">{s.value}</div>
                    <div className="mt-0.5 text-[11px] uppercase tracking-wider text-zinc-400">
                      {s.label}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Role Vote Breakdown */}
            <div className="rounded-2xl border border-white/10 bg-[#0d0d11]/90 p-5">
              <div className="mb-3.5 font-mono text-xs font-bold uppercase tracking-[0.2em] text-[#e5bf52]">
                Votação do Júri · Top 3 {meta.label}
              </div>
              <div className="space-y-3">
                {nominees.map((p, i) => {
                  const isWin = p.ign === winner.ign;
                  return (
                    <div key={`${p.ign}-${i}`} className="flex items-center gap-3">
                      <span
                        className={`w-6 text-center font-mono text-xs font-bold ${
                          isWin ? "text-[#f5d56e]" : "text-zinc-500"
                        }`}
                      >
                        #{i + 1}
                      </span>
                      <PlayerAvatar
                        ign={p.ign}
                        role={p.role}
                        country={p.country}
                        size="xs"
                        highlight={isWin}
                      />
                      <div className="min-w-0 flex-1">
                        <VoteShareBar
                          pct={p.voteSharePct}
                          isWinner={isWin}
                          accentColor={meta.accent}
                          label={`${p.ign} (${p.teamTag || p.teamName})`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderAllProTeam = () => (
    <div key={stageKey} className="bd-stage-enter mx-auto max-w-6xl">
      <div className="text-center">
        <span className="inline-flex items-center gap-2 rounded-full border border-[#e5bf52]/50 bg-[#d4af37]/15 px-4 py-1 font-mono text-[11px] font-bold uppercase tracking-[0.26em] text-[#f5d56e]">
          <Star className="h-3.5 w-3.5" />
          SELEÇÃO MUNDIAL · ALL-PRO {edition.year}
        </span>
        <h2 className="mt-3 bg-gradient-to-b from-[#fff8dc] via-[#f5d56e] to-[#c9971c] bg-clip-text font-display text-3xl font-black uppercase tracking-tight text-transparent sm:text-5xl">
          Seleção Mundial de {edition.year}
        </h2>
        <p className="mt-1.5 text-sm text-zinc-300">
          Os cinco melhores jogadores do planeta em suas respectivas posições, reunidos no quinteto de ouro.
        </p>
      </div>

      <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {ROLE_ORDER.map((role, idx) => {
          const player = edition.bestByRole[role]?.winner;
          const meta = ROLE_META[role];
          if (!player) return null;
          return (
            <div
              key={role}
              className="bd-stagger-card relative flex flex-col items-center overflow-hidden rounded-2xl border border-[#e5bf52]/55 bg-gradient-to-b from-[#20190a] via-[#100f12] to-[#0a0a0d] p-5 text-center shadow-[0_0_32px_rgba(212,175,55,0.16)]"
              style={{ animationDelay: `${idx * 90}ms` }}
            >
              <div
                className="pointer-events-none absolute inset-x-0 top-0 h-1"
                style={{
                  background: `linear-gradient(90deg, transparent, ${meta.accent}, #f5d56e, transparent)`,
                }}
              />

              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.2em] ${meta.borderTint} ${meta.textTint}`}
                style={{ backgroundColor: meta.softBg }}
              >
                <RoleIcon role={role} className="h-3 w-3" />
                {meta.short}
              </span>

              <div className="relative mt-4">
                <PlayerAvatar
                  ign={player.ign}
                  role={role}
                  country={player.country}
                  size="lg"
                  highlight
                  className="h-20 w-20"
                />
                <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 rounded-md border border-[#f5d56e] bg-[#0b0906] px-2 py-0.5 font-mono text-[11px] font-black text-[#f5d56e] shadow">
                  {Math.round(player.overall)}
                </span>
              </div>

              <div className="mt-4 flex items-center justify-center gap-1.5">
                <CountryFlag code={player.country} size="xs" />
                <h3 className="font-display text-xl font-black uppercase tracking-wide text-zinc-50">
                  {player.ign}
                </h3>
              </div>

              <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-black/50 px-2.5 py-1">
                <TeamLogo
                  team={toTeamStub(
                    player.teamName,
                    player.teamTag,
                    player.teamLogo,
                    player.region,
                    edition.game,
                  )}
                  size={18}
                />
                <span className="max-w-[110px] truncate text-xs font-semibold text-zinc-300">
                  {player.teamTag || player.teamName}
                </span>
              </div>

              <div className="mt-4 grid w-full grid-cols-2 gap-1.5 border-t border-white/10 pt-3 text-center">
                <div className="rounded-lg bg-black/45 py-1.5">
                  <div className="font-display text-sm font-bold text-[#f5d56e]">
                    {countTotalPlayerTitles(player)}
                  </div>
                  <div className="text-[9px] uppercase tracking-wider text-zinc-400">Títulos</div>
                </div>
                <div className="rounded-lg bg-black/45 py-1.5">
                  <div className="font-display text-sm font-bold text-zinc-100">
                    {player.stats.mvps}
                  </div>
                  <div className="text-[9px] uppercase tracking-wider text-zinc-400">MVPs</div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  const renderWorldTop5 = () => {
    const fourth = worldFinalists[3];
    const fifth = worldFinalists[4];

    return (
      <div key={stageKey} className="bd-stage-enter mx-auto max-w-5xl">
        <div className="text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-[#e5bf52]/50 bg-[#d4af37]/15 px-4 py-1 font-mono text-[11px] font-bold uppercase tracking-[0.26em] text-[#f5d56e]">
            <Award className="h-3.5 w-3.5" />
            {chapter.actBadge} · PRÊMIO MÁXIMO
          </span>
          <h2 className="mt-3 font-display text-3xl font-black uppercase tracking-tight text-zinc-50 sm:text-5xl">
            Os 5 Finalistas da Bola de Ouro
          </h2>
          <p className="mt-1.5 text-sm text-zinc-400">
            Revelamos o <strong className="text-zinc-200">#5</strong> e o{" "}
            <strong className="text-zinc-200">#4</strong> colocados do mundo enquanto o{" "}
            <strong className="text-[#f5d56e]">Pódio Top 3</strong> permanece em absoluto mistério.
          </p>
        </div>

        {/* Mystery Glowing Top 3 Zone */}
        <div className="mt-7 rounded-2xl border border-[#e5bf52]/45 bg-gradient-to-b from-[#201809]/90 to-[#0c0b0e]/95 p-5 shadow-[0_0_45px_rgba(212,175,55,0.16)]">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-[0.22em] text-[#f5d56e]">
              <Lock className="h-3.5 w-3.5" />
              Pódio Confirmado · Ordem Secreta (Top 3)
            </span>
            <span className="rounded-full border border-[#d4af37]/40 bg-[#d4af37]/10 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#f5d56e]">
              Envelope Lacrado
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {worldTop3Scrambled.map((p, idx) => (
              <div
                key={`top3-teaser-${p.ign}`}
                className="bd-envelope-pulse relative flex items-center gap-3.5 rounded-xl border border-[#e5bf52]/45 bg-black/55 p-3.5"
              >
                <div className="relative">
                  <PlayerAvatar
                    ign={p.ign}
                    role={p.role}
                    country={p.country}
                    size="md"
                    highlight
                  />
                  <span className="absolute -top-1.5 -right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#e5bf52] font-mono text-[10px] font-black text-[#0a0806]">
                    ?
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#e5bf52]">
                    Finalista Pódio · #{idx + 1}
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5">
                    <CountryFlag code={p.country} size="xs" />
                    <span className="truncate font-display text-xl font-black uppercase text-zinc-50">
                      {p.ign}
                    </span>
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-xs text-zinc-400">
                    <TeamLogo
                      team={toTeamStub(
                        p.teamName,
                        p.teamTag,
                        p.teamLogo,
                        p.region,
                        edition.game,
                      )}
                      size={16}
                    />
                    <span className="truncate">{p.teamName}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Revealed #4 and #5 */}
        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          {[
            { rank: 4, player: fourth },
            { rank: 5, player: fifth },
          ].map(({ rank, player }) =>
            player ? (
              <div
                key={`rank-${rank}-${player.ign}`}
                className="rounded-2xl border border-white/12 bg-gradient-to-br from-[#15141a]/95 to-[#0b0b0f]/95 p-5 shadow-xl"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3.5">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-black/60 font-display text-2xl font-black text-zinc-200">
                      #{rank}
                    </div>
                    <PlayerAvatar
                      ign={player.ign}
                      role={player.role}
                      country={player.country}
                      size="md"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <CountryFlag code={player.country} size="xs" />
                        <h3 className="truncate font-display text-2xl font-black uppercase text-zinc-100">
                          {player.ign}
                        </h3>
                      </div>
                      <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                        <TeamLogo
                          team={toTeamStub(
                            player.teamName,
                            player.teamTag,
                            player.teamLogo,
                            player.region,
                            edition.game,
                          )}
                          size={16}
                        />
                        <span>{player.teamName}</span>
                        <span>·</span>
                        <span className="font-mono uppercase">{ROLE_META[player.role].short}</span>
                      </div>
                    </div>
                  </div>

                  <span className="rounded-md border border-[#d4af37]/30 bg-[#d4af37]/10 px-2 py-0.5 font-mono text-xs font-bold text-[#f5d56e]">
                    OVR {Math.round(player.overall)}
                  </span>
                </div>

                <p className="mt-3 text-xs leading-relaxed text-zinc-300">{player.highlight}</p>

                <div className="mt-3.5 grid grid-cols-3 gap-2 rounded-xl border border-white/5 bg-black/45 p-2.5 text-center">
                  <div>
                    <div className="font-display text-base font-bold text-[#f5d56e]">
                      {countTotalPlayerTitles(player)}
                    </div>
                    <div className="text-[10px] uppercase text-zinc-400">Títulos</div>
                  </div>
                  <div>
                    <div className="font-display text-base font-bold text-zinc-100">
                      {player.stats.mvps}
                    </div>
                    <div className="text-[10px] uppercase text-zinc-400">MVPs</div>
                  </div>
                  <div>
                    <div className="font-display text-base font-bold text-emerald-300">
                      {player.stats.wins}V–{player.stats.losses}D
                    </div>
                    <div className="text-[10px] uppercase text-zinc-400">Campanha</div>
                  </div>
                </div>

                <div className="mt-4">
                  <VoteShareBar pct={player.voteSharePct} label={`Votação Oficial · #${rank} do Mundo`} />
                </div>
              </div>
            ) : null,
          )}
        </div>
      </div>
    );
  };

  const renderWorldTop3 = () => {
    const showCountdown = isPlaying && remainingSeconds > 0 && remainingSeconds <= 5;

    return (
      <div key={stageKey} className="bd-stage-enter mx-auto max-w-5xl">
        <div className="text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-[#f5d56e]/60 bg-[#d4af37]/20 px-4 py-1 font-mono text-[11px] font-bold uppercase tracking-[0.26em] text-[#fef08a]">
            <Crown className="h-3.5 w-3.5" />
            O PÓDIO FINAL · TOP 3 DO MUNDO
          </span>
          <h2 className="mt-3 bg-gradient-to-b from-[#fff8dc] via-[#f5d56e] to-[#c9971c] bg-clip-text font-display text-3xl font-black uppercase tracking-tight text-transparent sm:text-5xl">
            Quem Leva a Bola de Ouro {edition.year}?
          </h2>
          <p className="mt-1.5 text-sm text-zinc-300">
            Três titãs frente a frente. Apenas um erguerá o troféu mais cobiçado do planeta.
          </p>
        </div>

        {/* 3-Way Dramatic Face-off */}
        <div className="mt-7 grid grid-cols-1 gap-4 md:grid-cols-3">
          {worldTop3Scrambled.map((player) => {
            const roleMeta = ROLE_META[player.role];
            return (
              <div
                key={`podium-faceoff-${player.ign}`}
                className="relative flex flex-col justify-between overflow-hidden rounded-2xl border border-[#e5bf52]/55 bg-gradient-to-b from-[#201809]/95 via-[#100f13]/95 to-[#09090d]/95 p-5 shadow-[0_0_38px_rgba(212,175,55,0.18)]"
              >
                <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-transparent via-[#f5d56e] to-transparent" />

                <div>
                  <div className="flex items-center justify-between">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${roleMeta.borderTint} ${roleMeta.textTint}`}
                      style={{ backgroundColor: roleMeta.softBg }}
                    >
                      <RoleIcon role={player.role} className="h-3 w-3" />
                      {roleMeta.short}
                    </span>
                    <span className="rounded-md border border-[#f5d56e]/50 bg-[#d4af37]/15 px-2 py-0.5 font-mono text-xs font-black text-[#fef08a]">
                      OVR {Math.round(player.overall)}
                    </span>
                  </div>

                  <div className="mt-4 flex flex-col items-center text-center">
                    <PlayerAvatar
                      ign={player.ign}
                      role={player.role}
                      country={player.country}
                      size="lg"
                      highlight
                      className="h-24 w-24"
                    />
                    <div className="mt-3 flex items-center gap-2">
                      <CountryFlag code={player.country} size="sm" />
                      <h3 className="font-display text-3xl font-black uppercase tracking-wide text-zinc-50">
                        {player.ign}
                      </h3>
                    </div>
                    {player.real ? (
                      <p className="text-xs text-zinc-400">{player.real}</p>
                    ) : null}

                    <div className="mt-2.5 inline-flex items-center gap-2 rounded-lg border border-white/10 bg-black/55 px-3 py-1">
                      <TeamLogo
                        team={toTeamStub(
                          player.teamName,
                          player.teamTag,
                          player.teamLogo,
                          player.region,
                          edition.game,
                        )}
                        size={20}
                      />
                      <span className="text-xs font-semibold text-zinc-200">{player.teamName}</span>
                    </div>
                  </div>

                  <div className="mt-4 flex justify-center">
                    <TrophyPills
                      worlds={player.stats.worldsTitles}
                      msi={player.stats.msiTitles}
                      intercontinental={player.stats.intercontinentalTitles}
                      minorIntl={player.stats.minorIntlTitles}
                      domestic={player.stats.domesticTitles}
                      goldenRoad={player.stats.goldenRoad}
                    />
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-white/10 bg-black/50 p-2.5 text-center">
                  <div>
                    <div className="font-display text-lg font-bold text-[#f5d56e]">
                      {countTotalPlayerTitles(player)}
                    </div>
                    <div className="text-[10px] uppercase text-zinc-400">Títulos</div>
                  </div>
                  <div>
                    <div className="font-display text-lg font-bold text-zinc-100">
                      {player.stats.mvps}
                    </div>
                    <div className="text-[10px] uppercase text-zinc-400">MVPs</div>
                  </div>
                  <div>
                    <div className="font-display text-lg font-bold text-emerald-300">
                      {formatWinRate(player.stats.wins, player.stats.losses)}%
                    </div>
                    <div className="text-[10px] uppercase text-zinc-400">Winrate</div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Golden Envelope CTA & Suspense Countdown */}
        <div className="mt-8 flex flex-col items-center">
          <button
            type="button"
            onClick={revealCurrentEnvelope}
            className="bd-envelope-pulse bd-shimmer-btn group relative inline-flex items-center gap-3 rounded-2xl border-2 border-[#fff0b3] bg-gradient-to-r from-[#9e7300] via-[#f5d56e] to-[#b8860b] px-8 py-4 font-display text-base sm:text-lg font-black uppercase tracking-[0.18em] text-[#090704] shadow-[0_0_55px_rgba(229,191,82,0.55)] transition-transform hover:scale-[1.03] active:scale-[0.98]"
          >
            <MailOpen className="h-5 w-5 transition-transform group-hover:-rotate-6" />
            <span>Abrir o Envelope Dourado</span>
            <Sparkles className="h-5 w-5" />
          </button>

          <div className="mt-3 flex items-center gap-2 font-mono text-xs text-[#f5d56e]/90">
            {showCountdown ? (
              <>
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-[#f5d56e] bg-[#d4af37]/25 font-bold text-[#fef08a] animate-pulse">
                  {remainingSeconds}
                </span>
                <span>Abertura automática do envelope em {remainingSeconds}s...</span>
              </>
            ) : isPlaying ? (
              <span className="text-zinc-400">
                Suspense no palco... ou clique acima para revelar imediatamente.
              </span>
            ) : (
              <span className="text-zinc-400">
                Auto-apresentação pausada · clique para revelar o Melhor Jogador do Mundo.
              </span>
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderWorldWinner = () => {
    const speechText =
      worldWinner.speech?.trim() ||
      `É uma honra indescritível erguer a Bola de Ouro de ${edition.year}. Esse troféu pertence aos meus companheiros da ${worldWinner.teamName}, à comissão técnica e a cada torcedor que acreditou em nós do primeiro ao último mapa.`;

    return (
      <div key={stageKey} className="bd-stage-enter mx-auto max-w-5xl">
        {/* Hero Golden Climax Card */}
        <div className="bd-winner-card relative overflow-hidden rounded-3xl border-2 border-[#f5d56e] bg-gradient-to-b from-[#2c2008] via-[#120e0a] to-[#1a080c] p-6 sm:p-10 shadow-[0_0_95px_rgba(229,191,82,0.38)]">
          {/* Rotating Golden Rays */}
          <div className="bd-rays-hero pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 opacity-30" />
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_20%,rgba(245,213,110,0.22),transparent_62%)]" />

          <div className="relative flex flex-col items-center text-center">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#fff0b3]/60 bg-[#d4af37]/25 px-4 py-1 font-mono text-[11px] font-black uppercase tracking-[0.28em] text-[#fef08a] shadow-[0_0_24px_rgba(229,191,82,0.35)]">
              <Crown className="h-4 w-4" />
              BOLA DE OURO {edition.year} · MELHOR JOGADOR DO MUNDO
            </div>

            {/* Giant Spotlight Portrait + Golden Trophy */}
            <div className="relative mt-6 flex items-center justify-center">
              <div className="relative rounded-3xl border-2 border-[#f5d56e] bg-gradient-to-b from-[#d4af37]/30 to-black/80 p-2.5 shadow-[0_0_65px_rgba(245,213,110,0.5)]">
                <PlayerAvatar
                  ign={worldWinner.ign}
                  role={worldWinner.role}
                  country={worldWinner.country}
                  size="lg"
                  highlight
                  className="h-32 w-32 sm:h-40 sm:w-40 rounded-2xl"
                />
              </div>

              <div className="absolute -right-5 -bottom-4 flex h-14 w-14 sm:h-16 sm:w-16 items-center justify-center rounded-2xl border-2 border-[#fff3c4] bg-gradient-to-br from-[#fef08a] via-[#e5bf52] to-[#9e7300] text-[#090704] shadow-[0_0_32px_rgba(245,213,110,0.75)]">
                <Trophy className="h-8 w-8 sm:h-9 sm:w-9" />
              </div>
            </div>

            {/* Winner Name & Identity */}
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <CountryFlag code={worldWinner.country} size="md" />
              <h2 className="bg-gradient-to-b from-[#ffffff] via-[#fef08a] to-[#d4af37] bg-clip-text font-display text-5xl font-black uppercase tracking-tight text-transparent sm:text-6xl lg:text-7xl drop-shadow-[0_6px_28px_rgba(212,175,55,0.45)]">
                {worldWinner.ign}
              </h2>
            </div>

            <div className="mt-2 flex flex-wrap items-center justify-center gap-2.5 text-sm text-zinc-200">
              {worldWinner.real ? <span className="font-medium text-zinc-300">{worldWinner.real}</span> : null}
              {worldWinner.real ? <span className="text-zinc-600">·</span> : null}
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#d4af37]/40 bg-black/55 px-3 py-1 font-semibold">
                <TeamLogo
                  team={toTeamStub(
                    worldWinner.teamName,
                    worldWinner.teamTag,
                    worldWinner.teamLogo,
                    worldWinner.region,
                    edition.game,
                  )}
                  size={20}
                />
                {worldWinner.teamName}
              </span>
              <span className="rounded-lg border border-white/15 bg-black/55 px-2.5 py-1 font-mono text-xs font-bold uppercase text-[#f5d56e]">
                {ROLE_META[worldWinner.role].label}
              </span>
            </div>

            {/* Career Ballon d'Or Count Badge */}
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <span className="inline-flex items-center gap-2 rounded-full border border-[#f5d56e]/70 bg-gradient-to-r from-[#d4af37]/30 via-[#f5d56e]/25 to-[#b8860b]/30 px-4 py-1.5 font-display text-sm font-black uppercase tracking-wider text-[#fef08a] shadow-[0_0_24px_rgba(212,175,55,0.3)]">
                {careerBallonDor.count >= 2 ? (
                  <Crown className="h-4 w-4 text-[#fef08a]" />
                ) : (
                  <Trophy className="h-4 w-4 text-[#fef08a]" />
                )}
                {careerBallonDor.label}
              </span>
              {careerBallonDor.count >= 2 && careerBallonDor.years.length > 0 ? (
                <span className="rounded-full border border-white/15 bg-black/50 px-3 py-1 font-mono text-xs font-bold text-zinc-200">
                  Edições: {careerBallonDor.years.join(" · ")}
                </span>
              ) : null}
            </div>

            <div className="mt-4 flex justify-center">
              <TrophyPills
                worlds={worldWinner.stats.worldsTitles}
                msi={worldWinner.stats.msiTitles}
                intercontinental={worldWinner.stats.intercontinentalTitles}
                minorIntl={worldWinner.stats.minorIntlTitles}
                domestic={worldWinner.stats.domesticTitles}
                goldenRoad={worldWinner.stats.goldenRoad}
              />
            </div>

            <p className="mt-4 max-w-2xl text-sm leading-relaxed text-zinc-200 sm:text-base">
              {worldWinner.highlight}
            </p>

            {/* Season Stats Grid */}
            <div className="mt-6 grid w-full grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { label: "Títulos no Ano", value: String(countTotalPlayerTitles(worldWinner)) },
                {
                  label: "MVPs (Internacionais)",
                  value: `${worldWinner.stats.mvps} (${worldWinner.stats.intlMvps})`,
                },
                {
                  label: "Campanha (V–D)",
                  value: `${worldWinner.stats.wins}–${worldWinner.stats.losses}`,
                },
                { label: "Overall Final", value: String(Math.round(worldWinner.overall)) },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-xl border border-[#d4af37]/30 bg-black/55 p-3.5 text-center backdrop-blur-sm"
                >
                  <div className="font-display text-2xl sm:text-3xl font-black text-[#f5d56e]">
                    {stat.value}
                  </div>
                  <div className="mt-0.5 text-[11px] uppercase tracking-wider text-zinc-400">
                    {stat.label}
                  </div>
                </div>
              ))}
            </div>

            {/* Acceptance Speech Plaque */}
            <div className="mt-6 w-full max-w-3xl rounded-2xl border border-[#e5bf52]/40 bg-gradient-to-r from-[#171208]/95 via-[#0d0c10]/95 to-[#171208]/95 p-5 text-left shadow-inner">
              <div className="flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-[0.24em] text-[#e5bf52]">
                <Quote className="h-3.5 w-3.5" />
                Discurso Oficial do Vencedor
              </div>
              <blockquote className="mt-2 font-sans text-sm italic leading-relaxed text-zinc-100 sm:text-base">
                “{speechText}”
              </blockquote>
              <div className="mt-2 text-right font-mono text-[11px] font-semibold text-[#f5d56e]/85">
                — {worldWinner.ign}, Bola de Ouro {edition.year}
              </div>
            </div>
          </div>
        </div>

        {/* Full Top 5 Jury Vote Breakdown */}
        <div className="mt-6 rounded-2xl border border-[#d4af37]/25 bg-[#0c0c10]/95 p-5 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-[0.22em] text-[#f5d56e]">
              <BarChart3 className="h-4 w-4" />
              Apuração Final · Top 5 Bola de Ouro {edition.year}
            </span>
            <span className="font-mono text-[11px] text-zinc-400">
              Votos Ponderados do Júri Global
            </span>
          </div>

          <div className="space-y-3.5">
            {worldFinalists.map((p, idx) => {
              const isWin = idx === 0;
              return (
                <div
                  key={`final-vote-${p.ign}-${idx}`}
                  className={`flex items-center gap-3 rounded-xl p-2.5 ${
                    isWin
                      ? "border border-[#e5bf52]/50 bg-[#d4af37]/10"
                      : "border border-white/5 bg-black/35"
                  }`}
                >
                  <span
                    className={`w-7 text-center font-display text-base font-black ${
                      idx === 0
                        ? "text-[#f5d56e]"
                        : idx === 1
                          ? "text-zinc-200"
                          : idx === 2
                            ? "text-amber-500"
                            : "text-zinc-500"
                    }`}
                  >
                    #{idx + 1}
                  </span>
                  <PlayerAvatar
                    ign={p.ign}
                    role={p.role}
                    country={p.country}
                    size="sm"
                    highlight={isWin}
                  />
                  <div className="min-w-0 flex-1">
                    <VoteShareBar
                      pct={p.voteSharePct}
                      isWinner={isWin}
                      label={`${p.ign} · ${p.teamTag || p.teamName} (${ROLE_META[p.role].short})`}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  const renderRecap = () => {
    const leagueWin = edition.bestLeague.winner;
    const teamWin = edition.bestTeam.winner;

    return (
      <div key={stageKey} className="bd-stage-enter mx-auto max-w-6xl">
        <div className="text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-[#e5bf52]/50 bg-[#d4af37]/15 px-4 py-1 font-mono text-[11px] font-bold uppercase tracking-[0.26em] text-[#f5d56e]">
            <Sparkles className="h-3.5 w-3.5" />
            ANUÁRIO DOURADO · TEMPORADA {edition.year}
          </span>
          <h2 className="mt-3 bg-gradient-to-b from-[#fff8dc] via-[#f5d56e] to-[#c9971c] bg-clip-text font-display text-3xl font-black uppercase tracking-tight text-transparent sm:text-5xl">
            Todos os Laureados de {edition.year}
          </h2>
          <p className="mt-1.5 flex items-center justify-center gap-2 text-sm text-zinc-400">
            <CountryFlag code={edition.hostCountry} size="xs" />
            <span>
              Cerimônia sediada em {edition.hostCity} · Registro Oficial Salvo no Histórico
            </span>
          </p>
        </div>

        {/* Top 3 Grand Awards Row */}
        <div className="mt-7 grid grid-cols-1 gap-4 lg:grid-cols-3">
          {/* World Best Player Featured */}
          <div className="relative overflow-hidden rounded-2xl border-2 border-[#f5d56e] bg-gradient-to-br from-[#281d08] via-[#120f0b] to-[#1d080c] p-5 shadow-[0_0_45px_rgba(229,191,82,0.24)]">
            <div className="font-mono text-[10px] font-black uppercase tracking-[0.24em] text-[#fef08a]">
              👑 BOLA DE OURO · MELHOR DO MUNDO
            </div>
            <div className="mt-4 flex items-center gap-4">
              <PlayerAvatar
                ign={worldWinner.ign}
                role={worldWinner.role}
                country={worldWinner.country}
                size="lg"
                highlight
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <CountryFlag code={worldWinner.country} size="sm" />
                  <h3 className="truncate font-display text-3xl font-black uppercase text-[#fff7d6]">
                    {worldWinner.ign}
                  </h3>
                </div>
                <div className="mt-1 flex items-center gap-1.5 text-xs text-zinc-200">
                  <TeamLogo
                    team={toTeamStub(
                      worldWinner.teamName,
                      worldWinner.teamTag,
                      worldWinner.teamLogo,
                      worldWinner.region,
                      edition.game,
                    )}
                    size={18}
                  />
                  <span className="truncate">{worldWinner.teamName}</span>
                </div>
                <div className="mt-2 inline-flex items-center gap-1 rounded-full border border-[#f5d56e]/50 bg-[#d4af37]/20 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#fef08a]">
                  {careerBallonDor.label} · {formatPct(worldWinner.voteSharePct)}
                </div>
              </div>
            </div>
          </div>

          {/* Best Team */}
          <div className="rounded-2xl border border-[#d4af37]/40 bg-gradient-to-b from-[#17140d] to-[#0b0b0f] p-5">
            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.22em] text-[#e5bf52]">
              🏆 MELHOR TIME DO ANO
            </div>
            <div className="mt-4 flex items-center gap-4">
              <div className="rounded-xl border border-[#d4af37]/45 bg-black/55 p-2">
                <TeamLogo
                  team={toTeamStub(
                    teamWin.teamName,
                    teamWin.teamTag,
                    teamWin.teamLogo,
                    teamWin.region,
                    edition.game,
                  )}
                  size={56}
                />
              </div>
              <div className="min-w-0">
                <h3 className="truncate font-display text-2xl font-black uppercase text-zinc-50">
                  {teamWin.teamName}
                </h3>
                <p className="mt-0.5 font-mono text-xs text-zinc-400">
                  {teamWin.region || "Global"} · {teamWin.stats.wins}V–{teamWin.stats.losses}D (
                  {Math.round(teamWin.stats.winRatePct)}%)
                </p>
                <div className="mt-2 font-mono text-[11px] font-bold text-[#f5d56e]">
                  {countTotalTeamTitles(teamWin)} títulos · {formatPct(teamWin.voteSharePct)} votos
                </div>
              </div>
            </div>
          </div>

          {/* Best League */}
          <div className="rounded-2xl border border-[#d4af37]/40 bg-gradient-to-b from-[#17140d] to-[#0b0b0f] p-5">
            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.22em] text-[#e5bf52]">
              🌍 MELHOR LIGA DO ANO
            </div>
            <div className="mt-4 flex items-center gap-4">
              <LeagueCrest league={leagueWin} size={64} highlight />
              <div className="min-w-0">
                <h3 className="truncate font-display text-2xl font-black uppercase text-zinc-50">
                  {leagueWin.leagueName}
                </h3>
                <p className="mt-0.5 font-mono text-xs text-zinc-400">
                  Região {leagueWin.region} · {Math.round(leagueWin.stats.intlWinRatePct)}% WR Intl
                </p>
                <div className="mt-2 font-mono text-[11px] font-bold text-[#f5d56e]">
                  {leagueWin.stats.intlTitles} títulos intl · {formatPct(leagueWin.voteSharePct)}{" "}
                  votos
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* All-Pro 5 Roles Compact Strip */}
        <div className="mt-5 rounded-2xl border border-white/10 bg-[#0d0d12]/95 p-5">
          <div className="mb-4 font-mono text-xs font-bold uppercase tracking-[0.22em] text-[#e5bf52]">
            Seleção do Ano · Melhores por Posição
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {ROLE_ORDER.map((role) => {
              const p = edition.bestByRole[role]?.winner;
              const meta = ROLE_META[role];
              if (!p) return null;
              return (
                <div
                  key={`recap-role-${role}`}
                  className="flex items-center gap-3 rounded-xl border border-white/10 bg-black/45 p-3"
                >
                  <PlayerAvatar
                    ign={p.ign}
                    role={role}
                    country={p.country}
                    size="sm"
                    highlight
                  />
                  <div className="min-w-0 flex-1">
                    <div
                      className={`font-mono text-[10px] font-bold uppercase tracking-wider ${meta.textTint}`}
                    >
                      {meta.short} · OVR {Math.round(p.overall)}
                    </div>
                    <div className="flex items-center gap-1">
                      <CountryFlag code={p.country} size="xs" />
                      <span className="truncate font-display text-base font-black uppercase text-zinc-100">
                        {p.ign}
                      </span>
                    </div>
                    <div className="truncate text-[11px] text-zinc-400">{p.teamName}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Final Action Buttons */}
        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          {onOpenRanking ? (
            <button
              type="button"
              onClick={() => {
                onOpenRanking();
                onClose();
              }}
              className="inline-flex items-center gap-2 rounded-xl border border-[#f5d56e] bg-gradient-to-r from-[#b8860b] via-[#e5bf52] to-[#c9971c] px-6 py-3 font-display text-sm font-black uppercase tracking-[0.16em] text-[#090806] shadow-[0_0_28px_rgba(212,175,55,0.4)] transition-transform hover:scale-[1.02]"
            >
              <Trophy className="h-4 w-4" />
              Ver Ranking Bola de Ouro
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => {
              jumpToChapter(0);
              setIsPlaying(true);
            }}
            className="inline-flex items-center gap-2 rounded-xl border border-[#d4af37]/40 bg-black/60 px-5 py-3 font-display text-sm font-bold uppercase tracking-[0.14em] text-[#f5d56e] transition-colors hover:border-[#f5d56e] hover:bg-[#d4af37]/10"
          >
            <Play className="h-4 w-4" />
            Rever Cerimônia
          </button>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-6 py-3 font-display text-sm font-bold uppercase tracking-[0.14em] text-zinc-100 transition-colors hover:border-white/35 hover:bg-white/10"
          >
            <Check className="h-4 w-4" />
            Fechar Cerimônia
          </button>
        </div>
      </div>
    );
  };

  const renderStageContent = () => {
    switch (chapter.id) {
      case "opening":
        return renderOpening();
      case "best_league":
        return renderBestLeague();
      case "best_team":
        return renderBestTeam();
      case "role_top":
        return renderRoleChapter("top");
      case "role_jungle":
        return renderRoleChapter("jungle");
      case "role_mid":
        return renderRoleChapter("mid");
      case "role_adc":
        return renderRoleChapter("adc");
      case "role_support":
        return renderRoleChapter("support");
      case "all_pro_team":
        return renderAllProTeam();
      case "world_top5":
        return renderWorldTop5();
      case "world_top3":
        return renderWorldTop3();
      case "world_winner":
        return renderWorldWinner();
      case "recap":
        return renderRecap();
    }
  };

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Cerimônia Bola de Ouro ${edition.year}`}
      className="fixed inset-0 z-[80] flex flex-col overflow-hidden bg-[#060608] text-zinc-100 select-none"
    >
      {/* Scoped Theatrical Animations (Zero External Dependencies) */}
      <style>{`
        @keyframes bd-spotlight-sway {
          0%, 100% { transform: translate(-50%, 0) rotate(-8deg) scale(1); opacity: 0.42; }
          50% { transform: translate(-50%, 12px) rotate(8deg) scale(1.08); opacity: 0.62; }
        }
        @keyframes bd-spotlight-crimson {
          0%, 100% { transform: translate(0, 0) scale(1); opacity: 0.25; }
          50% { transform: translate(-24px, -14px) scale(1.12); opacity: 0.4; }
        }
        @keyframes bd-stage-enter {
          0% { opacity: 0; transform: translateY(16px) scale(0.985); }
          100% { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes bd-stagger-in {
          0% { opacity: 0; transform: translateY(18px) scale(0.96); }
          100% { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes bd-winner-pop {
          0% { opacity: 0; transform: scale(0.95); filter: brightness(1.35); }
          60% { opacity: 1; transform: scale(1.01); filter: brightness(1.08); }
          100% { opacity: 1; transform: scale(1); filter: brightness(1); }
        }
        @keyframes bd-rays-spin {
          from { transform: translate(-50%, -50%) rotate(0deg); }
          to { transform: translate(-50%, -50%) rotate(360deg); }
        }
        @keyframes bd-rays-spin-centered {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        @keyframes bd-confetti-fall {
          0% {
            transform: translate3d(0, -10vh, 0) rotate(0deg);
            opacity: 0;
          }
          12% {
            opacity: 0.95;
          }
          85% {
            opacity: 0.85;
          }
          100% {
            transform: translate3d(var(--bd-drift, 16px), 108vh, 0) rotate(560deg);
            opacity: 0;
          }
        }
        @keyframes bd-dust-float {
          0%, 100% { transform: translateY(0px) translateX(0px); opacity: 0.15; }
          50% { transform: translateY(-28px) translateX(10px); opacity: 0.65; }
        }
        @keyframes bd-bar-grow {
          from { transform: scaleX(0); }
          to { transform: scaleX(1); }
        }
        @keyframes bd-shroud-slide {
          0% { background-position: 0% 50%; }
          100% { background-position: 200% 50%; }
        }
        @keyframes bd-envelope-pulse {
          0%, 100% { box-shadow: 0 0 24px rgba(229, 191, 82, 0.32), 0 0 0 0 rgba(245, 213, 110, 0.28); }
          50% { box-shadow: 0 0 42px rgba(245, 213, 110, 0.58), 0 0 0 6px rgba(245, 213, 110, 0); }
        }
        .bd-spotlight-gold {
          background: radial-gradient(ellipse at top, rgba(229, 191, 82, 0.28) 0%, rgba(212, 175, 55, 0.08) 42%, transparent 72%);
          animation: bd-spotlight-sway 12s ease-in-out infinite;
        }
        .bd-spotlight-crimson {
          background: radial-gradient(circle, rgba(185, 28, 28, 0.26) 0%, rgba(127, 29, 29, 0.06) 50%, transparent 75%);
          animation: bd-spotlight-crimson 15s ease-in-out infinite;
        }
        .bd-stage-enter {
          animation: bd-stage-enter 480ms cubic-bezier(0.22, 1, 0.36, 1) both;
        }
        .bd-stagger-card {
          animation: bd-stagger-in 520ms cubic-bezier(0.22, 1, 0.36, 1) both;
        }
        .bd-winner-card {
          animation: bd-winner-pop 640ms cubic-bezier(0.22, 1, 0.36, 1) both;
        }
        .bd-rays-slow {
          background: conic-gradient(
            from 0deg,
            transparent 0deg 22deg,
            rgba(245, 213, 110, 0.35) 30deg 38deg,
            transparent 46deg 82deg,
            rgba(245, 213, 110, 0.28) 90deg 98deg,
            transparent 106deg 142deg,
            rgba(245, 213, 110, 0.35) 150deg 158deg,
            transparent 166deg 202deg,
            rgba(245, 213, 110, 0.28) 210deg 218deg,
            transparent 226deg 262deg,
            rgba(245, 213, 110, 0.35) 270deg 278deg,
            transparent 286deg 322deg,
            rgba(245, 213, 110, 0.28) 330deg 338deg,
            transparent 346deg 360deg
          );
          animation: bd-rays-spin-centered 28s linear infinite;
          filter: blur(2px);
        }
        .bd-rays-hero {
          width: 780px;
          height: 780px;
          border-radius: 9999px;
          background: conic-gradient(
            from 0deg,
            transparent 0deg 16deg,
            rgba(245, 213, 110, 0.42) 22deg 28deg,
            transparent 34deg 60deg,
            rgba(212, 175, 55, 0.32) 66deg 72deg,
            transparent 78deg 108deg,
            rgba(245, 213, 110, 0.4) 114deg 120deg,
            transparent 126deg 156deg,
            rgba(212, 175, 55, 0.32) 162deg 168deg,
            transparent 174deg 204deg,
            rgba(245, 213, 110, 0.42) 210deg 216deg,
            transparent 222deg 252deg,
            rgba(212, 175, 55, 0.32) 258deg 264deg,
            transparent 270deg 300deg,
            rgba(245, 213, 110, 0.4) 306deg 312deg,
            transparent 318deg 360deg
          );
          animation: bd-rays-spin 34s linear infinite;
          filter: blur(4px);
        }
        .bd-confetti-piece {
          position: fixed;
          top: -20px;
          border-radius: 2px;
          animation-name: bd-confetti-fall;
          animation-timing-function: linear;
          animation-iteration-count: infinite;
          will-change: transform, opacity;
        }
        .bd-dust-mote {
          position: absolute;
          border-radius: 9999px;
          background: #f5d56e;
          box-shadow: 0 0 8px rgba(245, 213, 110, 0.8);
          animation-name: bd-dust-float;
          animation-timing-function: ease-in-out;
          animation-iteration-count: infinite;
        }
        .bd-bar-grow {
          transform-origin: left center;
          animation: bd-bar-grow 820ms cubic-bezier(0.22, 1, 0.36, 1) both;
        }
        .bd-shroud-bar {
          background: linear-gradient(90deg, rgba(255,255,255,0.06) 0%, rgba(229,191,82,0.32) 50%, rgba(255,255,255,0.06) 100%);
          background-size: 200% 100%;
          animation: bd-shroud-slide 2.2s linear infinite;
        }
        .bd-envelope-pulse {
          animation: bd-envelope-pulse 2.2s ease-in-out infinite;
        }
        @keyframes bd-btn-shimmer {
          0% { transform: translateX(-140%) skewX(-22deg); }
          100% { transform: translateX(260%) skewX(-22deg); }
        }
        .bd-shimmer-btn {
          position: relative;
          overflow: hidden;
        }
        .bd-shimmer-btn::after {
          content: "";
          position: absolute;
          inset: 0 auto 0 0;
          width: 42%;
          background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.45), transparent);
          animation: bd-btn-shimmer 2.8s ease-in-out infinite;
          pointer-events: none;
        }
        .bd-no-scrollbar::-webkit-scrollbar {
          display: none;
        }
        .bd-no-scrollbar {
          -ms-overflow-style: none;
          scrollbar-width: none;
        }
      `}</style>

      {/* Atmospheric Theater Backdrop */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,#1b1407_0%,#09080c_48%,#050507_100%)]" />
        <div className="bd-spotlight-gold absolute -top-24 left-1/2 h-[540px] w-[900px]" />
        <div className="bd-spotlight-crimson absolute -bottom-32 -right-24 h-[520px] w-[520px] rounded-full blur-3xl" />
        <div className="bd-spotlight-crimson absolute top-1/3 -left-32 h-[420px] w-[420px] rounded-full blur-3xl" />
        {activeRoleMeta ? (
          <div
            className="absolute top-0 left-1/2 h-[340px] w-[620px] -translate-x-1/2 rounded-full opacity-15 blur-3xl transition-colors duration-700"
            style={{ backgroundColor: activeRoleMeta.accent }}
          />
        ) : null}

        {/* Ambient Floating Golden Dust */}
        {DUST_MOTES.map((m) => (
          <span
            key={m.id}
            className="bd-dust-mote"
            style={{
              left: `${m.left}%`,
              top: `${m.top}%`,
              width: `${m.size}px`,
              height: `${m.size}px`,
              animationDelay: `${m.delay}s`,
              animationDuration: `${m.duration}s`,
            }}
          />
        ))}
      </div>

      {/* Golden Confetti on Reveal Moments */}
      {isRevealCelebration ? <GoldConfettiShower intense={isGrandClimax} /> : null}

      {/* Prestigious Broadcast Top Bar */}
      <header className="relative z-20 shrink-0 border-b border-[#d4af37]/30 bg-[#09080b]/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-3 py-2.5 sm:px-5">
          {/* Left: Ceremony Branding & Host Venue */}
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#e5bf52]/60 bg-gradient-to-br from-[#d4af37]/25 to-[#1a1306] text-[#f5d56e] shadow-[0_0_16px_rgba(212,175,55,0.28)]">
              <Trophy className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="truncate font-display text-sm font-black uppercase tracking-[0.14em] text-[#f5d56e] sm:text-base">
                  BOLA DE OURO · LOL ESPORTS {edition.year}
                </span>
                <span className="hidden items-center gap-1.5 rounded border border-white/10 bg-black/50 px-2 py-0.5 text-[11px] font-medium text-zinc-300 sm:inline-flex">
                  <CountryFlag code={edition.hostCountry} size="xs" />
                  <span>{edition.hostCity}</span>
                </span>
              </div>
              <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                <span>
                  Ato {chapterIdx + 1}/{CHAPTERS.length}
                </span>
                <span>·</span>
                <span className="truncate text-zinc-300">{chapter.title}</span>
              </div>
            </div>
          </div>

          {/* Right: Broadcast Playback Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            {/* Auto-Play Toggle */}
            <button
              type="button"
              onClick={() => {
                if (!isPlaying && chapterIdx === CHAPTERS.length - 1) {
                  jumpToChapter(0);
                  setIsPlaying(true);
                } else {
                  setIsPlaying((p) => !p);
                }
              }}
              title={isPlaying ? "Pausar auto-apresentação (Espaço)" : "Continuar auto-apresentação (Espaço)"}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-[11px] font-bold uppercase tracking-wider transition-colors ${
                isPlaying
                  ? "border-[#e5bf52]/65 bg-[#d4af37]/20 text-[#fef08a]"
                  : "border-white/15 bg-black/55 text-zinc-300 hover:border-[#d4af37]/45 hover:text-[#f5d56e]"
              }`}
            >
              {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              <span className="hidden md:inline">{isPlaying ? "Auto" : "Pausado"}</span>
            </button>

            {/* Speed Toggle */}
            <button
              type="button"
              onClick={() => setSpeed((s) => (s === 1 ? 1.5 : 1))}
              title="Alterar velocidade da apresentação"
              className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-black/55 px-2 py-1.5 font-mono text-[11px] font-bold text-zinc-200 transition-colors hover:border-[#d4af37]/50 hover:text-[#f5d56e]"
            >
              <Zap className="h-3 w-3 text-[#e5bf52]" />
              {speed}x
            </button>

            {/* Prev / Next */}
            <div className="flex items-center rounded-lg border border-white/15 bg-black/55 p-0.5">
              <button
                type="button"
                onClick={handlePrev}
                disabled={chapterIdx === 0 && phase !== "revealed"}
                title="Anterior (←)"
                className="rounded-md px-2 py-1 text-zinc-300 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-30"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={handleNext}
                disabled={chapterIdx === CHAPTERS.length - 1}
                title="Próximo (→)"
                className="rounded-md px-2 py-1 text-zinc-300 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-30"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            {/* Close */}
            <button
              type="button"
              onClick={onClose}
              title="Fechar Cerimônia (Esc)"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-black/55 text-zinc-300 transition-colors hover:border-rose-500/60 hover:bg-rose-500/15 hover:text-rose-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Clickable Act Stepper Pills */}
        <div className="border-t border-white/5 bg-black/40">
          <div className="bd-no-scrollbar mx-auto flex max-w-7xl items-center gap-1.5 overflow-x-auto px-3 py-2 sm:px-5">
            {CHAPTERS.map((ch, idx) => {
              const isActive = idx === chapterIdx;
              const isDone = idx < chapterIdx;
              return (
                <button
                  key={ch.id}
                  ref={isActive ? activeStepRef : undefined}
                  type="button"
                  onClick={() => jumpToChapter(idx)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider transition-all ${
                    isActive
                      ? "border-[#f5d56e] bg-[#d4af37]/25 text-[#fef08a] shadow-[0_0_14px_rgba(212,175,55,0.35)]"
                      : isDone
                        ? "border-[#d4af37]/30 bg-[#d4af37]/8 text-[#e5bf52]/85 hover:border-[#e5bf52]/60"
                        : "border-white/10 bg-white/[0.03] text-zinc-400 hover:border-white/25 hover:text-zinc-200"
                  }`}
                >
                  {isDone ? <Check className="h-2.5 w-2.5 text-[#e5bf52]" /> : null}
                  <span>{ch.shortLabel}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Live Step Auto-Play Progress Hairline */}
        <div className="relative h-[3px] w-full bg-white/5">
          <div
            className="absolute inset-y-0 left-0 bg-[#d4af37]/25 transition-all duration-500"
            style={{ width: `${overallProgressPct}%` }}
          />
          <div
            className="relative h-full bg-gradient-to-r from-[#b8860b] via-[#f5d56e] to-[#fff4c2] transition-[width] duration-75"
            style={{ width: `${stepProgressPct}%` }}
          />
        </div>
      </header>

      {/* Scrollable Main Gala Stage */}
      <main
        ref={stageScrollRef}
        className="relative z-10 flex-1 overflow-y-auto overscroll-contain px-4 py-6 sm:px-6 sm:py-8 lg:px-8"
      >
        <div className="flex min-h-full flex-col justify-center">{renderStageContent()}</div>
      </main>

      {/* Bottom Broadcast Control Bar */}
      <footer className="relative z-20 shrink-0 border-t border-[#d4af37]/25 bg-[#09080b]/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-3 py-2.5 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider ${
                isRevealCelebration
                  ? "border-[#f5d56e]/60 bg-[#d4af37]/20 text-[#fef08a]"
                  : "border-rose-500/45 bg-rose-500/15 text-rose-200"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isRevealCelebration ? "bg-[#f5d56e]" : "bg-rose-400 animate-pulse"
                }`}
              />
              {chapter.twoPhase
                ? phase === "nominees"
                  ? "Indicados"
                  : "Vencedor Revelado"
                : chapter.id === "recap"
                  ? "Encerramento"
                  : "Ao Vivo"}
            </span>

            <span className="hidden truncate font-mono text-[11px] text-zinc-400 lg:inline">
              ← → Navegar · Espaço Auto/Pausa · Esc Fechar
            </span>

            {isPlaying && currentStepDurationMs > 0 ? (
              <span className="font-mono text-[11px] text-zinc-400">
                Próximo em <strong className="text-[#f5d56e]">{remainingSeconds}s</strong>
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrev}
              disabled={chapterIdx === 0 && phase !== "revealed"}
              className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-black/55 px-3 py-1.5 font-display text-xs font-bold uppercase tracking-wider text-zinc-200 transition-colors hover:border-white/35 disabled:opacity-30"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Anterior
            </button>

            {chapter.twoPhase && phase === "nominees" ? (
              <button
                type="button"
                onClick={revealCurrentEnvelope}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#f5d56e] bg-gradient-to-r from-[#b8860b] via-[#e5bf52] to-[#c9971c] px-4 py-1.5 font-display text-xs font-black uppercase tracking-wider text-[#090806] shadow-[0_0_20px_rgba(212,175,55,0.35)] transition-transform hover:scale-[1.02]"
              >
                <MailOpen className="h-3.5 w-3.5" />
                Abrir Envelope
              </button>
            ) : chapter.id === "world_top3" ? (
              <button
                type="button"
                onClick={revealCurrentEnvelope}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#f5d56e] bg-gradient-to-r from-[#b8860b] via-[#e5bf52] to-[#c9971c] px-4 py-1.5 font-display text-xs font-black uppercase tracking-wider text-[#090806] shadow-[0_0_20px_rgba(212,175,55,0.35)] transition-transform hover:scale-[1.02]"
              >
                <Crown className="h-3.5 w-3.5" />
                Revelar Bola de Ouro
              </button>
            ) : chapter.id === "recap" ? (
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#f5d56e] bg-gradient-to-r from-[#b8860b] via-[#e5bf52] to-[#c9971c] px-4 py-1.5 font-display text-xs font-black uppercase tracking-wider text-[#090806]"
              >
                <Check className="h-3.5 w-3.5" />
                Concluir
              </button>
            ) : (
              <button
                type="button"
                onClick={handleNext}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#e5bf52]/70 bg-[#d4af37]/20 px-4 py-1.5 font-display text-xs font-black uppercase tracking-wider text-[#fef08a] transition-colors hover:bg-[#d4af37]/35"
              >
                Próximo
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </footer>
    </div>
  );

  return createPortal(modalContent, document.body);
}
