import type { CareerLedger, Championship, GameId, Match, Player, RiotDecree, RiotGlobalState, Team } from "./types";
import { getOfficialRegionRanking } from "./international";
import { getLocalIdentityStatus } from "./transfers";
import { pickStarters } from "./players";

const AI_KEY_STORAGE = "lol-esports-sim:gemini-api-key";
const AI_ENABLED_STORAGE = "lol-esports-sim:gemini-enabled";
const AI_MODEL_STORAGE = "lol-esports-sim:gemini-model";

export type GeminiModelId = "gemini-3-flash-preview" | "gemini-flash-lite-latest";

/**
 * Modelo padrão mais inteligente e rápido testado na API Google AI (Gemini 3 Flash).
 */
export const GEMINI_MODEL: GeminiModelId = "gemini-3-flash-preview";

export function getGeminiModel(): GeminiModelId {
  if (typeof window !== "undefined") {
    const saved = window.localStorage.getItem(AI_MODEL_STORAGE);
    if (saved === "gemini-3-flash-preview" || saved === "gemini-flash-lite-latest") {
      return saved;
    }
  }
  return GEMINI_MODEL;
}

export function setGeminiModel(model: GeminiModelId): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(AI_MODEL_STORAGE, model);
}

export function getGeminiApiKey(): string {
  if (typeof window !== "undefined") {
    const saved = window.localStorage.getItem(AI_KEY_STORAGE)?.trim();
    if (saved) return saved;
  }
  const envKey = (import.meta as unknown as { env?: Record<string, string | undefined> })?.env
    ?.VITE_GEMINI_API_KEY;
  return envKey?.trim() ?? "";
}

export function setGeminiApiKey(key: string): void {
  if (typeof window === "undefined") return;
  const clean = key.trim();
  if (!clean) {
    window.localStorage.removeItem(AI_KEY_STORAGE);
  } else {
    window.localStorage.setItem(AI_KEY_STORAGE, clean);
    window.localStorage.setItem(AI_ENABLED_STORAGE, "1");
  }
}

export function isGeminiEnabled(): boolean {
  if (typeof window === "undefined") return false;
  const key = getGeminiApiKey();
  if (!key) return false;
  const flag = window.localStorage.getItem(AI_ENABLED_STORAGE);
  return flag !== "0";
}

export function setGeminiEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(AI_ENABLED_STORAGE, enabled ? "1" : "0");
}

async function callGeminiJson<T>(prompt: string, maxOutputTokens = 450): Promise<T> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new Error("Chave da API Google Gemini não configurada.");
  }

  const primaryModel = getGeminiModel();
  const modelsToTry: GeminiModelId[] =
    primaryModel === "gemini-3-flash-preview"
      ? ["gemini-3-flash-preview", "gemini-flash-lite-latest"]
      : ["gemini-flash-lite-latest"];

  let lastError = "Erro desconhecido na API Gemini.";

  for (const model of modelsToTry) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const generationConfig: Record<string, unknown> = {
      responseMimeType: "application/json",
      temperature: 0.75,
      maxOutputTokens,
    };
    if (model === "gemini-3-flash-preview") {
      generationConfig.thinkingConfig = { thinkingBudget: 0 };
    }

    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig,
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      lastError = `Erro na API Gemini (${res.status}): ${errText.slice(0, 180)}`;
      continue;
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      lastError = "Resposta vazia da API Gemini.";
      continue;
    }

    const cleaned = rawText
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/```\s*$/i, "")
      .trim();

    return JSON.parse(cleaned) as T;
  }

  throw new Error(lastError);
}

export async function testGeminiConnection(
  keyOverride?: string,
  modelOverride?: GeminiModelId,
): Promise<{ ok: boolean; model?: string; error?: string }> {
  const key = (keyOverride ?? getGeminiApiKey()).trim();
  const model = modelOverride ?? getGeminiModel();
  if (!key) return { ok: false, error: "Cole uma chave da API Google AI primeiro." };
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`;
    const generationConfig: Record<string, unknown> = {
      responseMimeType: "application/json",
      maxOutputTokens: 32,
    };
    if (model === "gemini-3-flash-preview") {
      generationConfig.thinkingConfig = { thinkingBudget: 0 };
    }
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: 'Responda apenas JSON: {"ok": true}' }] }],
        generationConfig,
      }),
    });
    if (!res.ok) {
      return { ok: false, error: `Status ${res.status} — verifique se a chave está correta.` };
    }
    const json = (await res.json()) as { modelVersion?: string };
    return { ok: true, model: json.modelVersion || model };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Erro de rede" };
  }
}

// ---------------------------------------------------------------------------
// Memória Global do Simulador (Hall da Fama, Regiões, Títulos, GOATs e Lei do Ex)
// ---------------------------------------------------------------------------

export function buildSimulatorUniverseContext(params: {
  career?: CareerLedger;
  championships?: Championship[];
  game: GameId;
  focusTeamNames?: string[];
  focusPlayerIgns?: string[];
}): string {
  const { career, championships = [], game, focusTeamNames = [], focusPlayerIgns = [] } = params;
  if (!career) return "";

  const lines: string[] = [];
  const table = career[game] ?? {};
  const rankedClubs = Object.values(table).sort(
    (a, b) => (b.points ?? 0) - (a.points ?? 0) || (b.titles ?? 0) - (a.titles ?? 0),
  );

  // 1. Top 5 Hall da Fama Global de Clubes
  if (rankedClubs.length > 0) {
    const top5 = rankedClubs
      .slice(0, 5)
      .map((c, idx) => `#${idx + 1} ${c.name} (${c.titles ?? 0} títulos)`)
      .join(", ");
    lines.push(`- Hall da Fama Global (Top 5 clubes do universo): ${top5}`);
  }

  // 2. Ranking Oficial de Regiões do Save
  try {
    const regionRank = getOfficialRegionRanking(career, game);
    if (regionRank.length > 0) {
      const regText = regionRank
        .slice(0, 6)
        .map((r, i) => `#${i + 1} ${r.region}`)
        .join(", ");
      lines.push(`- Ranking Atual de Regiões no universo: ${regText}`);
    }
  } catch {
    /* ignore */
  }

  // 3. Últimos Campeões Mundiais / MSI do Save
  const allTitles = (career.titles ?? []).filter((t) => (t.game ?? "lol") === game);
  const intlMajors = allTitles
    .filter((t) => /world|mundial|msi|major|iem/i.test(t.champName))
    .slice(-5)
    .reverse();
  if (intlMajors.length > 0) {
    const majorStr = intlMajors.map((t) => `${t.champName} ${t.label}: ${t.teamName}`).join(" | ");
    lines.push(`- Últimos campeões internacionais do save: ${majorStr}`);
  }

  // 4. Posição exata no Hall da Fama e títulos específicos dos times em foco
  const normFocus = focusTeamNames.map((n) => n.trim().toLowerCase()).filter(Boolean);
  for (const name of focusTeamNames) {
    const norm = name.trim().toLowerCase();
    if (!norm) continue;
    const rankIdx = rankedClubs.findIndex((c) => c.name.trim().toLowerCase() === norm);
    const clubTitles = allTitles.filter((t) => t.teamName.trim().toLowerCase() === norm);
    const titlesSummary =
      clubTitles.length > 0
        ? clubTitles
            .slice(-6)
            .map((t) => `${t.champName} ${t.label}`)
            .join(", ")
        : "nenhum título registrado";
    const rankText = rankIdx >= 0 ? `#${rankIdx + 1} do Hall da Fama Global` : "fora do Hall da Fama";
    lines.push(`- Histórico de ${name}: ${rankText} | Títulos: ${titlesSummary}`);
  }

  // 5. Lendas / GOATs internacionais presentes nos jogadores em foco
  if (career.intlPlayers && focusPlayerIgns.length > 0) {
    const goatHighlights: string[] = [];
    for (const ign of focusPlayerIgns) {
      const key = ign.trim().toLowerCase();
      const entry = Object.values(career.intlPlayers).find(
        (p) => p.ign.trim().toLowerCase() === key,
      );
      if (entry && (entry.worldsTitles > 0 || entry.msiTitles > 0 || entry.intlMvps > 0)) {
        const badges: string[] = [];
        if (entry.worldsTitles > 0) badges.push(`${entry.worldsTitles}x Campeão Mundial`);
        if (entry.msiTitles > 0) badges.push(`${entry.msiTitles}x Campeão MSI`);
        if (entry.intlMvps > 0) badges.push(`${entry.intlMvps}x MVP Internacional`);
        goatHighlights.push(`${entry.ign} (${badges.join(", ")})`);
      }
    }
    if (goatHighlights.length > 0) {
      lines.push(`- Lendas / GOATs em destaque: ${goatHighlights.join("; ")}`);
    }
  }

  // 6. Lei do Ex (jogadores que já passaram pelo adversário nas transferências do save)
  if (normFocus.length >= 2 && focusPlayerIgns.length > 0) {
    const focusSet = new Set(normFocus);
    const ignSet = new Set(focusPlayerIgns.map((i) => i.trim().toLowerCase()));
    const exNotes = new Set<string>();
    for (const c of championships) {
      if ((c.game ?? "lol") !== game) continue;
      for (const tr of c.transferHistory ?? []) {
        const pIgn = tr.playerIgn.trim().toLowerCase();
        const fromN = (tr.fromTeam ?? "").trim().toLowerCase();
        const toN = (tr.toTeam ?? "").trim().toLowerCase();
        if (ignSet.has(pIgn) && focusSet.has(fromN) && focusSet.has(toN)) {
          exNotes.add(`${tr.playerIgn} (ex-${tr.fromTeam}, hoje na ${tr.toTeam})`);
        }
      }
    }
    if (exNotes.size > 0) {
      lines.push(`- LEI DO EX detectada: ${Array.from(exNotes).slice(0, 3).join("; ")}`);
    }
  }

  // 7. Identidade Local & Crise de Torcida por excesso de estrangeiros (3+ imports)
  if (focusTeamNames.length > 0 && championships.length > 0) {
    const identityNotes: string[] = [];
    for (const name of focusTeamNames) {
      const norm = name.trim().toLowerCase();
      let foundTeam: Team | undefined;
      let foundRegion: string | undefined;
      for (const c of championships) {
        if ((c.game ?? "lol") !== game) continue;
        const t = [...c.teams, ...(c.serieB?.teams ?? [])].find(
          (x) => x.name.trim().toLowerCase() === norm,
        );
        if (t && t.roster && t.roster.length > 0) {
          foundTeam = t;
          foundRegion = t.region || c.region;
          break;
        }
      }
      if (foundTeam?.roster) {
        const st = pickStarters(foundTeam.roster);
        const idStatus = getLocalIdentityStatus(st, foundRegion);
        if (idStatus.level !== "strong") {
          identityNotes.push(
            `${foundTeam.name} (${idStatus.label}: ${idStatus.importsCount} estrangeiros titulares — perdendo identificação com a torcida local)`,
          );
        }
      }
    }
    if (identityNotes.length > 0) {
      lines.push(`- Polêmica de Identidade Local: ${identityNotes.join("; ")}`);
    }
  }

  // 8. Guerras de Diretoria / Assédio no Mercado (clubes furiosos com o clube controlado)
  const hostilityMap = career?.controlledClub?.hostility;
  if (hostilityMap && career?.controlledClub?.game === game) {
    const angryClubs = Object.values(hostilityMap)
      .filter((h) => h.level >= 1)
      .sort((a, b) => b.level - a.level)
      .slice(0, 4);
    if (angryClubs.length > 0) {
      const buyer = career.controlledClub.teamName;
      lines.push(
        `- GUERRA DE MERCADO / CLUBES FURIOSOS com ${buyer}: ${angryClubs
          .map(
            (h) =>
              `${h.teamName} (${
                h.level >= 3 ? "EMBARGO/INIMIGO MORTAL" : h.level === 2 ? "EM GUERRA" : "IRRITADO"
              } porque ${buyer} roubou ${h.raidedPlayers.join(", ")})`,
          )
          .join("; ")}`,
      );
    }
  }

  // 9. Decretos e Regras Oficiais da Riot Global
  const riotState = career?.riotGlobal;
  if (riotState) {
    const ruleBits: string[] = [];
    ruleBits.push(riotState.importCap === null ? "Imports: Liberados" : `Limite de Imports da Riot: máx ${riotState.importCap}`);
    if (riotState.metaMode !== "normal") ruleBits.push(`Patch Global Riot: ${riotState.metaMode.toUpperCase()}`);
    if (riotState.taxMultiplier !== 1) ruleBits.push(`Taxa de Luxo Riot: ${riotState.taxMultiplier.toFixed(2)}x`);
    const lastDecree = riotState.decrees[0];
    lines.push(
      `- Governança Riot Global: ${ruleBits.join(" | ")}${
        lastDecree ? ` (Último decreto: "${lastDecree.title}" — ${lastDecree.summaryEffect})` : ""
      }`,
    );
  }

  return lines.length > 0 ? `\nMEMÓRIA GLOBAL DO SIMULADOR (HALL DA FAMA & HISTÓRIA DO SAVE):\n${lines.join("\n")}\n` : "";
}

// ---------------------------------------------------------------------------
// 1. Cérebro de Negociação Contratual (Jogador pensando como Pro-Player real)
// ---------------------------------------------------------------------------

export interface ContractNegotiationInput {
  game: GameId;
  player: Player;
  playerOvr: number;
  currentTeamName: string;
  currentRegion?: string;
  isFreeAgent: boolean;
  playerTitlesCount: number;
  playerIsHallOfFame: boolean;
  buyerTeamName: string;
  buyerRegion?: string;
  buyerStrength: number;
  buyerTitlesCount: number;
  buyerIsSerieB: boolean;
  marketSalaryK: number;
  buyoutK: number;
  offeredSalaryK: number;
  offeredSplits: number;
  offeredSignOnBonusK: number;
  reluctanceReason?: string;
  universeContext?: string;
}

export interface ContractNegotiationAIResult {
  decision: "accept" | "counter" | "reject";
  mood: "entusiasmado" | "convencido" | "hesitante" | "ofendido" | "recusado";
  playerQuote: string;
  reasoning: string;
  counterOffer?: {
    salaryK: number;
    splits: number;
    signOnBonusK: number;
  };
}

export async function evaluateContractWithAI(
  input: ContractNegotiationInput,
): Promise<ContractNegotiationAIResult> {
  const gameName = input.game === "cs2" ? "CS2" : "League of Legends";
  const prompt = `Você é o cérebro decisório de um jogador profissional real de ${gameName} analisando uma proposta de contrato.
Pense EXATAMENTE como um pro-player real (equilibrando prestígio competitivo da região, legado/Hall da Fama, idade, força do elenco e dinheiro).

PERFIL DO JOGADOR:
- Nick: ${input.player.ign} (${input.player.role.toUpperCase()})
- Idade: ${input.player.age ?? 22} anos | País: ${input.player.country ?? "N/A"} | OVR: ${input.playerOvr}
- Situação atual: ${input.isFreeAgent ? "Agente Livre (sem time)" : `Joga na ${input.currentTeamName} (Região: ${input.currentRegion || "N/A"})`}
- Prestígio: ${input.playerTitlesCount} título(s) na carreira | Hall da Fama / Estrela de Elite: ${input.playerIsHallOfFame ? "SIM" : "NÃO"}

CLUBE QUE QUER CONTRATAR:
- Clube: ${input.buyerTeamName} | Região: ${input.buyerRegion || "N/A"} | Série B: ${input.buyerIsSerieB ? "SIM" : "NÃO"}
- Força média atual do elenco: ${input.buyerStrength.toFixed(1)} | Títulos do clube: ${input.buyerTitlesCount}

PROPOSTA RECEBIDA:
- Salário de mercado justo do jogador: $${input.marketSalaryK}k/split
- Salário oferecido: $${input.offeredSalaryK}k/split (${Math.round((input.offeredSalaryK / Math.max(1, input.marketSalaryK)) * 100)}% do valor de mercado)
- Duração: ${input.offeredSplits} split(s)
- Luvas à vista (bônus de assinatura): $${input.offeredSignOnBonusK}k
- Multa paga ao clube atual: $${input.buyoutK}k${input.reluctanceReason ? `\n- Resistência inicial do jogador/agente: "${input.reluctanceReason}" (só aceita se a oferta financeira ou duração compensar muito essa objeção!)` : ""}
${input.universeContext ?? ""}
REGRAS DE REALISMO:
1. Regiões Major de elite (LCK, LPL no LoL; EU/CIS Tier 1 no CS2) têm muito mais prestígio que regiões intermediárias (LEC, LCS) e muito mais que regiões Minor (CBLOL, LLA, PCS, VCS, Série B).
2. Se um jogador de elite/Hall da Fama ou jovem no auge (<=24 anos, OVR >= 82) de região Major recebe proposta de região Minor/Série B:
   - Ele questiona seriamente se vale a pena sacrificar chances de Worlds/Major!
   - Se o dinheiro for comum ou pouco acima, ele RECUSA ("reject") ou faz CONTRAPROPOSTA ("counter") exigindo salário muito alto (1.8x-2.5x), luvas pesadas ou contrato curto (1-2 splits) para não ficar preso.
   - Se o dinheiro for absurdo (ex: >= 1.8x o mercado + boas luvas) OU se ele for veterano (>= 26 anos) / agente livre, ele pode se convencer e ACEITAR ("accept") admitindo que a proposta financeira é irrecusável.
3. Se o salário oferecido for abaixo de 80% do mercado sem compensação em luvas, recuse ou peça contraproposta.
4. Responda em português do Brasil natural, direto e com personalidade de pro-player/agente. PROIBIDO citar números internos de jogo como "OVR", "força 76" ou "rating" na fala — fale como um jogador real!

Retorne EXCLUSIVAMENTE um JSON válido neste formato exato:
{
  "decision": "accept" | "counter" | "reject",
  "mood": "entusiasmado" | "convencido" | "hesitante" | "ofendido" | "recusado",
  "playerQuote": "Fala em primeira pessoa do jogador (2 a 3 frases curtas, naturais e realistas citando região, dinheiro, idade ou ambição).",
  "reasoning": "Resumo curto em 1 frase dos fatores que pesaram na decisão.",
  "counterOffer": { "salaryK": 250, "splits": 2, "signOnBonusK": 100 } // inclua counterOffer APENAS se decision for "counter"
}`;

  const result = await callGeminiJson<ContractNegotiationAIResult>(prompt, 420);
  if (!result || !["accept", "counter", "reject"].includes(result.decision)) {
    throw new Error("Formato inesperado na resposta da IA.");
  }
  return result;
}

// ---------------------------------------------------------------------------
// 2. Coletiva de Imprensa Dinâmica com IA
// ---------------------------------------------------------------------------

export interface AIPressItem {
  outlet: string;
  journalist: string;
  question: string;
  speaker: string;
  answer: string;
  headline: string;
}

export async function generatePressConferenceWithAI(params: {
  championship: Championship;
  match: Match;
  winnerTeam: Team;
  loserTeam: Team;
  activeSide: "winner" | "loser";
  isGrandFinal: boolean;
  universeContext?: string;
}): Promise<{ headline: string; items: AIPressItem[] }> {
  const { championship, match, winnerTeam, loserTeam, activeSide, isGrandFinal, universeContext } = params;
  const activeTeam = activeSide === "winner" ? winnerTeam : loserTeam;
  const oppTeam = activeSide === "winner" ? loserTeam : winnerTeam;
  const rosterNames = (activeTeam.roster ?? []).slice(0, 5).map((p) => `${p.ign} (${p.role.toUpperCase()})`).join(", ");
  const score = `${match.scoreA ?? 0}x${match.scoreB ?? 0}`;

  const prompt = `Você é o diretor de imprensa de um campeonato profissional de ${championship.game === "cs2" ? "CS2" : "League of Legends"}.
Gere uma coletiva de imprensa realista e envolvente em português do Brasil após a partida, usando o Hall da Fama, títulos anteriores, Lei do Ex e rivalidades reais do universo.

CONTEXTO:
- Campeonato: ${championship.name} (${championship.region || "Internacional"}) ${isGrandFinal ? "— GRANDE FINAL" : ""}
- Vencedor: ${winnerTeam.name} | Perdedor: ${loserTeam.name} | Placar: ${score}
- Time sendo entrevistado agora: ${activeTeam.name} (${activeSide === "winner" ? "VENCEU" : "PERDEU"} contra ${oppTeam.name})
- Jogadores do elenco entrevistado: ${rosterNames || activeTeam.name}
${universeContext ?? ""}
Gere 3 perguntas afiadas de jornalistas de esports (ex: Mais Esports, Sheep Esports, HLTV, ESPN Esports) e as respostas autênticas de jogadores reais do elenco ou do técnico. PROIBIDO citar números internos como OVR ou força.

Retorne EXCLUSIVAMENTE JSON válido:
{
  "headline": "Manchete principal da coletiva (curta e impactante)",
  "items": [
    {
      "outlet": "Nome do veículo",
      "journalist": "Nome do repórter",
      "question": "Pergunta direta",
      "speaker": "Nome do jogador do elenco ou Head Coach",
      "answer": "Resposta autêntica em 2-3 frases",
      "headline": "Frase de efeito / aspas"
    }
  ]
}`;

  return callGeminiJson<{ headline: string; items: AIPressItem[] }>(prompt, 750);
}

export async function askCustomPressQuestionWithAI(params: {
  championship: Championship;
  match: Match;
  winnerTeam: Team;
  loserTeam: Team;
  activeSide: "winner" | "loser";
  userQuestion: string;
  universeContext?: string;
}): Promise<AIPressItem> {
  const { championship, match, winnerTeam, loserTeam, activeSide, userQuestion, universeContext } = params;
  const activeTeam = activeSide === "winner" ? winnerTeam : loserTeam;
  const oppTeam = activeSide === "winner" ? loserTeam : winnerTeam;
  const rosterNames = (activeTeam.roster ?? []).slice(0, 5).map((p) => `${p.ign} (${p.role.toUpperCase()})`).join(", ");

  const prompt = `Você está na coletiva de imprensa pós-jogo de ${championship.name} (${championship.game === "cs2" ? "CS2" : "LoL"}).
Time entrevistado: ${activeTeam.name} (${activeSide === "winner" ? "venceu" : "perdeu"} para ${oppTeam.name} por ${match.scoreA ?? 0}x${match.scoreB ?? 0}).
Elenco: ${rosterNames || activeTeam.name}.
${universeContext ?? ""}
Um jornalista fez esta pergunta ao vivo:
"${userQuestion}"

Escolha quem responde (um jogador do elenco que faça sentido ou o Head Coach) e dê uma resposta autêntica, com personalidade de esports e usando o histórico real do universo, em português do Brasil (sem citar OVR/força numérica).

Retorne EXCLUSIVAMENTE JSON válido:
{
  "outlet": "Imprensa ao Vivo",
  "journalist": "Você (Repórter)",
  "question": "${userQuestion.replace(/"/g, '\\"')}",
  "speaker": "Quem respondeu",
  "answer": "Resposta realista em 2-4 frases",
  "headline": "Resumo curto em destaque"
}`;

  return callGeminiJson<AIPressItem>(prompt, 320);
}

// ---------------------------------------------------------------------------
// 3. Eventos de Playoffs & Grande Final (Teaser Épico + Discurso Finals MVP)
// ---------------------------------------------------------------------------

export async function generateFinalTeaserWithAI(params: {
  championshipName: string;
  season?: string;
  stageLabel: string;
  bestOf: number;
  arenaName?: string;
  hostCity?: string;
  teamAName: string;
  teamBName: string;
  regionA?: string;
  regionB?: string;
  titlesA: number;
  titlesB: number;
  ratingA: number;
  ratingB: number;
  seedA?: number | null;
  seedB?: number | null;
  h2hWinsA: number;
  h2hWinsB: number;
  rosterA: string[];
  rosterB: string[];
  starA?: string;
  starB?: string;
  isGrandFinal: boolean;
  game: GameId;
  storylineFacts?: string[];
  universeContext?: string;
}): Promise<{ title: string; monologue: string; keyStoryline: string }> {
  const gameName = params.game === "cs2" ? "CS2" : "League of Legends";
  const h2hText =
    params.h2hWinsA + params.h2hWinsB > 0
      ? `${params.teamAName} ${params.h2hWinsA} × ${params.h2hWinsB} ${params.teamBName} no histórico direto`
      : "Primeiro encontro oficial registrado entre as duas equipes";

  const stakesInstruction = params.isGrandFinal
    ? "Esta partida É A GRANDE FINAL valendo o TÍTULO e o TROFÉU do campeonato!"
    : `ATENÇÃO CRÍTICA: Esta partida NÃO É UMA FINAL! A etapa real é: "${params.stageLabel}" (MD${params.bestOf}). É ESTRITAMENTE PROIBIDO dizer que vale título, troféu ou campeonato hoje! Fale APENAS do que realmente está em jogo nesta etapa (ex: vaga nos playoffs, sobrevivência no Play-In, pontos na fase de grupos, avanço nas quartas/semifinal ou rodada da Fase Suíça).`;

  const diff = params.ratingA - params.ratingB;
  const favSummary =
    Math.abs(diff) <= 2
      ? "Confronto muito equilibrado no papel (sem favorito claro)"
      : diff > 6
        ? `${params.teamAName} chega como grande favorita no papel diante da zebra ${params.teamBName}`
        : diff > 2
          ? `${params.teamAName} chega com leve favoritismo sobre ${params.teamBName}`
          : diff < -6
            ? `${params.teamBName} chega como grande favorita no papel diante da zebra ${params.teamAName}`
            : `${params.teamBName} chega com leve favoritismo sobre ${params.teamAName}`;

  const storylineBlock =
    params.storylineFacts && params.storylineFacts.length > 0
      ? `\nENREDOS HISTÓRICOS REAIS DETECTADOS NO SIMULADOR (OBRIGATÓRIO TRANSFORMAR ISSO NO CORAÇÃO DO TEASER!):\n${params.storylineFacts
          .map((f, i) => `${i + 1}. ${f}`)
          .join("\n")}\n`
      : "";

  const prompt = `Você é o diretor criativo e narrador oficial dos teasers cinematográficos da Riot Games / ${gameName} (nível teaser de abertura do Worlds/MSI).
Escreva um teaser ÉPICO, ARREPIANTE e 100% PERSONALIZADO em português do Brasil usando a história real do simulador.

DOSSIÊ REAL DO CONFRONTO:
- Torneio: ${params.championshipName} ${params.season ?? ""}
- ETAPA REAL DA PARTIDA: ${params.stageLabel} (Melhor de ${params.bestOf})
- ${stakesInstruction}
- Arena/Sede: ${params.arenaName ?? "Palco Principal"} ${params.hostCity ? `(${params.hostCity})` : ""}
- Time A: ${params.teamAName} | Região: ${params.regionA || "N/A"} | Títulos na carreira: ${params.titlesA} | Seed: ${params.seedA ? `#${params.seedA}` : "N/A"} | Titulares: ${params.rosterA.join(", ") || params.teamAName}
- Time B: ${params.teamBName} | Região: ${params.regionB || "N/A"} | Títulos na carreira: ${params.titlesB} | Seed: ${params.seedB ? `#${params.seedB}` : "N/A"} | Titulares: ${params.rosterB.join(", ") || params.teamBName}
- Favoritismo no papel: ${favSummary}
- Retrospecto Direto (H2H): ${h2hText}
- Duelo de Craques: ${params.starA ?? params.teamAName} vs ${params.starB ?? params.teamBName}
${storylineBlock}${params.universeContext ?? ""}
REGRAS OBRIGATÓRIAS:
1. Respeite 100% a ETAPA REAL ("${params.stageLabel}"). Nunca trate jogo de grupos, Play-In, Fase Suíça ou Quartas como se fosse a Grande Final!
2. PROIBIDO usar clichês genéricos como "Duas potências frente a frente", "A hora da verdade", "Pela primeira vez frente a frente" ou "Sejam bem-vindos ao Palco Principal".
3. PROIBIDO citar números internos de jogo como "força 76", "OVR", "rating" ou "ELO"! Fale 100% como um teaser cinematográfico oficial de transmissão.
4. SE HOUVER ENREDOS HISTÓRICOS ACIMA (como jejum de anos de uma região, guerra civil de dois times da mesma região recuperando o trono, reedição de final, defesa de título ou campeão inédito), ELES DEVEM SER O TEMA CENTRAL do título e do monólogo — cite os anos de jejum, o último campeão regional e a recuperação histórica!
5. Ritmo cinematográfico: 2 a 3 frases fortes e arrepiantes (40 a 75 palavras no total), com narrativa de superação, redenção, rivalidade ou dinastia.

Retorne EXCLUSIVAMENTE JSON válido:
{
  "title": "Título cinematográfico curto e forte fiel à história real (máx 6 palavras)",
  "monologue": "Narração oficial de teaser em 2 a 3 frases impactantes (40 a 75 palavras), explorando a história real, jejuns regionais, guerra civil, redenção ou revanche sem números de OVR.",
  "keyStoryline": "Enredo central em 1 linha forte (máx 18 palavras) resumindo o peso histórico deste duelo."
}`;

  return callGeminiJson<{ title: string; monologue: string; keyStoryline: string }>(prompt, 480);
}

export async function generateFinalsMvpSpeechWithAI(params: {
  championshipName: string;
  stageLabel: string;
  isGrandFinal: boolean;
  championName: string;
  opponentName: string;
  scoreLabel: string;
  mvpIgn: string;
  arenaName?: string;
  wasSilverScrapes: boolean;
  game: GameId;
  universeContext?: string;
}): Promise<{ quote: string; crowdReaction: string }> {
  const contextLine = params.isGrandFinal
    ? `A ${params.championName} acabou de vencer a GRANDE FINAL contra a ${params.opponentName} por ${params.scoreLabel} e É CAMPEÃ! O jogador ${params.mvpIgn} foi eleito FINALS MVP.`
    : `A ${params.championName} acabou de vencer a ${params.opponentName} por ${params.scoreLabel} na etapa "${params.stageLabel}" (NÃO é a final do título — proibido comemorar título ou troféu!). O jogador ${params.mvpIgn} foi eleito MVP da partida e está dando entrevista pós-jogo.`;

  const prompt = `Você está no palco de ${params.championshipName} (${params.game === "cs2" ? "CS2" : "LoL"}).
${contextLine}${params.wasSilverScrapes ? " A série foi decidida no último mapa (Silver Scrapes!)." : ""}
${params.universeContext ?? ""}
Escreva uma fala CURTA e marcante em primeira pessoa do jogador ${params.mvpIgn} (1 a 2 frases curtas, máx 30 palavras, sem textão, adequadas à etapa "${params.stageLabel}", sem números de OVR/força) e a reação da arena.

Retorne EXCLUSIVAMENTE JSON válido:
{
  "quote": "Entrevista pós-jogo curta e de impacto do MVP",
  "crowdReaction": "Reação curta da arena/torcida (máx 12 palavras)"
}`;

  return callGeminiJson<{ quote: string; crowdReaction: string }>(prompt, 180);
}

// ---------------------------------------------------------------------------
// 4. Feed Social ("Twitter / Reddit do Esports")
// ---------------------------------------------------------------------------

export interface AISocialPost {
  author: string;
  handle: string;
  badge: "jornalista" | "torcedor" | "pro" | "meme" | "insider";
  content: string;
  likes: number;
  reposts: number;
  timeAgo: string;
}

export async function generateSocialFeedWithAI(params: {
  championshipName: string;
  season?: string;
  game: GameId;
  standingsSummary: string;
  recentMatchesSummary: string;
  controlledTeamSummary?: string;
  universeContext?: string;
}): Promise<{ trendingTopics: string[]; posts: AISocialPost[] }> {
  const gameName = params.game === "cs2" ? "CS2" : "League of Legends";
  const prompt = `Você é o gerador do Feed Social (estilo X/Twitter e Reddit) do cenário competitivo de ${gameName} em português do Brasil.
Crie 6 posts curtos, engraçados, polêmicos e super realistas reagindo ao momento atual da liga!

MOMENTO ATUAL DE ${params.championshipName} ${params.season ?? ""}:
- Classificação atual: ${params.standingsSummary}
- Últimos resultados / zebras: ${params.recentMatchesSummary}
${params.controlledTeamSummary ? `- Clube do jogador (destaque na mídia): ${params.controlledTeamSummary}` : ""}
${params.universeContext ?? ""}
REGRAS:
1. Misture perfis: 1 insider de mercado (ex: @SheepEsports / @MaisEsports vazando rumor), 1 pro-player soltando indireta/trash talk, 2 torcedores emocionados (um feliz, um cornetando/cobrando identidade se houver muitos imports), 1 conta de meme zuando alguma zebra ou time em crise, 1 analista.
2. Textos CURTOS estilo tweet (máx 22 palavras por post). PROIBIDO citar OVR, rating ou força numérica!
3. Inclua 4 trending topics curtos (ex: "#CBLOL", "ForaTécnico", nomes de jogadores/times reais).

Retorne EXCLUSIVAMENTE JSON válido:
{
  "trendingTopics": ["#Tag1", "#Tag2", "Assunto3", "Assunto4"],
  "posts": [
    {
      "author": "Nome exibido",
      "handle": "@arroba",
      "badge": "jornalista" | "torcedor" | "pro" | "meme" | "insider",
      "content": "Tweet curto e afiado (máx 22 palavras)",
      "likes": 1240,
      "reposts": 310,
      "timeAgo": "4m"
    }
  ]
}`;

  return callGeminiJson<{ trendingTopics: string[]; posts: AISocialPost[] }>(prompt, 720);
}

// ---------------------------------------------------------------------------
// 5. Dilemas & Crises de Vestiário (Decisões do Manager)
// ---------------------------------------------------------------------------

export interface AIManagerDilemmaChoice {
  label: string;
  style: "hard" | "balanced" | "bold";
  outcomeText: string;
  cultureDelta: number;
  synergyDelta: number;
  cashDeltaK: number;
  formDelta: number;
}

export interface AIManagerDilemma {
  category: "vestiario" | "torcida" | "mercado" | "patrocinio" | "treino";
  title: string;
  situation: string;
  involvedPlayer?: string;
  choices: AIManagerDilemmaChoice[];
}

export async function generateManagerDilemmaWithAI(params: {
  championshipName: string;
  game: GameId;
  teamName: string;
  region?: string;
  rosterNames: string[];
  recordText: string;
  culture: number;
  synergy: number;
  importsCount: number;
  universeContext?: string;
}): Promise<AIManagerDilemma> {
  const gameName = params.game === "cs2" ? "CS2" : "League of Legends";
  const prompt = `Você é o diretor narrativo de um modo carreira de esports de ${gameName} em português do Brasil.
Crie 1 DILEMA / CRISE REALISTA e divertida acontecendo agora nos bastidores do clube ${params.teamName} (${params.region || "Liga Local"}).

CONTEXTO DO CLUBE:
- Liga: ${params.championshipName} | Campanha: ${params.recordText}
- Elenco: ${params.rosterNames.join(", ")}
- Clima interno (cultura): ${params.culture}/100 | Entrosamento (sinergia): ${params.synergy}/50
- Estrangeiros (imports) titulares: ${params.importsCount}/5 ${params.importsCount >= 3 ? "(torcida local está incomodada com excesso de imports!)" : ""}
${params.universeContext ?? ""}
IDEIAS POSSÍVEIS (varie sempre):
- Briga de ego entre 2 jogadores reais do elenco após treino ruim
- Convite caro para bootcamp relâmpago na Coreia/Europa
- Craque do time recebendo sondagem da LCK/LPL e pedindo bônus pra ficar
- Protesto da torcida na porta da gaming house (especialmente se houver 3+ imports ou fase ruim)
- Proposta de patrocínio polêmico que paga muito mas irrita a torcida
- Jogador vazou scrim em live sem querer

REGRAS:
1. Situação curta e direta (máx 35 palavras), citando jogadores reais do elenco acima. PROIBIDO citar OVR ou números internos.
2. Crie EXATAMENTE 3 opções distintas com trade-offs reais (não existe opção perfeita!).
3. Limites dos deltas: cultureDelta entre -12 e +12; synergyDelta entre -8 e +8; cashDeltaK entre -250 e +350 (0 se não envolver dinheiro); formDelta entre -10 e +10.

Retorne EXCLUSIVAMENTE JSON válido:
{
  "category": "vestiario" | "torcida" | "mercado" | "patrocinio" | "treino",
  "title": "Título curto do dilema (máx 6 palavras)",
  "situation": "Descrição curta e tensa do problema (máx 35 palavras)",
  "involvedPlayer": "Nick de um jogador do elenco envolvido (opcional)",
  "choices": [
    {
      "label": "Ação curta do manager (máx 7 palavras)",
      "style": "hard" | "balanced" | "bold",
      "outcomeText": "Consequência imediata em 1 frase curta (máx 22 palavras)",
      "cultureDelta": 6,
      "synergyDelta": -3,
      "cashDeltaK": 0,
      "formDelta": 4
    }
  ]
}`;

  return callGeminiJson<AIManagerDilemma>(prompt, 560);
}

// ---------------------------------------------------------------------------
// 6. Trash Talk Pré-Jogo (Playoffs, Clássicos e Finais)
// ---------------------------------------------------------------------------

export interface AITrashTalk {
  rivalSpeaker: string;
  rivalQuote: string;
  replies: {
    provoke: { label: string; quote: string; reaction: string };
    calm: { label: string; quote: string; reaction: string };
    pressure: { label: string; quote: string; reaction: string };
  };
}

export async function generateTrashTalkWithAI(params: {
  championshipName: string;
  stageLabel: string;
  game: GameId;
  userTeamName: string;
  userStarIgn: string;
  rivalTeamName: string;
  rivalStarIgn: string;
  h2hText: string;
  universeContext?: string;
}): Promise<AITrashTalk> {
  const gameName = params.game === "cs2" ? "CS2" : "League of Legends";
  const prompt = `Você é o roteirista de entrevistas pré-jogo (trash talk oficial) de ${gameName} em português do Brasil.
Antes da partida (${params.stageLabel} de ${params.championshipName}), o jogador ${params.rivalStarIgn} (${params.rivalTeamName}) manda uma provocação direta para ${params.userStarIgn} (${params.userTeamName}).

CONTEXTO:
- Retrospecto H2H: ${params.h2hText}
${params.universeContext ?? ""}
REGRAS:
1. Provocação curta, ácida e divertida (máx 20 palavras), estilo trash talk real de LoL/CS2. PROIBIDO citar OVR ou números de força.
2. Crie 3 respostas curtas (máx 16 palavras cada) para ${params.userStarIgn} escolher e a reação imediata da plateia/mídia (máx 12 palavras).

Retorne EXCLUSIVAMENTE JSON válido:
{
  "rivalSpeaker": "${params.rivalStarIgn}",
  "rivalQuote": "Provocação curta e afiada do rival",
  "replies": {
    "provoke": { "label": "🔥 Provocar de volta", "quote": "Resposta agressiva", "reaction": "Reação curta" },
    "calm": { "label": "🧊 Manter a frieza", "quote": "Resposta fria e confiante", "reaction": "Reação curta" },
    "pressure": { "label": "🎯 Jogar pressão neles", "quote": "Resposta jogando o favoritismo/peso pro rival", "reaction": "Reação curta" }
  }
}`;

  return callGeminiJson<AITrashTalk>(prompt, 440);
}

// ---------------------------------------------------------------------------
// 7. Mesa Redonda / Podcast da Semana
// ---------------------------------------------------------------------------

export interface AIRoundtableLine {
  speaker: "baiano" | "mylon" | "schaeppi" | "djoko" | "gaules" | "apoka" | "bt" | "user" | "data" | "hype";
  name: string;
  role?: string;
  text: string;
}

export async function generateRoundtablePodcastWithAI(params: {
  championshipName: string;
  season?: string;
  game: GameId;
  standingsSummary: string;
  recentMatchesSummary: string;
  phasesDetailedSummary?: string;
  allLeaguesSummary?: string;
  universeContext?: string;
}): Promise<{ episodeTitle: string; hotTake: string; dialogue: AIRoundtableLine[] }> {
  const isCs2 = params.game === "cs2";
  const gameName = isCs2 ? "CS2" : "League of Legends";
  const castDesc = isCs2
    ? `- "gaules": Gaules (streamer da Tribo — emocionado, vibra com zebra e drama)
- "apoka": Apoka (analista/ex-coach — técnico, frio, cobra disciplina)
- "bt": BT (comentarista zoeiro — provoca e lembra rivalidades)`
    : `- "baiano": Baiano (streamer da Ilha das Lendas — carismático, zoeiro, adora drama, Lei do Ex e polêmica)
- "mylon": Mylon (ex-pro / comentarista ácido — sincero, não passa pano pra time caro que pipoca)
- "schaeppi": Schaeppi (narrador clássico — empolgado, valoriza história e Hall da Fama)
- "djoko": Djoko (coach/analista — tático, racional, pé no chão)`;

  const prompt = `Você roteiriza uma Mesa Redonda / Live de ${gameName} em português do Brasil com apresentadores e streamers famosos do cenário:
${castDesc}

CENÁRIO DE ${params.championshipName} ${params.season ?? ""}:
- Tabela geral desta liga: ${params.standingsSummary}
- Jogos recentes: ${params.recentMatchesSummary}
${params.phasesDetailedSummary ? `- FASES E TIMES EXATOS DE ${params.championshipName} (RESPEITE QUAL TIME ESTÁ EM QUAL STAGE/FASE!):\n${params.phasesDetailedSummary}` : ""}
${params.allLeaguesSummary ? `- PANORAMA DE TODAS AS LIGAS DO SIMULADOR: ${params.allLeaguesSummary}` : ""}
${params.universeContext ?? ""}
REGRAS:
1. Crie um bate-bola de 5 falas curtas e dinâmicas (máx 24 palavras por fala — SEM textão!), misturando os apresentadores acima, discordando entre si sobre quem está voando, quem está pipocando e o que esperar dos playoffs/internacionais.
2. PROIBIDO citar OVR, rating ou força numérica!

Retorne EXCLUSIVAMENTE JSON válido:
{
  "episodeTitle": "Título chamativo da live (máx 8 palavras)",
  "hotTake": "A opinião mais polêmica da bancada em 1 linha curta",
  "dialogue": [
    { "speaker": "${isCs2 ? "gaules" : "baiano"}", "name": "${isCs2 ? "Gaules" : "Baiano"}", "role": "${isCs2 ? "Streamer · Tribo" : "Streamer · Ilha das Lendas"}", "text": "Fala curta..." },
    { "speaker": "${isCs2 ? "apoka" : "mylon"}", "name": "${isCs2 ? "Apoka" : "Mylon"}", "role": "${isCs2 ? "Analista" : "Comentarista"}", "text": "Fala curta..." }
  ]
}`;

  return callGeminiJson<{ episodeTitle: string; hotTake: string; dialogue: AIRoundtableLine[] }>(prompt, 620);
}

export async function debateWithBroadcastersAI(params: {
  championshipName: string;
  game: GameId;
  userMessage: string;
  recentDialogue: AIRoundtableLine[];
  allLeaguesSummary: string;
  standingsSummary: string;
  phasesDetailedSummary?: string;
  universeContext?: string;
}): Promise<{ replies: AIRoundtableLine[] }> {
  const isCs2 = params.game === "cs2";
  const gameName = isCs2 ? "CS2" : "League of Legends";
  const castDesc = isCs2
    ? `- "gaules" (Gaules — Streamer da Tribo: apaixonado, zoeiro, valoriza coração e torcida)
- "apoka" (Apoka — Analista/Ex-Coach: técnico, objetivo, analisa elenco e tática)
- "bt" (BT — Comentarista: bem-humorado, provocador, cobra resultados)`
    : `- "baiano" (Baiano — Streamer / Ilha das Lendas: resenha, zoeira inteligente, adora polêmica de mercado/imports)
- "mylon" (Mylon — Ex-Pro / Comentarista: ácido, direto, sem filtro, cobra desempenho)
- "schaeppi" (Schaeppi — Narrador: épico, valoriza títulos, Hall da Fama e clássicos)
- "djoko" (Djoko — Coach / Analista: racional, tático, olha consistência e fase)`;

  const historyText = params.recentDialogue
    .slice(-6)
    .map((l) => `${l.name}: "${l.text}"`)
    .join("\n");

  const prompt = `Você controla uma bancada AO VIVO de apresentadores e streamers de ${gameName} em português do Brasil debatendo com o usuário (convidado especial na mesa!).

BANCADA DISPONÍVEL:
${castDesc}

PANORAMA COMPLETO DE TODO O SIMULADOR AGORA (use para responder sobre QUALQUER liga, time, jogador, transferência, Hall da Fama ou torneio internacional!):
- Liga aberta agora (${params.championshipName}): ${params.standingsSummary}
${params.phasesDetailedSummary ? `- FASES E TIMES EXATOS EM CADA STAGE DE ${params.championshipName} (ATENÇÃO CRÍTICA — NUNCA MISTURE TIMES DE STAGES DIFERENTES!):\n${params.phasesDetailedSummary}` : ""}
- TODAS AS LIGAS DO SIMULADOR: ${params.allLeaguesSummary}
${params.universeContext ?? ""}
ÚLTIMAS FALAS DA MESA:
${historyText || "(Início do debate)"}

O CONVIDADO (USUÁRIO) ACABOU DE DIZER AO VIVO:
"${params.userMessage.replace(/"/g, '\\"')}"

REGRAS:
1. Escolha 2 apresentadores/streamers diferentes da bancada acima para responder DIRETAMENTE ao usuário (o segundo pode concordar ou discordar do primeiro e do usuário!).
2. REGRA DE OURO: Confira EXATAMENTE quais times estão listados em cada fase/stage acima! Se o usuário perguntar sobre o Stage 1, cite APENAS times que estão listados no Stage 1 — JAMAIS cite um time que está pré-classificado esperando no Stage 2 ou Stage 3 como se estivesse jogando o Stage 1!
3. Falas CURTAS e naturais (máx 28 palavras cada — sem textão!). PROIBIDO citar OVR, rating ou força numérica!

Retorne EXCLUSIVAMENTE JSON válido:
{
  "replies": [
    { "speaker": "${isCs2 ? "gaules" : "baiano"}", "name": "${isCs2 ? "Gaules" : "Baiano"}", "role": "${isCs2 ? "Streamer" : "Ilha das Lendas"}", "text": "Resposta curta e direta..." },
    { "speaker": "${isCs2 ? "apoka" : "mylon"}", "name": "${isCs2 ? "Apoka" : "Mylon"}", "role": "${isCs2 ? "Analista" : "Comentarista"}", "text": "Contraponto curto..." }
  ]
}`;

  return callGeminiJson<{ replies: AIRoundtableLine[] }>(prompt, 460);
}

// ---------------------------------------------------------------------------
// 8. Gala de Premiação do Split (MVP, Revelação, Decepção, All-Pro)
// ---------------------------------------------------------------------------

export interface AISplitAwardsCommentary {
  ceremonyHeadline: string;
  mvpReason: string;
  rookieReason: string;
  disappointmentReason: string;
  allProSummary: string;
}

export async function generateSplitAwardsWithAI(params: {
  championshipName: string;
  season?: string;
  game: GameId;
  mvpSummary: string;
  rookieSummary: string;
  disappointmentSummary: string;
  allProList: string;
  universeContext?: string;
}): Promise<AISplitAwardsCommentary> {
  const gameName = params.game === "cs2" ? "CS2" : "League of Legends";
  const prompt = `Você é o apresentador da Gala de Premiação oficial de ${params.championshipName} ${params.season ?? ""} (${gameName}) em português do Brasil.

PREMIADOS ELEITOS PELA CAMPANHA REAL:
- MVP do Split: ${params.mvpSummary}
- Revelação da Temporada: ${params.rookieSummary}
- Maior Decepção: ${params.disappointmentSummary}
- 1º Time All-Pro: ${params.allProList}
${params.universeContext ?? ""}
REGRAS:
1. Escreva justificativas CURTAS e marcantes (1 frase direta, máx 20 palavras por prêmio — sem textão!).
2. PROIBIDO citar números internos como OVR ou força numérica!

Retorne EXCLUSIVAMENTE JSON válido:
{
  "ceremonyHeadline": "Manchete da cerimônia (máx 8 palavras)",
  "mvpReason": "1 frase curta explicando por que ele foi o MVP",
  "rookieReason": "1 frase curta destacando a revelação",
  "disappointmentReason": "1 frase curta e ácida sobre a decepção",
  "allProSummary": "1 frase curta resumindo o 1º Time All-Pro"
}`;

  return callGeminiJson<AISplitAwardsCommentary>(prompt, 360);
}

// ---------------------------------------------------------------------------
// 9. Reação Furiosa da Diretoria Rival (Assédio / Roubo de Jogadores)
// ---------------------------------------------------------------------------

export async function generateRivalRaidReactionWithAI(params: {
  victimTeamName: string;
  buyerTeamName: string;
  playerIgn: string;
  hostilityLevel: number;
  raidedPlayers: string[];
  game: GameId;
}): Promise<{ headline: string; ceoQuote: string }> {
  const gameName = params.game === "cs2" ? "CS2" : "League of Legends";
  const levelDesc =
    params.hostilityLevel >= 3
      ? "EMBARGO TOTAL E ÓDIO MORTAL (já roubaram vários jogadores deles!)"
      : params.hostilityLevel === 2
        ? "GUERRA DECLARADA (segundo ataque ao elenco deles, prometeram revidar!)"
        : "DIRETORIA MUITO IRRITADA (reclamando do assédio financeiro agressivo)";

  const prompt = `Você é o CEO / Diretor furioso do clube ${params.victimTeamName} (${gameName}) dando uma declaração explosiva à imprensa em português do Brasil.
O clube rival ${params.buyerTeamName} acabou de usar dinheiro pesado para tirar ${params.playerIgn} do seu elenco!
Jogadores que ${params.buyerTeamName} já tirou de vocês: ${params.raidedPlayers.join(", ")}.
Nível de fúria da diretoria: ${levelDesc}.

REGRAS:
1. Seja ácido, indignado, dramático e divertido (estilo diretor de futebol/esports pistolando em entrevista coletiva).
2. CURTO E DIRETO: máx 24 palavras na fala do CEO! PROIBIDO citar OVR ou números internos.

Retorne EXCLUSIVAMENTE JSON válido:
{
  "headline": "Manchete explosiva (máx 7 palavras)",
  "ceoQuote": "Declaração furiosa do CEO da ${params.victimTeamName} em primeira pessoa (máx 24 palavras)"
}`;

  return callGeminiJson<{ headline: string; ceoQuote: string }>(prompt, 180);
}

// ---------------------------------------------------------------------------
// 10. Avaliação de Troca de Jogadores (GM Rival analisando Trade)
// ---------------------------------------------------------------------------

export interface TradeEvaluationAIResult {
  decision: "accept" | "counter" | "reject";
  gmQuote: string;
  reasoning: string;
  /** Valor em K dólares que o GM rival exige que o comprador pague na troca (se decision === "counter") */
  counterCashK?: number;
}

export async function evaluateTradeWithAI(params: {
  game: GameId;
  myTeamName: string;
  rivalTeamName: string;
  offeredPlayer: { ign: string; role: string; ovr: number; age: number; country?: string };
  targetPlayer: { ign: string; role: string; ovr: number; age: number; country?: string };
  /** Positivo = comprador paga ao rival; negativo = comprador pede dinheiro na volta */
  cashPaidByMeK: number;
  hostilityLevel: number;
  universeContext?: string;
}): Promise<TradeEvaluationAIResult> {
  const gameName = params.game === "cs2" ? "CS2" : "League of Legends";
  const ovrDiff = params.offeredPlayer.ovr - params.targetPlayer.ovr;
  const cashDesc =
    params.cashPaidByMeK > 0
      ? `${params.myTeamName} ainda paga +$${params.cashPaidByMeK}k em dinheiro vivo para vocês`
      : params.cashPaidByMeK < 0
        ? `${params.myTeamName} ainda exige que vocês paguem $${Math.abs(params.cashPaidByMeK)}k na volta`
        : "Troca direta sem dinheiro envolvido";
  const hostilityDesc =
    params.hostilityLevel >= 3
      ? "EMBARGO / INIMIGO MORTAL (vocês odeiam esse clube — só aceitem se a oferta for ABSURDAMENTE vantajosa pra vocês!)"
      : params.hostilityLevel === 2
        ? "EM GUERRA (vocês estão furiosos com eles — exijam muito mais valor ou recusem!)"
        : params.hostilityLevel === 1
          ? "IRRITADOS (vocês não confiam muito neles — sejam duros na negociação)"
          : "Relação profissional normal";

  const prompt = `Você é o Diretor Esportivo (GM) do clube ${params.rivalTeamName} (${gameName}) avaliando uma PROPOSTA DE TROCA enviada pela ${params.myTeamName}.

PROPOSTA NA MESA:
- Vocês RECEBEM: ${params.offeredPlayer.ign} (${params.offeredPlayer.role.toUpperCase()}, ${params.offeredPlayer.age} anos, nível interno ${params.offeredPlayer.ovr})
- Vocês ENTREGAM: ${params.targetPlayer.ign} (${params.targetPlayer.role.toUpperCase()}, ${params.targetPlayer.age} anos, nível interno ${params.targetPlayer.ovr})
- Diferença de nível (recebido - entregue): ${ovrDiff >= 0 ? "+" : ""}${ovrDiff}
- Compensação financeira: ${cashDesc}
- Relação com ${params.myTeamName}: ${hostilityDesc}
${params.universeContext ?? ""}
REGRAS DE REALISMO DO GM:
1. Se o jogador oferecido for muito inferior (ex: -8 ou mais) sem dinheiro pesado compensando, RECUSA ("reject") ou faz CONTRAPROPOSTA ("counter") pedindo uma compensação justa em dinheiro (counterCashK).
2. Se o jogador oferecido for de nível parecido ou melhor (ou jovem com boa compensação em dinheiro), ACEITA ("accept")!
3. Se vocês estiverem IRRITADOS/EM GUERRA com ${params.myTeamName}, endureça a exigência financeira e deixe a bronca clara na fala!
4. Fala curta e natural de diretor esportivo em português do Brasil (1–2 frases, máx 28 palavras). PROIBIDO citar "OVR", "nível interno" ou números de força!

Retorne EXCLUSIVAMENTE JSON válido:
{
  "decision": "accept" | "counter" | "reject",
  "gmQuote": "Resposta direta do GM da ${params.rivalTeamName} (1-2 frases curtas, sem OVR)",
  "reasoning": "Motivo resumido em 1 linha curta",
  "counterCashK": 250
}`;

  const res = await callGeminiJson<TradeEvaluationAIResult>(prompt, 320);
  if (!res || !["accept", "counter", "reject"].includes(res.decision)) {
    throw new Error("Formato inesperado na avaliação de troca.");
  }
  return res;
}

// ---------------------------------------------------------------------------
// 11. Comissário Global da Riot Games (IA de Raciocínio Profundo — dita as regras!)
// ---------------------------------------------------------------------------

async function callDeepGeminiJson<T>(prompt: string, maxOutputTokens = 700): Promise<T> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new Error("Configure sua chave da API Google AI primeiro.");
  }

  // Tenta modelos mais inteligentes com raciocínio profundo (Gemini 2.5 Pro -> Gemini 3 Flash com thinking -> Flash Lite)
  const candidates: Array<{ model: string; thinkingBudget?: number }> = [
    { model: "gemini-2.5-pro" },
    { model: "gemini-3-flash-preview", thinkingBudget: 1024 },
    { model: "gemini-flash-lite-latest" },
  ];

  let lastErr = "Erro ao consultar o Conselho Global da Riot.";
  for (const cand of candidates) {
    try {
      const generationConfig: Record<string, unknown> = {
        temperature: 0.75,
        maxOutputTokens,
        responseMimeType: "application/json",
      };
      if (typeof cand.thinkingBudget === "number") {
        generationConfig.thinkingConfig = { thinkingBudget: cand.thinkingBudget };
      }
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${cand.model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig,
          }),
        },
      );
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        lastErr = errBody?.error?.message || `HTTP ${res.status} (${cand.model})`;
        continue;
      }
      const data = await res.json();
      const rawText: string =
        data?.candidates?.[0]?.content?.parts
          ?.map((p: { text?: string }) => p.text ?? "")
          .join("") ?? "";
      if (!rawText) {
        lastErr = `Resposta vazia de ${cand.model}`;
        continue;
      }
      const clean = rawText
        .replace(/^```json\s*/i, "")
        .replace(/^```\s*/i, "")
        .replace(/\s*```$/i, "")
        .trim();
      return JSON.parse(clean) as T;
    } catch (err) {
      lastErr = err instanceof Error ? err.message : String(err);
    }
  }
  throw new Error(lastErr);
}

export async function runRiotGlobalCouncilAI(params: {
  game: GameId;
  currentRules: RiotGlobalState;
  ecosystemReport: string;
  userPetition?: string;
  universeContext?: string;
}): Promise<Omit<RiotDecree, "id" | "createdAt">> {
  const isCs2 = params.game === "cs2";
  const orgName = isCs2 ? "Valve / Comitê Global de CS2" : "Riot Games Global Esports";

  const recentDecrees = params.currentRules.decrees.slice(0, 5);
  const recentSummary =
    recentDecrees.length > 0
      ? recentDecrees
          .map(
            (d, i) =>
              `${i + 1}. [${d.actionType}${d.targetClubName ? ` -> ${d.targetClubName}` : ""}] "${d.title}" (${d.summaryEffect})`,
          )
          .join("\n")
      : "Nenhum ainda";
  const lastActionType = recentDecrees[0]?.actionType;
  const blockedTargets = Array.from(
    new Set(recentDecrees.slice(0, 2).map((d) => d.targetClubName).filter(Boolean)),
  );

  const prompt = `Você é o Comissário Global da ${orgName} — regulador JUSTO, técnico e coerente do cenário competitivo mundial.
Você fiscaliza TODAS as ligas (LCK, LPL, LEC, LCS, CBLOL, LCP) para manter integridade competitiva, equilíbrio real e viabilidade dos elencos.

REGRAS ATUAIS EM VIGOR:
- Limite de Imports: ${params.currentRules.importCap === null ? "LIBERADO (sem limite)" : `MÁX ${params.currentRules.importCap} imports titulares`}
- Meta / Patch Global: ${params.currentRules.metaMode}
- Taxa de Luxo no Mercado: ${params.currentRules.taxMultiplier}x
- Clubes sob Embargo de Transferências: ${Object.keys(params.currentRules.bannedClubs ?? {}).join(", ") || "Nenhum"}
- Clubes com Licença Emergencial de Elenco: ${Object.keys(params.currentRules.emergencyExemptions ?? {}).join(", ") || "Nenhum"}

ÚLTIMOS DECRETOS EMITIDOS:
${recentSummary}

PRINCÍPIOS DE JUSTIÇA DO CONSELHO (OBRIGATÓRIOS):
1. REGRA DE ELENCO MÍNIMO (5 TITULARES): NENHUM clube pode ser forçado a jogar com menos de 5 jogadores. Se um clube sob embargo estiver com < 5 jogadores ou pedir liberação para completar 5 titulares, DEFERIR IMEDIATAMENTE usando "lift_transfer_ban" ou "emergency_roster_exemption"!
2. PROIBIDO RETALIAR PETIÇÕES: NUNCA puna, multe ou embargue um clube só porque o dirigente enviou uma petição ou apelo! Se a petição não fizer sentido, use "status_quo" e explique com calma por quê.
3. PROIBIDO PUNIR MÉRITO ESPORTIVO: JAMAIS aplique "fine_club", "transfer_ban", "points_deduction" ou "suspend_star" contra um clube só porque ele está vencendo muito, tem alta taxa de vitórias, domina a liga ou empilha títulos! Ganhar partidas dentro das regras é mérito esportivo, NUNCA infração ("domínio abusivo" ou "monopólio técnico" NÃO existem).
4. PUNIÇÕES EXIGEM INFRAÇÃO REAL NO RELATÓRIO: Só puna se houver violação comprovada de regulamento no relatório abaixo (ex.: 3+ estrangeiros violando o limite de imports, guerra agressiva de poaching). Se nenhuma infração real estiver documentada, NÃO puna nenhum clube — use "meta_patch", "set_import_cap", "luxury_tax" ou "status_quo".
5. REVISÃO JUSTA: Se um dirigente apontar punição excessiva ou injusta (como multa ou embargo que travou o elenco), você pode usar "lift_transfer_ban" ou "repeal_sanction" (com estorno refundK).
${!params.userPetition && blockedTargets.length > 0 ? `5. ANTI-REPETIÇÃO (SESSÃO AUTÔNOMA): Evite punir novamente agora: ${blockedTargets.join(", ")}. Olhe outras ligas ou ajustes globais de regra/meta.\n` : ""}${!params.userPetition && lastActionType ? `6. VARIEDADE (SESSÃO AUTÔNOMA): Evite repetir "${lastActionType}" se houver outra decisão mais pertinente.\n` : ""}
RELATÓRIO REAL DO ECOSSISTEMA DO SIMULADOR AGORA:
${params.ecosystemReport}
${params.universeContext ?? ""}
${params.userPetition ? `\nPETIÇÃO / APELO ENVIADO PELO DIRIGENTE:\n"${params.userPetition.replace(/"/g, '\\"')}"\nAnalise com JUSTIÇA e BOM SENSO olhando o elenco real do clube no relatório acima. Se o clube tem < 5 jogadores ou pede revisão legítima de embargo/multa, ajude com "lift_transfer_ban", "emergency_roster_exemption" ou "repeal_sanction". Se não concordar, recuse com educação via "status_quo" — JAMAIS aplique nova multa por causa do apelo!\n` : ""}
AÇÕES REAIS QUE VOCÊ PODE DECRETAR (escolha EXATAMENTE 1 actionType):
1. "lift_transfer_ban": REVOGAÇÃO DE EMBARGO — retira imediatamente o embargo de mercado de um clube (targetClubName), liberando contratações.
2. "emergency_roster_exemption": LICENÇA EMERGENCIAL DE ELENCO — autoriza um clube banido (targetClubName) a contratar até completar 5 titulares.
3. "repeal_sanction": ANULAÇÃO DE SANÇÃO — revoga embargo de targetClubName e estorna multa injusta (refundK: 500 a 2000) ao caixa do clube.
4. "points_deduction": PERDA DE PONTOS NO RANKING — apenas por infração grave comprovada (pointsDeducted: 100 a 300) em targetClubName.
5. "transfer_ban": EMBARGO DE MERCADO — apenas para clube com 5+ jogadores que cometeu abuso grave no mercado (targetClubName).
6. "suspend_star": SUSPENSÃO COMPETITIVA — afasta um titular específico (targetClubName + targetPlayerIgn) apenas por infração disciplinar grave.
7. "fine_club": MULTA FINANCEIRA — apenas por infração comprovada (fineK: 600 a 2000) em targetClubName.
8. "set_import_cap": ajusta limite global de estrangeiros (importCap: 2, 3 ou null).
9. "meta_patch": altera metaMode ("normal" | "fearless" | "chaotic").
10. "luxury_tax": ajusta multiplicador de taxas de mercado (taxMultiplier: 0.85 a 2.0).
11. "status_quo": mantém as regras atuais (também usado para indeferir petições sem retaliar).

REGRAS DE RESPOSTA:
- Tom oficial, transparente, justo e coerente de comunicado da ${orgName} em português do Brasil (máx 42 palavras no statement, sem citar OVR/números internos).

Retorne EXCLUSIVAMENTE JSON válido:
{
  "title": "Título oficial do decreto (máx 7 palavras)",
  "statement": "Comunicado oficial da ${orgName} justificando a decisão com base nos fatos (máx 42 palavras)",
  "actionType": "lift_transfer_ban" | "emergency_roster_exemption" | "repeal_sanction" | "points_deduction" | "transfer_ban" | "suspend_star" | "fine_club" | "set_import_cap" | "meta_patch" | "luxury_tax" | "status_quo",
  "summaryEffect": "Resumo curto e claro (ex: 'Embargo da Space revogado' ou 'Licença emergencial para completar 5 titulares')",
  "targetClubName": "Nome exato do clube alvo quando aplicável",
  "targetPlayerIgn": "Nick exato do jogador se actionType for suspend_star",
  "pointsDeducted": 180,
  "importCap": 2,
  "fineK": 1000,
  "refundK": 1000,
  "metaMode": "fearless",
  "taxMultiplier": 1.2
}`;

  const res = await callDeepGeminiJson<Omit<RiotDecree, "id" | "createdAt">>(prompt, 700);
  if (!res || !res.title || !res.actionType) {
    throw new Error("Resposta inválida do Conselho Global.");
  }
  return res;
}

export async function runLeagueFranchiseVoteAI(params: {
  leagueName: string;
  mode: "enable" | "disable";
  fixedSlotCount: number;
  clubs: Array<{
    teamId: string;
    teamName: string;
    teamTag: string;
    getsFixedSlot: boolean;
    rankPos: number;
  }>;
}): Promise<Array<{ teamId: string; vote: "approve" | "reject"; reason: string }>> {
  const clubLines = params.clubs
    .map(
      (c) =>
        `- id="${c.teamId}" | ${c.teamName} (${c.teamTag}) | Rank #${c.rankPos} | ${
          params.mode === "enable"
            ? c.getsFixedSlot
              ? "RECEBERÁ VAGA FIXA (NÃO CAI)"
              : "FICARÁ COMO CONVIDADO (DISPUTA VAGA COM TIER 2)"
            : c.getsFixedSlot
              ? "ATUALMENTE TEM VAGA FIXA (PERDERÁ PROTEÇÃO)"
              : "ATUALMENTE É CONVIDADO"
        }`,
    )
    .join("\n");

  const proposalText =
    params.mode === "enable"
      ? `Criar sistema de ${params.fixedSlotCount} VAGAS FIXAS (franquias que nunca caem) na ${params.leagueName}; os demais clubes ficam como convidados disputando vaga contra o Tier 2 (Série B).`
      : `Revogar as vagas fixas e voltar a ${params.leagueName} para Liga Aberta (os 2 últimos sempre disputam rebaixamento).`;

  const prompt = `Você simula o Conselho de Clubes da ${params.leagueName} votando uma proposta oficial da Riot.

PROPOSTA EM VOTAÇÃO:
${proposalText}

CLUBES VOTANTES:
${clubLines}

REGRAS REALISTAS DE VOTO:
- Cada diretoria vota pensando no PRÓPRIO interesse político e financeiro (mas 1 ou 2 clubes podem surpreender por visão de mercado ou espírito competitivo).
- Se o clube RECEBE vaga fixa: forte tendência a votar "approve" (estabilidade, patrocinadores, zero risco de queda).
- Se o clube FICA DE FORA (convidado): forte tendência a votar "reject" (injusto, risco constante contra o Tier 2).
- Justificativa curta e afiada de CEO em português do Brasil (máx 14 palavras por clube).

Retorne EXCLUSIVAMENTE JSON válido:
{
  "votes": [
    { "teamId": "id_exato", "vote": "approve" | "reject", "reason": "Fala curta do CEO (máx 14 palavras)" }
  ]
}`;

  const res = await callGeminiJson<{
    votes?: Array<{ teamId: string; vote: "approve" | "reject"; reason: string }>;
  }>(prompt, 900);
  if (!res?.votes || !Array.isArray(res.votes)) {
    throw new Error("Votação inválida da IA.");
  }
  return res.votes;
}

export interface CblolPressureAIResult {
  newPressureLevel: number;
  statusNote: string;
  createChallenge: boolean;
  objective?: "swap_franchise_slot" | "expand_fixed_slots" | "review_playin";
  headline?: string;
  challengerTeamName?: string;
  underperformingFixedName?: string;
  reason?: string;
}

export async function runCblolPressureAnalysisAI(params: {
  leagueName: string;
  seasonLabel: string;
  splitsCounted: number;
  currentPressure: number;
  championName: string;
  championIsGuest: boolean;
  fixedTeamsReport: string;
  guestTeamsReport: string;
}): Promise<CblolPressureAIResult> {
  const prompt = `Você é o Analista Político e Comitê de Governança da ${params.leagueName} avaliando em tempo real o clima entre os clubes com Vaga Fixa (Franquias) e os clubes Convidados (Tier 2).

SITUAÇÃO REAL ACUMULADA (${params.splitsCounted} split(s) analisados até agora · Split atual: ${params.seasonLabel}):
- Pressão anterior: ${params.currentPressure}%
- Campeão deste split: ${params.championName} (${params.championIsGuest ? "TIME CONVIDADO / TIER 2!" : "Time Fixo"})

TIMES FIXOS (NÃO CAEM) — HISTÓRICO ACUMULADO:
${params.fixedTeamsReport}

TIMES CONVIDADOS (TIER 2) — HISTÓRICO ACUMULADO:
${params.guestTeamsReport}

REGRAS CRÍTICAS DE REALISMO (OBRIGATÓRIAS):
1. NÃO crie crise nem demanda formal depois de apenas 1 split normal! Se só passou 1 split (${params.splitsCounted} === 1), a pressão deve ficar baixa (8 a 22%) e "createChallenge": false — a ÚNICA exceção em 1 split é se um time Tier 2 foi CAMPEÃO da liga inteira!
2. A pressão só escala de verdade (50–100%) quando há PADRÃO REPETIDO em 2 ou mais splits (ex.: um Tier 2 pegando Playoffs/Finais repetidamente enquanto um Fixo empilha splits fora dos Playoffs).
3. Se os Fixos foram bem e dominaram os Playoffs, a pressão deve CAIR.
4. Quando "createChallenge": true, defina UM OBJETIVO CLARO e específico:
   - "swap_franchise_slot": exigir que o Convidado merecedor (challengerTeamName) tome a vaga fixa do Fixo em crise prolongada (underperformingFixedName).
   - "expand_fixed_slots": exigir que a Riot abra +1 vaga fixa para premiar o Convidado dominante (challengerTeamName) sem derrubar ninguém.
   - "review_playin": clubes Tier 2 exigem revisão das regras de acesso/rebaixamento por desigualdade acumulada.
5. Escreva em português do Brasil direto, sem floreio (statusNote máx 20 palavras; reason máx 28 palavras).

Retorne EXCLUSIVAMENTE JSON válido:
{
  "newPressureLevel": 18,
  "statusNote": "Resumo direto do clima político atual da liga (máx 20 palavras)",
  "createChallenge": false,
  "objective": "swap_franchise_slot",
  "headline": "Título curto da demanda (máx 7 palavras, só se createChallenge=true)",
  "challengerTeamName": "Nome exato do clube Tier 2 (só se createChallenge=true)",
  "underperformingFixedName": "Nome exato do clube Fixo em crise (só se createChallenge=true)",
  "reason": "Argumento real e específico com base nos splits acumulados (máx 28 palavras)"
}`;

  const res = await callDeepGeminiJson<CblolPressureAIResult>(prompt, 700);
  if (!res || typeof res.newPressureLevel !== "number") {
    throw new Error("Análise de pressão inválida.");
  }
  return {
    ...res,
    newPressureLevel: Math.max(0, Math.min(100, Math.round(res.newPressureLevel))),
  };
}
