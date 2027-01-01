import type {
  Championship,
  CoachStyleId,
  HeadCoach,
  Team,
  TransferNews,
} from "./types";
import { uid } from "./generate";
import {
  clampPlayerAttr,
  hashStr,
  MAX_PLAYER_OVR,
  NEW_PLAYER_BASE_OVR,
  pickStarters,
  playerOverall,
} from "./players";

export interface CoachStyleMeta {
  id: CoachStyleId;
  label: string;
  shortLabel: string;
  description: string;
  badgeClass: string;
}

export const COACH_STYLE_META: Record<CoachStyleId, CoachStyleMeta> = {
  draft_genius: {
    id: "draft_genius",
    label: "Gênio do Draft",
    shortLabel: "Draft",
    description: "Lê a composição adversária, domina counter-picks e adapta séries BO3/BO5.",
    badgeClass: "border-sky-500/40 bg-sky-500/15 text-sky-300",
  },
  macro_master: {
    id: "macro_master",
    label: "Mestre do Macro",
    shortLabel: "Macro",
    description: "Eleva controle de objetivos (Dragão/Barão), rotações e execução em teamfights.",
    badgeClass: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
  },
  talent_developer: {
    id: "talent_developer",
    label: "Formador de Talentos",
    shortLabel: "Base & Evo",
    description: "Acelera drasticamente a evolução de jovens (≤23a) e do Projeto Academy oculto.",
    badgeClass: "border-violet-500/40 bg-violet-500/15 text-violet-300",
  },
  clutch_motivator: {
    id: "clutch_motivator",
    label: "Líder de Finais",
    shortLabel: "Clutch",
    description: "Blinda o vestiário contra tilt e potencializa viradas em jogos decisivos.",
    badgeClass: "border-amber-500/40 bg-amber-500/15 text-amber-300",
  },
  aggressive_tempo: {
    id: "aggressive_tempo",
    label: "Ritmo Explosivo",
    shortLabel: "Early",
    description: "Impõe pressão máxima nos primeiros 15 minutos, snowball e controle de rota.",
    badgeClass: "border-rose-500/40 bg-rose-500/15 text-rose-300",
  },
};

const ALL_STYLES: CoachStyleId[] = [
  "draft_genius",
  "macro_master",
  "talent_developer",
  "clutch_motivator",
  "aggressive_tempo",
];

interface RealCoachSeed {
  teamKeys: string[];
  name: string;
  country: string;
  age: number;
  style: CoachStyleId;
}

const REAL_HEAD_COACHES: RealCoachSeed[] = [
  // LCK
  { teamKeys: ["t1", "skt"], name: "kkOma", country: "KR", age: 39, style: "clutch_motivator" },
  { teamKeys: ["gen.g", "geng"], name: "KIM", country: "KR", age: 37, style: "draft_genius" },
  { teamKeys: ["hanwha life", "hle"], name: "DanDy", country: "KR", age: 31, style: "macro_master" },
  { teamKeys: ["dplus", "dk", "damwon"], name: "Bengi", country: "KR", age: 31, style: "clutch_motivator" },
  { teamKeys: ["kt rolster", "kt"], name: "Score", country: "KR", age: 32, style: "macro_master" },
  { teamKeys: ["drx"], name: "Ssong", country: "KR", age: 34, style: "talent_developer" },
  { teamKeys: ["kwangdong", "dn soopers", "kdf"], name: "cvMax", country: "KR", age: 35, style: "aggressive_tempo" },
  { teamKeys: ["fearx", "bnk fearx", "fox"], name: "Ryu", country: "KR", age: 31, style: "draft_genius" },
  { teamKeys: ["nongshim", "ns"], name: "Chelly", country: "KR", age: 30, style: "talent_developer" },
  { teamKeys: ["brion", "ok brion", "bro"], name: "Edgar", country: "KR", age: 40, style: "macro_master" },
  // LPL
  { teamKeys: ["bilibili", "blg"], name: "BigWei", country: "TW", age: 33, style: "aggressive_tempo" },
  { teamKeys: ["top esports", "tes"], name: "Homme", country: "KR", age: 39, style: "macro_master" },
  { teamKeys: ["jd gaming", "jdg"], name: "Mafa", country: "KR", age: 34, style: "draft_genius" },
  { teamKeys: ["anyone's legend", "al"], name: "Tabe", country: "HK", age: 34, style: "draft_genius" },
  { teamKeys: ["weibo", "wbg"], name: "Daeny", country: "KR", age: 35, style: "draft_genius" },
  { teamKeys: ["invictus", "ig"], name: "Maokai", country: "CN", age: 33, style: "clutch_motivator" },
  { teamKeys: ["edward gaming", "edg"], name: "Clearlove", country: "CN", age: 32, style: "macro_master" },
  { teamKeys: ["lng"], name: "U", country: "CN", age: 31, style: "talent_developer" },
  { teamKeys: ["funplus phoenix", "fpx"], name: "Despa1r", country: "CN", age: 29, style: "aggressive_tempo" },
  { teamKeys: ["royal never give up", "rng"], name: "KenZhu", country: "CN", age: 36, style: "clutch_motivator" },
  // LEC
  { teamKeys: ["g2"], name: "Dylan Falco", country: "CA", age: 35, style: "draft_genius" },
  { teamKeys: ["fnatic", "fnc"], name: "GrabbZ", country: "DE", age: 31, style: "clutch_motivator" },
  { teamKeys: ["karmine corp", "kc"], name: "Reha", country: "FR", age: 29, style: "talent_developer" },
  { teamKeys: ["movistar koi", "mad lions", "mkoi"], name: "Melzhet", country: "ES", age: 28, style: "aggressive_tempo" },
  { teamKeys: ["team bds", "bds"], name: "Striker", country: "FR", age: 31, style: "macro_master" },
  { teamKeys: ["vitality", "vit"], name: "Mac", country: "GB", age: 32, style: "draft_genius" },
  { teamKeys: ["heretics", "th"], name: "Machuki", country: "ES", age: 29, style: "talent_developer" },
  { teamKeys: ["giantx", "gx"], name: "Guilhoto", country: "PT", age: 31, style: "macro_master" },
  { teamKeys: ["sk gaming", "sk"], name: "Swiffer", country: "AU", age: 30, style: "aggressive_tempo" },
  // LCS
  { teamKeys: ["team liquid", "tl"], name: "Spawn", country: "AU", age: 36, style: "macro_master" },
  { teamKeys: ["cloud9", "c9"], name: "Reapered", country: "KR", age: 33, style: "draft_genius" },
  { teamKeys: ["flyquest", "fly"], name: "Nukeduck", country: "NO", age: 29, style: "draft_genius" },
  { teamKeys: ["100 thieves", "100t"], name: "Goldenglue", country: "US", age: 29, style: "talent_developer" },
  { teamKeys: ["dignitas", "dig"], name: "Rigby", country: "KR", age: 31, style: "macro_master" },
  { teamKeys: ["shopify", "sr"], name: "Reven", country: "KR", age: 30, style: "aggressive_tempo" },
  // CBLOL / BR
  { teamKeys: ["pain gaming", "pain"], name: "Xero", country: "KR", age: 33, style: "macro_master" },
  { teamKeys: ["loud"], name: "Stardust", country: "KR", age: 34, style: "clutch_motivator" },
  { teamKeys: ["furia"], name: "Thinkcard", country: "US", age: 33, style: "draft_genius" },
  { teamKeys: ["red canids", "red"], name: "Coelho", country: "BR", age: 30, style: "aggressive_tempo" },
  { teamKeys: ["vivo keyd", "keyd", "vks"], name: "SeeEl", country: "KR", age: 29, style: "talent_developer" },
  { teamKeys: ["kabum", "kbm"], name: "Dionrray", country: "BR", age: 31, style: "draft_genius" },
  { teamKeys: ["fluxo", "w7m"], name: "Turtle", country: "BR", age: 32, style: "macro_master" },
  { teamKeys: ["los grandes", "los"], name: "Maestro", country: "BR", age: 31, style: "clutch_motivator" },
  { teamKeys: ["leviatan", "leviatán", "lev"], name: "Jukaah", country: "BR", age: 29, style: "aggressive_tempo" },
  { teamKeys: ["isurus", "isg"], name: "Ukkyr", country: "AR", age: 33, style: "macro_master" },
  { teamKeys: ["intz"], name: "Abaxial", country: "US", age: 34, style: "talent_developer" },
  { teamKeys: ["flamengo", "fla"], name: "Djoko", country: "BR", age: 33, style: "clutch_motivator" },
  { teamKeys: ["liberty"], name: "BeellzY", country: "BR", age: 30, style: "talent_developer" },
  // LCP / APAC
  { teamKeys: ["psg talon", "talon", "psg"], name: "CorGi", country: "TW", age: 31, style: "macro_master" },
  { teamKeys: ["ctbc flying oyster", "cfo"], name: "Chawy", country: "SG", age: 34, style: "draft_genius" },
  { teamKeys: ["gam esports", "gam"], name: "Archie", country: "VN", age: 33, style: "aggressive_tempo" },
  { teamKeys: ["detonation", "dfm"], name: "Paz", country: "JP", age: 29, style: "talent_developer" },
  { teamKeys: ["softbank", "shg"], name: "VicaL", country: "KR", age: 31, style: "macro_master" },
];

export const FREE_AGENT_COACH_SEEDS: Array<{
  name: string;
  country: string;
  age: number;
  style: CoachStyleId;
}> = [
  { name: "Tom", country: "KR", age: 30, style: "draft_genius" },
  { name: "NoFe", country: "KR", age: 37, style: "macro_master" },
  { name: "Zefa", country: "KR", age: 36, style: "draft_genius" },
  { name: "RapidStar", country: "KR", age: 32, style: "clutch_motivator" },
  { name: "Easyhoon", country: "KR", age: 33, style: "macro_master" },
  { name: "Helper", country: "KR", age: 31, style: "talent_developer" },
  { name: "Peter Dun", country: "GB", age: 37, style: "talent_developer" },
  { name: "YamatoCannon", country: "SE", age: 29, style: "clutch_motivator" },
  { name: "Mithy", country: "ES", age: 30, style: "macro_master" },
  { name: "Nightshare", country: "CZ", age: 34, style: "aggressive_tempo" },
  { name: "Inero", country: "US", age: 33, style: "talent_developer" },
  { name: "bsyy", country: "CN", age: 34, style: "draft_genius" },
  { name: "Firefox", country: "TW", age: 35, style: "macro_master" },
  { name: "Steak", country: "TW", age: 33, style: "aggressive_tempo" },
  { name: "Kalous", country: "BR", age: 30, style: "draft_genius" },
  { name: "Nuddle", country: "CA", age: 31, style: "talent_developer" },
  { name: "Von", country: "BR", age: 30, style: "macro_master" },
  { name: "Halier", country: "BR", age: 32, style: "clutch_motivator" },
  { name: "Alocs", country: "BR", age: 32, style: "macro_master" },
  { name: "Tockers", country: "BR", age: 29, style: "draft_genius" },
  { name: "Kezman", country: "KR", age: 40, style: "clutch_motivator" },
  { name: "Cain", country: "KR", age: 38, style: "macro_master" },
  { name: "Mowgli", country: "KR", age: 27, style: "aggressive_tempo" },
  { name: "Jatt", country: "CA", age: 37, style: "draft_genius" },
];

const GENERATED_COACH_NAMES: Record<string, string[]> = {
  BR: [
    "RafaK", "Mendes", "Cavalcanti", "Borges", "Vianna", "Lacerda",
    "Tavares", "Ferreira", "Siqueira", "Pacheco", "Nogueira", "Kauan",
    "Zekao", "Frota", "Bittencourt", "Almeida", "Rezende", "Peixoto",
    "Duarte", "Ribeiro", "Barreto", "Campos", "Oliveira", "Soares",
    "Montenegro", "Braga", "Moraes", "Sampaio", "Nunes", "Guedes",
    "Valente", "Caldas", "Prado", "Rangel", "Azevedo", "Teixeira",
    "Bastos", "Varela", "Queiroz", "Serrano", "Macedo", "Camargo",
  ],
  KR: [
    "Hoon", "Minjae", "Seung", "Jisoo", "Donghyun", "Kyu",
    "Taewoo", "Jaehoon", "Sangmin", "Hyunwoo", "Wook", "Jin",
    "Sungho", "Youngmin", "Doyoon", "Seojun", "Jihoon", "Hyuk",
    "Beomseok", "Kwangho", "Minseok", "Yoonho", "Jaewoo", "Taehyun",
    "Gunwoo", "Seokjin", "Chulsoo", "Byungho", "Daehyun", "Eunho",
    "Haneul", "Inseok", "Junhyuk", "Kyungmin", "Myungho", "Namsu",
    "Sangwoo", "Sihyun", "Sungmin", "Woosung", "Yeongjae", "Yujin",
  ],
  CN: [
    "ChenWei", "LinFeng", "Zhou", "HaoRan", "Ming", "YuZe",
    "KaiWen", "Tian", "ZhiYuan", "BoWen", "Rui", "Song",
    "JianGuo", "WeiMing", "HaoTian", "JunJie", "ZiHao", "Cheng",
    "PengFei", "XiangYu", "YuHao", "JiaMing", "DongLiang", "WenTao",
    "ShuHao", "Lei", "Qiang", "Nan", "Fan", "BinHao",
    "YongHui", "Zhe", "Chao", "Heng", "Kun", "Luo",
    "Mo", "Qian", "Shen", "Xuan", "Yan", "Zheng",
  ],
  EU: [
    "Soren", "Lukas", "Matteo", "Kacper", "Henrik", "Benoit",
    "Mikel", "Tomasz", "Viktor", "Anders", "Niels", "Clement",
    "Jonas", "Florian", "Diogo", "Rasmus", "Emil", "Bastien",
    "Sergio", "Jakub", "Patrik", "Simon", "Olivier", "Martin",
    "Giacomo", "Tiago", "Alek", "Marek", "Damian", "Niklas",
    "Kasper", "Thibault", "Lorenzo", "Stefan", "Javi", "Kilian",
    "Arnaud", "Filip", "Bram", "Vasco", "Darius", "Sander",
  ],
  US: [
    "Cole", "Grant", "Hollis", "Trevor", "Blake", "Caleb",
    "Derek", "Nolan", "Reid", "Garrett", "Miles", "Bryce",
    "Owen", "Kellan", "Wyatt", "Logan", "Gavin", "Tanner",
    "Wesley", "Devon", "Carson", "Ethan", "Mason", "Parker",
    "Hunter", "Colton", "Spencer", "Dylan", "Bret", "Cody",
    "Aidan", "Chase", "Kyler", "Jared", "Brock", "Jace",
    "Austin", "Liam", "Toby", "Gage", "Shane", "Drew",
  ],
  TW: [
    "WeiLin", "Kaito", "Renji", "Minh", "Huy", "YuChen",
    "Haruto", "Takumi", "Duc", "PoWei", "Kenji", "Tuan",
    "ChihWei", "Khang", "Sora", "Daiki", "ChiaHao", "Long",
    "Phuc", "Yuta", "Ryota", "TzuHao", "Nam", "Kiet",
    "Shun", "Kenta", "MingHao", "HaoYu", "Quan", "Taro",
    "KuanYu", "Viet", "Naoki", "Riku", "Yen", "Binh",
    "Kazuki", "JunYu", "Thanh", "Hiro", "YuTing", "An",
  ],
};

function coachCountryForRegion(regionRaw?: string): string {
  const r = (regionRaw ?? "").trim().toUpperCase();
  if (r.includes("LCK") || r === "KR") return "KR";
  if (r.includes("LPL") || r === "CN") return "CN";
  if (r.includes("CBLOL") || r === "BR") return "BR";
  if (r.includes("LEC") || r === "EU") return "EU";
  if (r.includes("LCS") || r === "NA") return "US";
  if (r.includes("LCP") || r.includes("PCS") || r === "APAC") return "TW";
  return "BR";
}

export function coachId(name: string): string {
  return `coach_${hashStr(`coach:${name.trim().toLowerCase()}`).toString(36)}`;
}

/** Overall efetivo do Head Coach (mesma escala 1–420 dos jogadores!). */
export function coachOverall(coach?: HeadCoach | null): number {
  if (!coach) return NEW_PLAYER_BASE_OVR;
  const a = coach.attrs;
  const raw =
    0.30 * Math.min(MAX_PLAYER_OVR, a.draft) +
    0.30 * Math.min(MAX_PLAYER_OVR, a.macro) +
    0.20 * Math.min(MAX_PLAYER_OVR, a.leadership) +
    0.20 * Math.min(MAX_PLAYER_OVR, a.development);
  return Math.min(MAX_PLAYER_OVR, Math.max(1, Math.round(raw)));
}

export function capCoachToMaxOvr(coach: HeadCoach): HeadCoach {
  const a = coach.attrs;
  if (
    a.draft <= MAX_PLAYER_OVR &&
    a.macro <= MAX_PLAYER_OVR &&
    a.development <= MAX_PLAYER_OVR &&
    a.leadership <= MAX_PLAYER_OVR
  ) {
    return coach;
  }
  return {
    ...coach,
    attrs: {
      draft: clampPlayerAttr(a.draft),
      macro: clampPlayerAttr(a.macro),
      development: clampPlayerAttr(a.development),
      leadership: clampPlayerAttr(a.leadership),
    },
  };
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildCoachAttrs(baseOvr: number, style: CoachStyleId, seedKey: string): HeadCoach["attrs"] {
  const ovr = clampPlayerAttr(Math.max(NEW_PLAYER_BASE_OVR, baseOvr));
  const jitter = (attr: string) => (hashStr(`coach-attr:${seedKey}:${attr}`) % 11) - 5; // -5..+5
  return {
    draft: clampPlayerAttr(ovr + (style === "draft_genius" ? 7 : 0) + jitter("draft")),
    macro: clampPlayerAttr(ovr + (style === "macro_master" ? 7 : 0) + jitter("macro")),
    development: clampPlayerAttr(ovr + (style === "talent_developer" ? 8 : 0) + jitter("dev")),
    leadership: clampPlayerAttr(ovr + (style === "clutch_motivator" ? 7 : 0) + jitter("lead")),
  };
}

/**
 * Busca o técnico real de um clube usando comparação exata de tag ou limites de palavra
 * (evitando colisões de substring como "al" -> Imperial/Talon/Vitality ou "ig" -> Dignitas).
 */
function findRealCoachForTeam(teamName: string, teamTag?: string): RealCoachSeed | undefined {
  const n = teamName.trim().toLowerCase();
  const tag = (teamTag ?? "").trim().toLowerCase();
  if (!n && !tag) return undefined;

  return REAL_HEAD_COACHES.find((c) =>
    c.teamKeys.some((rawKey) => {
      const k = rawKey.trim().toLowerCase();
      if (!k) return false;
      if (tag && tag === k) return true;
      // Chaves curtas (<= 2 caracteres, ex.: "al", "ig", "ns", "th", "sk", "u") só casam com tag exata ou nome exato
      if (k.length <= 2) return n === k;
      // Demais chaves só casam por palavra inteira (ex.: "red" não casa com "Nongshim RedForce")
      if (k === "red" && n.includes("redforce")) return false;
      const re = new RegExp(`(?:^|[^a-z0-9])${escapeRegex(k)}(?:$|[^a-z0-9])`, "i");
      return re.test(n);
    }),
  );
}

/**
 * Cria um novo Head Coach calibrado para a era atual da liga (mínimo 100 OVR, teto 420).
 * 100% igualitário entre regiões — nenhuma região nasce com vantagem oculta.
 */
export function generateCoach(params: {
  region?: string;
  seedKey: string;
  baseOverall?: number;
  usedNames?: Set<string>;
  preferredName?: string;
  preferredCountry?: string;
  preferredStyle?: CoachStyleId;
  preferredAge?: number;
  real?: boolean;
  teamName?: string;
}): HeadCoach {
  const country = params.preferredCountry ?? coachCountryForRegion(params.region);
  const fullSeed = `${params.seedKey}:${params.teamName ?? ""}:${country}`;
  const hName = hashStr(`gen-coach-name:${fullSeed}`);
  const hStyle = hashStr(`gen-coach-style:${fullSeed}`);
  const hAge = hashStr(`gen-coach-age:${fullSeed}`);
  const hOvr = hashStr(`gen-coach-ovr:${fullSeed}`);
  const hContract = hashStr(`gen-coach-contract:${fullSeed}`);
  const style = params.preferredStyle ?? ALL_STYLES[hStyle % ALL_STYLES.length];
  const age = params.preferredAge ?? 27 + (hAge % 15); // 27–41 anos

  let chosenName = params.preferredName?.trim();
  if (chosenName && params.usedNames?.has(chosenName.toLowerCase()) && !params.real) {
    chosenName = undefined;
  }
  if (!chosenName) {
    const pool = GENERATED_COACH_NAMES[country] ?? GENERATED_COACH_NAMES.BR;
    const allPools = Object.values(GENERATED_COACH_NAMES).flat();
    for (let attempt = 0; attempt < pool.length; attempt++) {
      const candidate = pool[(hName + attempt) % pool.length];
      if (!params.usedNames?.has(candidate.toLowerCase())) {
        chosenName = candidate;
        break;
      }
    }
    if (!chosenName) {
      for (let attempt = 0; attempt < allPools.length; attempt++) {
        const candidate = allPools[(hName + attempt) % allPools.length];
        if (!params.usedNames?.has(candidate.toLowerCase())) {
          chosenName = candidate;
          break;
        }
      }
    }
    if (!chosenName) {
      let suffix = (hName % 89) + 11;
      while (params.usedNames?.has(`coach_${suffix}`.toLowerCase())) suffix++;
      chosenName = `${pool[hName % pool.length]}_${suffix}`;
    }
  }
  params.usedNames?.add(chosenName.toLowerCase());

  const eraBase = Math.max(NEW_PLAYER_BASE_OVR, Math.round(params.baseOverall ?? NEW_PLAYER_BASE_OVR));
  const jitterOvr = (hOvr % 9) - 2; // -2..+6 (sempre >= 100)
  const targetOvr = clampPlayerAttr(Math.max(NEW_PLAYER_BASE_OVR, eraBase + jitterOvr));
  const attrs = buildCoachAttrs(targetOvr, style, `${fullSeed}:${chosenName}`);

  return {
    id: coachId(`${chosenName}:${params.seedKey}`),
    name: chosenName,
    country,
    age,
    style,
    attrs,
    titles: 0,
    wins: 0,
    losses: 0,
    contractSplits: 2 + (hContract % 3),
    salary: getCoachSalaryFromOvr(targetOvr),
    teamHistory: params.teamName ? [params.teamName] : [],
    real: params.real,
  };
}

/**
 * Garante que um time de LoL tenha um `headCoach` estruturado.
 * Em saves antigos (ex.: ano 2060 com elencos OVR 300+), calibra o coach inicial
 * ao patamar do elenco do clube para manter equilíbrio imediato.
 */
export function ensureTeamCoach(
  team: Team,
  fallbackRegion?: string,
  usedNames?: Set<string>,
): HeadCoach {
  if (team.headCoach) return capCoachToMaxOvr(team.headCoach);

  const starters = pickStarters(team.roster ?? []);
  const rosterAvg =
    starters.length > 0
      ? starters.reduce((s, p) => s + playerOverall(p), 0) / starters.length
      : NEW_PLAYER_BASE_OVR;
  const calibratedBase = Math.max(NEW_PLAYER_BASE_OVR, Math.round(rosterAvg));

  const realSeed = findRealCoachForTeam(team.name, team.tag);
  if (realSeed && !usedNames?.has(realSeed.name.toLowerCase())) {
    return generateCoach({
      region: team.region || fallbackRegion,
      seedKey: `real:${team.name}`,
      baseOverall: calibratedBase,
      usedNames,
      preferredName: realSeed.name,
      preferredCountry: realSeed.country,
      preferredStyle: realSeed.style,
      preferredAge: realSeed.age,
      real: true,
      teamName: team.name,
    });
  }

  return generateCoach({
    region: team.region || fallbackRegion,
    seedKey: `team:${team.name}:${team.tag}`,
    baseOverall: calibratedBase,
    usedNames,
    preferredName: team.coach?.trim() || undefined,
    teamName: team.name,
  });
}

/**
 * Higieniza saves antigos de LoL garantindo que CLUBES DIFERENTES nunca compartilhem
 * o mesmo Head Coach (ex.: bug antigo de substring que dava `Tabe` para Imperial/Talon/Vitality
 * e `Maokai` para Dignitas). Mantém o mesmo técnico para o mesmo clube entre liga local e internacionais.
 */
export function deduplicateChampionshipCoaches(championships: Championship[]): Championship[] {
  const realOwnerByCoachName = new Map<string, string>();
  for (const seed of REAL_HEAD_COACHES) {
    realOwnerByCoachName.set(seed.name.trim().toLowerCase(), seed.teamKeys[0]);
  }

  // Primeiro: escolhe 1 técnico legítimo único por clube (priorizando donos reais)
  const usedCoachNames = new Set<string>();
  const coachByClub = new Map<string, HeadCoach>();

  const clubCandidates: Array<{ clubKey: string; team: Team; region?: string }> = [];
  const seenClubs = new Set<string>();
  for (const c of championships) {
    if ((c.game ?? "lol") !== "lol") continue;
    for (const t of [...c.teams, ...(c.serieB?.teams ?? [])]) {
      const clubKey = t.name.trim().toLowerCase();
      if (!clubKey || seenClubs.has(clubKey)) continue;
      seenClubs.add(clubKey);
      clubCandidates.push({ clubKey, team: t, region: t.region || c.region });
    }
  }

  // Ordena para que donos reais reivindiquem seus próprios coaches primeiro
  clubCandidates.sort((a, b) => {
    const ra = findRealCoachForTeam(a.team.name, a.team.tag) ? 0 : 1;
    const rb = findRealCoachForTeam(b.team.name, b.team.tag) ? 0 : 1;
    return ra - rb || a.clubKey.localeCompare(b.clubKey);
  });

  for (const { clubKey, team, region } of clubCandidates) {
    const existing = team.headCoach ? capCoachToMaxOvr(team.headCoach) : null;
    if (existing) {
      const cNameKey = existing.name.trim().toLowerCase();
      const matchedReal = findRealCoachForTeam(team.name, team.tag);
      const isWrongRealClone =
        realOwnerByCoachName.has(cNameKey) &&
        (!matchedReal || matchedReal.name.trim().toLowerCase() !== cNameKey);

      if (!usedCoachNames.has(cNameKey) && !isWrongRealClone) {
        usedCoachNames.add(cNameKey);
        coachByClub.set(clubKey, existing);
        continue;
      }
    }

    // Sem coach ou duplicado/clonado de outro clube: gera um técnico único calibrado ao elenco do clube
    const starters = pickStarters(team.roster ?? []);
    const rosterAvg =
      starters.length > 0
        ? starters.reduce((s, p) => s + playerOverall(p), 0) / starters.length
        : existing
          ? coachOverall(existing)
          : NEW_PLAYER_BASE_OVR;
    const calibratedBase = Math.max(NEW_PLAYER_BASE_OVR, Math.round(rosterAvg));

    const realSeed = findRealCoachForTeam(team.name, team.tag);
    const uniqueCoach =
      realSeed && !usedCoachNames.has(realSeed.name.trim().toLowerCase())
        ? generateCoach({
            region,
            seedKey: `real:${team.name}`,
            baseOverall: calibratedBase,
            usedNames: usedCoachNames,
            preferredName: realSeed.name,
            preferredCountry: realSeed.country,
            preferredStyle: realSeed.style,
            preferredAge: realSeed.age,
            real: true,
            teamName: team.name,
          })
        : generateCoach({
            region,
            seedKey: `dedup:${team.name}:${team.tag}:${usedCoachNames.size}`,
            baseOverall: calibratedBase,
            usedNames: usedCoachNames,
            teamName: team.name,
          });
    coachByClub.set(clubKey, uniqueCoach);
  }

  // Aplica o mapa único de volta em todos os times de LoL (sem tocar em CS2!)
  const applyFix = (t: Team): Team => {
    const clubKey = t.name.trim().toLowerCase();
    const resolved = coachByClub.get(clubKey);
    if (!resolved) return t;
    if (
      t.headCoach &&
      t.headCoach.id === resolved.id &&
      t.headCoach.name === resolved.name &&
      t.coach === resolved.name
    ) {
      return t;
    }
    return {
      ...t,
      coach: resolved.name,
      headCoach: resolved,
    };
  };

  return championships.map((c) => {
    if ((c.game ?? "lol") !== "lol") return c;
    return {
      ...c,
      teams: c.teams.map(applyFix),
      serieB: c.serieB ? { ...c.serieB, teams: c.serieB.teams.map(applyFix) } : c.serieB,
    };
  });
}

export function getCoachSalaryFromOvr(ovr: number): number {
  const safe = Math.max(NEW_PLAYER_BASE_OVR, ovr);
  return Math.round(140 + (safe - 80) * 3.8);
}

export function getCoachSalary(coach: HeadCoach): number {
  return coach.salary ?? getCoachSalaryFromOvr(coachOverall(coach));
}

export function getCoachBuyout(coach: HeadCoach, isFreeAgent: boolean): number {
  if (isFreeAgent) return 0;
  const sal = getCoachSalary(coach);
  const splits = Math.max(1, coach.contractSplits ?? 2);
  return Math.round(sal * (0.7 + splits * 0.55));
}

/**
 * Evolui um Head Coach após uma partida decisiva (playoffs / internacional / final).
 */
export function applyCoachMatchOutcome(
  coach: HeadCoach | undefined,
  params: { won: boolean; isPlayoff: boolean; isIntl?: boolean; isFinal?: boolean },
): HeadCoach | undefined {
  if (!coach) return coach;
  const wins = (coach.wins ?? 0) + (params.won ? 1 : 0);
  const losses = (coach.losses ?? 0) + (params.won ? 0 : 1);
  let { draft, macro, development, leadership } = coach.attrs;

  if (params.won) {
    if (params.isPlayoff || params.isIntl) {
      draft += 1;
      macro += 1;
      leadership += 1;
    }
    if (params.isFinal) {
      draft += 1;
      macro += 1;
      leadership += 2;
    }
  } else if (params.isFinal) {
    leadership = Math.max(1, leadership - 1);
  }

  return {
    ...coach,
    wins,
    losses,
    attrs: {
      draft: clampPlayerAttr(draft),
      macro: clampPlayerAttr(macro),
      development: clampPlayerAttr(development),
      leadership: clampPlayerAttr(leadership),
    },
  };
}

/**
 * Evolui o Head Coach no recesso de fim de split:
 * - Envelhece +1 ano e decrementa contrato.
 * - Sobe atributos por campanha boa / playoffs / título; cai em crises / rebaixamento.
 * - Aposenta naturalmente entre 47–55 anos (compulsório aos 55+) e promove um novo técnico (>= 100 OVR).
 */
export function evolveTeamCoach(
  team: Team,
  ctx: {
    splitLabel: string;
    region?: string;
    winRate?: number | null;
    champion?: boolean;
    madePlayoffs?: boolean;
    relegated?: boolean;
    leagueAvgOvr?: number;
    usedCoachNames?: Set<string>;
  },
): {
  coach: HeadCoach;
  retiredCoach?: HeadCoach;
  news?: TransferNews;
} {
  const current = ensureTeamCoach(team, ctx.region);
  const nextAge = current.age + 1;
  const nextSplits = Math.max(0, (current.contractSplits ?? 2) - 1);
  let { draft, macro, development, leadership } = current.attrs;
  const titles = (current.titles ?? 0) + (ctx.champion ? 1 : 0);

  if (ctx.champion) {
    draft += 4;
    macro += 4;
    leadership += 4;
    development += 2;
  } else if (ctx.madePlayoffs) {
    draft += 2;
    macro += 2;
    leadership += 2;
    development += 1;
  } else if (ctx.relegated) {
    draft -= 2;
    macro -= 2;
    leadership -= 3;
  } else if (ctx.winRate != null) {
    if (ctx.winRate >= 0.58) {
      draft += 2;
      macro += 2;
      development += 1;
    } else if (ctx.winRate <= 0.32) {
      leadership -= 2;
      macro -= 1;
    }
  }

  // Estilo reforça o ponto forte natural na evolução
  if (current.style === "draft_genius") draft += 1;
  else if (current.style === "macro_master") macro += 1;
  else if (current.style === "talent_developer") development += 2;
  else if (current.style === "clutch_motivator") leadership += 1;
  else if (current.style === "aggressive_tempo") draft += 1;

  // Convergência suave de era se a liga já estiver muito acima (ex.: 2060)
  const eraRef = Math.max(NEW_PLAYER_BASE_OVR, ctx.leagueAvgOvr ?? NEW_PLAYER_BASE_OVR);
  const curOvr = coachOverall(current);
  if (eraRef - curOvr >= 12) {
    const pull = Math.min(4, Math.floor((eraRef - curOvr) / 6));
    draft += pull;
    macro += pull;
    development += pull;
    leadership += pull;
  }

  const evolved: HeadCoach = {
    ...current,
    age: nextAge,
    titles,
    contractSplits: nextSplits > 0 ? nextSplits : 2,
    attrs: {
      draft: clampPlayerAttr(draft),
      macro: clampPlayerAttr(macro),
      development: clampPlayerAttr(development),
      leadership: clampPlayerAttr(leadership),
    },
  };
  evolved.salary = getCoachSalaryFromOvr(coachOverall(evolved));

  // Aposentadoria natural de técnicos veteranos (47–55 anos)
  let retireChance = 0;
  if (nextAge >= 55) retireChance = 100;
  else if (nextAge >= 47) retireChance = (nextAge - 46) * 12;
  const roll = hashStr(`coach-retire:${current.id}:${ctx.splitLabel}:${nextAge}`) % 100;
  if (retireChance > 0 && roll < retireChance) {
    const replacement = generateCoach({
      region: team.region || ctx.region,
      seedKey: `replace:${ctx.splitLabel}:${team.id}:${current.id}`,
      baseOverall: Math.max(NEW_PLAYER_BASE_OVR, Math.round(eraRef * 0.92)),
      usedNames: ctx.usedCoachNames,
      teamName: team.name,
    });
    return {
      coach: replacement,
      retiredCoach: evolved,
      news: {
        id: uid(),
        headline: `COMISSÃO TÉCNICA: Coach ${evolved.name} (${nextAge}a, OVR ${coachOverall(evolved)}) se aposentou da ${team.name}. Novo técnico: ${replacement.name} (OVR ${coachOverall(replacement)}).`,
        fromTeam: team.name,
        toTeam: "Aposentado",
        playerIgn: evolved.name,
        role: "mid",
        kind: "retirement",
        date: new Date().toISOString(),
      },
    };
  }

  return { coach: evolved };
}

/**
 * Mercado autônomo de técnicos na entressafra:
 * Clubes da IA com campanha ruim (winRate <= 0.35) podem trocar de técnico buscando um nome mais forte.
 */
export function runCoachOffseasonMarket(params: {
  teams: Team[];
  records: Map<string, { winRate: number }>;
  region?: string;
  splitLabel: string;
  controlledClubName?: string;
  leagueAvgOvr: number;
}): { teams: Team[]; news: TransferNews[] } {
  const { teams, records, region, splitLabel, controlledClubName, leagueAvgOvr } = params;
  const skipKey = (controlledClubName ?? "").trim().toLowerCase();
  const usedNames = new Set<string>(
    teams.map((t) => t.headCoach?.name?.trim().toLowerCase()).filter((x): x is string => !!x),
  );
  const news: TransferNews[] = [];
  const nowIso = new Date().toISOString();

  const freePool = FREE_AGENT_COACH_SEEDS.filter(
    (s) => !usedNames.has(s.name.toLowerCase()),
  ).map((s) =>
    generateCoach({
      region,
      seedKey: `fa-coach:${splitLabel}:${s.name}`,
      baseOverall: Math.max(NEW_PLAYER_BASE_OVR, Math.round(leagueAvgOvr * 0.96)),
      preferredName: s.name,
      preferredCountry: s.country,
      preferredStyle: s.style,
      preferredAge: s.age,
      real: true,
    }),
  );

  let swaps = 0;
  const nextTeams = teams.map((t) => {
    if (swaps >= 3) return t;
    if (skipKey && t.name.trim().toLowerCase() === skipKey) return t;
    const rec = records.get(t.id);
    if (!rec || rec.winRate > 0.36) return t;

    const current = ensureTeamCoach(t, region);
    const curOvr = coachOverall(current);
    const h = hashStr(`fire-coach:${t.id}:${splitLabel}`) % 100;
    if (h >= 55) return t;

    // Procura um técnico livre melhor ou gera um novo nome promissor
    const betterIdx = freePool.findIndex((c) => coachOverall(c) >= curOvr + 2);
    const hired: HeadCoach =
      betterIdx >= 0
        ? {
            ...freePool.splice(betterIdx, 1)[0],
            teamHistory: [t.name],
          }
        : generateCoach({
            region: t.region || region,
            seedKey: `hire-coach:${splitLabel}:${t.id}`,
            baseOverall: Math.max(NEW_PLAYER_BASE_OVR, curOvr + 4),
            usedNames,
            teamName: t.name,
          });

    usedNames.add(hired.name.toLowerCase());
    swaps++;
    news.push({
      id: uid(),
      headline: `COACH: ${t.name} demitiu ${current.name} (OVR ${curOvr}) e contratou ${hired.name} (OVR ${coachOverall(hired)} · ${COACH_STYLE_META[hired.style].label})!`,
      fromTeam: "Agente Livre",
      toTeam: t.name,
      playerIgn: `Coach ${hired.name}`,
      role: "mid",
      kind: "signing",
      value: getCoachSalary(hired),
      date: nowIso,
    });

    return {
      ...t,
      coach: hired.name,
      headCoach: hired,
    };
  });

  return { teams: nextTeams, news };
}

export interface CoachMarketItem {
  coach: HeadCoach;
  overall: number;
  currentTeamName: string | null;
  isFree: boolean;
  salaryK: number;
  buyoutK: number;
  totalCostK: number;
}

/**
 * Lista técnicos disponíveis para contratação pelo usuário (agentes livres + técnicos de outros clubes).
 */
export function getAvailableCoachesForHire(params: {
  championships: Championship[];
  currentTeamName: string;
  region?: string;
  leagueAvgOvr?: number;
}): CoachMarketItem[] {
  const { championships, currentTeamName, region, leagueAvgOvr = NEW_PLAYER_BASE_OVR } = params;
  const normCurrent = currentTeamName.trim().toLowerCase();
  const seen = new Set<string>();
  const items: CoachMarketItem[] = [];

  // 1) Técnicos empregados em outros clubes de LoL
  for (const c of championships) {
    if ((c.game ?? "lol") !== "lol") continue;
    for (const t of [...c.teams, ...(c.serieB?.teams ?? [])]) {
      const tNorm = t.name.trim().toLowerCase();
      const hc = ensureTeamCoach(t, c.region);
      const cKey = hc.name.trim().toLowerCase();
      if (tNorm === normCurrent) {
        seen.add(cKey);
        continue;
      }
      if (seen.has(cKey)) continue;
      seen.add(cKey);
      const salaryK = getCoachSalary(hc);
      const buyoutK = getCoachBuyout(hc, false);
      items.push({
        coach: hc,
        overall: coachOverall(hc),
        currentTeamName: t.name,
        isFree: false,
        salaryK,
        buyoutK,
        totalCostK: salaryK + buyoutK,
      });
    }
  }

  // 2) Técnicos livres (pool real + calibrados para a era atual)
  const eraRef = Math.max(NEW_PLAYER_BASE_OVR, Math.round(leagueAvgOvr));
  for (const seed of FREE_AGENT_COACH_SEEDS) {
    const key = seed.name.trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const coach = generateCoach({
      region,
      seedKey: `market-fa:${seed.name}:${Math.floor(eraRef / 25)}`,
      baseOverall: eraRef,
      preferredName: seed.name,
      preferredCountry: seed.country,
      preferredStyle: seed.style,
      preferredAge: seed.age,
      real: true,
    });
    const salaryK = getCoachSalary(coach);
    items.push({
      coach,
      overall: coachOverall(coach),
      currentTeamName: null,
      isFree: true,
      salaryK,
      buyoutK: 0,
      totalCostK: salaryK,
    });
  }

  return items.sort((a, b) => b.overall - a.overall || a.totalCostK - b.totalCostK);
}

/**
 * Calcula o multiplicador de evolução de jogadores/Academy concedido pelo Head Coach.
 * Um técnico "Formador de Talentos" ou com alto atributo `development` acelera evolução visivelmente!
 */
export function coachDevelopmentBonus(coach?: HeadCoach | null): number {
  if (!coach) return 0;
  const dev = coach.attrs.development;
  const baseBonus = dev >= 220 ? 3 : dev >= 140 ? 2 : dev >= 108 ? 1 : 0;
  const styleBonus = coach.style === "talent_developer" ? 2 : 0;
  return baseBonus + styleBonus;
}
