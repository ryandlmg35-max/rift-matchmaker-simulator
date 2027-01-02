import { generateGroupMatches, uid } from "./generate";
import { getOfficialLogo } from "./official-logos";
import { LOCAL_REGIONS } from "./local-teams";
import {
  BR_ACADEMY_CATALOG,
  OTHER_ESPORTS_CATALOG,
  isAffiliatedAcademyOrBase,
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
  if (played === 0) return 0;
  if (played >= playable.length) return totalRounds;
  return Math.min(totalRounds, Math.max(1, Math.round((played / playable.length) * totalRounds)));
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
  const targetRound = computeCblolTargetTier2Round(
    cblolChamp,
    existing?.totalRounds ?? BR_TIER2_TOTAL_ROUNDS,
  );
  // Se o split do CBLOL foi zerado (0 jogos disputados) mantendo o mesmo nome de temporada,
  // também zera e reinicia o Tier 2 BR para ele nunca ficar travado em R18/R18!
  const cblolSplitWasReset = Boolean(
    existing &&
      existing.currentRound > 0 &&
      targetRound === 0 &&
      (cblolChamp.phases[0]?.matches.filter((m) => !m.bye && m.teamAId && m.teamBId).length ?? 0) > 0,
  );
  const needInit = !existing || existing.splitLabel !== splitLabel || cblolSplitWasReset;
  const scheduleMissing = Boolean(existing && existing.schedule.length === 0 && existing.teams.length >= 2);
  const needsRosterSync =
    needInit || scheduleMissing || forceRefreshRosterList || evacuatedLcsGuests.length > 0;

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
    } else if (listChanged || scheduleMissing) {
      // Atualiza lista preservando placares já disputados e agendando os novos nas rodadas futuras
      const validIds = new Set(allTeams.map((e) => e.team.id));
      const newIds = allTeams.filter((e) => !prevIds.has(e.team.id)).map((e) => e.team.id);
      const filteredSchedule = existing.schedule.filter(
        (s) => validIds.has(s.teamAId) && validIds.has(s.teamBId),
      );
      let nextSchedule = filteredSchedule;
      if (nextSchedule.length === 0 && allTeams.length >= 2) {
        nextSchedule = buildBrTier2Schedule(
          allTeams.map((e) => e.team.id),
          splitLabel,
          BR_TIER2_TOTAL_ROUNDS,
        );
      } else if (newIds.length >= 2) {
        const extraSchedule = buildBrTier2Schedule(
          newIds,
          `${splitLabel}:add`,
          BR_TIER2_TOTAL_ROUNDS,
        ).filter((s) => s.round > existing.currentRound);
        nextSchedule = [...filteredSchedule, ...extraSchedule];
      }
      baseState = {
        ...existing,
        teams: allTeams,
        schedule: nextSchedule,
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

/**
 * Troca imediatamente um time promovido do Tier 2 BR pelo time cortado do CBLOL:
 * - Remove o clube promovido de `brTier2.teams`
 * - Adiciona o clube cortado (`outTeam`) em `brTier2.teams` com elenco/orçamento/cultura intactos
 * - Repassa os jogos FUTUROS (`round > currentRound`) da agenda para o clube cortado
 *   (evita duplicatas e garante que o cortado apareça na hora no Tier 2!).
 */
export function applyTier2PromotionSwap(params: {
  brTier2: BrTier2State;
  promotedTeamName: string;
  outTeam: Team;
}): BrTier2State {
  const { brTier2, promotedTeamName, outTeam } = params;
  const promotedKey = promotedTeamName.trim().toLowerCase();
  const outKey = outTeam.name.trim().toLowerCase();

  const promotedEntry = brTier2.teams.find(
    (e) => e.team.name.trim().toLowerCase() === promotedKey,
  );
  const droppedTeam: Team = {
    ...outTeam,
    game: "lol",
    region: "CBLOL",
    originRegion: "BR",
    isPartner: false,
    guestInLeague: false,
    logo: outTeam.logo || getOfficialLogo(outTeam.name, outTeam.tag),
  };

  const droppedEntry: BrTier2Team = {
    team: droppedTeam,
    originLabel: "Corte do CBLOL",
    w: 0,
    l: 0,
    gameW: 0,
    gameL: 0,
    form: [],
    splitsPlayed: 0,
  };

  const remaining = brTier2.teams.filter((e) => {
    const k = e.team.name.trim().toLowerCase();
    return k !== promotedKey && k !== outKey && e.team.id !== outTeam.id;
  });
  const nextTeams = [...remaining, droppedEntry];
  const validIds = new Set(nextTeams.map((e) => e.team.id));

  const promotedId = promotedEntry?.team.id;
  const nextSchedule = brTier2.schedule
    .map((s) => {
      if (promotedId && s.round > brTier2.currentRound) {
        return {
          ...s,
          teamAId: s.teamAId === promotedId ? droppedTeam.id : s.teamAId,
          teamBId: s.teamBId === promotedId ? droppedTeam.id : s.teamBId,
        };
      }
      return s;
    })
    .filter((s) => validIds.has(s.teamAId) && validIds.has(s.teamBId));

  const nextRecentMatches = brTier2.recentMatches.filter(
    (m) => validIds.has(m.teamAId) && validIds.has(m.teamBId),
  );

  return {
    ...brTier2,
    teams: nextTeams,
    schedule: nextSchedule,
    recentMatches: nextRecentMatches,
    updatedAt: Date.now(),
  };
}

export const BR_TIER2_EVAL_TOP_N = 7;

export interface Tier2ComparisonMetric {
  id: string;
  label: string;
  cblolDisplay: string;
  tier2Display: string;
  cblolBarPct: number;
  tier2BarPct: number;
  winner: "cblol" | "tier2" | "tie";
  note: string;
}

export interface Tier2PromotionEvaluation {
  eligible: boolean;
  ineligibleReason?: string;
  tier2RankPos: number;
  evalSlot?: number | null;
  cblolTeam: Team;
  tier2Team: Team;
  scoreCblol: number;
  scoreTier2: number;
  delta: number;
  verdict: "promote" | "keep" | "tossup" | "ineligible";
  headline: string;
  summary: string;
  metrics: Tier2ComparisonMetric[];
  cblolStats: { w: number; l: number; gameW: number; gameL: number; wrPct: number; ovr: number };
  tier2Stats: { w: number; l: number; gameW: number; gameL: number; wrPct: number; adjWrPct: number; ovr: number };
}

/**
 * Identifica se um clube do Tier 2 BR é Academy / base / trainee / filiado a algum
 * clube principal do CBLOL. Esses times podem jogar o Tier 2 para formar talentos,
 * mas NÃO podem pedir vaga nem subir ao CBLOL — a vaga desce para o próximo independente.
 */
export function isTier2TeamAffiliatedOrAcademy(
  entry: Pick<BrTier2Team, "team" | "originLabel">,
  cblolTeams: Team[] = [],
): boolean {
  return isAffiliatedAcademyOrBase({
    name: entry.team.name,
    tag: entry.team.tag,
    originLabel: entry.originLabel,
    cblolTeamNames: cblolTeams.map((t) => t.name),
  });
}

export interface BrTier2StandingRow {
  entry: BrTier2Team;
  /** Posição real na tabela do Tier 2 BR (1º, 2º, 3º...). */
  rankPos: number;
  /** True quando é Academy/Trainee/base filiada a um time do CBLOL (sem direito a vaga). */
  isAffiliated: boolean;
  /** True quando está dentro das 7 vagas independentes elegíveis para avaliação (após cascata). */
  isEligible: boolean;
  /** Número da vaga elegível (1..7) quando `isEligible` é true. */
  evalSlot: number | null;
}

/**
 * Classificação completa do Tier 2 BR aplicando a regra de cascata:
 * Academies/filiados jogam normalmente, mas se terminarem no Top 7 a vaga desce
 * automaticamente para o próximo clube independente abaixo — até completar 7 elegíveis!
 */
export function getBrTier2StandingsWithEligibility(
  teams: BrTier2Team[],
  cblolTeams: Team[] = [],
  topN = BR_TIER2_EVAL_TOP_N,
): BrTier2StandingRow[] {
  const sorted = sortBrTier2Standings(teams);
  let assignedSlots = 0;
  return sorted.map((entry, idx) => {
    const isAffiliated = isTier2TeamAffiliatedOrAcademy(entry, cblolTeams);
    let isEligible = false;
    let evalSlot: number | null = null;
    if (!isAffiliated && assignedSlots < topN) {
      assignedSlots += 1;
      isEligible = true;
      evalSlot = assignedSlots;
    }
    return {
      entry,
      rankPos: idx + 1,
      isAffiliated,
      isEligible,
      evalSlot,
    };
  });
}

/** Retorna apenas os 7 times independentes elegíveis (com cascata pulando Academies/filiados). */
export function getBrTier2TopEligible(
  teams: BrTier2Team[],
  cblolTeams: Team[] = [],
  topN = BR_TIER2_EVAL_TOP_N,
): Array<BrTier2Team & { rankPos: number; evalSlot: number }> {
  return getBrTier2StandingsWithEligibility(teams, cblolTeams, topN)
    .filter((row) => row.isEligible && row.evalSlot !== null)
    .map((row) => ({
      ...row.entry,
      rankPos: row.rankPos,
      evalSlot: row.evalSlot!,
    }));
}

/** Alias retrocompatível: agora retorna os 7 elegíveis independentes com cascata. */
export function getBrTier2TopSix(
  teams: BrTier2Team[],
  cblolTeams: Team[] = [],
): Array<BrTier2Team & { rankPos: number; evalSlot: number }> {
  return getBrTier2TopEligible(teams, cblolTeams, BR_TIER2_EVAL_TOP_N);
}

/** Coleta estatísticas reais do time de corte do CBLOL (split atual + fallback histórico recente). */
export function computeCblolTeamSplitStats(
  championship: Championship,
  team: Team,
): { w: number; l: number; gameW: number; gameL: number; wrPct: number; mapDiff: number; ovr: number } {
  let w = 0;
  let l = 0;
  let gameW = 0;
  let gameL = 0;

  for (const p of championship.phases) {
    for (const m of p.matches) {
      if (!m.winnerId || m.bye || !m.teamAId || !m.teamBId) continue;
      if (m.teamAId !== team.id && m.teamBId !== team.id) continue;
      const isA = m.teamAId === team.id;
      const myScore = isA ? (m.scoreA ?? (m.winnerId === team.id ? 1 : 0)) : (m.scoreB ?? (m.winnerId === team.id ? 1 : 0));
      const oppScore = isA ? (m.scoreB ?? (m.winnerId === team.id ? 0 : 1)) : (m.scoreA ?? (m.winnerId === team.id ? 0 : 1));
      gameW += myScore;
      gameL += oppScore;
      if (m.winnerId === team.id) w += 1;
      else l += 1;
    }
  }

  // Se o split acabou de começar (sem jogos), usa média recente do splitHistory (últimos 4 splits)
  if (w + l === 0 && championship.splitHistory?.length) {
    const key = normPlain(team.name);
    for (const sh of championship.splitHistory.slice(-4)) {
      const rec =
        sh.records[key] ??
        Object.entries(sh.records).find(([k]) => normPlain(k) === key)?.[1];
      if (!rec) continue;
      w += rec.w;
      l += rec.l;
      if (typeof rec.gameDiff === "number") {
        if (rec.gameDiff >= 0) gameW += rec.gameDiff;
        else gameL += Math.abs(rec.gameDiff);
      }
    }
  }

  const total = w + l;
  return {
    w,
    l,
    gameW,
    gameL,
    wrPct: total > 0 ? Math.round((w / total) * 100) : 0,
    mapDiff: gameW - gameL,
    ovr: teamAverageOvr(team),
  };
}

/**
 * Avaliação imparcial da IA comparando o time de corte do CBLOL × um time do Top 6 do Tier 2 BR.
 * Pesa OVR real (42%), aproveitamento ajustado por nível da divisão (26%), saldo de mapas (12%),
 * orçamento/estrutura (10%) e cultura (10%).
 */
export function evaluateTier2PromotionComparison(params: {
  championship: Championship;
  cblolTeam: Team;
  tier2Entry: BrTier2Team;
  tier2RankPos: number;
  evalSlot?: number | null;
}): Tier2PromotionEvaluation {
  const { championship, cblolTeam, tier2Entry, tier2RankPos, evalSlot } = params;
  const isAffiliated = isTier2TeamAffiliatedOrAcademy(tier2Entry, championship.teams);
  const inEligibleRange =
    typeof evalSlot === "number"
      ? evalSlot >= 1 && evalSlot <= BR_TIER2_EVAL_TOP_N
      : tier2RankPos >= 1 && tier2RankPos <= BR_TIER2_EVAL_TOP_N;
  const eligible = !isAffiliated && inEligibleRange;
  const ineligibleReason = isAffiliated
    ? "Time Academy/filiado (base de clube do CBLOL) — não pode subir; vaga repassada ao próximo independente."
    : !inEligibleRange
      ? `Fora das ${BR_TIER2_EVAL_TOP_N} vagas elegíveis do Tier 2 BR.`
      : undefined;

  const cStats = computeCblolTeamSplitStats(championship, cblolTeam);
  const t2Total = tier2Entry.w + tier2Entry.l;
  const t2RawWr = t2Total > 0 ? tier2Entry.w / t2Total : 0.5;
  // Fator realista de divisão: vencer no Tier 2 vale 0.78× do peso de vencer na elite do CBLOL
  const DIVISION_STRENGTH_FACTOR = 0.78;
  const t2AdjWr = t2RawWr * DIVISION_STRENGTH_FACTOR;
  const t2WrPct = t2Total > 0 ? Math.round(t2RawWr * 100) : 0;
  const t2AdjWrPct = Math.round(t2AdjWr * 100);
  const t2Ovr = teamAverageOvr(tier2Entry.team);
  const t2MapDiff = tier2Entry.gameW - tier2Entry.gameL;

  const cRawWr = cStats.w + cStats.l > 0 ? cStats.w / (cStats.w + cStats.l) : 0.4;
  const cBudgetK = Math.max(0, cblolTeam.budget ?? 14_000);
  const t2BudgetK = Math.max(0, tier2Entry.team.budget ?? 14_000);
  const cCulture = Math.max(0, Math.min(100, cblolTeam.culture ?? 60));
  const t2Culture = Math.max(0, Math.min(100, tier2Entry.team.culture ?? 62));

  // Normalização relativa para nota 0–100 justa em qualquer era de OVR
  const maxOvr = Math.max(cStats.ovr, t2Ovr, 1);
  const minOvrFloor = Math.max(0, Math.min(cStats.ovr, t2Ovr) - 18);
  const ovrSpan = Math.max(1, maxOvr - minOvrFloor);
  const cOvrScore = ((cStats.ovr - minOvrFloor) / ovrSpan) * 100;
  const t2OvrScore = ((t2Ovr - minOvrFloor) / ovrSpan) * 100;

  const cWrScore = Math.min(100, cRawWr * 100);
  const t2WrScore = Math.min(100, t2AdjWr * 100);

  const cDiffScore = Math.max(0, Math.min(100, 50 + cStats.mapDiff * 2.2));
  const t2DiffScore = Math.max(0, Math.min(100, 50 + t2MapDiff * 1.6));

  const maxBudget = Math.max(cBudgetK, t2BudgetK, 10_000);
  const cBudgetScore = (cBudgetK / maxBudget) * 100;
  const t2BudgetScore = (t2BudgetK / maxBudget) * 100;

  const scoreCblol = Math.round(
    (cOvrScore * 0.42 +
      cWrScore * 0.26 +
      cDiffScore * 0.12 +
      cBudgetScore * 0.10 +
      cCulture * 0.10) *
      10,
  ) / 10;

  const scoreTier2 = Math.round(
    (t2OvrScore * 0.42 +
      t2WrScore * 0.26 +
      t2DiffScore * 0.12 +
      t2BudgetScore * 0.10 +
      t2Culture * 0.10) *
      10,
  ) / 10;

  const delta = Math.round((scoreTier2 - scoreCblol) * 10) / 10;

  const winnerOf = (a: number, b: number, eps = 0.01): "cblol" | "tier2" | "tie" => {
    if (Math.abs(a - b) <= eps) return "tie";
    return b > a ? "tier2" : "cblol";
  };

  const metrics: Tier2ComparisonMetric[] = [
    {
      id: "ovr",
      label: "OVR Médio (42%)",
      cblolDisplay: `${Math.round(cStats.ovr)}`,
      tier2Display: `${Math.round(t2Ovr)}`,
      cblolBarPct: Math.round((cStats.ovr / maxOvr) * 100),
      tier2BarPct: Math.round((t2Ovr / maxOvr) * 100),
      winner: winnerOf(cStats.ovr, t2Ovr, 0.4),
      note:
        t2Ovr > cStats.ovr + 0.4
          ? `${tier2Entry.team.tag} tem elenco mais forte (+${Math.round(t2Ovr - cStats.ovr)} OVR)`
          : cStats.ovr > t2Ovr + 0.4
            ? `${cblolTeam.tag} ainda mantém vantagem técnica (+${Math.round(cStats.ovr - t2Ovr)} OVR)`
            : "Elencos tecnicamente empatados",
    },
    {
      id: "wr",
      label: "Aproveitamento Ajustado (26%)",
      cblolDisplay: `${cStats.w}V-${cStats.l}D (${cStats.wrPct}%)`,
      tier2Display: `${tier2Entry.w}V-${tier2Entry.l}D (${t2WrPct}% → ${t2AdjWrPct}% aj.)`,
      cblolBarPct: Math.round(cWrScore),
      tier2BarPct: Math.round(t2WrScore),
      winner: winnerOf(cWrScore, t2WrScore, 1),
      note: "Vitórias no Tier 2 têm peso 0.78× por enfrentar adversários fora da elite",
    },
    {
      id: "diff",
      label: "Saldo de Mapas (12%)",
      cblolDisplay: cStats.mapDiff > 0 ? `+${cStats.mapDiff}` : `${cStats.mapDiff}`,
      tier2Display: t2MapDiff > 0 ? `+${t2MapDiff}` : `${t2MapDiff}`,
      cblolBarPct: Math.round(cDiffScore),
      tier2BarPct: Math.round(t2DiffScore),
      winner: winnerOf(cDiffScore, t2DiffScore, 1),
      note: "Consistência de placares nas séries MD3",
    },
    {
      id: "budget",
      label: "Orçamento (10%)",
      cblolDisplay: `$${(cBudgetK / 1000).toFixed(1)}M`,
      tier2Display: `$${(t2BudgetK / 1000).toFixed(1)}M`,
      cblolBarPct: Math.round(cBudgetScore),
      tier2BarPct: Math.round(t2BudgetScore),
      winner: winnerOf(cBudgetK, t2BudgetK, 100),
      note: "Capacidade de segurar jogadores e investir no CBLOL",
    },
    {
      id: "culture",
      label: "Cultura (10%)",
      cblolDisplay: `${Math.round(cCulture)}`,
      tier2Display: `${Math.round(t2Culture)}`,
      cblolBarPct: Math.round(cCulture),
      tier2BarPct: Math.round(t2Culture),
      winner: winnerOf(cCulture, t2Culture, 0.5),
      note: "Estabilidade interna e ambiente competitivo do clube",
    },
  ];

  const winsT2 = metrics.filter((m) => m.winner === "tier2").length;
  const winsCblol = metrics.filter((m) => m.winner === "cblol").length;

  let verdict: Tier2PromotionEvaluation["verdict"];
  let headline: string;
  let summary: string;

  if (!eligible) {
    verdict = "ineligible";
    headline = isAffiliated
      ? `Bloqueado: ${tier2Entry.team.name} é base/filiado`
      : `Bloqueado: ${tier2Entry.team.name} fora das ${BR_TIER2_EVAL_TOP_N} vagas (${tier2RankPos}º)`;
    summary =
      ineligibleReason ??
      `Apenas os ${BR_TIER2_EVAL_TOP_N} melhores clubes independentes do Tier 2 BR podem ser avaliados.`;
  } else if (delta >= 2.0) {
    verdict = "promote";
    headline = `IA recomenda: ACEITAR ${tier2Entry.team.name}`;
    summary = `${tier2Entry.team.name} (${tier2RankPos}º no Tier 2 BR${evalSlot ? ` · Vaga #${evalSlot}` : ""}) superou ${cblolTeam.name} por ${delta.toFixed(1)} pts na nota geral (vencendo em ${winsT2}/5 critérios). Faz sentido esportivo aprovar a troca.`;
  } else if (delta <= -2.0) {
    verdict = "keep";
    headline = `IA recomenda: MANTER ${cblolTeam.name}`;
    summary = `${cblolTeam.name} ainda está ${Math.abs(delta).toFixed(1)} pts à frente de ${tier2Entry.team.name} (vencendo em ${winsCblol}/5 critérios, considerando o peso maior da elite). Recomendação é não aceitar a entrada agora.`;
  } else {
    verdict = "tossup";
    headline = `Disputa acirrada: decisão livre entre os dois`;
    summary = `Diferença mínima de ${Math.abs(delta).toFixed(1)} pts entre ${tier2Entry.team.name} (${scoreTier2.toFixed(1)}) e ${cblolTeam.name} (${scoreCblol.toFixed(1)}). Os dois têm nível parecido — você decide quem merece a vaga.`;
  }

  return {
    eligible,
    ineligibleReason,
    tier2RankPos,
    evalSlot: evalSlot ?? null,
    cblolTeam,
    tier2Team: tier2Entry.team,
    scoreCblol,
    scoreTier2,
    delta,
    verdict,
    headline,
    summary,
    metrics,
    cblolStats: {
      w: cStats.w,
      l: cStats.l,
      gameW: cStats.gameW,
      gameL: cStats.gameL,
      wrPct: cStats.wrPct,
      ovr: Math.round(cStats.ovr),
    },
    tier2Stats: {
      w: tier2Entry.w,
      l: tier2Entry.l,
      gameW: tier2Entry.gameW,
      gameL: tier2Entry.gameL,
      wrPct: t2WrPct,
      adjWrPct: t2AdjWrPct,
      ovr: Math.round(t2Ovr),
    },
  };
}

export { isCblolChampionship };
