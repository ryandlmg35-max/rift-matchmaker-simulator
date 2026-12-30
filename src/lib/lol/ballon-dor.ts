import type {
  BallonDorEdition,
  BallonDorLeagueNominee,
  BallonDorPlayerNominee,
  BallonDorTeamNominee,
  CareerLedger,
  Championship,
  Match,
  Phase,
  Player,
  PlayerRole,
  Team,
} from "./types";
import {
  classifyLoLIntlTournament,
  extractSeasonYear,
  isNationalOrWorldCup,
  playerGoatKey,
} from "./goats";
import { computeGoldenRoads } from "./golden-road";
import {
  canonicalTournamentName,
  inferTeamRegion,
  normalizeRegion,
} from "./international";
import { getOfficialLogo, OFFICIAL_REGION_LOGOS } from "./official-logos";
import { ensureRoster, hashStr, pickStarters, playerOverall } from "./players";
import { seriesFinalists } from "./promotion";

export interface BallonDorWorldRankEntry {
  rank: number;
  ign: string;
  real?: string;
  role: PlayerRole;
  country?: string;
  latestTeamName: string;
  latestTeamTag?: string;
  latestTeamLogo?: string;
  latestRegion?: string;
  peakOverall: number;
  trophies: number;
  secondPlaces: number;
  thirdPlaces: number;
  topFiveFinishes: number;
  yearsWon: string[];
  podiumYears: string[];
  rankingScore: number;
}

const ALL_ROLES: readonly PlayerRole[] = [
  "top",
  "jungle",
  "mid",
  "adc",
  "support",
];

const ROLE_LABELS_PT: Record<PlayerRole, string> = {
  top: "Topo",
  jungle: "Caçador",
  mid: "Meio",
  adc: "Atirador",
  support: "Suporte",
};

const LEAGUE_DISPLAY_NAMES: Record<string, string> = {
  LCK: "LCK",
  LPL: "LPL",
  LEC: "LEC",
  LCS: "LCS",
  CBLOL: "CBLOL",
  LCP: "LCP",
};

const GALA_HOSTS: ReadonlyArray<{ hostCity: string; hostCountry: string }> = [
  { hostCity: "Paris", hostCountry: "FR" },
  { hostCity: "Seul", hostCountry: "KR" },
  { hostCity: "Londres", hostCountry: "GB" },
  { hostCity: "São Paulo", hostCountry: "BR" },
  { hostCity: "Tóquio", hostCountry: "JP" },
  { hostCity: "Xangai", hostCountry: "CN" },
  { hostCity: "Nova York", hostCountry: "US" },
  { hostCity: "Berlim", hostCountry: "DE" },
  { hostCity: "Madri", hostCountry: "ES" },
  { hostCity: "Toronto", hostCountry: "CA" },
];

type AwardTournamentTier =
  | "worlds"
  | "msi"
  | "intercontinental"
  | "minor_intl"
  | "domestic";

function normKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ");
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function extractYearStrict(
  ...texts: Array<string | undefined | null>
): string | null {
  for (const t of texts) {
    if (!t) continue;
    const m = t.match(/\b(20\d{2})\b/);
    if (m) return m[1];
  }
  return null;
}

function extractSplitToken(label?: string): string {
  if (!label) return "";
  const lower = label.toLowerCase();
  const splitNum = lower.match(/\b(?:split|etapa|stage|fase)\s*(\d+)\b/);
  if (splitNum) return `split-${splitNum[1]}`;
  if (/\b(?:winter|inverno)\b/.test(lower)) return "winter";
  if (/\b(?:spring|primavera)\b/.test(lower)) return "spring";
  if (/\b(?:summer|ver[aã]o)\b/.test(lower)) return "summer";
  if (/\b(?:autumn|fall|outono)\b/.test(lower)) return "autumn";
  if (/\b(?:kickoff|abertura|apertura|opening)\b/.test(lower)) return "opening";
  if (/\b(?:clausura|closing|fechamento)\b/.test(lower)) return "closing";
  return "";
}

function cleanRegion(raw?: string): string {
  const reg = normalizeRegion(raw, "lol");
  if (
    !reg ||
    reg === "INT" ||
    reg === "OUTROS" ||
    reg === "INTERNACIONAL" ||
    reg === "INTERNATIONAL" ||
    reg === "GLOBAL" ||
    reg === "WORLD"
  ) {
    return "";
  }
  return reg;
}

function classifyTournamentForAwards(
  name?: string,
  champ?: Championship,
): AwardTournamentTier | null {
  if (!name || isNationalOrWorldCup(name)) return null;
  const n = name.trim().toLowerCase();
  const intlTier = classifyLoLIntlTournament(name);
  if (intlTier === "worlds") return "worlds";
  if (intlTier === "msi") return "msi";
  if (/intercontinental/i.test(n) && !/supercopa/i.test(n)) {
    return "intercontinental";
  }
  if (intlTier === "minor") return "minor_intl";
  if (
    champ &&
    (champ.isInternational ||
      (champ.internationalLevel && champ.internationalLevel !== "none"))
  ) {
    return "minor_intl";
  }
  return "domestic";
}

function isDecidedMatch(m: Match): boolean {
  return Boolean(m.winnerId && !m.bye && m.teamAId && m.teamBId);
}

function findGrandFinalMatch(phases: Phase[]): Match | undefined {
  const finalPhase = [...phases]
    .reverse()
    .find(
      (p) =>
        p.kind === "bracket" && !p.internationalPlayIn && p.matches.length > 0,
    );
  if (!finalPhase) return undefined;
  const priority = (m: Match) =>
    m.bracketSide === "reset"
      ? 4
      : m.bracketSide === "grand"
        ? 3
        : !m.nextMatchId
          ? 2
          : 0;
  return [...finalPhase.matches]
    .filter(isDecidedMatch)
    .sort((a, b) => priority(b) - priority(a) || (b.round ?? 0) - (a.round ?? 0))[0];
}

/**
 * Determina de forma determinística a cidade-sede da Cerimônia de Gala da Bola de Ouro.
 */
export function resolveBallonDorHost(year: string): {
  hostCity: string;
  hostCountry: string;
} {
  const parsed = year.match(/\b(\d{4})\b/);
  const idx = parsed
    ? (((Number(parsed[1]) - 2026) % GALA_HOSTS.length) + GALA_HOSTS.length) %
      GALA_HOSTS.length
    : hashStr(`ballon-dor:host:${year}`) % GALA_HOSTS.length;
  return { ...GALA_HOSTS[idx] };
}

/**
 * Retorna true apenas para o campeonato de encerramento oficial da temporada de clubes no LoL:
 * Copa Intercontinental (ordem da temporada: First Stand → MSI → Demacia Cup → Worlds → Major → Copa Intercontinental).
 * Exclui Worlds, Major, Demacia Cup, MSI, First Stand, Supercopa Intercontinental, Copa do Mundo de Seleções e CS2.
 */
export function isYearEndFinalChampionship(championship: Championship): boolean {
  if ((championship.game ?? "lol") !== "lol") return false;
  if (isNationalOrWorldCup(championship.name)) return false;
  const n = championship.name.trim().toLowerCase();
  if (/intercontinental/i.test(n) && !/supercopa/i.test(n)) return true;
  return false;
}

/**
 * Detecta o ano civil mais recente com dados concluídos relevantes de LoL
 * (partidas decididas, históricos de splits, edições internacionais ou títulos de carreira).
 */
export function detectLatestCompletedYear(
  championships: Championship[],
  career: CareerLedger,
): string | null {
  let maxYear = -1;
  let hasData = false;

  const noteYear = (y: string | null) => {
    if (!y) return;
    const n = Number(y);
    if (Number.isFinite(n) && n > maxYear) maxYear = n;
  };

  for (const t of career.titles ?? []) {
    if ((t.game ?? "lol") !== "lol") continue;
    if (isNationalOrWorldCup(t.champName) || isNationalOrWorldCup(t.teamName)) {
      continue;
    }
    hasData = true;
    noteYear(extractYearStrict(t.label, t.champName, t.at));
  }

  for (const ed of career.intlHistory?.lol ?? []) {
    if (isNationalOrWorldCup(ed.champName)) continue;
    if (Object.keys(ed.regionScores ?? {}).length === 0) continue;
    hasData = true;
    noteYear(extractYearStrict(ed.season, ed.champName, ed.at));
  }

  for (const c of championships) {
    if ((c.game ?? "lol") !== "lol") continue;
    if (isNationalOrWorldCup(c.name)) continue;

    for (const h of c.history ?? []) {
      if (isNationalOrWorldCup(h.teamName)) continue;
      hasData = true;
      noteYear(extractYearStrict(h.splitLabel, c.season, c.name, h.savedAt));
    }

    const hasDecidedMatch = c.phases.some((ph) =>
      ph.matches.some(isDecidedMatch),
    );
    if (hasDecidedMatch) {
      hasData = true;
      noteYear(extractYearStrict(c.season, c.name));
    }
  }

  if (maxYear > 0) return String(maxYear);
  if (hasData) return extractSeasonYear(undefined, undefined, undefined);
  return null;
}

/**
 * Converte uma lista ordenada de scores (decrescente) em percentuais inteiros
 * de votos do painel de jurados somando exatamente 100.
 */
function computeVoteShares(scores: number[]): number[] {
  const n = scores.length;
  if (n === 0) return [];
  if (n === 1) return [100];

  const maxS = scores[0];
  const minS = scores[n - 1];
  const spread = Math.max(0, maxS - minS);

  // Temperatura adaptativa: disputas apertadas geram votação equilibrada;
  // campanhas dominantes geram vitórias amplas.
  const temp = spread > 0 ? Math.max(14, spread * 0.48) : 1;

  const weights = scores.map((s, idx) => {
    if (spread === 0) {
      // Leve diferenciação determinística em empate exato mantendo ordem do ranking
      return 1 + (n - 1 - idx) * 0.02;
    }
    return Math.exp((s - maxS) / temp);
  });

  const sumW = weights.reduce((a, b) => a + b, 0);
  const raw = weights.map((w) => (w / sumW) * 100);

  const floors = raw.map((r) => Math.max(1, Math.floor(r)));
  let total = floors.reduce((a, b) => a + b, 0);

  if (total < 100) {
    const order = raw
      .map((r, idx) => ({ idx, rem: r - Math.floor(r) }))
      .sort((a, b) => b.rem - a.rem || a.idx - b.idx);
    let i = 0;
    while (total < 100) {
      floors[order[i % n].idx] += 1;
      total += 1;
      i += 1;
    }
  } else if (total > 100) {
    for (let idx = n - 1; idx >= 0 && total > 100; idx--) {
      while (floors[idx] > 1 && total > 100) {
        floors[idx] -= 1;
        total -= 1;
      }
    }
  }

  // Garante monotonicidade (vencedor >= 2º >= 3º ...) preservando soma exata de 100
  for (let i = 0; i < n - 1; i++) {
    for (let j = i + 1; j < n; j++) {
      if (floors[j] > floors[i]) {
        const tmp = floors[i];
        floors[i] = floors[j];
        floors[j] = tmp;
      }
    }
  }

  return floors;
}

interface TeamCatalogEntry {
  teamName: string;
  teamTag: string;
  teamLogo?: string;
  region: string;
  starters: Player[];
  fromTargetYear: boolean;
}

interface TeamYearAcc {
  key: string;
  teamName: string;
  teamTag?: string;
  teamLogo?: string;
  region: string;
  starters: Player[];
  worldsTitles: number;
  msiTitles: number;
  intercontinentalTitles: number;
  minorIntlTitles: number;
  domesticTitles: number;
  worldsFinals: number;
  msiFinals: number;
  intercontinentalFinals: number;
  minorIntlFinals: number;
  domesticFinals: number;
  wins: number;
  losses: number;
  intlWins: number;
  intlLosses: number;
  goldenRoad: boolean;
  creditedTitles: Set<string>;
  creditedFinals: Set<string>;
}

interface PlayerYearAcc {
  key: string;
  ign: string;
  real?: string;
  role: PlayerRole;
  country?: string;
  age?: number;
  teamName: string;
  teamTag?: string;
  teamLogo?: string;
  region: string;
  teamPriority: number;
  overall: number;
  worldsTitles: number;
  msiTitles: number;
  intercontinentalTitles: number;
  minorIntlTitles: number;
  domesticTitles: number;
  worldsFinals: number;
  msiFinals: number;
  intercontinentalFinals: number;
  minorIntlFinals: number;
  domesticFinals: number;
  mvps: number;
  intlMvps: number;
  playoffMvps: number;
  intlPlayoffMvps: number;
  finalMvps: number;
  wins: number;
  losses: number;
  intlWins: number;
  intlLosses: number;
  goldenRoad: boolean;
  creditedTitles: Set<string>;
  creditedFinals: Set<string>;
}

interface LeagueYearAcc {
  region: string;
  leagueName: string;
  logo?: string;
  worldsTitles: number;
  msiTitles: number;
  intercontinentalTitles: number;
  minorIntlTitles: number;
  intlFinals: number;
  intlWins: number;
  intlLosses: number;
  activeTeamKeys: Set<string>;
  creditedTitles: Set<string>;
  creditedFinals: Set<string>;
}

function buildLeagueHighlight(
  acc: LeagueYearAcc,
  year: string,
  topTeamName?: string,
): string {
  const intlTitles =
    acc.worldsTitles +
    acc.msiTitles +
    acc.intercontinentalTitles +
    acc.minorIntlTitles;
  const intlGames = acc.intlWins + acc.intlLosses;
  const wrPct =
    intlGames > 0 ? Math.round((acc.intlWins / intlGames) * 100) : 0;
  const lead = topTeamName ? ` liderada por ${topTeamName}` : "";

  if (acc.worldsTitles > 0 && acc.msiTitles > 0) {
    return `Hegemonia absoluta em ${year}: varreu Worlds e MSI com ${wrPct}% de aproveitamento internacional${lead}.`;
  }
  if (acc.worldsTitles > 0) {
    return `Campeã mundial em ${year}, empilhando ${intlTitles} troféu(s) internacional(is) e ${wrPct}% de vitórias fora de casa${lead}.`;
  }
  if (acc.msiTitles > 0) {
    return `Ergueu o MSI em ${year} e somou ${acc.intlFinals} presença(s) em finais internacionais (${wrPct}% WR)${lead}.`;
  }
  if (acc.intercontinentalTitles > 0) {
    return `Conquistou a Copa Intercontinental em ${year} com ${wrPct}% de aproveitamento no palco global${lead}.`;
  }
  if (intlTitles > 0) {
    return `Faturou ${intlTitles} título(s) internacional(is) em ${year} com ${wrPct}% de aproveitamento${lead}.`;
  }
  if (acc.intlFinals > 0) {
    return `Campanha de alto nível em ${year}: chegou a ${acc.intlFinals} final(is) internacional(is) (${wrPct}% WR)${lead}.`;
  }
  if (intlGames > 0) {
    return `Disputou o circuito internacional de ${year} com ${acc.intlWins}V–${acc.intlLosses}D (${wrPct}% WR)${lead}.`;
  }
  return `Circuito sólido em ${year} com ${acc.activeTeamKeys.size} clube(s) em atividade${lead}.`;
}

function buildTeamHighlight(acc: TeamYearAcc, year: string): string {
  const total = acc.wins + acc.losses;
  const wrPct = total > 0 ? Math.round((acc.wins / total) * 100) : 0;
  const recordStr = total > 0 ? `${acc.wins}V–${acc.losses}D (${wrPct}% WR)` : "campanha decisiva";

  if (acc.goldenRoad) {
    return `Temporada imortal em ${year}: completou a Golden Road (Splits locais, MSI e Worlds) com ${recordStr}.`;
  }
  const parts: string[] = [];
  if (acc.worldsTitles > 0) parts.push("Campeã do Worlds");
  if (acc.msiTitles > 0) parts.push("Campeã do MSI");
  if (acc.intercontinentalTitles > 0) parts.push("Campeã da Copa Intercontinental");
  if (acc.minorIntlTitles > 0) {
    parts.push(`${acc.minorIntlTitles} título(s) internacional(is)`);
  }
  if (acc.domesticTitles > 0) {
    parts.push(
      acc.domesticTitles === 1
        ? "1 título regional"
        : `${acc.domesticTitles} títulos regionais`,
    );
  }
  if (parts.length > 0) {
    return `${parts.join(" · ")} em ${year}, encerrando o ano com ${recordStr}.`;
  }
  if (acc.worldsFinals > 0 || acc.msiFinals > 0) {
    return `Finalista de torneio major em ${year}, sustentando ${recordStr} contra a elite mundial.`;
  }
  return `Campanha consistente em ${year} com retrospecto de ${recordStr}.`;
}

function buildPlayerHighlight(
  p: PlayerYearAcc,
  year: string,
  isGlobalAward: boolean,
): string {
  const roleLabel = ROLE_LABELS_PT[p.role];
  const total = p.wins + p.losses;
  const wrPct = total > 0 ? Math.round((p.wins / total) * 100) : 0;
  const pieces: string[] = [];

  if (p.goldenRoad) {
    pieces.push(`protagonista da Golden Road de ${year} pela ${p.teamName}`);
  } else {
    const trophies: string[] = [];
    if (p.worldsTitles > 0) trophies.push("Worlds");
    if (p.msiTitles > 0) trophies.push("MSI");
    if (p.intercontinentalTitles > 0) trophies.push("Copa Intercontinental");
    if (p.minorIntlTitles > 0) trophies.push(`${p.minorIntlTitles} Intl`);
    if (p.domesticTitles > 0) {
      trophies.push(
        p.domesticTitles === 1 ? "1 liga local" : `${p.domesticTitles} splits locais`,
      );
    }
    if (trophies.length > 0) {
      pieces.push(`campeão de ${trophies.join(" + ")} pela ${p.teamName}`);
    } else {
      pieces.push(`referência da ${p.teamName} como ${roleLabel}`);
    }
  }

  if (p.intlMvps > 0) {
    pieces.push(
      `${p.mvps} MVP(s) no ano (${p.intlMvps} internacional${p.intlMvps > 1 ? "is" : ""})`,
    );
  } else if (p.mvps > 0) {
    pieces.push(`${p.mvps} prêmio(s) de MVP na temporada`);
  }

  if (total > 0) {
    pieces.push(`${p.wins}V–${p.losses}D (${wrPct}% WR)`);
  }

  const prefix = isGlobalAward
    ? `${roleLabel} de OVR ${Math.round(p.overall)}:`
    : `OVR ${Math.round(p.overall)} no ${roleLabel}:`;
  return `${prefix} ${pieces.join(" · ")}.`;
}

function buildRoleWinnerSpeech(
  p: PlayerYearAcc,
  year: string,
  hostCity: string,
): string {
  const roleLabel = ROLE_LABELS_PT[p.role];
  const seed = hashStr(`role-speech:${year}:${p.key}:${p.role}`);
  const milestone = p.goldenRoad
    ? "coroar uma Golden Road inesquecível"
    : p.worldsTitles > 0
      ? "erguer o troféu do Worlds"
      : p.msiTitles > 0
        ? "conquistar o MSI"
        : p.domesticTitles > 0
          ? "levantar troféus pela nossa torcida"
          : "competir no mais alto nível durante todo o ano";

  const templates = [
    `"Receber o prêmio de Melhor ${roleLabel} do Mundo aqui em ${hostCity} é o ápice de tudo que construímos em ${year}. Obrigado à ${p.teamName} e aos meus companheiros por confiarem em mim para ${milestone}."`,
    `"Ser eleito o Melhor ${roleLabel} de ${year} pela ${p.teamName} significa o mundo para mim. Cada treino, cada série decisiva e a chance de ${milestone} tornaram esta noite em ${hostCity} eterna."`,
    `"Dedico este troféu de Melhor ${roleLabel} de ${year} a todo o elenco e comissão da ${p.teamName}. Sem a confiança do grupo para ${milestone}, eu nunca estaria neste palco em ${hostCity}."`,
  ];
  return templates[seed % templates.length];
}

function ordinalBallonLabel(count: number): string {
  if (count <= 1) return "primeira Bola de Ouro";
  if (count === 2) return "segunda Bola de Ouro";
  if (count === 3) return "terceira Bola de Ouro";
  return `${count}ª Bola de Ouro`;
}

function buildWorldBestSpeech(
  p: PlayerYearAcc,
  year: string,
  hostCity: string,
  previousBallonWins: number,
): string {
  const totalBallons = previousBallonWins + 1;
  const seed = hashStr(
    `world-speech:${year}:${p.key}:${p.teamName}:${totalBallons}`,
  );
  const roleLabel = ROLE_LABELS_PT[p.role];

  const feat = p.goldenRoad
    ? `completar a Golden Road de ${year} com a ${p.teamName}`
    : p.worldsTitles > 0
      ? `conquistar o Worlds de ${year} vestindo a camisa da ${p.teamName}`
      : p.msiTitles > 0
        ? `vencer o MSI de ${year} com a ${p.teamName}`
        : p.intercontinentalTitles > 0
          ? `erguer a Copa Intercontinental de ${year} pela ${p.teamName}`
          : `liderar a ${p.teamName} em uma temporada inesquecível em ${year}`;

  const mvpClause =
    p.intlMvps > 0
      ? ` Cada MVP internacional veio do sacrifício coletivo do nosso time.`
      : p.mvps > 0
        ? ` Cada MVP que conquistei pertence igualmente aos quatro companheiros ao meu lado.`
        : "";

  if (totalBallons >= 2) {
    const streakLabel =
      totalBallons === 2
        ? "bicampeão da Bola de Ouro"
        : totalBallons === 3
          ? "tricampeão da Bola de Ouro"
          : `dono de ${totalBallons} Bolas de Ouro`;
    const templates = [
      `"Estar de volta a este palco em ${hostCity} como ${streakLabel} parece um sonho. Poder ${feat} e erguer minha ${ordinalBallonLabel(totalBallons)} prova que nossa fome de vitória nunca acabou.${mvpClause} Obrigado, ${p.teamName}!"`,
      `"Nunca imaginei ouvir meu nome anunciado mais uma vez para a ${ordinalBallonLabel(totalBallons)}. Em ${year}, ${feat} como ${roleLabel} foi o maior desafio da minha carreira.${mvpClause} Esta noite em ${hostCity} é da ${p.teamName} e da nossa torcida!"`,
    ];
    return templates[seed % templates.length];
  }

  const templates = [
    `"Segurar minha primeira Bola de Ouro aqui em ${hostCity} é um momento que vou carregar para sempre. Em ${year}, conseguimos ${feat}, e este troféu representa cada hora de trabalho da ${p.teamName}.${mvpClause} Obrigado a todos que acreditaram!"`,
    `"De ${roleLabel} a Melhor Jogador do Mundo em ${year}: nada disso seria possível sem a ${p.teamName}. Poder ${feat} e celebrar em ${hostCity} a minha primeira Bola de Ouro é a realização de uma vida inteira.${mvpClause}"`,
    `"Esta noite em ${hostCity} entra para a história da minha carreira. Vencer minha primeira Bola de Ouro depois de ${feat} mostra que qualquer região e qualquer posição pode chegar ao topo do mundo.${mvpClause} Obrigado, ${p.teamName}!"`,
  ];
  return templates[seed % templates.length];
}

/**
 * Calcula a edição completa da Cerimônia Bola de Ouro de League of Legends
 * para um determinado ano civil, 100% determinística e 100% meritocrática.
 */
export function computeBallonDorEdition(params: {
  year: string;
  championships: Championship[];
  career: CareerLedger;
  existingHistory?: BallonDorEdition[];
}): BallonDorEdition | null {
  const { year, championships, career, existingHistory = [] } = params;
  const cleanYear = extractYearStrict(year) ?? year.trim();
  if (!cleanYear) return null;

  // Isolamento estrito: apenas League of Legends de clubes (sem CS2 e sem Copa do Mundo de Seleções)
  const lolChamps = championships.filter(
    (c) => (c.game ?? "lol") === "lol" && !isNationalOrWorldCup(c.name),
  );

  const latestDetectedYear = detectLatestCompletedYear(lolChamps, career);

  const resolveTeamRegion = (team: Team, champ?: Championship): string => {
    const fromTeam = cleanRegion(team.region);
    if (fromTeam) return fromTeam;
    if (champ) {
      const tier = classifyTournamentForAwards(champ.name, champ);
      if (tier === "domestic") {
        const fromChamp = cleanRegion(champ.region || champ.name);
        if (fromChamp) return fromChamp;
      }
    }
    const careerRow = career.lol?.[normKey(team.name)];
    const fromCareer = cleanRegion(careerRow?.region);
    if (fromCareer) return fromCareer;
    return cleanRegion(inferTeamRegion(team.name));
  };

  // 1. Catálogo global de clubes & elencos + metadados de ligas domésticas
  const teamCatalog = new Map<string, TeamCatalogEntry>();
  const leagueMeta = new Map<string, { leagueName: string; logo?: string }>();

  for (const c of lolChamps) {
    const tier = classifyTournamentForAwards(c.name, c);
    if (!tier) continue;
    const explicitYear = extractYearStrict(c.season, c.name);
    const isTargetYearChamp =
      explicitYear === cleanYear ||
      (!explicitYear &&
        (cleanYear === latestDetectedYear || latestDetectedYear === null));

    if (tier === "domestic") {
      const reg = cleanRegion(c.region || c.name);
      if (reg && !leagueMeta.has(reg)) {
        leagueMeta.set(reg, {
          leagueName: LEAGUE_DISPLAY_NAMES[reg] ?? canonicalTournamentName(c.name),
          logo: OFFICIAL_REGION_LOGOS[reg] ?? c.logo,
        });
      }
    }

    const allTeams = [...c.teams, ...(c.formerTeams ?? [])];
    for (const t of allTeams) {
      if (!t.name || isNationalOrWorldCup(t.name)) continue;
      const key = normKey(t.name);
      const roster = ensureRoster(t) ?? t.roster ?? [];
      const starters = pickStarters(roster);
      const reg = resolveTeamRegion(t, c);
      const logo =
        t.logo || career.lol?.[key]?.logo || getOfficialLogo(t.name, t.tag);
      const prev = teamCatalog.get(key);
      if (
        !prev ||
        (isTargetYearChamp && !prev.fromTargetYear) ||
        (starters.length > prev.starters.length &&
          (!prev.fromTargetYear || isTargetYearChamp))
      ) {
        teamCatalog.set(key, {
          teamName: t.name,
          teamTag: t.tag,
          teamLogo: logo ?? prev?.teamLogo,
          region: reg || prev?.region || "",
          starters: starters.length > 0 ? starters : prev?.starters ?? [],
          fromTargetYear: Boolean(isTargetYearChamp || prev?.fromTargetYear),
        });
      } else {
        if (!prev.teamLogo && logo) prev.teamLogo = logo;
        if (!prev.region && reg) prev.region = reg;
        if (!prev.teamTag && t.tag) prev.teamTag = t.tag;
      }
    }
  }

  // 2. Golden Road no ano-alvo
  const goldenRoadSummary = computeGoldenRoads(lolChamps, "lol");
  const goldenRoadTeamKeys = new Set<string>();
  for (const rec of goldenRoadSummary.completed) {
    if (String(rec.year) === cleanYear) {
      goldenRoadTeamKeys.add(normKey(rec.teamName));
    }
  }

  // 3. Acumuladores do ano
  const teamAccMap = new Map<string, TeamYearAcc>();
  const playerAccMap = new Map<string, PlayerYearAcc>();
  const leagueAccMap = new Map<string, LeagueYearAcc>();

  const ensureLeague = (rawReg?: string): LeagueYearAcc | null => {
    const reg = cleanRegion(rawReg);
    if (!reg) return null;
    let cur = leagueAccMap.get(reg);
    if (!cur) {
      const meta = leagueMeta.get(reg);
      cur = {
        region: reg,
        leagueName: meta?.leagueName ?? LEAGUE_DISPLAY_NAMES[reg] ?? reg,
        logo: meta?.logo ?? OFFICIAL_REGION_LOGOS[reg],
        worldsTitles: 0,
        msiTitles: 0,
        intercontinentalTitles: 0,
        minorIntlTitles: 0,
        intlFinals: 0,
        intlWins: 0,
        intlLosses: 0,
        activeTeamKeys: new Set<string>(),
        creditedTitles: new Set<string>(),
        creditedFinals: new Set<string>(),
      };
      leagueAccMap.set(reg, cur);
    }
    return cur;
  };

  const ensureTeam = (
    name: string,
    tag?: string,
    logo?: string,
    region?: string,
    starters?: Player[],
  ): TeamYearAcc => {
    const key = normKey(name);
    const cat = teamCatalog.get(key);
    const resolvedReg =
      cleanRegion(region) ||
      cat?.region ||
      cleanRegion(career.lol?.[key]?.region) ||
      cleanRegion(inferTeamRegion(name));
    const resolvedLogo =
      logo ||
      cat?.teamLogo ||
      career.lol?.[key]?.logo ||
      getOfficialLogo(name, tag);
    const resolvedStarters =
      starters && starters.length > 0 ? starters : cat?.starters ?? [];

    let cur = teamAccMap.get(key);
    if (!cur) {
      cur = {
        key,
        teamName: cat?.teamName ?? name,
        teamTag: tag ?? cat?.teamTag ?? career.lol?.[key]?.tag,
        teamLogo: resolvedLogo,
        region: resolvedReg,
        starters: resolvedStarters,
        worldsTitles: 0,
        msiTitles: 0,
        intercontinentalTitles: 0,
        minorIntlTitles: 0,
        domesticTitles: 0,
        worldsFinals: 0,
        msiFinals: 0,
        intercontinentalFinals: 0,
        minorIntlFinals: 0,
        domesticFinals: 0,
        wins: 0,
        losses: 0,
        intlWins: 0,
        intlLosses: 0,
        goldenRoad: goldenRoadTeamKeys.has(key),
        creditedTitles: new Set<string>(),
        creditedFinals: new Set<string>(),
      };
      teamAccMap.set(key, cur);
    } else {
      if (!cur.teamTag && tag) cur.teamTag = tag;
      if (!cur.teamLogo && resolvedLogo) cur.teamLogo = resolvedLogo;
      if (!cur.region && resolvedReg) cur.region = resolvedReg;
      if (starters && starters.length >= cur.starters.length && starters.length > 0) {
        cur.starters = starters;
      }
    }

    if (cur.region) {
      const lg = ensureLeague(cur.region);
      lg?.activeTeamKeys.add(cur.key);
    }

    return cur;
  };

  const ensurePlayer = (
    p: {
      ign: string;
      real?: string;
      role: PlayerRole;
      country?: string;
      age?: number;
      overall: number;
    },
    team: {
      teamName: string;
      teamTag?: string;
      teamLogo?: string;
      region?: string;
    },
    teamPriority = 1,
  ): PlayerYearAcc => {
    const key = playerGoatKey(p.ign);
    const intlFallback = career.intlPlayers?.[key];
    let cur = playerAccMap.get(key);
    if (!cur) {
      cur = {
        key,
        ign: p.ign,
        real: p.real ?? intlFallback?.real,
        role: p.role,
        country: p.country ?? intlFallback?.country,
        age: p.age,
        teamName: team.teamName,
        teamTag: team.teamTag,
        teamLogo:
          team.teamLogo ?? getOfficialLogo(team.teamName, team.teamTag),
        region: cleanRegion(team.region),
        teamPriority,
        overall: p.overall,
        worldsTitles: 0,
        msiTitles: 0,
        intercontinentalTitles: 0,
        minorIntlTitles: 0,
        domesticTitles: 0,
        worldsFinals: 0,
        msiFinals: 0,
        intercontinentalFinals: 0,
        minorIntlFinals: 0,
        domesticFinals: 0,
        mvps: 0,
        intlMvps: 0,
        playoffMvps: 0,
        intlPlayoffMvps: 0,
        finalMvps: 0,
        wins: 0,
        losses: 0,
        intlWins: 0,
        intlLosses: 0,
        goldenRoad: false,
        creditedTitles: new Set<string>(),
        creditedFinals: new Set<string>(),
      };
      playerAccMap.set(key, cur);
    } else {
      if (!cur.real && p.real) cur.real = p.real;
      if (!cur.country && p.country) cur.country = p.country;
      if (cur.age == null && p.age != null) cur.age = p.age;
      if (p.overall > cur.overall) cur.overall = p.overall;
      if (teamPriority >= cur.teamPriority && team.teamName) {
        cur.teamName = team.teamName;
        if (team.teamTag) cur.teamTag = team.teamTag;
        if (team.teamLogo) cur.teamLogo = team.teamLogo;
        const reg = cleanRegion(team.region);
        if (reg) cur.region = reg;
        cur.teamPriority = teamPriority;
      }
    }
    return cur;
  };

  const titleDedupKey = (
    tier: AwardTournamentTier,
    champName: string,
    splitLabel?: string,
  ): string => {
    const canon = normKey(canonicalTournamentName(champName));
    if (tier === "worlds" || tier === "msi" || tier === "intercontinental") {
      return `${tier}:${canon}:${cleanYear}`;
    }
    const splitTok = extractSplitToken(splitLabel);
    return `${tier}:${canon}:${cleanYear}:${splitTok}`;
  };

  const tierPriority = (tier: AwardTournamentTier): number => {
    if (tier === "worlds") return 5;
    if (tier === "msi") return 4;
    if (tier === "intercontinental") return 3;
    if (tier === "minor_intl") return 2;
    return 1;
  };

  const creditTitle = (
    teamAcc: TeamYearAcc,
    tier: AwardTournamentTier,
    champName: string,
    splitLabel?: string,
    rosterOverride?: Player[],
  ) => {
    const dKey = titleDedupKey(tier, champName, splitLabel);
    if (!teamAcc.creditedTitles.has(dKey)) {
      teamAcc.creditedTitles.add(dKey);
      if (tier === "worlds") teamAcc.worldsTitles += 1;
      else if (tier === "msi") teamAcc.msiTitles += 1;
      else if (tier === "intercontinental") teamAcc.intercontinentalTitles += 1;
      else if (tier === "minor_intl") teamAcc.minorIntlTitles += 1;
      else teamAcc.domesticTitles += 1;
    }

    if (tier !== "domestic" && teamAcc.region) {
      const lg = ensureLeague(teamAcc.region);
      if (lg) {
        const lgTitleKey = `${dKey}:${teamAcc.key}`;
        if (!lg.creditedTitles.has(lgTitleKey)) {
          lg.creditedTitles.add(lgTitleKey);
          if (tier === "worlds") lg.worldsTitles += 1;
          else if (tier === "msi") lg.msiTitles += 1;
          else if (tier === "intercontinental") lg.intercontinentalTitles += 1;
          else lg.minorIntlTitles += 1;
        }
        const lgFinalKey = `final:${dKey}:${teamAcc.key}`;
        if (!lg.creditedFinals.has(lgFinalKey)) {
          lg.creditedFinals.add(lgFinalKey);
          lg.intlFinals += 1;
        }
      }
    }

    const starters =
      rosterOverride && rosterOverride.length > 0
        ? rosterOverride
        : teamAcc.starters;
    const prio = tierPriority(tier);
    for (const p of starters) {
      const pAcc = ensurePlayer(
        {
          ign: p.ign,
          real: p.real,
          role: p.role,
          country: p.country,
          age: p.age,
          overall: playerOverall(p),
        },
        teamAcc,
        prio,
      );
      if (!pAcc.creditedTitles.has(dKey)) {
        pAcc.creditedTitles.add(dKey);
        if (tier === "worlds") pAcc.worldsTitles += 1;
        else if (tier === "msi") pAcc.msiTitles += 1;
        else if (tier === "intercontinental") pAcc.intercontinentalTitles += 1;
        else if (tier === "minor_intl") pAcc.minorIntlTitles += 1;
        else pAcc.domesticTitles += 1;
      }
    }
  };

  const creditRunnerUp = (
    teamAcc: TeamYearAcc,
    tier: AwardTournamentTier,
    champName: string,
    splitLabel?: string,
    rosterOverride?: Player[],
  ) => {
    const dKey = titleDedupKey(tier, champName, splitLabel);
    if (!teamAcc.creditedFinals.has(dKey)) {
      teamAcc.creditedFinals.add(dKey);
      if (tier === "worlds") teamAcc.worldsFinals += 1;
      else if (tier === "msi") teamAcc.msiFinals += 1;
      else if (tier === "intercontinental") teamAcc.intercontinentalFinals += 1;
      else if (tier === "minor_intl") teamAcc.minorIntlFinals += 1;
      else teamAcc.domesticFinals += 1;
    }

    if (tier !== "domestic" && teamAcc.region) {
      const lg = ensureLeague(teamAcc.region);
      if (lg) {
        const lgFinalKey = `final:${dKey}:${teamAcc.key}`;
        if (!lg.creditedFinals.has(lgFinalKey)) {
          lg.creditedFinals.add(lgFinalKey);
          lg.intlFinals += 1;
        }
      }
    }

    const starters =
      rosterOverride && rosterOverride.length > 0
        ? rosterOverride
        : teamAcc.starters;
    const prio = tierPriority(tier);
    for (const p of starters) {
      const pAcc = ensurePlayer(
        {
          ign: p.ign,
          real: p.real,
          role: p.role,
          country: p.country,
          age: p.age,
          overall: playerOverall(p),
        },
        teamAcc,
        prio,
      );
      if (!pAcc.creditedFinals.has(dKey)) {
        pAcc.creditedFinals.add(dKey);
        if (tier === "worlds") pAcc.worldsFinals += 1;
        else if (tier === "msi") pAcc.msiFinals += 1;
        else if (tier === "intercontinental") pAcc.intercontinentalFinals += 1;
        else if (tier === "minor_intl") pAcc.minorIntlFinals += 1;
        else pAcc.domesticFinals += 1;
      }
    }
  };

  // 4. Processa campeonatos de LoL (partidas do ano + histórico de campeões do ano)
  const activeIntlCanonSeen = new Set<string>();

  const processChampionshipActivePhases = (
    c: Championship,
    tier: AwardTournamentTier,
  ) => {
    const isIntl = tier !== "domestic";
    if (isIntl) {
      activeIntlCanonSeen.add(normKey(canonicalTournamentName(c.name)));
    }
    const allTeams = [...c.teams, ...(c.formerTeams ?? [])].filter(
      (t) => t.name && !isNationalOrWorldCup(t.name),
    );
    const teamById = new Map<string, Team>();
    const teamAccById = new Map<string, TeamYearAcc>();
    const startersById = new Map<string, Player[]>();

    for (const t of allTeams) {
      teamById.set(t.id, t);
      const starters = pickStarters(ensureRoster(t) ?? t.roster ?? []);
      startersById.set(t.id, starters);
      const reg = resolveTeamRegion(t, c);
      const acc = ensureTeam(t.name, t.tag, t.logo, reg, starters);
      teamAccById.set(t.id, acc);

      for (const p of starters) {
        ensurePlayer(
          {
            ign: p.ign,
            real: p.real,
            role: p.role,
            country: p.country,
            age: p.age,
            overall: playerOverall(p),
          },
          acc,
          tierPriority(tier),
        );
      }
    }

    const grandFinal = findGrandFinalMatch(c.phases);
    const grandFinalId = grandFinal?.id;

    for (const ph of c.phases) {
      const isPlayoff = ph.kind === "bracket" && !ph.internationalPlayIn;
      for (const m of ph.matches) {
        if (!isDecidedMatch(m)) continue;
        const winnerId = m.winnerId!;
        const loserId = winnerId === m.teamAId ? m.teamBId! : m.teamAId!;

        const winTeam = teamAccById.get(winnerId);
        const loseTeam = teamAccById.get(loserId);

        if (winTeam) {
          winTeam.wins += 1;
          if (isIntl) {
            winTeam.intlWins += 1;
            const lg = ensureLeague(winTeam.region);
            if (lg) lg.intlWins += 1;
          }
          for (const p of startersById.get(winnerId) ?? winTeam.starters) {
            const pAcc = ensurePlayer(
              {
                ign: p.ign,
                real: p.real,
                role: p.role,
                country: p.country,
                age: p.age,
                overall: playerOverall(p),
              },
              winTeam,
              tierPriority(tier),
            );
            pAcc.wins += 1;
            if (isIntl) pAcc.intlWins += 1;
          }
        }

        if (loseTeam) {
          loseTeam.losses += 1;
          if (isIntl) {
            loseTeam.intlLosses += 1;
            const lg = ensureLeague(loseTeam.region);
            if (lg) lg.intlLosses += 1;
          }
          for (const p of startersById.get(loserId) ?? loseTeam.starters) {
            const pAcc = ensurePlayer(
              {
                ign: p.ign,
                real: p.real,
                role: p.role,
                country: p.country,
                age: p.age,
                overall: playerOverall(p),
              },
              loseTeam,
              tierPriority(tier),
            );
            pAcc.losses += 1;
            if (isIntl) pAcc.intlLosses += 1;
          }
        }

        if (m.mvp?.playerName) {
          const mvpTeamAcc =
            teamAccById.get(m.mvp.teamId) ??
            (winnerId === m.mvp.teamId ? winTeam : loseTeam) ??
            winTeam;
          if (mvpTeamAcc) {
            const rawTeam = teamById.get(m.mvp.teamId);
            const roster = rawTeam ? ensureRoster(rawTeam) ?? rawTeam.roster ?? [] : [];
            const matchedPlayer = roster.find(
              (rp) => playerGoatKey(rp.ign) === playerGoatKey(m.mvp!.playerName),
            );
            const pAcc = ensurePlayer(
              {
                ign: matchedPlayer?.ign ?? m.mvp.playerName,
                real: matchedPlayer?.real,
                role: matchedPlayer?.role ?? m.mvp.role,
                country: matchedPlayer?.country,
                age: matchedPlayer?.age,
                overall: matchedPlayer
                  ? playerOverall(matchedPlayer)
                  : Math.max(75, m.mvp.rating * 9),
              },
              mvpTeamAcc,
              tierPriority(tier) + 1,
            );
            pAcc.mvps += 1;
            if (isIntl) pAcc.intlMvps += 1;
            if (isPlayoff) {
              pAcc.playoffMvps += 1;
              if (isIntl) pAcc.intlPlayoffMvps += 1;
            }
            if (m.id === grandFinalId) {
              pAcc.finalMvps += 1;
            }
          }
        }
      }
    }

    const finalists = seriesFinalists(c.phases);
    if (finalists) {
      const champAcc = teamAccById.get(finalists.championId);
      const runnerAcc = teamAccById.get(finalists.runnerUpId);
      if (champAcc) {
        creditTitle(
          champAcc,
          tier,
          c.name,
          c.season,
          startersById.get(finalists.championId),
        );
      }
      if (runnerAcc) {
        creditRunnerUp(
          runnerAcc,
          tier,
          c.name,
          c.season,
          startersById.get(finalists.runnerUpId),
        );
      }
    }
  };

  for (const c of lolChamps) {
    const tier = classifyTournamentForAwards(c.name, c);
    if (!tier) continue;

    // 4a. Entradas arquivadas em c.history que pertencem a cleanYear
    for (const h of c.history ?? []) {
      if (!h.teamName || isNationalOrWorldCup(h.teamName)) continue;
      const hYear = extractYearStrict(h.splitLabel, c.season, c.name, h.savedAt);
      if (hYear !== cleanYear) continue;
      const cat = teamCatalog.get(normKey(h.teamName));
      const reg =
        cat?.region ||
        (tier === "domestic" ? cleanRegion(c.region || c.name) : "") ||
        cleanRegion(inferTeamRegion(h.teamName));
      const tAcc = ensureTeam(h.teamName, h.teamTag, h.teamLogo, reg);
      creditTitle(tAcc, tier, c.name, h.splitLabel);
    }

    // 4b. Fases ativas que pertencem a cleanYear
    const explicitYear = extractYearStrict(c.season, c.name);
    const matchesYear =
      explicitYear === cleanYear ||
      (!explicitYear &&
        (cleanYear === latestDetectedYear || latestDetectedYear === null));

    if (matchesYear) {
      processChampionshipActivePhases(c, tier);
    }
  }

  // 5. Títulos permanentes de career.titles no ano-alvo
  for (const t of career.titles ?? []) {
    if ((t.game ?? "lol") !== "lol") continue;
    if (isNationalOrWorldCup(t.champName) || isNationalOrWorldCup(t.teamName)) {
      continue;
    }
    const tYear = extractYearStrict(t.label, t.champName, t.at);
    if (tYear !== cleanYear) continue;
    const tier = classifyTournamentForAwards(t.champName);
    if (!tier) continue;
    const cat = teamCatalog.get(normKey(t.teamName));
    const reg =
      cat?.region ||
      (tier === "domestic" ? cleanRegion(t.champName) : "") ||
      cleanRegion(career.lol?.[normKey(t.teamName)]?.region) ||
      cleanRegion(inferTeamRegion(t.teamName));
    const tAcc = ensureTeam(t.teamName, t.teamTag, t.teamLogo, reg);
    creditTitle(tAcc, tier, t.champName, t.label);
  }

  // 6. Edições internacionais arquivadas em career.intlHistory.lol no ano-alvo
  for (const ed of career.intlHistory?.lol ?? []) {
    if (isNationalOrWorldCup(ed.champName)) continue;
    const edYear = extractYearStrict(ed.season, ed.champName, ed.at);
    if (edYear !== cleanYear) continue;
    const canon = normKey(canonicalTournamentName(ed.champName));
    if (activeIntlCanonSeen.has(canon)) continue;

    for (const [rawReg, perf] of Object.entries(ed.regionScores ?? {})) {
      const lg = ensureLeague(rawReg);
      if (!lg) continue;
      lg.intlWins += perf.wins ?? 0;
      lg.intlLosses += perf.losses ?? 0;
      if (perf.bestStage === "runnerup") {
        const fKey = `hist-final:${canon}:${cleanYear}:${lg.region}`;
        if (!lg.creditedFinals.has(fKey)) {
          lg.creditedFinals.add(fKey);
          lg.intlFinals += 1;
        }
      }
    }
  }

  // 7. Fallback gracioso se cleanYear foi disparado manualmente na temporada atual
  // sem match exato de string de ano, mas há campeonatos LoL ativos disponíveis
  if (
    playerAccMap.size === 0 &&
    teamAccMap.size === 0 &&
    lolChamps.length > 0 &&
    (latestDetectedYear === null || cleanYear === latestDetectedYear)
  ) {
    for (const c of lolChamps) {
      const tier = classifyTournamentForAwards(c.name, c);
      if (!tier) continue;
      processChampionshipActivePhases(c, tier);
    }
  }

  // Se ainda não há clubes ou jogadores LoL avaliáveis, retorna null
  if (teamAccMap.size === 0 || playerAccMap.size === 0) {
    return null;
  }

  // 8. Confirma Golden Road em clubes e seus titulares (via computeGoldenRoads ou títulos do ano)
  for (const tAcc of teamAccMap.values()) {
    if (
      goldenRoadTeamKeys.has(tAcc.key) ||
      (tAcc.domesticTitles >= 2 && tAcc.msiTitles >= 1 && tAcc.worldsTitles >= 1)
    ) {
      tAcc.goldenRoad = true;
      for (const p of tAcc.starters) {
        const pAcc = playerAccMap.get(playerGoatKey(p.ign));
        if (pAcc && normKey(pAcc.teamName) === tAcc.key) {
          pAcc.goldenRoad = true;
        }
      }
    }
  }

  // 9. Estatísticas de OVR da Era (invariante à escala de 2026 OVR ~85 ou 2057 OVR ~260+)
  const allPlayers = Array.from(playerAccMap.values());
  const computeMeanStd = (vals: number[]) => {
    if (vals.length === 0) return { mean: 80, std: 1 };
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    const variance =
      vals.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) / vals.length;
    return { mean, std: Math.sqrt(variance) };
  };

  const globalDist = computeMeanStd(allPlayers.map((p) => p.overall));
  const roleDist = new Map<PlayerRole, { mean: number; std: number; count: number }>();
  for (const role of ALL_ROLES) {
    const vals = allPlayers
      .filter((p) => p.role === role)
      .map((p) => p.overall);
    const { mean, std } = computeMeanStd(vals);
    roleDist.set(role, { mean, std, count: vals.length });
  }

  const normalizeOvrInEra = (ovr: number, role?: PlayerRole): number => {
    const globalZ =
      globalDist.std > 0.25 ? (ovr - globalDist.mean) / globalDist.std : 0;
    const globalNorm = clamp((globalZ + 2.0) / 4.5, 0, 1);

    if (!role) return globalNorm;
    const rd = roleDist.get(role);
    if (!rd || rd.count < 2 || rd.std <= 0.25) return globalNorm;

    const roleZ = (ovr - rd.mean) / rd.std;
    const roleNorm = clamp((roleZ + 2.0) / 4.5, 0, 1);
    // Mistura 50% posição + 50% era global: garante equidade entre TOP/JG/MID/ADC/SUP
    // e preserva destaque individual quando um craque supera os próprios colegas.
    return 0.5 * roleNorm + 0.5 * globalNorm;
  };

  // 10. Pontuação de Clubes (Melhor Time do Ano)
  const scoredTeams = Array.from(teamAccMap.values()).map((acc) => {
    const totalGames = acc.wins + acc.losses;
    const winRate = totalGames > 0 ? acc.wins / totalGames : 0;
    const intlGames = acc.intlWins + acc.intlLosses;
    const intlWinRate = intlGames > 0 ? acc.intlWins / intlGames : 0;
    const localWins = Math.max(0, acc.wins - acc.intlWins);
    const localLosses = Math.max(0, acc.losses - acc.intlLosses);
    const localGames = localWins + localLosses;
    const localWinRate = localGames > 0 ? localWins / localGames : 0;

    const titlesScore =
      acc.worldsTitles * 130 +
      acc.msiTitles * 80 +
      acc.intercontinentalTitles * 60 +
      acc.minorIntlTitles * 32 +
      acc.domesticTitles * 24 +
      (acc.goldenRoad ? 75 : 0);

    const finalsScore =
      acc.worldsFinals * 35 +
      acc.msiFinals * 22 +
      acc.intercontinentalFinals * 16 +
      acc.minorIntlFinals * 8 +
      acc.domesticFinals * 6;

    const matchDominance =
      (intlGames > 0
        ? intlWinRate * 42 + Math.min(24, acc.intlWins * 2.2)
        : 0) +
      (localGames > 0
        ? localWinRate * 18 + Math.min(14, localWins * 0.8)
        : 0);

    const avgRosterOvr =
      acc.starters.length > 0
        ? acc.starters.reduce((s, p) => s + playerOverall(p), 0) /
          acc.starters.length
        : globalDist.mean;
    const rosterNormBonus = normalizeOvrInEra(avgRosterOvr) * 10;

    const score = round1(
      titlesScore + finalsScore + matchDominance + rosterNormBonus,
    );

    return { acc, score, winRatePct: Math.round(winRate * 100) };
  });

  scoredTeams.sort(
    (a, b) =>
      b.score - a.score ||
      b.acc.worldsTitles - a.acc.worldsTitles ||
      b.acc.msiTitles - a.acc.msiTitles ||
      b.acc.domesticTitles - a.acc.domesticTitles ||
      b.winRatePct - a.winRatePct ||
      a.acc.teamName.localeCompare(b.acc.teamName),
  );

  const topTeamsRaw = scoredTeams.slice(0, 4);
  const teamVotes = computeVoteShares(topTeamsRaw.map((t) => t.score));
  const teamNominees: BallonDorTeamNominee[] = topTeamsRaw.map((item, idx) => ({
    teamName: item.acc.teamName,
    teamTag: item.acc.teamTag,
    teamLogo: item.acc.teamLogo,
    region: item.acc.region || undefined,
    score: item.score,
    voteSharePct: teamVotes[idx],
    rosterIgns: item.acc.starters.map((p) => p.ign),
    stats: {
      worldsTitles: item.acc.worldsTitles,
      msiTitles: item.acc.msiTitles,
      intercontinentalTitles: item.acc.intercontinentalTitles,
      minorIntlTitles: item.acc.minorIntlTitles,
      domesticTitles: item.acc.domesticTitles,
      wins: item.acc.wins,
      losses: item.acc.losses,
      winRatePct: item.winRatePct,
      goldenRoad: item.acc.goldenRoad || undefined,
    },
    highlight: buildTeamHighlight(item.acc, cleanYear),
  }));

  // 11. Pontuação de Ligas (Melhor Liga do Ano — 100% meritocrática)
  if (leagueAccMap.size === 0) {
    // Fallback neutro se nenhum clube tiver região declarada
    const fallbackReg = "CIRCUITO";
    leagueAccMap.set(fallbackReg, {
      region: fallbackReg,
      leagueName: "Circuito Oficial LoL",
      worldsTitles: scoredTeams.reduce((s, t) => s + t.acc.worldsTitles, 0),
      msiTitles: scoredTeams.reduce((s, t) => s + t.acc.msiTitles, 0),
      intercontinentalTitles: scoredTeams.reduce(
        (s, t) => s + t.acc.intercontinentalTitles,
        0,
      ),
      minorIntlTitles: scoredTeams.reduce(
        (s, t) => s + t.acc.minorIntlTitles,
        0,
      ),
      intlFinals: 0,
      intlWins: scoredTeams.reduce((s, t) => s + t.acc.intlWins, 0),
      intlLosses: scoredTeams.reduce((s, t) => s + t.acc.intlLosses, 0),
      activeTeamKeys: new Set(scoredTeams.map((t) => t.acc.key)),
      creditedTitles: new Set(),
      creditedFinals: new Set(),
    });
  }

  const topTeamByRegion = new Map<
    string,
    { teamName: string; score: number }
  >();
  for (const st of scoredTeams) {
    if (!st.acc.region) continue;
    const prev = topTeamByRegion.get(st.acc.region);
    if (!prev || st.score > prev.score) {
      topTeamByRegion.set(st.acc.region, {
        teamName: st.acc.teamName,
        score: st.score,
      });
    }
  }

  const scoredLeagues = Array.from(leagueAccMap.values()).map((acc) => {
    const intlTitles =
      acc.worldsTitles +
      acc.msiTitles +
      acc.intercontinentalTitles +
      acc.minorIntlTitles;
    const intlGames = acc.intlWins + acc.intlLosses;
    const intlWinRate = intlGames > 0 ? acc.intlWins / intlGames : 0;
    const topClub = topTeamByRegion.get(acc.region);

    const score = round1(
      acc.worldsTitles * 120 +
        acc.msiTitles * 75 +
        acc.intercontinentalTitles * 55 +
        acc.minorIntlTitles * 30 +
        acc.intlFinals * 22 +
        (intlGames > 0
          ? intlWinRate * 45 + Math.min(20, acc.intlWins * 1.5)
          : 0) +
        (topClub ? topClub.score * 0.12 : 0) +
        Math.min(10, acc.activeTeamKeys.size * 1.0),
    );

    return {
      acc,
      score,
      intlTitles,
      intlWinRatePct: Math.round(intlWinRate * 100),
      topTeamName: topClub?.teamName,
    };
  });

  scoredLeagues.sort(
    (a, b) =>
      b.score - a.score ||
      Number(b.acc.worldsTitles > 0) - Number(a.acc.worldsTitles > 0) ||
      b.intlTitles - a.intlTitles ||
      b.acc.intlFinals - a.acc.intlFinals ||
      b.intlWinRatePct - a.intlWinRatePct ||
      b.acc.activeTeamKeys.size - a.acc.activeTeamKeys.size ||
      a.acc.region.localeCompare(b.acc.region),
  );

  const topLeaguesRaw = scoredLeagues.slice(0, 4);
  const leagueVotes = computeVoteShares(topLeaguesRaw.map((l) => l.score));
  const leagueNominees: BallonDorLeagueNominee[] = topLeaguesRaw.map(
    (item, idx) => ({
      region: item.acc.region,
      leagueName: item.acc.leagueName,
      logo: item.acc.logo,
      score: item.score,
      voteSharePct: leagueVotes[idx],
      stats: {
        intlTitles: item.intlTitles,
        worldsTitle: item.acc.worldsTitles > 0,
        msiTitle: item.acc.msiTitles > 0,
        intlFinals: item.acc.intlFinals,
        intlWinRatePct: item.intlWinRatePct,
        topTeamName: item.topTeamName,
        activeTeams: item.acc.activeTeamKeys.size,
      },
      highlight: buildLeagueHighlight(item.acc, cleanYear, item.topTeamName),
    }),
  );

  // 12. Pontuação de Jogadores (Por Posição + Bola de Ouro Global)
  const scoredPlayers = allPlayers.map((p) => {
    const titleScore =
      p.worldsTitles * 95 +
      p.msiTitles * 58 +
      p.intercontinentalTitles * 42 +
      p.minorIntlTitles * 22 +
      p.domesticTitles * 16 +
      (p.goldenRoad ? 65 : 0);

    const finalsScore =
      p.worldsFinals * 24 +
      p.msiFinals * 15 +
      p.intercontinentalFinals * 10 +
      p.minorIntlFinals * 5 +
      p.domesticFinals * 4;

    const domesticPlayoffMvps = Math.max(0, p.playoffMvps - p.intlPlayoffMvps);
    const intlGroupMvps = Math.max(0, p.intlMvps - p.intlPlayoffMvps);
    const domesticRegularMvps = Math.max(
      0,
      p.mvps - p.intlMvps - domesticPlayoffMvps,
    );

    const mvpScore =
      p.finalMvps * 28 +
      p.intlPlayoffMvps * 18 +
      intlGroupMvps * 10 +
      domesticPlayoffMvps * 9 +
      domesticRegularMvps * 4.5;

    const totalGames = p.wins + p.losses;
    const winRate = totalGames > 0 ? p.wins / totalGames : 0;
    const intlGames = p.intlWins + p.intlLosses;
    const intlWinRate = intlGames > 0 ? p.intlWins / intlGames : 0;

    const dominanceScore =
      (intlGames > 0
        ? intlWinRate * 24 + Math.min(14, p.intlWins * 1.4)
        : 0) +
      (totalGames > 0 ? winRate * 14 + Math.min(10, p.wins * 0.45) : 0);

    const ovrScore = normalizeOvrInEra(p.overall, p.role) * 28;

    const score = round1(
      titleScore + finalsScore + mvpScore + dominanceScore + ovrScore,
    );

    return { p, score };
  });

  const comparePlayers = (
    a: { p: PlayerYearAcc; score: number },
    b: { p: PlayerYearAcc; score: number },
  ) =>
    b.score - a.score ||
    b.p.worldsTitles - a.p.worldsTitles ||
    b.p.msiTitles - a.p.msiTitles ||
    b.p.intlMvps - a.p.intlMvps ||
    b.p.mvps - a.p.mvps ||
    b.p.overall - a.p.overall ||
    a.p.ign.localeCompare(b.p.ign);

  scoredPlayers.sort(comparePlayers);

  const { hostCity, hostCountry } = resolveBallonDorHost(cleanYear);

  const toPlayerNominee = (
    item: { p: PlayerYearAcc; score: number },
    voteSharePct: number,
    isGlobal: boolean,
    speech?: string,
  ): BallonDorPlayerNominee => ({
    ign: item.p.ign,
    real: item.p.real,
    role: item.p.role,
    country: item.p.country,
    age: item.p.age,
    teamName: item.p.teamName,
    teamTag: item.p.teamTag,
    teamLogo: item.p.teamLogo,
    region: item.p.region || undefined,
    overall: Math.round(item.p.overall),
    score: item.score,
    voteSharePct,
    stats: {
      worldsTitles: item.p.worldsTitles,
      msiTitles: item.p.msiTitles,
      intercontinentalTitles: item.p.intercontinentalTitles,
      minorIntlTitles: item.p.minorIntlTitles,
      domesticTitles: item.p.domesticTitles,
      mvps: item.p.mvps,
      intlMvps: item.p.intlMvps,
      playoffMvps: item.p.playoffMvps,
      wins: item.p.wins,
      losses: item.p.losses,
      goldenRoad: item.p.goldenRoad || undefined,
    },
    highlight: buildPlayerHighlight(item.p, cleanYear, isGlobal),
    ...(speech ? { speech } : {}),
  });

  // 13. Melhor por Posição (5 funções, top 3 por função)
  const bestByRole = {} as BallonDorEdition["bestByRole"];
  for (const role of ALL_ROLES) {
    const roleCandidates = scoredPlayers.filter((x) => x.p.role === role);
    const topRole = (
      roleCandidates.length > 0 ? roleCandidates : scoredPlayers
    ).slice(0, 3);
    const votes = computeVoteShares(topRole.map((x) => x.score));
    const nominees = topRole.map((item, idx) =>
      toPlayerNominee(
        item,
        votes[idx],
        false,
        idx === 0
          ? buildRoleWinnerSpeech(item.p, cleanYear, hostCity)
          : undefined,
      ),
    );
    bestByRole[role] = {
      winner: nominees[0],
      nominees,
    };
  }

  // 14. Bola de Ouro — Melhor Jogador do Mundo (Top 5 global across all 5 roles)
  const topWorld = scoredPlayers.slice(0, 5);
  const worldVotes = computeVoteShares(topWorld.map((x) => x.score));

  const worldWinnerKey = topWorld[0].p.key;
  const previousBallonWins = existingHistory.filter(
    (ed) =>
      (ed.game ?? "lol") === "lol" &&
      ed.year !== cleanYear &&
      playerGoatKey(ed.worldBestPlayer.winner.ign) === worldWinnerKey,
  ).length;

  const worldNominees = topWorld.map((item, idx) =>
    toPlayerNominee(
      item,
      worldVotes[idx],
      true,
      idx === 0
        ? buildWorldBestSpeech(
            item.p,
            cleanYear,
            hostCity,
            previousBallonWins,
          )
        : undefined,
    ),
  );

  return {
    id: `ballon-dor-lol-${cleanYear}`,
    year: cleanYear,
    game: "lol",
    hostCity,
    hostCountry,
    createdAt: `${cleanYear}-12-15T20:00:00.000Z`,
    bestLeague: {
      winner: leagueNominees[0],
      nominees: leagueNominees,
    },
    bestTeam: {
      winner: teamNominees[0],
      nominees: teamNominees,
    },
    bestByRole,
    worldBestPlayer: {
      winner: worldNominees[0],
      nominees: worldNominees,
    },
  };
}

/**
 * Ranking Histórico Permanente da Bola de Ouro:
 * agrega EXCLUSIVAMENTE o prêmio principal (`worldBestPlayer`) de todas as
 * edições salvas de League of Legends.
 */
export function computeBallonDorWorldRanking(
  history: BallonDorEdition[],
): BallonDorWorldRankEntry[] {
  // Deduplica edições de LoL por ano (mantendo a última ocorrência para o mesmo ano)
  const byYear = new Map<string, BallonDorEdition>();
  for (const ed of history) {
    if ((ed.game ?? "lol") !== "lol") continue;
    if (!ed.worldBestPlayer?.winner?.ign) continue;
    byYear.set(ed.year, ed);
  }

  // Ordena cronologicamente (ano ascendente) para que latestTeam* reflita a edição mais recente
  const orderedEditions = Array.from(byYear.values()).sort((a, b) => {
    const ya = Number(extractYearStrict(a.year) ?? 0);
    const yb = Number(extractYearStrict(b.year) ?? 0);
    return ya - yb || a.year.localeCompare(b.year);
  });

  interface RankAcc {
    ign: string;
    real?: string;
    role: PlayerRole;
    country?: string;
    latestTeamName: string;
    latestTeamTag?: string;
    latestTeamLogo?: string;
    latestRegion?: string;
    peakOverall: number;
    trophies: number;
    secondPlaces: number;
    thirdPlaces: number;
    topFiveFinishes: number;
    yearsWon: Set<string>;
    podiumYears: Set<string>;
  }

  const map = new Map<string, RankAcc>();

  for (const ed of orderedEditions) {
    const { winner, nominees } = ed.worldBestPlayer;
    const seenInEdition = new Set<string>();
    const topFive: BallonDorPlayerNominee[] = [];

    const pushUnique = (nom: BallonDorPlayerNominee | undefined) => {
      if (!nom?.ign) return;
      const k = playerGoatKey(nom.ign);
      if (seenInEdition.has(k)) return;
      seenInEdition.add(k);
      topFive.push(nom);
    };

    pushUnique(winner);
    for (const nom of nominees ?? []) {
      if (topFive.length >= 5) break;
      pushUnique(nom);
    }

    topFive.forEach((nom, idx) => {
      const k = playerGoatKey(nom.ign);
      let acc = map.get(k);
      const resolvedLogo =
        nom.teamLogo ?? getOfficialLogo(nom.teamName, nom.teamTag);

      if (!acc) {
        acc = {
          ign: nom.ign,
          real: nom.real,
          role: nom.role,
          country: nom.country,
          latestTeamName: nom.teamName,
          latestTeamTag: nom.teamTag,
          latestTeamLogo: resolvedLogo,
          latestRegion: nom.region,
          peakOverall: nom.overall,
          trophies: 0,
          secondPlaces: 0,
          thirdPlaces: 0,
          topFiveFinishes: 0,
          yearsWon: new Set<string>(),
          podiumYears: new Set<string>(),
        };
        map.set(k, acc);
      } else {
        acc.ign = nom.ign;
        if (nom.real) acc.real = nom.real;
        acc.role = nom.role;
        if (nom.country) acc.country = nom.country;
        acc.latestTeamName = nom.teamName;
        if (nom.teamTag) acc.latestTeamTag = nom.teamTag;
        if (resolvedLogo) acc.latestTeamLogo = resolvedLogo;
        if (nom.region) acc.latestRegion = nom.region;
        if (nom.overall > acc.peakOverall) acc.peakOverall = nom.overall;
      }

      acc.topFiveFinishes += 1;
      if (idx === 0) {
        acc.trophies += 1;
        acc.yearsWon.add(ed.year);
        acc.podiumYears.add(ed.year);
      } else if (idx === 1) {
        acc.secondPlaces += 1;
        acc.podiumYears.add(ed.year);
      } else if (idx === 2) {
        acc.thirdPlaces += 1;
        acc.podiumYears.add(ed.year);
      }
    });
  }

  const sortYearsDesc = (set: Set<string>) =>
    Array.from(set).sort((a, b) => {
      const na = Number(extractYearStrict(a) ?? 0);
      const nb = Number(extractYearStrict(b) ?? 0);
      return nb - na || b.localeCompare(a);
    });

  const entries: BallonDorWorldRankEntry[] = Array.from(map.values()).map(
    (acc) => ({
      rank: 0,
      ign: acc.ign,
      real: acc.real,
      role: acc.role,
      country: acc.country,
      latestTeamName: acc.latestTeamName,
      latestTeamTag: acc.latestTeamTag,
      latestTeamLogo: acc.latestTeamLogo,
      latestRegion: acc.latestRegion,
      peakOverall: acc.peakOverall,
      trophies: acc.trophies,
      secondPlaces: acc.secondPlaces,
      thirdPlaces: acc.thirdPlaces,
      topFiveFinishes: acc.topFiveFinishes,
      yearsWon: sortYearsDesc(acc.yearsWon),
      podiumYears: sortYearsDesc(acc.podiumYears),
      rankingScore:
        acc.trophies * 100 +
        acc.secondPlaces * 35 +
        acc.thirdPlaces * 18 +
        acc.topFiveFinishes * 6,
    }),
  );

  entries.sort(
    (a, b) =>
      b.trophies - a.trophies ||
      b.secondPlaces - a.secondPlaces ||
      b.thirdPlaces - a.thirdPlaces ||
      b.topFiveFinishes - a.topFiveFinishes ||
      b.peakOverall - a.peakOverall ||
      a.ign.localeCompare(b.ign),
  );

  return entries.map((e, idx) => ({ ...e, rank: idx + 1 }));
}
