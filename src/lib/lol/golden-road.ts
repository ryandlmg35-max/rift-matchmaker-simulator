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
  /** True apenas se o time ainda cumpre todos os requisitos (não perdeu MSI, Worlds nem os 2 splits locais no ano). */
  alive: boolean;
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
  if (/copa do mundo|world cup|intercontinental|first stand|rift masters|copa global|supercopa|rift rivals|demacia|global masters|desafiantes/i.test(c.name)) {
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
  const msiWinnersByYear = new Map<number, Set<string>>();
  const worldsWinnersByYear = new Map<number, Set<string>>();
  const worldsStartedYears = new Set<number>();
  const domesticSplitsByLeagueYear = new Map<string, Set<string>>();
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

    // Detecta se o Worlds deste ano já começou (mesmo sem campeão definido ainda)
    if (worlds && c.phases.some((p) => p.matches.some((m) => Boolean(m.winnerId) && !m.bye))) {
      const liveWorldsYear = extractYear(c.season) ?? extractYear(c.name);
      if (liveWorldsYear) worldsStartedYears.add(liveWorldsYear);
    }

    for (const e of entries) {
      const year =
        extractYear(e.splitLabel) ??
        extractYear(c.season) ??
        extractYear(c.name) ??
        extractYear(e.savedAt);
      if (!year) continue;
      const tKey = e.teamName.trim().toLowerCase();
      const acc = ensureAcc(e.teamName, e.teamTag, e.teamLogo, year);
      if (worlds) {
        acc.worldsTitle = `${c.name} (${year})`;
        const set = worldsWinnersByYear.get(year) ?? new Set<string>();
        set.add(tKey);
        worldsWinnersByYear.set(year, set);
      } else if (msi) {
        acc.msiTitle = `${c.name} (${year})`;
        const set = msiWinnersByYear.get(year) ?? new Set<string>();
        set.add(tKey);
        msiWinnersByYear.set(year, set);
      } else if (domestic) {
        const splitKey = `${c.name.trim()} · ${e.splitLabel.trim()}`;
        acc.localSplits.add(splitKey);
        if (!acc.leagueName) acc.leagueName = c.name;
        const lyKey = `${c.name.trim().toLowerCase()}|${year}`;
        const splitSet = domesticSplitsByLeagueYear.get(lyKey) ?? new Set<string>();
        splitSet.add(splitKey.toLowerCase());
        domesticSplitsByLeagueYear.set(lyKey, splitSet);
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

    const tKey = acc.teamName.trim().toLowerCase();
    const msiWinners = msiWinnersByYear.get(acc.year);
    const worldsWinners = worldsWinnersByYear.get(acc.year);
    const msiDecided = Boolean(msiWinners && msiWinners.size > 0);
    const worldsDecided = Boolean(worldsWinners && worldsWinners.size > 0);
    const worldsStarted = worldsStartedYears.has(acc.year);

    // Se já houve campeão do MSI no ano e não foi este time, está FORA da Golden Road
    const lostMsi = msiDecided && !hasMsi;
    // Se o Worlds do ano já começou/terminou e o time não venceu o MSI, não cumpre os requisitos
    const missedMsiBeforeWorlds = (worldsStarted || worldsDecided) && !hasMsi;
    // Se já houve campeão do Worlds no ano e não foi este time, está FORA da Golden Road
    const lostWorlds = worldsDecided && !hasWorlds;
    // Se a liga local do time já concluiu 2+ splits no ano e o time não venceu pelo menos 2, está FORA
    const leagueSplitsDecided = acc.leagueName
      ? (domesticSplitsByLeagueYear.get(`${acc.leagueName.trim().toLowerCase()}|${acc.year}`)?.size ?? 0)
      : 0;
    const lostDomestic = leagueSplitsDecided >= 2 && localSplitsWon.length < 2;

    const alive =
      isComplete || (!lostMsi && !missedMsiBeforeWorlds && !lostWorlds && !lostDomestic);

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
      alive,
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
      const list = byTeam.get(tKey) ?? [];
      list.push(rec);
      byTeam.set(tKey, list);
    } else if (acc.year === latestYear && alive && legsCount >= 2) {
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
