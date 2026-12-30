import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Plus,
  RotateCcw,
  Trophy,
  Trash2,
  CalendarDays,
  Briefcase,
  Database,
  Download,
  Upload,
  X,
  Crown,
  ArrowLeftRight,
  Play,
  Radio,
  Scale,
  ChevronDown,
  ChevronUp,
  Globe,
  FolderArchive,
  Landmark,
} from "lucide-react";
import { RiotGlobalModal } from "@/components/lol/riot-global-modal";
import { useStore } from "@/lib/lol/store";
import { loadManagerCareer } from "@/lib/lol/manager-career";
import { isHomeChampionshipVisible } from "@/lib/lol/home-championships";
import { TeamLogo } from "@/components/lol/team-logo";
import { ConfirmDialog } from "@/components/lol/confirm-dialog";
import { useConfirm } from "@/components/lol/use-confirm";
import type { GameId } from "@/lib/lol/types";
import { Button } from "@/components/ui/button";
import {
  ONBOARDING_DISMISSED_KEY,
  ONBOARDING_RULES_GUIDE,
  readSimulatorGameplayFlags,
} from "@/lib/lol/gameplay";

type Search = { game?: GameId };

const LAST_GAME_KEY = "lol-esports-sim:last-game";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [{"title": "Campeonatos — LOL Esports"}, {"name": "description", "content": "Gerencie campeonatos de LoL e CS2, ligas de clubes e a Copa do Mundo de Seleções."}, {"property": "og:title", "content": "Campeonatos — LOL Esports"}, {"property": "og:description", "content": "Gerencie campeonatos de LoL e CS2, ligas de clubes e a Copa do Mundo de Seleções."}, {"property": "og:type", "content": "website"}, {"name": "twitter:card", "content": "summary_large_image"}] }),
  component: Index,
  validateSearch: (s: Record<string, unknown>): Search => ({
    game: s.game === "cs2" || s.game === "lol" ? s.game : undefined,
  }),
});

const GAMES: Array<{ id: GameId; label: string; accent: string; badge: string }> = [
  { id: "lol", label: "League of Legends", accent: "#dc2626", badge: "L" },
  { id: "cs2", label: "Counter-Strike 2", accent: "#f59e0b", badge: "CS" },
];

function getChampionshipBannerStyle(
  c: { game?: "lol" | "cs2"; name?: string; region?: string; accentColor?: string },
  isIntl: boolean,
  fallbackAccent: string,
): string {
  const n = (c.name ?? "").trim().toLowerCase();
  const r = (c.region ?? "").trim().toLowerCase();
  const combined = `${n} ${r}`;

  if (c.game === "cs2") {
    if (/\biem\b|intel extreme/.test(n)) {
      return "linear-gradient(125deg, #1d4ed8 0%, #172554 58%, #111520 100%)";
    }
    if (/\bpgl\b/.test(n)) {
      return "linear-gradient(125deg, #9333ea 0%, #3b0764 58%, #111520 100%)";
    }
    if (/\besl\b|pro league/.test(n)) {
      return "linear-gradient(125deg, #15803d 0%, #14532d 58%, #111520 100%)";
    }
    if (/\bblast\b/.test(n)) {
      return "linear-gradient(125deg, #dc2626 0%, #7f1d1d 58%, #111520 100%)";
    }
    if (/esports world cup|\bewc\b/.test(n)) {
      return "linear-gradient(125deg, #b45309 0%, #451a03 58%, #111520 100%)";
    }
    if (/sul-americana|\bsa\b/.test(combined)) {
      return "linear-gradient(125deg, #059669 0%, #064e3b 58%, #111520 100%)";
    }
  }

  if (!isIntl) {
    if (/\blpl\b|china/.test(combined)) {
      return "linear-gradient(125deg, #c81e2b 0%, #6f131b 55%, #141722 100%)";
    }
    if (/\blec\b|europa|emea/.test(combined)) {
      return "linear-gradient(125deg, #0fa39a 0%, #0e4f4f 55%, #121722 100%)";
    }
    if (/\blck\b|coreia|korea/.test(combined)) {
      return "linear-gradient(125deg, #2563eb 0%, #172e6e 55%, #121624 100%)";
    }
    if (/\bcblol\b|brasil|brazil|\bbr\b/.test(combined)) {
      return "linear-gradient(125deg, #16934a 0%, #10492b 55%, #12191c 100%)";
    }
    if (/\blcp\b|\bpcs\b|apac|pac[ií]fico/.test(combined)) {
      return "linear-gradient(125deg, #8b31d8 0%, #481a78 55%, #161324 100%)";
    }
    if (/\blcs\b|\blta\b|am[eé]rica do norte|\bna\b/.test(combined)) {
      return "linear-gradient(125deg, #b08427 0%, #564115 55%, #171618 100%)";
    }
  } else {
    if (/worlds|mundial/.test(n) && !/intercontinental|copa do mundo|seleç/.test(n)) {
      return "linear-gradient(125deg, #3c3018 0%, #1d1a16 58%, #111520 100%)";
    }
    if (/\bmsi\b|mid.?season/.test(n)) {
      return "linear-gradient(125deg, #4b3416 0%, #1f1a14 58%, #111520 100%)";
    }
    if (/first stand/.test(n)) {
      return "linear-gradient(125deg, #0e586d 0%, #102a36 58%, #111520 100%)";
    }
    if (/intercontinental/.test(n)) {
      return "linear-gradient(125deg, #382358 0%, #1c1630 58%, #111520 100%)";
    }
    if (/demacia/.test(n)) {
      return "linear-gradient(125deg, #1d4ed8 0%, #172554 58%, #111520 100%)";
    }
    if (/major|iem|blast|esl/.test(n)) {
      return "linear-gradient(125deg, #1c3a5e 0%, #132034 58%, #111520 100%)";
    }
  }

  return c.accentColor
    ? `linear-gradient(125deg, ${c.accentColor} 0%, #181c28 65%, #111520 100%)`
    : `linear-gradient(125deg, ${fallbackAccent} 0%, #181c28 65%, #111520 100%)`;
}

function Index() {
  const {
    championships,
    career,
    hydrated,
    removeChampionship,
    resetChampionship,
    runGlobalTransferWindow,
    liveLocalSim,
    startLiveLocalGroupsSim,
    stopLiveLocalSim,
  } = useStore();
  // Reset em massa: modo seleção na home — marca quantas ligas quiser e zera
  // os resultados delas de uma vez (arquivo, elencos e carreira intactos).
  const [resetMode, setResetMode] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState<"clubs" | "worldcup">("clubs");
  const [superBackupOpen, setSuperBackupOpen] = useState(false);
  const [riotModalOpen, setRiotModalOpen] = useState(false);
  const [splitPromptOpen, setSplitPromptOpen] = useState(false);
  const [splitInput, setSplitInput] = useState("");
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [showRulesHelp, setShowRulesHelp] = useState(false);
  const [expandedArchives, setExpandedArchives] = useState<Record<string, boolean>>({});
  const backupInputRef = useRef<HTMLInputElement>(null);

  // Carrega preferência de onboarding apenas no efeito de montagem (SSR idêntico ao cliente)
  useEffect(() => {
    try {
      const flags = readSimulatorGameplayFlags();
      const dismissed = window.localStorage.getItem(ONBOARDING_DISMISSED_KEY) === "1";
      setShowOnboarding(flags.guidedOnboarding && !dismissed);
    } catch {
      setShowOnboarding(false);
    }
  }, []);

  const dismissOnboarding = () => {
    setShowOnboarding(false);
    try {
      window.localStorage.setItem(ONBOARDING_DISMISSED_KEY, "1");
    } catch {
      /* ignore */
    }
  };
  const { confirm, confirmDialog } = useConfirm();

  const handleExportSuperBackup = () => {
    try {
      const managerCareer = loadManagerCareer();
      const payload = {
        kind: "esports-sandbox-super-backup",
        version: 1,
        exportedAt: new Date().toISOString(),
        championships,
        career,
        managerCareer,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const dateStr = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `esports-super-backup-${dateStr}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success("Super Backup completo exportado com sucesso!");
    } catch {
      toast.error("Não foi possível exportar o Super Backup.");
    }
  };

  const handleImportSuperBackup = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        championships?: unknown;
        career?: unknown;
        managerCareer?: unknown;
      };
      if (
        !Array.isArray(parsed.championships) &&
        !parsed.career &&
        !parsed.managerCareer
      ) {
        toast.error("Arquivo inválido: não é um Super Backup reconhecido.");
        return;
      }
      if (Array.isArray(parsed.championships)) {
        window.localStorage.setItem(
          "lol-esports-sim:v2",
          JSON.stringify(parsed.championships),
        );
        window.localStorage.setItem("lol-esports-sim:cs2-seeded", "1");
      }
      if (parsed.career && typeof parsed.career === "object") {
        window.localStorage.setItem(
          "lol-esports-sim:career:v1",
          JSON.stringify(parsed.career),
        );
        window.localStorage.setItem("lol-esports-sim:career-seeded:v1", "1");
      }
      if (parsed.managerCareer && typeof parsed.managerCareer === "object") {
        window.localStorage.setItem(
          "esports-manager-career-v1",
          JSON.stringify(parsed.managerCareer),
        );
      }
      toast.success("Super Backup restaurado! Recarregando simulador...");
      setTimeout(() => {
        window.location.reload();
      }, 600);
    } catch {
      toast.error("Falha ao ler o arquivo JSON de Super Backup.");
    }
  };
  const toggleSelect = (id: string) =>
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const exitResetMode = () => {
    setResetMode(false);
    setSelected([]);
  };
  const confirmReset = async () => {
    const names = visible.filter((c) => selected.includes(c.id)).map((c) => c.name);
    const ok = await confirm({
      title: `Zerar o placar de ${names.length} liga(s)?`,
      message:
        `${names.join(", ")}\n\n` +
        "Fases e confrontos voltam ao início para o novo split.\n" +
        "• Ligas locais já concluídas (com campeão): arquivam o título,\n" +
        "  envelhecem os elencos (+1 ano), processam aposentadorias e\n" +
        "  promovem reservas/base automaticamente.\n" +
        "• Ligas em andamento (sem campeão): apenas reiniciam o split do zero.\n" +
        "Histórico de campeões e ranking nunca são apagados.",
      confirmLabel: "Zerar / Iniciar novo split",
    });
    if (!ok) return;
    selected.forEach((id) => resetChampionship(id));
    exitResetMode();
  };
  const { game: selectedGame } = Route.useSearch();
  const navigate = Route.useNavigate();
  const game = selectedGame ?? "lol";
  useEffect(() => {
    try {
      if (selectedGame) {
        window.localStorage.setItem(LAST_GAME_KEY, selectedGame);
      } else {
        const saved = window.localStorage.getItem(LAST_GAME_KEY);
        if (saved === "cs2" || saved === "lol") {
          void navigate({ search: { game: saved }, replace: true });
        }
      }
    } catch {
      // A seleção explícita continua funcionando se o armazenamento estiver indisponível.
    }
  }, [selectedGame, navigate]);
  const activeGame = GAMES.find((g) => g.id === game) ?? GAMES[0];
  // Mais recentes primeiro: o split/edição que você acabou de usar fica no
  // topo — sem confundir com a edição antiga de mesmo nome.
  const isWorldCupChamp = (c: { name?: string; logo?: string }) =>
    /copa do mundo|world cup|seleções|selecoes/i.test(c.name ?? "") ||
    c.logo === "/logos/world-cup-lol.jpg";
  // Oculta da tela principal os 5 torneios secundários solicitados (sem apagar dados nem histórico).
  const isHiddenFromHome = (c: { name?: string }) =>
    /rift rivals|global masters|supercopa intercontinental|rift masters|copa dos desafiantes/i.test(
      c.name ?? "",
    );
  const allVisible = championships
    .filter((c) => (c.game ?? "lol") === game && !isHiddenFromHome(c))
    .filter(isHomeChampionshipVisible)
    .slice()
    .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  const clubVisible = allVisible.filter((c) => !isWorldCupChamp(c));
  const worldCupVisible = allVisible.filter((c) => isWorldCupChamp(c));
  const visible = activeTab === "worldcup" ? worldCupVisible : clubVisible;
  const championshipGroups = Array.from(
    visible.reduce((groups, championship) => {
      const key = championship.name.trim().toLowerCase();
      const editions = groups.get(key) ?? [];
      editions.push(championship);
      groups.set(key, editions);
      return groups;
    }, new Map<string, typeof visible>()),
  ).map(([, editions]) => ({ current: editions[0], editions }));

  const isInternationalChamp = (c: (typeof visible)[number]) => {
    if (c.internationalLevel === "major" || c.internationalLevel === "minor") return true;
    if (c.isInternational === true) return true;
    if (c.internationalLevel === "none" || c.isInternational === false) return false;
    return (
      /internacional|international|global|world|mundial/i.test(c.region ?? "") ||
      /worlds|msi|first stand|copa intercontinental|demacia|rift rivals|esports world cup|ewc|major|iem|blast|esl pro league|pgl/i.test(
        c.name ?? "",
      )
    );
  };

  const getLoLInternationalOrder = (name: string): number => {
    const n = name.toLowerCase();
    if (/first\s*stand|kickoff/.test(n)) return 1;
    if (/\bmsi\b|mid.?season/.test(n)) return 2;
    if (/demacia/.test(n)) return 3;
    if (/world championship|\bworlds\b|mundial/.test(n)) return 4;
    if (/\bmajor\b/.test(n)) return 5;
    if (/intercontinental/.test(n)) return 6;
    return 99;
  };
  const localGroups = championshipGroups.filter((g) => !isInternationalChamp(g.current));
  const internationalGroups = championshipGroups
    .filter((g) => isInternationalChamp(g.current))
    .slice()
    .sort((a, b) => {
      if (game !== "lol") return 0;
      const oa = getLoLInternationalOrder(a.current.name);
      const ob = getLoLInternationalOrder(b.current.name);
      return oa - ob || (b.current.updatedAt ?? 0) - (a.current.updatedAt ?? 0);
    });
  const isCs2 = game === "cs2";

  return (
    <div className="min-h-screen">
      <ConfirmDialog {...confirmDialog} />
      {riotModalOpen ? <RiotGlobalModal game={game} onClose={() => setRiotModalOpen(false)} /> : null}
      <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#0a0d14]/95 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-[1680px] flex-col gap-3 px-5 py-3.5 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link to="/" search={{ game }} className="flex items-center gap-3">
              <div
                className="flex h-9 w-9 items-center justify-center rounded-lg font-display text-lg font-black text-white shadow-[0_6px_18px_-6px_rgba(220,38,38,0.65)]"
                style={{ background: activeGame.accent }}
              >
                {activeGame.badge}
              </div>
              <div className="flex flex-col leading-none">
                <span className="font-display text-lg font-extrabold uppercase tracking-[0.14em] text-white sm:text-xl">
                  Esports Sandbox
                </span>
                <span className="mt-0.5 font-mono text-[9px] font-semibold uppercase tracking-[0.22em] text-slate-400">
                  {activeGame.label} · Championship Simulator
                </span>
              </div>
            </Link>

            <div className="flex flex-wrap items-center gap-2">
              {!isCs2 ? (
                <Link
                  to="/manager"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#d4af37]/50 bg-[#221c10] px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-[#e5bf52] transition-colors hover:bg-[#d4af37] hover:text-[#0b0e14]"
                >
                  <Briefcase className="h-3.5 w-3.5" /> Modo Carreira
                </Link>
              ) : null}
              <Link
                to="/calendar"
                search={{ game }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#131722] px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-slate-300 transition-colors hover:border-[#d4af37]/45 hover:text-[#e5bf52]"
              >
                <CalendarDays className="h-3.5 w-3.5" /> Calendário
              </Link>
              <Link
                to="/ranking"
                search={{ game }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#131722] px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-slate-300 transition-colors hover:border-[#d4af37]/45 hover:text-[#e5bf52]"
              >
                <Trophy className="h-3.5 w-3.5" /> Hall da Fama
              </Link>
              {!isCs2 ? (
                <Link
                  to="/ranking"
                  search={{ game: "lol", tab: "goats" }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#131722] px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-slate-300 transition-colors hover:border-[#d4af37]/45 hover:text-[#e5bf52]"
                  title="Ranking exclusivo dos maiores times e jogadores da história internacional do LoL"
                >
                  <Crown className="h-3.5 w-3.5 text-[#e5bf52]" /> GOATs
                </Link>
              ) : null}
              {!isCs2 ? (
                <Link
                  to="/ranking"
                  search={{ game: "lol", tab: "ballon" }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#d4af37]/45 bg-[#201a0e] px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-[#e5bf52] transition-colors hover:border-[#f5d56e] hover:bg-[#2c2312]"
                  title="Cerimônia anual Bola de Ouro e Ranking histórico do Melhor Jogador do Mundo"
                >
                  <Trophy className="h-3.5 w-3.5 text-[#f5d56e]" /> Bola de Ouro
                </Link>
              ) : null}
              <Button
                variant="outline"
                disabled={!hydrated}
                type="button"
                onClick={() => {
                  const moves = runGlobalTransferWindow(game);
                  if (moves > 0) {
                    toast.success(`Janela Global concluída: ${moves} transferência(s) entre ligas (simuladas ou não)!`);
                  } else {
                    toast.info("Janela Global rodada: nenhuma transferência vantajosa encontrada no momento.");
                  }
                }}
                className="h-auto rounded-lg border-white/[0.08] bg-[#131722] px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-slate-300 hover:border-[#d4af37]/45 hover:bg-[#181d2b] hover:text-[#e5bf52]"
                title="Roda uma janela de transferências global independente em todas as ligas locais (simuladas ou não), com reposição automática inteligente"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" /> Janela Global
              </Button>
              <button
                type="button"
                onClick={() => setRiotModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/35 bg-rose-950/35 px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-rose-200 transition-colors hover:border-rose-400/60 hover:bg-rose-900/50"
                title={
                  isCs2
                    ? "Comitê Global Valve / CS2 (IA que dita regras do circuito CS2)"
                    : "Conselho Global da Riot Games (IA que dita e muda regras do simulador)"
                }
              >
                <Scale className="h-3.5 w-3.5 text-rose-400" /> {isCs2 ? "Comitê Global" : "Riot Global"}
              </button>
              <button
                type="button"
                onClick={() => setSuperBackupOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#131722] px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-slate-300 transition-colors hover:border-[#d4af37]/45 hover:text-[#e5bf52]"
                title="Exportar ou importar todos os campeonatos, Hall da Fama e Modo Carreira em um único arquivo JSON"
              >
                <Database className="h-3.5 w-3.5" /> Super Backup
              </button>

              <div className="inline-flex overflow-hidden rounded-lg border border-white/10 bg-[#0d1018] p-0.5">
                {GAMES.map((g) => {
                  const active = g.id === game;
                  return (
                    <Link
                      key={g.id}
                      to="/"
                      search={{ game: g.id }}
                      className={`rounded-md px-2.5 py-1 font-mono text-[11px] font-extrabold uppercase tracking-wider transition-all ${
                        active
                          ? "text-white shadow-sm"
                          : "text-slate-400 hover:text-white"
                      }`}
                      style={
                        active
                          ? { background: g.accent, color: g.id === "cs2" ? "#0b0e14" : "#ffffff" }
                          : undefined
                      }
                    >
                      {g.id === "lol" ? "LoL" : "CS2"}
                    </Link>
                  );
                })}
              </div>

              <Link
                to="/create"
                search={{ game }}
                className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 font-mono text-[11px] font-extrabold uppercase tracking-[0.12em] text-white shadow-[0_0_18px_rgba(220,38,38,0.28)] transition-all hover:brightness-110"
                style={{
                  background: isCs2
                    ? "linear-gradient(135deg, #f59e0b, #d97706)"
                    : "linear-gradient(135deg, #dc2626, #b91c1c)",
                  color: isCs2 ? "#0b0e14" : "#ffffff",
                }}
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={3} />
                Novo Campeonato
              </Link>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1680px] px-6 py-8">
        {/* Melhoria #8: Guia de Início Rápido (< 2 min) exibido após hidratação apenas no LoL */}
        {hydrated && game === "lol" && showOnboarding && (() => {
          const playableLoL = clubVisible.find((c) => c.teams.length >= 2);
          return (
            <div className="mb-6 border-2 border-gold/45 bg-gradient-to-r from-gold/10 via-card/90 to-blood/10 p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="max-w-2xl">
                  <div className="text-[10px] font-bold uppercase tracking-[0.26em] text-gold">
                    Início Rápido · Jogue sua 1ª partida em menos de 2 minutos
                  </div>
                  <h2 className="mt-1 font-display text-xl uppercase tracking-wider text-bone sm:text-2xl">
                    Bem-vindo ao Rift Matchmaker Simulator
                  </h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                    {playableLoL
                      ? `Preparamos o ${playableLoL.name} com ${playableLoL.teams.length} clubes reais e rodadas sorteadas. Abra a liga e clique em "Próxima rodada" para simular imediatamente — ou assuma um clube no Modo Carreira.`
                      : "Crie sua liga em segundos com o botão Novo Campeonato ou assuma um clube completo no Modo Carreira Manager."}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={dismissOnboarding}
                  className="border border-border bg-black/50 px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest text-muted-foreground hover:border-gold/50 hover:text-bone"
                >
                  Já conheço · Ocultar guia
                </button>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                {playableLoL ? (
                  <Link
                    to="/championship/$id"
                    params={{ id: playableLoL.id }}
                    className="inline-flex items-center gap-2 bg-gold px-4 py-2 font-display text-xs uppercase tracking-widest text-ink transition-opacity hover:opacity-90"
                  >
                    <Play className="h-3.5 w-3.5" /> Jogar 1ª Partida Agora ({playableLoL.name})
                  </Link>
                ) : (
                  <Link
                    to="/create"
                    search={{ game: "lol" }}
                    className="inline-flex items-center gap-2 bg-gold px-4 py-2 font-display text-xs uppercase tracking-widest text-ink transition-opacity hover:opacity-90"
                  >
                    <Plus className="h-3.5 w-3.5" /> Criar 1ª Liga
                  </Link>
                )}
                <Link
                  to="/manager"
                  className="inline-flex items-center gap-2 border border-gold/50 bg-black/60 px-4 py-2 font-display text-xs uppercase tracking-widest text-gold transition-colors hover:bg-gold/15"
                >
                  <Briefcase className="h-3.5 w-3.5" /> Entrar no Modo Carreira
                </Link>
                <button
                  type="button"
                  onClick={() => setShowRulesHelp((v) => !v)}
                  className="inline-flex items-center gap-1.5 border border-border bg-black/50 px-3.5 py-2 text-[11px] font-semibold text-bone/90 hover:border-gold/40"
                >
                  {showRulesHelp ? "Ocultar Regras & Ranking" : "Entender Ranking & Regras"}
                </button>
              </div>

              {showRulesHelp && (
                <div className="mt-4 grid gap-3 border-t border-gold/20 pt-4 sm:grid-cols-3">
                  {ONBOARDING_RULES_GUIDE.map((r) => (
                    <div key={r.id} className="border border-border/70 bg-black/55 p-3 text-xs">
                      <div className="font-display text-sm uppercase tracking-wider text-gold">
                        {r.title}
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                        {r.body}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })()}

        {/* Abas separadas: Ligas & Torneios de Clubes vs Copa do Mundo de Seleções */}
        <div className="mb-5 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              setActiveTab("clubs");
              if (resetMode) exitResetMode();
            }}
            className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.14em] transition-all ${
              activeTab === "clubs"
                ? "border-[#d4af37]/65 bg-[#221c10] text-[#e5bf52] shadow-[0_0_16px_rgba(212,175,55,0.14)]"
                : "border-white/[0.08] bg-[#121620] text-slate-400 hover:border-white/20 hover:text-slate-200"
            }`}
          >
            <Landmark className="h-3.5 w-3.5" />
            <span>Ligas & Torneios</span>
            <span className="rounded bg-black/40 px-1.5 py-0.5 text-[10px]">
              {hydrated ? clubVisible.length : "—"}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab("worldcup");
              if (resetMode) exitResetMode();
            }}
            className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.14em] transition-all ${
              activeTab === "worldcup"
                ? "border-sky-400/65 bg-sky-950/50 text-sky-300 shadow-[0_0_16px_rgba(56,189,248,0.14)]"
                : "border-white/[0.08] bg-[#121620] text-slate-400 hover:border-sky-400/40 hover:text-slate-200"
            }`}
          >
            <Globe className="h-3.5 w-3.5 text-sky-400" />
            <span>Copa do Mundo de Seleções</span>
            <span className="rounded bg-black/40 px-1.5 py-0.5 text-[10px]">
              {hydrated ? worldCupVisible.length : "—"}
            </span>
          </button>
        </div>

        <div className="mb-7 flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3.5">
          <div className="flex items-center gap-3">
            <span
              className="h-6 w-1 rounded-full"
              style={{ background: activeTab === "worldcup" ? "#38bdf8" : activeGame.accent }}
            />
            <h2 className="font-display text-2xl font-extrabold uppercase tracking-[0.14em] text-white sm:text-[26px]">
              {activeTab === "worldcup"
                ? `Copa do Mundo de Seleções ${isCs2 ? "CS2" : "LoL"}`
                : `Campeonatos ${isCs2 ? "CS2" : "LoL"}`}
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="rounded-lg border border-white/[0.08] bg-[#121620] px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-slate-300">
              {hydrated
                ? `${championshipGroups.length} campeonatos · ${visible.length} edições`
                : "—"}
            </span>
            {visible.length > 0 ? (
              <button
                type="button"
                onClick={() => (resetMode ? exitResetMode() : setResetMode(true))}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.14em] transition-colors ${
                  resetMode
                    ? "border-rose-500 bg-rose-600 text-white"
                    : "border-white/[0.1] bg-[#121620] text-slate-300 hover:border-[#d4af37]/50 hover:text-[#e5bf52]"
                }`}
              >
                <RotateCcw className="h-3 w-3" />
                {resetMode ? "Cancelar reset" : "Resetar ligas"}
              </button>
            ) : null}
          </div>
        </div>

        {!hydrated ? null : visible.length === 0 ? (
          <div className="noise-layer tech-grid relative overflow-hidden border border-dashed border-gold/40 bg-card/30 p-16 text-center">
            <div className="pointer-events-none absolute left-0 top-0 h-20 w-20 border-l-2 border-t-2 border-gold/40" />
            <div className="pointer-events-none absolute bottom-0 right-0 h-20 w-20 border-b-2 border-r-2 border-gold/40" />
            <div className="mx-auto flex h-20 w-20 rotate-45 items-center justify-center border border-gold/30 bg-black/40">
              <Trophy className="h-9 w-9 -rotate-45 text-gold" strokeWidth={1.5} />
            </div>
            <h3 className="mt-6 font-display text-3xl uppercase tracking-[0.18em] text-bone">
              {activeTab === "worldcup"
                ? "Nenhuma Copa do Mundo criada ainda"
                : "Nenhum campeonato ainda"}
            </h3>
            <p className="mx-auto mt-2 max-w-md text-muted-foreground">
              {activeTab === "worldcup"
                ? "Torneio de elite de fim de ano entre seleções nacionais, com convocação automática por desempenho e 100% de jogadores nativos."
                : "Você define nome, times, fases, formato de jogo — tudo do zero."}
            </p>
            <Link
              to="/create"
              search={{ game }}
              className="slant-r sheen relative mt-8 inline-flex items-center gap-2 overflow-hidden px-8 py-4 font-display text-xl uppercase tracking-widest text-bone transition-transform hover:-translate-y-0.5"
              style={{ background: activeTab === "worldcup" ? "#0284c7" : activeGame.accent }}
            >
              <Plus className="h-5 w-5" strokeWidth={3} />
              {activeTab === "worldcup"
                ? "Criar Copa do Mundo de Seleções"
                : "Criar meu primeiro campeonato"}
            </Link>
          </div>
        ) : (
          (() => {
            const renderCard = ({ current: c, editions }: (typeof championshipGroups)[number]) => {
              const intlCard = isInternationalChamp(c);
              const bannerBg = getChampionshipBannerStyle(c, intlCard, activeGame.accent);
              const archivedCount = Math.max(0, editions.length - 1);
              const archiveOpen = !!expandedArchives[c.id];

              return (
                <div
                  key={c.id}
                  className={`group relative flex flex-col overflow-hidden rounded-xl border bg-[#121620] shadow-[0_14px_34px_-16px_rgba(0,0,0,0.9)] transition-all duration-200 ${
                    resetMode
                      ? selected.includes(c.id)
                        ? "border-rose-500 ring-2 ring-rose-500/60"
                        : "border-white/[0.08] hover:border-[#d4af37]/50"
                      : "border-white/[0.08] hover:-translate-y-0.5 hover:border-white/25 hover:shadow-[0_20px_44px_-18px_rgba(0,0,0,0.95)]"
                  }`}
                >
                  <Link
                    to="/championship/$id"
                    params={{ id: c.id }}
                    onClick={(e) => {
                      // No modo reset o clique MARCA em vez de navegar.
                      if (resetMode) {
                        e.preventDefault();
                        toggleSelect(c.id);
                      }
                    }}
                    className="relative block flex-1"
                  >
                    {resetMode ? (
                      <div
                        className={`absolute left-3 top-3 z-20 flex h-6 w-6 items-center justify-center rounded-full border-2 font-display text-xs ${
                          selected.includes(c.id)
                            ? "border-rose-500 bg-rose-600 text-white"
                            : "border-[#d4af37]/70 bg-[#0b0e14]/85 text-transparent"
                        }`}
                        aria-hidden="true"
                      >
                        ✓
                      </div>
                    ) : null}

                    {/* Banner superior colorido com marca-d'água e logo */}
                    <div
                      className="relative h-24 overflow-hidden border-b border-white/[0.07]"
                      style={{ background: bannerBg }}
                    >
                      {c.logo ? (
                        <img
                          src={c.logo}
                          alt=""
                          aria-hidden="true"
                          className="pointer-events-none absolute -right-2 -top-3 h-28 w-28 object-contain opacity-20 blur-[0.3px] transition-transform duration-300 group-hover:scale-105"
                        />
                      ) : null}
                      <div className="absolute inset-0 bg-gradient-to-t from-[#121620] via-black/25 to-transparent" />

                      {!resetMode &&
                      liveLocalSim.active &&
                      liveLocalSim.activeLeagueNames.includes(c.name) ? (
                        <div className="absolute left-3 top-2.5 z-10 inline-flex items-center gap-1.5 rounded-full border border-rose-400/60 bg-black/75 px-2.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-rose-300 backdrop-blur">
                          <span className="h-1.5 w-1.5 animate-ping rounded-full bg-rose-500" />
                          AO VIVO
                        </div>
                      ) : null}

                      {c.logo ? (
                        <div className="absolute right-3.5 top-3 z-10 flex h-12 w-12 items-center justify-center rounded-xl border border-white/10 bg-black/35 p-1.5 backdrop-blur-sm">
                          <img
                            src={c.logo}
                            alt=""
                            className="h-full w-full object-contain drop-shadow-[0_3px_8px_rgba(0,0,0,0.65)]"
                          />
                        </div>
                      ) : null}

                      <div className="absolute bottom-2.5 left-4 right-20 z-10">
                        <div className="line-clamp-2 font-display text-lg font-extrabold uppercase leading-tight tracking-[0.06em] text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.8)] sm:text-xl">
                          {c.name}
                        </div>
                      </div>
                    </div>

                    {/* Corpo do card */}
                    <div className="space-y-3 p-3.5">
                      <div className="flex items-center justify-between font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                        <span>{c.region || (intlCard ? "Internacional" : "—")}</span>
                        <div className="flex items-center gap-2">
                          {c.scheduledMonth ? (
                            <span className="text-[#e5bf52]">
                              {["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"][c.scheduledMonth - 1]}
                            </span>
                          ) : null}
                          <span className="text-slate-300">{c.season || ""}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {c.teams.slice(0, 7).map((t) => (
                          <div
                            key={t.id}
                            className="flex h-6 w-6 items-center justify-center rounded-md border border-white/[0.06] bg-[#0c0f17] p-0.5"
                            title={t.name}
                          >
                            <TeamLogo team={t} size={18} />
                          </div>
                        ))}
                        {c.teams.length > 7 ? (
                          <span className="ml-0.5 font-mono text-[10px] font-bold text-slate-400">
                            +{c.teams.length - 7}
                          </span>
                        ) : null}
                        {c.teams.length === 0 ? (
                          <span className="font-mono text-[11px] text-slate-500">Sem times</span>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {c.phases.map((p) => (
                          <span
                            key={p.id}
                            className="rounded border border-white/[0.07] bg-[#171c28] px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-[0.08em] text-slate-300"
                          >
                            {p.name}
                          </span>
                        ))}
                        {editions.length > 1 ? (
                          <span className="rounded border border-rose-500/35 bg-rose-500/15 px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-[0.08em] text-rose-300">
                            {editions.length} edições
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </Link>

                  {/* Edições arquivadas retráteis (mantém a home limpa mesmo com 30+ edições) */}
                  {archivedCount > 0 ? (
                    <div className="border-t border-white/[0.06] bg-[#0c0f17] px-3.5 py-2.5">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedArchives((prev) => ({ ...prev, [c.id]: !prev[c.id] }))
                        }
                        className="flex w-full items-center justify-between gap-2 rounded-lg border border-white/[0.07] bg-[#121622] px-3 py-1.5 text-left transition-colors hover:border-[#d4af37]/40"
                      >
                        <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-slate-300">
                          <FolderArchive className="h-3.5 w-3.5 text-[#e5bf52]" />
                          Edições Arquivadas ({archivedCount})
                        </span>
                        {archiveOpen ? (
                          <ChevronUp className="h-3.5 w-3.5 text-slate-400" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                        )}
                      </button>
                      {archiveOpen ? (
                        <div className="mt-2.5 flex max-h-36 flex-wrap gap-1.5 overflow-y-auto pr-0.5">
                          {editions.slice(1).map((edition) => (
                            <Link
                              key={edition.id}
                              to="/championship/$id"
                              params={{ id: edition.id }}
                              className="rounded-md border border-white/[0.08] bg-[#161b26] px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-300 transition-colors hover:border-[#d4af37]/60 hover:text-[#e5bf52]"
                            >
                              {edition.season || "Edição anterior"}
                            </Link>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  <button
                    type="button"
                    onClick={async (e) => {
                      e.preventDefault();
                      const ok = await confirm({
                        title:
                          editions.length > 1
                            ? `Excluir "${c.name}" e suas ${editions.length} edições?`
                            : `Excluir "${c.name}"?`,
                        message:
                          "O campeonato, os resultados e o histórico de campeões dessa edição serão removidos. O ranking de carreira permanece.",
                        confirmLabel: "Excluir",
                      });
                      if (ok) editions.forEach((edition) => removeChampionship(edition.id));
                    }}
                    className={`absolute left-2.5 top-2.5 z-20 flex h-7 w-7 items-center justify-center rounded-lg border border-white/15 bg-black/70 text-slate-300 backdrop-blur transition-opacity hover:border-rose-500/60 hover:text-rose-400 ${
                      resetMode ? "hidden" : "opacity-0 group-hover:opacity-100"
                    }`}
                    aria-label="Excluir campeonato"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            };

            if (activeTab === "worldcup") {
              return (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {championshipGroups.map(renderCard)}
                </div>
              );
            }

            return (
              <div className="space-y-9">
                {localGroups.length > 0 && (
                  <section className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <span className="h-4 w-1 rounded-full bg-sky-400" />
                        <Landmark className="h-4 w-4 text-slate-300" />
                        <h3 className="font-display text-sm font-extrabold uppercase tracking-[0.16em] text-slate-200 sm:text-base">
                          Ligas Locais / Regionais
                        </h3>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {liveLocalSim.active && liveLocalSim.game === game ? (
                          <button
                            type="button"
                            onClick={stopLiveLocalSim}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/60 bg-rose-600/20 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-rose-200 transition-colors hover:bg-rose-600/35"
                            title="Parar a simulação ao vivo das fases de grupos"
                          >
                            <Radio className="h-3.5 w-3.5 animate-pulse text-rose-400" />
                            Simulando · Rodada #{liveLocalSim.roundTick + 1} (Parar)
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              const sampleSeason =
                                localGroups.find((g) => g.current.season?.trim())?.current.season?.trim() ?? "";
                              setSplitInput(sampleSeason);
                              setSplitPromptOpen(true);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/45 bg-emerald-500/15 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-emerald-300 transition-all hover:border-emerald-400 hover:bg-emerald-500/25 hover:text-white"
                            title={
                              isCs2
                                ? "Simula as ligas regionais de CS2 ao vivo"
                                : "Simula Grupos no CBLOL e simula até a Final (salvando o campeão) nas demais ligas locais"
                            }
                          >
                            <Play className="h-3 w-3 fill-current" />
                            Simular Ligas Ao Vivo
                          </button>
                        )}
                        <span className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                          {localGroups.length} {localGroups.length === 1 ? "liga" : "ligas"}
                        </span>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      {localGroups.map(renderCard)}
                    </div>
                  </section>
                )}

                {internationalGroups.length > 0 && (
                  <section className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span className="h-4 w-1 rounded-full bg-[#e5bf52]" />
                        <Globe className="h-4 w-4 text-sky-400" />
                        <h3 className="font-display text-sm font-extrabold uppercase tracking-[0.16em] text-slate-200 sm:text-base">
                          Torneios Internacionais
                        </h3>
                      </div>
                      <div className="flex items-center gap-2">
                        {!isCs2 && !internationalGroups.some((g) => /copa intercontinental/i.test(g.current.name)) ? (
                          <Link
                            to="/create"
                            search={{ game }}
                            className="rounded-lg border border-[#d4af37]/55 bg-[#221c10] px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[#e5bf52] transition-colors hover:bg-[#d4af37] hover:text-[#0b0e14]"
                          >
                            + Criar Copa Intercontinental
                          </Link>
                        ) : null}
                        <span className="rounded-lg border border-white/[0.08] bg-[#121620] px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-300">
                          {internationalGroups.length}{" "}
                          {internationalGroups.length === 1 ? "torneio" : "torneios"}
                        </span>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      {internationalGroups.map(renderCard)}
                    </div>
                  </section>
                )}
              </div>
            );
          })()
        )}

        {resetMode ? (
          <div className="fixed inset-x-0 bottom-0 z-50 border-t-2 border-blood bg-ink/95 px-6 py-4 backdrop-blur-md">
            <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4">
              <div className="font-display text-sm uppercase tracking-[0.2em] text-bone">
                <span className="text-blood">{selected.length}</span> liga(s) marcada(s) —{" "}
                <span className="text-muted-foreground">clique nos campeonatos para marcar</span>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setSelected(championshipGroups.map((g) => g.current.id))}
                  className="rounded-full border border-gold/40 px-4 py-2 font-display text-xs uppercase tracking-[0.2em] text-gold transition-colors hover:bg-gold/10"
                >
                  Marcar todas
                </button>
                <button
                  type="button"
                  onClick={() => setSelected([])}
                  className="rounded-full border border-gold/40 px-4 py-2 font-display text-xs uppercase tracking-[0.2em] text-gold transition-colors hover:bg-gold/10"
                >
                  Limpar
                </button>
                <button
                  type="button"
                  disabled={selected.length === 0}
                  onClick={confirmReset}
                  className="flex items-center gap-2 rounded-full border-2 border-blood bg-blood px-5 py-2 font-display text-sm uppercase tracking-[0.2em] text-white transition-colors hover:bg-blood/80 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <RotateCcw className="h-4 w-4" />
                  Resetar {selected.length > 0 ? `${selected.length} liga(s)` : ""}
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </main>

      {superBackupOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={() => setSuperBackupOpen(false)}
        >
          <div
            className="w-full max-w-lg border-2 border-gold bg-ink p-6 shadow-[8px_8px_0_0_var(--gold)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-gold/30 pb-3">
              <div className="flex items-center gap-2.5">
                <Database className="h-5 w-5 text-gold" />
                <h3 className="font-display text-2xl uppercase tracking-wider text-gold">
                  Super Backup Global (.JSON)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSuperBackupOpen(false)}
                className="p-1 text-muted-foreground hover:text-bone"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
              Salve ou restaure <strong>100% do seu progresso</strong> em um único arquivo{" "}
              <code className="text-gold">.json</code>: todos os Campeonatos (LoL e CS2), elencos,
              histórico de splits, <strong>Hall da Fama</strong> permanente e o seu save do{" "}
              <strong>Modo Carreira Manager</strong>.
            </p>

            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={handleExportSuperBackup}
                className="flex flex-col items-center justify-center gap-2 border-2 border-gold bg-gold p-4 font-display text-sm uppercase tracking-widest text-ink transition-transform hover:scale-[1.01]"
              >
                <Download className="h-6 w-6" />
                <span>Baixar Super Backup</span>
                <span className="font-sans text-[10px] font-normal normal-case text-ink/80">
                  Exporta {championships.length} campeonatos + Hall da Fama + Manager
                </span>
              </button>

              <button
                type="button"
                onClick={() => backupInputRef.current?.click()}
                className="flex flex-col items-center justify-center gap-2 border-2 border-gold/50 bg-black/60 p-4 font-display text-sm uppercase tracking-widest text-gold transition-colors hover:bg-gold/15"
              >
                <Upload className="h-6 w-6" />
                <span>Restaurar de Arquivo</span>
                <span className="font-sans text-[10px] font-normal normal-case text-muted-foreground">
                  Importa um arquivo .json salvo anteriormente
                </span>
              </button>
            </div>

            <input
              ref={backupInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void handleImportSuperBackup(file);
              }}
            />
          </div>
        </div>
      )}

      {splitPromptOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={() => setSplitPromptOpen(false)}
        >
          <form
            className="w-full max-w-sm border-2 border-emerald-400/60 bg-ink p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              const label = splitInput.trim();
              if (!label) return;
              setSplitPromptOpen(false);
              startLiveLocalGroupsSim(game, label);
            }}
          >
            <div className="flex items-center justify-between border-b border-border/60 pb-2.5">
              <h3 className="font-display text-lg uppercase tracking-wider text-emerald-300">
                Qual o split?
              </h3>
              <button
                type="button"
                onClick={() => setSplitPromptOpen(false)}
                className="text-muted-foreground hover:text-bone"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-muted-foreground">
              As outras ligas serão simuladas até a Final e o campeão será salvo com esse split (CBLOL continua só Grupos).
            </p>
            <input
              type="text"
              autoFocus
              value={splitInput}
              onChange={(e) => setSplitInput(e.target.value)}
              placeholder="Ex: 2023 - 2"
              className="w-full border border-border bg-black/60 px-3 py-2 font-mono text-sm text-bone placeholder:text-muted-foreground focus:border-emerald-400 focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSplitPromptOpen(false)}
                className="border border-border px-3 py-1.5 font-display text-xs uppercase tracking-wider text-muted-foreground hover:text-bone"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={!splitInput.trim()}
                className="border border-emerald-400 bg-emerald-500/20 px-4 py-1.5 font-display text-xs font-bold uppercase tracking-wider text-emerald-200 hover:bg-emerald-500/35 disabled:opacity-40"
              >
                Iniciar Simulação
              </button>
            </div>
          </form>
        </div>
      )}

      <footer className="mt-12 border-t border-border/60 py-6 text-center text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
        Simulador não oficial · LoL é marca da Riot Games · CS2 é marca da Valve
      </footer>
    </div>
  );
}
