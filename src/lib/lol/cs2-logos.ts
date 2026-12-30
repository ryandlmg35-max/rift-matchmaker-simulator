import { getOfficialLogo } from "./official-logos";

/**
 * Logos oficiais exclusivas de CS2 hospedadas localmente em `public/logos/cs2/`
 * para evitar quebras/404 do proxy externo em imagens da Liquipedia e manter
 * isolamento completo em relação às logos de League of Legends.
 */
const CS2_ONLY_LOGOS: Record<string, string> = {
  "1win": "/logos/cs2/1win.png",
  "1WIN": "/logos/cs2/1win.png",
  "2Game": "/logos/cs2/2game.png",
  "2G": "/logos/cs2/2game.png",
  "500": "/logos/cs2/500.png",
  "9 Pandas": "/logos/cs2/9-pandas.png",
  "9P": "/logos/cs2/9-pandas.png",
  "9INE": "/logos/cs2/9ine.png",
  "9z": "/logos/cs2/9z.png",
  "9Z": "/logos/cs2/9z.png",
  "9z Team": "/logos/cs2/9z.png",
  "Alliance": "/logos/cs2/alliance.png",
  "ALL": "/logos/cs2/alliance.png",
  "Alter Ego": "/logos/cs2/alter-ego.png",
  "AE": "/logos/cs2/alter-ego.png",
  "ALTERNATE aTTaX": "/logos/cs2/alternate-attax.png",
  "ATN": "/logos/cs2/alternate-attax.png",
  "AMKAL": "/logos/cs2/amkal.png",
  "AMK": "/logos/cs2/amkal.png",
  "Apeks": "/logos/cs2/apeks.png",
  "APK": "/logos/cs2/apeks.png",
  "ATOX": "/logos/cs2/atox.png",
  "Aurora": "/logos/cs2/aurora.png",
  "Aurora Gaming": "/logos/cs2/aurora.png",
  "AUR": "/logos/cs2/aurora.png",
  "B8": "/logos/cs2/b8.png",
  "BESTIA": "/logos/cs2/bestia.png",
  "BST": "/logos/cs2/bestia.png",
  "BetBoom": "/logos/cs2/betboom.png",
  "BetBoom Team": "/logos/cs2/betboom.png",
  "BB": "/logos/cs2/betboom.png",
  "BIG": "/logos/cs2/big.png",
  "BLEED": "/logos/cs2/bleed.png",
  "BLD": "/logos/cs2/bleed.png",
  "BOSS": "/logos/cs2/boss.png",
  "Bounty Hunters": "/logos/cs2/bounty-hunters.png",
  "BH": "/logos/cs2/bounty-hunters.png",
  "CASE": "/logos/cs2/case.png",
  "Case Esports": "/logos/cs2/case.png",
  "Chinggis Warriors": "/logos/cs2/chinggis-warriors.png",
  "CW": "/logos/cs2/chinggis-warriors.png",
  "CYBERSHOKE": "/logos/cs2/cybershoke.png",
  "CYB": "/logos/cs2/cybershoke.png",
  "Dusty Roots": "/logos/cs2/dusty-roots.png",
  "DR": "/logos/cs2/dusty-roots.png",
  "Dynamo Eclot": "/logos/cs2/dynamo-eclot.png",
  "ECL": "/logos/cs2/dynamo-eclot.png",
  "ECSTATIC": "/logos/cs2/ecstatic.png",
  "ECS": "/logos/cs2/ecstatic.png",
  "Elevate": "/logos/cs2/elevate.png",
  "ELV": "/logos/cs2/elevate.png",
  "ENCE": "/logos/cs2/ence.png",
  "Endpoint": "/logos/cs2/endpoint.png",
  "END": "/logos/cs2/endpoint.png",
  "Eyeballers": "/logos/cs2/eyeballers.png",
  "EYE": "/logos/cs2/eyeballers.png",
  "FLUFFY AIMERS": "/logos/cs2/fluffy-aimers.png",
  "FA": "/logos/cs2/fluffy-aimers.png",
  "FORZE": "/logos/cs2/forze.png",
  "FRZ": "/logos/cs2/forze.png",
  "FUT": "/logos/cs2/fut.png",
  "FUT Esports": "/logos/cs2/fut.png",
  "Galorys": "/logos/cs2/galorys.png",
  "GAL": "/logos/cs2/galorys.png",
  "GamerLegion": "/logos/cs2/gamerlegion.png",
  "GL": "/logos/cs2/gamerlegion.png",
  "Gods Reign": "/logos/cs2/gods-reign.png",
  "GR": "/logos/cs2/gods-reign.png",
  "Guild Eagles": "/logos/cs2/guild-eagles.png",
  "GE": "/logos/cs2/guild-eagles.png",
  "GUN5": "/logos/cs2/gun5.png",
  "Housebets": "/logos/cs2/housebets.png",
  "HB": "/logos/cs2/housebets.png",
  "inSanitY": "/logos/cs2/insanity.png",
  "INS": "/logos/cs2/insanity.png",
  "Into The Breach": "/logos/cs2/into-the-breach.png",
  "ITB": "/logos/cs2/into-the-breach.png",
  "JiJieHao": "/logos/cs2/jijiehao.png",
  "JJH": "/logos/cs2/jijiehao.png",
  "Johnny Speeds": "/logos/cs2/johnny-speeds.png",
  "JS": "/logos/cs2/johnny-speeds.png",
  "KRÜ": "/logos/cs2/kru.png",
  "KRU": "/logos/cs2/kru.png",
  "LAG": "/logos/cs2/lag.png",
  "Lynn Vision": "/logos/cs2/lynn-vision.png",
  "LVG": "/logos/cs2/lynn-vision.png",
  "M80": "/logos/cs2/m80.png",
  "Metizport": "/logos/cs2/metizport.png",
  "MTZ": "/logos/cs2/metizport.png",
  "Mindfreak": "/logos/cs2/mindfreak.png",
  "MF": "/logos/cs2/mindfreak.png",
  "Monte": "/logos/cs2/monte.png",
  "MNT": "/logos/cs2/monte.png",
  "Mythic": "/logos/cs2/mythic.png",
  "MYT": "/logos/cs2/mythic.png",
  "Nemiga": "/logos/cs2/nemiga.png",
  "Nemiga Gaming": "/logos/cs2/nemiga.png",
  "NEM": "/logos/cs2/nemiga.png",
  "Nouns": "/logos/cs2/nouns.png",
  "NNS": "/logos/cs2/nouns.png",
  "ODDIK": "/logos/cs2/oddik.png",
  "ODK": "/logos/cs2/oddik.png",
  "Partizan": "/logos/cs2/partizan.png",
  "PTZ": "/logos/cs2/partizan.png",
  "Party Astronauts": "/logos/cs2/party-astronauts.png",
  "PA": "/logos/cs2/party-astronauts.png",
  "Passion UA": "/logos/cs2/passion-ua.png",
  "PUA": "/logos/cs2/passion-ua.png",
  "Permitta": "/logos/cs2/permitta.png",
  "PRM": "/logos/cs2/permitta.png",
  "Rare Atom": "/logos/cs2/rare-atom.png",
  "RA": "/logos/cs2/rare-atom.png",
  "Rebels": "/logos/cs2/rebels.png",
  "RBL": "/logos/cs2/rebels.png",
  "Rooster": "/logos/cs2/rooster.png",
  "RST": "/logos/cs2/rooster.png",
  "RUSH B": "/logos/cs2/rush-b.png",
  "RUSH": "/logos/cs2/rush-b.png",
  "Sangal": "/logos/cs2/sangal.png",
  "SNG": "/logos/cs2/sangal.png",
  "Sashi": "/logos/cs2/sashi.png",
  "SAS": "/logos/cs2/sashi.png",
  "SAW": "/logos/cs2/saw.png",
  "Sharks": "/logos/cs2/sharks.png",
  "Sharks Esports": "/logos/cs2/sharks.png",
  "SHK": "/logos/cs2/sharks.png",
  "Sinners": "/logos/cs2/sinners.png",
  "SIN": "/logos/cs2/sinners.png",
  "Solid": "/logos/cs2/solid.png",
  "SLD": "/logos/cs2/solid.png",
  "Sprout": "/logos/cs2/sprout.png",
  "SPRT": "/logos/cs2/sprout.png",
  "Take Flyte": "/logos/cs2/take-flyte.png",
  "TF": "/logos/cs2/take-flyte.png",
  "Talon": "/logos/cs2/talon.png",
  "TLN": "/logos/cs2/talon.png",
  "The Huns": "/logos/cs2/the-huns.png",
  "HUNS": "/logos/cs2/the-huns.png",
  "The MongolZ": "/logos/cs2/the-mongolz.png",
  "MongolZ": "/logos/cs2/the-mongolz.png",
  "MGLZ": "/logos/cs2/the-mongolz.png",
  "TYLOO": "/logos/cs2/tyloo.png",
  "TYL": "/logos/cs2/tyloo.png",
  "Vantage": "/logos/cs2/vantage.png",
  "VNT": "/logos/cs2/vantage.png",
  "W7M": "/logos/cs2/w7m.png",
  "Wildcard": "/logos/cs2/wildcard.png",
  "WC": "/logos/cs2/wildcard.png",
  "Yawara": "/logos/cs2/yawara.png",
  "YAW": "/logos/cs2/yawara.png",
  "Zero Tenacity": "/logos/cs2/zero-tenacity.png",
  "ZT": "/logos/cs2/zero-tenacity.png",
};

const normalize = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");

const exactLogos = new Map(
  Object.entries(CS2_ONLY_LOGOS).map(([name, url]) => [normalize(name), url]),
);

/** Resolve logos oficiais de times de CS2 com prioridade total para os escudos locais de CS2. */
export function getCs2OfficialLogo(name?: string | null, tag?: string | null): string | undefined {
  const exact =
    (name ? exactLogos.get(normalize(name)) : undefined) ??
    (tag ? exactLogos.get(normalize(tag)) : undefined);
  return exact ?? getOfficialLogo(name, tag);
}

/** Resolve logos oficiais de torneios de CS2 (IEM, PGL, ESL Pro League, BLAST). */
export function getCs2TournamentLogo(name?: string | null): string | undefined {
  const n = (name ?? "").trim().toLowerCase();
  if (!n) return undefined;
  if (/\biem\b|intel extreme masters/.test(n)) return "/logos/cs2/tourney-iem.png";
  if (/\bpgl\b/.test(n)) return "/logos/cs2/tourney-pgl.png";
  if (/\besl\b|pro league/.test(n)) return "/logos/cs2/tourney-esl.png";
  if (/\bblast\b/.test(n)) return "/logos/cs2/tourney-blast.png";
  if (/\bmajor\b/.test(n)) return "/logos/major-logo.png";
  return undefined;
}
