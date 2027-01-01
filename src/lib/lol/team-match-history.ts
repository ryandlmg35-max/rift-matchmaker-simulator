import { canonicalTournamentName } from "./international";
import type { BestOf, Championship, GameId, Match, Phase, Team } from "./types";

export type TeamMatchOutcome = "win" | "loss" | "upcoming";

export interface TeamCompetitionMatch {
  id: string;
  phaseName: string;
  phaseIdx: number;
  roundLabel: string;
  roundNum: number;
  bestOf?: BestOf;
  outcome: TeamMatchOutcome;
  teamScore: number | null;
  opponentScore: number | null;
  opponentName: string;
  opponentTeam?: Team;
  isTbdOpponent: boolean;
  mvp?: string;
  archived: boolean;
}

export interface TeamCompetitionGroup {
  key: string;
  championshipId?: string;
  label: string;
  champName: string;
  splitLabel: string;
  champLogo?: string;
  division: "serieA" | "serieB" | "intl";
  isInternational: boolean;
  archived: boolean;
  wins: number;
  losses: number;
  upcoming: number;
  total: number;
  winRate: number | null;
  matches: TeamCompetitionMatch[];
  sortYear: number;
  isCurrentContext: boolean;
}

function norm(s?: string): string {
  return (s ?? "").trim().toLowerCase();
}

function isIntlChamp(c: Championship): boolean {
  if (c.internationalLevel === "major" || c.internationalLevel === "minor") return true;
  if (c.isInternational === true) return true;
  if (c.internationalLevel === "none" || c.isInternational === false) return false;
  const regs = new Set(
    c.teams.map((t) => (t.region ?? "").trim().toUpperCase()).filter(Boolean),
  );
  return regs.size > 1;
}

function extractSortYear(splitLabel: string, fallbackIso?: string): number {
  const m = splitLabel.match(/\b(20\d{2})\b/);
  const sp = splitLabel.match(/(?:-\s*|split\s*)([1-4])\b/i);
  if (m) return Number(m[1]) * 10 + (sp ? Number(sp[1]) : 0);
  if (fallbackIso) {
    const t = Date.parse(fallbackIso);
    if (!Number.isNaN(t)) return new Date(t).getUTCFullYear() * 10;
  }
  return 0;
}

function formatRoundLabel(phase: Phase | null, match: Pick<Match, "round" | "roundName" | "bracketSide" | "groupId">): string {
  if (match.roundName?.trim()) return match.roundName.trim();
  if (match.groupId === "cross-conference") {
    return typeof match.round === "number" ? `Inter-Conferência · R${match.round}` : "Inter-Conferência";
  }
  if (match.bracketSide === "grand") return "Grande Final";
  if (match.bracketSide === "reset") return "Reset da Chave";
  if (match.bracketSide === "lower") {
    return typeof match.round === "number" ? `Chave Inferior R${match.round + 1}` : "Chave Inferior";
  }
  if (phase?.kind === "groups" && match.groupId && phase.groups) {
    const g = phase.groups.find((gr) => gr.id === match.groupId);
    if (g) {
      return typeof match.round === "number" ? `${g.name} · R${match.round}` : g.name;
    }
  }
  if (typeof match.round === "number") {
    const displayRound = phase?.kind === "bracket" ? match.round + 1 : match.round;
    return `Rodada ${displayRound}`;
  }
  return phase?.name ?? "Partida";
}

export function buildTeamCompetitionHistory(params: {
  team: Team;
  game: GameId;
  championships: Championship[];
  currentChampionshipId?: string;
}): TeamCompetitionGroup[] {
  const { team, game, championships, currentChampionshipId } = params;
  const myNameKey = norm(team.name);
  if (!myNameKey) return [];

  // Mapa global de times conhecidos (por nome normalizado) para logos/tags em jogos arquivados
  const globalTeamByName = new Map<string, Team>();
  for (const c of championships) {
    if ((c.game ?? "lol") !== game) continue;
    for (const t of [...c.teams, ...(c.serieB?.teams ?? []), ...(c.formerTeams ?? [])]) {
      const k = norm(t.name);
      if (k && (!globalTeamByName.has(k) || (!globalTeamByName.get(k)?.logo && t.logo))) {
        globalTeamByName.set(k, t);
      }
    }
  }

  const seenChampIds = new Set<string>();
  const groups: TeamCompetitionGroup[] = [];
  const seenKeys = new Set<string>();

  const collectFromPhases = (paramsPhase: {
    champ: Championship;
    division: "serieA" | "serieB" | "intl";
    champName: string;
    splitLabel: string;
    allTeams: Team[];
    phases: Phase[];
  }) => {
    const { champ, division, champName, splitLabel, allTeams, phases } = paramsPhase;
    const isIntl = division === "intl";
    const teamById = new Map<string, Team>();
    const myIds = new Set<string>();
    for (const t of allTeams) {
      teamById.set(t.id, t);
      if (norm(t.name) === myNameKey) myIds.add(t.id);
    }
    if (myIds.size === 0) return;

    const matches: TeamCompetitionMatch[] = [];
    let wins = 0;
    let losses = 0;
    let upcoming = 0;

    phases.forEach((p, phaseIdx) => {
      if (p.skipped) return;
      for (const m of p.matches) {
        if (m.bye) continue;
        const isA = Boolean(m.teamAId && myIds.has(m.teamAId));
        const isB = Boolean(m.teamBId && myIds.has(m.teamBId));
        if (!isA && !isB) continue;

        const oppId = isA ? m.teamBId : m.teamAId;
        const oppTeam = oppId ? teamById.get(oppId) : undefined;
        const isTbd = !oppTeam;
        const oppName = oppTeam?.name ?? "TBD (A definir)";

        let outcome: TeamMatchOutcome = "upcoming";
        let teamScore: number | null = null;
        let oppScore: number | null = null;

        if (m.winnerId) {
          const iWon = myIds.has(m.winnerId);
          outcome = iWon ? "win" : "loss";
          if (iWon) wins += 1;
          else losses += 1;

          const sA = typeof m.scoreA === "number" ? m.scoreA : null;
          const sB = typeof m.scoreB === "number" ? m.scoreB : null;
          if (sA !== null && sB !== null) {
            teamScore = isA ? sA : sB;
            oppScore = isA ? sB : sA;
          } else {
            teamScore = iWon ? 1 : 0;
            oppScore = iWon ? 0 : 1;
          }
        } else {
          upcoming += 1;
        }

        matches.push({
          id: m.id,
          phaseName: p.name,
          phaseIdx,
          roundLabel: formatRoundLabel(p, m),
          roundNum: typeof m.round === "number" ? m.round : 0,
          bestOf: m.bestOf,
          outcome,
          teamScore,
          opponentScore: oppScore,
          opponentName: oppName,
          opponentTeam: oppTeam,
          isTbdOpponent: isTbd,
          mvp: m.mvp?.playerName,
          archived: false,
        });
      }
    });

    if (matches.length === 0) return;

    matches.sort((a, b) => {
      if (a.phaseIdx !== b.phaseIdx) return a.phaseIdx - b.phaseIdx;
      return a.roundNum - b.roundNum;
    });

    const key = `${champ.id}:::${division}:::${norm(splitLabel)}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);

    const played = wins + losses;
    groups.push({
      key,
      championshipId: champ.id,
      label: `${champName} · ${splitLabel}`,
      champName,
      splitLabel,
      champLogo: champ.logo,
      division,
      isInternational: isIntl,
      archived: false,
      wins,
      losses,
      upcoming,
      total: matches.length,
      winRate: played > 0 ? Math.round((wins / played) * 100) : null,
      matches,
      sortYear: extractSortYear(splitLabel, new Date(champ.updatedAt ?? 0).toISOString()),
      isCurrentContext: champ.id === currentChampionshipId,
    });
  };

  for (const c of championships) {
    if ((c.game ?? "lol") !== game) continue;
    if (seenChampIds.has(c.id)) continue;
    seenChampIds.add(c.id);

    const isIntl = isIntlChamp(c);
    const baseName = canonicalTournamentName(c.name || "Campeonato Oficial");
    const curSplit = c.season || "Edição Atual";

    // Série A / Internacional (atual + já disputados + agendados)
    collectFromPhases({
      champ: c,
      division: isIntl ? "intl" : "serieA",
      champName: baseName,
      splitLabel: curSplit,
      allTeams: [...c.teams, ...(c.formerTeams ?? [])],
      phases: c.phases,
    });

    // Série B (se existir)
    if (c.serieB) {
      collectFromPhases({
        champ: c,
        division: "serieB",
        champName: `${baseName} (Série B)`,
        splitLabel: curSplit,
        allTeams: c.serieB.teams,
        phases: c.serieB.phases,
      });
    }

    // Splits antigos arquivados com confrontos salvos
    for (const snap of c.splitHistory ?? []) {
      if (!snap.matches || snap.matches.length === 0) continue;
      const division: TeamCompetitionGroup["division"] = isIntl ? "intl" : "serieA";
      const key = `${c.id}:::${division}:::arch:::${norm(snap.splitLabel)}`;
      if (seenKeys.has(key)) continue;

      const phaseOrder = new Map<string, number>();
      const matches: TeamCompetitionMatch[] = [];
      let wins = 0;
      let losses = 0;

      snap.matches.forEach((am, idx) => {
        const isA = norm(am.teamA) === myNameKey;
        const isB = norm(am.teamB) === myNameKey;
        if (!isA && !isB) return;

        if (!phaseOrder.has(am.phase)) phaseOrder.set(am.phase, phaseOrder.size);
        const oppName = isA ? am.teamB : am.teamA;
        const iWon = (am.winner === "A" && isA) || (am.winner === "B" && isB);
        if (iWon) wins += 1;
        else losses += 1;

        matches.push({
          id: `arch-${snap.splitLabel}-${idx}`,
          phaseName: am.phase,
          phaseIdx: phaseOrder.get(am.phase) ?? 0,
          roundLabel: typeof am.round === "number" ? `Rodada ${am.round}` : am.phase,
          roundNum: typeof am.round === "number" ? am.round : idx,
          bestOf: am.bestOf,
          outcome: iWon ? "win" : "loss",
          teamScore: isA ? am.scoreA : am.scoreB,
          opponentScore: isA ? am.scoreB : am.scoreA,
          opponentName: oppName,
          opponentTeam: globalTeamByName.get(norm(oppName)),
          isTbdOpponent: false,
          mvp: am.mvp,
          archived: true,
        });
      });

      if (matches.length === 0) continue;
      seenKeys.add(key);

      const played = wins + losses;
      groups.push({
        key,
        championshipId: c.id,
        label: `${baseName} · ${snap.splitLabel}`,
        champName: baseName,
        splitLabel: snap.splitLabel,
        champLogo: c.logo,
        division,
        isInternational: isIntl,
        archived: true,
        wins,
        losses,
        upcoming: 0,
        total: matches.length,
        winRate: played > 0 ? Math.round((wins / played) * 100) : null,
        matches,
        sortYear: extractSortYear(snap.splitLabel, snap.savedAt),
        isCurrentContext: false,
      });
    }
  }

  return groups.sort((a, b) => {
    if (a.isCurrentContext !== b.isCurrentContext) {
      return Number(b.isCurrentContext) - Number(a.isCurrentContext);
    }
    if (a.archived !== b.archived) return Number(a.archived) - Number(b.archived);
    if (b.sortYear !== a.sortYear) return b.sortYear - a.sortYear;
    if (a.isInternational !== b.isInternational) {
      return Number(b.isInternational) - Number(a.isInternational);
    }
    return a.label.localeCompare(b.label);
  });
}
