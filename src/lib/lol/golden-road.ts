import type { Championship, GameId } from "./types";

export interface GoldenRoadRecord {
  teamName: string;
  teamTag: string;
  teamLogo?: string;
  year: number;
  leagueName: string;
  splitsWon: string[];
  msiTitle: string;
  worldsTitle: string;
}

export interface GoldenRoadTracker {
  teamName: string;
  teamTag: string;
  teamLogo?: string;
  year: number;
  leagueName?: string;
  localSplitsWon: string[];
  hasMsi: boolean;
  hasWorlds: boolean;
  completed: boolean;
  /** 0..4 (Split 1, Split 2, MSI, Worlds) */
  legsCount: number;
}

export interface GoldenRoadSummary {
  completed: GoldenRoadRecord[];
  activeChasers: GoldenRoadTracker[];
  byTeam: Map<string, GoldenRoadRecord[]>;
  trackerByTeamYear: Map<string, GoldenRoadTracker>;
  latestYear: number;
}

function extractYear(text?: string): number | null {
  if (!text) return null;
  const m = text.match(/\b(20\d{2})\b/);
  return m ? Number(m[1]) : null;
}

function isWorldsChamp(name: string): boolean {
  const n = name.toLowerCase();
  if (/copa do mundo|world cup|intercontinental|seleç|selec/.test(n)) return false;
  return /\bworlds?\b|mundial/.test(n);
}

function isMsiChamp(name: string): boolean {
  return /\bmsi\b|mid.?season/i.test(name);
}

function isDomesticLeague(c: Championship): boolean {
  if (c.isInternational) return false;
  if (c.internationalLevel && c.internationalLevel !== "none") return false;
  if (isWorldsChamp(c.name) || isMsiChamp(c.name)) return false;
  if (/copa do mundo|world cup|intercontinental|first stand|rift masters|copa global|supercopa|rift rivals/i.test(c.name)) {
    return false;
  }
  return true;
}

/** Detecta o campeão atual de um campeonato já encerrado (mesmo antes de arquivar no history). */
function getLiveBracketChampion(
  c: Championship,
): { teamName: string; teamTag: string; teamLogo?: string; splitLabel: string } | null {
  const lastBracket = [...c.phases].reverse().find((p) => p.kind === "bracket");
  if (!lastBracket || lastBracket.matches.length === 0) return null;
  const decisive = [...lastBracket.matches].sort((a, b) => {
    const pA = a.bracketSide === "reset" ? 4 : a.bracketSide === "grand" ? 3 : !a.nextMatchId ? 2 : 0;
    const pB = b.bracketSide === "reset" ? 4 : b.bracketSide === "grand" ? 3 : !b.nextMatchId ? 2 : 0;
    return pB - pA || (b.round ?? 0) - (a.round ?? 0);
  })[0];
  if (!decisive?.winnerId) return null;
  const lookup = [...c.teams, ...(c.formerTeams ?? [])];
  const winner = lookup.find((t) => t.id === decisive.winnerId);
  if (!winner) return null;
  return {
    teamName: winner.name,
    teamTag: winner.tag,
    teamLogo: winner.logo,
    splitLabel: c.season || c.name,
  };
}

/**
 * Calcula TODAS as Golden Roads da história (retroativo + ano atual):
 * Golden Road = vencer 2+ splits da liga local + MSI + Worlds no MESMO ano civil!
 */
export function computeGoldenRoads(
  championships: Championship[],
  game: GameId = "lol",
): GoldenRoadSummary {
  interface YearAcc {
    teamName: string;
    teamTag: string;
    teamLogo?: string;
    year: number;
    leagueName: string;
    localSplits: Set<string>;
    msiTitle?: string;
    worldsTitle?: string;
  }

  const accMap = new Map<string, YearAcc>();
  let latestYear = 2026;

  const ensureAcc = (
    teamName: string,
    teamTag: string,
    teamLogo: string | undefined,
    year: number,
  ): YearAcc => {
    if (year > latestYear) latestYear = year;
    const key = `${teamName.trim().toLowerCase()}|${year}`;
    let cur = accMap.get(key);
    if (!cur) {
      cur = {
        teamName,
        teamTag,
        teamLogo,
        year,
        leagueName: "",
        localSplits: new Set<string>(),
      };
      accMap.set(key, cur);
    } else if (!cur.teamLogo && teamLogo) {
      cur.teamLogo = teamLogo;
    }
    return cur;
  };

  for (const c of championships) {
    if ((c.game ?? "lol") !== game) continue;
    const worlds = isWorldsChamp(c.name);
    const msi = isMsiChamp(c.name);
    const domestic = isDomesticLeague(c);
    if (!worlds && !msi && !domestic) continue;

    const entries: Array<{
      teamName: string;
      teamTag: string;
      teamLogo?: string;
      splitLabel: string;
      savedAt?: string;
    }> = (c.history ?? []).map((h) => ({
      teamName: h.teamName,
      teamTag: h.teamTag,
      teamLogo: h.teamLogo,
      splitLabel: h.splitLabel,
      savedAt: h.savedAt,
    }));

    // Inclui também campeão ao vivo que ainda não foi arquivado
    const liveChamp = getLiveBracketChampion(c);
    if (liveChamp) {
      const alreadyIn = entries.some(
        (e) =>
          e.teamName.trim().toLowerCase() === liveChamp.teamName.trim().toLowerCase() &&
          e.splitLabel.trim().toLowerCase() === liveChamp.splitLabel.trim().toLowerCase(),
      );
      if (!alreadyIn) entries.push(liveChamp);
    }

    for (const e of entries) {
      const year =
        extractYear(e.splitLabel) ??
        extractYear(c.season) ??
        extractYear(c.name) ??
        extractYear(e.savedAt);
      if (!year) continue;
      const acc = ensureAcc(e.teamName, e.teamTag, e.teamLogo, year);
      if (worlds) {
        acc.worldsTitle = `${c.name} (${year})`;
      } else if (msi) {
        acc.msiTitle = `${c.name} (${year})`;
      } else if (domestic) {
        const splitKey = `${c.name.trim()} · ${e.splitLabel.trim()}`;
        acc.localSplits.add(splitKey);
        if (!acc.leagueName) acc.leagueName = c.name;
      }
    }
  }

  const completed: GoldenRoadRecord[] = [];
  const byTeam = new Map<string, GoldenRoadRecord[]>();
  const trackerByTeamYear = new Map<string, GoldenRoadTracker>();
  const activeChasers: GoldenRoadTracker[] = [];

  for (const [mapKey, acc] of accMap.entries()) {
    const localSplitsWon = Array.from(acc.localSplits);
    const localCount = Math.min(2, localSplitsWon.length);
    const hasMsi = Boolean(acc.msiTitle);
    const hasWorlds = Boolean(acc.worldsTitle);
    const isComplete = localSplitsWon.length >= 2 && hasMsi && hasWorlds;
    const legsCount = localCount + (hasMsi ? 1 : 0) + (hasWorlds ? 1 : 0);

    const tracker: GoldenRoadTracker = {
      teamName: acc.teamName,
      teamTag: acc.teamTag,
      teamLogo: acc.teamLogo,
      year: acc.year,
      leagueName: acc.leagueName || undefined,
      localSplitsWon,
      hasMsi,
      hasWorlds,
      completed: isComplete,
      legsCount,
    };
    trackerByTeamYear.set(mapKey, tracker);

    if (isComplete) {
      const rec: GoldenRoadRecord = {
        teamName: acc.teamName,
        teamTag: acc.teamTag,
        teamLogo: acc.teamLogo,
        year: acc.year,
        leagueName: acc.leagueName || "Liga Local",
        splitsWon: localSplitsWon,
        msiTitle: acc.msiTitle!,
        worldsTitle: acc.worldsTitle!,
      };
      completed.push(rec);
      const tKey = acc.teamName.trim().toLowerCase();
      const list = byTeam.get(tKey) ?? [];
      list.push(rec);
      byTeam.set(tKey, list);
    } else if (acc.year === latestYear && legsCount >= 2) {
      activeChasers.push(tracker);
    }
  }

  completed.sort((a, b) => b.year - a.year || a.teamName.localeCompare(b.teamName));
  activeChasers.sort((a, b) => b.legsCount - a.legsCount || a.teamName.localeCompare(b.teamName));

  return {
    completed,
    activeChasers,
    byTeam,
    trackerByTeamYear,
    latestYear,
  };
}

export function getTeamGoldenRoads(
  teamName: string,
  championships: Championship[],
  game: GameId = "lol",
): { records: GoldenRoadRecord[]; currentTracker: GoldenRoadTracker | null } {
  const summary = computeGoldenRoads(championships, game);
  const key = teamName.trim().toLowerCase();
  const records = summary.byTeam.get(key) ?? [];
  const currentTracker = summary.trackerByTeamYear.get(`${key}|${summary.latestYear}`) ?? null;
  return { records, currentTracker };
}
