import { useMemo, useState } from "react";
import {
  Award,
  Flame,
  Heart,
  MessageSquare,
  Mic,
  RefreshCw,
  Repeat2,
  Send,
  Sparkles,
  TrendingDown,
  Trophy,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import type { Championship, GameId, Phase, Player, PlayerRole, Team } from "@/lib/lol/types";
import {
  buildSimulatorUniverseContext,
  debateWithBroadcastersAI,
  generateManagerDilemmaWithAI,
  generateRoundtablePodcastWithAI,
  generateSocialFeedWithAI,
  generateSplitAwardsWithAI,
  isGeminiEnabled,
  type AIManagerDilemma,
  type AIManagerDilemmaChoice,
  type AIRoundtableLine,
  type AISocialPost,
  type AISplitAwardsCommentary,
} from "@/lib/lol/ai-brain";
import { ensureRoster, pickStarters, playerOverall, rosterStrength } from "@/lib/lol/players";
import { getMomentumState, seasonRecords } from "@/lib/lol/momentum";
import { getLocalIdentityStatus } from "@/lib/lol/transfers";
import { useStore } from "@/lib/lol/store";
import { PlayerAvatar } from "./player-avatar";
import { TeamLogo } from "./team-logo";

type MediaSubTab = "social" | "dilemma" | "podcast" | "awards";

const ROLES_ORDER: PlayerRole[] = ["top", "jungle", "mid", "adc", "support"];
const ROLE_LABEL: Record<PlayerRole, string> = {
  top: "TOP",
  jungle: "JG",
  mid: "MID",
  adc: "ADC",
  support: "SUP",
};

interface ComputedAwards {
  mvp: { player: Player; team: Team; mvpCount: number; wins: number; losses: number } | null;
  rookie: { player: Player; team: Team; mvpCount: number; age: number } | null;
  disappointment: { team: Team; wins: number; losses: number; strength: number } | null;
  allPro: Array<{ role: PlayerRole; player: Player; team: Team; mvpCount: number }>;
  playedMatches: number;
}

export function LeagueMediaHub({
  championship,
  teams,
  phases,
}: {
  championship: Championship;
  teams: Team[];
  phases: Phase[];
}) {
  const { championships, career, applyClubDilemmaEffect } = useStore();
  const game: GameId = (championship.game ?? "lol") as GameId;
  const [subTab, setSubTab] = useState<MediaSubTab>("social");

  // --- Social Feed state ---
  const [socialLoading, setSocialLoading] = useState(false);
  const [socialFeed, setSocialFeed] = useState<{
    trendingTopics: string[];
    posts: AISocialPost[];
  } | null>(null);
  const [likedPosts, setLikedPosts] = useState<Record<number, boolean>>({});

  // --- Dilemma state ---
  const controlledName = career.controlledClub?.teamName?.trim().toLowerCase() ?? "";
  const defaultDilemmaTeamId = useMemo(() => {
    const mine = teams.find((t) => t.name.trim().toLowerCase() === controlledName);
    return mine?.id ?? teams[0]?.id ?? "";
  }, [teams, controlledName]);
  const [selectedTeamId, setSelectedTeamId] = useState<string>(defaultDilemmaTeamId);
  const [dilemmaLoading, setDilemmaLoading] = useState(false);
  const [dilemma, setDilemma] = useState<AIManagerDilemma | null>(null);
  const [resolvedChoice, setResolvedChoice] = useState<AIManagerDilemmaChoice | null>(null);
  const [dilemmaHistory, setDilemmaHistory] = useState<
    Array<{ title: string; teamName: string; choiceLabel: string; outcome: string }>
  >([]);

  // --- Podcast / Debate ao Vivo state ---
  const [podcastLoading, setPodcastLoading] = useState(false);
  const [debateInput, setDebateInput] = useState("");
  const [debateSending, setDebateSending] = useState(false);
  const [podcast, setPodcast] = useState<{
    episodeTitle: string;
    hotTake: string;
    dialogue: AIRoundtableLine[];
  } | null>(null);

  // --- Awards state ---
  const [awardsLoading, setAwardsLoading] = useState(false);
  const [awardsAI, setAwardsAI] = useState<AISplitAwardsCommentary | null>(null);

  const records = useMemo(() => seasonRecords(phases), [phases]);

  // Resumos reais da tabela e jogos recentes para alimentar a IA
  const leagueSnapshot = useMemo(() => {
    const teamById = new Map(teams.map((t) => [t.id, t]));
    const ranked = [...teams]
      .map((t) => {
        const rec = records.get(t.id);
        return { team: t, w: rec?.w ?? 0, l: rec?.l ?? 0, pct: rec?.winRate ?? 0.5 };
      })
      .sort((a, b) => b.w - a.w || a.l - b.l || b.pct - a.pct);

    const standingsSummary = ranked
      .slice(0, 8)
      .map((r, i) => `#${i + 1} ${r.team.name} (${r.w}V-${r.l}D)`)
      .join(", ");

    const finishedMatches = phases
      .flatMap((p) => p.matches)
      .filter((m) => m.winnerId && m.teamAId && m.teamBId && !m.bye);

    const recentMatchesSummary = finishedMatches
      .slice(-6)
      .map((m) => {
        const a = teamById.get(m.teamAId!);
        const b = teamById.get(m.teamBId!);
        const w = teamById.get(m.winnerId!);
        const mvpTxt = m.mvp ? ` (MVP: ${m.mvp.playerName})` : "";
        return `${a?.tag ?? "?"} ${m.scoreA ?? 0}x${m.scoreB ?? 0} ${b?.tag ?? "?"} [Venceu ${w?.name ?? "?"}]${mvpTxt}`;
      })
      .join(" | ");

    const myTeam = teams.find((t) => t.name.trim().toLowerCase() === controlledName);
    let controlledTeamSummary: string | undefined;
    if (myTeam) {
      const rec = records.get(myTeam.id);
      const st = pickStarters(ensureRoster(myTeam) ?? []);
      const idStatus = getLocalIdentityStatus(st, myTeam.region || championship.region);
      controlledTeamSummary = `${myTeam.name} (${rec?.w ?? 0}V-${rec?.l ?? 0}D, ${idStatus.importsCount} imports titulares — ${idStatus.label})`;
    }

    // Mapeamento EXATO de quais times estão em CADA fase/stage (ex: Stage 1 vs Stage 2 vs Stage 3 vs Playoffs)
    const phasesDetailedSummary = phases
      .map((ph) => {
        const phRec = seasonRecords([ph]);
        const activeIds = Array.from(
          new Set([
            ...(ph.seededTeamIds ?? []),
            ...ph.matches.flatMap((m) => [m.teamAId, m.teamBId]).filter((x): x is string => Boolean(x)),
            ...(ph.groups ?? []).flatMap((g) => g.teamIds),
          ]),
        );
        const directIds = ph.directTeamIds ?? [];
        const fmtTeam = (id: string) => {
          const tm = teamById.get(id);
          if (!tm) return null;
          const r = phRec.get(id);
          return r && r.played > 0 ? `${tm.name} (${r.w}V-${r.l}D)` : tm.name;
        };
        const activeList = activeIds.map(fmtTeam).filter(Boolean).join(", ");
        const directList = directIds.map((id) => teamById.get(id)?.name).filter(Boolean).join(", ");
        const openPairs = ph.matches
          .filter((m) => !m.winnerId && !m.bye && m.teamAId && m.teamBId)
          .slice(0, 8)
          .map((m) => `${teamById.get(m.teamAId!)?.name ?? "?"} vs ${teamById.get(m.teamBId!)?.name ?? "?"}`)
          .join(" | ");
        const parts: string[] = [];
        if (activeList) parts.push(`Times jogando NESTA fase: [${activeList}]`);
        if (directList) parts.push(`Times PRÉ-CLASSIFICADOS esperando nesta fase: [${directList}]`);
        if (openPairs) parts.push(`Próximos confrontos abertos: ${openPairs}`);
        if (parts.length === 0) parts.push("Aguardando definição da fase anterior");
        return `- ${ph.name}: ${parts.join(" · ")}`;
      })
      .join("\n");

    return {
      ranked,
      standingsSummary: standingsSummary || "Liga recém-iniciada (sem jogos concluídos ainda)",
      recentMatchesSummary: recentMatchesSummary || "Aguardando primeiras rodadas",
      controlledTeamSummary,
      phasesDetailedSummary,
    };
  }, [teams, phases, records, controlledName, championship.region]);

  // Cálculo objetivo dos prêmios da Gala de Premiação
  const computedAwards = useMemo<ComputedAwards>(() => {
    const mvpCounts = new Map<string, number>();
    let playedMatches = 0;
    for (const p of phases) {
      for (const m of p.matches) {
        if (m.winnerId && !m.bye) playedMatches++;
        if (m.mvp?.playerName) {
          const k = `${m.mvp.teamId}:${m.mvp.playerName.trim().toLowerCase()}`;
          mvpCounts.set(k, (mvpCounts.get(k) ?? 0) + 1);
        }
      }
    }

    const candidates: Array<{
      player: Player;
      team: Team;
      mvpCount: number;
      wins: number;
      losses: number;
      score: number;
    }> = [];

    for (const t of teams) {
      const rec = records.get(t.id);
      const wins = rec?.w ?? 0;
      const losses = rec?.l ?? 0;
      const winRate = rec?.winRate ?? 0.5;
      const starters = pickStarters(ensureRoster(t) ?? []);
      for (const p of starters) {
        const k = `${t.id}:${p.ign.trim().toLowerCase()}`;
        const mvpCount = mvpCounts.get(k) ?? 0;
        const ovr = playerOverall(p);
        const score = ovr * 0.55 + winRate * 28 + mvpCount * 7;
        candidates.push({ player: p, team: t, mvpCount, wins, losses, score });
      }
    }

    const sortedAll = [...candidates].sort((a, b) => b.score - a.score);
    const mvp = sortedAll[0] ?? null;

    const rookies = sortedAll.filter((c) => (c.player.age ?? 22) <= 21);
    const rookiePick = rookies[0] ?? sortedAll[1] ?? null;
    const rookie = rookiePick
      ? {
          player: rookiePick.player,
          team: rookiePick.team,
          mvpCount: rookiePick.mvpCount,
          age: rookiePick.player.age ?? 20,
        }
      : null;

    const allPro = ROLES_ORDER.map((role) => {
      const best = sortedAll.find((c) => c.player.role === role);
      return best ? { role, player: best.player, team: best.team, mvpCount: best.mvpCount } : null;
    }).filter((x): x is NonNullable<typeof x> => x !== null);

    // Maior decepção: time com elenco relativamente forte mas pior desempenho na tabela
    const disCandidates = teams
      .map((t) => {
        const rec = records.get(t.id);
        const wins = rec?.w ?? 0;
        const losses = rec?.l ?? 0;
        const played = wins + losses;
        const wr = played > 0 ? wins / played : 0.5;
        const str = Math.round(rosterStrength(ensureRoster(t)) ?? 65);
        // Quanto mais alto str e menor wr, maior a decepção
        const disappointmentScore = (str - 60) * 1.1 + (0.55 - wr) * 45;
        return { team: t, wins, losses, strength: str, disappointmentScore };
      })
      .sort((a, b) => b.disappointmentScore - a.disappointmentScore);

    const disappointment = disCandidates[0] ?? null;

    return { mvp, rookie, disappointment, allPro, playedMatches };
  }, [phases, teams, records]);

  // Resumo compacto de TODAS as ligas e torneios do simulador para a bancada responder sobre qualquer coisa
  const allLeaguesSummary = useMemo(() => {
    const sameGame = championships.filter((c) => (c.game ?? "lol") === game);
    const lines: string[] = [];
    for (const c of sameGame.slice(0, 14)) {
      const rec = seasonRecords(c.phases);
      const top = [...c.teams]
        .map((t) => ({ name: t.name, w: rec.get(t.id)?.w ?? 0, l: rec.get(t.id)?.l ?? 0 }))
        .sort((a, b) => b.w - a.w || a.l - b.l)
        .slice(0, 3);
      const lastChamp = c.history?.[0]?.teamName;
      const topTxt = top.some((x) => x.w + x.l > 0)
        ? top.map((x) => `${x.name} (${x.w}V-${x.l}D)`).join(", ")
        : `${c.teams.length} times`;
      lines.push(
        `${c.name}${c.season ? ` ${c.season}` : ""}: ${topTxt}${lastChamp ? ` | Último campeão: ${lastChamp}` : ""}`,
      );
    }
    return lines.join(" ; ");
  }, [championships, game]);

  const universeContext = useMemo(() => {
    const topTwo = leagueSnapshot.ranked.slice(0, 2).map((r) => r.team.name);
    return buildSimulatorUniverseContext({
      championships,
      career,
      game,
      focusTeamNames: topTwo,
    });
  }, [championships, career, game, leagueSnapshot.ranked]);

  // --- Handlers ---
  const handleGenerateSocial = async () => {
    setSocialLoading(true);
    setLikedPosts({});
    try {
      if (isGeminiEnabled()) {
        const res = await generateSocialFeedWithAI({
          championshipName: championship.name,
          season: championship.season,
          game,
          standingsSummary: leagueSnapshot.standingsSummary,
          recentMatchesSummary: leagueSnapshot.recentMatchesSummary,
          controlledTeamSummary: leagueSnapshot.controlledTeamSummary,
          universeContext,
        });
        setSocialFeed(res);
      } else {
        const leader = leagueSnapshot.ranked[0]?.team.name ?? teams[0]?.name ?? "Líder";
        const last =
          leagueSnapshot.ranked[leagueSnapshot.ranked.length - 1]?.team.name ?? "Lanterna";
        setSocialFeed({
          trendingTopics: [`#${championship.name.replace(/\s+/g, "")}`, leader, last, "Playoffs"],
          posts: [
            {
              author: "Sheep Esports",
              handle: "@Sheep_Esports",
              badge: "insider",
              content: `Fontes ligadas ao cenário indicam que clubes da ${championship.name} já sondam reforços pensando na próxima janela.`,
              likes: 1840,
              reposts: 420,
              timeAgo: "3m",
            },
            {
              author: "Torcedor Pistola",
              handle: "@CornetaEsports",
              badge: "torcedor",
              content: `Alguém explica como a ${leader} tá jogando nesse ritmo? Se continuar assim ninguém segura nos playoffs!`,
              likes: 920,
              reposts: 145,
              timeAgo: "11m",
            },
            {
              author: "Memes da Rodada",
              handle: "@MemesDoRift",
              badge: "meme",
              content: `A torcida da ${last} assistindo mais uma rodada no sofá esperando um milagre... 💀`,
              likes: 2310,
              reposts: 610,
              timeAgo: "18m",
            },
          ],
        });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao gerar Feed Social.");
    } finally {
      setSocialLoading(false);
    }
  };

  const handleGenerateDilemma = async () => {
    const targetTeam = teams.find((t) => t.id === selectedTeamId) ?? teams[0];
    if (!targetTeam) return;
    setDilemmaLoading(true);
    setResolvedChoice(null);
    try {
      const roster = ensureRoster(targetTeam) ?? [];
      const starters = pickStarters(roster);
      const rec = records.get(targetTeam.id);
      const importsCount = getLocalIdentityStatus(starters, targetTeam.region || championship.region).importsCount;
      if (isGeminiEnabled()) {
        const res = await generateManagerDilemmaWithAI({
          championshipName: championship.name,
          game,
          teamName: targetTeam.name,
          region: targetTeam.region || championship.region,
          rosterNames: starters.map((p) => `${p.ign} (${p.role.toUpperCase()})`),
          recordText: `${rec?.w ?? 0}V-${rec?.l ?? 0}D`,
          culture: targetTeam.culture ?? 50,
          synergy: targetTeam.synergy ?? 15,
          importsCount,
          universeContext,
        });
        setDilemma(res);
      } else {
        const star = starters[0]?.ign ?? targetTeam.tag;
        setDilemma({
          category: "vestiario",
          title: `Tensão nos treinos da ${targetTeam.tag}`,
          situation: `Após uma semana intensa de scrims, ${star} cobrou mais seriedade do elenco e pediu um bootcamp extra antes da reta final.`,
          involvedPlayer: star,
          choices: [
            {
              label: "Financiar bootcamp intensivo (-$120k)",
              style: "bold",
              outcomeText: "O investimento elevou o nível dos treinos e o elenco saiu unido e embalado.",
              cultureDelta: 6,
              synergyDelta: 5,
              cashDeltaK: -120,
              formDelta: 6,
            },
            {
              label: "Reunião fechada para acalmar os ânimos",
              style: "balanced",
              outcomeText: "A conversa trouxe estabilidade ao vestiário sem gastar caixa extra.",
              cultureDelta: 4,
              synergyDelta: 2,
              cashDeltaK: 0,
              formDelta: 2,
            },
            {
              label: "Manter rotina normal e cobrar resultados",
              style: "hard",
              outcomeText: "Parte do elenco achou a postura rígida demais, mas a disciplina aumentou.",
              cultureDelta: -4,
              synergyDelta: -1,
              cashDeltaK: 0,
              formDelta: 3,
            },
          ],
        });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao gerar dilema.");
    } finally {
      setDilemmaLoading(false);
    }
  };

  const handlePickDilemmaChoice = (choice: AIManagerDilemmaChoice) => {
    const targetTeam = teams.find((t) => t.id === selectedTeamId) ?? teams[0];
    if (!targetTeam || !dilemma || resolvedChoice) return;
    applyClubDilemmaEffect({
      championshipId: championship.id,
      teamId: targetTeam.id,
      teamName: targetTeam.name,
      game,
      cultureDelta: choice.cultureDelta,
      synergyDelta: choice.synergyDelta,
      formDelta: choice.formDelta,
      cashDeltaK: choice.cashDeltaK,
      label: `Dilema: ${dilemma.title}`,
    });
    setResolvedChoice(choice);
    setDilemmaHistory((prev) => [
      {
        title: dilemma.title,
        teamName: targetTeam.name,
        choiceLabel: choice.label,
        outcome: choice.outcomeText,
      },
      ...prev.slice(0, 5),
    ]);
    toast.success(`Decisão aplicada em ${targetTeam.name}!`);
  };

  const handleGeneratePodcast = async () => {
    setPodcastLoading(true);
    try {
      if (isGeminiEnabled()) {
        const res = await generateRoundtablePodcastWithAI({
          championshipName: championship.name,
          season: championship.season,
          game,
          standingsSummary: leagueSnapshot.standingsSummary,
          recentMatchesSummary: leagueSnapshot.recentMatchesSummary,
          phasesDetailedSummary: leagueSnapshot.phasesDetailedSummary,
          allLeaguesSummary,
          universeContext,
        });
        setPodcast(res);
      } else {
        const leader = leagueSnapshot.ranked[0]?.team.name ?? "Líder";
        const second = leagueSnapshot.ranked[1]?.team.name ?? "Vice-líder";
        const isCs2 = game === "cs2";
        setPodcast({
          episodeTitle: `Quem para a ${leader} na ${championship.name}?`,
          hotTake: `Se a ${second} encaixar o draft, pode surpreender nos playoffs!`,
          dialogue: [
            {
              speaker: isCs2 ? "gaules" : "baiano",
              name: isCs2 ? "Gaules" : "Baiano",
              role: isCs2 ? "Streamer · Tribo" : "Streamer · Ilha das Lendas",
              text: `Rapaziada, esquece! A ${leader} está jogando outro jogo nessa temporada, já pode entregar a taça!`,
            },
            {
              speaker: isCs2 ? "apoka" : "mylon",
              name: isCs2 ? "Apoka" : "Mylon",
              role: isCs2 ? "Analista" : "Comentarista",
              text: `Calma lá, menos emoção! Fase regular não ganha título — a ${second} tem muito mais casca em série decisiva.`,
            },
            {
              speaker: isCs2 ? "bt" : "schaeppi",
              name: isCs2 ? "BT" : "Schaeppi",
              role: isCs2 ? "Comentarista" : "Narrador",
              text: `Mas a confiança da ${leader} tá absurda! Se chegarem assim no internacional vão dar trabalho pra todo mundo!`,
            },
          ],
        });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao gerar Mesa Redonda.");
    } finally {
      setPodcastLoading(false);
    }
  };

  const handleSendDebateMessage = async (customText?: string) => {
    const msg = (customText ?? debateInput).trim();
    if (!msg || debateSending) return;
    setDebateInput("");
    const userLine: AIRoundtableLine = {
      speaker: "user",
      name: "Você",
      role: "Convidado Especial",
      text: msg,
    };
    const basePodcast = podcast ?? {
      episodeTitle: `Debate Ao Vivo · ${championship.name}`,
      hotTake: "Bancada aberta analisando todo o universo do simulador!",
      dialogue: [],
    };
    const updatedDialogue = [...basePodcast.dialogue, userLine];
    setPodcast({ ...basePodcast, dialogue: updatedDialogue });
    setDebateSending(true);
    try {
      if (isGeminiEnabled()) {
        const res = await debateWithBroadcastersAI({
          championshipName: championship.name,
          game,
          userMessage: msg,
          recentDialogue: updatedDialogue,
          allLeaguesSummary,
          standingsSummary: leagueSnapshot.standingsSummary,
          phasesDetailedSummary: leagueSnapshot.phasesDetailedSummary,
          universeContext,
        });
        const replies = Array.isArray(res?.replies) ? res.replies : [];
        setPodcast((prev) =>
          prev ? { ...prev, dialogue: [...prev.dialogue, ...replies] } : prev,
        );
      } else {
        const isCs2 = game === "cs2";
        const fallbackReplies: AIRoundtableLine[] = [
          {
            speaker: isCs2 ? "gaules" : "baiano",
            name: isCs2 ? "Gaules" : "Baiano",
            role: isCs2 ? "Streamer" : "Ilha das Lendas",
            text: `Boa pergunta! Olhando o que tá rolando na ${championship.name}, quem chegar embalado nos playoffs vai atropelar.`,
          },
          {
            speaker: isCs2 ? "apoka" : "mylon",
            name: isCs2 ? "Apoka" : "Mylon",
            role: isCs2 ? "Analista" : "Comentarista",
            text: `Discordo parcialmente — ative a IA Gemini no botão de baixo pra gente analisar todo o seu save em detalhes ao vivo!`,
          },
        ];
        setPodcast((prev) =>
          prev ? { ...prev, dialogue: [...prev.dialogue, ...fallbackReplies] } : prev,
        );
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao debater com a bancada.");
    } finally {
      setDebateSending(false);
    }
  };

  const handleGenerateAwards = async () => {
    setAwardsLoading(true);
    try {
      const mvpSummary = computedAwards.mvp
        ? `${computedAwards.mvp.player.ign} (${computedAwards.mvp.team.name}, ${computedAwards.mvp.wins}V-${computedAwards.mvp.losses}D, ${computedAwards.mvp.mvpCount} MVPs)`
        : "Indefinido";
      const rookieSummary = computedAwards.rookie
        ? `${computedAwards.rookie.player.ign} (${computedAwards.rookie.team.name}, ${computedAwards.rookie.age} anos)`
        : "Indefinido";
      const disappointmentSummary = computedAwards.disappointment
        ? `${computedAwards.disappointment.team.name} (${computedAwards.disappointment.wins}V-${computedAwards.disappointment.losses}D)`
        : "Indefinido";
      const allProList = computedAwards.allPro
        .map((a) => `${ROLE_LABEL[a.role]}: ${a.player.ign} (${a.team.tag})`)
        .join(", ");

      if (isGeminiEnabled()) {
        const res = await generateSplitAwardsWithAI({
          championshipName: championship.name,
          season: championship.season,
          game,
          mvpSummary,
          rookieSummary,
          disappointmentSummary,
          allProList,
          universeContext,
        });
        setAwardsAI(res);
      } else {
        setAwardsAI({
          ceremonyHeadline: `Noite de Gala da ${championship.name} ${championship.season ?? ""}`,
          mvpReason: `${computedAwards.mvp?.player.ign ?? "O craque"} carregou o time nas horas decisivas e dominou a temporada.`,
          rookieReason: `${computedAwards.rookie?.player.ign ?? "A revelação"} mostrou personalidade de veterano logo cedo.`,
          disappointmentReason: `${computedAwards.disappointment?.team.name ?? "O clube"} ficou muito abaixo do que a torcida esperava.`,
          allProSummary: `Um quinteto de respeito que resume o mais alto nível da ${championship.name}.`,
        });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao gerar comentários da Gala.");
    } finally {
      setAwardsLoading(false);
    }
  };

  const badgeStyle = (b: AISocialPost["badge"]) => {
    if (b === "insider") return "border-sky-400/50 bg-sky-500/15 text-sky-300";
    if (b === "pro") return "border-gold/60 bg-gold/15 text-gold";
    if (b === "meme") return "border-fuchsia-400/50 bg-fuchsia-500/15 text-fuchsia-300";
    if (b === "jornalista") return "border-emerald-400/50 bg-emerald-500/15 text-emerald-300";
    return "border-amber-400/50 bg-amber-500/15 text-amber-300";
  };

  const selectedDilemmaTeam = teams.find((t) => t.id === selectedTeamId) ?? teams[0];
  const selectedTeamForm = selectedDilemmaTeam
    ? Math.round(getMomentumState(championship.momentum, selectedDilemmaTeam.id).form)
    : 50;

  return (
    <div className="space-y-5">
      {/* Navegação interna do Hub */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gold/30 bg-card/80 p-3">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: "social", label: "📱 Feed Social (X)", icon: MessageSquare },
              { id: "dilemma", label: "⚡ Dilemas do Vestiário", icon: Zap },
              { id: "podcast", label: "🎧 Mesa Redonda", icon: Mic },
              { id: "awards", label: "🏆 Gala de Premiação", icon: Award },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-display text-xs uppercase tracking-wider transition-all ${
                subTab === t.id
                  ? "border-gold bg-gold/20 text-gold shadow-[0_0_14px_rgba(234,179,8,0.2)]"
                  : "border-border/60 bg-black/30 text-muted-foreground hover:border-gold/40 hover:text-bone"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
          {isGeminiEnabled() ? "✨ IA Gemini Ativa" : "Modo Local (ative Gemini para IA completa)"}
        </span>
      </div>

      {/* 1. FEED SOCIAL */}
      {subTab === "social" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/60 bg-black/40 p-4">
            <div>
              <h3 className="font-display text-xl uppercase tracking-wider text-bone">
                📱 Feed Social — {championship.name}
              </h3>
              <p className="text-xs text-muted-foreground">
                Reações da torcida, memes, vazamentos de mercado e provocações reagindo ao momento atual da liga.
              </p>
            </div>
            <button
              type="button"
              disabled={socialLoading}
              onClick={handleGenerateSocial}
              className="inline-flex items-center gap-2 rounded-lg border border-gold bg-gold/15 px-4 py-2 font-display text-xs font-bold uppercase tracking-wider text-gold hover:bg-gold/25 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${socialLoading ? "animate-spin" : ""}`} />
              {socialLoading ? "Gerando posts..." : socialFeed ? "Atualizar Feed" : "✨ Gerar Feed da Rodada"}
            </button>
          </div>

          {socialFeed ? (
            <div className="space-y-4">
              {socialFeed.trendingTopics.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                    Em alta:
                  </span>
                  {socialFeed.trendingTopics.map((tag, i) => (
                    <span
                      key={i}
                      className="rounded-full border border-sky-400/30 bg-sky-500/10 px-2.5 py-0.5 font-mono text-[11px] font-bold text-sky-300"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {socialFeed.posts.map((post, idx) => {
                  const liked = !!likedPosts[idx];
                  return (
                    <div
                      key={idx}
                      className="flex flex-col justify-between gap-3 rounded-xl border border-border/60 bg-card/70 p-4 transition-colors hover:border-gold/40"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="truncate font-bold text-sm text-bone">{post.author}</span>
                              <span
                                className={`rounded border px-1.5 py-0.5 font-mono text-[9px] uppercase ${badgeStyle(post.badge)}`}
                              >
                                {post.badge}
                              </span>
                            </div>
                            <div className="font-mono text-[10px] text-muted-foreground">
                              {post.handle} · {post.timeAgo}
                            </div>
                          </div>
                        </div>
                        <p className="text-sm leading-relaxed text-bone/90">{post.content}</p>
                      </div>
                      <div className="flex items-center gap-5 border-t border-border/40 pt-2 font-mono text-[11px] text-muted-foreground">
                        <button
                          type="button"
                          onClick={() =>
                            setLikedPosts((prev) => ({ ...prev, [idx]: !prev[idx] }))
                          }
                          className={`inline-flex items-center gap-1 transition-colors ${
                            liked ? "text-rose-400" : "hover:text-rose-300"
                          }`}
                        >
                          <Heart className={`h-3.5 w-3.5 ${liked ? "fill-current" : ""}`} />
                          {(post.likes + (liked ? 1 : 0)).toLocaleString("pt-BR")}
                        </button>
                        <span className="inline-flex items-center gap-1">
                          <Repeat2 className="h-3.5 w-3.5" />
                          {post.reposts.toLocaleString("pt-BR")}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-border/60 bg-black/30 p-10 text-center">
              <p className="text-sm text-muted-foreground">
                Clique em <strong className="text-gold">✨ Gerar Feed da Rodada</strong> para ver o que a torcida,
                os insiders e os memes estão falando sobre a {championship.name} agora!
              </p>
            </div>
          )}
        </div>
      )}

      {/* 2. DILEMAS DO VESTIÁRIO */}
      {subTab === "dilemma" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-black/40 p-4">
            <div className="space-y-1">
              <h3 className="font-display text-xl uppercase tracking-wider text-bone">
                ⚡ Dilemas & Crises de Vestiário
              </h3>
              <p className="text-xs text-muted-foreground">
                Situações reais de bastidores com consequências diretas em Cultura, Sinergia, Moral e Caixa.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedTeamId}
                onChange={(e) => {
                  setSelectedTeamId(e.target.value);
                  setDilemma(null);
                  setResolvedChoice(null);
                }}
                className="rounded-lg border border-border bg-card px-3 py-2 text-xs font-mono text-bone"
              >
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                    {t.name.trim().toLowerCase() === controlledName ? " ★ (Seu Clube)" : ""}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={dilemmaLoading}
                onClick={handleGenerateDilemma}
                className="inline-flex items-center gap-2 rounded-lg border border-amber-400 bg-amber-500/15 px-4 py-2 font-display text-xs font-bold uppercase tracking-wider text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
              >
                <Zap className={`h-3.5 w-3.5 ${dilemmaLoading ? "animate-pulse" : ""}`} />
                {dilemmaLoading ? "Criando crise..." : "⚡ Novo Evento / Dilema"}
              </button>
            </div>
          </div>

          {selectedDilemmaTeam && (
            <div className="flex flex-wrap items-center gap-4 rounded-xl border border-border/50 bg-card/50 px-4 py-2.5 text-xs font-mono">
              <div className="flex items-center gap-2">
                <TeamLogo team={selectedDilemmaTeam} size={26} />
                <strong className="text-bone">{selectedDilemmaTeam.name}</strong>
              </div>
              <span className="text-muted-foreground">
                Cultura: <strong className="text-gold">{selectedDilemmaTeam.culture ?? 50}/100</strong>
              </span>
              <span className="text-muted-foreground">
                Sinergia: <strong className="text-sky-300">{selectedDilemmaTeam.synergy ?? 15}/50</strong>
              </span>
              <span className="text-muted-foreground">
                Moral (Forma): <strong className="text-emerald-300">{selectedTeamForm}/100</strong>
              </span>
            </div>
          )}

          {dilemma ? (
            <div className="rounded-xl border-2 border-amber-400/50 bg-gradient-to-b from-amber-500/10 via-black/70 to-black/80 p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span className="rounded-full border border-amber-400/50 bg-amber-500/20 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-widest text-amber-200">
                  {dilemma.category}
                </span>
                {dilemma.involvedPlayer && (
                  <span className="font-mono text-[11px] text-gold">
                    Envolvido: <strong>{dilemma.involvedPlayer}</strong>
                  </span>
                )}
              </div>
              <h4 className="font-display text-2xl uppercase tracking-wider text-bone">
                {dilemma.title}
              </h4>
              <p className="text-sm leading-relaxed text-bone/90">{dilemma.situation}</p>

              {resolvedChoice ? (
                <div className="rounded-lg border border-emerald-400/50 bg-emerald-500/10 p-4 space-y-2">
                  <div className="font-mono text-xs font-bold uppercase tracking-wider text-emerald-300">
                    ✓ Decisão tomada: {resolvedChoice.label}
                  </div>
                  <p className="text-sm text-bone/90">{resolvedChoice.outcomeText}</p>
                  <div className="flex flex-wrap gap-2 pt-1 font-mono text-[11px]">
                    {resolvedChoice.cultureDelta !== 0 && (
                      <span
                        className={`rounded border px-2 py-0.5 ${
                          resolvedChoice.cultureDelta > 0
                            ? "border-emerald-400/40 text-emerald-300"
                            : "border-rose-400/40 text-rose-300"
                        }`}
                      >
                        Cultura {resolvedChoice.cultureDelta > 0 ? "+" : ""}
                        {resolvedChoice.cultureDelta}
                      </span>
                    )}
                    {resolvedChoice.synergyDelta !== 0 && (
                      <span
                        className={`rounded border px-2 py-0.5 ${
                          resolvedChoice.synergyDelta > 0
                            ? "border-emerald-400/40 text-emerald-300"
                            : "border-rose-400/40 text-rose-300"
                        }`}
                      >
                        Sinergia {resolvedChoice.synergyDelta > 0 ? "+" : ""}
                        {resolvedChoice.synergyDelta}
                      </span>
                    )}
                    {resolvedChoice.formDelta !== 0 && (
                      <span
                        className={`rounded border px-2 py-0.5 ${
                          resolvedChoice.formDelta > 0
                            ? "border-emerald-400/40 text-emerald-300"
                            : "border-rose-400/40 text-rose-300"
                        }`}
                      >
                        Moral {resolvedChoice.formDelta > 0 ? "+" : ""}
                        {resolvedChoice.formDelta}
                      </span>
                    )}
                    {resolvedChoice.cashDeltaK !== 0 && (
                      <span
                        className={`rounded border px-2 py-0.5 ${
                          resolvedChoice.cashDeltaK > 0
                            ? "border-gold/50 text-gold"
                            : "border-rose-400/40 text-rose-300"
                        }`}
                      >
                        Caixa {resolvedChoice.cashDeltaK > 0 ? "+$" : "-$"}
                        {Math.abs(resolvedChoice.cashDeltaK)}k
                      </span>
                    )}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
                  {dilemma.choices.map((ch, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => handlePickDilemmaChoice(ch)}
                      className="flex flex-col justify-between gap-2 rounded-lg border border-border/70 bg-black/50 p-3.5 text-left transition-all hover:border-gold hover:bg-gold/10"
                    >
                      <span className="font-display text-sm uppercase tracking-wider text-bone">
                        {ch.label}
                      </span>
                      <div className="flex flex-wrap gap-1.5 font-mono text-[10px] text-muted-foreground">
                        {ch.cultureDelta !== 0 && (
                          <span>
                            Cultura {ch.cultureDelta > 0 ? "+" : ""}
                            {ch.cultureDelta}
                          </span>
                        )}
                        {ch.synergyDelta !== 0 && (
                          <span>
                            Sinergia {ch.synergyDelta > 0 ? "+" : ""}
                            {ch.synergyDelta}
                          </span>
                        )}
                        {ch.formDelta !== 0 && (
                          <span>
                            Moral {ch.formDelta > 0 ? "+" : ""}
                            {ch.formDelta}
                          </span>
                        )}
                        {ch.cashDeltaK !== 0 && (
                          <span>
                            {ch.cashDeltaK > 0 ? "+$" : "-$"}
                            {Math.abs(ch.cashDeltaK)}k
                          </span>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-border/60 bg-black/30 p-10 text-center">
              <p className="text-sm text-muted-foreground">
                Clique em <strong className="text-amber-300">⚡ Novo Evento / Dilema</strong> para enfrentar uma
                crise real de vestiário, torcida ou mercado no seu clube!
              </p>
            </div>
          )}

          {dilemmaHistory.length > 0 && (
            <div className="space-y-2">
              <div className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                Histórico de decisões recentes
              </div>
              {dilemmaHistory.map((h, i) => (
                <div
                  key={i}
                  className="rounded-lg border border-border/40 bg-black/30 px-3 py-2 text-xs text-muted-foreground"
                >
                  <strong className="text-bone">{h.teamName}</strong> · {h.title} →{" "}
                  <span className="text-gold">{h.choiceLabel}</span> — {h.outcome}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 3. MESA REDONDA / DEBATE AO VIVO COM APRESENTADORES & STREAMERS */}
      {subTab === "podcast" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-violet-500/30 bg-black/40 p-4">
            <div>
              <h3 className="font-display text-xl uppercase tracking-wider text-bone">
                🎧 Mesa Redonda &amp; Debate Ao Vivo
              </h3>
              <p className="text-xs text-muted-foreground">
                {game === "cs2"
                  ? "Gaules, Apoka e BT debatem ao vivo com você analisando todas as ligas, Hall da Fama e elencos do simulador!"
                  : "Baiano, Mylon, Schaeppi e Djoko debatem ao vivo com você analisando todas as ligas, Hall da Fama e elencos do simulador!"}
              </p>
            </div>
            <button
              type="button"
              disabled={podcastLoading}
              onClick={handleGeneratePodcast}
              className="inline-flex items-center gap-2 rounded-lg border border-violet-400 bg-violet-500/15 px-4 py-2 font-display text-xs font-bold uppercase tracking-wider text-violet-200 hover:bg-violet-500/25 disabled:opacity-50"
            >
              <Mic className={`h-3.5 w-3.5 ${podcastLoading ? "animate-pulse" : ""}`} />
              {podcastLoading ? "Abrindo live..." : podcast ? "Novo Episódio" : "🎧 Abrir Mesa Redonda"}
            </button>
          </div>

          <div className="rounded-xl border border-violet-400/40 bg-gradient-to-b from-violet-950/30 via-black/70 to-black/80 p-5 space-y-4">
            {podcast && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 pb-3">
                <div>
                  <span className="font-mono text-[10px] uppercase tracking-widest text-violet-300">
                    🎙️ NO AR · BANCADA AO VIVO
                  </span>
                  <h4 className="font-display text-2xl uppercase tracking-wider text-bone">
                    {podcast.episodeTitle}
                  </h4>
                </div>
                <span className="rounded-lg border border-rose-400/40 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-200">
                  <Flame className="mr-1 inline h-3.5 w-3.5 text-rose-400" />
                  <strong>Hot Take:</strong> {podcast.hotTake}
                </span>
              </div>
            )}

            {podcast && podcast.dialogue.length > 0 ? (
              <div className="max-h-[420px] space-y-3 overflow-y-auto pr-1">
                {podcast.dialogue.map((line, i) => {
                  const isUser = line.speaker === "user";
                  const styleMap: Record<string, { badge: string; box: string; name: string; init: string }> = {
                    baiano: { badge: "border-emerald-400 bg-emerald-500/20 text-emerald-200", box: "border-emerald-500/30 bg-emerald-950/25", name: "text-emerald-300", init: "BA" },
                    mylon: { badge: "border-rose-400 bg-rose-500/20 text-rose-200", box: "border-rose-500/30 bg-rose-950/25", name: "text-rose-300", init: "MY" },
                    schaeppi: { badge: "border-amber-400 bg-amber-500/20 text-amber-200", box: "border-amber-500/30 bg-amber-950/25", name: "text-amber-300", init: "SC" },
                    djoko: { badge: "border-sky-400 bg-sky-500/20 text-sky-200", box: "border-sky-500/30 bg-sky-950/25", name: "text-sky-300", init: "DJ" },
                    gaules: { badge: "border-emerald-400 bg-emerald-500/20 text-emerald-200", box: "border-emerald-500/30 bg-emerald-950/25", name: "text-emerald-300", init: "GA" },
                    apoka: { badge: "border-sky-400 bg-sky-500/20 text-sky-200", box: "border-sky-500/30 bg-sky-950/25", name: "text-sky-300", init: "AP" },
                    bt: { badge: "border-amber-400 bg-amber-500/20 text-amber-200", box: "border-amber-500/30 bg-amber-950/25", name: "text-amber-300", init: "BT" },
                    user: { badge: "border-gold bg-gold/25 text-gold", box: "border-gold/50 bg-gold/10", name: "text-gold", init: "VC" },
                  };
                  const st = styleMap[line.speaker] ?? styleMap.baiano;
                  return (
                    <div
                      key={i}
                      className={`flex gap-3 ${isUser ? "flex-row-reverse text-right" : "flex-row"}`}
                    >
                      <div
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border font-display text-xs font-bold ${st.badge}`}
                      >
                        {st.init}
                      </div>
                      <div className={`max-w-xl rounded-xl border px-4 py-2.5 ${st.box}`}>
                        <div className={`mb-0.5 font-mono text-[10px] font-bold uppercase tracking-wider ${st.name}`}>
                          {line.name}
                          {line.role ? <span className="ml-1.5 opacity-75">· {line.role}</span> : null}
                        </div>
                        <p className="text-sm leading-relaxed text-bone/95">{line.text}</p>
                      </div>
                    </div>
                  );
                })}
                {debateSending && (
                  <div className="font-mono text-xs text-violet-300 animate-pulse pl-12">
                    🎙️ Bancada analisando todo o simulador para responder...
                  </div>
                )}
              </div>
            ) : (
              <div className="py-6 text-center text-sm text-muted-foreground">
                Clique em <strong className="text-violet-300">🎧 Abrir Mesa Redonda</strong> ou mande sua opinião abaixo para começar o debate ao vivo!
              </div>
            )}

            {/* Caixa interativa pro usuário debater ao vivo com a bancada */}
            <div className="space-y-2 border-t border-border/50 pt-3">
              <div className="flex flex-wrap gap-1.5">
                {[
                  "Quem é o grande favorito ao Worlds esse ano?",
                  "Qual time tá mais decepcionando no simulador?",
                  "O que vocês acham das contratações e guerras de mercado?",
                ].map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={debateSending}
                    onClick={() => void handleSendDebateMessage(q)}
                    className="rounded-full border border-violet-400/35 bg-violet-500/10 px-2.5 py-1 text-[11px] text-violet-200 transition-colors hover:bg-violet-500/25 disabled:opacity-40"
                  >
                    💬 {q}
                  </button>
                ))}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSendDebateMessage();
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={debateInput}
                  onChange={(e) => setDebateInput(e.target.value)}
                  disabled={debateSending}
                  placeholder="Entre no debate! Pergunte sobre qualquer liga, Worlds, time, jogador ou polêmica..."
                  className="flex-1 rounded-lg border border-border/70 bg-black/60 px-3 py-2 text-sm text-bone placeholder:text-muted-foreground focus:border-violet-400 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={debateSending || !debateInput.trim()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-gold bg-gold/20 px-4 py-2 font-display text-xs font-bold uppercase tracking-wider text-gold hover:bg-gold/35 disabled:opacity-40"
                >
                  <Send className="h-3.5 w-3.5" />
                  Debater
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* 4. GALA DE PREMIAÇÃO DO SPLIT */}
      {subTab === "awards" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gold/40 bg-gradient-to-r from-gold/15 via-black/70 to-gold/10 p-4">
            <div>
              <h3 className="font-display text-2xl uppercase tracking-wider text-gold">
                🏆 {awardsAI?.ceremonyHeadline ?? `Gala de Premiação — ${championship.name}`}
              </h3>
              <p className="text-xs text-muted-foreground">
                Prêmios oficiais calculados pela campanha real ({computedAwards.playedMatches} jogos registrados).
              </p>
            </div>
            <button
              type="button"
              disabled={awardsLoading}
              onClick={handleGenerateAwards}
              className="inline-flex items-center gap-2 rounded-lg border border-gold bg-gold px-4 py-2 font-display text-xs font-black uppercase tracking-wider text-ink hover:bg-gold/90 disabled:opacity-50"
            >
              <Sparkles className={`h-3.5 w-3.5 ${awardsLoading ? "animate-spin" : ""}`} />
              {awardsLoading ? "Preparando discursos..." : "✨ Narrar Cerimônia com IA"}
            </button>
          </div>

          {/* 3 Destaques Individuais */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {/* MVP */}
            <div className="rounded-xl border-2 border-gold/60 bg-gradient-to-b from-gold/15 to-black/80 p-4 space-y-3">
              <div className="flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-widest text-gold">
                <Trophy className="h-4 w-4" /> MVP do Split
              </div>
              {computedAwards.mvp ? (
                <div className="flex items-center gap-3">
                  <PlayerAvatar
                    ign={computedAwards.mvp.player.ign}
                    role={computedAwards.mvp.player.role}
                    size="lg"
                    highlight
                  />
                  <div className="min-w-0">
                    <div className="truncate font-display text-2xl uppercase text-bone">
                      {computedAwards.mvp.player.ign}
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <TeamLogo team={computedAwards.mvp.team} size={18} />
                      <span>{computedAwards.mvp.team.name}</span>
                    </div>
                    <div className="mt-1 font-mono text-[10px] text-gold">
                      {ROLE_LABEL[computedAwards.mvp.player.role]} · {computedAwards.mvp.wins}V-
                      {computedAwards.mvp.losses}D · {computedAwards.mvp.mvpCount} MVP(s)
                    </div>
                  </div>
                </div>
              ) : null}
              {awardsAI?.mvpReason && (
                <p className="text-xs italic text-bone/85">“{awardsAI.mvpReason}”</p>
              )}
            </div>

            {/* Revelação */}
            <div className="rounded-xl border border-emerald-400/50 bg-gradient-to-b from-emerald-500/10 to-black/80 p-4 space-y-3">
              <div className="flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-widest text-emerald-300">
                <Sparkles className="h-4 w-4" /> Revelação do Split
              </div>
              {computedAwards.rookie ? (
                <div className="flex items-center gap-3">
                  <PlayerAvatar
                    ign={computedAwards.rookie.player.ign}
                    role={computedAwards.rookie.player.role}
                    size="lg"
                  />
                  <div className="min-w-0">
                    <div className="truncate font-display text-2xl uppercase text-bone">
                      {computedAwards.rookie.player.ign}
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <TeamLogo team={computedAwards.rookie.team} size={18} />
                      <span>{computedAwards.rookie.team.name}</span>
                    </div>
                    <div className="mt-1 font-mono text-[10px] text-emerald-300">
                      {ROLE_LABEL[computedAwards.rookie.player.role]} · {computedAwards.rookie.age} anos
                    </div>
                  </div>
                </div>
              ) : null}
              {awardsAI?.rookieReason && (
                <p className="text-xs italic text-bone/85">“{awardsAI.rookieReason}”</p>
              )}
            </div>

            {/* Maior Decepção */}
            <div className="rounded-xl border border-rose-500/40 bg-gradient-to-b from-rose-500/10 to-black/80 p-4 space-y-3">
              <div className="flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-widest text-rose-300">
                <TrendingDown className="h-4 w-4" /> Maior Decepção
              </div>
              {computedAwards.disappointment ? (
                <div className="flex items-center gap-3">
                  <TeamLogo team={computedAwards.disappointment.team} size={56} />
                  <div className="min-w-0">
                    <div className="truncate font-display text-2xl uppercase text-bone">
                      {computedAwards.disappointment.team.name}
                    </div>
                    <div className="mt-1 font-mono text-xs text-rose-300">
                      Campanha: {computedAwards.disappointment.wins}V -{" "}
                      {computedAwards.disappointment.losses}D
                    </div>
                  </div>
                </div>
              ) : null}
              {awardsAI?.disappointmentReason && (
                <p className="text-xs italic text-bone/85">“{awardsAI.disappointmentReason}”</p>
              )}
            </div>
          </div>

          {/* 1º Time All-Pro */}
          <div className="rounded-xl border border-gold/30 bg-card/70 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-display text-lg uppercase tracking-wider text-gold">
                ⭐ 1º Time All-Pro da Temporada
              </div>
              {awardsAI?.allProSummary && (
                <span className="text-xs italic text-muted-foreground">
                  “{awardsAI.allProSummary}”
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {computedAwards.allPro.map((slot) => (
                <div
                  key={slot.role}
                  className="flex flex-col items-center gap-2 rounded-lg border border-border/60 bg-black/40 p-3 text-center"
                >
                  <span className="rounded border border-gold/40 bg-gold/10 px-2 py-0.5 font-mono text-[10px] font-bold text-gold">
                    {ROLE_LABEL[slot.role]}
                  </span>
                  <PlayerAvatar ign={slot.player.ign} role={slot.role} size="md" highlight />
                  <div className="truncate font-display text-base uppercase text-bone">
                    {slot.player.ign}
                  </div>
                  <div className="flex items-center gap-1 text-[10px] font-mono text-muted-foreground">
                    <TeamLogo team={slot.team} size={16} />
                    <span>{slot.team.tag}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
