import type { Championship, GameId, Match, Player, Team } from "./types";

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
}): Promise<{ headline: string; items: AIPressItem[] }> {
  const { championship, match, winnerTeam, loserTeam, activeSide, isGrandFinal } = params;
  const activeTeam = activeSide === "winner" ? winnerTeam : loserTeam;
  const oppTeam = activeSide === "winner" ? loserTeam : winnerTeam;
  const rosterNames = (activeTeam.roster ?? []).slice(0, 5).map((p) => `${p.ign} (${p.role.toUpperCase()})`).join(", ");
  const score = `${match.scoreA ?? 0}x${match.scoreB ?? 0}`;

  const prompt = `Você é o diretor de imprensa de um campeonato profissional de ${championship.game === "cs2" ? "CS2" : "League of Legends"}.
Gere uma coletiva de imprensa realista e envolvente em português do Brasil após a partida.

CONTEXTO:
- Campeonato: ${championship.name} (${championship.region || "Internacional"}) ${isGrandFinal ? "— GRANDE FINAL" : ""}
- Vencedor: ${winnerTeam.name} | Perdedor: ${loserTeam.name} | Placar: ${score}
- Time sendo entrevistado agora: ${activeTeam.name} (${activeSide === "winner" ? "VENCEU" : "PERDEU"} contra ${oppTeam.name})
- Jogadores do elenco entrevistado: ${rosterNames || activeTeam.name}

Gere 3 perguntas afiadas de jornalistas de esports (ex: Mais Esports, Sheep Esports, HLTV, ESPN Esports) e as respostas autênticas de jogadores reais do elenco ou do técnico.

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
}): Promise<AIPressItem> {
  const { championship, match, winnerTeam, loserTeam, activeSide, userQuestion } = params;
  const activeTeam = activeSide === "winner" ? winnerTeam : loserTeam;
  const oppTeam = activeSide === "winner" ? loserTeam : winnerTeam;
  const rosterNames = (activeTeam.roster ?? []).slice(0, 5).map((p) => `${p.ign} (${p.role.toUpperCase()})`).join(", ");

  const prompt = `Você está na coletiva de imprensa pós-jogo de ${championship.name} (${championship.game === "cs2" ? "CS2" : "LoL"}).
Time entrevistado: ${activeTeam.name} (${activeSide === "winner" ? "venceu" : "perdeu"} para ${oppTeam.name} por ${match.scoreA ?? 0}x${match.scoreB ?? 0}).
Elenco: ${rosterNames || activeTeam.name}.

Um jornalista fez esta pergunta ao vivo:
"${userQuestion}"

Escolha quem responde (um jogador do elenco que faça sentido ou o Head Coach) e dê uma resposta autêntica, com personalidade de esports, em português do Brasil.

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

  const prompt = `Você é o apresentador/comentarista oficial de pré-jogo de ${gameName}.
Escreva uma abertura ÚNICA e precisa em português do Brasil analisando a ETAPA REAL e o HISTÓRICO REAL destes dois clubes.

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

REGRAS OBRIGATÓRIAS:
1. Respeite 100% a ETAPA REAL ("${params.stageLabel}"). Nunca trate jogo de grupos, Play-In, Fase Suíça ou Quartas como se fosse a Grande Final!
2. PROIBIDO usar clichês genéricos como "Duas potências frente a frente" ou "A hora da verdade".
3. PROIBIDO citar números internos de jogo como "força 76", "OVR", "rating" ou "ELO"! Fale 100% como uma transmissão real de esports (use termos naturais como "favorita", "elenco superior", "zebra", "embalada").
4. Cite fatos reais do dossiê: etapa exata, regiões, H2H, favoritismo natural e nomes reais dos craques (${params.starA ?? ""} e ${params.starB ?? ""}).

Retorne EXCLUSIVAMENTE JSON válido:
{
  "title": "Título curto e fiel à etapa (máx 7 palavras)",
  "monologue": "Abertura de pré-jogo em 2 a 3 frases respeitando exatamente a etapa (${params.stageLabel}) e citando os times/jogadores, SEM números de força/OVR.",
  "keyStoryline": "Enredo principal em 1 frase sobre o que está em jogo NESTA partida."
}`;

  return callGeminiJson<{ title: string; monologue: string; keyStoryline: string }>(prompt, 340);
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
}): Promise<{ quote: string; crowdReaction: string }> {
  const contextLine = params.isGrandFinal
    ? `A ${params.championName} acabou de vencer a GRANDE FINAL contra a ${params.opponentName} por ${params.scoreLabel} e É CAMPEÃ! O jogador ${params.mvpIgn} foi eleito FINALS MVP.`
    : `A ${params.championName} acabou de vencer a ${params.opponentName} por ${params.scoreLabel} na etapa "${params.stageLabel}" (NÃO é a final do título — proibido comemorar título ou troféu!). O jogador ${params.mvpIgn} foi eleito MVP da partida e está dando entrevista pós-jogo.`;

  const prompt = `Você está no palco de ${params.championshipName} (${params.game === "cs2" ? "CS2" : "LoL"}).
${contextLine}${params.wasSilverScrapes ? " A série foi decidida no último mapa (Silver Scrapes!)." : ""}

Escreva a fala em primeira pessoa do jogador ${params.mvpIgn} (2-3 frases autênticas em português do Brasil adequadas à etapa "${params.stageLabel}") e a reação da arena.

Retorne EXCLUSIVAMENTE JSON válido:
{
  "quote": "Entrevista pós-jogo do MVP adequada à etapa",
  "crowdReaction": "Descrição curta da reação da arena/torcida (1 frase)"
}`;

  return callGeminiJson<{ quote: string; crowdReaction: string }>(prompt, 240);
}
