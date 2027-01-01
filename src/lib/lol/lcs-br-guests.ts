import { generateGroupMatches, uid } from "./generate";
import { computeChampionshipRanking } from "./championship-standings";
import { getOfficialLogo } from "./official-logos";
import { generateCblolApplications, normPlain, orgStem } from "./cblol-applicants";
import { generateAcademyRookie, playerOverall } from "./players";
import { normalizeRegion } from "./international";
import type { CareerLedger, Championship, GroupsConfig, Player, PlayerRole, Team } from "./types";

const ROLES_ORDER: PlayerRole[] = ["top", "jungle", "mid", "adc", "support"];

export function isLcsChampionship(c: Championship): boolean {
  if ((c.game ?? "lol") !== "lol") return false;
  if (c.isInternational === true) return false;
  if (c.internationalLevel === "major" || c.internationalLevel === "minor") return false;
  const reg = normalizeRegion(c.region || "", "lol");
  if (reg === "LCS") return true;
  return /\blcs\b/i.test(c.name ?? "");
}

export function isCblolChampionship(c: Championship): boolean {
  if ((c.game ?? "lol") !== "lol") return false;
  if (c.isInternational === true) return false;
  if (c.internationalLevel === "major" || c.internationalLevel === "minor") return false;
  const reg = normalizeRegion(c.region || "", "lol");
  if (reg === "CBLOL") return true;
  return /\bcblol\b/i.test(c.name ?? "");
}

export function isBrazilianGuestTeam(team: Team | undefined | null): boolean {
  if (!team || !team.guestInLeague) return false;
  const origin = (team.originRegion ?? "").trim().toUpperCase();
  const reg = normalizeRegion(team.region ?? "", "lol");
  return origin === "BR" || reg === "CBLOL";
}

/**
 * Resolve quem recebe o TÍTULO OFICIAL da liga quando convidados brasileiros participam.
 * Se um time convidado (`guestInLeague`) vencer a final (ou até se 2 convidados fizerem a final),
 * o convidado mantém a vitória no confronto, mas o título oficial vai para o clube nativo
 * (não-convidado) melhor colocado no ranking da competição!
 */
export function resolveOfficialLeagueChampion(
  teams: Team[],
  phases: Championship["phases"],
  rawWinner?: Team | null,
): { officialChampion: Team | null; guestWinner: Team | null } {
  if (!rawWinner) {
    return { officialChampion: null, guestWinner: null };
  }
  if (!rawWinner.guestInLeague) {
    return { officialChampion: rawWinner, guestWinner: null };
  }
  const rankedBestFirst = [...computeChampionshipRanking(teams, phases)].reverse();
  const bestNative = rankedBestFirst.find((entry) => !entry.team.guestInLeague)?.team ?? null;
  return {
    officialChampion: bestNative ?? rawWinner,
    guestWinner: rawWinner,
  };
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
    usedIgns.add(normPlain(p.ign));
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
      seedKey: `lcs-br-guest:${teamName}:${role}`,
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

  // Preserva eventuais reservas existentes
  for (const p of baseRoster ?? []) {
    if (!p.sub) continue;
    out.push({ ...p, id: p.id || uid(), country: p.country || "BR" });
  }

  return out;
}

/**
 * Seleciona times brasileiros fora do CBLOL para jogar como convidados ("de favor")
 * na LCS apenas para manter elenco e atividade competitiva — preservando bandeira BR,
 * jogadores BR e direito de continuar pedindo vaga no CBLOL.
 */
export function pickBrazilianGuestTeamsForLcs(params: {
  lcsChamp: Championship;
  allChampionships: Championship[];
  career?: CareerLedger;
  needed: number;
}): Team[] {
  const { lcsChamp, allChampionships, career, needed } = params;
  if (needed <= 0) return [];

  const cblolChamp = allChampionships.find(isCblolChampionship);
  const blockedStems = new Set<string>();
  const blockedTags = new Set<string>();
  const usedIgns = new Set<string>();

  const markBlocked = (t: Team) => {
    const st = orgStem(t.name);
    if (st) blockedStems.add(st);
    const tg = (t.tag ?? "").trim().toUpperCase();
    if (tg.length >= 2) blockedTags.add(tg);
    for (const p of t.roster ?? []) {
      const k = normPlain(p.ign);
      if (k) usedIgns.add(k);
    }
  };

  for (const t of lcsChamp.teams) markBlocked(t);
  if (cblolChamp) {
    for (const t of [...cblolChamp.teams, ...(cblolChamp.serieB?.teams ?? [])]) {
      markBlocked(t);
    }
  }

  // Calcula OVR médio da LCS para que os convidados BR entrem competitivos (sem atropelar nem tomar 0-18)
  let ovrSum = 0;
  let ovrCnt = 0;
  for (const t of lcsChamp.teams) {
    for (const p of t.roster ?? []) {
      if (p.sub) continue;
      ovrSum += playerOverall(p);
      ovrCnt += 1;
    }
  }
  const lcsAvgOvr = ovrCnt > 0 ? Math.round(ovrSum / ovrCnt) : 78;
  const guestBaseOvr = Math.max(72, lcsAvgOvr - 4);

  const candidates: Array<{
    name: string;
    tag: string;
    logo?: string;
    color?: string;
    roster?: Player[];
    budgetK?: number;
    culture?: number;
  }> = [];

  // 1) Prioridade: ex-times BR que saíram recentemente do CBLOL (mantém elenco real evoluído!)
  for (const ft of cblolChamp?.formerTeams ?? []) {
    candidates.push({
      name: ft.name,
      tag: ft.tag,
      logo: ft.logo,
      color: ft.color,
      roster: ft.roster,
      budgetK: ft.budget,
      culture: ft.culture,
    });
  }

  // 2) Candidatos brasileiros que já pedem vaga no CBLOL (Academy / Circuito Desafiante / Orgs BR)
  if (cblolChamp) {
    const appRes = generateCblolApplications({
      championship: cblolChamp,
      career: career ?? {},
      championships: allChampionships,
      splitKey: `lcs-guest-${lcsChamp.season ?? "s"}`,
    });
    const brApps = appRes.applications
      .slice()
      .sort((a, b) => Number(b.tier === "br_academy") - Number(a.tier === "br_academy"));
    for (const app of brApps) {
      candidates.push({
        name: app.name,
        tag: app.tag,
        logo: app.logo,
        color: app.color,
        roster: app.roster,
        budgetK: app.startingBudgetK,
        culture: app.startingCulture,
      });
    }
  }

  // 3) Fallback curado de clubes brasileiros históricos (nunca cria time americano)
  const fallbackBrOrgs = [
    { name: "INTZ", tag: "ITZ", color: "#e2e8f0" },
    { name: "Liberty", tag: "LBR", color: "#06b6d4" },
    { name: "Team oNe", tag: "ONE", color: "#eab308" },
    { name: "CNB e-Sports Club", tag: "CNB", color: "#3b82f6" },
    { name: "Rensga Esports", tag: "RNS", color: "#f59e0b" },
    { name: "Netshoes Miners", tag: "NMG", color: "#7c3aed" },
    { name: "KaBuM! Academy", tag: "KBM.A", color: "#f97316" },
    { name: "RED Academy", tag: "RED.A", color: "#dc2626" },
  ];
  for (const fb of fallbackBrOrgs) {
    candidates.push({
      name: fb.name,
      tag: fb.tag,
      logo: getOfficialLogo(fb.name, fb.tag),
      color: fb.color,
      budgetK: 14_000,
      culture: 64,
    });
  }

  const picked: Team[] = [];
  for (const cand of candidates) {
    if (picked.length >= needed) break;
    const st = orgStem(cand.name);
    const tg = (cand.tag ?? "").trim().toUpperCase();
    if (!st || blockedStems.has(st)) continue;
    if (tg.length >= 2 && blockedTags.has(tg)) continue;
    blockedStems.add(st);
    if (tg.length >= 2) blockedTags.add(tg);

    const roster = ensureBrazilianRoster({
      baseRoster: cand.roster,
      teamName: cand.name,
      targetAvgOvr: guestBaseOvr,
      usedIgns,
    });

    picked.push({
      id: uid(),
      game: "lol",
      name: cand.name,
      tag: cand.tag || cand.name.slice(0, 3).toUpperCase(),
      region: "CBLOL",       // Mantém identidade brasileira (BR não vira import!)
      originRegion: "BR",    // Bandeira do Brasil garantida em toda tela!
      guestInLeague: true,   // Está jogando de favor na LCS para manter atividade
      isPartner: false,
      logo: cand.logo || getOfficialLogo(cand.name, cand.tag),
      color: cand.color || "#10b981",
      roster,
      manualRoster: true,
      players: roster.filter((p) => !p.sub).map((p) => p.ign),
      budget: cand.budgetK ?? 14_000,
      monthlyRevenueM: 6,
      culture: cand.culture ?? 64,
      synergy: 18,
    });
  }

  return picked;
}

/**
 * Expande a LCS para 10 ou 12 equipes preenchendo as vagas extras com times
 * brasileiros convidados ("de favor"). Se a fase de grupos ainda não tiver jogos
 * disputados, já regenera o calendário completo incluindo os convidados.
 */
export function expandLcsWithBrazilianGuests(params: {
  lcsChamp: Championship;
  allChampionships: Championship[];
  career?: CareerLedger;
  targetTotal: 10 | 12;
}): { updated: Championship; addedTeams: Team[]; rebuiltSchedule: boolean } {
  const { lcsChamp, allChampionships, career, targetTotal } = params;
  const needed = Math.max(0, targetTotal - lcsChamp.teams.length);
  if (needed === 0) {
    return { updated: lcsChamp, addedTeams: [], rebuiltSchedule: false };
  }

  const addedTeams = pickBrazilianGuestTeamsForLcs({
    lcsChamp,
    allChampionships,
    career,
    needed,
  });
  if (addedTeams.length === 0) {
    return { updated: lcsChamp, addedTeams: [], rebuiltSchedule: false };
  }

  const nextTeams = [...lcsChamp.teams, ...addedTeams];
  let rebuiltSchedule = false;

  const firstPhase = lcsChamp.phases[0];
  const hasPlayed =
    firstPhase?.matches.some((m) => !m.bye && Boolean(m.winnerId)) ?? false;

  let nextPhases = lcsChamp.phases;
  if (firstPhase && firstPhase.kind === "groups" && !hasPlayed) {
    const cfg = firstPhase.config as GroupsConfig;
    const teamIds = nextTeams.map((t) => t.id);
    const groupCount = cfg.groupCount && cfg.groupCount > 1 ? cfg.groupCount : 1;
    const groups =
      groupCount === 1
        ? [{ id: firstPhase.groups?.[0]?.id ?? uid(), name: firstPhase.groups?.[0]?.name ?? "Temporada Regular", teamIds }]
        : Array.from({ length: groupCount }, (_, gi) => ({
            id: firstPhase.groups?.[gi]?.id ?? uid(),
            name: firstPhase.groups?.[gi]?.name ?? `Grupo ${String.fromCharCode(65 + gi)}`,
            teamIds: teamIds.filter((_, idx) => idx % groupCount === gi),
          }));

    const matches = generateGroupMatches(
      groups,
      cfg.bestOf ?? 3,
      Boolean(cfg.doubleRoundRobin),
    );

    nextPhases = lcsChamp.phases.map((p, idx) =>
      idx === 0 ? { ...p, groups, matches } : p,
    );
    rebuiltSchedule = true;
  }

  return {
    updated: {
      ...lcsChamp,
      teams: nextTeams,
      phases: nextPhases,
      updatedAt: Date.now(),
    },
    addedTeams,
    rebuiltSchedule,
  };
}
