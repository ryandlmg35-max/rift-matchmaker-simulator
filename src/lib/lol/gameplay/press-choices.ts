import { createSeededRng, hashSeed } from "../negotiation-engine/rng";

export type PressTone =
  | "humble"
  | "confident"
  | "provoke_rival"
  | "protect_player"
  | "blame_meta";

export type PressPersonalityHint =
  | "competitor"
  | "mercenary"
  | "loyal"
  | "prodigy"
  | "veteran";

export interface PressEffectDeltas {
  moraleDelta: number;
  fanDelta: number;
  boardPressureDelta: number;
  rivalryDelta: number;
  sponsorMoodDelta: number;
}

export interface PressMemoryEntry {
  id: string;
  step: number;
  splitLabel: string;
  opponentName: string;
  opponentTag: string;
  wonMatch: boolean;
  tone: PressTone;
  topicTag: string;
  quote: string;
  summary: string;
  citedCount: number;
}

export interface PressChoiceOption {
  id: string;
  tone: PressTone;
  toneLabel: string;
  quote: string;
  tradeoffHint: string;
  effects: PressEffectDeltas;
}

export interface InteractivePressQuestion {
  id: string;
  outlet: string;
  journalist: string;
  topicTag: string;
  question: string;
  citedMemory?: PressMemoryEntry;
  options: PressChoiceOption[];
}

export interface InteractivePressSession {
  id: string;
  step: number;
  splitLabel: string;
  matchId: string;
  teamName: string;
  opponentName: string;
  opponentTag: string;
  wonMatch: boolean;
  scoreLine: string;
  featuredPlayerIgn: string;
  questions: InteractivePressQuestion[];
  /** Mapa questionId -> optionId já escolhido */
  answers: Record<string, string>;
  appliedTotals: PressEffectDeltas;
  completed: boolean;
}

export const PRESS_TONE_LABELS: Record<PressTone, string> = {
  humble: "Humilde",
  confident: "Confiante",
  provoke_rival: "Provocar Rival",
  protect_player: "Proteger Elenco",
  blame_meta: "Culpar Meta / Arbitragem",
};

const OUTLETS = [
  { outlet: "Rift Insider", journalist: "Camila Nogueira" },
  { outlet: "Esports Pulse", journalist: "Bruno Tavares" },
  { outlet: "Global LoL Desk", journalist: "Min-soo Han" },
  { outlet: "Arena Live", journalist: "Diego Ferreira" },
  { outlet: "Meta Report", journalist: "Sofia Lindqvist" },
];

export interface ComputePressChoiceInput {
  tone: PressTone;
  wonMatch: boolean;
  managerStyle: "tactical" | "scout" | "tycoon" | "locker_room";
  dominantPersonality: PressPersonalityHint;
  isMemoryCallback: boolean;
}

/**
 * Calcula consequências com custo real (princípio #1: nenhuma opção é estritamente dominante).
 */
export function computePressChoiceEffects(
  input: ComputePressChoiceInput,
): PressEffectDeltas {
  const { tone, wonMatch, managerStyle, dominantPersonality, isMemoryCallback } = input;

  let morale = 0;
  let fan = 0;
  let boardPressure = 0; // negativo = alivia pressão, positivo = aumenta pressão
  let rivalry = 0;
  let sponsor = 0;

  switch (tone) {
    case "humble":
      morale = wonMatch ? 1 : 2;
      fan = wonMatch ? 1 : 2;
      boardPressure = -2;
      rivalry = -1;
      sponsor = 2;
      break;
    case "confident":
      morale = wonMatch ? 4 : 1;
      fan = wonMatch ? 4 : -1;
      boardPressure = wonMatch ? -3 : 3;
      rivalry = 3;
      sponsor = wonMatch ? 3 : -1;
      break;
    case "provoke_rival":
      morale = wonMatch ? 3 : -1;
      fan = wonMatch ? 6 : 2;
      boardPressure = wonMatch ? 1 : 5;
      rivalry = 8;
      sponsor = -2; // patrocinadores conservadores torcem o nariz para polêmica
      break;
    case "protect_player":
      morale = 5;
      fan = wonMatch ? 2 : -2;
      boardPressure = wonMatch ? 0 : 2;
      rivalry = 0;
      sponsor = 1;
      break;
    case "blame_meta":
      morale = wonMatch ? -1 : 1;
      fan = -4;
      boardPressure = 4;
      rivalry = 2;
      sponsor = -3;
      break;
  }

  // Peso do estilo do manager (MANAGER_STYLES)
  if (managerStyle === "tactical") {
    if (tone === "humble" || tone === "confident") boardPressure -= 2;
    if (tone === "blame_meta") boardPressure += 2;
  } else if (managerStyle === "locker_room") {
    if (tone === "protect_player") morale += 3;
    if (tone === "provoke_rival") morale -= 1;
  } else if (managerStyle === "tycoon") {
    if (tone === "confident" || tone === "provoke_rival") {
      fan += 2;
      sponsor += 2;
    }
  } else if (managerStyle === "scout") {
    if (tone === "protect_player" || tone === "humble") {
      morale += 2;
      boardPressure -= 1;
    }
  }

  // Peso da personalidade dominante do elenco
  if (dominantPersonality === "competitor") {
    if (tone === "confident" || tone === "provoke_rival") morale += 2;
    if (tone === "humble") morale -= 1;
  } else if (dominantPersonality === "loyal" || dominantPersonality === "prodigy") {
    if (tone === "protect_player") morale += 2;
    if (tone === "provoke_rival") morale -= 1;
  } else if (dominantPersonality === "veteran") {
    if (tone === "humble") morale += 2;
    if (tone === "blame_meta") morale -= 2;
  } else if (dominantPersonality === "mercenary") {
    if (tone === "confident") sponsor += 1;
    if (tone === "protect_player") morale += 1;
  }

  // Quando o jornalista cobra uma declaração anterior, os efeitos amplificam
  if (isMemoryCallback) {
    fan = Math.round(fan * 1.25);
    rivalry = Math.round(rivalry * 1.25);
    boardPressure = Math.round(boardPressure * 1.25);
  }

  return {
    moraleDelta: morale,
    fanDelta: fan,
    boardPressureDelta: boardPressure,
    rivalryDelta: rivalry,
    sponsorMoodDelta: sponsor,
  };
}

export interface GenerateInteractivePressInput {
  step: number;
  splitLabel: string;
  matchId: string;
  teamName: string;
  opponentName: string;
  opponentTag: string;
  wonMatch: boolean;
  scoreLine: string;
  featuredPlayerIgn: string;
  managerStyle: "tactical" | "scout" | "tycoon" | "locker_room";
  dominantPersonality: PressPersonalityHint;
  pressMemory: PressMemoryEntry[];
  seedKey: string;
}

function buildOption(params: {
  id: string;
  tone: PressTone;
  quote: string;
  wonMatch: boolean;
  managerStyle: GenerateInteractivePressInput["managerStyle"];
  dominantPersonality: PressPersonalityHint;
  isMemoryCallback: boolean;
}): PressChoiceOption {
  const effects = computePressChoiceEffects({
    tone: params.tone,
    wonMatch: params.wonMatch,
    managerStyle: params.managerStyle,
    dominantPersonality: params.dominantPersonality,
    isMemoryCallback: params.isMemoryCallback,
  });

  const parts: string[] = [];
  if (effects.moraleDelta !== 0) parts.push(`Moral ${effects.moraleDelta > 0 ? "+" : ""}${effects.moraleDelta}`);
  if (effects.fanDelta !== 0) parts.push(`Torcida ${effects.fanDelta > 0 ? "+" : ""}${effects.fanDelta}`);
  if (effects.boardPressureDelta !== 0) {
    parts.push(`Pressão ${effects.boardPressureDelta > 0 ? "+" : ""}${effects.boardPressureDelta}`);
  }
  if (effects.rivalryDelta !== 0) parts.push(`Rivalidade ${effects.rivalryDelta > 0 ? "+" : ""}${effects.rivalryDelta}`);
  if (effects.sponsorMoodDelta !== 0) {
    parts.push(`Patroc. ${effects.sponsorMoodDelta > 0 ? "+" : ""}${effects.sponsorMoodDelta}`);
  }

  return {
    id: params.id,
    tone: params.tone,
    toneLabel: PRESS_TONE_LABELS[params.tone],
    quote: params.quote,
    tradeoffHint: parts.join(" · "),
    effects,
  };
}

function pickMemoryForCallback(
  memory: PressMemoryEntry[],
  opponentTag: string,
): PressMemoryEntry | undefined {
  if (!memory || memory.length === 0) return undefined;
  // Prioriza declaração anterior contra o mesmo rival ou provocações/promessas fortes
  const sameOpp = memory.find(
    (m) => m.opponentTag.toLowerCase() === opponentTag.toLowerCase(),
  );
  if (sameOpp) return sameOpp;
  const spicy = memory.find(
    (m) => m.tone === "provoke_rival" || m.tone === "confident" || m.tone === "blame_meta",
  );
  return spicy ?? memory[0];
}

export function generateInteractivePressSession(
  input: GenerateInteractivePressInput,
): InteractivePressSession {
  const rng = createSeededRng(hashSeed(`press:${input.seedKey}`));
  const pickOutlet = (offset: number) =>
    OUTLETS[(rng.int(0, OUTLETS.length - 1) + offset) % OUTLETS.length];

  const o1 = pickOutlet(0);
  const o2 = pickOutlet(1);
  const o3 = pickOutlet(2);
  const callbackMem = pickMemoryForCallback(input.pressMemory, input.opponentTag);

  const q1: InteractivePressQuestion = {
    id: `pq_res_${input.step}`,
    outlet: o1.outlet,
    journalist: o1.journalist,
    topicTag: input.wonMatch ? "Leitura da Vitória" : "Cobrança Pós-Derrota",
    question: input.wonMatch
      ? `Vocês venceram a ${input.opponentName} por ${input.scoreLine}. Essa atuação mostra que a ${input.teamName} já tem nível de título ou ainda falta regularidade?`
      : `A derrota por ${input.scoreLine} para a ${input.opponentName} expôs falhas claras no plano de jogo. O que deu errado hoje e como acalmar a torcida?`,
    options: [
      buildOption({
        id: "q1_humble",
        tone: "humble",
        quote: input.wonMatch
          ? `Respeitamos muito a ${input.opponentTag}. Foi um passo importante, mas ainda temos muito ajuste fino para fazer nos treinos.`
          : `Assumo a responsabilidade pelo resultado. A ${input.opponentTag} executou melhor hoje e vamos corrigir nossos erros em silêncio.`,
        wonMatch: input.wonMatch,
        managerStyle: input.managerStyle,
        dominantPersonality: input.dominantPersonality,
        isMemoryCallback: false,
      }),
      buildOption({
        id: "q1_confident",
        tone: "confident",
        quote: input.wonMatch
          ? `Quando impomos nosso ritmo, ninguém nesta liga segura a ${input.teamName}. Estamos construindo um time campeão.`
          : `Um tropeço isolado não muda nossa ambição. Continuamos mais fortes e vamos provar isso já na próxima rodada.`,
        wonMatch: input.wonMatch,
        managerStyle: input.managerStyle,
        dominantPersonality: input.dominantPersonality,
        isMemoryCallback: false,
      }),
      buildOption({
        id: "q1_provoke",
        tone: "provoke_rival",
        quote: input.wonMatch
          ? `Sinceramente, a ${input.opponentTag} falou muito antes da série e entregou pouco no Rift. A diferença de nível ficou óbvia.`
          : `Eles comemoraram como se fosse final de Worlds, mas quando valer troféu a ${input.opponentTag} sabe que treme contra nós.`,
        wonMatch: input.wonMatch,
        managerStyle: input.managerStyle,
        dominantPersonality: input.dominantPersonality,
        isMemoryCallback: false,
      }),
      buildOption({
        id: "q1_meta",
        tone: "blame_meta",
        quote: input.wonMatch
          ? `Mesmo com um patch desbalanceado e pausas que esfriaram o ritmo, conseguimos sair com o ponto.`
          : `O patch atual favorece composições sem interação e a arbitragem demorou demais nas pausas técnicas — isso quebrou nosso foco.`,
        wonMatch: input.wonMatch,
        managerStyle: input.managerStyle,
        dominantPersonality: input.dominantPersonality,
        isMemoryCallback: false,
      }),
    ],
  };

  const q2: InteractivePressQuestion = {
    id: `pq_player_${input.step}`,
    outlet: o2.outlet,
    journalist: o2.journalist,
    topicTag: "Gestão de Elenco",
    question: input.wonMatch
      ? `${input.featuredPlayerIgn} foi muito comentado pela atuação contra a ${input.opponentTag}. Ele é o pilar definitivo desse elenco?`
      : `A torcida cobrou bastante ${input.featuredPlayerIgn} após o confronto contra a ${input.opponentTag}. Há risco de mudança na titularidade?`,
    options: [
      buildOption({
        id: "q2_protect",
        tone: "protect_player",
        quote: `${input.featuredPlayerIgn} tem respaldo total meu e do vestiário. Ganhamos juntos e perdemos juntos — ninguém joga sozinho aqui.`,
        wonMatch: input.wonMatch,
        managerStyle: input.managerStyle,
        dominantPersonality: input.dominantPersonality,
        isMemoryCallback: false,
      }),
      buildOption({
        id: "q2_humble",
        tone: "humble",
        quote: `${input.featuredPlayerIgn} sabe exatamente onde evoluir. Nosso foco é coletivo e todo titular precisa render toda semana.`,
        wonMatch: input.wonMatch,
        managerStyle: input.managerStyle,
        dominantPersonality: input.dominantPersonality,
        isMemoryCallback: false,
      }),
      buildOption({
        id: "q2_confident",
        tone: "confident",
        quote: `Não tenho dúvida: ${input.featuredPlayerIgn} está pronto para decidir jogos grandes e calar qualquer crítico nos playoffs.`,
        wonMatch: input.wonMatch,
        managerStyle: input.managerStyle,
        dominantPersonality: input.dominantPersonality,
        isMemoryCallback: false,
      }),
    ],
  };

  const q3: InteractivePressQuestion = callbackMem
    ? {
        id: `pq_mem_${input.step}`,
        outlet: o3.outlet,
        journalist: o3.journalist,
        topicTag: "Memória da Imprensa",
        citedMemory: callbackMem,
        question: `Na coletiva do ${callbackMem.splitLabel} (após enfrentar a ${callbackMem.opponentTag}), você declarou: "${callbackMem.quote}". Diante do placar de hoje (${input.scoreLine} contra a ${input.opponentTag}), você sustenta o que disse?`,
        options: [
          buildOption({
            id: "q3_confident",
            tone: "confident",
            quote: `Sustento cada palavra. O projeto da ${input.teamName} não muda por causa de uma manchete — cobrem o resultado no fim do split.`,
            wonMatch: input.wonMatch,
            managerStyle: input.managerStyle,
            dominantPersonality: input.dominantPersonality,
            isMemoryCallback: true,
          }),
          buildOption({
            id: "q3_humble",
            tone: "humble",
            quote: `O campeonato ensina muita coisa. Hoje vejo com mais calma e prefiro deixar nossa evolução no Rift responder.`,
            wonMatch: input.wonMatch,
            managerStyle: input.managerStyle,
            dominantPersonality: input.dominantPersonality,
            isMemoryCallback: true,
          }),
          buildOption({
            id: "q3_provoke",
            tone: "provoke_rival",
            quote: `Dobro a aposta: podem gravar de novo. Quando cruzarmos com a ${input.opponentTag} no mata-mata, vamos passar por cima.`,
            wonMatch: input.wonMatch,
            managerStyle: input.managerStyle,
            dominantPersonality: input.dominantPersonality,
            isMemoryCallback: true,
          }),
          buildOption({
            id: "q3_protect",
            tone: "protect_player",
            quote: `Qualquer cobrança sobre aquela fala é comigo, não com meus jogadores. Deixem o elenco trabalhar em paz.`,
            wonMatch: input.wonMatch,
            managerStyle: input.managerStyle,
            dominantPersonality: input.dominantPersonality,
            isMemoryCallback: true,
          }),
        ],
      }
    : {
        id: `pq_rival_${input.step}`,
        outlet: o3.outlet,
        journalist: o3.journalist,
        topicTag: "Recado à Liga",
        question: `Os rivais da tabela estão de olho na ${input.teamName} para a sequência do ${input.splitLabel}. Que recado você manda para o resto da liga?`,
        options: [
          buildOption({
            id: "q3_humble",
            tone: "humble",
            quote: `Pensamos jogo a jogo. Cada série vale ouro e o respeito pelos adversários é o que nos mantém focados.`,
            wonMatch: input.wonMatch,
            managerStyle: input.managerStyle,
            dominantPersonality: input.dominantPersonality,
            isMemoryCallback: false,
          }),
          buildOption({
            id: "q3_confident",
            tone: "confident",
            quote: `Quem quiser levantar a taça neste split vai ter que passar pela ${input.teamName}. Estamos prontos para qualquer cenário.`,
            wonMatch: input.wonMatch,
            managerStyle: input.managerStyle,
            dominantPersonality: input.dominantPersonality,
            isMemoryCallback: false,
          }),
          buildOption({
            id: "q3_provoke",
            tone: "provoke_rival",
            quote: `Tem muito time inflado no topo da tabela jogando no piloto automático. A ${input.opponentTag} já sentiu o recado.`,
            wonMatch: input.wonMatch,
            managerStyle: input.managerStyle,
            dominantPersonality: input.dominantPersonality,
            isMemoryCallback: false,
          }),
        ],
      };

  return {
    id: `press_${input.matchId}_${input.step}`,
    step: input.step,
    splitLabel: input.splitLabel,
    matchId: input.matchId,
    teamName: input.teamName,
    opponentName: input.opponentName,
    opponentTag: input.opponentTag,
    wonMatch: input.wonMatch,
    scoreLine: input.scoreLine,
    featuredPlayerIgn: input.featuredPlayerIgn,
    questions: [q1, q2, q3],
    answers: {},
    appliedTotals: {
      moraleDelta: 0,
      fanDelta: 0,
      boardPressureDelta: 0,
      rivalryDelta: 0,
      sponsorMoodDelta: 0,
    },
    completed: false,
  };
}

export interface AnswerPressResult {
  session: InteractivePressSession;
  chosenOption: PressChoiceOption;
  memoryEntry: PressMemoryEntry;
  citedMemoryId?: string;
}

export function resolvePressQuestionAnswer(
  session: InteractivePressSession,
  questionId: string,
  optionId: string,
): AnswerPressResult | null {
  if (session.answers[questionId]) return null;
  const question = session.questions.find((q) => q.id === questionId);
  if (!question) return null;
  const option = question.options.find((o) => o.id === optionId);
  if (!option) return null;

  const nextAnswers = { ...session.answers, [questionId]: optionId };
  const nextTotals: PressEffectDeltas = {
    moraleDelta: session.appliedTotals.moraleDelta + option.effects.moraleDelta,
    fanDelta: session.appliedTotals.fanDelta + option.effects.fanDelta,
    boardPressureDelta:
      session.appliedTotals.boardPressureDelta + option.effects.boardPressureDelta,
    rivalryDelta: session.appliedTotals.rivalryDelta + option.effects.rivalryDelta,
    sponsorMoodDelta:
      session.appliedTotals.sponsorMoodDelta + option.effects.sponsorMoodDelta,
  };
  const completed = session.questions.every((q) => Boolean(nextAnswers[q.id]));

  const memoryEntry: PressMemoryEntry = {
    id: `mem_${session.step}_${question.id}_${option.id}`,
    step: session.step,
    splitLabel: session.splitLabel,
    opponentName: session.opponentName,
    opponentTag: session.opponentTag,
    wonMatch: session.wonMatch,
    tone: option.tone,
    topicTag: question.topicTag,
    quote: option.quote,
    summary: `[${option.toneLabel}] ${option.tradeoffHint}`,
    citedCount: 0,
  };

  return {
    session: {
      ...session,
      answers: nextAnswers,
      appliedTotals: nextTotals,
      completed,
    },
    chosenOption: option,
    memoryEntry,
    citedMemoryId: question.citedMemory?.id,
  };
}
