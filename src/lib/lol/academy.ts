import type { Player, PlayerAttrs, PlayerRole, Team } from "./types";
import { coachDevelopmentBonus } from "./coaches";
import {
  clampPlayerAttr,
  getResolvedAttrs,
  hashStr,
  MAX_PLAYER_OVR,
  NEW_PLAYER_BASE_OVR,
  pickAuthenticProNick,
  pickStarters,
  playerId,
  playerOverall,
} from "./players";

const ALL_ROLES: PlayerRole[] = ["top", "jungle", "mid", "adc", "support"];

function academyCountryForRegion(regionRaw?: string, fallbackCountry?: string): string {
  const r = (regionRaw ?? "").trim().toUpperCase();
  if (r.includes("LCK") || r === "KR") return "KR";
  if (r.includes("LPL") || r === "CN") return "CN";
  if (r.includes("CBLOL") || r === "BR") return "BR";
  if (r.includes("LEC") || r === "EU") return "EU";
  if (r.includes("LCS") || r === "NA") return "US";
  if (r.includes("LCP") || r.includes("PCS") || r === "APAC") return "TW";
  return fallbackCountry || "BR";
}

function pickAcademyTier(seed: number): NonNullable<Player["academyTier"]> {
  const roll = seed % 100;
  if (roll < 8) return "prodigy"; // 8% prodígio geracional
  if (roll < 32) return "gem"; // 24% joia da base
  return "standard"; // 68% formação padrão
}

function buildAcademyAttrs(overall: number, seed: number, role: PlayerRole): PlayerAttrs {
  const ovr = Math.min(MAX_PLAYER_OVR, Math.max(55, Math.round(overall)));
  const jitter = (shift: number, span = 7) => ((seed >> shift) % span) - Math.floor(span / 2);
  const mechBias = role === "adc" || role === "mid" ? 3 : role === "support" ? -3 : 0;
  const iqBias = role === "support" || role === "jungle" ? 3 : 0;
  return {
    mechanics: Math.max(40, clampPlayerAttr(ovr + mechBias + jitter(0, 7))),
    gameIq: Math.max(40, clampPlayerAttr(ovr + iqBias + jitter(3, 7))),
    clutch: Math.max(40, clampPlayerAttr(ovr - 2 + jitter(6, 9))),
    consistency: Math.max(40, clampPlayerAttr(ovr - 3 + jitter(9, 7))),
    aggression: Math.max(40, clampPlayerAttr(ovr + 1 + jitter(12, 9))),
    adaptability: Math.max(40, clampPlayerAttr(ovr + jitter(15, 7))),
    intlExperience: Math.max(15, clampPlayerAttr(Math.round(ovr * 0.42) + ((seed >> 18) % 10))),
    mentality: Math.max(40, clampPlayerAttr(ovr - 2 + jitter(21, 7))),
  };
}

/**
 * Cria um único talento nativo para o projeto Academy oculto do clube.
 * Calibrado para a era real da liga (funciona tanto em 2026 com OVR ~80 quanto em 2057 com OVR 240+).
 */
export function createAcademyProspect(params: {
  role: PlayerRole;
  region?: string;
  teamName: string;
  seedKey: string;
  leagueAvgOvr: number;
  usedIgns: Set<string>;
  initialAge?: number;
  initialSplits?: number;
}): Player {
  const country = academyCountryForRegion(params.region);
  const h = hashStr(`acad:${params.seedKey}:${params.teamName}:${params.role}`);
  const tier = pickAcademyTier(h);
  const age = params.initialAge ?? 16 + (h % 3); // 16 a 18 anos ao entrar na base
  const splits = params.initialSplits ?? 0;

  const chosenIgn = pickAuthenticProNick({
    region: params.region,
    fallbackCountry: country,
    seedKey: `acad:${params.seedKey}:${params.teamName}:${params.role}`,
    usedIgns: params.usedIgns,
  });
  params.usedIgns.add(chosenIgn.trim().toLowerCase());

  // Base de entrada: todos os novos talentos começam no mínimo em 100 OVR (e escalam com a era!)
  const eraRef = Math.max(NEW_PLAYER_BASE_OVR, params.leagueAvgOvr);
  const tierEntryFactor =
    tier === "prodigy" ? 0.86 : tier === "gem" ? 0.81 : 0.76;
  const variance = ((h >> 7) % 7) - 3; // -3..+3
  const baseEntryOvr = Math.min(
    MAX_PLAYER_OVR,
    Math.max(NEW_PLAYER_BASE_OVR, Math.round(eraRef * tierEntryFactor) + variance),
  );

  // Se for bootstrap de save existente com splits pré-acumulados na base, aplica crescimento realista
  const tierPerSplit = tier === "prodigy" ? 4.8 : tier === "gem" ? 3.5 : 2.3;
  const eraScale = Math.max(1, eraRef / 82);
  const preGrownOvr = Math.round(baseEntryOvr + splits * tierPerSplit * eraScale);

  const rawAttrs = buildAcademyAttrs(preGrownOvr, h, params.role);
  const potCeiling = Math.min(
    MAX_PLAYER_OVR,
    Math.round(eraRef * (tier === "prodigy" ? 1.16 : tier === "gem" ? 1.07 : 0.99)),
  );

  const draftProspect: Player = {
    id: playerId(`acad_${chosenIgn}_${params.teamName}`, params.role),
    ign: chosenIgn,
    role: params.role,
    country,
    age,
    attrs: rawAttrs,
    pot: Math.min(MAX_PLAYER_OVR, Math.max(preGrownOvr + 6, potCeiling)),
    sub: false,
    custom: false,
    academySplits: splits,
    academyTier: tier,
    academyClubName: params.teamName,
  };
  // Garante que o OVR efetivo de entrada comece sempre >= 100 (compensando curva de idade jovem)
  const minTargetOvr = Math.min(MAX_PLAYER_OVR, Math.max(NEW_PLAYER_BASE_OVR, preGrownOvr));
  const curOvr = playerOverall(draftProspect);
  if (curOvr < minTargetOvr) {
    const lift = Math.ceil((minTargetOvr - curOvr) / 0.94);
    draftProspect.attrs = {
      ...rawAttrs,
      mechanics: clampPlayerAttr(rawAttrs.mechanics + lift),
      gameIq: clampPlayerAttr(rawAttrs.gameIq + lift),
      clutch: clampPlayerAttr(rawAttrs.clutch + lift),
      consistency: clampPlayerAttr((rawAttrs.consistency ?? minTargetOvr) + lift),
      adaptability: clampPlayerAttr((rawAttrs.adaptability ?? minTargetOvr) + lift),
      mentality: clampPlayerAttr((rawAttrs.mentality ?? minTargetOvr) + lift),
    };
  }
  return draftProspect;
}

/**
 * Coleta todos os IGNs presentes nos elencos ocultos do Academy.
 */
export function collectAcademyIgns(teams: Team[]): Set<string> {
  const out = new Set<string>();
  for (const t of teams) {
    for (const p of t.academyRoster ?? []) {
      const k = p.ign?.trim().toLowerCase();
      if (k) out.add(k);
    }
  }
  return out;
}

/**
 * Garante que um clube tenha 5 talentos nativos no projeto Academy oculto (1 por rota).
 * No primeiro bootstrap de um clube sem Academy, escalona idades (17–20a) e splits (0–3)
 * para já existir uma safra madura pronta para substituir lendas que se aposentem.
 */
export function ensureTeamAcademy(params: {
  team: Team;
  region?: string;
  leagueAvgOvr: number;
  seedKey: string;
  usedIgns: Set<string>;
}): Player[] {
  const { team, region, leagueAvgOvr, seedKey, usedIgns } = params;
  const existing = (team.academyRoster ?? []).filter((p) => Boolean(p?.ign));
  const isBootstrap = existing.length === 0;
  const byRole = new Map<PlayerRole, Player>();

  for (const p of existing) {
    if (!byRole.has(p.role)) {
      byRole.set(p.role, p);
      usedIgns.add(p.ign.trim().toLowerCase());
    }
  }

  // Escalonamento realista no bootstrap: 1 pronto (20a, 3 splits), 1 quase pronto (19a, 2 splits),
  // 2 em maturação (18a, 1 split) e 1 calouro recém-captado (17a, 0 splits).
  const bootstrapSlots: { age: number; splits: number }[] = [
    { age: 20, splits: 3 },
    { age: 19, splits: 2 },
    { age: 18, splits: 1 },
    { age: 18, splits: 1 },
    { age: 17, splits: 0 },
  ];
  const teamShift = hashStr(`boot:${team.name}`) % ALL_ROLES.length;

  const full: Player[] = [];
  for (let i = 0; i < ALL_ROLES.length; i++) {
    const role = ALL_ROLES[i];
    const found = byRole.get(role);
    if (found) {
      full.push(found);
      continue;
    }
    const slot = isBootstrap
      ? bootstrapSlots[(i + teamShift) % bootstrapSlots.length]
      : undefined;
    const prospect = createAcademyProspect({
      role,
      region: region || team.region,
      teamName: team.name,
      seedKey: `${seedKey}:fill:${i}`,
      leagueAvgOvr,
      usedIgns,
      initialAge: slot?.age,
      initialSplits: slot?.splits,
    });
    full.push(prospect);
  }
  return full;
}

/**
 * Evolui um talento dentro do Academy oculto por 1 split.
 */
function evolveAcademyProspect(params: {
  prospect: Player;
  splitLabel: string;
  academyWinRate: number;
  clubCulture: number;
  coachDevBonus: number;
  leagueAvgOvr: number;
  leagueCeilingOvr: number;
}): Player {
  const { prospect, splitLabel, academyWinRate, clubCulture, coachDevBonus, leagueAvgOvr, leagueCeilingOvr } = params;
  const nextAge = (prospect.age ?? 17) + 1;
  const nextSplits = (prospect.academySplits ?? 0) + 1;
  const tier = prospect.academyTier ?? "standard";
  const seed = hashStr(`acad-evo:${prospect.id}:${splitLabel}:${nextAge}`);

  const cur = getResolvedAttrs(
    prospect.attrs,
    prospect.ign,
    prospect.role,
    prospect.country,
    prospect.age,
  );
  const curOvr = playerOverall(prospect);
  const eraRef = Math.max(78, leagueAvgOvr);
  const eraScale = Math.max(1, eraRef / 82);

  // Multiplicador por tier de talento + estrutura/cultura do clube
  const tierMult = tier === "prodigy" ? 1.85 : tier === "gem" ? 1.4 : 1.0;
  const cultureMult = clubCulture >= 75 ? 1.15 : clubCulture < 45 ? 0.88 : 1.0;
  const coachMult = 1 + Math.min(0.35, coachDevBonus * 0.07);
  const perfBonus = academyWinRate >= 0.62 ? 1.15 : academyWinRate <= 0.35 ? 0.92 : 1.0;

  // Puxão de convergência para a era atual (permite que prodígios/joias alcancem o nível das lendas!)
  const gapToCeiling = Math.max(0, leagueCeilingOvr - curOvr);
  const eraCatchup =
    gapToCeiling >= 12
      ? Math.min(Math.round(6 * eraScale), Math.floor(gapToCeiling * (tier === "prodigy" ? 0.24 : tier === "gem" ? 0.17 : 0.11)))
      : 0;

  const baseStep = Math.max(1, Math.round(2.4 * eraScale * tierMult * cultureMult * coachMult * perfBonus));
  const mechGain = Math.max(1, Math.round(baseStep + ((seed % 2) === 0 ? 1 : 0) + eraCatchup * 0.6));
  const iqGain = Math.max(1, Math.round(baseStep * 0.95 + eraCatchup * 0.55));
  const clutchGain = Math.max(
    1,
    Math.round(baseStep * (academyWinRate >= 0.55 ? 1.05 : 0.75) + eraCatchup * 0.45),
  );
  const adaptGain = Math.max(1, Math.round(baseStep * 0.85 + eraCatchup * 0.45));
  const consGain = Math.max(1, Math.round(baseStep * 0.8 + eraCatchup * 0.4));
  const mentGain = Math.max(
    1,
    Math.round(baseStep * (academyWinRate >= 0.55 ? 0.95 : 0.7) + eraCatchup * 0.4),
  );
  const intlGain = Math.max(1, Math.round((tier === "prodigy" ? 3 : tier === "gem" ? 2 : 1) * eraScale));

  const nextAttrs: PlayerAttrs = {
    mechanics: clampPlayerAttr(cur.mechanics + mechGain),
    gameIq: clampPlayerAttr(cur.gameIq + iqGain),
    clutch: clampPlayerAttr(cur.clutch + clutchGain),
    consistency: clampPlayerAttr(cur.consistency + consGain),
    aggression: clampPlayerAttr(cur.aggression + Math.max(1, Math.round(baseStep * 0.5))),
    adaptability: clampPlayerAttr(cur.adaptability + adaptGain),
    intlExperience: clampPlayerAttr(cur.intlExperience + intlGain),
    mentality: clampPlayerAttr(cur.mentality + mentGain),
  };

  return {
    ...prospect,
    age: nextAge,
    attrs: nextAttrs,
    academySplits: nextSplits,
    academyTier: tier,
  };
}

/**
 * Executa silenciosamente o split do Projeto Academy oculto em TODOS os clubes de uma liga local.
 * - Garante 5 jovens nativos por clube.
 * - Simula uma campanha oculta entre os elencos Academy da liga (determinística).
 * - Evolui todos os talentos proporcionalmente à era da liga, cultura do clube e tier oculto.
 * - Talentos que chegam a 22+ anos sem subir graduam para o pool de agentes livres e dão lugar
 *   a novos garotos de 16–17 anos.
 */
export function runHiddenAcademySplit(params: {
  teams: Team[];
  region?: string;
  splitLabel: string;
  usedIgns: Set<string>;
  leagueAvgOvr?: number;
  leagueCeilingOvr?: number;
}): {
  teams: Team[];
  graduatedFreeAgents: Player[];
} {
  const { teams, region, splitLabel, usedIgns } = params;
  if (teams.length === 0) return { teams, graduatedFreeAgents: [] };

  // Calcula média e teto reais da liga a partir dos titulares
  const starterOvrs: number[] = [];
  let computedCeiling = 0;
  for (const t of teams) {
    const st = pickStarters(t.roster ?? []);
    if (st.length === 0) continue;
    const avg = st.reduce((s, p) => s + playerOverall(p), 0) / st.length;
    starterOvrs.push(avg);
    if (avg > computedCeiling) computedCeiling = avg;
  }
  const leagueAvgOvr =
    params.leagueAvgOvr ??
    (starterOvrs.length > 0
      ? starterOvrs.reduce((s, v) => s + v, 0) / starterOvrs.length
      : 80);
  const leagueCeilingOvr = params.leagueCeilingOvr ?? Math.max(leagueAvgOvr + 6, computedCeiling);

  // 1) Garante Academy completo em cada clube
  const prepared = teams.map((t) => ({
    team: t,
    academy: ensureTeamAcademy({
      team: t,
      region: t.region || region,
      leagueAvgOvr,
      seedKey: splitLabel,
      usedIgns,
    }),
  }));

  // 2) Simula o ranking oculto do split Academy entre os clubes da liga
  const scores = prepared.map(({ team, academy }) => {
    const avgOvr =
      academy.reduce((s, p) => s + playerOverall(p), 0) / Math.max(1, academy.length);
    const cultureLift = ((team.culture ?? 50) - 50) * 0.08;
    const noise = ((hashStr(`acad-split:${team.id}:${splitLabel}`) % 11) - 5) * 0.6;
    return { id: team.id, power: avgOvr + cultureLift + noise };
  });
  const sortedPowers = [...scores].sort((a, b) => a.power - b.power);
  const winRateByTeamId = new Map<string, number>();
  const denom = Math.max(1, sortedPowers.length - 1);
  sortedPowers.forEach((entry, idx) => {
    const pct = sortedPowers.length === 1 ? 0.55 : 0.22 + (idx / denom) * 0.58; // 0.22..0.80
    winRateByTeamId.set(entry.id, pct);
  });

  // 3) Evolui cada talento e renova graduados (22+ anos)
  const graduatedFreeAgents: Player[] = [];
  const nextTeams = prepared.map(({ team, academy }) => {
    const acadWr = winRateByTeamId.get(team.id) ?? 0.5;
    const clubCulture = team.culture ?? 50;
    const coachDevBonus = coachDevelopmentBonus(team.headCoach);
    const nextAcademy: Player[] = [];

    for (const prospect of academy) {
      const evolved = evolveAcademyProspect({
        prospect,
        splitLabel,
        academyWinRate: acadWr,
        clubCulture,
        coachDevBonus,
        leagueAvgOvr,
        leagueCeilingOvr,
      });

      if ((evolved.age ?? 18) >= 22) {
        // Graduou sem vaga no time principal -> vai para o mercado livre da liga e entra um novo 16-17a
        graduatedFreeAgents.push({
          ...evolved,
          sub: false,
          contractSplits: 0,
          teamHistory: [`Academy · ${team.name}`],
        });
        const replacement = createAcademyProspect({
          role: prospect.role,
          region: team.region || region,
          teamName: team.name,
          seedKey: `${splitLabel}:grad:${prospect.id}`,
          leagueAvgOvr,
          usedIgns,
          initialAge: 16 + (hashStr(`intake:${splitLabel}:${prospect.id}`) % 2), // 16-17a
          initialSplits: 0,
        });
        nextAcademy.push(replacement);
      } else {
        nextAcademy.push(evolved);
      }
    }

    return {
      ...team,
      academyRoster: nextAcademy,
    };
  });

  return { teams: nextTeams, graduatedFreeAgents };
}

/**
 * Promove o talento desenvolvido no Academy oculto do clube para a função `role`
 * (ex.: ao aposentar uma lenda) e repõe imediatamente a vaga na base com um novo jovem.
 */
export function promoteAcademyProspectForRole(params: {
  academyRoster?: Player[];
  role: PlayerRole;
  teamName: string;
  region?: string;
  splitLabel: string;
  leagueAvgOvr: number;
  usedIgns: Set<string>;
}): {
  promoted: Player | null;
  nextAcademy: Player[];
} {
  const { academyRoster, role, teamName, region, splitLabel, leagueAvgOvr, usedIgns } = params;
  if (!academyRoster || academyRoster.length === 0) {
    return { promoted: null, nextAcademy: [] };
  }

  const candidates = academyRoster
    .map((p, idx) => ({ p, idx }))
    .filter(({ p }) => p.role === role)
    .sort((a, b) => playerOverall(b.p) - playerOverall(a.p));

  if (candidates.length === 0) {
    return { promoted: null, nextAcademy: academyRoster };
  }

  const chosen = candidates[0];
  const basePlayer = chosen.p;
  const existingHistory = basePlayer.teamHistory ?? [];
  const acadLabel = `Academy · ${teamName}`;
  const nextHistory = existingHistory.includes(acadLabel)
    ? existingHistory
    : [...existingHistory, acadLabel];

  const promoted: Player = {
    ...basePlayer,
    sub: false,
    contractSplits: 3,
    promisedRole: "prospect",
    academyClubName: basePlayer.academyClubName ?? teamName,
    teamHistory: nextHistory,
  };

  // Repõe a vaga aberta no Academy oculto com um novo talento de 16-17 anos
  const freshIntake = createAcademyProspect({
    role,
    region,
    teamName,
    seedKey: `${splitLabel}:promo:${basePlayer.id}`,
    leagueAvgOvr,
    usedIgns,
    initialAge: 16 + (hashStr(`refill:${splitLabel}:${basePlayer.id}`) % 2),
    initialSplits: 0,
  });

  const nextAcademy = academyRoster.map((p, i) => (i === chosen.idx ? freshIntake : p));
  return { promoted, nextAcademy };
}
