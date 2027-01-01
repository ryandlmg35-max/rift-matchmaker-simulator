import type { CareerLedger, Championship } from "./types";
import { isInternationalTournamentName } from "./international";
import { LOCAL_REGIONS } from "./local-teams";
import { CS2_ALL_TEAMS_DB } from "./cs2-seed";

function isIntlChampionship(c: Championship): boolean {
  if (c.internationalLevel === "major" || c.internationalLevel === "minor") return true;
  if (c.isInternational === true) return true;
  if (c.internationalLevel === "none" || c.isInternational === false) return false;
  return (
    /internacional|international|global|world|mundial/i.test(c.region ?? "") ||
    isInternationalTournamentName(c.name ?? "")
  );
}

const IGNORED_GENERIC_REGIONS = new Set([
  "INTERNACIONAL",
  "INTERNATIONAL",
  "GLOBAL",
  "WORLD",
  "WORLDS",
  "MSI",
  "MUNDIAL",
]);

/**
 * Converte um nome/sigla de região ou país (ex.: "CBLOL", "BR", "LCK", "LPL", "LEC", "LCS", "LCP", "VN")
 * no código de bandeira aceito por `<CountryFlag />`.
 */
export function resolveRegionToFlagCode(rawRegion?: string | null): string | null {
  const r = (rawRegion ?? "").trim().toUpperCase();
  if (!r || IGNORED_GENERIC_REGIONS.has(r)) return null;

  if (r.includes("CBLOL") || r === "BR" || r.includes("BRASIL") || r.includes("BRAZIL") || r.includes("LTA SOUTH") || r === "SA") {
    return "BR";
  }
  if (r.includes("LCK") || r === "KR" || r.includes("KOREA") || r.includes("COREIA")) {
    return "KR";
  }
  if (r.includes("LPL") || r === "CN" || r.includes("CHINA")) {
    return "CN";
  }
  if (r.includes("LEC") || r === "EU" || r.includes("EMEA") || r.includes("EUROP")) {
    return "EU";
  }
  if (r.includes("LCS") || r === "NA" || r === "US" || r === "USA" || r.includes("LTA NORTH")) {
    return "US";
  }
  if (
    r.includes("LCP") ||
    r.includes("PCS") ||
    r.includes("APAC") ||
    r.includes("PACIFIC") ||
    r.includes("PACÍFICO") ||
    r === "OCE" ||
    r === "ASIA"
  ) {
    return "PCS";
  }
  if (r.includes("VCS")) return "VN";
  if (r.includes("LJL")) return "JP";
  if (r.includes("TCL")) return "TR";
  if (r.includes("LLA") || r.includes("LATAM")) return "AR";
  if (r === "CIS") return "RU";
  if (r.length === 2 && /^[A-Z]{2}$/.test(r)) return r;
  return null;
}

/**
 * Constrói um mapa `teamNameLower -> flagCode` priorizando a liga doméstica atual do clube,
 * com fallback para torneios internacionais, carreira histórica e catálogo oficial de ligas.
 */
export function buildTeamFlagLookup(params: {
  championships: Championship[];
  career?: CareerLedger;
  game?: "lol" | "cs2";
}): Map<string, string> {
  const { championships, career, game = "lol" } = params;
  const domesticMap = new Map<string, string>();
  const fallbackMap = new Map<string, string>();

  for (const c of championships) {
    if ((c.game ?? "lol") !== game) continue;
    const isDomestic = !isIntlChampionship(c);
    const champFlag = isDomestic ? resolveRegionToFlagCode(c.region || c.name) : null;
    const pool = [...c.teams, ...(c.serieB?.teams ?? []), ...(c.formerTeams ?? [])];
    for (const t of pool) {
      const k = t.name.trim().toLowerCase();
      if (!k) continue;
      const teamFlag =
        resolveRegionToFlagCode(t.originRegion ?? t.region) ?? champFlag;
      if (!teamFlag) continue;
      if (isDomestic) {
        if (!domesticMap.has(k)) domesticMap.set(k, teamFlag);
      } else if (!fallbackMap.has(k)) {
        fallbackMap.set(k, teamFlag);
      }
    }
  }

  const careerTable = career?.[game] ?? {};
  for (const [key, entry] of Object.entries(careerTable)) {
    const k = (entry.name || key).trim().toLowerCase();
    if (!k || domesticMap.has(k) || fallbackMap.has(k)) continue;
    const flag = resolveRegionToFlagCode(entry.region);
    if (flag) fallbackMap.set(k, flag);
  }

  if (game === "cs2") {
    for (const spec of CS2_ALL_TEAMS_DB) {
      const k = spec.name.trim().toLowerCase();
      if (!k) continue;
      // Determina o país predominante do elenco oficial de CS2 (ex.: FURIA -> BR, MongolZ -> MN, NAVI -> UA, Spirit -> RU)
      const counts = new Map<string, number>();
      for (const p of spec.players) {
        const cc = (p.country ?? "").trim().toUpperCase();
        if (cc.length === 2) counts.set(cc, (counts.get(cc) ?? 0) + 1);
      }
      let bestCountry: string | null = null;
      let bestCount = 0;
      for (const [cc, cnt] of counts) {
        if (cnt > bestCount) {
          bestCount = cnt;
          bestCountry = cc;
        }
      }
      // Se elenco é internacional (sem maioria >= 2 do mesmo país) e a região é EU, usa bandeira da UE
      const cs2Flag =
        bestCountry && bestCount >= 2
          ? bestCountry
          : resolveRegionToFlagCode(spec.region) ?? bestCountry;
      if (cs2Flag) {
        domesticMap.set(k, cs2Flag);
      }
    }
  } else if (game === "lol") {
    for (const reg of LOCAL_REGIONS) {
      const regFlag = resolveRegionToFlagCode(reg.id);
      for (const t of reg.teams) {
        const k = t.name.trim().toLowerCase();
        if (!k || domesticMap.has(k) || fallbackMap.has(k)) continue;
        const flag = resolveRegionToFlagCode(t.region) ?? regFlag;
        if (flag) fallbackMap.set(k, flag);
      }
    }
  }

  const merged = new Map<string, string>(fallbackMap);
  for (const [k, v] of domesticMap) {
    merged.set(k, v);
  }
  return merged;
}

/**
 * Resolve o código de bandeira para um time pelo nome e/ou região explícita.
 */
export function resolveTeamFlag(
  teamName: string,
  lookup: Map<string, string>,
  explicitRegion?: string | null,
): string | null {
  const key = teamName.trim().toLowerCase();
  return lookup.get(key) ?? resolveRegionToFlagCode(explicitRegion) ?? null;
}
