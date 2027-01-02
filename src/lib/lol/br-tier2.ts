import { generateGroupMatches, uid } from "./generate";
import { getOfficialLogo } from "./official-logos";
import { LOCAL_REGIONS } from "./local-teams";
import {
  BR_ACADEMY_CATALOG,
  OTHER_ESPORTS_CATALOG,
  isNonBrazilianLegacyName,
  normPlain,
  orgStem,
} from "./cblol-applicants";
import {
  clampPlayerAttr,
  generateAcademyRookie,
  getResolvedAttrs,
  playerOverall,
} from "./players";
import { normalizeRegion } from "./international";
import { isBrazilianGuestTeam, isCblolChampionship, isLcsChampionship } from "./lcs-br-guests";
import type {
  BrTier2Match,
  BrTier2State,
  BrTier2Team,
  Championship,
  GroupsConfig,
  Player,
  PlayerRole,
  Team,
} from "./types";

const ROLES_ORDER: PlayerRole[] = ["top", "jungle", "mid", "adc", "support"];
export const BR_TIER2_TOTAL_ROUNDS = 18;
const MAX_RECENT_MATCHES = 40;

/** Clássicos históricos brasileiros adicionais para garantir cobertura total do cenário BR. */
const EXTRA_BR_CLASSICS: Array<{ name: string; tag: string; color: string; originLabel: string }> = [
  { name: "Operation Kino", tag: "OPK", color: "#ef4444", originLabel: "Org BR Histórica" },
  { name: "Brave e-Sports", tag: "BRV", color: "#f59e0b", originLabel: "Org BR Histórica" },
  { name: "B4 Esports", tag: "B4", color: "#eab308", originLabel: "Org BR Histórica" },
  { name: "TShow", tag: "TSH", color: "#10b981", originLabel: "Org BR Histórica" },
  { name: "IDM Gaming", tag: "IDM", color: "#3b82f6", originLabel: "Org BR Histórica" },
  { name: "Iron Hawks", tag: "IHK", color: "#64748b", originLabel: "Circuito Desafiante" },
  { name: "E-Flix Esports", tag: "EFX", color: "#a855f7", originLabel: "Circuito Desafiante" },
];

/** Hash determinístico FNV-1a (sem Math.random). */
function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededUnit(input: string): number {
  return (hashSeed(input) % 1_000_000) / 1_000_000;
}

function teamAverageOvr(team: Team): number {
  const starters = (team.roster ?? []).filter((p) => !p.sub);
  const pool = starters.length > 0 ? starters : team.roster ?? [];
  if (pool.length === 0) return 75;
  return pool.reduce((s, p) => s + playerOverall(p), 0) / pool.length;
}

function computeCblolAvgOvr(cblolChamp: Championship): number {
  if (!cblolChamp.teams.length) return 78;
  return (
    cblolChamp.teams.reduce((s, t) => s + teamAverageOvr(t), 0) / cblolChamp.teams.length
  );
}

function ensureBrazilianRoster(params: {
  baseRoster?: Player[];
  teamName: string;
  targetAvgOvr: number;
  usedIgns: Set<string>;
}): Player[] {
  const { baseRoster, teamName, targetAvgOvr, usedIgns } = params;
  const out: Player[] = [];
  const filledRoles = new Set<PlayerRole>();

  for (const p of baseRoster ?? []) {
    if (filledRoles.has(p.role) || p.sub) continue;
    filledRoles.add(p.role);
    const k = normPlain(p.ign);
    if (k) usedIgns.add(k);
    out.push({
      ...p,
      id: p.id || uid(),
      country: p.country || "BR",
      sub: false,
      contractSplits: p.contractSplits ?? 2,
    });
  }

  for (const role of ROLES_ORDER) {
    if (filledRoles.has(role)) continue;
    const rookie = generateAcademyRookie({
      role,
      region: "CBLOL",
      fallbackCountry: "BR",
      seedKey: `br-tier2:${teamName}:${role}`,
      baseOverall: Math.max(70, Math.round(targetAvgOvr)),
      usedIgns,
    });
    usedIgns.add(normPlain(rookie.ign));
    out.push({
      ...rookie,
      country: "BR",
      sub: false,
      contractSplits: 2,
    });
  }

  for (const p of baseRoster ?? []) {
    if (!p.sub) continue;
    out.push({ ...p, id: p.id || uid(), country: p.country || "BR" });
  }

  return out;
}

/**
 * Remove todos os times brasileiros convidados (`guestInLeague`) de qualquer liga LCS,
 * arquivando em `formerTeams` se já houver partidas disputadas ou reconstruindo o calendário
 * da fase regular se nenhum jogo aconteceu ainda.
 */
export function evacuateBrazilianGuestsFromLcs(championships: Championship[]): {
  updatedChampionships: Championship[];
  evacuatedTeams: Team[];
} {
  const evacuatedTeams: Team[] = [];
  const updatedChampionships = championships.map((c) => {
    if (!isLcsChampionship(c)) return c;
    const guests = c.teams.filter(isBrazilianGuestTeam);
    if (guests.length === 0) return c;

    evacuatedTeams.push(
      ...guests.map((g) => ({
        ...g,
        guestInLeague: false,
        originRegion: "BR",
        region: "CBLOL",
      })),
    );

    const guestIds = new Set(guests.map((g) => g.id));
    const remainingTeams = c.teams.filter((t) => !guestIds.has(t.id));
    const hasPlayedAny = c.phases.some((p) =>
      p.matches.some((m) => Boolean(m.winnerId)),
    );

    if (!hasPlayedAny && c.phases[0]?.kind === "groups") {
      const p0 = c.phases[0];
      const cfg = p0.config as GroupsConfig;
      const groupCount = Math.max(1, cfg.groupCount || 1);
      const nextGroups = Array.from({ length: groupCount }, (_, gi) => ({
        id: p0.groups?.[gi]?.id ?? uid(),
        name:
          p0.groups?.[gi]?.name ??
          (groupCount === 1 ? "Temporada Regular" : `Grupo ${String.fromCharCode(65 + gi)}`),
        teamIds: remainingTeams.filter((_, idx) => idx % groupCount === gi).map((t) => t.id),
      }));
      const nextMatches = generateGroupMatches(
        nextGroups,
        cfg.bestOf ?? 3,
        Boolean(cfg.doubleRoundRobin),
      );
      const nextPhases = c.phases.map((p, idx) =>
        idx === 0 ? { ...p, groups: nextGroups, matches: nextMatches } : p,
      );
      return {
        ...c,
        teams: remainingTeams,
        phases: nextPhases,
        updatedAt: Date.now(),
      };
    }

    const nextFormer = [
      ...(c.formerTeams ?? []).filter((ft) => !guestIds.has(ft.id)),
      ...guests,
    ];
    return {
      ...c,
      teams: remainingTeams,
      formerTeams: nextFormer,
      updatedAt: Date.now(),
    };
  });

  return { updatedChampionships, evacuatedTeams };
}

/**
 * Reúne TODOS os times brasileiros disponíveis no simulador que NÃO estão no CBLOL
 * (incluindo ex-convidados da LCS, times já ativos no Tier 2, ex-CBLOL/Série B,
 * orgs de outros esports/futebol BR, Academy, Circuito Desafiante e clássicos BR).
 */
export function collectAllBrazilianOutsideCblolTeams(params: {
  cblolChamp: Championship;
  evacuatedLcsGuests?: Team[];
  allChampionships?: Championship[];
}): BrTier2Team[] {
  const { cblolChamp, evacuatedLcsGuests = [], allChampionships = [] } = params;

  const blockedStems = new Set<string>();
  const blockedTags = new Set<string>();
  const blockedNames = new Set<string>();
  const usedIgns = new Set<string>();

  const markInCblol = (t: Team) => {
    const n = normPlain(t.name);
    if (n) blockedNames.add(n);
    const st = orgStem(t.name);
    if (st) blockedStems.add(st);
    const tg = (t.tag ?? "").trim().toUpperCase();
    if (tg.length >= 2) blockedTags.add(tg);
    for (const p of t.roster ?? []) {
      const k = normPlain(p.ign);
      if (k) usedIgns.add(k);
    }
  };

  for (const t of [...cblolChamp.teams, ...(cblolChamp.serieB?.teams ?? [])]) {
    markInCblol(t);
  }

  const cblolAvg = computeCblolAvgOvr(cblolChamp);
  const tier2BaseOvr = Math.max(72, Math.round(cblolAvg - 6));

  // Preserva histórico e stats de quem já estava no Tier 2 BR
  const existingByStem = new Map<string, BrTier2Team>();
  for (const entry of cblolChamp.brTier2?.teams ?? []) {
    const st = orgStem(entry.team.name);
    if (st) existingByStem.set(st, entry);
  }

  const out: BrTier2Team[] = [];
  const addedStems = new Set<string>();
  const addedTags = new Set<string>();

  const tryAdd = (params2: {
    id?: string;
    name: string;
    tag: string;
    originLabel: string;
    color?: string;
    logo?: string;
    roster?: Player[];
    budget?: number;
    culture?: number;
    synergy?: number;
    monthlyRevenueM?: number;
    preserveStatsFrom?: BrTier2Team;
  }) => {
    const cleanName = params2.name.trim();
    if (!cleanName) return;
    if (isNonBrazilianLegacyName(cleanName)) return;
    const n = normPlain(cleanName);
    const st = orgStem(cleanName);
    const tg = (params2.tag || cleanName.slice(0, 3)).trim().toUpperCase();
    if (!st) return;
    if (blockedNames.has(n) || blockedStems.has(st)) return;
    if (tg.length >= 2 && blockedTags.has(tg)) return;
    if (addedStems.has(st)) return;
    if (tg.length >= 2 && addedTags.has(tg)) return;

    addedStems.add(st);
    if (tg.length >= 2) addedTags.add(tg);

    const prev = params2.preserveStatsFrom ?? existingByStem.get(st);
    const baseRoster = prev?.team.roster?.length ? prev.team.roster : params2.roster;
    const roster = ensureBrazilianRoster({
      baseRoster,
      teamName: cleanName,
      targetAvgOvr: tier2BaseOvr,
      usedIgns,
    });

    const officialLogo = getOfficialLogo(cleanName, tg);
    const prevLogo = prev?.team.logo;
    const resolvedLogo =
      prevLogo && prevLogo.startsWith("data:")
        ? prevLogo
        : officialLogo || prevLogo || params2.logo;

    const team: Team = {
      id: prev?.team.id || params2.id || uid(),
      game: "lol",
      name: cleanName,
      tag: tg,
      region: "CBLOL",
      originRegion: "BR",
      guestInLeague: false,
      isPartner: false,
      logo: resolvedLogo,
      color: prev?.team.color || params2.color || "#10b981",
      roster,
      manualRoster: true,
      players: roster.filter((p) => !p.sub).map((p) => p.ign),
      budget: prev?.team.budget ?? params2.budget ?? 14_000,
      monthlyRevenueM: prev?.team.monthlyRevenueM ?? params2.monthlyRevenueM ?? 6,
      culture: prev?.team.culture ?? params2.culture ?? 64,
      synergy: prev?.team.synergy ?? params2.synergy ?? 18,
    };

    out.push({
      team,
      originLabel: prev?.originLabel || params2.originLabel,
      w: prev?.w ?? 0,
      l: prev?.l ?? 0,
      gameW: prev?.gameW ?? 0,
      gameL: prev?.gameL ?? 0,
      form: prev?.form ?? [],
      lastSplitW: prev?.lastSplitW,
      lastSplitL: prev?.lastSplitL,
      lastSplitPos: prev?.lastSplitPos,
      splitsPlayed: prev?.splitsPlayed ?? 0,
    });
  };

  // 1) Times BR que estavam jogando de favor na LCS (evacuados preservando elenco evoluído!)
  for (const g of evacuatedLcsGuests) {
    tryAdd({
      id: g.id,
      name: g.name,
      tag: g.tag,
      originLabel: "Ex-Convidado LCS",
      color: g.color,
      logo: g.logo,
      roster: g.roster,
      budget: g.budget,
      culture: g.culture,
      synergy: g.synergy,
      monthlyRevenueM: g.monthlyRevenueM,
    });
  }
  for (const other of allChampionships) {
    if (other.id === cblolChamp.id || !isLcsChampionship(other)) continue;
    for (const g of other.teams.filter(isBrazilianGuestTeam)) {
      tryAdd({
        id: g.id,
        name: g.name,
        tag: g.tag,
        originLabel: "Ex-Convidado LCS",
        color: g.color,
        logo: g.logo,
        roster: g.roster,
        budget: g.budget,
        culture: g.culture,
        synergy: g.synergy,
        monthlyRevenueM: g.monthlyRevenueM,
      });
    }
  }

  // 2) Times já presentes no Tier 2 BR (mantém elenco evoluído e campanha)
  for (const entry of cblolChamp.brTier2?.teams ?? []) {
    tryAdd({
      id: entry.team.id,
      name: entry.team.name,
      tag: entry.team.tag,
      originLabel: entry.originLabel,
      color: entry.team.color,
      logo: entry.team.logo,
      roster: entry.team.roster,
      budget: entry.team.budget,
      culture: entry.team.culture,
      synergy: entry.team.synergy,
      monthlyRevenueM: entry.team.monthlyRevenueM,
      preserveStatsFrom: entry,
    });
  }

  // 3) Ex-times BR arquivados do CBLOL / Série B
  for (const ft of cblolChamp.formerTeams ?? []) {
    const reg = normalizeRegion(ft.region ?? "CBLOL", "lol");
    if (reg !== "CBLOL" && (ft.originRegion ?? "").toUpperCase() !== "BR") continue;
    tryAdd({
      id: ft.id,
      name: ft.name,
      tag: ft.tag,
      originLabel: "Ex-CBLOL / Série B",
      color: ft.color,
      logo: ft.logo,
      roster: ft.roster,
      budget: ft.budget,
      culture: ft.culture,
      synergy: ft.synergy,
    });
  }

  // 4) Todas as orgs de outros esports e clubes de futebol brasileiros
  for (const e of OTHER_ESPORTS_CATALOG) {
    tryAdd({
      name: e.name,
      tag: e.tag,
      originLabel: e.originLabel,
      color: e.color,
      logo: getOfficialLogo(e.name, e.tag),
      budget: e.budgetK,
      culture: e.culture,
      monthlyRevenueM: Math.min(12, e.monthlyRevenueM),
    });
  }

  // 5) Todo o pool Academy, Circuito Desafiante e orgs históricas de LoL BR
  for (const br of BR_ACADEMY_CATALOG) {
    tryAdd({
      name: br.name,
      tag: br.tag,
      originLabel: br.originLabel,
      color: br.color,
      logo: getOfficialLogo(br.name, br.tag),
      budget: br.originLabel === "Org BR Histórica" ? 18_000 : 12_500,
      culture: br.originLabel === "Org BR Histórica" ? 66 : 61,
    });
  }

  // 6) Catálogo local CBLOL completo (filtrando apenas não-BRs)
  const cblolLocal = LOCAL_REGIONS.find((r) => r.id === "CBLOL");
  for (const lt of cblolLocal?.teams ?? []) {
    tryAdd({
      name: lt.name,
      tag: lt.tag,
      originLabel: /\bacademy\b/i.test(lt.name)
        ? "CBLOL Academy"
        : /\bfem\b/i.test(lt.name)
          ? "Cenário Inclusivo BR"
          : "Circuito BR",
      color: "#10b981",
      logo: lt.logo || getOfficialLogo(lt.name, lt.tag),
      budget: 13_000,
      culture: 62,
    });
  }

  // 7) Clássicos BR adicionais
  for (const cl of EXTRA_BR_CLASSICS) {
    tryAdd({
      name: cl.name,
      tag: cl.tag,
      originLabel: cl.originLabel,
      color: cl.color,
      logo: getOfficialLogo(cl.name, cl.tag),
      budget: 13_500,
      culture: 63,
    });
  }

  return out;
}

/**
 * Gera agenda compacta de até `totalRounds` rodadas usando método do círculo
 * (sem repetir confronto na mesma rodada e com excelente equilíbrio de jogos).
 */
export function buildBrTier2Schedule(
  teamIds: string[],
  splitLabel: string,
  totalRounds = BR_TIER2_TOTAL_ROUNDS,
): Array<{ round: number; teamAId: string; teamBId: string }> {
  if (teamIds.length < 2) return [];
  // Embaralha determinístico por split
  const pool = [...teamIds].sort(
    (a, b) => hashSeed(`${splitLabel}|order|${a}`) - hashSeed(`${splitLabel}|order|${b}`),
  );
  if (pool.length % 2 === 1) pool.push("__BYE__");
  const n = pool.length;
  const half = n / 2;
  const rotation = [...pool];
  const schedule: Array<{ round: number; teamAId: string; teamBId: string }> = [];

  for (let r = 1; r <= totalRounds; r++) {
    for (let i = 0; i < half; i++) {
      const a = rotation[i];
      const b = rotation[n - 1 - i];
      if (a === "__BYE__" || b === "__BYE__") continue;
      schedule.push({ round: r, teamAId: a, teamBId: b });
    }
    // Rotaciona mantendo o índice 0 fixo
    const last = rotation.pop()!;
    rotation.splice(1, 0, last);
  }
  return schedule;
}

function simulateBo3Match(
  teamA: Team,
  teamB: Team,
  round: number,
  splitLabel: string,
): BrTier2Match {
  const ovrA = teamAverageOvr(teamA);
  const ovrB = teamAverageOvr(teamB);
  const diff = ovrA - ovrB;
  // Probabilidade logística suave por mapa (diff de +10 OVR ≈ 68% por mapa)
  const mapWinProbA = 1 / (1 + Math.exp(-diff / 13));

  let winsA = 0;
  let winsB = 0;
  let gameIdx = 1;
  while (winsA < 2 && winsB < 2 && gameIdx <= 3) {
    const roll = seededUnit(`${splitLabel}|r${round}|${teamA.id}|${teamB.id}|g${gameIdx}`);
    if (roll < mapWinProbA) winsA++;
    else winsB++;
    gameIdx++;
  }

  return {
    id: `t2_${round}_${teamA.id.slice(0, 6)}_${teamB.id.slice(0, 6)}`,
    round,
    teamAId: teamA.id,
    teamBId: teamB.id,
    scoreA: winsA,
    scoreB: winsB,
    winnerId: winsA > winsB ? teamA.id : teamB.id,
  };
}

/**
 * Calcula quantas rodadas do Tier 2 BR (0..18) devem estar concluídas com base
 * no andamento atual do split do CBLOL.
 */
export function computeCblolTargetTier2Round(
  cblolChamp: Championship,
  totalRounds = BR_TIER2_TOTAL_ROUNDS,
): number {
  const phase0 = cblolChamp.phases[0];
  if (!phase0) return 0;

  const laterPhaseStarted = cblolChamp.phases
    .slice(1)
    .some((p) => p.matches.some((m) => Boolean(m.winnerId)));
  if (laterPhaseStarted) return totalRounds;

  const playable = phase0.matches.filter((m) => !m.bye && m.teamAId && m.teamBId);
  if (playable.length === 0) return 0;
  const played = playable.filter((m) => Boolean(m.winnerId)).length;
  if (played === playable.length) return totalRounds;
  return Math.min(totalRounds, Math.floor((played / playable.length) * totalRounds));
}

function advanceRoundsInState(
  state: BrTier2State,
  targetRound: number,
): BrTier2State {
  const clampedTarget = Math.min(state.totalRounds, Math.max(state.currentRound, targetRound));
  if (clampedTarget <= state.currentRound) return state;

  const teamMap = new Map<string, BrTier2Team>(
    state.teams.map((entry) => [entry.team.id, { ...entry, form: [...entry.form] }]),
  );
  const newMatches: BrTier2Match[] = [];

  for (let r = state.currentRound + 1; r <= clampedTarget; r++) {
    const roundPairs = state.schedule.filter((s) => s.round === r);
    for (const pair of roundPairs) {
      const a = teamMap.get(pair.teamAId);
      const b = teamMap.get(pair.teamBId);
      if (!a || !b) continue;
      const m = simulateBo3Match(a.team, b.team, r, state.splitLabel);
      newMatches.push(m);

      a.gameW += m.scoreA;
      a.gameL += m.scoreB;
      b.gameW += m.scoreB;
      b.gameL += m.scoreA;
      if (m.winnerId === a.team.id) {
        a.w += 1;
        b.l += 1;
        a.form = ["W" as const, ...a.form].slice(0, 5);
        b.form = ["L" as const, ...b.form].slice(0, 5);
      } else {
        b.w += 1;
        a.l += 1;
        b.form = ["W" as const, ...b.form].slice(0, 5);
        a.form = ["L" as const, ...a.form].slice(0, 5);
      }
    }
  }

  return {
    ...state,
    currentRound: clampedTarget,
    teams: Array.from(teamMap.values()),
    recentMatches: [...newMatches.reverse(), ...state.recentMatches].slice(0, MAX_RECENT_MATCHES),
    updatedAt: Date.now(),
  };
}

/**
 * Inicializa ou sincroniza o Tier 2 BR oculto dentro do CBLOL para o split atual.
 * Simula somente as rodadas correspondentes ao progresso atual do CBLOL.
 * NÃO gera títulos nem aparece em ranking ou Hall da Fama.
 */
export function syncBrTier2WithCblol(params: {
  cblolChamp: Championship;
  evacuatedLcsGuests?: Team[];
  allChampionships?: Championship[];
  forceRefreshRosterList?: boolean;
}): BrTier2State {
  const {
    cblolChamp,
    evacuatedLcsGuests = [],
    allChampionships = [],
    forceRefreshRosterList = false,
  } = params;

  const splitLabel = cblolChamp.season ?? "Split";
  const existing = cblolChamp.brTier2;
  const needInit = !existing || existing.splitLabel !== splitLabel;
  const needsRosterSync = needInit || forceRefreshRosterList || evacuatedLcsGuests.length > 0;

  let baseState: BrTier2State;
  if (needsRosterSync) {
    const prevIds = new Set((existing?.teams ?? []).map((e) => e.team.id));
    const allTeams = collectAllBrazilianOutsideCblolTeams({
      cblolChamp,
      evacuatedLcsGuests,
      allChampionships,
    });
    const listChanged =
      needInit ||
      allTeams.length !== (existing?.teams.length ?? 0) ||
      allTeams.some((e) => !prevIds.has(e.team.id));

    if (needInit || !existing) {
      const freshTeams = allTeams.map((e) => ({
        ...e,
        w: 0,
        l: 0,
        gameW: 0,
        gameL: 0,
        form: [] as ("W" | "L")[],
      }));
      baseState = {
        splitLabel,
        totalRounds: BR_TIER2_TOTAL_ROUNDS,
        currentRound: 0,
        teams: freshTeams,
        recentMatches: [],
        schedule: buildBrTier2Schedule(
          freshTeams.map((e) => e.team.id),
          splitLabel,
          BR_TIER2_TOTAL_ROUNDS,
        ),
        updatedAt: Date.now(),
      };
    } else if (listChanged) {
      // Atualiza lista preservando placares já disputados e agendando os novos nas rodadas futuras
      const validIds = new Set(allTeams.map((e) => e.team.id));
      const newIds = allTeams.filter((e) => !prevIds.has(e.team.id)).map((e) => e.team.id);
      const filteredSchedule = existing.schedule.filter(
        (s) => validIds.has(s.teamAId) && validIds.has(s.teamBId),
      );
      const extraSchedule =
        newIds.length >= 2
          ? buildBrTier2Schedule(newIds, `${splitLabel}:add`, BR_TIER2_TOTAL_ROUNDS).filter(
              (s) => s.round > existing.currentRound,
            )
          : [];
      baseState = {
        ...existing,
        teams: allTeams,
        schedule: [...filteredSchedule, ...extraSchedule],
        recentMatches: existing.recentMatches.filter(
          (m) => validIds.has(m.teamAId) && validIds.has(m.teamBId),
        ),
        updatedAt: Date.now(),
      };
    } else {
      baseState = existing;
    }
  } else {
    baseState = existing;
  }

  const targetRound = computeCblolTargetTier2Round(cblolChamp, baseState.totalRounds);
  return advanceRoundsInState(baseState, targetRound);
}

function evolveTier2TeamForNextSplit(
  entry: BrTier2Team,
  rankPos: number,
  cblolAvgOvr: number,
  splitLabel: string,
): BrTier2Team {
  const totalGames = Math.max(1, entry.w + entry.l);
  const wr = entry.w / totalGames;
  const curAvg = teamAverageOvr(entry.team);
  const gapToCblol = Math.max(0, cblolAvgOvr - curAvg);
  // Evolução orgânica leve para manter elencos do Tier 2 vivos sem ultrapassar o CBLOL
  const perfBonus = wr >= 0.65 ? 1.8 : wr >= 0.45 ? 0.9 : 0.2;
  const catchupBonus = Math.min(3.5, gapToCblol * 0.28);

  const nextRoster = (entry.team.roster ?? []).map((p) => {
    const attrs = getResolvedAttrs(p.attrs, p.ign, p.role, p.country, p.age);
    const nextAge = (p.age ?? 20) + 0.5;
    const ageFactor = nextAge <= 23 ? 1.25 : nextAge <= 27 ? 0.85 : -0.35;
    const jitter = (seededUnit(`${splitLabel}|evo|${p.id}`) - 0.35) * 1.4;
    const delta = perfBonus + catchupBonus * 0.55 + ageFactor + jitter;
    const nextAttrs = {
      mechanics: clampPlayerAttr(attrs.mechanics + delta),
      gameIq: clampPlayerAttr(attrs.gameIq + delta * 0.9),
      clutch: clampPlayerAttr(attrs.clutch + delta * 0.85),
      consistency: clampPlayerAttr((attrs.consistency ?? 70) + delta * 0.8),
      adaptability: clampPlayerAttr((attrs.adaptability ?? 70) + delta * 0.8),
      mentality: clampPlayerAttr((attrs.mentality ?? 70) + delta * 0.75),
    };
    return {
      ...p,
      age: Number(nextAge.toFixed(1)),
      attrs: nextAttrs,
    };
  });

  return {
    ...entry,
    team: {
      ...entry.team,
      roster: nextRoster,
      players: nextRoster.filter((p) => !p.sub).map((p) => p.ign),
    },
    lastSplitW: entry.w,
    lastSplitL: entry.l,
    lastSplitPos: rankPos,
    splitsPlayed: (entry.splitsPlayed ?? 0) + 1,
    w: 0,
    l: 0,
    gameW: 0,
    gameL: 0,
    form: [],
  };
}

/**
 * Encerra silenciosamente o split atual do Tier 2 BR (sem dar título oficial!),
 * evolui todos os elencos e inicia um novo split sincronizado com o próximo split do CBLOL.
 */
export function advanceBrTier2ToNextSplit(params: {
  cblolChamp: Championship;
  nextSplitLabel: string;
  allChampionships?: Championship[];
}): BrTier2State {
  const { cblolChamp, nextSplitLabel, allChampionships = [] } = params;
  const current = syncBrTier2WithCblol({
    cblolChamp,
    allChampionships,
  });
  const finished = advanceRoundsInState(current, current.totalRounds);

  const ranked = [...finished.teams].sort(
    (a, b) => b.w - a.w || b.gameW - b.gameL - (a.gameW - a.gameL),
  );
  const cblolAvg = computeCblolAvgOvr(cblolChamp);
  const evolvedById = new Map<string, BrTier2Team>();
  ranked.forEach((entry, idx) => {
    evolvedById.set(
      entry.team.id,
      evolveTier2TeamForNextSplit(entry, idx + 1, cblolAvg, current.splitLabel),
    );
  });

  // Re-sincroniza contra o novo elenco do CBLOL (remove quem subiu e acolhe quem saiu!)
  const refreshedList = collectAllBrazilianOutsideCblolTeams({
    cblolChamp: {
      ...cblolChamp,
      season: nextSplitLabel,
      brTier2: {
        ...finished,
        teams: Array.from(evolvedById.values()),
      },
    },
    allChampionships,
  }).map((entry) => ({
    ...entry,
    w: 0,
    l: 0,
    gameW: 0,
    gameL: 0,
    form: [] as ("W" | "L")[],
  }));

  return {
    splitLabel: nextSplitLabel,
    totalRounds: BR_TIER2_TOTAL_ROUNDS,
    currentRound: 0,
    teams: refreshedList,
    recentMatches: [],
    schedule: buildBrTier2Schedule(
      refreshedList.map((e) => e.team.id),
      nextSplitLabel,
      BR_TIER2_TOTAL_ROUNDS,
    ),
    updatedAt: Date.now(),
  };
}

/**
 * Ordena a classificação atual do Tier 2 BR (vitórias -> saldo de mapas -> OVR médio).
 */
export function sortBrTier2Standings(teams: BrTier2Team[]): BrTier2Team[] {
  return [...teams].sort(
    (a, b) =>
      b.w - a.w ||
      b.gameW - b.gameL - (a.gameW - a.gameL) ||
      teamAverageOvr(b.team) - teamAverageOvr(a.team) ||
      a.team.name.localeCompare(b.team.name),
  );
}

/** Helper exportado para UI mostrar OVR médio de cada clube do Tier 2. */
export function getBrTier2TeamOvr(team: Team): number {
  return Math.round(teamAverageOvr(team));
}

export { isCblolChampionship };
