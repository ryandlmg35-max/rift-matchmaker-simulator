import { computeChampionshipRanking } from "./championship-standings";
import { canonicalTournamentName } from "./international";
import type { CareerLedger, Championship, GameId, Team } from "./types";

function isInternationalChamp(c: Championship): boolean {
  if (c.internationalLevel === "major" || c.internationalLevel === "minor") return true;
  if (c.isInternational === true) return true;
  if (c.internationalLevel === "none" || c.isInternational === false) return false;
  const regions = new Set(
    c.teams.map((t) => t.region?.trim().toUpperCase()).filter((r): r is string => !!r),
  );
  return regions.size > 1;
}

export interface TeamChampionshipPerformance {
  key: string;
  championshipId?: string;
  champName: string;
  champLogo?: string;
  splitLabel: string;
  division: "serieA" | "serieB" | "intl";
  isInternational: boolean;
  isOngoing: boolean;
  status: "champion" | "runnerUp" | "alive" | "eliminated" | "completed";
  position: number | null;
  positionLabel: string;
  totalTeams: number | null;
  stageDetail: string;
  wins: number | null;
  losses: number | null;
  winRate: number | null;
  gameDiff: number | null;
  source: "current" | "splitHistory" | "title";
  sortDate: string;
}

export interface TeamChampionshipSummary {
  played: number;
  titles: number;
  runnerUps: number;
  totalWins: number;
  totalLosses: number;
  winRate: number;
  bestPosition: number | null;
  bestPositionLabel: string;
}

function norm(s: string | undefined): string {
  return (s ?? "").trim().toLowerCase();
}

function normSplitKey(s: string | undefined): string {
  return (s ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/^split\s+(\d+)$/i, "$1");
}

function extractSortYear(splitLabel: string, fallbackIso?: string): number {
  const m = splitLabel.match(/\b(20\d{2})\b/);
  const splitNum = splitLabel.match(/(?:-\s*|split\s*)([1-4])\b/i);
  if (m) {
    return Number(m[1]) * 10 + (splitNum ? Number(splitNum[1]) : 0);
  }
  if (fallbackIso) {
    const parsed = Date.parse(fallbackIso);
    if (!Number.isNaN(parsed)) return new Date(parsed).getUTCFullYear() * 10;
  }
  return 0;
}

function teamMatches(team: Team, candidateName?: string, candidateTag?: string): boolean {
  const myName = norm(team.name);
  const myTag = norm(team.tag);
  const cName = norm(candidateName);
  const cTag = norm(candidateTag);
  if (cName && cName === myName) return true;
  if (!cName && myTag && cTag && myTag === cTag) return true;
  return false;
}

function teamPlayedInPhases(teamIds: Set<string>, phases: Championship["phases"]): boolean {
  for (const p of phases) {
    if (p.skipped) continue;
    for (const m of p.matches) {
      if (m.bye) continue;
      if ((m.teamAId && teamIds.has(m.teamAId)) || (m.teamBId && teamIds.has(m.teamBId))) {
        return true;
      }
    }
  }
  return false;
}

function makeDedupKey(champName: string, splitLabel: string, division: "serieA" | "serieB" | "intl"): string {
  const canonical = canonicalTournamentName(champName).toLowerCase().replace(/\s*\(série b\)\s*$/i, "");
  return `${canonical}:::${normSplitKey(splitLabel)}:::${division}`;
}

export function buildTeamChampionshipPerformances(params: {
  team: Team;
  game: GameId;
  championships: Championship[];
  career?: CareerLedger;
}): TeamChampionshipPerformance[] {
  const { team, game, championships, career } = params;
  const myNameKey = norm(team.name);
  if (!myNameKey) return [];

  // Deduplica campeonatos por id
  const uniqueChamps: Championship[] = [];
  const seenChampIds = new Set<string>();
  for (const c of championships) {
    if ((c.game ?? "lol") !== game) continue;
    if (seenChampIds.has(c.id)) continue;
    seenChampIds.add(c.id);
    uniqueChamps.push(c);
  }

  const byKey = new Map<string, TeamChampionshipPerformance>();
  const sourceRank: Record<TeamChampionshipPerformance["source"], number> = {
    current: 3,
    splitHistory: 2,
    title: 1,
  };

  const upsert = (entry: TeamChampionshipPerformance) => {
    const existing = byKey.get(entry.key);
    if (!existing) {
      byKey.set(entry.key, entry);
      return;
    }
    const existingMatches = (existing.wins ?? 0) + (existing.losses ?? 0);
    const nextMatches = (entry.wins ?? 0) + (entry.losses ?? 0);
    const preferNext =
      sourceRank[entry.source] > sourceRank[existing.source] ||
      (sourceRank[entry.source] === sourceRank[existing.source] && nextMatches > existingMatches);
    if (preferNext) {
      byKey.set(entry.key, {
        ...entry,
        champLogo: entry.champLogo ?? existing.champLogo,
      });
    } else if (!existing.champLogo && entry.champLogo) {
      byKey.set(entry.key, { ...existing, champLogo: entry.champLogo });
    }
  };

  for (const c of uniqueChamps) {
    const isIntl = isInternationalChamp(c);
    const baseName = canonicalTournamentName(c.name || "Campeonato Oficial");
    const curSplit = c.season || "Edição Atual";

    // 1) Edição atual / carregada — Série A ou Internacional
    const participantsA = new Map<string, Team>();
    for (const t of c.teams) participantsA.set(t.id, t);
    for (const ft of c.formerTeams ?? []) {
      if (!participantsA.has(ft.id)) participantsA.set(ft.id, ft);
    }
    const allTeamsA = Array.from(participantsA.values());
    const matchingAIds = new Set(
      allTeamsA.filter((t) => teamMatches(t, team.name, team.tag)).map((t) => t.id),
    );

    if (matchingAIds.size > 0 && teamPlayedInPhases(matchingAIds, c.phases)) {
      const rankedA = computeChampionshipRanking(allTeamsA, c.phases);
      const mine = rankedA.find((r) => matchingAIds.has(r.team.id));
      if (mine && (mine.wins > 0 || mine.losses > 0 || mine.status !== "alive")) {
        const played = mine.wins + mine.losses;
        const division: TeamChampionshipPerformance["division"] = isIntl ? "intl" : "serieA";
        const key = makeDedupKey(baseName, curSplit, division);
        const posLabel = mine.positionRange ? mine.positionRange : `${mine.position}º`;
        const isFinished =
          mine.status === "champion" ||
          mine.status === "runnerUp" ||
          rankedA.every((r) => r.status !== "alive");
        upsert({
          key,
          championshipId: c.id,
          champName: baseName,
          champLogo: c.logo,
          splitLabel: curSplit,
          division,
          isInternational: isIntl,
          isOngoing: mine.status === "alive" && !isFinished,
          status: mine.status,
          position: mine.position,
          positionLabel: posLabel,
          totalTeams: rankedA.length,
          stageDetail: mine.stageDetail,
          wins: mine.wins,
          losses: mine.losses,
          winRate: played > 0 ? Math.round((mine.wins / played) * 100) : null,
          gameDiff: mine.gameDiff,
          source: "current",
          sortDate: new Date(c.updatedAt ?? 0).toISOString(),
        });
      }
    }

    // 2) Edição atual / carregada — Série B
    if (c.serieB && c.serieB.teams.length > 0) {
      const matchingBIds = new Set(
        c.serieB.teams.filter((t) => teamMatches(t, team.name, team.tag)).map((t) => t.id),
      );
      if (matchingBIds.size > 0 && teamPlayedInPhases(matchingBIds, c.serieB.phases)) {
        const rankedB = computeChampionshipRanking(c.serieB.teams, c.serieB.phases);
        const mineB = rankedB.find((r) => matchingBIds.has(r.team.id));
        if (mineB && (mineB.wins > 0 || mineB.losses > 0 || mineB.status !== "alive")) {
          const played = mineB.wins + mineB.losses;
          const key = makeDedupKey(baseName, curSplit, "serieB");
          const posLabel = mineB.positionRange ? mineB.positionRange : `${mineB.position}º`;
          const isFinished =
            mineB.status === "champion" ||
            mineB.status === "runnerUp" ||
            rankedB.every((r) => r.status !== "alive");
          upsert({
            key,
            championshipId: c.id,
            champName: `${baseName} (Série B)`,
            champLogo: c.logo,
            splitLabel: curSplit,
            division: "serieB",
            isInternational: false,
            isOngoing: mineB.status === "alive" && !isFinished,
            status: mineB.status,
            position: mineB.position,
            positionLabel: posLabel,
            totalTeams: rankedB.length,
            stageDetail: mineB.stageDetail,
            wins: mineB.wins,
            losses: mineB.losses,
            winRate: played > 0 ? Math.round((mineB.wins / played) * 100) : null,
            gameDiff: mineB.gameDiff,
            source: "current",
            sortDate: new Date(c.updatedAt ?? 0).toISOString(),
          });
        }
      }
    }

    // 3) Histórico de splits arquivados (c.splitHistory)
    const champBySplit = new Map<string, string>();
    for (const h of c.history ?? []) {
      champBySplit.set(normSplitKey(h.splitLabel), norm(h.teamName));
    }

    for (const snap of c.splitHistory ?? []) {
      const myRec = snap.records[myNameKey];
      if (!myRec) continue;
      const played = (myRec.w ?? 0) + (myRec.l ?? 0);
      if (played === 0 && !myRec.pos) continue;

      const splitChampName = champBySplit.get(normSplitKey(snap.splitLabel));
      const isChamp = splitChampName === myNameKey || myRec.pos === 1;

      let pos = myRec.pos ?? null;
      const allEntries = Object.entries(snap.records);
      const totalTeams = myRec.total ?? (allEntries.length > 0 ? allEntries.length : null);
      if (pos === null && allEntries.length > 0) {
        const sorted = [...allEntries].sort(([nameA, a], [nameB, b]) => {
          if (splitChampName) {
            if (nameA === splitChampName && nameB !== splitChampName) return -1;
            if (nameB === splitChampName && nameA !== splitChampName) return 1;
          }
          if (b.w !== a.w) return b.w - a.w;
          if (a.l !== b.l) return a.l - b.l;
          const wrA = a.w + a.l > 0 ? a.w / (a.w + a.l) : 0;
          const wrB = b.w + b.l > 0 ? b.w / (b.w + b.l) : 0;
          return wrB - wrA;
        });
        const idx = sorted.findIndex(([name]) => name === myNameKey);
        if (idx >= 0) pos = idx + 1;
      }

      const posLabel = myRec.posRange
        ? myRec.posRange
        : pos !== null
          ? `${pos}º`
          : "—";
      const division: TeamChampionshipPerformance["division"] = isIntl ? "intl" : "serieA";
      const key = makeDedupKey(baseName, snap.splitLabel, division);
      upsert({
        key,
        championshipId: c.id,
        champName: baseName,
        champLogo: c.logo,
        splitLabel: snap.splitLabel,
        division,
        isInternational: isIntl,
        isOngoing: false,
        status: isChamp ? "champion" : pos === 2 ? "runnerUp" : "completed",
        position: pos,
        positionLabel: posLabel,
        totalTeams,
        stageDetail:
          myRec.stage ||
          (isChamp ? "Campeão" : pos === 2 ? "Vice-campeão" : "Campanha concluída"),
        wins: myRec.w,
        losses: myRec.l,
        winRate: played > 0 ? Math.round((myRec.w / played) * 100) : null,
        gameDiff: typeof myRec.gameDiff === "number" ? myRec.gameDiff : null,
        source: "splitHistory",
        sortDate: snap.savedAt || "",
      });
    }

    // 4) Fallback para títulos salvos em c.history / c.serieB.history sem snapshot de partidas
    for (const h of c.history ?? []) {
      if (!teamMatches(team, h.teamName, h.teamTag)) continue;
      const division: TeamChampionshipPerformance["division"] = isIntl ? "intl" : "serieA";
      const key = makeDedupKey(baseName, h.splitLabel || curSplit, division);
      upsert({
        key,
        championshipId: c.id,
        champName: baseName,
        champLogo: c.logo,
        splitLabel: h.splitLabel || curSplit,
        division,
        isInternational: isIntl,
        isOngoing: false,
        status: "champion",
        position: 1,
        positionLabel: "1º",
        totalTeams: null,
        stageDetail: "Campeão",
        wins: null,
        losses: null,
        winRate: null,
        gameDiff: null,
        source: "title",
        sortDate: h.savedAt || "",
      });
    }

    for (const h of c.serieB?.history ?? []) {
      if (!teamMatches(team, h.teamName, h.teamTag)) continue;
      const key = makeDedupKey(baseName, h.splitLabel || curSplit, "serieB");
      upsert({
        key,
        championshipId: c.id,
        champName: `${baseName} (Série B)`,
        champLogo: c.logo,
        splitLabel: h.splitLabel || curSplit,
        division: "serieB",
        isInternational: false,
        isOngoing: false,
        status: "champion",
        position: 1,
        positionLabel: "1º",
        totalTeams: null,
        stageDetail: "Campeão",
        wins: null,
        losses: null,
        winRate: null,
        gameDiff: null,
        source: "title",
        sortDate: h.savedAt || "",
      });
    }
  }

  // 5) Fallback para títulos permanentes do Hall da Fama (career.titles) que não estão nos campeonatos carregados
  for (const t of career?.titles ?? []) {
    if ((t.game ?? "lol") !== game) continue;
    if (!teamMatches(team, t.teamName, t.teamTag)) continue;
    const isB = /\(série b\)/i.test(t.champName);
    const cleanName = canonicalTournamentName(
      (t.champName || "Campeonato Oficial").replace(/\s*\(série b\)\s*$/i, ""),
    );
    const isIntl =
      !isB &&
      /worlds|mundial|msi|first stand|intercontinental|major|masters|iem|blast|esl|pgl/i.test(
        cleanName,
      );
    const division: TeamChampionshipPerformance["division"] = isB
      ? "serieB"
      : isIntl
        ? "intl"
        : "serieA";
    const splitLabel = t.label || "Edição Oficial";
    const key = makeDedupKey(cleanName, splitLabel, division);
    upsert({
      key,
      champName: isB ? `${cleanName} (Série B)` : cleanName,
      splitLabel,
      division,
      isInternational: isIntl,
      isOngoing: false,
      status: "champion",
      position: 1,
      positionLabel: "1º",
      totalTeams: null,
      stageDetail: "Campeão",
      wins: null,
      losses: null,
      winRate: null,
      gameDiff: null,
      source: "title",
      sortDate: t.at || "",
    });
  }

  return Array.from(byKey.values()).sort((a, b) => {
    if (a.isOngoing !== b.isOngoing) return Number(b.isOngoing) - Number(a.isOngoing);
    const yA = extractSortYear(a.splitLabel, a.sortDate);
    const yB = extractSortYear(b.splitLabel, b.sortDate);
    if (yB !== yA) return yB - yA;
    if (a.sortDate && b.sortDate && b.sortDate !== a.sortDate) {
      return b.sortDate.localeCompare(a.sortDate);
    }
    if (a.isInternational !== b.isInternational) return Number(b.isInternational) - Number(a.isInternational);
    return a.champName.localeCompare(b.champName);
  });
}

export function summarizeTeamChampionships(
  entries: TeamChampionshipPerformance[],
): TeamChampionshipSummary {
  let titles = 0;
  let runnerUps = 0;
  let totalWins = 0;
  let totalLosses = 0;
  let bestPos: number | null = null;
  let bestLabel = "—";

  for (const e of entries) {
    if (e.status === "champion" || e.position === 1) titles += 1;
    if (e.status === "runnerUp" || e.position === 2) runnerUps += 1;
    if (typeof e.wins === "number") totalWins += e.wins;
    if (typeof e.losses === "number") totalLosses += e.losses;
    if (typeof e.position === "number" && (bestPos === null || e.position < bestPos)) {
      bestPos = e.position;
      bestLabel = e.positionLabel;
    }
  }

  const playedMatches = totalWins + totalLosses;
  return {
    played: entries.length,
    titles,
    runnerUps,
    totalWins,
    totalLosses,
    winRate: playedMatches > 0 ? Math.round((totalWins / playedMatches) * 100) : 0,
    bestPosition: bestPos,
    bestPositionLabel: bestLabel,
  };
}
