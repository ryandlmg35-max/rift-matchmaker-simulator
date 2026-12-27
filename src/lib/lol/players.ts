import type { Championship, Player, PlayerAttrs, PlayerRole, Team } from "./types";
import { REAL_ROSTERS, type ScoutedPlayer, type ScoutedTeam } from "./real-rosters";
import { uid } from "./generate";

export const ATTR_MIN = 1;
export const ATTR_MAX = 99;
export const ATTR_CAP_SAVE_VERSION = 1;

export const ALL_ATTR_KEYS: ReadonlyArray<keyof PlayerAttrs> = [
  "mechanics",
  "gameIq",
  "clutch",
  "consistency",
  "aggression",
  "adaptability",
  "intlExperience",
  "mentality",
];

export function roundAttr2(v: number): number {
  return Math.round(v * 100) / 100;
}

/**
 * Função única de freio de evolução para atributos (1..99, 2 casas decimais):
 * - Perdas (delta <= 0) passam inteiras (com piso em 1).
 * - Ganhos (delta > 0) encolhem perto do teto 99:
 *     ganho = delta * clamp((99 - atual) / 30, 0, 1)
 */
export function applyAttributeGain(
  current: number,
  delta: number,
): { next: number; applied: number } {
  const safeCur = Number.isFinite(current) ? current : 50;
  const clampedCur = Math.max(ATTR_MIN, Math.min(ATTR_MAX, roundAttr2(safeCur)));
  if (!Number.isFinite(delta) || delta === 0) {
    return { next: clampedCur, applied: 0 };
  }
  const effectiveDelta =
    delta > 0
      ? delta * Math.max(0, Math.min(1, (ATTR_MAX - clampedCur) / 30))
      : delta;
  const next = Math.max(
    ATTR_MIN,
    Math.min(ATTR_MAX, roundAttr2(clampedCur + effectiveDelta)),
  );
  const applied = roundAttr2(next - clampedCur);
  return { next, applied };
}

/**
 * Aplica um patch de deltas aos 8 atributos de um jogador usando `applyAttributeGain`,
 * retornando os novos atributos (com até 2 casas decimais em [1, 99]) e os deltas reais aplicados.
 */
export function applyAttrPatch(
  base: Required<PlayerAttrs>,
  patch: Partial<PlayerAttrs>,
): { attrs: Required<PlayerAttrs>; applied: Partial<PlayerAttrs> } {
  const attrs: Required<PlayerAttrs> = {
    mechanics: Math.max(ATTR_MIN, Math.min(ATTR_MAX, roundAttr2(base.mechanics))),
    gameIq: Math.max(ATTR_MIN, Math.min(ATTR_MAX, roundAttr2(base.gameIq))),
    clutch: Math.max(ATTR_MIN, Math.min(ATTR_MAX, roundAttr2(base.clutch))),
    consistency: Math.max(ATTR_MIN, Math.min(ATTR_MAX, roundAttr2(base.consistency))),
    aggression: Math.max(ATTR_MIN, Math.min(ATTR_MAX, roundAttr2(base.aggression))),
    adaptability: Math.max(ATTR_MIN, Math.min(ATTR_MAX, roundAttr2(base.adaptability))),
    intlExperience: Math.max(ATTR_MIN, Math.min(ATTR_MAX, roundAttr2(base.intlExperience))),
    mentality: Math.max(ATTR_MIN, Math.min(ATTR_MAX, roundAttr2(base.mentality))),
  };
  const applied: Partial<PlayerAttrs> = {};
  for (const key of ALL_ATTR_KEYS) {
    const rawDelta = patch[key];
    if (typeof rawDelta !== "number" || !Number.isFinite(rawDelta) || rawDelta === 0) continue;
    const res = applyAttributeGain(attrs[key], rawDelta);
    attrs[key] = res.next;
    if (res.applied !== 0) {
      applied[key] = res.applied;
    }
  }
  return { attrs, applied };
}

// ---------------------------------------------------------------------------
// Hash determinístico (mesmo input → mesmo output; sem Math.random em lugar
// nenhum do sistema de evolução — a simulação de placar é o único sorteio).
// ---------------------------------------------------------------------------

export function hashStr(s: string): number {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h;
}

export const clampAttr = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));

/**
 * ID ESTÁVEL de jogador derivado (banco real / sintético / legado).
 *
 * O id precisa sobreviver ao reload: os deltas de evolução ficam guardados
 * em `Match.formEffect.playerDeltas` indexados por `player.id`. Se o id fosse
 * sorteado a cada derivação, o roster podado no save voltaria com ids
 * diferentes e a reversão da evolução (limpar o placar) não acharia o
 * jogador. O id deriva do ign+função, então é o mesmo sempre.
 */
export const playerId = (ign: string, role: PlayerRole) =>
  `p_${hashStr(`player:${ign.trim().toLowerCase()}:${role}`).toString(36)}`;

const normalizeName = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

// ---------------------------------------------------------------------------
// Idade — o scrape do Leaguepedia não traz nascimentos (CargoDB rate-limita),
// então a idade parte de uma distribuição realista de elenco de LoL fixada
// por hash do ign: mesma idade sempre que o elenco for recarregado, e
// editável na mão no editor de elenco.
// ---------------------------------------------------------------------------

const AGE_DISTRIBUTION = [19, 20, 20, 21, 21, 22, 22, 23, 24, 25];

export function ageForIgn(ign: string): number {
  return AGE_DISTRIBUTION[hashStr(`age:${ign}`) % AGE_DISTRIBUTION.length];
}

// ---------------------------------------------------------------------------
// Atributos base por função — faixas por posição (jungler e suporte leem o
// jogo, mid/adc exigem mais mecânica), variação fixa por hash do ign.
// ---------------------------------------------------------------------------

const ROLE_RANGES: Record<
  PlayerRole,
  { m: [number, number]; i: [number, number]; c: [number, number] }
> = {
  top: { m: [68, 88], i: [64, 84], c: [60, 82] },
  jungle: { m: [64, 84], i: [70, 90], c: [60, 82] },
  mid: { m: [72, 92], i: [68, 88], c: [64, 86] },
  adc: { m: [74, 94], i: [64, 84], c: [64, 86] },
  support: { m: [60, 80], i: [72, 92], c: [64, 86] },
};

const inRange = (r: [number, number], seed: number) => r[0] + (seed % (r[1] - r[0] + 1));

/**
 * Garante que todos os 8 atributos de um jogador estejam presentes,
 * preenchendo os novos atributos (mentalidade, experiência internacional, etc.)
 * de forma determinística e realista se vierem de saves legados.
 */
export function getResolvedAttrs(
  attrs: PlayerAttrs,
  ign: string,
  role: PlayerRole = "mid",
  country?: string,
  age?: number,
): Required<PlayerAttrs> {
  const h = hashStr(`ext_attrs:${role}:${ign}`);
  const baseConsistency = Math.round(attrs.gameIq * 0.55 + attrs.clutch * 0.35 + (h % 11) - 5);
  const baseAggression = Math.round(attrs.mechanics * 0.6 + ((h >> 4) % 15) - 5);
  const baseAdaptability = Math.round(attrs.gameIq * 0.6 + attrs.mechanics * 0.2 + ((h >> 8) % 15) - 5);

  const upperCountry = (country ?? "").trim().toUpperCase();
  const isMajorRegion = ["KR", "CN"].includes(upperCountry);
  const isMedRegion = ["EU", "US", "CA", "DE", "FR", "ES", "DK"].includes(upperCountry);
  const coreSkill = Math.round((attrs.mechanics + attrs.gameIq + attrs.clutch) / 3);
  const regionIntlBase = isMajorRegion ? 55 + (h % 25) : isMedRegion ? 35 + (h % 20) : 15 + (h % 20);
  // Craques de nível mundial (OVR 85+) carregam postura internacional independente do país de origem
  const skillIntlFloor = coreSkill >= 90 ? coreSkill - 6 : coreSkill >= 82 ? coreSkill - 14 : 0;
  const intlBase = Math.max(regionIntlBase, skillIntlFloor);
  const ageBonus = age && age >= 23 ? Math.min(20, (age - 22) * 5) : 0;

  const baseMentality = Math.round(attrs.clutch * 0.65 + attrs.gameIq * 0.25 + ((h >> 12) % 11) - 5);

  return {
    mechanics: attrs.mechanics,
    gameIq: attrs.gameIq,
    clutch: attrs.clutch,
    consistency: attrs.consistency ?? clampAttr(baseConsistency, 25, 98),
    aggression: attrs.aggression ?? clampAttr(baseAggression, 25, 98),
    adaptability: attrs.adaptability ?? clampAttr(baseAdaptability, 25, 98),
    intlExperience: attrs.intlExperience ?? clampAttr(intlBase + ageBonus, 5, 95),
    mentality: attrs.mentality ?? clampAttr(baseMentality, 25, 98),
  };
}

/** Atributos determinísticos de um jogador real (hash do ign + função). */
export function attrsFromIdentity(ign: string, role: PlayerRole, country?: string): PlayerAttrs {
  const h = hashStr(`attrs:${role}:${ign}`);
  const ranges = ROLE_RANGES[role] ?? ROLE_RANGES.mid;
  const initial = {
    mechanics: inRange(ranges.m, h),
    gameIq: inRange(ranges.i, Math.floor(h / 97)),
    clutch: inRange(ranges.c, Math.floor(h / 104729)),
  };
  return getResolvedAttrs(initial, ign, role, country);
}

/**
 * Cria um jogador à mão a partir de UMA nota (0–100) — a nota vira mecânica
 * cheia e os demais atributos derivam dela com variações realistas.
 */
export function makeCustomPlayer(params: {
  ign: string;
  role: PlayerRole;
  overall: number;
  age?: number;
  country?: string;
  sub?: boolean;
}): Player {
  const overall = Math.round(clampAttr(params.overall, 1, 99));
  const h = hashStr(`custom:${params.ign}`);
  const initial: PlayerAttrs = {
    mechanics: overall,
    gameIq: clampAttr(overall + (h % 9) - 4, 1, 99),
    clutch: clampAttr(overall + (Math.floor(h / 7) % 9) - 4, 1, 99),
    consistency: clampAttr(overall + ((h >> 2) % 9) - 4, 1, 99),
    aggression: clampAttr(overall + ((h >> 4) % 11) - 5, 1, 99),
    adaptability: clampAttr(overall + ((h >> 6) % 9) - 4, 1, 99),
    intlExperience: clampAttr(Math.round(overall * 0.5) + ((h >> 8) % 15), 1, 99),
    mentality: clampAttr(overall + ((h >> 10) % 9) - 4, 1, 99),
  };
  return {
    id: uid(),
    ign: params.ign.trim().slice(0, 24) || "Novato",
    role: params.role,
    country: params.country,
    age: params.age ?? ageForIgn(params.ign),
    attrs: initial,
    sub: params.sub,
    custom: true,
  };
}

/** Converte uma linha do scrape (lol.fandom.com) em Player. */
export function playerFromScout(s: ScoutedPlayer): Player {
  return {
    id: playerId(s.ign, s.role),
    ign: s.ign,
    real: s.real ?? undefined,
    role: s.role,
    country: s.country || undefined,
    age: ageForIgn(s.ign),
    attrs: attrsFromIdentity(s.ign, s.role),
    sub: s.sub || undefined,
  };
}

/**
 * O wiki usa siglas no lugar do nome completo em várias ligas (LEC: "FNC",
 * "HTICS"; LCS: "C9", "TL"; CBLOL: "VKS"). Chave = sigla do wiki; valor =
 * nome(s) completo(s) que o catálogo legado conhece. Um único mapa serve
 * pra direção inversa também — ver aliasForms().
 */
export const WIKI_NAME_ALIASES: Record<string, string[]> = {
  // CBLOL / LTA South
  vks: ["vivo keyd stars", "vivo keyd", "keyd stars", "keyd"],
  pain: ["pain gaming", "pain", "png"],
  loud: ["loud", "loud esports", "lll"],
  red: ["red canids", "red canids kalunga", "redc"],
  fur: ["furia", "furia esports"],
  fx: ["fluxo", "fluxo w7m", "w7m"],
  kbm: ["kabum! esports", "kabum esports", "kabum"],
  intz: ["intz", "intz esports", "itz"],
  lbr: ["liberty", "liberty esports"],
  los: ["los grandes", "los", "løs"],
  fla: ["flamengo esports", "flamengo", "fla"],
  lev: ["leviatan", "leviatán"],
  est: ["estral esports", "estral"],
  isg: ["isurus", "isurus gaming"],
  "9z": ["9z globant", "9z", "9zg"],

  // LCK
  t1: ["t1", "sk telecom t1", "skt", "skt t1"],
  geng: ["gen.g", "geng", "gen.g esports", "samsung galaxy", "ssg"],
  hle: ["hanwha life esports", "hanwha life", "hanwha"],
  dk: ["dplus kia", "dplus", "damwon gaming", "dwg", "damwon kia"],
  kt: ["kt rolster", "kt"],
  drx: ["drx", "kiwoom drx", "dragonx", "kingzone dragonx", "kz"],
  kdf: ["kwangdong freecs", "kwangdong", "kdf", "dn soopers", "afreeca freecs", "af"],
  bro: ["ok brion", "brion", "bro", "oksavingsbank brion", "hanjin brion", "fredit brion"],
  fox: ["bnk fearx", "fearx", "fox", "liiv sandbox", "sandbox gaming", "sandbox", "sb"],
  ns: ["nongshim redforce", "nongshim", "ns", "team dynamics"],

  // LPL
  blg: ["bilibili gaming", "bilibili"],
  tes: ["top esports", "topsports gaming", "topsports"],
  jdg: ["jd gaming"],
  wbg: ["weibo gaming", "weibo", "suning", "sn"],
  lng: ["lng esports", "lng", "snake esports"],
  ig: ["invictus gaming", "invictus"],
  edg: ["edward gaming"],
  rng: ["royal never give up", "royal club"],
  fpx: ["funplus phoenix"],
  nip: ["ninjas in pyjamas", "ninjas in pyjamas.cn", "victory five", "v5"],
  al: ["anyone's legend", "anyone legend"],
  we: ["team we", "world elite"],
  tt: ["thundertalk gaming", "thundertalk"],
  lgd: ["lgd gaming"],
  omg: ["oh my god"],
  up: ["ultra prime", "estar"],
  ra: ["rare atom", "vici gaming", "vg"],

  // LEC
  g2: ["g2 esports"],
  fnc: ["fnatic"],
  bds: ["team bds"],
  mkoi: ["movistar koi", "mad lions koi", "mad lions", "koi", "mdk"],
  kc: ["karmine corp", "kcorp"],
  vit: ["team vitality", "vitality"],
  th: ["team heretics", "heretics", "htics"],
  sk: ["sk gaming"],
  gx: ["giantx", "giants gaming", "giants", "excel esports", "xl"],
  rge: ["rogue", "navi", "natus vincere"],

  // LCS
  fly: ["flyquest"],
  tl: ["team liquid", "liquid"],
  c9: ["cloud9", "cloud 9"],
  "100t": ["100 thieves", "100thieves", "100 t"],
  dig: ["dignitas"],
  sr: ["shopify rebellion", "shopify"],
  dsg: ["disguised", "disguised gaming"],
  lyon: ["lyon gaming", "lyon 2024"],
  nrg: ["nrg esports", "nrg"],
  imt: ["immortals"],

  // LCP
  cfo: ["ctbc flying oyster", "flying oyster"],
  gam: ["gam esports"],
  shg: ["fukuoka softbank hawks gaming", "softbank hawks", "softbank"],
  dfm: ["detonation focusme", "detonation focus me"],
  psg: ["psg talon", "talon esports", "talon"],
  dcg: ["deep cross gaming"],
  gz: ["ground zero gaming", "ground zero"],
  vke: ["vikings esports", "vikings", "mvk esports", "mvk"],
  tw: ["team whales", "secret whales", "whales"],
  ts: ["team secret"],
};

/** Formas alternativas de um nome (normalizado): sigla ↔ nome completo. */
export function aliasForms(normalized: string): string[] {
  const out = [...(WIKI_NAME_ALIASES[normalized] ?? [])];
  for (const [sigla, completos] of Object.entries(WIKI_NAME_ALIASES)) {
    if (completos.some((c) => normalizeName(c) === normalized)) out.push(sigla);
  }
  return out;
}

/** Mapa pré-indexado de times para lookup instantâneo O(1). */
const PRE_INDEXED_TEAMS = new Map<string, ScoutedTeam>();

function initTeamIndex() {
  const cleanNoise = (s: string) =>
    s.replace(/\b(gaming|esports|esport|team|club)\b/gi, "").trim();

  for (const list of Object.values(REAL_ROSTERS)) {
    for (const t of list) {
      const rawNorm = normalizeName(t.name);
      PRE_INDEXED_TEAMS.set(rawNorm, t);

      const cleaned = normalizeName(cleanNoise(t.name));
      if (cleaned.length >= 2 && !PRE_INDEXED_TEAMS.has(cleaned)) {
        PRE_INDEXED_TEAMS.set(cleaned, t);
      }

      const aliases = aliasForms(rawNorm);
      for (const a of aliases) {
        const normA = normalizeName(a);
        if (!PRE_INDEXED_TEAMS.has(normA)) PRE_INDEXED_TEAMS.set(normA, t);
      }
    }
  }

  for (const [sigla, completos] of Object.entries(WIKI_NAME_ALIASES)) {
    const normSigla = normalizeName(sigla);
    let matchedTeam = PRE_INDEXED_TEAMS.get(normSigla);
    if (!matchedTeam) {
      for (const c of completos) {
        matchedTeam = PRE_INDEXED_TEAMS.get(normalizeName(c));
        if (matchedTeam) break;
      }
    }
    if (matchedTeam) {
      PRE_INDEXED_TEAMS.set(normSigla, matchedTeam);
      for (const c of completos) {
        const nc = normalizeName(c);
        if (!PRE_INDEXED_TEAMS.has(nc)) PRE_INDEXED_TEAMS.set(nc, matchedTeam);
      }
    }
  }
}
initTeamIndex();

/** Cache do lookup no banco (estático pós-import; o save poda elenco a cada tecla). */
const realTeamCache = new Map<string, ScoutedTeam | undefined>();

/** Elenco do banco real por nome de time (qualquer liga), se existir. */
export function findRealTeam(teamName: string, teamTag?: string): ScoutedTeam | undefined {
  if (!teamName || !teamName.trim()) return undefined;
  const n = normalizeName(teamName);
  const tagKey = teamTag ? normalizeName(teamTag) : "";
  const cacheKey = `${n}:${tagKey}`;
  if (realTeamCache.has(cacheKey)) return realTeamCache.get(cacheKey);

  // 1. O(1) no índice rápido
  let found = PRE_INDEXED_TEAMS.get(n);
  if (!found && tagKey) {
    found = PRE_INDEXED_TEAMS.get(tagKey);
  }

  // 2. O(1) sem palavras comuns ("gaming", "esports")
  if (!found) {
    const clean = normalizeName(teamName.replace(/\b(gaming|esports|esport|team|club)\b/gi, "").trim());
    if (clean) found = PRE_INDEXED_TEAMS.get(clean);
  }

  // 3. Containment bidirecional (fallback raro)
  if (!found && n.length >= 3) {
    for (const teams of Object.values(REAL_ROSTERS)) {
      const hit = teams.find((t) => {
        const tn = normalizeName(t.name);
        return tn.includes(n) || n.includes(tn);
      });
      if (hit) {
        found = hit;
        break;
      }
    }
  }

  realTeamCache.set(cacheKey, found);
  return found;
}

// ---------------------------------------------------------------------------
// Elenco sintético — time sem banco real e sem escalação não fica sem
// elenco: 5 titulares determinísticos (mesmo nome de time → mesmos nicks),
// editáveis na mão no editor.
// ---------------------------------------------------------------------------

const NICK_PREFIX = [
  "Kae",
  "Zir",
  "Nox",
  "Vex",
  "Ari",
  "Bol",
  "Cyra",
  "Drex",
  "Eko",
  "Fenris",
  "Gor",
  "Hex",
  "Iri",
  "Jax",
  "Kron",
  "Luxor",
  "Mir",
  "Nix",
  "Oru",
  "Pyx",
  "Quill",
  "Rax",
  "Syn",
  "Tor",
  "Ulf",
  "Vyn",
  "Wex",
  "Xar",
  "Yor",
  "Zan",
];
const NICK_SUFFIX = [
  "dus",
  "vek",
  "mira",
  "zon",
  "tahl",
  "ric",
  "vorn",
  "sei",
  "kaz",
  "lith",
  "moor",
  "nash",
  "pell",
  "quor",
  "riss",
  "senn",
  "torr",
  "ulf",
  "vash",
  "wynn",
];

/** País padrão do elenco sintético, pela região do time. */
const REGION_COUNTRY: Record<string, string> = {
  CBLOL: "BR",
  BR: "BR",
  LCS: "US",
  LEC: "EU",
  LCK: "KR",
  LPL: "CN",
  LCP: "TW",
};

/** Gera um elenco de 5 titulares determinístico a partir do nome do time. */
export function synthesizeRoster(team: Team): Player[] {
  const roles: PlayerRole[] = ["top", "jungle", "mid", "adc", "support"];
  const country = REGION_COUNTRY[(team.region ?? "").trim().toUpperCase()];
  return roles.map((role) => {
    const h = hashStr(`${team.name}:${role}`);
    const ign = `${NICK_PREFIX[h % NICK_PREFIX.length]}${NICK_SUFFIX[(h >>> 5) % NICK_SUFFIX.length]}`;
    return {
      id: playerId(ign, role),
      ign,
      role,
      country,
      age: ageForIgn(ign),
      attrs: attrsFromIdentity(ign, role),
    };
  });
}

/**
 * Detecta se um elenco é genérico / sintético (Kaedus, Zirvek, etc.)
 * ou se é de um time real mas com jogadores fictícios.
 */
export function isGenericRoster(roster?: Player[], teamName?: string, teamTag?: string): boolean {
  if (!roster || roster.length === 0) return true;
  const prefixes = [
    "kae", "zir", "nox", "vex", "ari", "bol", "cyra", "drex", "eko",
    "fenris", "gor", "hex", "iri", "jax", "kron", "luxor", "mir", "nix",
    "oru", "pyx", "quill", "rax", "syn", "tor", "ulf", "vyn", "wex", "xar", "yor", "zan"
  ];
  const genericCount = roster.filter((p) => {
    const low = p.ign.toLowerCase().trim();
    return prefixes.some((pre) => low.startsWith(pre) && low.length > pre.length);
  }).length;
  if (genericCount >= 2) return true;

  if (teamName) {
    const real = findRealTeam(teamName, teamTag);
    if (real && real.players.length > 0) {
      const realIgns = new Set(real.players.map((p) => p.ign.toLowerCase().trim()));
      const matchCount = roster.filter((p) => realIgns.has(p.ign.toLowerCase().trim())).length;
      if (matchCount === 0) return true;
    }
  }
  return false;
}

/**
 * Elenco DERIVADO de um time — IGNORA `team.roster`: monta do banco real
 * (nome casa → elenco verdadeiro da Liquipedia); senão da escalação textual
 * legada (players: string[]); e no fim gera um sintético determinístico.
 */
export function deriveRoster(team: Team): Player[] | undefined {
  const real = findRealTeam(team.name, team.tag);
  if (real) return real.players.map(playerFromScout);
  if (team.players && team.players.length > 0) {
    return team.players.slice(0, 5).map((ign) => {
      const h = hashStr(`legacy:${ign}`);
      const role: PlayerRole = (["top", "jungle", "mid", "adc", "support"] as const)[h % 5];
      return {
        id: playerId(ign, role),
        ign,
        role,
        age: ageForIgn(ign),
        attrs: attrsFromIdentity(ign, role),
      };
    });
  }
  return team.name.trim() ? synthesizeRoster(team) : undefined;
}

/**
 * Elenco de um time: usa `roster` se existir e não for genérico;
 * senão deriva do banco oficial real. Nenhum time real fica com elenco genérico.
 */
export function ensureRoster(team: Team): Player[] | undefined {
  if (team.manualRoster) return team.roster ?? [];
  if (team.game === "cs2" && team.roster?.length) return team.roster;
  if (team.roster && team.roster.length > 0 && !isGenericRoster(team.roster, team.name, team.tag)) {
    return team.roster;
  }
  return deriveRoster(team);
}

/** Igualdade de jogador IGNORANDO o id (ids são regenerados na derivação). */
function samePlayerContent(a: Player, b: Player): boolean {
  return (
    a.ign === b.ign &&
    a.role === b.role &&
    (a.country ?? "") === (b.country ?? "") &&
    (a.age ?? 0) === (b.age ?? 0) &&
    a.attrs.mechanics === b.attrs.mechanics &&
    a.attrs.gameIq === b.attrs.gameIq &&
    a.attrs.clutch === b.attrs.clutch &&
    (a.attrs.consistency ?? 0) === (b.attrs.consistency ?? 0) &&
    (a.attrs.aggression ?? 0) === (b.attrs.aggression ?? 0) &&
    (a.attrs.adaptability ?? 0) === (b.attrs.adaptability ?? 0) &&
    (a.attrs.intlExperience ?? 0) === (b.attrs.intlExperience ?? 0) &&
    (a.attrs.mentality ?? 0) === (b.attrs.mentality ?? 0) &&
    !!a.sub === !!b.sub &&
    !!a.custom === !!b.custom &&
    (a.real ?? "") === (b.real ?? "")
  );
}

/**
 * Remove o `roster` de um time se (e só se) ele for idêntico ao que a
 * derivação produziria — nunca foi editado, nunca evoluiu e não tem delta
 * pendente (delta muda attrs → não casa → o elenco fica). Usado SÓ na
 * serialização (store.tsx): o estado em memória mantém o elenco inteiro e o
 * load() regenera o que foi podado, então UI e deltas continuam vendo os
 * mesmos jogadores. Economiza ~1KB por time salvo — dezenas de campeonatos
 * viram megabytes.
 */
/** Cache de serialização de elencos podados (evita re-derivação redundante a cada render). */
const stripCache = new WeakMap<Team, Team>();

export function stripDerivedRoster(team: Team): Team {
  if (team.manualRoster || !team.roster || team.roster.length === 0) return team;
  const cached = stripCache.get(team);
  if (cached) return cached;

  const derived = deriveRoster(team);
  if (!derived || derived.length !== team.roster.length) {
    stripCache.set(team, team);
    return team;
  }
  if (!team.roster.every((p, i) => samePlayerContent(p, derived[i]))) {
    stripCache.set(team, team);
    return team;
  }
  const rest = { ...team };
  delete rest.roster;
  stripCache.set(team, rest);
  return rest;
}

// ---------------------------------------------------------------------------
// Curvas de idade — mecânica tem pico jovem e cai depois; IQ cresce e segura.
// ---------------------------------------------------------------------------

export function mechanicsAgeMultiplier(age?: number): number {
  if (age == null) return 1;
  if (age <= 19) return 0.94;
  if (age <= 21) return 0.98;
  if (age <= 24) return 1;
  if (age === 25) return 0.97;
  if (age === 26) return 0.93;
  if (age === 27) return 0.88;
  return 0.82;
}

export function iqAgeMultiplier(age?: number): number {
  if (age == null) return 1;
  if (age <= 20) return 0.93;
  if (age <= 23) return 0.97;
  if (age <= 27) return 1;
  return 1; // veterano segura o jogo mesmo com a mão mais lenta
}

/** Overall efetivo de um jogador (curvas de idade e todos os 8 atributos ponderados, entre 1 e 99). */
export function playerOverall(p: Player): number {
  const res = getResolvedAttrs(p.attrs, p.ign, p.role, p.country, p.age);
  const m = Math.min(ATTR_MAX, res.mechanics) * mechanicsAgeMultiplier(p.age);
  const i = Math.min(ATTR_MAX, res.gameIq) * iqAgeMultiplier(p.age);
  const raw =
    0.30 * m +
    0.25 * i +
    0.15 * Math.min(ATTR_MAX, res.clutch) +
    0.10 * Math.min(ATTR_MAX, res.consistency) +
    0.10 * Math.min(ATTR_MAX, res.mentality) +
    0.10 * Math.min(ATTR_MAX, res.adaptability);
  return Math.max(ATTR_MIN, Math.min(ATTR_MAX, raw));
}

/** Médias dos 8 atributos dos titulares de um elenco. */
export function rosterAverageAttrs(roster: Player[] | undefined): Required<PlayerAttrs> {
  if (!roster || roster.length === 0) {
    return {
      mechanics: 65,
      gameIq: 65,
      clutch: 65,
      consistency: 65,
      aggression: 65,
      adaptability: 65,
      intlExperience: 20,
      mentality: 65,
    };
  }
  const starters = pickStarters(roster);
  const pool = starters.length > 0 ? starters : roster;
  const sums = pool.reduce(
    (acc, p) => {
      const res = getResolvedAttrs(p.attrs, p.ign, p.role, p.country, p.age);
      return {
        mechanics: acc.mechanics + res.mechanics,
        gameIq: acc.gameIq + res.gameIq,
        clutch: acc.clutch + res.clutch,
        consistency: acc.consistency + res.consistency,
        aggression: acc.aggression + res.aggression,
        adaptability: acc.adaptability + res.adaptability,
        intlExperience: acc.intlExperience + res.intlExperience,
        mentality: acc.mentality + res.mentality,
      };
    },
    {
      mechanics: 0,
      gameIq: 0,
      clutch: 0,
      consistency: 0,
      aggression: 0,
      adaptability: 0,
      intlExperience: 0,
      mentality: 0,
    },
  );
  const len = pool.length;
  return {
    mechanics: Math.round(sums.mechanics / len),
    gameIq: Math.round(sums.gameIq / len),
    clutch: Math.round(sums.clutch / len),
    consistency: Math.round(sums.consistency / len),
    aggression: Math.round(sums.aggression / len),
    adaptability: Math.round(sums.adaptability / len),
    intlExperience: Math.round(sums.intlExperience / len),
    mentality: Math.round(sums.mentality / len),
  };
}

/** Um titular por função: o MELHOR entre os não-subs (empate → o primeiro). */
export function pickStarters(roster: Player[]): Player[] {
  const order: PlayerRole[] = ["top", "jungle", "mid", "adc", "support"];
  const starters: Player[] = [];
  for (const role of order) {
    const pool = roster.filter((p) => p.role === role);
    const notSub = pool.filter((p) => !p.sub);
    const pick =
      notSub.length > 0
        ? notSub.reduce((best, p) => (playerOverall(p) > playerOverall(best) ? p : best))
        : pool[0];
    if (pick) starters.push(pick);
  }
  return starters;
}

/**
 * Força bruta do elenco (sem teto superior): média dos titulares com ajuste de idade.
 * Elenco remontado com nota alta derruba/joga o time na hora.
 */
export function rosterStrength(roster: Player[] | undefined): number | null {
  if (!roster || roster.length === 0) return null;
  const starters = pickStarters(roster);
  const pool = starters.length > 0 ? starters : roster;
  const total = pool.reduce((sum, p) => sum + playerOverall(p), 0);
  return Math.max(0, total / pool.length);
}

/**
 * Bônus de estrela: um craque no elenco (nota bruta alta — o jovem de 95
 * ainda é craque mesmo com a curva de idade puxando o overall pra baixo)
 * muda o patamar do time.
 */
function starBonus(roster: Player[]): number {
  const starters = pickStarters(roster);
  if (starters.length === 0) return 0;
  const best = Math.max(
    ...starters.map((p) => (p.attrs.mechanics + p.attrs.gameIq + p.attrs.clutch) / 3),
  );
  if (best >= 93) return 4;
  if (best >= 88) return 2;
  return 0;
}

/**
 * Rating EFETIVO usado na win probability: mistura a história (ELO da
 * carreira — ancoragem) com o elenco AGORA (força dos titulares + sinergia +
 * cultura). Elenco pesa mais que a história: quem monta time com nota alta
 * sobe na hora; quem perde os craques cai.
 */
export function effectiveRating(
  ledgerRating: number | undefined,
  roster: Player[] | undefined,
  synergy = 0,
  culture = 50,
): number {
  const base = Number.isFinite(ledgerRating) ? (ledgerRating as number) : 50;
  const strength = rosterStrength(roster);
  const safeSynergy = Number.isFinite(synergy) ? synergy : 0;
  const safeCulture = Number.isFinite(culture) ? culture : 50;
  const synergyPart = Math.max(0, Math.min(50, safeSynergy)) * 0.03; // +1.5 máx
  const culturePart = (Math.max(0, Math.min(100, safeCulture)) - 50) * 0.03; // ±1.5
  if (strength === null) return Math.max(15, base + culturePart);
  const star = roster ? starBonus(roster) : 0;
  // O elenco atual manda de verdade (97% força dos titulares + estrelas, apenas 3% histórico antigo)
  // Sem teto artificial: jogadores que evoluírem acima de 100 OVR refletem essa vantagem real em campo!
  return Math.max(15, base * 0.03 + strength * 0.97 + star + synergyPart + culturePart);
}

// ---------------------------------------------------------------------------
// Evolução entre splits (recesso): envelhece, desenvolve jovens, desgasta
// veteranos, ajusta sinergia e cultura. Determinística (hash do id + split).
// ---------------------------------------------------------------------------

export interface OffseasonContext {
  /** Rótulo do split novo (ex: "2026 Split 2") — alimenta o hash. */
  splitLabel: string;
  /** Campanha da temporada que acabou (0–1; null = sem dados). */
  winRate?: number | null;
  /** Time campeão da temporada. */
  champion?: boolean;
  /** Time caiu/rebaixado (Série B). */
  relegated?: boolean;
  /** Região do time (para gerar novatos da base com nacionalidade coerente). */
  region?: string;
  /** Nomes já em uso na liga (evita duplicar IGN de novatos). */
  usedIgns?: Set<string>;
  /** Permite aposentadoria nesta transição (padrão: true). */
  allowRetirement?: boolean;
  /** Overall médio do time mais forte da liga (ex: supertime tipo Space) — puxa o nível da liga pra cima. */
  leagueCeilingOvr?: number;
  /** Time disputou a Série B (acelera desenvolvimento de jovens <= 22 anos). */
  isSerieB?: boolean;
  /** Clube não-parceiro sob pressão da janela de 4 splits no CBLOL (treino intensivo / urgência por playoffs). */
  isSurvivalUrgency?: boolean;
  /** Time se classificou para os Playoffs neste split. */
  madePlayoffs?: boolean;
}

export interface RetiredPlayerSummary {
  player: Player;
  age: number;
  finalOverall: number;
  replacedByIgn?: string;
  replacementKind?: "sub" | "rookie";
}

const ROOKIE_IGN_POOL: Record<string, string[]> = {
  KR: [
    "Siwoo", "Calix", "Zinnie", "Duro", "Hype", "Peyz", "Lucid", "Raptor", "Jiwoo", "Sponge",
    "Paduck", "Pollu", "Roamer", "Thanatos", "Grizzly", "Saint", "Sharvel", "Casting", "Vincenzo", "Hambak",
    "Poby", "Smash", "Guwon", "Soboro", "DDoiV", "Quantum", "Baut", "Pleata", "Fisher", "Bulldog",
    "Andil", "Execute", "PerfecT", "Kael", "Clear", "Willer", "Mireu", "Photon", "Noah", "Burdol",
    "Clozer", "Karis", "Sylvie", "Gideon", "Hena", "Kellin", "Moham", "Taeyoon", "Zest", "Wayne",
    "Haru", "Berserker", "deokdam", "Canna", "Envyy", "Loki", "Cloud", "Way", "Vital", "Jun",
    "Juhan", "Kyeahoo", "FATE", "Lava", "Bie", "Frog", "SeTab", "Hoon", "Doyun", "Minseok",
    "Hyuk", "Suhyun", "Harin", "Taemin", "Jiwon", "Sion", "Kwon", "Yoon", "Seung", "Bini",
  ],
  CN: [
    "Milkyway", "JiaQi", "Creme", "Sheer", "1xn", "Vampire", "Feather", "tangyuan", "Heng", "Assum",
    "xiaolaohu", "Kepler", "naiyou", "Leave", "Starry", "Beichuan", "Shanks", "Erha", "Jwei", "Zhuo",
    "Moyun", "Haichao", "Shanji", "Aki", "Able", "Photic", "Iwandy", "Zika", "YSKM", "Xiaohao",
    "Meteor", "Strive", "Ahn", "Wink", "Huanfeng", "Xun", "Flandre", "Ale", "Breathe", "Care",
    "Monki", "Xiaofang", "JingYi", "Lele", "Zdz", "Hery", "Qingtian", "Ppgod", "Forge", "Cryin",
    "Xiaobai", "Aliez", "Pinz", "Lin", "Feng", "Jian", "Xiang", "Mingze", "Sui", "Qing",
    "Bai", "Ran", "Yue", "Hao", "Zhe", "Kuan", "Rui", "Wen", "Bo", "Xiao",
    "Dream", "Lwx", "Cube", "Hope", "Angel", "Yuyanjia", "Tian", "Wei", "Elk", "Bin",
  ],
  BR: [
    "Tatu", "Guigo", "Makes", "Curty", "Grevthar", "Marvin", "Kaze", "Ayu", "Scary", "ProDelta",
    "Wos", "Fuuu", "Frosty", "Sting", "Yampi", "Brance", "Disamis", "Aegis", "FNB", "Curi",
    "RedBert", "Damage", "Hauz", "Netuno", "Boal", "Accez", "Krastyel", "Envy", "Ceos", "Tourinho",
    "Rabelo", "Zay", "Luskka", "Morttheus", "Hidan", "Kiari", "Sarkis", "Levizin", "Cielo", "Buzo",
    "Nyu", "Kojima", "Juzo", "Vahvel", "Danz0r", "Kino", "Pijack", "Shini", "Ranger", "Mills",
    "Trigo", "Cavalo", "Zuao", "Sora", "Bielz", "Tockers", "Jukes", "Rakin", "Kuroi", "Pires",
    "Duds", "Tigas", "Neco", "Biro", "Cadu", "Kovu", "Bala", "Nino", "Tico", "Fefe",
    "Guga", "Nando", "Xande", "Miro", "Guto", "Zeca", "Vitu", "Ruan", "Caua", "Kauan",
  ],
  EU: [
    "SkewMond", "Caliste", "Vladi", "Parus", "Myrwn", "Alvaro", "Supa", "NaakNako", "Jackies", "Luon",
    "Isma", "Zoelys", "Thayger", "Oscarinin", "Yike", "Labrov", "Exakick", "Doss", "Szygenda", "Czajek",
    "Fresskowy", "Jopa", "Tracyn", "Daglas", "Ragner", "Kamiloo", "Stend", "Lyncas", "Sheo", "Adam",
    "Nuc", "Ice", "Carzzy", "Markoon", "Irrelevant", "Vetheo", "Targamas", "Saken", "Cabochard", "Toucouille",
    "Sertuss", "Cinkrof", "Erdote", "Keduii", "Advienne", "Mersa", "Chasy", "Flakked", "Finn", "Patrik",
    "Kobbe", "Kaiser", "Zanzarah", "Dajor", "Czekolad", "Shlatan", "Agresivoo", "Harpoon", "Rhuckz", "Boda",
    "TynX", "Skeanz", "Akabane", "Lurox", "Rabble", "Eika", "Peng", "Decay", "Jezu", "Woolite",
    "Bean", "Kasing", "Wunder", "Odoamne", "Comp", "Trymbi", "Larssen", "Nisqy", "Razork", "Humanoid",
  ],
  NA: [
    "Sniper", "Yeon", "APA", "Massu", "Busio", "Meech", "Srtty", "Exyu", "Castle", "Sheiden",
    "Zeyzal", "Blaber", "Jojo", "Vulcan", "Quad", "River", "Huhi", "FBI", "Palafox", "Dhokla",
    "Contractz", "Luger", "Poome", "Tomo", "FakeGod", "Licorice", "Spica", "Stixxay", "Closer", "Fudge",
    "Diplex", "Tenacity", "Kenvi", "Copy", "Bradley", "Chime", "Winsome", "Tactical", "Neo", "Johnsun",
    "Ablazeolive", "Soligo", "Insanity", "Danny", "Niles", "Iconic", "Revenge", "Armao", "Tomio", "Yuuji",
    "Sajed", "ScaryJerry", "Zyko", "Cryogen", "DarkWings", "Kral", "Jenkins", "Kumo", "Inori", "Santorin",
    "RJS", "Gamsu", "Olleh", "Biofrost", "WildTurtle", "Ssumday", "Zven", "Jensen", "Impact", "CoreJJ",
  ],
  APAC: [
    "Rest", "JunJia", "HongQ", "Doggo", "Kaiwing", "Taki", "Kati", "Eddie", "Aress", "Pun",
    "Lived", "Yutapon", "Evi", "Levi", "Kiaya", "Emo", "Artemis", "Slayder", "Palette", "Karsa",
    "Maple", "Betty", "SwordArt", "FoFo", "Driver", "Azhi", "Woody", "Wako", "Shunn", "Corgi",
    "Gemini", "Aria", "Steal", "Harp", "Enty", "Milan", "Kazu", "Ceros", "Recap", "Kabbie",
    "BioPanther", "Pabu", "Raes", "Chippys", "K1ng", "Shernfire", "Tally", "Haeri", "Eyla", "Hasmed",
    "BeanJ", "Gloryy", "Sty1e", "DNK", "Froggy", "NPer", "Hiro", "TLong", "Blazes", "RonOP",
    "Zeros", "Stark", "Sena", "Yijin", "Celebrity", "Divkid", "Artifact", "Dia1", "Naul", "BigKoro",
  ],
};

/** Sílabas naturais por região para sintetizar milhares de nicks realistas de LoL (sem NUNCA colar 2, 3, 4, 10 no fim). */
const NICK_SYLLABLES: Record<string, { start: string[]; mid: string[]; end: string[] }> = {
  BR: {
    start: ["Ka", "Lu", "Ra", "Vi", "Te", "Ma", "Be", "Ga", "Di", "Fe", "Jo", "Ni", "Sa", "To", "Za", "Re", "Pe", "Ca", "Le", "Bo"],
    mid: ["ri", "lo", "va", "na", "ti", "ko", "ze", "mi", "ro", "so", "du", "ke", "la", "ne", "gu", "pa", "to", "ve"],
    end: ["n", "s", "z", "k", "r", "x", "o", "i", "no", "zin", "ko", "ra", "to", "ix", "el", ""],
  },
  KR: {
    start: ["Min", "Hyu", "Seo", "Ji", "Tae", "Do", "Ye", "Ha", "Si", "Woo", "Jun", "Kyu", "Ryu", "So", "Chae", "Eun", "Ba", "Geon"],
    mid: ["se", "ho", "wo", "ji", "su", "ra", "mi", "yo", "ki", "ha", "no", "ri", "da", "bi"],
    end: ["k", "n", "ng", "o", "i", "on", "in", "ul", "an", ""],
  },
  CN: {
    start: ["Xiao", "Ming", "Hao", "Qing", "Feng", "Rui", "Tian", "Zhe", "Lin", "Bai", "Yun", "Chen", "Jie", "Long", "Yu", "Shu"],
    mid: ["ze", "yu", "qi", "bo", "yi", "an", "xi", "lu", "mu", "ke", "mo", "su"],
    end: ["n", "g", "o", "i", "e", "x", ""],
  },
  EU: {
    start: ["Kri", "Mar", "Nik", "Sven", "Mik", "Luk", "Val", "Tor", "Jan", "Cas", "Hen", "Osk", "Raf", "Vik", "Leo", "Max", "Alv", "Dan"],
    mid: ["so", "ke", "la", "ro", "vi", "ne", "ti", "mo", "ri", "ko", "za", "fe"],
    end: ["s", "n", "k", "x", "er", "en", "ik", "or", "az", "is", ""],
  },
  NA: {
    start: ["Bra", "Col", "Jax", "Kyl", "Tyl", "Zac", "Rye", "Dex", "Cam", "Wes", "Tra", "Log", "Gav", "Nol", "Ril", "Kas", "Cor", "Dar"],
    mid: ["ve", "ro", "ti", "ko", "le", "na", "mi", "zo", "sa", "ke"],
    end: ["n", "r", "x", "y", "er", "en", "ix", "on", "o", ""],
  },
  APAC: {
    start: ["Ren", "Kai", "Har", "Tak", "Shin", "Ken", "Ryo", "Yut", "Aoi", "Huy", "Min", "Bao", "Kha", "Dat", "Tin", "Linh", "Sho", "Kou"],
    mid: ["to", "ki", "ra", "yu", "mi", "na", "so", "ko", "ri", "ta"],
    end: ["o", "i", "n", "k", "s", "u", "y", ""],
  },
};

function synthesizeProNick(poolKey: string, seed: number, attempt: number): string {
  const bank = NICK_SYLLABLES[poolKey] ?? NICK_SYLLABLES.BR;
  const h1 = hashStr(`nick:${poolKey}:${seed}:${attempt}:a`);
  const h2 = hashStr(`nick:${poolKey}:${seed}:${attempt}:b`);
  const h3 = hashStr(`nick:${poolKey}:${seed}:${attempt}:c`);
  const s = bank.start[h1 % bank.start.length];
  const m = bank.mid[h2 % bank.mid.length];
  const e = bank.end[h3 % bank.end.length];
  const raw = `${s}${m}${e}`;
  // Evita letras triplas e mantém tamanho natural de pro-player (4..9 caracteres)
  return raw.replace(/(.)\1\1+/gi, "$1$1").slice(0, 9);
}

/** Detecta nicks antigos feios com número colado no fim (ex.: NOCTIS3, VALKYR10, RIVENGE7, NYX4, GUIGO2, TALIN2). */
const UGLY_NUMBERED_NICK_RE =
  /^(Noctis|Valkyr|Rivenge|Nyx|Talin|Vexel|DravenX|Jinxed|Kairo|Aether|Koda|Lumen|Zeph|Kaizen|Orin|Soren|Guigo|Tatu|Makes|Curty|Frosty|Haru|Kael|Siwoo|Calix|Zinnie|Duro|Hype|Peyz|Lucid|Raptor|Jiwoo|Sponge|Paduck|Pollu|Roamer|Milkyway|JiaQi|Creme|Sheer|Vampire|Feather|tangyuan|Heng|Assum|xiaolaohu|Kepler|naiyou|Leave|Starry|SkewMond|Caliste|Vladi|Parus|Myrwn|Alvaro|Supa|Jackies|Luon|Isma|Zoelys|Thayger|Oscarinin|Sniper|Yeon|APA|Massu|Busio|Meech|DarkWings|Cryogen|Srtty|Exyu|Castle|Sheiden|Zeyzal|Rest|JunJia|HongQ|Doggo|Kaiwing|Taki|Kati|Eddie|Aress|Pun|Lived|Yutapon|Evi|Grevthar|Marvin|Kaze|Ayu|scary|ProDelta|Wos|Fuuu|Sting|Yampi)\d+$/i;

export function isLegacyUglyNumberedNick(ign: string): boolean {
  return UGLY_NUMBERED_NICK_RE.test(ign.trim());
}

/**
 * Gera um nick único e autêntico de jogador profissional de LoL para a região,
 * sem nunca apelar para sufixos numéricos feios (Valkyr10, Noctis4, etc.).
 */
export function pickAuthenticProNick(params: {
  region?: string;
  fallbackCountry?: string;
  seedKey: string;
  usedIgns?: Set<string>;
}): string {
  const country = countryForRegion(params.region, params.fallbackCountry);
  const poolKey = rookiePoolKey(country);
  const candidates = ROOKIE_IGN_POOL[poolKey] ?? ROOKIE_IGN_POOL.BR;
  const h = hashStr(`pro:${params.seedKey}:${poolKey}`);

  // 1) Tenta primeiro os ~80 nicks reais da própria região
  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[(h + i) % candidates.length];
    if (!params.usedIgns || !params.usedIgns.has(candidate.toLowerCase())) {
      params.usedIgns?.add(candidate.toLowerCase());
      return candidate;
    }
  }

  // 2) Sintetizador fonético realista da região (5.000+ combinações naturais, ZERO números no fim!)
  for (let attempt = 0; attempt < 120; attempt++) {
    const synth = synthesizeProNick(poolKey, h, attempt);
    if (synth.length >= 4 && (!params.usedIgns || !params.usedIgns.has(synth.toLowerCase()))) {
      params.usedIgns?.add(synth.toLowerCase());
      return synth;
    }
  }

  // Fallback extremo (praticamente inalcançável)
  const fallback = synthesizeProNick(poolKey, h + 991, 7);
  params.usedIgns?.add(fallback.toLowerCase());
  return fallback;
}

function countryForRegion(regionRaw?: string, fallbackCountry?: string): string {
  const r = (regionRaw ?? "").trim().toUpperCase();
  if (r.includes("LCK") || r === "KR") return "KR";
  if (r.includes("LPL") || r === "CN") return "CN";
  if (r.includes("CBLOL") || r === "BR") return "BR";
  if (r.includes("LEC") || r === "EU") return "EU";
  if (r.includes("LCS") || r === "NA") return "US";
  if (r.includes("LCP") || r.includes("PCS") || r === "APAC") return "TW";
  return fallbackCountry || "BR";
}

function rookiePoolKey(country: string): string {
  const c = country.toUpperCase();
  if (c === "KR") return "KR";
  if (c === "CN") return "CN";
  if (c === "BR") return "BR";
  if (["US", "CA"].includes(c)) return "NA";
  if (["TW", "HK", "VN", "JP", "SG", "PH", "TH"].includes(c)) return "APAC";
  return "EU";
}

/**
 * Gera um jovem talento da base (17–20 anos) para substituir um jogador aposentado.
 */
export function generateAcademyRookie(params: {
  role: PlayerRole;
  region?: string;
  fallbackCountry?: string;
  seedKey: string;
  baseOverall?: number;
  usedIgns?: Set<string>;
}): Player {
  const country = countryForRegion(params.region, params.fallbackCountry);
  const poolKey = rookiePoolKey(country);
  const h = hashStr(`rookie:${params.seedKey}:${params.role}`);

  const chosenIgn = pickAuthenticProNick({
    region: params.region,
    fallbackCountry: params.fallbackCountry,
    seedKey: `${params.seedKey}:${params.role}`,
    usedIgns: params.usedIgns,
  });

  const age = 17 + (h % 4); // 17 a 20 anos
  const regionFloor = poolKey === "KR" || poolKey === "CN" ? 72 : poolKey === "EU" || poolKey === "NA" ? 68 : 65;
  const targetOvr = clampAttr(
    Math.round((params.baseOverall ?? regionFloor) - 3 + (h % 8)),
    regionFloor - 2,
    80,
  );

  const rookie = makeCustomPlayer({
    ign: chosenIgn,
    role: params.role,
    overall: targetOvr,
    age,
    country,
    sub: false,
  });
  return {
    ...rookie,
    id: playerId(`${chosenIgn}_${params.seedKey}`, params.role),
    custom: false,
  };
}

/**
 * Probabilidade (0–100) de aposentadoria ao atingir `nextAge` no fim do split.
 * Garante renovação natural: jogadores de 30+ têm chance crescente e 34+ é compulsório.
 */
export function retirementChanceForPlayer(
  player: Player,
  nextAge: number,
  ctx: Pick<OffseasonContext, "champion" | "relegated">,
): number {
  if (nextAge < 28) return 0;
  if (nextAge >= 34) return 100;

  let base = 0;
  if (nextAge === 28) base = 6;
  else if (nextAge === 29) base = 14;
  else if (nextAge === 30) base = 28;
  else if (nextAge === 31) base = 46;
  else if (nextAge === 32) base = 66;
  else if (nextAge === 33) base = 84;

  const ovr = Math.round(playerOverall(player));
  if (ovr < 72) base += 12;
  else if (ovr >= 84) base -= 12;

  if (player.sub) base += 10;
  if (ctx.champion) base -= 8;
  if (ctx.relegated) base += 10;

  return Math.max(0, Math.min(100, base));
}

export function shouldPlayerRetire(
  player: Player,
  nextAge: number,
  ctx: Pick<OffseasonContext, "splitLabel" | "champion" | "relegated">,
): boolean {
  const chance = retirementChanceForPlayer(player, nextAge, ctx);
  if (chance <= 0) return false;
  if (chance >= 100) return true;
  const roll = hashStr(`retire:${player.id}:${ctx.splitLabel}`) % 100;
  return roll < chance;
}

/**
 * Evolui UM elenco para o split seguinte. Retorna o elenco novo + o que
 * aconteceu (pra narrativa) + aposentadorias processadas (com promoção de
 * reserva ou revelação da base para nunca deixar o time desfalcado).
 */
export function evolveRoster(
  roster: Player[],
  ctx: OffseasonContext,
): { roster: Player[]; notes: string[]; retired: RetiredPlayerSummary[] } {
  const notes: string[] = [];
  const retired: RetiredPlayerSummary[] = [];
  const allowRetirement = ctx.allowRetirement !== false;

  const evolvedAll = roster.map((p, idx) => {
    const seed = hashStr(`${p.id}:${ctx.splitLabel}`);
    const age = (p.age ?? ageForIgn(p.ign)) + 1;
    const cur = getResolvedAttrs(p.attrs, p.ign, p.role, p.country, p.age);
    const overallBefore = Math.round(playerOverall(p));
    const working: Required<PlayerAttrs> = {
      mechanics: Math.max(ATTR_MIN, Math.min(ATTR_MAX, roundAttr2(cur.mechanics))),
      gameIq: Math.max(ATTR_MIN, Math.min(ATTR_MAX, roundAttr2(cur.gameIq))),
      clutch: Math.max(ATTR_MIN, Math.min(ATTR_MAX, roundAttr2(cur.clutch))),
      consistency: Math.max(ATTR_MIN, Math.min(ATTR_MAX, roundAttr2(cur.consistency))),
      aggression: Math.max(ATTR_MIN, Math.min(ATTR_MAX, roundAttr2(cur.aggression))),
      adaptability: Math.max(ATTR_MIN, Math.min(ATTR_MAX, roundAttr2(cur.adaptability))),
      intlExperience: Math.max(ATTR_MIN, Math.min(ATTR_MAX, roundAttr2(cur.intlExperience))),
      mentality: Math.max(ATTR_MIN, Math.min(ATTR_MAX, roundAttr2(cur.mentality))),
    };
    const gains: Record<keyof PlayerAttrs, number> = {
      mechanics: 0,
      gameIq: 0,
      clutch: 0,
      consistency: 0,
      aggression: 0,
      adaptability: 0,
      intlExperience: 0,
      mentality: 0,
    };

    const leagueGap = ctx.leagueCeilingOvr ? Math.max(0, Math.round(ctx.leagueCeilingOvr - overallBefore)) : 0;

    if (age >= 26) {
      const decay = age >= 29 ? 4 : age === 28 ? 3 : 2;
      const decayed = applyAttributeGain(working.mechanics, -decay).next;
      working.mechanics = Math.max(35, decayed);
      gains.consistency += 1;
      gains.mentality += 1;
    } else if (age <= 21) {
      gains.mechanics += 2 + (seed % 2); // +2..+3 de desenvolvimento jovem
      gains.gameIq += 2;
      gains.adaptability += 2;
      gains.aggression += 1;
    } else if (age <= 24) {
      if ((ctx.winRate != null && ctx.winRate >= 0.45) || leagueGap >= 4) {
        gains.mechanics += 1;
      }
      gains.gameIq += 1 + ((seed >> 3) % 2);
      gains.consistency += 1;
      gains.adaptability += 1;
    } else if (age === 25) {
      gains.gameIq += 1 + ((seed >> 3) % 2);
      gains.adaptability += 1;
    }

    // Aceleração de jovens na Série B (fábrica de talentos para fechar o abismo contra rebaixados)
    if (ctx.isSerieB && age <= 22) {
      gains.mechanics += 2;
      gains.gameIq += 2;
      gains.adaptability += 1;
      gains.clutch += 1;
    }

    // Efeito Sparring / Supertime na Liga: enfrentar toda semana um gigante (ex: Space no CBLOL)
    // força elencos mais fracos a evoluírem mecânica, macro e adaptação entre splits.
    if (leagueGap >= 6) {
      const pull = Math.min(4, Math.floor(leagueGap / 4));
      if (age <= 25) {
        gains.mechanics += Math.min(3, pull);
        gains.gameIq += Math.min(3, pull);
        gains.adaptability += Math.min(3, pull);
        gains.consistency += Math.min(2, Math.ceil(pull / 2));
        gains.mentality += 1;
        gains.intlExperience += Math.min(4, pull);
      } else {
        gains.gameIq += Math.min(3, pull);
        gains.adaptability += Math.min(2, pull);
        gains.consistency += Math.min(2, pull);
      }
    }

    // MODO URGÊNCIA (4 SPLITS NO CBLOL): clubes não-parceiros lutando para não perder a vaga
    // entram em regime de bootcamp pesado para fechar o abismo técnico e brigar por Playoffs!
    if (ctx.isSurvivalUrgency && !ctx.relegated && leagueGap >= 4) {
      const urgentPull = Math.min(8, Math.max(2, Math.round(leagueGap * 0.14)));
      const ageFactor = age <= 24 ? 1 : age <= 27 ? 0.75 : 0.5;
      gains.mechanics += Math.round(urgentPull * ageFactor);
      gains.gameIq += Math.round(urgentPull * 0.9);
      gains.adaptability += Math.round(urgentPull * 0.85);
      gains.clutch += Math.max(1, Math.round(urgentPull * 0.7));
      gains.consistency += Math.max(1, Math.round(urgentPull * 0.7));
      gains.mentality += Math.max(1, Math.round(urgentPull * 0.7));
      gains.aggression += 1;
    }

    // Campanha conta: campeão e classificados aos Playoffs ganham casca; rebaixado afunda.
    if (ctx.champion) {
      gains.clutch += 2;
      gains.mentality += 2;
      gains.consistency += 1;
    } else if (ctx.relegated) {
      working.clutch = applyAttributeGain(working.clutch, -3).next;
      working.mentality = applyAttributeGain(working.mentality, -3).next;
    } else if (ctx.madePlayoffs) {
      gains.clutch += 2;
      gains.mentality += 2;
      gains.gameIq += 1;
    } else if (ctx.winRate != null) {
      if (ctx.winRate >= 0.6) {
        gains.clutch += 2;
        gains.mentality += 2;
        gains.consistency += 1;
      } else if (ctx.winRate <= 0.3 && !ctx.isSurvivalUrgency) {
        working.clutch = applyAttributeGain(working.clutch, -1).next;
        working.mentality = applyAttributeGain(working.mentality, -1).next;
      }
    }

    const { attrs: nextAttrs } = applyAttrPatch(working, gains);

    const evolved: Player = {
      ...p,
      age,
      attrs: nextAttrs,
    };

    const overallAfter = Math.round(playerOverall(evolved));
    const retiring = allowRetirement && shouldPlayerRetire(evolved, age, ctx);

    if (!retiring) {
      if (overallAfter - overallBefore >= 2)
        notes.push(`${p.ign} evoluiu ${overallBefore}→${overallAfter}`);
      if (overallBefore - overallAfter >= 3)
        notes.push(`${p.ign} despencou ${overallBefore}→${overallAfter}`);
      if (age >= 30 && (p.age ?? 0) < 30)
        notes.push(`${p.ign} completou 30 — reta final da carreira`);
    }

    void idx;
    return { evolved, retiring, overallAfter, age };
  });

  const activeRoster: Player[] = evolvedAll.filter((x) => !x.retiring).map((x) => x.evolved);
  const retiringList = evolvedAll.filter((x) => x.retiring);

  // Garante que nenhuma função titular fique vazia após aposentadorias
  for (const r of retiringList) {
    const p = r.evolved;
    let replacedByIgn: string | undefined;
    let replacementKind: "sub" | "rookie" | undefined;

    if (!p.sub) {
      const hasActiveStarterInRole = activeRoster.some((a) => !a.sub && a.role === p.role);
      if (!hasActiveStarterInRole) {
        const subIdx = activeRoster.findIndex((a) => a.sub && a.role === p.role);
        if (subIdx >= 0) {
          activeRoster[subIdx] = { ...activeRoster[subIdx], sub: false };
          replacedByIgn = activeRoster[subIdx].ign;
          replacementKind = "sub";
        } else {
          const rookie = generateAcademyRookie({
            role: p.role,
            region: ctx.region,
            fallbackCountry: p.country,
            seedKey: `${ctx.splitLabel}:${p.id}`,
            baseOverall: r.overallAfter,
            usedIgns: ctx.usedIgns,
          });
          activeRoster.push(rookie);
          replacedByIgn = rookie.ign;
          replacementKind = "rookie";
        }
      }
    }

    retired.push({
      player: p,
      age: r.age,
      finalOverall: r.overallAfter,
      replacedByIgn,
      replacementKind,
    });

    const repText =
      replacementKind === "sub"
        ? ` (${replacedByIgn} assumiu a titularidade)`
        : replacementKind === "rookie"
          ? ` (base promoveu ${replacedByIgn}, ${activeRoster[activeRoster.length - 1]?.age ?? 18}a)`
          : "";
    notes.push(`${p.ign} (${r.age} anos) se aposentou${repText}`);
  }

  return { roster: activeRoster, notes, retired };
}

/** Recesso de sinergia: elenco mantido junta mais química (+10/split, teto 50);
 *  elenco remontado (edição manual) zera — a química é do grupo, não do nome. */
export function synergyForNewSplit(synergy: number | undefined, rosterKept: boolean): number {
  if (!rosterKept) return 0;
  return Math.min(50, (synergy ?? 0) + 10);
}

/** Cultura pós-temporada: campeão fortalece, rebaixamento corrói, liga com supertime eleva o sarrafo. */
export function updateCulture(culture: number | undefined, ctx: OffseasonContext): number {
  const base = culture ?? 50;
  let delta = 0;
  if (ctx.champion) delta += 6;
  if (ctx.madePlayoffs) delta += 3;
  if (ctx.relegated) delta -= 8;
  if (ctx.winRate != null) delta += (ctx.winRate - 0.5) * 10; // ±5
  if (ctx.leagueCeilingOvr && ctx.leagueCeilingOvr >= 82 && base < 75 && !ctx.relegated) {
    delta += 3;
  }
  if (ctx.isSurvivalUrgency && base < 72 && !ctx.relegated) {
    delta += 4; // Fome de provar valor na janela de 4 splits
  }
  return Math.round(clampAttr(base + delta, 5, 100));
}

// ---------------------------------------------------------------------------
// Evolução DENTRO da temporada (fase regular, playoffs, internacional e sparring vs supertime)
// ---------------------------------------------------------------------------

export function matchPlayerDeltas(params: {
  winnerRoster: Player[] | undefined;
  loserRoster: Player[] | undefined;
  isPlayoff: boolean;
  isIntl?: boolean;
  isFinal?: boolean;
  isSerieB?: boolean;
}): Record<string, Partial<PlayerAttrs>> {
  const { winnerRoster, loserRoster, isPlayoff, isIntl, isFinal, isSerieB } = params;
  const deltas: Record<string, Partial<PlayerAttrs>> = {};

  const winnerStarters = pickStarters(winnerRoster ?? []);
  const loserStarters = pickStarters(loserRoster ?? []);

  const avgIntlExp = (starters: Player[]): number => {
    if (starters.length === 0) return 0;
    const sum = starters.reduce(
      (acc, p) => acc + getResolvedAttrs(p.attrs, p.ign, p.role, p.country, p.age).intlExperience,
      0,
    );
    return sum / starters.length;
  };

  const avgOvr = (starters: Player[]): number => {
    if (starters.length === 0) return 65;
    return starters.reduce((acc, p) => acc + playerOverall(p), 0) / starters.length;
  };

  const winnerOvr = avgOvr(winnerStarters);
  const loserOvr = avgOvr(loserStarters);
  const favGap = winnerOvr - loserOvr; // > 0 quando o mais forte venceu
  const upsetGap = loserOvr - winnerOvr; // > 0 quando o azarão venceu

  const addDelta = (id: string, patch: Partial<PlayerAttrs>) => {
    const cur = deltas[id] ?? {};
    const next: Partial<PlayerAttrs> = { ...cur };
    for (const [k, v] of Object.entries(patch) as [keyof PlayerAttrs, number | undefined][]) {
      if (v) next[k] = (next[k] ?? 0) + v;
    }
    if (Object.keys(next).length > 0) deltas[id] = next;
  };

  if (isPlayoff || isIntl) {
    for (const p of winnerStarters) {
      const d: Partial<PlayerAttrs> = { clutch: 1, consistency: 1 };
      if ((p.age ?? 22) <= 23) d.mechanics = 1;
      if (isIntl) {
        d.intlExperience = 2;
        d.mentality = 1;
        d.gameIq = 1;
      }
      if (isFinal) {
        d.clutch = (d.clutch ?? 0) + 1;
        d.mentality = (d.mentality ?? 0) + 1;
      }
      addDelta(p.id, d);
    }
    for (const p of loserStarters) {
      const d: Partial<PlayerAttrs> = {};
      // Perder para um supertime muito acima não destrói o clutch do azarão
      if (favGap < 7) d.clutch = -1;
      if (isIntl) {
        d.intlExperience = 1;
        d.adaptability = 1;
        if (isFinal) d.mentality = -1;
      }
      addDelta(p.id, d);
    }
  } else if (winnerStarters.length > 0 && loserStarters.length > 0) {
    // Fase regular: vitórias competitivas evoluem os titulares sem teto artificial de OVR
    if (loserOvr >= winnerOvr - 4 || isSerieB) {
      for (const p of winnerStarters) {
        const age = p.age ?? 22;
        if (age <= 22 && isSerieB) {
          addDelta(p.id, { mechanics: 1, gameIq: 1, adaptability: 1 });
        } else if (age <= 21) {
          addDelta(p.id, { mechanics: 1, gameIq: 1 });
        } else if (age <= 24) {
          addDelta(p.id, { gameIq: 1, consistency: 1 });
        } else {
          addDelta(p.id, { consistency: 1 });
        }
      }
    }
  }

  // Efeito "Ferro Afia Ferro" (Sparring vs Supertime):
  // Quando um time mais fraco enfrenta um gigante (ex: CBLOL contra a Space), ele absorve
  // ritmo, mecânica, macro e adaptação — mesmo perdendo!
  if (winnerStarters.length > 0 && loserStarters.length > 0) {
    if (favGap >= 5) {
      for (const p of loserStarters) {
        const pOvr = playerOverall(p);
        if (pOvr >= winnerOvr - 3) continue;
        const age = p.age ?? 22;
        if (favGap >= 10) {
          addDelta(p.id, {
            mechanics: age <= 23 ? 2 : 1,
            gameIq: 1,
            adaptability: 1,
            intlExperience: 1,
          });
        } else {
          addDelta(p.id, {
            mechanics: age <= 22 ? 1 : 0,
            gameIq: 1,
            adaptability: 1,
          });
        }
      }
    }

    // Zebra! Azarão derrubando time mais forte dispara evolução dos vencedores
    if (upsetGap >= 4) {
      for (const p of winnerStarters) {
        addDelta(p.id, {
          mechanics: 1,
          gameIq: 2,
          clutch: 2,
          mentality: 2,
          consistency: 1,
          intlExperience: 2,
        });
      }
    }
  }

  // Experiência internacional extra em liga local contra times rodados lá fora
  if (!isIntl && winnerStarters.length > 0 && loserStarters.length > 0) {
    const winnerIntl = avgIntlExp(winnerStarters);
    const loserIntl = avgIntlExp(loserStarters);

    if (loserIntl >= 58 && loserIntl - winnerIntl >= 10) {
      for (const p of winnerStarters) {
        const pIntl = getResolvedAttrs(p.attrs, p.ign, p.role, p.country, p.age).intlExperience;
        if (pIntl < loserIntl) {
          addDelta(p.id, { intlExperience: 1, gameIq: 1 });
        }
      }
    }

    if (winnerIntl >= 60 && winnerIntl - loserIntl >= 15) {
      for (const p of loserStarters) {
        const pIntl = getResolvedAttrs(p.attrs, p.ign, p.role, p.country, p.age).intlExperience;
        if (pIntl < winnerIntl - 10) {
          addDelta(p.id, { intlExperience: 1 });
        }
      }
    }
  }

  return deltas;
}

/**
 * Aplica deltas de jogadores num elenco usando o freio de evolução (1..99, 2 casas decimais)
 * e retorna TANTO o elenco atualizado quanto os deltas EXATOS efetivamente aplicados
 * (para que `revertPlayerDeltas` desfaça o valor exato).
 */
export function applyPlayerDeltasWithApplied(
  roster: Player[] | undefined,
  deltas: Record<string, Partial<PlayerAttrs>> | undefined,
): { roster: Player[] | undefined; applied: Record<string, Partial<PlayerAttrs>> } {
  if (!roster || !deltas || Object.keys(deltas).length === 0) {
    return { roster, applied: {} };
  }
  const appliedMap: Record<string, Partial<PlayerAttrs>> = {};
  const nextRoster = roster.map((p) => {
    const d = deltas[p.id];
    if (!d) return p;
    const base = getResolvedAttrs(p.attrs, p.ign, p.role, p.country, p.age);
    const { attrs, applied } = applyAttrPatch(base, d);
    if (Object.keys(applied).length > 0) {
      appliedMap[p.id] = applied;
    }
    return {
      ...p,
      attrs,
    };
  });
  return { roster: nextRoster, applied: appliedMap };
}

/** Aplica deltas de jogadores num elenco (usado por partidas e scrims). */
export function applyPlayerDeltas(
  roster: Player[] | undefined,
  deltas: Record<string, Partial<PlayerAttrs>> | undefined,
): Player[] | undefined {
  return applyPlayerDeltasWithApplied(roster, deltas).roster;
}

/**
 * Reverte deltas EXATAMENTE como foram aplicados (subtração direta sem passar pelo freio),
 * restaurando os atributos ao valor anterior exato com até 2 casas decimais.
 */
export function revertPlayerDeltas(
  roster: Player[] | undefined,
  appliedDeltas: Record<string, Partial<PlayerAttrs>> | undefined,
): Player[] | undefined {
  if (!roster || !appliedDeltas || Object.keys(appliedDeltas).length === 0) return roster;
  return roster.map((p) => {
    const d = appliedDeltas[p.id];
    if (!d) return p;
    const base = getResolvedAttrs(p.attrs, p.ign, p.role, p.country, p.age);
    const nextAttrs: Required<PlayerAttrs> = { ...base };
    for (const key of ALL_ATTR_KEYS) {
      const applied = d[key];
      if (typeof applied !== "number" || !Number.isFinite(applied) || applied === 0) continue;
      nextAttrs[key] = Math.max(
        ATTR_MIN,
        Math.min(ATTR_MAX, roundAttr2(base[key] - applied)),
      );
    }
    return {
      ...p,
      attrs: nextAttrs,
    };
  });
}

// ---------------------------------------------------------------------------
// Migração única de saves antigos cujos atributos ultrapassaram 99
// ---------------------------------------------------------------------------

/**
 * Converte um valor de atributo de save antigo com inflação (> 99):
 * - Valores até 70 ficam iguais.
 * - Valores > 70 são mapeados monotonicamente para (70, 99]:
 *     novo = 70 + 29 * (v - 70) / (maiorDoSave - 70)
 */
export function convertOvercapAttr(v: number, maxInSave: number): number {
  if (!Number.isFinite(v)) return 50;
  if (maxInSave <= ATTR_MAX) {
    return Math.max(ATTR_MIN, Math.min(ATTR_MAX, roundAttr2(v)));
  }
  if (v <= 70) {
    return Math.max(ATTR_MIN, roundAttr2(v));
  }
  const scaled = 70 + (29 * (v - 70)) / (maxInSave - 70);
  return Math.max(70, Math.min(ATTR_MAX, roundAttr2(scaled)));
}

function maxAttrInPlayer(p: { attrs?: PlayerAttrs }): number {
  if (!p.attrs) return 0;
  let maxVal = 0;
  for (const key of ALL_ATTR_KEYS) {
    const v = p.attrs[key];
    if (typeof v === "number" && Number.isFinite(v) && v > maxVal) {
      maxVal = v;
    }
  }
  return maxVal;
}

function convertPlayerAttrsOvercap<T extends { attrs: PlayerAttrs }>(
  player: T,
  maxInSave: number,
): T {
  const nextAttrs: PlayerAttrs = { ...player.attrs };
  let changed = false;
  for (const key of ALL_ATTR_KEYS) {
    const v = player.attrs[key];
    if (typeof v !== "number" || !Number.isFinite(v)) continue;
    const conv = convertOvercapAttr(v, maxInSave);
    if (conv !== v) {
      nextAttrs[key] = conv;
      changed = true;
    }
  }
  return changed ? { ...player, attrs: nextAttrs } : player;
}

/**
 * Converte atributos > 99 em uma lista de jogadores (usado pelo Modo Carreira).
 */
export function migrateLegacyOvercapPlayers<T extends { attrs: PlayerAttrs }>(
  players: T[],
): { players: T[]; converted: boolean; maxAttrFound: number } {
  let maxAttrFound = 0;
  for (const p of players) {
    const m = maxAttrInPlayer(p);
    if (m > maxAttrFound) maxAttrFound = m;
  }
  if (maxAttrFound <= ATTR_MAX) {
    return { players, converted: false, maxAttrFound };
  }
  return {
    players: players.map((p) => convertPlayerAttrsOvercap(p, maxAttrFound)),
    converted: true,
    maxAttrFound,
  };
}

/**
 * Converte saves antigos de campeonatos UMA ÚNICA VEZ (marcado por `attrCapVersion`).
 * - Se todos os campeonatos já estiverem na versão atual, não faz nada.
 * - Se o maior atributo do save passar de 99, reescala todos os valores > 70 preservando a ordem.
 * - Nunca apaga nem altera títulos, ranking, histórico ou formatos.
 */
export function migrateLegacyOvercapChampionships(
  championships: Championship[],
): { championships: Championship[]; migrated: boolean; converted: boolean; maxAttrFound: number } {
  if (championships.length === 0) {
    return { championships, migrated: false, converted: false, maxAttrFound: 0 };
  }
  const alreadyMigrated = championships.every(
    (c) => (c.attrCapVersion ?? 0) >= ATTR_CAP_SAVE_VERSION,
  );
  if (alreadyMigrated) {
    return { championships, migrated: false, converted: false, maxAttrFound: 0 };
  }

  let maxAttrFound = 0;
  const scanTeams = (teams?: Team[]) => {
    for (const t of teams ?? []) {
      for (const p of t.roster ?? []) {
        const m = maxAttrInPlayer(p);
        if (m > maxAttrFound) maxAttrFound = m;
      }
    }
  };
  for (const c of championships) {
    scanTeams(c.teams);
    scanTeams(c.serieB?.teams);
    scanTeams(c.formerTeams);
  }

  const needsScale = maxAttrFound > ATTR_MAX;
  const convertTeams = (teams?: Team[]): Team[] | undefined => {
    if (!teams) return teams;
    if (!needsScale) return teams;
    return teams.map((t) => {
      if (!t.roster || t.roster.length === 0) return t;
      return {
        ...t,
        roster: t.roster.map((p) => convertPlayerAttrsOvercap(p, maxAttrFound)),
      };
    });
  };

  const next = championships.map((c) => ({
    ...c,
    attrCapVersion: ATTR_CAP_SAVE_VERSION,
    teams: convertTeams(c.teams) ?? c.teams,
    formerTeams: convertTeams(c.formerTeams),
    serieB: c.serieB
      ? { ...c.serieB, teams: convertTeams(c.serieB.teams) ?? c.serieB.teams }
      : c.serieB,
  }));

  return {
    championships: next,
    migrated: true,
    converted: needsScale,
    maxAttrFound,
  };
}
