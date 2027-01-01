import type { CareerLedger, Championship, GameId, Player, PlayerRole, Team, TransferNews } from "./types";
import { uid } from "./generate";
import { appendPlayerTeamHistory, clampPlayerAttr, ensureRoster, generateAcademyRookie, getResolvedAttrs, NEW_PLAYER_BASE_OVR, pickStarters, playerOverall } from "./players";
import { getOfficialRegionRanking, normalizeRegion } from "./international";
import {
  checkPlayerHardBlockers,
  computeExpectedSquadRole,
  negotiateAiTransfer,
  resolveCompetingOffers,
  toNegotiationClubFromSim,
  toNegotiationPlayerFromSim,
  type WindowContext,
} from "./negotiation-engine";

// ---------------------------------------------------------------------------
// Sistema Financeiro e Teto Salarial (Economia de Esports)
// ---------------------------------------------------------------------------

export type FinancialTier = "superteam" | "rich" | "mid" | "budget";

/**
 * Retorna o tier financeiro da região no simulador.
 * As TOP 2 regiões no Ranking Regional Oficial do Hall da Fama são as regiões Major / Superteam!
 */
export function getRegionFinancialTier(
  regionRaw?: string,
  career?: CareerLedger,
  game: GameId = "lol",
): FinancialTier {
  const norm = normalizeRegion(regionRaw ?? "");
  const ranking = getOfficialRegionRanking(career, game);
  const entry = ranking.find((r) => r.region === norm);
  const rank = entry ? entry.rank : 99;

  if (rank <= 2) return "superteam"; // Top 2 do Ranking Regional = Major
  if (rank <= 4) return "rich";      // #3 e #4
  if (rank <= 6) return "mid";       // #5 e #6
  return "budget";
}

/** Teto orçamentário anual base da equipe (em milhares de dólares) */
export function getTeamBaseBudget(
  team: Team,
  regionRaw?: string,
  isChampion = false,
  isSerieB = false,
  career?: CareerLedger,
  game: GameId = "lol",
): number {
  if (team.budget && team.budget > 0) return team.budget;

  const tier = getRegionFinancialTier(team.region || regionRaw, career, game);
  let base = 1000;

  switch (tier) {
    case "superteam":
      base = 3200; // Top 2 do Ranking (Major): $3.2M base
      break;
    case "rich":
      base = 2200; // #3-#4: $2.2M base
      break;
    case "mid":
      base = 1100; // #5-#6: $1.1M base
      break;
    case "budget":
      base = 650;
      break;
  }

  // Patrocínio de dinastia por MÉRITO REAL (3+ títulos no save), sem favorecer clubes fixos pelo nome
  const careerTitles = career?.[game]?.[team.name.trim().toLowerCase()]?.titles ?? 0;
  if (careerTitles >= 3) base += 500;

  // Bônus por título recente
  if (isChampion) base += 350;

  // Penalidade de 2ª divisão
  if (isSerieB) base = Math.round(base * 0.72);
  // Impacto real da receita fixa anual:
  // Parceiras/Série A (200M/ano ≈ 17M/mês): 1.22x;
  // Vagas Abertas (96M/ano ≈ 8M/mês): 1.14x;
  // Paraquedas (5M): 1.10x; Série B comum (2M): 1.05x.
  if (typeof team.monthlyRevenueM === "number") {
    if (team.monthlyRevenueM >= 15) {
      base = Math.round(base * 1.22);
    } else if (team.monthlyRevenueM >= 7) {
      base = Math.round(base * 1.14);
    } else if (team.monthlyRevenueM >= 5 && isSerieB) {
      base = Math.round(base * 1.10);
    } else if (team.monthlyRevenueM >= 2 && isSerieB) {
      base = Math.round(base * 1.05);
    }
  }

  return base;
}

/**
 * Salário anual estimado de um jogador (em K dólares).
 * Jogadores vindos das 2 melhores regiões do ranking mundial possuem custo salarial muito maior
 * se contratados por ligas de escalões inferiores (taxa de importação, moradia, moeda forte).
 */
export function getPlayerSalary(
  player: Player,
  teamRegionRaw?: string,
  career?: CareerLedger,
  game: GameId = "lol",
): number {
  if (typeof player.salary === "number" && player.salary > 0) {
    return Math.round(player.salary);
  }
  const attrs = getResolvedAttrs(player.attrs, player.ign, player.role, player.country, player.age);
  const overall = Math.round(
    attrs.mechanics * 0.35 +
      attrs.gameIq * 0.25 +
      attrs.clutch * 0.15 +
      attrs.mentality * 0.15 +
      attrs.intlExperience * 0.1,
  );

  let baseSalary = 60;
  if (overall >= 100) baseSalary = 850 + Math.round((overall - 100) * 11); // escala suave em saves sem teto (100..220+)
  else if (overall >= 90) baseSalary = 500 + (overall - 90) * 35; // 500k - 850k
  else if (overall >= 84) baseSalary = 280 + (overall - 84) * 30; // 280k - 460k
  else if (overall >= 78) baseSalary = 160 + (overall - 78) * 18; // 160k - 260k
  else if (overall >= 70) baseSalary = 90 + (overall - 70) * 8; // 90k - 150k
  else baseSalary = 45 + Math.max(0, overall - 50) * 2; // 45k - 85k

  // Identifica dinamicamente quais são os países das 2 melhores regiões do ranking do save:
  const ranking = getOfficialRegionRanking(career, game);
  const top2Regions = ranking.filter((r) => r.isTop2).map((r) => r.region);

  const majorCountries = new Set<string>();
  for (const reg of top2Regions) {
    if (reg === "LCK") majorCountries.add("KR");
    else if (reg === "LPL") majorCountries.add("CN");
    else if (reg === "CBLOL") majorCountries.add("BR");
    else if (reg === "LEC") ["EU", "FR", "DE", "ES", "DK", "SE", "PL", "GB"].forEach((c) => majorCountries.add(c));
    else if (reg === "LCS") ["US", "CA"].forEach((c) => majorCountries.add(c));
    else if (reg === "LCP") ["TW", "HK", "VN", "SG", "PH"].forEach((c) => majorCountries.add(c));
  }

  const playerCountry = (player.country ?? "").toUpperCase();
  const teamRegNorm = normalizeRegion(teamRegionRaw ?? "");
  const isTeamInTop2 = top2Regions.includes(teamRegNorm);
  const isPlayerFromTop2 = majorCountries.has(playerCountry);

  if (isPlayerFromTop2 && !isTeamInTop2) {
    // Para um time de região que não está no Top 2, importar jogador de região elite custa 60% a mais!
    baseSalary = Math.round(baseSalary * 1.6);
  }

  return baseSalary;
}

/**
 * Splits restantes no contrato atual de um jogador.
 * Se não houver valor explícito, atribui deterministicamente 1 a 3 splits
 * para evitar que todo mundo fique livre ou saia do nada ao mesmo tempo.
 */
export function getPlayerContractSplits(player: Player): number {
  if (typeof player.contractSplits === "number") {
    return Math.max(0, Math.round(player.contractSplits));
  }
  const key = `${player.ign}|${player.role}`;
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) | 0;
  return 1 + (Math.abs(h) % 3); // 1, 2 ou 3 splits
}

/**
 * Multa rescisória (buyout) em K dólares para tirar um jogador sob contrato.
 * Em fim de contrato (0 splits), a multa é zero.
 */
export function getPlayerBuyout(
  player: Player,
  teamRegionRaw?: string,
  career?: CareerLedger,
  game: GameId = "lol",
): number {
  const splits = getPlayerContractSplits(player);
  if (splits <= 0) return 0;
  const salary = getPlayerSalary(player, teamRegionRaw, career, game);
  const subFactor = player.sub ? 0.45 : 1;
  return Math.round(salary * (0.75 + splits * 0.6) * subFactor);
}

/** País nativo correspondente à região */
export function getNativeCountryForRegion(regionRaw?: string): string {
  const r = (regionRaw ?? "").toUpperCase();
  if (["CBLOL", "BR"].includes(r)) return "BR";
  if (["LCK", "KR"].includes(r)) return "KR";
  if (["LPL", "CN"].includes(r)) return "CN";
  if (["LCS", "NA"].includes(r)) return "US";
  if (["LEC", "EU"].includes(r)) return "EU";
  if (["LCP", "PCS"].includes(r)) return "TW";
  return "BR";
}

/** Verifica se um jogador é considerado estrangeiro (import) naquela liga */
/** Limite oficial de estrangeiros (imports) titulares por time: padrão 2 (ou decreto da Riot Global). */
export function getEffectiveImportCap(career?: CareerLedger): number {
  const cap = career?.riotGlobal?.importCap;
  return typeof cap === "number" && cap >= 0 ? cap : 2;
}

export function isPlayerImport(player: Player, teamRegionRaw?: string): boolean {
  const native = getNativeCountryForRegion(teamRegionRaw);
  const pCountry = (player.country ?? "").toUpperCase();
  if (!pCountry) return false;
  if (native === "US" && ["US", "CA"].includes(pCountry)) return false;
  if (native === "EU" && ["EU", "FR", "DE", "ES", "DK", "SE", "PL", "GB"].includes(pCountry))
    return false;
  if (native === "TW" && ["TW", "HK", "VN", "SG", "PH"].includes(pCountry)) return false;
  return pCountry !== native;
}

export interface LocalIdentityStatus {
  importsCount: number;
  level: "strong" | "divided" | "crisis";
  label: string;
  description: string;
  cultureDelta: number;
  sponsorMult: number;
}

/**
 * Avalia o impacto de identidade local e torcida conforme a quantidade de imports titulares.
 * 0–2 imports: identidade local preservada.
 * 3 imports: torcida dividida (-cultura e -apoio local).
 * 4–5 imports: crise de identidade local (perda relevante de torcida/engajamento local).
 */
export function getLocalIdentityStatus(
  starters: Player[],
  teamRegionRaw?: string,
): LocalIdentityStatus {
  const importsCount = starters.filter((p) => isPlayerImport(p, teamRegionRaw)).length;
  if (importsCount >= 4) {
    return {
      importsCount,
      level: "crisis",
      label: "Crise de Identidade",
      description: `${importsCount} estrangeiros titulares — torcida local se afastando por falta de raízes na região.`,
      cultureDelta: -8,
      sponsorMult: 0.85,
    };
  }
  if (importsCount === 3) {
    return {
      importsCount,
      level: "divided",
      label: "Identidade Dividida",
      description: `3 estrangeiros titulares — parte da torcida critica a perda de identidade local.`,
      cultureDelta: -4,
      sponsorMult: 0.94,
    };
  }
  return {
    importsCount,
    level: "strong",
    label: "Identidade Local",
    description: "Elenco com forte identificação com a torcida da liga local.",
    cultureDelta: 0,
    sponsorMult: 1,
  };
}

// ---------------------------------------------------------------------------
// Pool Global de Agentes Livres Reais (Separados por Região)
// ---------------------------------------------------------------------------

/** Nomes genéricos antigos que eram clonados entre várias ligas — removidos automaticamente na hidratação */
export const LEGACY_FICTIONAL_FREE_AGENTS = new Set([
  "zephyr",
  "predator",
  "horizon",
  "shadowaim",
  "colossus",
  "valkyrie",
  "titanclaw",
  "krypton",
  "vortex",
  "solari",
  "nightfall",
  "sparky",
  "bould",
  "raptor",
  "misty",
]);

export function isLegacyClonedPlayer(p: Player, teamName = ""): boolean {
  const norm = p.ign.trim().toLowerCase();
  if (LEGACY_FICTIONAL_FREE_AGENTS.has(norm)) return true;
  // O antigo pool tinha um "Aegis" fictício (Support, KR, 86 OVR) que entrava em todas as ligas;
  // o Aegis real é Jungler BR (RED Canids).
  if (norm === "aegis" && (p.role === "support" || p.country === "KR")) {
    return true;
  }
  return false;
}

export const GLOBAL_FREE_AGENT_POOL: Omit<Player, "id">[] = [
  // LCK / Coreia do Sul (Jogadores reais disponíveis no mercado)
  {
    ign: "Rascal",
    real: "Kim Kwang-hee",
    role: "top",
    country: "KR",
    age: 26,
    attrs: { mechanics: 79, gameIq: 81, clutch: 78, mentality: 80, intlExperience: 65 },
  },
  {
    ign: "Croco",
    real: "Kim Dong-beom",
    role: "jungle",
    country: "KR",
    age: 24,
    attrs: { mechanics: 80, gameIq: 79, clutch: 78, mentality: 77, intlExperience: 55 },
  },
  {
    ign: "Fate",
    real: "Yoo Su-hyeok",
    role: "mid",
    country: "KR",
    age: 24,
    attrs: { mechanics: 80, gameIq: 81, clutch: 77, mentality: 79, intlExperience: 50 },
  },
  {
    ign: "Teddy",
    real: "Park Jin-seong",
    role: "adc",
    country: "KR",
    age: 26,
    attrs: { mechanics: 82, gameIq: 81, clutch: 80, mentality: 82, intlExperience: 68 },
  },
  {
    ign: "Effort",
    real: "Lee Sang-ho",
    role: "support",
    country: "KR",
    age: 24,
    attrs: { mechanics: 77, gameIq: 80, clutch: 76, mentality: 78, intlExperience: 60 },
  },

  // LPL / China
  {
    ign: "Cube",
    real: "Dai Yi",
    role: "top",
    country: "CN",
    age: 22,
    attrs: { mechanics: 79, gameIq: 78, clutch: 77, mentality: 77, intlExperience: 45 },
  },
  {
    ign: "Meteor",
    real: "Zeng Guo-Hao",
    role: "jungle",
    country: "CN",
    age: 24,
    attrs: { mechanics: 80, gameIq: 80, clutch: 78, mentality: 79, intlExperience: 45 },
  },
  {
    ign: "Angel",
    real: "Xiang Tao",
    role: "mid",
    country: "CN",
    age: 24,
    attrs: { mechanics: 80, gameIq: 81, clutch: 79, mentality: 80, intlExperience: 68 },
  },
  {
    ign: "Lwx",
    real: "Lin Wei-Xiang",
    role: "adc",
    country: "CN",
    age: 26,
    attrs: { mechanics: 80, gameIq: 80, clutch: 81, mentality: 80, intlExperience: 75 },
  },
  {
    ign: "Mark",
    real: "Ling Xu",
    role: "support",
    country: "CN",
    age: 25,
    attrs: { mechanics: 78, gameIq: 81, clutch: 78, mentality: 79, intlExperience: 60 },
  },

  // LEC / Europa
  {
    ign: "Wunder",
    real: "Martin Hansen",
    role: "top",
    country: "EU",
    age: 26,
    attrs: { mechanics: 78, gameIq: 82, clutch: 80, mentality: 81, intlExperience: 78 },
  },
  {
    ign: "Markoon",
    real: "Mark van Woerkom",
    role: "jungle",
    country: "EU",
    age: 22,
    attrs: { mechanics: 78, gameIq: 77, clutch: 75, mentality: 76, intlExperience: 40 },
  },
  {
    ign: "Abbedagge",
    real: "Felix Braun",
    role: "mid",
    country: "EU",
    age: 25,
    attrs: { mechanics: 78, gameIq: 79, clutch: 76, mentality: 77, intlExperience: 55 },
  },
  {
    ign: "Crownie",
    real: "Juš Marušič",
    role: "adc",
    country: "EU",
    age: 26,
    attrs: { mechanics: 79, gameIq: 79, clutch: 78, mentality: 78, intlExperience: 52 },
  },
  {
    ign: "Trymbi",
    real: "Adrian Trybus",
    role: "support",
    country: "EU",
    age: 24,
    attrs: { mechanics: 78, gameIq: 80, clutch: 78, mentality: 77, intlExperience: 62 },
  },

  // LCS / América do Norte
  {
    ign: "Licorice",
    real: "Eric Ritchie",
    role: "top",
    country: "US",
    age: 26,
    attrs: { mechanics: 77, gameIq: 80, clutch: 78, mentality: 80, intlExperience: 65 },
  },
  {
    ign: "Spica",
    real: "Mingyi Lu",
    role: "jungle",
    country: "US",
    age: 23,
    attrs: { mechanics: 78, gameIq: 78, clutch: 77, mentality: 77, intlExperience: 52 },
  },
  {
    ign: "Insanity",
    real: "David Challe",
    role: "mid",
    country: "US",
    age: 24,
    attrs: { mechanics: 76, gameIq: 77, clutch: 75, mentality: 76, intlExperience: 35 },
  },
  {
    ign: "Zven",
    real: "Jesper Svenningsen",
    role: "adc",
    country: "US",
    age: 27,
    attrs: { mechanics: 79, gameIq: 82, clutch: 79, mentality: 81, intlExperience: 78 },
  },
  {
    ign: "Zeyzal",
    real: "Tristan Stidam",
    role: "support",
    country: "US",
    age: 25,
    attrs: { mechanics: 75, gameIq: 80, clutch: 76, mentality: 79, intlExperience: 58 },
  },

  // CBLOL / Brasil
  {
    ign: "Tay",
    real: "Rodrigo Panisa",
    role: "top",
    country: "BR",
    age: 27,
    attrs: { mechanics: 76, gameIq: 79, clutch: 77, mentality: 79, intlExperience: 55 },
  },
  {
    ign: "Ranger",
    real: "Filipe Brombilla",
    role: "jungle",
    country: "BR",
    age: 26,
    attrs: { mechanics: 76, gameIq: 80, clutch: 77, mentality: 80, intlExperience: 45 },
  },
  {
    ign: "Hauz",
    real: "Bruno Ferreira",
    role: "mid",
    country: "BR",
    age: 24,
    attrs: { mechanics: 78, gameIq: 76, clutch: 76, mentality: 75, intlExperience: 35 },
  },
  {
    ign: "Netuno",
    real: "Lucas Flores",
    role: "adc",
    country: "BR",
    age: 22,
    attrs: { mechanics: 78, gameIq: 75, clutch: 76, mentality: 75, intlExperience: 30 },
  },
  {
    ign: "Damage",
    real: "Yan Sales",
    role: "support",
    country: "BR",
    age: 25,
    attrs: { mechanics: 76, gameIq: 78, clutch: 77, mentality: 78, intlExperience: 45 },
  },

  // LCP / PCS
  {
    ign: "Rest",
    real: "Hsu Shih-Chieh",
    role: "top",
    country: "TW",
    age: 25,
    attrs: { mechanics: 77, gameIq: 78, clutch: 76, mentality: 77, intlExperience: 55 },
  },
  {
    ign: "Gemini",
    real: "Huang Chu-Xuan",
    role: "jungle",
    country: "TW",
    age: 24,
    attrs: { mechanics: 76, gameIq: 77, clutch: 75, mentality: 76, intlExperience: 48 },
  },
  {
    ign: "Mission",
    real: "Chen Hsiao-Hsien",
    role: "mid",
    country: "TW",
    age: 25,
    attrs: { mechanics: 76, gameIq: 78, clutch: 75, mentality: 76, intlExperience: 45 },
  },
  {
    ign: "Shunn",
    real: "Chao Ying-Shun",
    role: "adc",
    country: "TW",
    age: 22,
    attrs: { mechanics: 77, gameIq: 75, clutch: 75, mentality: 75, intlExperience: 40 },
  },
  {
    ign: "Koala",
    real: "Lin Chih-Chiang",
    role: "support",
    country: "TW",
    age: 27,
    attrs: { mechanics: 75, gameIq: 79, clutch: 76, mentality: 78, intlExperience: 60 },
  },

  // Alemanha (DE)
  {
    ign: "Gilius",
    real: "Erberk Demir",
    role: "jungle",
    country: "DE",
    age: 27,
    attrs: { mechanics: 78, gameIq: 80, clutch: 79, mentality: 78, intlExperience: 62 },
  },

  // Dinamarca (DK)
  {
    ign: "Broxah",
    real: "Mads Brock-Pedersen",
    role: "jungle",
    country: "DK",
    age: 27,
    attrs: { mechanics: 79, gameIq: 82, clutch: 80, mentality: 83, intlExperience: 78 },
  },
  {
    ign: "Santorin",
    real: "Lucas Tao Kilmer Larsen",
    role: "jungle",
    country: "DK",
    age: 27,
    attrs: { mechanics: 78, gameIq: 82, clutch: 79, mentality: 82, intlExperience: 72 },
  },
  {
    ign: "TynX",
    real: "Kristian Hansen",
    role: "jungle",
    country: "DK",
    age: 25,
    attrs: { mechanics: 77, gameIq: 77, clutch: 75, mentality: 76, intlExperience: 45 },
  },

  // Espanha (ES)
  {
    ign: "xPeke",
    real: "Enrique Cedeño Martínez",
    role: "mid",
    country: "ES",
    age: 30,
    attrs: { mechanics: 77, gameIq: 85, clutch: 86, mentality: 84, intlExperience: 88 },
  },
  {
    ign: "Pepiinero",
    real: "Isaac Alvarado",
    role: "mid",
    country: "ES",
    age: 28,
    attrs: { mechanics: 76, gameIq: 78, clutch: 76, mentality: 77, intlExperience: 50 },
  },

  // Polônia (PL)
  {
    ign: "Agresivoo",
    real: "Tobiasz Ciba",
    role: "top",
    country: "PL",
    age: 25,
    attrs: { mechanics: 78, gameIq: 78, clutch: 76, mentality: 77, intlExperience: 48 },
  },
  {
    ign: "Woolite",
    real: "Paweł Pruski",
    role: "adc",
    country: "PL",
    age: 28,
    attrs: { mechanics: 77, gameIq: 78, clutch: 75, mentality: 77, intlExperience: 52 },
  },

  // Japão (JP)
  {
    ign: "Ceros",
    real: "Kyohei Yoshida",
    role: "mid",
    country: "JP",
    age: 29,
    attrs: { mechanics: 75, gameIq: 81, clutch: 77, mentality: 80, intlExperience: 68 },
  },
  {
    ign: "Enty",
    real: "Ryosei Tanioka",
    role: "support",
    country: "JP",
    age: 27,
    attrs: { mechanics: 75, gameIq: 79, clutch: 76, mentality: 78, intlExperience: 60 },
  },

  // Chile (CL)
  {
    ign: "Warangelus",
    real: "Fabián Llanos",
    role: "adc",
    country: "CL",
    age: 27,
    attrs: { mechanics: 77, gameIq: 77, clutch: 76, mentality: 76, intlExperience: 55 },
  },
  {
    ign: "Slow",
    real: "Eduardo Garcés",
    role: "support",
    country: "CL",
    age: 27,
    attrs: { mechanics: 75, gameIq: 78, clutch: 76, mentality: 77, intlExperience: 55 },
  },

  // Turquia (TR)
  {
    ign: "Armut",
    real: "İrfan Tükek",
    role: "top",
    country: "TR",
    age: 26,
    attrs: { mechanics: 80, gameIq: 80, clutch: 81, mentality: 79, intlExperience: 74 },
  },
  {
    ign: "Serin",
    real: "Tolga Ölmez",
    role: "mid",
    country: "TR",
    age: 25,
    attrs: { mechanics: 77, gameIq: 78, clutch: 76, mentality: 76, intlExperience: 48 },
  },
  {
    ign: "HolyPhoenix",
    real: "Anıl Işık",
    role: "adc",
    country: "TR",
    age: 28,
    attrs: { mechanics: 78, gameIq: 79, clutch: 78, mentality: 79, intlExperience: 64 },
  },

  // República Tcheca (CZ)
  {
    ign: "Dreedy",
    real: "Jakub Viceník",
    role: "top",
    country: "CZ",
    age: 25,
    attrs: { mechanics: 77, gameIq: 77, clutch: 75, mentality: 76, intlExperience: 46 },
  },
  {
    ign: "Jejky",
    real: "David Jakubec",
    role: "jungle",
    country: "CZ",
    age: 25,
    attrs: { mechanics: 76, gameIq: 77, clutch: 75, mentality: 76, intlExperience: 44 },
  },
  {
    ign: "Denyk",
    real: "Petr Haramach",
    role: "support",
    country: "CZ",
    age: 27,
    attrs: { mechanics: 76, gameIq: 79, clutch: 76, mentality: 77, intlExperience: 54 },
  },

  // Reino Unido (GB)
  {
    ign: "Alphari",
    real: "Barney Morris",
    role: "top",
    country: "GB",
    age: 25,
    attrs: { mechanics: 82, gameIq: 81, clutch: 78, mentality: 79, intlExperience: 70 },
  },
  {
    ign: "Maxlore",
    real: "Nubar Sarafian",
    role: "jungle",
    country: "GB",
    age: 28,
    attrs: { mechanics: 77, gameIq: 81, clutch: 78, mentality: 80, intlExperience: 68 },
  },
  {
    ign: "Caedrel",
    real: "Marc Lamont",
    role: "mid",
    country: "GB",
    age: 28,
    attrs: { mechanics: 76, gameIq: 85, clutch: 78, mentality: 82, intlExperience: 65 },
  },
  {
    ign: "xMatty",
    real: "Matthew Coombs",
    role: "adc",
    country: "GB",
    age: 24,
    attrs: { mechanics: 78, gameIq: 77, clutch: 75, mentality: 76, intlExperience: 48 },
  },
  {
    ign: "kaSing",
    real: "Raymond Tsang",
    role: "support",
    country: "GB",
    age: 30,
    attrs: { mechanics: 76, gameIq: 82, clutch: 78, mentality: 81, intlExperience: 72 },
  },

  // Países Baixos (NL)
  {
    ign: "Morsu",
    real: "Bram Knol",
    role: "top",
    country: "NL",
    age: 27,
    attrs: { mechanics: 76, gameIq: 77, clutch: 75, mentality: 76, intlExperience: 46 },
  },
  {
    ign: "Kirei",
    real: "Thomas Yuen",
    role: "jungle",
    country: "NL",
    age: 27,
    attrs: { mechanics: 78, gameIq: 79, clutch: 77, mentality: 77, intlExperience: 58 },
  },
  {
    ign: "Febiven",
    real: "Fabian Diepstraten",
    role: "mid",
    country: "NL",
    age: 28,
    attrs: { mechanics: 79, gameIq: 82, clutch: 81, mentality: 80, intlExperience: 78 },
  },
  {
    ign: "Tabzz",
    real: "Erik van Helvert",
    role: "adc",
    country: "NL",
    age: 30,
    attrs: { mechanics: 76, gameIq: 80, clutch: 78, mentality: 79, intlExperience: 70 },
  },
  {
    ign: "Hybrid",
    real: "Glenn Doornenbal",
    role: "support",
    country: "NL",
    age: 28,
    attrs: { mechanics: 76, gameIq: 80, clutch: 77, mentality: 79, intlExperience: 64 },
  },
];

// ---------------------------------------------------------------------------
// IA Autônoma do Mercado de Transferências
// ---------------------------------------------------------------------------

export interface ExternalLeagueUpdate {
  championshipId: string;
  teamId: string;
  isSerieB: boolean;
  updatedTeam: Team;
  newsItem?: TransferNews;
}

interface MutableExternalLeague {
  champ: Championship;
  region: string;
  teams: Team[];
  serieBTeams: Team[];
}

export interface AutonomousMarketResult {
  updatedTeams: Team[];
  updatedSerieBTeams?: Team[];
  news: TransferNews[];
  remainingFreeAgents: Player[];
  externalUpdates: ExternalLeagueUpdate[];
}

function isBlockedInternational(c: Championship): boolean {
  if (c.internationalLevel === "major" || c.internationalLevel === "minor") return true;
  if (c.isInternational === true) return true;
  if (
    /copa do mundo|world cup|seleções|selecoes|world|mundial|\bmsi\b|first\s*stand|kickoff|rift\s*rivals|global\s*master|supercopa|desafiante/i.test(
      c.name ?? "",
    )
  ) {
    return true;
  }
  const regs = new Set(
    c.teams.map((t) => normalizeRegion(t.region ?? "")).filter((r) => !!r && r !== "OUTROS"),
  );
  return regs.size > 1;
}

/**
 * Coleta TODOS os IGNs aposentados de forma permanente nos campeonatos do jogo,
 * garantindo que nenhum atleta aposentado volte pelo pool de agentes livres,
 * re-derivação ou base.
 */
export function collectRetiredIgns(championships: Championship[], game?: GameId): Set<string> {
  const retired = new Set<string>();
  for (const c of championships) {
    if (game && (c.game ?? "lol") !== game) continue;
    for (const r of c.retiredPlayers ?? []) {
      const k = r.ign?.trim().toLowerCase();
      if (k) retired.add(k);
    }
    for (const tr of c.transferHistory ?? []) {
      if (tr.kind === "retirement") {
        const k = tr.playerIgn?.trim().toLowerCase();
        if (k) retired.add(k);
      }
    }
  }
  return retired;
}

function collectUsedIgns(teams: Team[], extraBlocked?: Set<string>): Set<string> {
  const used = new Set<string>(extraBlocked);
  for (const t of teams) {
    for (const p of ensureRoster(t) ?? []) {
      used.add(p.ign.trim().toLowerCase());
    }
    for (const ap of t.academyRoster ?? []) {
      if (ap.ign) used.add(ap.ign.trim().toLowerCase());
    }
  }
  return used;
}

export interface PlayerDepartureContext {
  wantsToLeave: boolean;
  trappedInWeakMajor: boolean;
  benchedInMajor: boolean;
  clubCrisis: boolean;
  reason?: string;
}

/**
 * Analisa o contexto de carreira do jogador no clube atual:
 * - Jogador forte preso em time fraco de liga Major (sem perspectiva de título/Worlds
 *   e sem vaga nos gigantes da própria liga) quer sair para brilhar em outro lugar.
 * - Reserva bom em liga Major quer sair para ser titular imediato.
 * - Jogador em clube em crise (cultura baixa / prestígio baixo) quer novos ares.
 */
export function assessPlayerDepartureContext(params: {
  player: Player;
  fromTeam?: Team;
  fromStarters?: Player[];
  fromRegion?: string;
  career?: CareerLedger;
  game: GameId;
}): PlayerDepartureContext {
  const { player, fromTeam, fromStarters, fromRegion, career, game } = params;
  if (!fromTeam) {
    return {
      wantsToLeave: false,
      trappedInWeakMajor: false,
      benchedInMajor: false,
      clubCrisis: false,
    };
  }

  const pOvr = playerOverall(player);
  const fromTier = getRegionFinancialTier(fromTeam.region || fromRegion, career, game);
  const isFromMajor = fromTier === "superteam" || fromTier === "rich";
  const fromPool = fromStarters && fromStarters.length > 0 ? fromStarters : pickStarters(ensureRoster(fromTeam) ?? []);
  const fromAvgOvr =
    fromPool.length > 0
      ? fromPool.reduce((acc, s) => acc + playerOverall(s), 0) / fromPool.length
      : 65;
  const fromPrestige = career?.[game]?.[fromTeam.name.trim().toLowerCase()]?.rating ?? 50;
  const fromCulture = fromTeam.culture ?? 50;

  const trappedInWeakMajor =
    isFromMajor &&
    !player.sub &&
    pOvr >= 74 &&
    (fromAvgOvr <= 74 || fromPrestige <= 48 || fromCulture < 42) &&
    (pOvr >= fromAvgOvr + 2.5 || (pOvr >= 78 && fromPrestige < 52));

  const benchedInMajor = isFromMajor && !!player.sub && pOvr >= 70;
  const clubCrisis = fromCulture < 36 || fromPrestige < 42;
  const wantsToLeave = trappedInWeakMajor || benchedInMajor || clubCrisis;

  const reason = trappedInWeakMajor
    ? `Sem espaço no topo da liga Major — quer sair de ${fromTeam.name} por título/Mundial`
    : benchedInMajor
      ? `Reserva em liga Major — busca titularidade`
      : clubCrisis
        ? `Busca novos ares após fase ruim de ${fromTeam.name}`
        : undefined;

  return { wantsToLeave, trappedInWeakMajor, benchedInMajor, clubCrisis, reason };
}

export interface PlayerTransferInterestResult {
  accepts: boolean;
  rejectionReason?: string;
  departureNote?: string;
}

/**
 * Avalia a VONTADE DO JOGADOR com motivo detalhado (usado pela IA e pelo Mercado Manual).
 */
export function evaluatePlayerTransferInterest(params: {
  player: Player;
  targetTeam: Team;
  targetStarters: Player[];
  replacedStarter?: Player;
  fromTeam?: Team;
  fromStarters?: Player[];
  fromRegion?: string;
  isImport: boolean;
  isSerieB: boolean;
  career?: CareerLedger;
  game: GameId;
}): PlayerTransferInterestResult {
  const {
    player,
    targetTeam,
    targetStarters,
    replacedStarter,
    fromTeam,
    fromStarters,
    fromRegion,
    isImport,
    isSerieB,
    career,
    game,
  } = params;

  const pOvr = playerOverall(player);
  const age = player.age ?? 22;
  const culture = targetTeam.culture ?? 50;
  const synergy = targetTeam.synergy ?? 10;

  const projectedStarters = replacedStarter
    ? targetStarters.filter((s) => s.id !== replacedStarter.id).concat(player)
    : targetStarters.filter((s) => s.role !== player.role).concat(player);
  const projectedAvgOvr =
    projectedStarters.reduce((acc, s) => acc + playerOverall(s), 0) /
    Math.max(1, projectedStarters.length);

  const careerEntry = career?.[game]?.[targetTeam.name.trim().toLowerCase()];
  const teamPrestige = careerEntry?.rating ?? 50;
  const hasTitles = (careerEntry?.titles ?? 0) > 0;

  const departure = assessPlayerDepartureContext({
    player,
    fromTeam,
    fromStarters,
    fromRegion,
    career,
    game,
  });

  const warChest = targetTeam.budget ?? 0;
  const isRichProject = warChest >= 3000; // $3M+ (caixa reforçado dentro do FFP)

  // Validação pelo núcleo unificado (bloqueios duros compartilhados entre IA e usuário)
  if (game === "lol") {
    const targetRegion = targetTeam.region || fromRegion || "CBLOL";
    const negPlayer = toNegotiationPlayerFromSim({
      player,
      region: fromTeam?.region || fromRegion || targetRegion,
      isFreeAgent: !fromTeam,
      career,
      game,
    });
    const buyerClub = toNegotiationClubFromSim({
      team: targetTeam,
      region: targetRegion,
      isSerieB,
      targetRole: player.role,
      career,
      game,
      // Folha generosa no preview de interesse puro (orçamento/folha é validado na mesa)
      transferBudgetOverrideK: Math.max(50000, warChest),
      wageBudgetCapOverrideK: Math.max(50000, (targetTeam.wageBudgetCapK ?? 50000)),
    });
    const sellerClub = fromTeam
      ? toNegotiationClubFromSim({
          team: fromTeam,
          region: fromTeam.region || fromRegion || targetRegion,
          isSerieB: false,
          targetRole: player.role,
          career,
          game,
        })
      : null;
    const expectedRole = computeExpectedSquadRole(negPlayer, buyerClub);
    const coreBlock = checkPlayerHardBlockers({
      player: negPlayer,
      buyer: buyerClub,
      seller: sellerClub,
      offer: {
        salaryK: Math.max(40, negPlayer.currentSalaryK),
        signingBonusK: 0,
        splits: 2,
        promisedRole: expectedRole,
        projectPitch: isSerieB ? "youth_protagonism" : "local_dominance",
        starterGuarantee: true,
        titleBonusK: 0,
        agentFeePct: 8,
        releaseClauseTier: "standard",
      },
      expectedRole,
      agreedClubUpfrontK: 0,
      isImportForBuyer: isImport,
      isLoan: false,
    });
    if (coreBlock.blocked && !coreBlock.headline.includes("Imports")) {
      return {
        accepts: false,
        rejectionReason: coreBlock.primaryReason,
      };
    }
  }

  // Escudo de Elite da Série A (Decreto Riot Global #3):
  // Estrelas OVR 83+ NÃO aceitam jogar a Série B, mesmo com caixa alto.
  if (isSerieB && pOvr >= 83) {
    return {
      accepts: false,
      rejectionReason: "Estrela OVR 83+ prioriza a Série A / Tier 1",
    };
  }

  // 1. Vontade de ser CAMPEÃO (especialmente estrelas e veteranos 24+)
  if (pOvr >= 82 || age >= 25) {
    // Na Série B: projetos reforçados atraem até OVR 82; clubes comuns atraem livres/reservas até 81 e titulares até 78.
    const serieBMaxOvr = isRichProject
      ? 83
      : !fromTeam || player.sub || departure.wantsToLeave
        ? 82
        : 79;
    if (isSerieB && pOvr >= serieBMaxOvr && !departure.benchedInMajor) {
      return { accepts: false, rejectionReason: "Não aceita jogar a Série B" };
    }
    if (pOvr >= 82 && culture < 38 && !hasTitles) {
      return { accepts: false, rejectionReason: "Vestiário em crise para o nível dele" };
    }
    const minTeamLevel = departure.wantsToLeave
      ? Math.max(66, pOvr - 16)
      : pOvr >= 86
        ? pOvr - 11
        : pOvr - 13;
    if (!isSerieB && projectedAvgOvr < minTeamLevel && teamPrestige < 56 && !hasTitles) {
      return { accepts: false, rejectionReason: "Exige elenco/prestígio para brigar por título" };
    }
  }

  // 2. Vontade de EVOLUIR (jovens <= 22 anos)
  if (age <= 22) {
    if (culture < 28) {
      return { accepts: false, rejectionReason: "Cultura do clube muito baixa para jovens" };
    }
  }

  // 3. Comparação com o clube atual (se titular lá)
  if (fromTeam && !player.sub) {
    const fromPool = fromStarters && fromStarters.length > 0 ? fromStarters : pickStarters(ensureRoster(fromTeam) ?? []);
    const fromAvgOvr =
      fromPool.length > 0
        ? fromPool.reduce((acc, s) => acc + playerOverall(s), 0) / fromPool.length
        : 60;
    const fromPrestige = career?.[game]?.[fromTeam.name.trim().toLowerCase()]?.rating ?? 50;

    // Se está preso em time ruim de liga Major (ou clube em crise), aceita sair para projeto
    // vencedor/competitivo em outra liga para disputar Mundial e ser protagonista!
    const escapedToContender =
      departure.wantsToLeave &&
      !isSerieB &&
      (projectedAvgOvr >= 68 || teamPrestige >= 52 || hasTitles || culture >= 55);

    const betterProject =
      (isRichProject && pOvr <= 81) ||
      escapedToContender ||
      projectedAvgOvr >= fromAvgOvr - 1.5 ||
      teamPrestige >= fromPrestige + 4 ||
      culture >= (fromTeam.culture ?? 50) + 10 ||
      synergy >= (fromTeam.synergy ?? 10) + 12;

    if (!betterProject) {
      return {
        accepts: false,
        rejectionReason: `Prefere seguir no projeto da ${fromTeam.name}`,
      };
    }
  }

  // 4. Gringo de alto nível (import) só atravessa o oceano por projeto sólido —
  // mas aceita se estiver preso em time ruim / reserva de liga Major buscando Mundial!
  // Na Série B, o escudo OVR 83+ impede imports de super-elite de descerem de divisão.
  if (isImport && pOvr >= 80) {
    if (isSerieB && pOvr >= 83) {
      return { accepts: false, rejectionReason: "Import OVR 83+ prioriza a Série A / Tier 1" };
    }
    const minAvg = departure.wantsToLeave ? 68 : 73;
    if (!isSerieB && projectedAvgOvr < minAvg && teamPrestige < 54 && culture < 52 && !hasTitles) {
      return { accepts: false, rejectionReason: "Import de elite exige projeto mais forte" };
    }
  }

  return {
    accepts: true,
    departureNote: departure.reason,
  };
}

/**
 * Avalia a VONTADE DO JOGADOR antes de fechar a contratação:
 * o atleta analisa se o time oferece o melhor ambiente para ser campeão e evoluir.
 */
function doesPlayerAcceptMove(params: {
  player: Player;
  targetTeam: Team;
  targetStarters: Player[];
  replacedStarter: Player;
  fromTeam?: Team;
  fromStarters?: Player[];
  fromRegion?: string;
  isImport: boolean;
  isSerieB: boolean;
  career?: CareerLedger;
  game: GameId;
}): boolean {
  return evaluatePlayerTransferInterest(params).accepts;
}

function buildExternalLeagues(
  championship: Championship,
  allChampionships: Championship[],
  game: GameId,
): MutableExternalLeague[] {
  return allChampionships
    .filter(
      (c) =>
        c.id !== championship.id &&
        (c.game ?? "lol") === game &&
        !isBlockedInternational(c) &&
        c.teams.length > 0,
    )
    .map((c) => ({
      champ: c,
      region: c.region || "CBLOL",
      teams: c.teams.map((t) => ({ ...t, roster: ensureRoster(t) })),
      serieBTeams: (c.serieB?.teams ?? []).map((t) => ({ ...t, roster: ensureRoster(t) })),
    }));
}

function ensureFullFiveStarters(
  team: Team,
  fallbackRegion: string,
  usedIgns: Set<string>,
  seedPrefix: string,
): Team {
  const roles: PlayerRole[] = ["top", "jungle", "mid", "adc", "support"];
  const base = team.roster && team.roster.length > 0 ? [...team.roster] : [...(ensureRoster(team) ?? [])];
  let changed = !team.roster || team.roster.length === 0;

  for (const role of roles) {
    if (base.some((p) => !p.sub && p.role === role)) continue;
    const subIdx = base.findIndex((p) => p.sub && p.role === role);
    if (subIdx >= 0) {
      base[subIdx] = { ...base[subIdx], sub: false };
      changed = true;
      continue;
    }
    const rookie = generateAcademyRookie({
      role,
      region: team.region || fallbackRegion,
      seedKey: `${seedPrefix}:${team.id}:${role}`,
      usedIgns,
    });
    usedIgns.add(rookie.ign.trim().toLowerCase());
    base.push({ ...rookie, sub: false });
    changed = true;
  }

  if (!changed) return team;
  return {
    ...team,
    roster: base,
    players: base.filter((p) => !p.sub).map((p) => p.ign),
  };
}

/**
 * Repõe automaticamente o elenco de um time de outra liga que perdeu um jogador
 * (mesmo se a liga ainda não tiver sido simulada).
 * Ordem: 1) promove reserva da mesma rota; 2) contrata melhor agente livre compatível;
 * 3) sobe um rookie da base (Academy) para nunca deixar o time sem 5 titulares.
 */
function replenishSellerTeam(params: {
  seller: Team;
  soldPlayer: Player;
  sellerRegion: string;
  isSerieB: boolean;
  pool: Player[];
  usedIgns: Set<string>;
  career?: CareerLedger;
  game: GameId;
}): { updatedSeller: Team; replacementNews?: TransferNews } {
  const { seller, soldPlayer, sellerRegion, isSerieB, pool, usedIgns, career, game } = params;
  const remainingRoster = (ensureRoster(seller) ?? []).filter((p) => p.id !== soldPlayer.id);
  const currentStarters = pickStarters(remainingRoster.filter((p) => !p.sub));
  const needsStarterForRole = !currentStarters.some((p) => p.role === soldPlayer.role);

  if (!needsStarterForRole && currentStarters.length >= 5) {
    return {
      updatedSeller: {
        ...seller,
        roster: remainingRoster,
        synergy: Math.max(0, (seller.synergy ?? 10) - 6),
      },
    };
  }

  // 1. Tenta promover um reserva da mesma rota já no elenco
  const roleSub = remainingRoster.find((p) => p.sub && p.role === soldPlayer.role);
  if (roleSub) {
    const promoted = remainingRoster.map((p) =>
      p.id === roleSub.id ? { ...p, sub: false } : p,
    );
    return {
      updatedSeller: {
        ...seller,
        roster: promoted,
        synergy: Math.max(0, (seller.synergy ?? 10) - 5),
      },
      replacementNews: {
        id: uid(),
        headline: `REPOSIÇÃO: ${seller.name} promove o reserva ${roleSub.ign} (${soldPlayer.role.toUpperCase()}) após saída de ${soldPlayer.ign}.`,
        fromTeam: "Reserva",
        toTeam: seller.name,
        playerIgn: roleSub.ign,
        role: roleSub.role,
        kind: "signing",
        date: new Date().toISOString(),
      },
    };
  }

  // 2. Busca o melhor Agente Livre disponível para a rota dentro do orçamento e limite de imports
  const sellerBudget = getTeamBaseBudget(seller, sellerRegion, false, isSerieB, career, game);
  const currentImports = currentStarters.filter((p) => isPlayerImport(p, sellerRegion)).length;
  const importCap = getEffectiveImportCap(career);
  let bestIdx = -1;
  let bestOvr = -1;
  for (let i = 0; i < pool.length; i++) {
    const fa = pool[i];
    if (fa.role !== soldPlayer.role) continue;
    if (usedIgns.has(fa.ign.trim().toLowerCase())) continue;
    if (isPlayerImport(fa, sellerRegion) && currentImports >= importCap) continue;
    const salary = getPlayerSalary(fa, sellerRegion, career, game);
    if (salary > sellerBudget * 0.55) continue;
    const ovr = playerOverall(fa);
    if (ovr > bestOvr) {
      bestOvr = ovr;
      bestIdx = i;
    }
  }

  if (bestIdx >= 0) {
    const signed = pool.splice(bestIdx, 1)[0];
    usedIgns.add(signed.ign.trim().toLowerCase());
    const newPlayer: Player = appendPlayerTeamHistory(
      {
        ...signed,
        id: `p_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        sub: false,
      },
      seller.name,
    );
    return {
      updatedSeller: {
        ...seller,
        roster: [...remainingRoster, newPlayer],
        synergy: Math.max(0, (seller.synergy ?? 10) - 8),
      },
      replacementNews: {
        id: uid(),
        headline: `REPOSIÇÃO NO MERCADO: ${seller.name} contrata ${signed.ign} (${signed.role.toUpperCase()}) para repor a saída de ${soldPlayer.ign}.`,
        fromTeam: "Agente Livre",
        toTeam: seller.name,
        playerIgn: signed.ign,
        role: signed.role,
        kind: "signing",
        value: getPlayerSalary(signed, sellerRegion, career, game),
        date: new Date().toISOString(),
      },
    };
  }

  // 3. Garantia absoluta: sobe um rookie da base da própria região
  const rookie = generateAcademyRookie({
    role: soldPlayer.role,
    region: sellerRegion,
    seedKey: `${seller.id}:${soldPlayer.id}`,
    usedIgns,
  });
  usedIgns.add(rookie.ign.trim().toLowerCase());
  const promotedRookie = appendPlayerTeamHistory(
    { ...rookie, sub: false },
    `Academy · ${seller.name}`,
    seller.name,
  );
  return {
    updatedSeller: {
      ...seller,
      roster: [...remainingRoster, promotedRookie],
      synergy: Math.max(0, (seller.synergy ?? 10) - 7),
    },
    replacementNews: {
      id: uid(),
      headline: `BASE PROMOVIDA: ${seller.name} sobe o jovem ${rookie.ign} (${rookie.role.toUpperCase()}) da Academy após saída de ${soldPlayer.ign}.`,
      fromTeam: "Academy",
      toTeam: seller.name,
      playerIgn: rookie.ign,
      role: rookie.role,
      kind: "signing",
      date: new Date().toISOString(),
    },
  };
}

export function applyExternalUpdatesToChampionships(
  championships: Championship[],
  updates: ExternalLeagueUpdate[],
): Championship[] {
  if (updates.length === 0) return championships;
  const byChamp = new Map<string, ExternalLeagueUpdate[]>();
  for (const u of updates) {
    const arr = byChamp.get(u.championshipId) ?? [];
    arr.push(u);
    byChamp.set(u.championshipId, arr);
  }
  return championships.map((c) => {
    const list = byChamp.get(c.id);
    if (!list || list.length === 0) return c;
    let nextTeams = c.teams;
    let nextSerieBTeams = c.serieB?.teams;
    const extraNews: TransferNews[] = [];
    for (const u of list) {
      if (u.isSerieB && nextSerieBTeams) {
        nextSerieBTeams = nextSerieBTeams.map((t) => (t.id === u.teamId ? u.updatedTeam : t));
      } else {
        nextTeams = nextTeams.map((t) => (t.id === u.teamId ? u.updatedTeam : t));
      }
      if (u.newsItem) extraNews.push(u.newsItem);
    }
    return {
      ...c,
      teams: nextTeams,
      serieB: c.serieB ? { ...c.serieB, teams: nextSerieBTeams ?? c.serieB.teams } : undefined,
      transferHistory:
        extraNews.length > 0
          ? [...extraNews, ...(c.transferHistory ?? [])].slice(0, 40)
          : c.transferHistory,
    };
  });
}

function moveSingleTeam(params: {
  team: Team;
  allLeagueTeams: Team[];
  pool: Player[];
  region: string;
  career?: CareerLedger;
  game: GameId;
  isSerieB: boolean;
  externalLeagues?: MutableExternalLeague[];
  usedIgns?: Set<string>;
  lockedIgns?: Set<string>;
  isMidSplit?: boolean;
  /** Clube não-parceiro sob urgência da janela de 4 splits no CBLOL (investe pesado p/ buscar Playoffs). */
  isUrgentSurvival?: boolean;
}): {
  updatedTeam: Team;
  updatedAllTeams: Team[];
  newsItem?: TransferNews;
  externalUpdates: ExternalLeagueUpdate[];
} {
  const {
    team,
    allLeagueTeams,
    pool,
    region,
    career,
    game,
    isSerieB,
    externalLeagues = [],
    usedIgns = collectUsedIgns(allLeagueTeams),
    lockedIgns,
    isMidSplit = false,
    isUrgentSurvival = false,
  } = params;
  const roster = ensureRoster(team) ?? [];
  const starters = pickStarters(roster);
  if (starters.length === 0) {
    return { updatedTeam: team, updatedAllTeams: allLeagueTeams, externalUpdates: [] };
  }

  const baseBudget = getTeamBaseBudget(team, region, false, isSerieB, career, game);
  const budget = isUrgentSurvival ? Math.round(baseBudget * 1.35) : baseBudget;
  const currentImports = starters.filter((p) => isPlayerImport(p, region)).length;
  const importCap = getEffectiveImportCap(career);
  const ownIgns = new Set(roster.map((p) => p.ign.trim().toLowerCase()));
  const leagueIgns = new Set(
    allLeagueTeams.flatMap((t) => (ensureRoster(t) ?? []).map((p) => p.ign.trim().toLowerCase())),
  );

  // Avalia todo o elenco titular pelo Overall real (não só mecânica) para buscar
  // o maior salto de qualidade possível rumo ao título.
  const starterByRole = new Map<PlayerRole, { player: Player; ovr: number; mech: number }>();
  for (const s of starters) {
    const ovr = playerOverall(s);
    const mech = getResolvedAttrs(s.attrs, s.ign, s.role, s.country, s.age).mechanics;
    starterByRole.set(s.role, { player: s, ovr, mech });
  }

  const rankedStarters = [...starters].sort((a, b) => playerOverall(a) - playerOverall(b));
  const weakest = rankedStarters[0];

  // Pontuação de ambição: prioriza quem eleva mais o nível do time e tem perfil vencedor (clutch/ovr alto)
  const scoreUpgrade = (cand: Player, targetStarter: Player, isImport: boolean): number => {
    const candOvr = playerOverall(cand);
    const curOvr = playerOverall(targetStarter);
    const gain = candOvr - curOvr;
    const attrs = getResolvedAttrs(cand.attrs, cand.ign, cand.role, cand.country, cand.age);
    const titleProfile = attrs.clutch * 0.12 + attrs.intlExperience * 0.08 + attrs.mentality * 0.08;
    // Leve preferência por nacional apenas em caso de empate técnico (+1.5); se o gringo for melhor, ganha!
    const domesticTiebreak = isImport ? 0 : 1.5;
    return gain * 2.2 + candOvr * 0.45 + titleProfile + domesticTiebreak;
  };

  // Helper unificado: toda contratação da IA em LoL passa pelo MESMO motor puro que o usuário enfrenta
  // (bloqueia intransferíveis, meio de split essencial, folha salarial estourada, limite de imports e papel).
  const aiWindow: WindowContext = {
    phase: isMidSplit ? "mid_split" : "offseason",
    deadlineUrgency: isUrgentSurvival ? 0.65 : isMidSplit ? 0.5 : 0.2,
    currentStep: 1,
    splitLabel: "Janela Atual",
    strictMode: true,
  };
  const validateViaCoreEngine = (cand: Player, sellerTeam: Team | null, sellerRegion: string, sellerSerieB: boolean, isImp: boolean): boolean => {
    if (game !== "lol") return true;
    const negPlayer = toNegotiationPlayerFromSim({
      player: cand,
      region: sellerRegion,
      isSerieB: sellerSerieB,
      isFreeAgent: !sellerTeam,
      lockedInWindow: lockedIgns?.has(cand.ign.trim().toLowerCase()) ?? false,
      fallbackSalaryK: getPlayerSalary(cand, region, career, game),
      fallbackSplits: getPlayerContractSplits(cand),
      career,
      game,
    });
    const buyerClub = toNegotiationClubFromSim({
      team,
      region,
      isSerieB,
      targetRole: cand.role,
      career,
      game,
      transferBudgetOverrideK: budget,
      isAi: true,
      serieBFfpCapK: SERIE_B_FFP_CAP_K,
    });
    const sellerClub = sellerTeam
      ? toNegotiationClubFromSim({
          team: sellerTeam,
          region: sellerRegion,
          isSerieB: sellerSerieB,
          targetRole: cand.role,
          career,
          game,
          isAi: true,
        })
      : null;
    const res = negotiateAiTransfer({
      mode: "simulator",
      seed: `sim-ai:${team.id}:${cand.ign}:${isMidSplit ? "mid" : "off"}`,
      player: negPlayer,
      buyer: buyerClub,
      seller: sellerClub,
      window: aiWindow,
      isImportForBuyer: isImp,
    });
    return res.accepted;
  };

  // 1. Tenta contratar/puxar o MELHOR jogador disponível de outro time da mesma liga local
  let nextLeagueTeams = allLeagueTeams;
  if (Math.random() < 0.45 && allLeagueTeams.length >= 2) {
    let bestIntra: {
      other: Team;
      otherRoster: Player[];
      candidate: Player;
      targetStarter: Player;
      score: number;
    } | null = null;

    for (const other of allLeagueTeams) {
      if (other.id === team.id) continue;
      const otherRoster = ensureRoster(other) ?? [];
      const otherBudget = getTeamBaseBudget(other, region, false, isSerieB, career, game);

      for (const p of otherRoster) {
        const pKey = p.ign.trim().toLowerCase();
        if (ownIgns.has(pKey) || lockedIgns?.has(pKey)) continue;
        const target = starterByRole.get(p.role);
        if (!target) continue;
        const candOvr = playerOverall(p);

        const splits = getPlayerContractSplits(p);
        const buyout = getPlayerBuyout(p, region, career, game);
        if (isMidSplit && buyout > 0 && !p.sub) continue;
        if (splits >= 2 && !p.sub && Math.random() < 0.65) continue;
        if (candOvr <= target.ovr + (buyout > 0 ? 4 : 2)) continue;

        const isImp = isPlayerImport(p, region);
        const targetIsImp = isPlayerImport(target.player, region);
        if (isImp && !targetIsImp && currentImports >= importCap) continue;

        const salary = getPlayerSalary(p, region, career, game);
        const maxShare = isSerieB ? 0.58 : candOvr >= 82 ? 0.55 : 0.46;
        if (salary > budget * maxShare) continue;
        if (buyout > 0 && salary + buyout > budget * (isSerieB ? 0.92 : 0.85)) continue;

        // Puxa se for reserva/fim de contrato ou se o comprador tiver orçamento para cobrir multa + salto
        if (!p.sub && buyout > 0 && budget <= otherBudget + Math.max(120, Math.round(buyout * 0.45))) continue;

        // Vontade do jogador + regras do núcleo unificado (intransferível, folha, imports, meio de split)
        if (
          !doesPlayerAcceptMove({
            player: p,
            targetTeam: team,
            targetStarters: starters,
            replacedStarter: target.player,
            fromTeam: other,
            fromStarters: pickStarters(otherRoster),
            isImport: isImp,
            isSerieB,
            career,
            game,
          }) ||
          !validateViaCoreEngine(p, other, region, isSerieB, isImp)
        ) {
          continue;
        }

        const sc = scoreUpgrade(p, target.player, isImp);
        if (!bestIntra || sc > bestIntra.score) {
          bestIntra = { other, otherRoster, candidate: p, targetStarter: target.player, score: sc };
        }
      }
    }

    if (bestIntra) {
      const { other, otherRoster, candidate, targetStarter } = bestIntra;
      const buyout = getPlayerBuyout(candidate, region, career, game);
      const salary = getPlayerSalary(candidate, region, career, game);
      const candOvr = playerOverall(candidate);
      lockedIgns?.add(candidate.ign.trim().toLowerCase());
      const bought: Player = appendPlayerTeamHistory(
        {
          ...candidate,
          id: `p_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
          sub: false,
          contractSplits: candOvr >= 82 ? 3 : 2,
        },
        other.name,
        team.name,
      );
      const buyerRoster = roster.map((p) => (p.id === targetStarter.id ? bought : p));
      const sellerNeedsSub = !candidate.sub;
      const swappedForSeller: Player = appendPlayerTeamHistory(
        { ...targetStarter, sub: false, contractSplits: playerOverall(targetStarter) >= 82 ? 3 : 2 },
        team.name,
        other.name,
      );
      if (sellerNeedsSub) lockedIgns?.add(targetStarter.ign.trim().toLowerCase());
      const updatedSellerRoster = sellerNeedsSub
        ? otherRoster.map((p) => (p.id === candidate.id ? swappedForSeller : p))
        : otherRoster.filter((p) => p.id !== candidate.id);

      if (!sellerNeedsSub) {
        buyerRoster.push({ ...targetStarter, sub: true });
      }

      const updatedBuyer: Team = {
        ...team,
        roster: buyerRoster,
        synergy: Math.max(0, (team.synergy ?? 10) - 10),
      };
      nextLeagueTeams = allLeagueTeams.map((t) => {
        if (t.id === team.id) return updatedBuyer;
        if (t.id === other.id) {
          return {
            ...other,
            roster: updatedSellerRoster,
            synergy: Math.max(0, (other.synergy ?? 10) - 8),
          };
        }
        return t;
      });

      return {
        updatedTeam: updatedBuyer,
        updatedAllTeams: nextLeagueTeams,
        externalUpdates: [],
        newsItem: {
          id: uid(),
          headline: sellerNeedsSub
            ? `TROCA NA LIGA: ${team.name} acerta com ${candidate.ign} (ex-${other.name})${buyout > 0 ? ` por $${buyout}k de multa` : ""} e envia ${targetStarter.ign} em troca!`
            : `TRANSFERÊNCIA: ${team.name} contrata ${candidate.ign} junto à ${other.name}${buyout > 0 ? ` pagando multa de $${buyout}k` : " (fim de contrato)"}!`,
          fromTeam: other.name,
          toTeam: team.name,
          playerIgn: candidate.ign,
          role: candidate.role,
          kind: "trade",
          value: salary + buyout,
          date: new Date().toISOString(),
        },
      };
    }
  }

  // 1.5. Mercado Global (outras ligas locais do mesmo jogo, simuladas ou ainda não simuladas!)
  if (externalLeagues.length > 0 && Math.random() < 0.55) {
    let bestGlobal: {
      extLeague: MutableExternalLeague;
      isSellerSerieB: boolean;
      seller: Team;
      candidate: Player;
      targetStarter: Player;
      isImp: boolean;
      score: number;
    } | null = null;

    for (const ext of externalLeagues) {
      const poolsToScan: Array<{ teams: Team[]; isSerieB: boolean }> = [
        { teams: ext.teams, isSerieB: false },
        ...(ext.serieBTeams.length > 0 ? [{ teams: ext.serieBTeams, isSerieB: true }] : []),
      ];
      for (const grp of poolsToScan) {
        for (const seller of grp.teams) {
          const sellerRoster = ensureRoster(seller) ?? [];
          const sellerBudget = getTeamBaseBudget(seller, ext.region, false, grp.isSerieB, career, game);
          for (const p of sellerRoster) {
            const pKey = p.ign.trim().toLowerCase();
            if (ownIgns.has(pKey) || leagueIgns.has(pKey) || lockedIgns?.has(pKey)) continue;
            const target = starterByRole.get(p.role);
            if (!target) continue;

            const candOvr = playerOverall(p);
            const splits = getPlayerContractSplits(p);
            const buyout = getPlayerBuyout(p, ext.region, career, game);
            const sellerStarters = pickStarters(sellerRoster);
            const departure = assessPlayerDepartureContext({
              player: p,
              fromTeam: seller,
              fromStarters: sellerStarters,
              fromRegion: ext.region,
              career,
              game,
            });
            if (isMidSplit && buyout > 0 && !p.sub && !departure.wantsToLeave) continue;
            if (splits >= 2 && !p.sub && !departure.wantsToLeave && Math.random() < 0.68) continue;
            if (candOvr <= target.ovr + (buyout > 0 ? 4 : 2)) continue;

            const isImp = isPlayerImport(p, region);
            const targetIsImp = isPlayerImport(target.player, region);
            if (isImp && !targetIsImp && currentImports >= importCap) continue;

            const salary = getPlayerSalary(p, region, career, game);
            const maxShare = isSerieB ? 0.58 : candOvr >= 82 ? 0.56 : 0.47;
            if (salary > budget * maxShare) continue;
            if (buyout > 0 && salary + buyout > budget * (isSerieB ? 0.92 : 0.85)) continue;

            // Se o jogador quer sair (ex: preso em time fraco de Major / reserva), aceita negociar
            // sem exigir que o comprador seja mais rico que o teto da liga Major!
            if (
              !p.sub &&
              buyout > 0 &&
              !departure.wantsToLeave &&
              budget <= sellerBudget + Math.max(100, Math.round(buyout * 0.45))
            ) {
              continue;
            }

            if (
              !doesPlayerAcceptMove({
                player: p,
                targetTeam: team,
                targetStarters: starters,
                replacedStarter: target.player,
                fromTeam: seller,
                fromStarters: sellerStarters,
                fromRegion: ext.region,
                isImport: isImp,
                isSerieB,
                career,
                game,
              }) ||
              !validateViaCoreEngine(p, seller, ext.region, grp.isSerieB, isImp)
            ) {
              continue;
            }

            const sc = scoreUpgrade(p, target.player, isImp);
            if (!bestGlobal || sc > bestGlobal.score) {
              bestGlobal = {
                extLeague: ext,
                isSellerSerieB: grp.isSerieB,
                seller,
                candidate: p,
                targetStarter: target.player,
                isImp,
                score: sc,
              };
            }
          }
        }
      }
    }

    if (bestGlobal) {
      const { extLeague, isSellerSerieB, seller, candidate, targetStarter, isImp } = bestGlobal;
      const buyout = getPlayerBuyout(candidate, extLeague.region, career, game);
      const salary = getPlayerSalary(candidate, region, career, game);
      const candOvr = playerOverall(candidate);
      lockedIgns?.add(candidate.ign.trim().toLowerCase());
      const bought: Player = appendPlayerTeamHistory(
        {
          ...candidate,
          id: `p_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
          sub: false,
          contractSplits: candOvr >= 82 ? 3 : 2,
        },
        seller.name,
        team.name,
      );
      const replacedMech = getResolvedAttrs(
        targetStarter.attrs,
        targetStarter.ign,
        targetStarter.role,
        targetStarter.country,
        targetStarter.age,
      ).mechanics;
      const releaseOld = (targetStarter.age ?? 22) >= 26 || replacedMech < 70;
      const buyerRoster = releaseOld
        ? roster.filter((p) => p.id !== targetStarter.id).concat(bought)
        : roster.map((p) => (p.id === targetStarter.id ? bought : p)).concat({ ...targetStarter, sub: true });
      if (releaseOld) {
        pool.push(appendPlayerTeamHistory({ ...targetStarter, sub: false }, team.name));
        usedIgns.delete(targetStarter.ign.trim().toLowerCase());
      }

      const updatedBuyer: Team = {
        ...team,
        roster: buyerRoster,
        synergy: Math.max(0, (team.synergy ?? 10) - 11),
      };
      nextLeagueTeams = allLeagueTeams.map((t) => (t.id === team.id ? updatedBuyer : t));

      const { updatedSeller, replacementNews } = replenishSellerTeam({
        seller,
        soldPlayer: candidate,
        sellerRegion: extLeague.region,
        isSerieB: isSellerSerieB,
        pool,
        usedIgns,
        career,
        game,
      });

      if (isSellerSerieB) {
        extLeague.serieBTeams = extLeague.serieBTeams.map((t) =>
          t.id === seller.id ? updatedSeller : t,
        );
      } else {
        extLeague.teams = extLeague.teams.map((t) => (t.id === seller.id ? updatedSeller : t));
      }

      const sellerExitNews: TransferNews = {
        id: uid(),
        headline: `TRANSFERÊNCIA GLOBAL: ${candidate.ign} (${extLeague.champ.name}) assina com ${team.name} (${region})${buyout > 0 ? ` — multa de $${buyout}k paga` : " (fim de contrato)"}!`,
        fromTeam: seller.name,
        toTeam: team.name,
        playerIgn: candidate.ign,
        role: candidate.role,
        kind: "trade",
        value: salary + buyout,
        date: new Date().toISOString(),
      };

      const externalUpdates: ExternalLeagueUpdate[] = [
        {
          championshipId: extLeague.champ.id,
          teamId: seller.id,
          isSerieB: isSellerSerieB,
          updatedTeam: updatedSeller,
          newsItem: replacementNews ?? sellerExitNews,
        },
      ];

      return {
        updatedTeam: updatedBuyer,
        updatedAllTeams: nextLeagueTeams,
        externalUpdates,
        newsItem: {
          id: uid(),
          headline: isImp
            ? `MERCADO GLOBAL (IMPORT): ${team.name} busca ${candidate.ign} [${candidate.country}] na ${extLeague.champ.name} (${seller.name})!`
            : `MERCADO GLOBAL: ${team.name} contrata ${candidate.ign} junto à ${seller.name} (${extLeague.champ.name})!`,
          fromTeam: `${seller.name} (${extLeague.region})`,
          toTeam: team.name,
          playerIgn: candidate.ign,
          role: candidate.role,
          kind: "trade",
          value: getPlayerSalary(candidate, region, career, game),
          date: new Date().toISOString(),
        },
      };
    }
  }

  // 2. Procura no pool de Agentes Livres pelo MELHOR reforço disponível (nacional ou gringo)
  // visando título: analisa todas as rotas e escolhe o maior ganho real dentro do orçamento.
  let bestPoolPick: {
    index: number;
    candidate: Player;
    targetStarter: Player;
    score: number;
  } | null = null;

  for (let i = 0; i < pool.length; i++) {
    const fa = pool[i];
    if (leagueIgns.has(fa.ign.trim().toLowerCase()) || lockedIgns?.has(fa.ign.trim().toLowerCase())) continue;
    const target = starterByRole.get(fa.role);
    if (!target) continue;

    const candOvr = playerOverall(fa);
    const minJump = isSerieB || isUrgentSurvival ? 1 : candOvr >= 82 ? 1.5 : 2;
    if (candOvr <= target.ovr + minJump) continue;

    const isImp = isPlayerImport(fa, region);
    const targetIsImp = isPlayerImport(target.player, region);
    if (isImp && !targetIsImp && currentImports >= importCap) continue;

    const salary = getPlayerSalary(fa, region, career, game);
    // Para clubes em modo urgência (4 splits), estrelas ou Série B, aceita comprometer parcela maior do caixa
    const maxShare = isUrgentSurvival ? 0.72 : isSerieB ? 0.58 : candOvr >= 82 ? 0.54 : 0.45;
    if (salary > budget * maxShare) continue;

    // Vontade do jogador + núcleo unificado (folha salarial, imports, Série B, papel)
    if (
      (!isUrgentSurvival &&
        !doesPlayerAcceptMove({
          player: fa,
          targetTeam: team,
          targetStarters: starters,
          replacedStarter: target.player,
          isImport: isImp,
          isSerieB,
          career,
          game,
        })) ||
      !validateViaCoreEngine(fa, null, region, false, isImp)
    ) {
      continue;
    }

    const sc = scoreUpgrade(fa, target.player, isImp);
    if (!bestPoolPick || sc > bestPoolPick.score) {
      bestPoolPick = { index: i, candidate: fa, targetStarter: target.player, score: sc };
    }
  }

  if (bestPoolPick) {
    const signed = pool.splice(bestPoolPick.index, 1)[0];
    const candOvr = playerOverall(signed);
    lockedIgns?.add(signed.ign.trim().toLowerCase());
    const replacedStarter = bestPoolPick.targetStarter;
    const replacedMech = getResolvedAttrs(
      replacedStarter.attrs,
      replacedStarter.ign,
      replacedStarter.role,
      replacedStarter.country,
      replacedStarter.age,
    ).mechanics;

    const newPlayer: Player = appendPlayerTeamHistory(
      {
        ...signed,
        id: `p_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        sub: false,
        contractSplits: candOvr >= 82 ? 3 : 2,
      },
      team.name,
    );

    const releasedOld = (replacedStarter.age ?? 22) >= 26 || replacedMech < 70;
    let updatedRoster: Player[];
    let newsItem: TransferNews;

    if (releasedOld) {
      pool.push(appendPlayerTeamHistory({ ...replacedStarter, sub: false }, team.name));
      updatedRoster = roster.filter((p) => p.id !== replacedStarter.id).concat(newPlayer);
      const isImp = isPlayerImport(signed, region);
      newsItem = {
        id: uid(),
        headline: isUrgentSurvival
          ? `🚨 PROJETO PLAYOFFS (URGÊNCIA): ${team.name} contrata ${signed.ign} (OVR ${Math.round(candOvr)}${isImp ? `, ${signed.country}` : ""}) no lugar de ${replacedStarter.ign} para brigar na conferência!`
          : isImp
            ? `REFORÇO DE PESO (IMPORT): ${team.name} dispensa ${replacedStarter.ign} e contrata o gringo ${signed.ign} [${signed.country}] para buscar o título!`
            : `${team.name} dispensa ${replacedStarter.ign} para o mercado livre e contrata ${signed.ign}!`,
        fromTeam: "Agente Livre",
        toTeam: team.name,
        playerIgn: signed.ign,
        role: signed.role,
        kind: "signing",
        value: getPlayerSalary(signed, region, career, game),
        date: new Date().toISOString(),
      };
    } else {
      updatedRoster = roster
        .map((p) => (p.id === replacedStarter.id ? newPlayer : p))
        .concat({ ...replacedStarter, sub: true });
      const isImp = isPlayerImport(signed, region);
      newsItem = {
        id: uid(),
        headline: isUrgentSurvival
          ? `🚨 PROJETO PLAYOFFS (URGÊNCIA): ${team.name} fecha com ${signed.ign} (OVR ${Math.round(candOvr)}${isImp ? `, ${signed.country}` : ""}) para reforçar o ${signed.role.toUpperCase()}!`
          : isImp
            ? `REFORÇO IMPORT: ${team.name} contrata ${signed.ign} [${signed.country}] e assume a rota ${signed.role.toUpperCase()}!`
            : `CONTRATAÇÃO: ${team.name} fecha com ${signed.ign} (Agente Livre) para assumir a titularidade!`,
        fromTeam: "Agente Livre",
        toTeam: team.name,
        playerIgn: signed.ign,
        role: signed.role,
        kind: "signing",
        value: getPlayerSalary(signed, region, career, game),
        date: new Date().toISOString(),
      };
    }

    const updatedTeam: Team = {
      ...team,
      roster: updatedRoster,
      synergy: Math.max(0, (team.synergy ?? 10) - 12),
    };
    nextLeagueTeams = allLeagueTeams.map((t) => (t.id === team.id ? updatedTeam : t));
    return { updatedTeam, updatedAllTeams: nextLeagueTeams, newsItem, externalUpdates: [] };
  }

  // 3. Se não contratou ninguém e tem reserva/veterano caro em baixa, pode dispensar para abrir caixa
  const subs = roster.filter((p) => p.sub);
  if (subs.length >= 2) {
    const releasedSub = subs[subs.length - 1];
    pool.push(appendPlayerTeamHistory({ ...releasedSub, sub: false }, team.name));
    const updatedTeam: Team = {
      ...team,
      roster: roster.filter((p) => p.id !== releasedSub.id),
    };
    nextLeagueTeams = allLeagueTeams.map((t) => (t.id === team.id ? updatedTeam : t));
    return {
      updatedTeam,
      updatedAllTeams: nextLeagueTeams,
      externalUpdates: [],
      newsItem: {
        id: uid(),
        headline: `${team.name} libera ${releasedSub.ign} (${releasedSub.role.toUpperCase()}) para o Mercado Livre.`,
        fromTeam: team.name,
        toTeam: "Mercado Livre",
        playerIgn: releasedSub.ign,
        role: releasedSub.role,
        kind: "release",
        date: new Date().toISOString(),
      },
    };
  }

  return { updatedTeam: team, updatedAllTeams: allLeagueTeams, externalUpdates: [] };
}

/**
 * Executa uma rodada completa de transferências de forma autônoma na entressafra.
 * NUNCA altera elencos de torneios internacionais.
 */
export function runAutonomousMarket(params: {
  championship: Championship;
  allChampionships?: Championship[];
  career?: CareerLedger;
  freeAgentsPool?: Player[];
  extraFreeAgents?: Player[];
  intensity?: "normal" | "aggressive";
  lockedIgns?: Set<string>;
}): AutonomousMarketResult {
  const {
    championship,
    allChampionships = [],
    career,
    intensity = "normal",
    lockedIgns = new Set<string>(),
  } = params;

  if (isBlockedInternational(championship)) {
    return {
      updatedTeams: championship.teams,
      updatedSerieBTeams: championship.serieB?.teams,
      news: [],
      remainingFreeAgents: params.freeAgentsPool ?? [],
      externalUpdates: [],
    };
  }

  const region = championship.region || "CBLOL";
  const game = (championship.game ?? "lol") as GameId;
  const news: TransferNews[] = [];
  const externalUpdates: ExternalLeagueUpdate[] = [];
  const externalLeagues = buildExternalLeagues(championship, allChampionships, game);

  const allGlobalTeams: Team[] = [
    ...championship.teams,
    ...(championship.serieB?.teams ?? []),
    ...allChampionships.flatMap((c) => [...c.teams, ...(c.serieB?.teams ?? [])]),
  ];
  const retiredIgns = collectRetiredIgns([championship, ...allChampionships], game);
  const usedIgns = collectUsedIgns(allGlobalTeams, retiredIgns);

  let pool: Player[] = [
    ...(params.extraFreeAgents ?? []),
    ...(params.freeAgentsPool
      ? [...params.freeAgentsPool]
      : GLOBAL_FREE_AGENT_POOL.map((fa, i) => ({ ...fa, id: `fa_${i + 1}_${Date.now()}` }))),
  ]
    .filter((p) => !usedIgns.has(p.ign.trim().toLowerCase()))
    .sort(() => Math.random() - 0.5);

  // Calcula o OVR real médio da Série A deste campeonato (ex: 82 em 2026 ou 175 em 2049)
  // e injeta agentes livres / talentos no nível atual da era para o mercado NUNCA secar!
  const tier1Ovrs: number[] = [];
  for (const t of championship.teams) {
    const st = pickStarters(ensureRoster(t) ?? []);
    if (st.length > 0) {
      tier1Ovrs.push(st.reduce((s, p) => s + playerOverall(p), 0) / st.length);
    }
  }
  const leagueAvgOvr =
    tier1Ovrs.length > 0 ? tier1Ovrs.reduce((s, v) => s + v, 0) / tier1Ovrs.length : 80;
  const sortedTier1Ovrs = [...tier1Ovrs].sort((a, b) => b - a);
  const playoffLineOvr =
    sortedTier1Ovrs.length > 0
      ? sortedTier1Ovrs[Math.min(sortedTier1Ovrs.length - 1, Math.floor(sortedTier1Ovrs.length * 0.5))]
      : leagueAvgOvr;

  // Injeta 18 agentes livres calibrados para a era atual da liga (nacionais + gringos)
  {
    const roles: PlayerRole[] = ["top", "jungle", "mid", "adc", "support"];
    const scoutRegions = [region, region, region, region, "LCK", "LPL", "LEC", "LCS"];
    const eraTag = `${championship.id}-${Date.now()}`;
    for (let i = 0; i < 18; i++) {
      const role = roles[i % roles.length];
      const scoutReg = scoutRegions[i % scoutRegions.length];
      const targetOvr = Math.max(
        NEW_PLAYER_BASE_OVR,
        Math.round(leagueAvgOvr - 8 + Math.random() * 12), // [avg-8 .. avg+4]
      );
      const prospect = generateAcademyRookie({
        role,
        region: scoutReg,
        seedKey: `era-fa-${eraTag}-${i}`,
        baseOverall: targetOvr,
        usedIgns,
      });
      // Ajusta atributos para atingir exatamente o patamar competitivo da era atual (inclusive >100)
      const curOvr = playerOverall(prospect);
      const delta = targetOvr - curOvr;
      const calibrated: Player =
        delta > 1
          ? {
              ...prospect,
              age: 19 + (i % 6),
              attrs: {
                ...prospect.attrs,
                mechanics: clampPlayerAttr(prospect.attrs.mechanics + delta),
                gameIq: clampPlayerAttr(prospect.attrs.gameIq + delta),
                clutch: clampPlayerAttr(prospect.attrs.clutch + delta),
                consistency: clampPlayerAttr((prospect.attrs.consistency ?? 74) + delta),
                adaptability: clampPlayerAttr((prospect.attrs.adaptability ?? 74) + delta),
                mentality: clampPlayerAttr((prospect.attrs.mentality ?? 74) + delta),
                intlExperience: clampPlayerAttr((prospect.attrs.intlExperience ?? 55) + delta * 0.7),
              },
            }
          : prospect;
      usedIgns.add(calibrated.ign.trim().toLowerCase());
      pool.push(calibrated);
    }
    pool.sort(() => Math.random() - 0.5);
  }

  const partnerSet = new Set((championship.partnerTeamNames ?? []).map((n) => n.trim().toLowerCase()));
  const controlledNormLocal = career?.controlledClub?.teamName.trim().toLowerCase() ?? "";

  const processTeamList = (
    teams: Team[],
    isSerieB = false,
    leagueSources: MutableExternalLeague[] = externalLeagues,
  ): Team[] => {
    let current = [...teams];
    // Série A com receita anual atua com força na janela;
    // clubes não-parceiros em ligas de Conferência (janela de 4 splits) têm PRIORIDADE E URGÊNCIA TOTAL!
    const moveChance = isSerieB ? 0.65 : intensity === "aggressive" ? 0.52 : 0.45;
    const maxMoves = isSerieB
      ? Math.max(4, Math.ceil(teams.length * 0.70))
      : Math.max(3, Math.ceil(teams.length * 0.50));
    let movesCount = 0;

    const isUrgentClub = (t: Team): boolean =>
      !isSerieB &&
      Boolean(championship.conferencesEnabled) &&
      !t.isPartner &&
      !partnerSet.has(t.name.trim().toLowerCase()) &&
      (!controlledNormLocal || t.name.trim().toLowerCase() !== controlledNormLocal);

    // Ordena colocando clubes em modo urgência (4 splits) na frente para garantir acesso ao mercado
    const shuffledOrder = [...teams].sort((a, b) => {
      const uA = isUrgentClub(a) ? 0 : 1;
      const uB = isUrgentClub(b) ? 0 : 1;
      if (uA !== uB) return uA - uB;
      return Math.random() - 0.5;
    });

    for (const original of shuffledOrder) {
      const liveTeam = current.find((t) => t.id === original.id);
      if (!liveTeam) continue;
      if (controlledNormLocal && liveTeam.name.trim().toLowerCase() === controlledNormLocal) continue;
      const urgent = isUrgentClub(liveTeam);
      const isRichSerieB = isSerieB && (liveTeam.budget ?? 0) >= 2500;
      if (!urgent && !isRichSerieB && movesCount >= maxMoves) break;
      if (!urgent && !isRichSerieB && Math.random() > moveChance) continue;
      const res = moveSingleTeam({
        team: liveTeam,
        allLeagueTeams: current,
        pool,
        region,
        career,
        game,
        isSerieB,
        externalLeagues: leagueSources,
        usedIgns,
        lockedIgns,
        isUrgentSurvival: urgent,
      });
      current = res.updatedAllTeams;
      if (res.newsItem) {
        news.push(res.newsItem);
        if (!urgent) movesCount++;
      }
      for (const extUpd of res.externalUpdates) {
        if (extUpd.championshipId !== championship.id) {
          externalUpdates.push(extUpd);
        }
      }
    }

    // 2ª e 3ª rodadas de URGÊNCIA para clubes não-parceiros no CBLOL que ainda estão abaixo da linha de Playoffs!
    // Quem só tem 4 splits para se estabilizar reforma o elenco de verdade para tentar pegar Playoffs.
    if (!isSerieB && championship.conferencesEnabled) {
      for (let pass = 0; pass < 2; pass++) {
        for (const orig of current) {
          const liveTeam = current.find((x) => x.id === orig.id);
          if (!liveTeam || !isUrgentClub(liveTeam)) continue;
          const st = pickStarters(ensureRoster(liveTeam) ?? []);
          const teamAvg = st.length > 0 ? st.reduce((s, p) => s + playerOverall(p), 0) / st.length : 0;
          // Se ainda está abaixo da linha de corte de Playoffs, vai agressivo pro mercado de novo!
          if (teamAvg >= playoffLineOvr + 2) continue;
          const res = moveSingleTeam({
            team: liveTeam,
            allLeagueTeams: current,
            pool,
            region,
            career,
            game,
            isSerieB: false,
            externalLeagues: leagueSources,
            usedIgns,
            lockedIgns,
            isUrgentSurvival: true,
          });
          current = res.updatedAllTeams;
          if (res.newsItem) {
            news.push(res.newsItem);
          }
          for (const extUpd of res.externalUpdates) {
            if (extUpd.championshipId !== championship.id) {
              externalUpdates.push(extUpd);
            }
          }
        }
      }
    }

    // 2ª rodada na Série B: clubes que ainda têm titular fraco (< 69 OVR) podem fazer mais 1 reforço
    if (isSerieB) {
      const secondPassOrder = [...current].sort(() => Math.random() - 0.5);
      let extraMoves = 0;
      const maxExtra = Math.max(2, Math.ceil(teams.length * 0.35));
      for (const t of secondPassOrder) {
        if (extraMoves >= maxExtra) break;
        const starters = pickStarters(ensureRoster(t) ?? []);
        const weakestOvr = starters.reduce((min, p) => Math.min(min, playerOverall(p)), 99);
        if (weakestOvr >= 69 || Math.random() > 0.45) continue;
        const liveTeam = current.find((x) => x.id === t.id);
        if (!liveTeam) continue;
        const res = moveSingleTeam({
          team: liveTeam,
          allLeagueTeams: current,
          pool,
          region,
          career,
          game,
          isSerieB: true,
          externalLeagues: leagueSources,
          usedIgns,
          lockedIgns,
        });
        current = res.updatedAllTeams;
        if (res.newsItem) {
          news.push(res.newsItem);
          extraMoves++;
        }
        for (const extUpd of res.externalUpdates) {
          if (extUpd.championshipId !== championship.id) {
            externalUpdates.push(extUpd);
          }
        }
      }
    }

    return current;
  };

  // Rodada de CONCORRÊNCIA MULTI-CLUBE (Bidding Wars): disputa entre clubes da liga pelos melhores agentes livres!
  // O jogador compara todos os pacotes completos (papel, projeto, liga, salário com retorno decrescente)
  // e fecha com o melhor projeto total, registrando os rivais derrotados em `competingClubs` para o TransferWindowFeed.
  const runMultiClubCompetitionPass = (teams: Team[], isSerieB = false): Team[] => {
    if (game !== "lol" || teams.length < 2 || pool.length === 0) return teams;
    let current = [...teams];
    const windowCtx: WindowContext = {
      phase: "offseason",
      deadlineUrgency: 0.35,
      currentStep: 1,
      splitLabel: championship.season ?? "Janela Atual",
      strictMode: true,
    };

    const topCandidates = [...pool]
      .filter((p) => !lockedIgns.has(p.ign.trim().toLowerCase()))
      .sort((a, b) => playerOverall(b) - playerOverall(a))
      .slice(0, 2);

    for (const cand of topCandidates) {
      const candKey = cand.ign.trim().toLowerCase();
      if (lockedIgns.has(candKey)) continue;
      const candOvr = playerOverall(cand);
      const negPlayer = toNegotiationPlayerFromSim({
        player: cand,
        region,
        isFreeAgent: true,
        lockedInWindow: false,
        career,
        game,
      });

      const bids: Parameters<typeof resolveCompetingOffers>[0]["bids"] = [];
      for (const t of current) {
        if (controlledNormLocal && t.name.trim().toLowerCase() === controlledNormLocal) continue;
        const tRoster = ensureRoster(t) ?? [];
        const tStarters = pickStarters(tRoster);
        const curRole = tStarters.find((p) => p.role === cand.role);
        if (!curRole || candOvr <= playerOverall(curRole) + 2) continue;
        const isImp = isPlayerImport(cand, region);
        const curImports = tStarters.filter((p) => isPlayerImport(p, region)).length;
        if (isImp && !isPlayerImport(curRole, region) && curImports >= getEffectiveImportCap(career)) continue;

        const clubBudget = getTeamBaseBudget(t, region, false, isSerieB, career, game);
        const buyerClub = toNegotiationClubFromSim({
          team: t,
          region,
          isSerieB,
          targetRole: cand.role,
          career,
          game,
          transferBudgetOverrideK: clubBudget,
          isAi: true,
          serieBFfpCapK: SERIE_B_FFP_CAP_K,
        });
        const expectedRole = computeExpectedSquadRole(negPlayer, buyerClub);
        const offeredSalary = Math.min(
          Math.max(40, buyerClub.wageBudgetCapK - buyerClub.currentPayrollK),
          Math.round(getPlayerSalary(cand, region, career, game) * 1.08),
        );
        bids.push({
          club: buyerClub,
          isImportForBuyer: isImp,
          clubOffer: { dealType: "permanent", feeK: 0, sellOnPct: 0, clubTitleBonusK: 0 },
          playerOffer: {
            salaryK: offeredSalary,
            signingBonusK: Math.min(Math.round(offeredSalary * 0.25), Math.round(buyerClub.transferBudgetK * 0.2)),
            splits: candOvr >= 82 ? 3 : 2,
            promisedRole: expectedRole,
            projectPitch: isSerieB ? "youth_protagonism" : buyerClub.strength >= 82 ? "worlds_title" : "local_dominance",
            starterGuarantee: expectedRole === "crucial" || candOvr >= 80,
            titleBonusK: buyerClub.strength >= 80 ? Math.round(offeredSalary * 0.2) : 0,
            agentFeePct: candOvr >= 84 ? 10 : 8,
            releaseClauseTier: "standard",
          },
        });
      }

      if (bids.length < 2) continue;
      const outcome = resolveCompetingOffers({
        mode: "simulator",
        seed: `compete:${championship.id}:${cand.ign}`,
        player: negPlayer,
        seller: null,
        window: windowCtx,
        bids: bids.slice(0, 4),
      });
      if (!outcome.winnerClubId || !outcome.winningOffer) continue;

      const winnerTeam = current.find((t) => t.id === outcome.winnerClubId);
      if (!winnerTeam) continue;
      const wRoster = ensureRoster(winnerTeam) ?? [];
      const wStarter = pickStarters(wRoster).find((p) => p.role === cand.role);
      if (!wStarter) continue;

      const poolIdx = pool.findIndex((p) => p.id === cand.id);
      if (poolIdx >= 0) pool.splice(poolIdx, 1);
      lockedIgns.add(candKey);
      usedIgns.add(candKey);

      const signedPlayer: Player = appendPlayerTeamHistory(
        {
          ...cand,
          id: `p_${candKey.replace(/[^a-z0-9]/g, "")}_${outcome.winnerClubId.slice(0, 5)}`,
          sub: false,
          salary: outcome.winningOffer.playerOffer.salaryK,
          contractSplits: outcome.winningOffer.playerOffer.splits,
          promisedRole: outcome.winningOffer.playerOffer.promisedRole,
          starterGuarantee: outcome.winningOffer.playerOffer.starterGuarantee,
          recentlyJoined: true,
        },
        winnerTeam.name,
      );
      const updatedRoster = wRoster
        .map((p) => (p.id === wStarter.id ? signedPlayer : p))
        .concat({ ...wStarter, sub: true });
      current = current.map((t) =>
        t.id === winnerTeam.id
          ? {
              ...t,
              roster: updatedRoster,
              players: updatedRoster.filter((p) => !p.sub).map((p) => p.ign),
              synergy: Math.max(0, (t.synergy ?? 10) - 10),
            }
          : t,
      );

      const rivalNames = outcome.rankedBids
        .filter((b) => b.clubId !== outcome.winnerClubId)
        .map((b) => b.clubName);
      news.push({
        id: uid(),
        headline: `⚔️ DISPUTA DE MERCADO: ${winnerTeam.name} vence ${rivalNames.join(", ")} e fecha com ${cand.ign} (OVR ${Math.round(candOvr)})!`,
        fromTeam: "Agente Livre",
        toTeam: winnerTeam.name,
        playerIgn: cand.ign,
        role: cand.role,
        kind: "signing",
        value: outcome.winningOffer.playerOffer.salaryK,
        date: new Date().toISOString(),
        competingClubs: rivalNames,
        decisionSummary: outcome.winningSummary,
      });
    }
    return current;
  };

  let updatedTeamsA = processTeamList(runMultiClubCompetitionPass(championship.teams, false), false, externalLeagues);
  let updatedTeamsB: Team[] | undefined;

  if (championship.serieB) {
    // Injeta novas promessas e agentes livres regionais/internacionais no mercado para a Série B
    // (evita que a Série B fique sem opções depois de a Série A comprar os melhores do pool)
    const roles: PlayerRole[] = ["top", "jungle", "mid", "adc", "support"];
    const scoutRegions = [region, region, region, "LCK", "LEC", "LCS", "LPL"];
    const batchTag = `${championship.id}-${Date.now()}`;
    for (let i = 0; i < 15; i++) {
      const role = roles[i % roles.length];
      const scoutReg = scoutRegions[i % scoutRegions.length];
      const baseOvr = NEW_PLAYER_BASE_OVR + Math.floor(Math.random() * 11); // OVR 100..110
      const prospect = generateAcademyRookie({
        role,
        region: scoutReg,
        seedKey: `sb-scout-${batchTag}-${i}`,
        baseOverall: baseOvr,
        usedIgns,
      });
      usedIgns.add(prospect.ign.trim().toLowerCase());
      pool.push(prospect);
    }
    pool.sort(() => Math.random() - 0.5);

    // Permite que a Série B também negocie com reservas e fins de contrato da Série A da própria liga
    const domesticSerieAEntry: MutableExternalLeague = {
      champ: championship,
      region,
      teams: updatedTeamsA.map((t) => ({ ...t, roster: ensureRoster(t) })),
      serieBTeams: [],
    };
    const serieBSources: MutableExternalLeague[] = [domesticSerieAEntry, ...externalLeagues];
    updatedTeamsB = processTeamList(championship.serieB.teams, true, serieBSources);
    updatedTeamsA = domesticSerieAEntry.teams;
  }

  const controlledNorm = career?.controlledClub?.teamName.trim().toLowerCase() ?? "";
  const finalizeTeams = (list: Team[], tag: string) =>
    list.map((t) =>
      controlledNorm && t.name.trim().toLowerCase() === controlledNorm
        ? t
        : ensureFullFiveStarters(t, region, usedIgns, `${tag}:${championship.id}`),
    );

  return {
    updatedTeams: finalizeTeams(updatedTeamsA, "mktA"),
    updatedSerieBTeams: updatedTeamsB ? finalizeTeams(updatedTeamsB, "mktB") : undefined,
    news,
    remainingFreeAgents: pool,
    externalUpdates,
  };
}

/**
 * Janela viva DURANTE o split em ligas locais:
 * Sem precisar clicar ou aprovar nada, após partidas da liga local os times avaliam
 * seu desempenho e fazem movimentações autônomas (dentro ou fora da liga, inclusive
 * em ligas ainda não simuladas, com reposição automática inteligente).
 * Bloqueado em campeonatos internacionais.
 */
export function runMidSplitMarketTick(params: {
  championship: Championship;
  allChampionships?: Championship[];
  career?: CareerLedger;
  loserTeamId?: string;
  division?: 1 | 2;
}): {
  teams: Team[];
  serieBTeams?: Team[];
  news: TransferNews[];
  externalUpdates: ExternalLeagueUpdate[];
} {
  const { championship, allChampionships = [], career, loserTeamId, division = 1 } = params;
  if (isBlockedInternational(championship)) {
    return {
      teams: championship.teams,
      serieBTeams: championship.serieB?.teams,
      news: [],
      externalUpdates: [],
    };
  }

  const region = championship.region || "CBLOL";
  const game = (championship.game ?? "lol") as GameId;
  const list = division === 2 ? (championship.serieB?.teams ?? []) : championship.teams;
  if (list.length < 2) {
    return {
      teams: championship.teams,
      serieBTeams: championship.serieB?.teams,
      news: [],
      externalUpdates: [],
    };
  }

  // Ritmo orgânico ao longo do split: clubes não-parceiros no CBLOL (4 splits p/ sobreviver)
  // reagem com URGÊNCIA quando entram em má fase para tentar buscar vaga nos Playoffs!
  const partnerSetMid = new Set((championship.partnerTeamNames ?? []).map((n) => n.trim().toLowerCase()));
  const loserTeam = loserTeamId ? list.find((t) => t.id === loserTeamId) : undefined;
  const isLoserUrgent =
    division === 1 &&
    Boolean(championship.conferencesEnabled) &&
    Boolean(loserTeam) &&
    !loserTeam!.isPartner &&
    !partnerSetMid.has(loserTeam!.name.trim().toLowerCase());
  const loserState = loserTeamId ? championship.momentum?.[loserTeamId] : undefined;
  const inCrisis = (loserState?.form ?? 50) < 44 || (loserState?.streak ?? 0) <= -3;
  const urgentPressure = isLoserUrgent && ((loserState?.form ?? 50) < 49 || (loserState?.streak ?? 0) <= -2);
  const triggerChance = urgentPressure ? 0.42 : inCrisis ? 0.16 : 0.04;
  if (Math.random() > triggerChance) {
    return {
      teams: championship.teams,
      serieBTeams: championship.serieB?.teams,
      news: [],
      externalUpdates: [],
    };
  }

  const externalLeagues = buildExternalLeagues(championship, allChampionships, game);
  const allGlobalTeams: Team[] = [
    ...championship.teams,
    ...(championship.serieB?.teams ?? []),
    ...allChampionships.flatMap((c) => [...c.teams, ...(c.serieB?.teams ?? [])]),
  ];
  const retiredIgns = collectRetiredIgns([championship, ...allChampionships], game);
  const usedIgns = collectUsedIgns(allGlobalTeams, retiredIgns);
  const pool: Player[] = GLOBAL_FREE_AGENT_POOL
    .map((fa, i) => ({ ...fa, id: `fa_${i + 1}_${Date.now()}` }))
    .filter((p) => !usedIgns.has(p.ign.trim().toLowerCase()))
    .sort(() => Math.random() - 0.5);

  // Escolhe preferencialmente o perdedor em crise / urgência de 4 splits
  const controlledNormMid = career?.controlledClub?.teamName.trim().toLowerCase() ?? "";
  const target =
    ((urgentPressure || inCrisis) && loserTeam ? loserTeam : undefined) ??
    list[Math.floor(Math.random() * list.length)];
  if (!target || (controlledNormMid && target.name.trim().toLowerCase() === controlledNormMid)) {
    return {
      teams: championship.teams,
      serieBTeams: championship.serieB?.teams,
      news: [],
      externalUpdates: [],
    };
  }

  // Se for reforço de urgência no meio do split, injeta opções calibradas para o OVR real da liga
  if (urgentPressure) {
    const allStartersOvr = list.flatMap((t) => pickStarters(ensureRoster(t) ?? []).map((p) => playerOverall(p)));
    const avgLeague =
      allStartersOvr.length > 0 ? allStartersOvr.reduce((s, v) => s + v, 0) / allStartersOvr.length : 82;
    const roles: PlayerRole[] = ["top", "jungle", "mid", "adc", "support"];
    for (let i = 0; i < 6; i++) {
      const role = roles[i % roles.length];
      const targetOvr = Math.max(NEW_PLAYER_BASE_OVR, Math.round(avgLeague - 5 + Math.random() * 8));
      const balancedRegs = ["LCK", "LPL", "LEC", "LCS", "CBLOL", "LCP"];
      const p = generateAcademyRookie({
        role,
        region: i % 3 === 0 ? balancedRegs[i % balancedRegs.length] : region,
        seedKey: `mid-urgent-${championship.id}-${Date.now()}-${i}`,
        baseOverall: targetOvr,
        usedIgns,
      });
      const delta = targetOvr - playerOverall(p);
      const ready: Player =
        delta > 1
          ? {
              ...p,
              age: 20 + (i % 5),
              attrs: {
                ...p.attrs,
                mechanics: clampPlayerAttr(p.attrs.mechanics + delta),
                gameIq: clampPlayerAttr(p.attrs.gameIq + delta),
                clutch: clampPlayerAttr(p.attrs.clutch + delta),
                consistency: clampPlayerAttr((p.attrs.consistency ?? 74) + delta),
                adaptability: clampPlayerAttr((p.attrs.adaptability ?? 74) + delta),
                mentality: clampPlayerAttr((p.attrs.mentality ?? 74) + delta),
              },
            }
          : p;
      usedIgns.add(ready.ign.trim().toLowerCase());
      pool.push(ready);
    }
  }

  const res = moveSingleTeam({
    team: target,
    allLeagueTeams: list,
    pool,
    region,
    career,
    game,
    isSerieB: division === 2,
    externalLeagues,
    usedIgns,
    isMidSplit: true,
    isUrgentSurvival: urgentPressure,
  });

  if (!res.newsItem) {
    return {
      teams: championship.teams,
      serieBTeams: championship.serieB?.teams,
      news: [],
      externalUpdates: [],
    };
  }

  return {
    teams: division === 1 ? res.updatedAllTeams : championship.teams,
    serieBTeams: division === 2 ? res.updatedAllTeams : championship.serieB?.teams,
    news: [res.newsItem],
    externalUpdates: res.externalUpdates,
  };
}

/**
 * Executa uma Janela de Transferências GLOBAL e INDEPENDENTE para todas as ligas locais
 * de um jogo (simuladas ou não), sem precisar simular nenhuma partida.
 */
export function runGlobalTransferWindow(params: {
  championships: Championship[];
  game: GameId;
  career?: CareerLedger;
}): { updatedChampionships: Championship[]; totalMoves: number } {
  const { game, career } = params;
  let current = params.championships.map((c) => ({ ...c }));
  const localIds = current
    .filter((c) => (c.game ?? "lol") === game && !isBlockedInternational(c) && c.teams.length > 0)
    .map((c) => c.id)
    .sort(() => Math.random() - 0.5);

  let pool: Player[] | undefined;
  let totalMoves = 0;
  const lockedIgns = new Set<string>();

  for (const id of localIds) {
    const champ = current.find((c) => c.id === id);
    if (!champ) continue;

    const res = runAutonomousMarket({
      championship: champ,
      allChampionships: current,
      career,
      freeAgentsPool: pool,
      intensity: "normal",
      lockedIgns,
    });
    pool = res.remainingFreeAgents;
    totalMoves += res.news.length;

    current = current.map((c) => {
      if (c.id !== id) return c;
      return {
        ...c,
        teams: res.updatedTeams,
        serieB: c.serieB && res.updatedSerieBTeams ? { ...c.serieB, teams: res.updatedSerieBTeams } : c.serieB,
        transferHistory:
          res.news.length > 0
            ? [...res.news, ...(c.transferHistory ?? [])].slice(0, 40)
            : c.transferHistory,
      };
    });

    if (res.externalUpdates.length > 0) {
      current = applyExternalUpdatesToChampionships(current, res.externalUpdates);
    }
  }

  return { updatedChampionships: current, totalMoves };
}

/**
 * Reação orgânica de elenco ao cair da Série A para a Série B:
 * - NÃO é regra absoluta: estrelas (OVR >= 74) podem pedir para sair, mas se o clube
 *   tiver orçamento forte ou projeto de subida rápida (cultura/elenco forte), podem aceitar ficar!
 * - Se saírem, podem ser absorvidos por times da Série A (Tier 1) ou irem pro mercado livre,
 *   e o time rebaixado repõe buscando peças no mercado global (Europa, Ásia, Américas, Tier 1 local)
 *   ou base como último recurso.
 */
export function processRelegationMarketReactions(params: {
  teamsA: Team[];
  teamsB: Team[];
  relegatedTeamIds: string[];
  region: string;
  game: GameId;
  career?: CareerLedger;
  controlledTeamName?: string;
  retiredIgns?: Set<string>;
}): {
  teamsA: Team[];
  teamsB: Team[];
  news: TransferNews[];
} {
  const { relegatedTeamIds, region, game, career, controlledTeamName, retiredIgns } = params;
  if (relegatedTeamIds.length === 0) {
    return { teamsA: params.teamsA, teamsB: params.teamsB, news: [] };
  }

  const controlledNorm = controlledTeamName?.trim().toLowerCase() || "";
  let nextA = params.teamsA.map((t) => ({ ...t, roster: ensureRoster(t) }));
  let nextB = params.teamsB.map((t) => ({ ...t, roster: ensureRoster(t) }));
  const news: TransferNews[] = [];
  const nowIso = new Date().toISOString();

  const usedIgns = new Set<string>(retiredIgns);
  for (const t of [...nextA, ...nextB]) {
    for (const p of t.roster ?? []) usedIgns.add(p.ign.trim().toLowerCase());
  }

  const freePool: Player[] = GLOBAL_FREE_AGENT_POOL.filter(
    (p) => !usedIgns.has(p.ign.trim().toLowerCase()),
  ).map((p) => ({ ...p, id: uid() }));

  for (const relId of relegatedTeamIds) {
    const teamIdx = nextB.findIndex((t) => t.id === relId);
    if (teamIdx < 0) continue;
    const team = nextB[teamIdx];
    // Nunca altera automaticamente o elenco do clube controlado manualmente pelo usuário
    if (controlledNorm && team.name.trim().toLowerCase() === controlledNorm) continue;

    let roster = [...(team.roster ?? [])];
    const starters = pickStarters(roster);
    if (starters.length === 0) continue;

    const avgOvr =
      starters.reduce((sum, p) => sum + playerOverall(p), 0) / starters.length;
    const clubBudget = getTeamBaseBudget(team, region, false, false, career, game);
    const hasBigMoney = clubBudget >= 1400;
    const hasBounceBackProject = (team.culture ?? 50) >= 66 || avgOvr >= 75;

    // Avalia os 2 maiores destaques (OVR >= 74)
    const stars = [...starters]
      .filter((p) => playerOverall(p) >= 74)
      .sort((a, b) => playerOverall(b) - playerOverall(a))
      .slice(0, 2);

    let departures = 0;

    for (const star of stars) {
      const starOvr = Math.round(playerOverall(star));
      // Probabilidade orgânica de querer sair (não absoluta!)
      let leaveChance = starOvr >= 82 ? 0.78 : starOvr >= 78 ? 0.62 : 0.45;
      if (hasBigMoney) leaveChance -= 0.22; // proposta salarial pesada segura
      if (hasBounceBackProject) leaveChance -= 0.18; // promessa de subida garantida segura
      leaveChance = Math.max(0.15, Math.min(0.85, leaveChance));

      if (Math.random() >= leaveChance) {
        // Estrela decidiu FICAR na Série B por grana/projeto!
        news.push({
          id: uid(),
          headline: `💰 PROJETO DE VOLTA: ${star.ign} (OVR ${starOvr}) recusou sair e renovou com a ${team.name} para liderar o retorno à Série A!`,
          fromTeam: team.name,
          toTeam: team.name,
          playerIgn: star.ign,
          role: star.role,
          kind: "signing",
          date: nowIso,
        });
        continue;
      }

      // Estrela decidiu SAIR!
      departures++;
      roster = roster.filter((p) => p.id !== star.id);

      // 1. Tenta um clube da Série A (Tier 1) absorver a estrela na mesma rota
      let absorbedByA: Team | null = null;
      let displacedFromA: Player | null = null;
      for (let i = 0; i < nextA.length; i++) {
        const buyer = nextA[i];
        if (controlledNorm && buyer.name.trim().toLowerCase() === controlledNorm) continue;
        const buyerRoster = [...(buyer.roster ?? [])];
        const buyerStarter = pickStarters(buyerRoster).find((p) => p.role === star.role);
        if (buyerStarter && playerOverall(buyerStarter) < starOvr - 2) {
          absorbedByA = buyer;
          displacedFromA = buyerStarter;
          const updatedBuyerRoster = buyerRoster
            .filter((p) => p.id !== buyerStarter.id)
            .concat(appendPlayerTeamHistory({ ...star, sub: false }, team.name, buyer.name));
          nextA[i] = {
            ...buyer,
            roster: updatedBuyerRoster,
            players: updatedBuyerRoster.filter((p) => !p.sub).map((p) => p.ign),
            synergy: Math.max(0, (buyer.synergy ?? 15) - 6),
          };
          break;
        }
      }

      if (absorbedByA) {
        news.push({
          id: uid(),
          headline: `✈️ SAÍDA NA QUEDA: ${absorbedByA.name} (Série A) contratou ${star.ign} (OVR ${starOvr}) após o rebaixamento da ${team.name}!`,
          fromTeam: team.name,
          toTeam: absorbedByA.name,
          playerIgn: star.ign,
          role: star.role,
          kind: "signing",
          date: nowIso,
        });
      } else {
        news.push({
          id: uid(),
          headline: `🚪 RESCISÃO NA QUEDA: ${star.ign} (OVR ${starOvr}) deixou a ${team.name} após o rebaixamento para a Série B.`,
          fromTeam: team.name,
          toTeam: "Agente Livre",
          playerIgn: star.ign,
          role: star.role,
          kind: "release",
          date: nowIso,
        });
      }

      // 2. Reposição LIVRE: pode buscar no mercado global (Europa, Ásia, Américas), Tier 1 local (jogador preterido) ou base!
      let replacement: Player | null = null;
      let repOrigin = "Mercado Global";

      // a) Tenta buscar o jogador que perdeu vaga na Série A (Tier 1 local!)
      if (displacedFromA && Math.random() < 0.45) {
        replacement = appendPlayerTeamHistory(
          { ...displacedFromA, sub: false },
          absorbedByA?.name,
          team.name,
        );
        repOrigin = `${absorbedByA?.name ?? "Série A"}`;
      }

      // b) Busca no pool global (Europa, Coreia, China, Américas, Brasil) compatível com a rota e limite de 2 imports
      if (!replacement) {
        const importCapRel = getEffectiveImportCap(career);
        const curImportsRel = pickStarters(roster).filter((p) => isPlayerImport(p, region)).length;
        const candidates = freePool
          .filter(
            (p) =>
              p.role === star.role &&
              !usedIgns.has(p.ign.trim().toLowerCase()) &&
              !(isPlayerImport(p, region) && curImportsRel >= importCapRel) &&
              playerOverall(p) <= Math.max(76, starOvr - 2) &&
              playerOverall(p) >= 64,
          )
          .sort((a, b) => playerOverall(b) - playerOverall(a));
        if (candidates.length > 0) {
          const pickedIdx = Math.floor(Math.random() * Math.min(6, candidates.length));
          const chosen = candidates[pickedIdx];
          replacement = appendPlayerTeamHistory(
            { ...chosen, id: uid(), sub: false },
            team.name,
          );
          usedIgns.add(chosen.ign.trim().toLowerCase());
          const idxInPool = freePool.findIndex((p) => p.ign === chosen.ign);
          if (idxInPool >= 0) freePool.splice(idxInPool, 1);
          repOrigin = chosen.country ? `Mercado (${chosen.country})` : "Mercado Global";
        }
      }

      // c) Fallback: promoção da base / reserva
      if (!replacement) {
        const existingSubIdx = roster.findIndex((p) => p.sub && p.role === star.role);
        if (existingSubIdx >= 0) {
          replacement = { ...roster[existingSubIdx], sub: false };
          roster.splice(existingSubIdx, 1);
          repOrigin = "Banco / Reserva";
        } else {
          replacement = appendPlayerTeamHistory(
            generateAcademyRookie({
              role: star.role,
              region: team.region || region,
              seedKey: `rel-rep:${team.id}:${star.id}:${Date.now()}`,
              baseOverall: Math.min(73, starOvr - 4),
              usedIgns,
            }),
            `Academy · ${team.name}`,
            team.name,
          );
          repOrigin = "Base / Academy";
        }
      }

      roster.push(replacement);
      news.push({
        id: uid(),
        headline: `🌍 REPOSIÇÃO SÉRIE B: ${team.name} buscou ${replacement.ign} (${repOrigin}) para a vaga de ${star.ign}!`,
        fromTeam: repOrigin,
        toTeam: team.name,
        playerIgn: replacement.ign,
        role: replacement.role,
        kind: "signing",
        date: nowIso,
      });
    }

    if (departures > 0) {
      nextB[teamIdx] = {
        ...team,
        roster,
        manualRoster: true,
        players: roster.filter((p) => !p.sub).map((p) => p.ign),
        synergy: Math.max(0, (team.synergy ?? 15) - 6 * departures),
      };
    }
  }

  const ensureAll = (list: Team[], tag: string) =>
    list.map((t) =>
      controlledNorm && t.name.trim().toLowerCase() === controlledNorm
        ? t
        : ensureFullFiveStarters(t, region, usedIgns, tag),
    );

  return { teamsA: ensureAll(nextA, "relA"), teamsB: ensureAll(nextB, "relB"), news };
}

/** Teto oficial de Fair Play Financeiro (FFP) por aporte/doação na Série B: $5.000k ($5M). */
export const SERIE_B_FFP_CAP_K = 5000;

/**
 * Reforma IMEDIATA e DETERMINÍSTICA de elenco quando um clube da Série B recebe uma doação:
 * respeita o teto de Fair Play Financeiro ($5M efetivos) e o Escudo OVR 83+ da Série A,
 * contratando na hora de 1 a 3 reforços proporcionais ao valor efetivo pós-FFP.
 */
export function runImmediateDonationRebuild(params: {
  championships: Championship[];
  championshipId?: string;
  targetTeamName: string;
  amountK: number;
  game: GameId;
  career?: CareerLedger;
  controlledTeamName?: string;
}): {
  updatedChampionships: Championship[];
  signedNames: string[];
  totalSpentK: number;
} {
  const { championships, championshipId, targetTeamName, amountK, game, career, controlledTeamName } =
    params;
  const effectiveAmountK = Math.min(amountK, SERIE_B_FFP_CAP_K);
  const targetSignings =
    effectiveAmountK >= 4000
      ? 3
      : effectiveAmountK >= 1500
        ? 2
        : effectiveAmountK >= 300
          ? 1
          : 0;

  if (targetSignings === 0) {
    return { updatedChampionships: championships, signedNames: [], totalSpentK: 0 };
  }

  const targetKey = targetTeamName.trim().toLowerCase();
  const controlledKey = (controlledTeamName ?? "").trim().toLowerCase();

  // Prioriza o campeonato atualmente aberto (se informado), depois o mais recente que contém o time na Série B
  const hostChamp =
    (championshipId
      ? championships.find(
          (c) =>
            c.id === championshipId &&
            (c.game ?? "lol") === game &&
            c.serieB?.teams.some((t) => t.name.trim().toLowerCase() === targetKey),
        )
      : undefined) ??
    [...championships]
      .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
      .find(
        (c) =>
          (c.game ?? "lol") === game &&
          c.serieB?.teams.some((t) => t.name.trim().toLowerCase() === targetKey),
      );

  if (!hostChamp || !hostChamp.serieB) {
    return { updatedChampionships: championships, signedNames: [], totalSpentK: 0 };
  }

  const region = hostChamp.region || "CBLOL";
  const allGlobalTeams: Team[] = championships.flatMap((c) => [
    ...c.teams,
    ...(c.serieB?.teams ?? []),
  ]);
  const retiredIgns = collectRetiredIgns(championships, game);
  const usedIgns = collectUsedIgns(allGlobalTeams, retiredIgns);
  const lockedIgns = new Set<string>();

  // Fontes vendedoras externas (exclui o clube controlado pelo usuário)
  const externalLeagues = buildExternalLeagues(hostChamp, championships, game).map((ext) => ({
    ...ext,
    teams: ext.teams.filter((t) => !controlledKey || t.name.trim().toLowerCase() !== controlledKey),
    serieBTeams: ext.serieBTeams.filter(
      (t) => !controlledKey || t.name.trim().toLowerCase() !== controlledKey,
    ),
  }));

  const domesticSerieAEntry: MutableExternalLeague = {
    champ: hostChamp,
    region,
    teams: hostChamp.teams
      .filter((t) => !controlledKey || t.name.trim().toLowerCase() !== controlledKey)
      .map((t) => ({ ...t, roster: ensureRoster(t) })),
    serieBTeams: [],
  };
  const leagueSources: MutableExternalLeague[] = [domesticSerieAEntry, ...externalLeagues];

  // Pool de agentes livres + scouts de alto nível proporcionais à doação
  const pool: Player[] = GLOBAL_FREE_AGENT_POOL.map((fa, i) => ({
    ...fa,
    id: `fa_don_${i + 1}_${Date.now()}`,
  })).filter((p) => !usedIgns.has(p.ign.trim().toLowerCase()));

  const allRoles: PlayerRole[] = ["top", "jungle", "mid", "adc", "support"];
  // Scouts pós-FFP limitados abaixo do Escudo OVR 83+ da Série A (máx OVR 80 na Série B)
  const minScoutOvr = effectiveAmountK >= 3500 ? NEW_PLAYER_BASE_OVR + 6 : effectiveAmountK >= 1500 ? NEW_PLAYER_BASE_OVR + 3 : NEW_PLAYER_BASE_OVR;
  const maxScoutOvr = effectiveAmountK >= 3500 ? NEW_PLAYER_BASE_OVR + 16 : effectiveAmountK >= 1500 ? NEW_PLAYER_BASE_OVR + 11 : NEW_PLAYER_BASE_OVR + 7;
  const batchId = `${hostChamp.id}-${Date.now()}`;
  // Garante 10 scouts NACIONAIS (2 por rota) + 5 scouts estrangeiros distribuídos igualmente entre todas as regiões
  const intlScoutRegions = ["LCK", "LPL", "LEC", "LCS", "CBLOL", "LCP"].filter(
    (r) => r !== normalizeRegion(region, game),
  );
  for (let i = 0; i < 15; i++) {
    const role = allRoles[i % allRoles.length];
    const scoutReg = i < 10 ? region : intlScoutRegions[(i - 10) % Math.max(1, intlScoutRegions.length)] ?? region;
    const baseOvr =
      minScoutOvr + Math.floor(Math.random() * Math.max(1, maxScoutOvr - minScoutOvr + 1));
    const prospect = generateAcademyRookie({
      role,
      region: scoutReg,
      seedKey: `don-scout-${batchId}-${i}`,
      baseOverall: baseOvr,
      usedIgns,
    });
    usedIgns.add(prospect.ign.trim().toLowerCase());
    pool.push(prospect);
  }

  let serieBList: Team[] = hostChamp.serieB.teams.map((t) =>
    ensureFullFiveStarters(t, region, usedIgns, `preDon:${hostChamp.id}`),
  );
  const buyerIdx = serieBList.findIndex((t) => t.name.trim().toLowerCase() === targetKey);
  if (buyerIdx < 0) {
    return { updatedChampionships: championships, signedNames: [], totalSpentK: 0 };
  }

  let buyer: Team = serieBList[buyerIdx];
  let buyerRoster: Player[] = [...(buyer.roster ?? [])];
  let remainingBudget =
    buyer.budget ?? getTeamBaseBudget(buyer, region, false, true, career, game);
  const upgradedRoles = new Set<PlayerRole>();
  const news: TransferNews[] = [];
  const externalUpdates: ExternalLeagueUpdate[] = [];
  const signedNames: string[] = [];
  let totalSpentK = 0;

  for (let step = 0; step < targetSignings; step++) {
    const starters = pickStarters(buyerRoster);
    const starterByRole = new Map<PlayerRole, Player>(starters.map((s) => [s.role, s]));
    const ownIgns = new Set(buyerRoster.map((p) => p.ign.trim().toLowerCase()));

    // Escolhe a rota mais fraca que ainda não foi reforçada nesta doação
    const candidateRoles = allRoles
      .filter((r) => !upgradedRoles.has(r))
      .sort((a, b) => {
        const oa = starterByRole.get(a) ? playerOverall(starterByRole.get(a)!) : 0;
        const ob = starterByRole.get(b) ? playerOverall(starterByRole.get(b)!) : 0;
        return oa - ob;
      });
    const targetRole = candidateRoles[0];
    if (!targetRole) break;

    const currentStarter = starterByRole.get(targetRole);
    const currentOvr = currentStarter ? playerOverall(currentStarter) : 0;
    const importCap = getEffectiveImportCap(career);
    const currentImports = starters.filter((p) => isPlayerImport(p, region)).length;
    const currentIsImp = currentStarter ? isPlayerImport(currentStarter, region) : false;

    // Busca o MELHOR reforço real para `targetRole` dentro do orçamento (sem sorteio que pula!)
    type Pick =
      | {
          source: "league";
          extLeague: MutableExternalLeague;
          isSellerSerieB: boolean;
          seller: Team;
          player: Player;
          ovr: number;
          cost: number;
        }
      | {
          source: "pool";
          poolIdx: number;
          player: Player;
          ovr: number;
          cost: number;
        };

    let bestPick: Pick | null = null;
    const maxSpendThisSlot = Math.max(
      remainingBudget * (amountK >= 10000 ? 0.65 : 0.58),
      remainingBudget / Math.max(1, targetSignings - step),
    );

    // 1) Procura em ligas globais + Série A doméstica
    for (const ext of leagueSources) {
      const groups: Array<{ teams: Team[]; isSerieB: boolean }> = [
        { teams: ext.teams, isSerieB: false },
        ...(ext.serieBTeams.length > 0 ? [{ teams: ext.serieBTeams, isSerieB: true }] : []),
      ];
      for (const grp of groups) {
        for (const seller of grp.teams) {
          if (seller.id === buyer.id || seller.name.trim().toLowerCase() === targetKey) continue;
          const sellerRoster = ensureRoster(seller) ?? [];
          const sellerStarters = pickStarters(sellerRoster);
          for (const p of sellerRoster) {
            if (p.role !== targetRole) continue;
            const pKey = p.ign.trim().toLowerCase();
            if (ownIgns.has(pKey) || lockedIgns.has(pKey)) continue;
            const candIsImp = isPlayerImport(p, region);
            if (candIsImp && !currentIsImp && currentImports >= importCap) continue;
            const pOvr = playerOverall(p);
            if (pOvr <= currentOvr + 1) continue;
            const salary = getPlayerSalary(p, region, career, game);
            const buyout = getPlayerBuyout(p, ext.region, career, game);
            const totalCost = salary + buyout;
            if (totalCost > maxSpendThisSlot || totalCost > remainingBudget) continue;

            const interest = evaluatePlayerTransferInterest({
              player: p,
              targetTeam: { ...buyer, budget: remainingBudget },
              targetStarters: starters,
              replacedStarter: currentStarter,
              fromTeam: seller,
              fromStarters: sellerStarters,
              fromRegion: ext.region,
              isImport: isPlayerImport(p, region),
              isSerieB: true,
              career,
              game,
            });
            if (!interest.accepts) continue;

            if (!bestPick || pOvr > bestPick.ovr) {
              bestPick = {
                source: "league",
                extLeague: ext,
                isSellerSerieB: grp.isSerieB,
                seller,
                player: p,
                ovr: pOvr,
                cost: totalCost,
              };
            }
          }
        }
      }
    }

    // 2) Procura no pool de agentes livres + scouts de alto nível
    for (let i = 0; i < pool.length; i++) {
      const fa = pool[i];
      if (fa.role !== targetRole) continue;
      const pKey = fa.ign.trim().toLowerCase();
      if (ownIgns.has(pKey) || lockedIgns.has(pKey)) continue;
      const candIsImp = isPlayerImport(fa, region);
      if (candIsImp && !currentIsImp && currentImports >= importCap) continue;
      const pOvr = playerOverall(fa);
      // Escudo OVR 83+ da Série A também vale para agentes livres/scouts na Série B
      if (pOvr >= 83) continue;
      if (pOvr <= currentOvr) continue;
      const salary = getPlayerSalary(fa, region, career, game);
      if (salary > maxSpendThisSlot || salary > remainingBudget) continue;

      if (!bestPick || pOvr > bestPick.ovr) {
        bestPick = {
          source: "pool",
          poolIdx: i,
          player: fa,
          ovr: pOvr,
          cost: salary,
        };
      }
    }

    upgradedRoles.add(targetRole);
    if (!bestPick) continue;

    const chosen = bestPick.player;
    const chosenKey = chosen.ign.trim().toLowerCase();
    lockedIgns.add(chosenKey);
    usedIgns.add(chosenKey);

    const bought: Player = appendPlayerTeamHistory(
      {
        ...chosen,
        id: `p_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        sub: false,
        contractSplits: bestPick.ovr >= 82 ? 3 : 2,
      },
      bestPick.source === "league" ? bestPick.seller.name : undefined,
      buyer.name,
    );

    if (currentStarter) {
      buyerRoster = buyerRoster.filter((p) => p.id !== currentStarter.id).concat(bought);
      pool.push(appendPlayerTeamHistory({ ...currentStarter, sub: false }, buyer.name));
    } else {
      buyerRoster = buyerRoster.concat(bought);
    }

    remainingBudget = Math.max(600, remainingBudget - bestPick.cost);
    totalSpentK += bestPick.cost;
    signedNames.push(`${bought.ign} (${bought.role.toUpperCase()} · OVR ${Math.round(bestPick.ovr)})`);

    if (bestPick.source === "league") {
      const { extLeague, isSellerSerieB, seller } = bestPick;
      const { updatedSeller, replacementNews } = replenishSellerTeam({
        seller,
        soldPlayer: chosen,
        sellerRegion: extLeague.region,
        isSerieB: isSellerSerieB,
        pool,
        usedIgns,
        career,
        game,
      });
      const safeSeller = ensureFullFiveStarters(
        updatedSeller,
        extLeague.region,
        usedIgns,
        `donSeller:${extLeague.champ.id}`,
      );
      if (isSellerSerieB) {
        extLeague.serieBTeams = extLeague.serieBTeams.map((t) =>
          t.id === seller.id ? safeSeller : t,
        );
      } else {
        extLeague.teams = extLeague.teams.map((t) => (t.id === seller.id ? safeSeller : t));
      }
      if (extLeague.champ.id !== hostChamp.id) {
        externalUpdates.push({
          championshipId: extLeague.champ.id,
          teamId: seller.id,
          isSerieB: isSellerSerieB,
          updatedTeam: safeSeller,
          newsItem: replacementNews,
        });
      }
      news.push({
        id: uid(),
        headline: `💥 REFORMA NA SÉRIE B: ${buyer.name} contratou ${bought.ign} (OVR ${Math.round(bestPick.ovr)}, ex-${seller.name}) por $${bestPick.cost.toLocaleString("pt-BR")}k!`,
        fromTeam: seller.name,
        toTeam: buyer.name,
        playerIgn: bought.ign,
        role: bought.role,
        kind: "signing",
        value: bestPick.cost,
        date: new Date().toISOString(),
      });
    } else {
      pool.splice(bestPick.poolIdx, 1);
      news.push({
        id: uid(),
        headline: `💥 REFORMA NA SÉRIE B: ${buyer.name} fechou com ${bought.ign} [${bought.country || "INT"}] (OVR ${Math.round(bestPick.ovr)}) por $${bestPick.cost.toLocaleString("pt-BR")}k!`,
        fromTeam: "Mercado Global",
        toTeam: buyer.name,
        playerIgn: bought.ign,
        role: bought.role,
        kind: "signing",
        value: bestPick.cost,
        date: new Date().toISOString(),
      });
    }

    buyer = {
      ...buyer,
      roster: buyerRoster,
      manualRoster: true,
      budget: remainingBudget,
      players: buyerRoster.filter((p) => !p.sub).map((p) => p.ign),
      synergy: Math.max(0, (buyer.synergy ?? 10) - 5),
    };
  }

  if (signedNames.length === 0) {
    return { updatedChampionships: championships, signedNames: [], totalSpentK: 0 };
  }

  serieBList = serieBList.map((t, idx) =>
    idx === buyerIdx
      ? ensureFullFiveStarters(buyer, region, usedIgns, `donBuyer:${hostChamp.id}`)
      : controlledKey && t.name.trim().toLowerCase() === controlledKey
        ? t
        : ensureFullFiveStarters(t, region, usedIgns, `donB:${hostChamp.id}`),
  );

  const domAById = new Map(domesticSerieAEntry.teams.map((t) => [t.id, t]));
  const nextHostTeamsA = hostChamp.teams.map((t) => {
    const updated = domAById.get(t.id);
    if (!updated) return t;
    return ensureFullFiveStarters(updated, region, usedIgns, `donA:${hostChamp.id}`);
  });

  let nextChamps = championships.map((c) => {
    if (c.id !== hostChamp.id) return c;
    return {
      ...c,
      teams: nextHostTeamsA,
      serieB: c.serieB ? { ...c.serieB, teams: serieBList } : c.serieB,
      transferHistory: [...news, ...(c.transferHistory ?? [])].slice(0, 40),
      updatedAt: Date.now(),
    };
  });

  if (externalUpdates.length > 0) {
    nextChamps = applyExternalUpdatesToChampionships(nextChamps, externalUpdates);
  }

  return { updatedChampionships: nextChamps, signedNames, totalSpentK };
}

/**
 * Regulariza elencos de clubes da IA em ligas locais que ultrapassaram o limite oficial
 * de estrangeiros (padrão: 2 imports titulares). Mantém os 2 melhores imports por Overall,
 * libera os excedentes e repõe as vagas com jogadores nacionais da região do clube
 * (promovendo reserva nacional, buscando agente livre nacional ou formando talento regional).
 * Nunca altera o clube controlado pelo usuário nem torneios internacionais.
 */
export function enforceImportCapOnChampionship(
  c: Championship,
  career?: CareerLedger,
  controlledClubName?: string,
  extraRetiredIgns?: Set<string>,
): Championship {
  if (isBlockedInternational(c)) return c;
  const importCap = getEffectiveImportCap(career);
  const skipKey = (controlledClubName ?? "").trim().toLowerCase();
  const regionFallback = c.region || "CBLOL";

  const retiredIgns = collectRetiredIgns([c], (c.game ?? "lol") as GameId);
  if (extraRetiredIgns) {
    for (const k of extraRetiredIgns) retiredIgns.add(k);
  }
  const usedIgns = collectUsedIgns([...c.teams, ...(c.serieB?.teams ?? [])], retiredIgns);
  const freeDomesticPool: Player[] = GLOBAL_FREE_AGENT_POOL.filter(
    (fa) => !usedIgns.has(fa.ign.trim().toLowerCase()),
  ).map((fa, idx) => ({ ...fa, id: `fa_reg_${idx}` }));

  let anyChanged = false;

  const regularizeTeam = (t: Team): Team => {
    if (skipKey && t.name.trim().toLowerCase() === skipKey) return t;
    const teamRegion = t.region || regionFallback;
    const baseRoster =
      t.roster && t.roster.length > 0 ? [...t.roster] : [...(ensureRoster(t) ?? [])];
    if (baseRoster.length === 0) return t;

    const starters = pickStarters(baseRoster);
    const importStarters = starters.filter((p) => isPlayerImport(p, teamRegion));
    if (importStarters.length <= importCap) return t;

    // Mantém os `importCap` melhores imports (maior Overall) e substitui os excedentes
    const sortedImports = [...importStarters].sort((a, b) => playerOverall(b) - playerOverall(a));
    const excessImports = sortedImports.slice(importCap);
    let nextRoster = [...baseRoster];

    for (const excess of excessImports) {
      nextRoster = nextRoster.filter((p) => p.id !== excess.id);

      // 1) Promove reserva nacional da mesma rota se existir
      const domSubIdx = nextRoster.findIndex(
        (p) => p.sub && p.role === excess.role && !isPlayerImport(p, teamRegion),
      );
      if (domSubIdx >= 0) {
        nextRoster[domSubIdx] = { ...nextRoster[domSubIdx], sub: false };
        continue;
      }

      // 2) Tenta agente livre nacional da mesma rota
      const faIdx = freeDomesticPool.findIndex(
        (fa) =>
          fa.role === excess.role &&
          !isPlayerImport(fa, teamRegion) &&
          !usedIgns.has(fa.ign.trim().toLowerCase()),
      );
      if (faIdx >= 0) {
        const picked = freeDomesticPool.splice(faIdx, 1)[0];
        usedIgns.add(picked.ign.trim().toLowerCase());
        nextRoster.push(
          appendPlayerTeamHistory(
            {
              ...picked,
              id: `p_reg_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
              sub: false,
              contractSplits: 2,
            },
            t.name,
          ),
        );
        continue;
      }

      // 3) Gera jogador nacional forte da própria região para manter o nível competitivo
      const targetOvr = Math.max(66, Math.min(82, Math.round(playerOverall(excess) - 2)));
      const domestic = generateAcademyRookie({
        role: excess.role,
        region: teamRegion,
        seedKey: `imp-reg:${c.id}:${t.id}:${excess.role}:${excess.ign}`,
        baseOverall: targetOvr,
        usedIgns,
      });
      usedIgns.add(domestic.ign.trim().toLowerCase());
      nextRoster.push(
        appendPlayerTeamHistory({ ...domestic, sub: false }, `Academy · ${t.name}`, t.name),
      );
    }

    anyChanged = true;
    return {
      ...t,
      roster: nextRoster,
      manualRoster: true,
      players: nextRoster.filter((p) => !p.sub).map((p) => p.ign),
    };
  };

  const nextTeams = c.teams.map(regularizeTeam);
  const nextSerieBTeams = c.serieB ? c.serieB.teams.map(regularizeTeam) : undefined;
  if (!anyChanged) return c;

  return {
    ...c,
    teams: nextTeams,
    serieB: c.serieB && nextSerieBTeams ? { ...c.serieB, teams: nextSerieBTeams } : c.serieB,
  };
}
