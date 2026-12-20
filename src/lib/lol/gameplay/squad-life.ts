import { createSeededRng, hashSeed } from "../negotiation-engine/rng";
import type { SquadRole } from "../negotiation-engine";

export type SquadEventKind =
  | "conflict"
  | "mentorship"
  | "burnout"
  | "injury"
  | "homesickness"
  | "transfer_request";

export interface SquadEventChoiceEffects {
  playerMoraleDelta: number;
  secondaryMoraleDelta?: number;
  squadMoraleDelta: number;
  cultureDelta: number;
  synergyDelta: number;
  cashDeltaK: number;
  boardPressureDelta: number;
  clearTransferRequest?: boolean;
  setTransferRequest?: boolean;
  promotePlayerToStarter?: boolean;
  youngOvrBoost?: number;
}

export interface SquadEventChoice {
  id: string;
  label: string;
  description: string;
  tradeoffTag: string;
  effects: SquadEventChoiceEffects;
}

export interface SquadLifeEvent {
  id: string;
  kind: SquadEventKind;
  step: number;
  splitLabel: string;
  playerId: string;
  playerIgn: string;
  secondaryPlayerId?: string;
  secondaryPlayerIgn?: string;
  title: string;
  /** Causa visível e verificável no estado do clube/contrato. */
  cause: string;
  description: string;
  choices: SquadEventChoice[];
  resolvedChoiceId?: string;
  resolvedSummary?: string;
}

/**
 * Ponto de integração explícito com o motor de negociações (`src/lib/lol/negotiation-engine/`):
 * lê promessas já persistidas no jogador (`promisedRole`, `starterGuarantee`, `transferRequested`)
 * sem duplicar nem reimplementar as regras de negociação.
 */
export interface SquadLifePlayerInput {
  id: string;
  ign: string;
  role: string;
  overall: number;
  age?: number;
  country?: string;
  sub?: boolean;
  morale: number;
  wins: number;
  losses: number;
  promisedRole?: SquadRole;
  starterGuarantee?: boolean;
  transferRequested?: boolean;
  isImport: boolean;
}

export interface EvaluateSquadLifeInput {
  step: number;
  splitLabel: string;
  roster: SquadLifePlayerInput[];
  teamCulture: number;
  teamSynergy: number;
  boardPressure: number;
  recentLosses: number;
  existingActiveEvents: SquadLifeEvent[];
  seedKey: string;
  enabled: boolean;
}

export function evaluateSquadLifeEvent(
  input: EvaluateSquadLifeInput,
): SquadLifeEvent | null {
  if (!input.enabled || input.roster.length === 0) return null;
  // Evita spam: no máximo 2 dilemas ativos de vestiário ao mesmo tempo
  if (input.existingActiveEvents.length >= 2) return null;

  const activePlayerIds = new Set(input.existingActiveEvents.map((e) => e.playerId));
  const eligible = input.roster.filter((p) => !activePlayerIds.has(p.id));
  if (eligible.length === 0) return null;

  const rng = createSeededRng(hashSeed(`squad-life:${input.seedKey}:${input.step}`));

  // 1. CAUSA PRIORITÁRIA: Pedido de saída / Promessa contratual quebrada (Integração Negociações)
  const promisedBreach = eligible.find(
    (p) =>
      p.transferRequested ||
      ((p.promisedRole === "crucial" ||
        p.promisedRole === "important" ||
        p.starterGuarantee) &&
        Boolean(p.sub)) ||
      p.morale <= 42,
  );
  if (promisedBreach) {
    const isPromiseCause =
      (promisedBreach.promisedRole === "crucial" ||
        promisedBreach.promisedRole === "important" ||
        promisedBreach.starterGuarantee) &&
      Boolean(promisedBreach.sub);
    const cause = isPromiseCause
      ? `Promessa contratual descumprida: ${promisedBreach.ign} assinou com garantia de papel principal e está no banco.`
      : promisedBreach.transferRequested
        ? `${promisedBreach.ign} já havia formalizado pedido de transferência devido ao desgaste recente.`
        : `Moral crítica de ${promisedBreach.ign} (${promisedBreach.morale}/100) abalou a confiança no projeto.`;

    return {
      id: `sq_tr_${input.step}_${promisedBreach.id}`,
      kind: "transfer_request",
      step: input.step,
      splitLabel: input.splitLabel,
      playerId: promisedBreach.id,
      playerIgn: promisedBreach.ign,
      title: `${promisedBreach.ign} ameaça pedir saída do clube`,
      cause,
      description: `O agente de ${promisedBreach.ign} pediu reunião urgente no vestiário cobrando uma posição clara sobre o futuro do jogador.`,
      choices: [
        {
          id: "honor_and_retain",
          label: "Garantir espaço e bônus de compromisso",
          description:
            "Promove o jogador ao time titular imediatamente e oferece um bônus de retenção de $65k para virar a página.",
          tradeoffTag: "Caixa -$65k · Moral +16 · Retira Pedido de Saída",
          effects: {
            playerMoraleDelta: 16,
            squadMoraleDelta: 2,
            cultureDelta: 3,
            synergyDelta: 1,
            cashDeltaK: -65,
            boardPressureDelta: 0,
            clearTransferRequest: true,
            promotePlayerToStarter: true,
          },
        },
        {
          id: "open_market_exit",
          label: "Aceitar colocá-lo no mercado",
          description:
            "Evita contaminar o vestiário e sinaliza ao mercado que o clube ouvirá propostas justas pelo passe.",
          tradeoffTag: "Cultura +4 · Moral do jogador -6 · Mantém Pedido de Saída",
          effects: {
            playerMoraleDelta: -6,
            squadMoraleDelta: 1,
            cultureDelta: 4,
            synergyDelta: -2,
            cashDeltaK: 0,
            boardPressureDelta: 1,
            setTransferRequest: true,
          },
        },
        {
          id: "firm_contract_stance",
          label: "Exigir cumprimento de contrato sem bônus",
          description:
            "Mantém a autoridade da gestão sem gastar caixa, mas o jogador fica insatisfeito e pode insistir na saída.",
          tradeoffTag: "Sem custo · Moral -10 · Pressão -1",
          effects: {
            playerMoraleDelta: -10,
            squadMoraleDelta: -2,
            cultureDelta: -2,
            synergyDelta: -1,
            cashDeltaK: 0,
            boardPressureDelta: -1,
            setTransferRequest: true,
          },
        },
      ],
    };
  }

  // 2. CAUSA: Saudade de casa (jogador importado com moral/cultura abaixo do ideal)
  const homesick = eligible.find(
    (p) => p.isImport && (p.morale < 70 || input.teamCulture < 64),
  );
  if (homesick && rng.chance(0.45)) {
    return {
      id: `sq_home_${input.step}_${homesick.id}`,
      kind: "homesickness",
      step: input.step,
      splitLabel: input.splitLabel,
      playerId: homesick.id,
      playerIgn: homesick.ign,
      title: `Adaptação difícil: ${homesick.ign} sente saudade de casa`,
      cause: `Jogador importado (${homesick.country ?? "INTL"}) com moral ${homesick.morale}/100 e cultura do clube em ${input.teamCulture}/100.`,
      description: `${homesick.ign} tem ficado isolado após os treinos e relatou dificuldade com idioma e fuso horário.`,
      choices: [
        {
          id: "family_support",
          label: "Custear estrutura de acolhimento e tradutor",
          description: "Investe $55k em suporte cultural e passagens para a família visitá-lo.",
          tradeoffTag: "Caixa -$55k · Moral +15 · Cultura +5",
          effects: {
            playerMoraleDelta: 15,
            squadMoraleDelta: 2,
            cultureDelta: 5,
            synergyDelta: 2,
            cashDeltaK: -55,
            boardPressureDelta: -1,
          },
        },
        {
          id: "buddy_system",
          label: "Montar dupla de integração no elenco",
          description: "Envolve os colegas mais experientes fora dos treinos para acelerar a entrosagem sem gastar caixa.",
          tradeoffTag: "Sem custo · Moral +7 · Sinergia +3",
          effects: {
            playerMoraleDelta: 7,
            squadMoraleDelta: 1,
            cultureDelta: 2,
            synergyDelta: 3,
            cashDeltaK: 0,
            boardPressureDelta: 0,
          },
        },
      ],
    };
  }

  // 3. CAUSA: Conflito de vestiário (cultura baixa ou derrotas seguidas)
  const lowMoralePlayers = eligible
    .filter((p) => !p.sub)
    .sort((a, b) => a.morale - b.morale);
  if (
    lowMoralePlayers.length >= 2 &&
    (input.teamCulture < 56 || input.recentLosses >= 2 || lowMoralePlayers[0].morale < 56) &&
    rng.chance(0.5)
  ) {
    const p1 = lowMoralePlayers[0];
    const p2 = lowMoralePlayers[lowMoralePlayers.length - 1];
    return {
      id: `sq_conf_${input.step}_${p1.id}`,
      kind: "conflict",
      step: input.step,
      splitLabel: input.splitLabel,
      playerId: p1.id,
      playerIgn: p1.ign,
      secondaryPlayerId: p2.id,
      secondaryPlayerIgn: p2.ign,
      title: `Atrito nos treinos entre ${p1.ign} e ${p2.ign}`,
      cause: `Cultura em ${input.teamCulture}/100 e tensão competitiva (${input.recentLosses} derrota(s) recente(s)) geraram cobranças duras no review.`,
      description: `${p1.ign} e ${p2.ign} discutiram sobre chamadas de objetivo e o clima ficou pesado na gaming house.`,
      choices: [
        {
          id: "mediate_team",
          label: "Conduzir mediação aberta com todo o elenco",
          description: "Pausa os treinos da tarde para alinhar expectativas e reconstruir confiança mútua.",
          tradeoffTag: "Cultura +5 · Sinergia +3 · Pressão +1",
          effects: {
            playerMoraleDelta: 6,
            secondaryMoraleDelta: 6,
            squadMoraleDelta: 3,
            cultureDelta: 5,
            synergyDelta: 3,
            cashDeltaK: 0,
            boardPressureDelta: 1,
          },
        },
        {
          id: "back_star",
          label: "Dar razão ao líder técnico (${p2.ign})".replace("${p2.ign}", p2.ign),
          description: "Reforça hierarquia clara dentro de jogo, mas cria ressentimento no colega.",
          tradeoffTag: `Moral ${p2.ign} +8 · Moral ${p1.ign} -10 · Sinergia -2`,
          effects: {
            playerMoraleDelta: -10,
            secondaryMoraleDelta: 8,
            squadMoraleDelta: -1,
            cultureDelta: -2,
            synergyDelta: -2,
            cashDeltaK: 0,
            boardPressureDelta: -1,
          },
        },
        {
          id: "fine_both",
          label: "Aplicar advertência disciplinar nos dois",
          description: "Mostra que o clube está acima de egos; melhora disciplina mas reduz moral imediata.",
          tradeoffTag: "Cultura +6 · Moral -6 nos dois · Pressão -2",
          effects: {
            playerMoraleDelta: -6,
            secondaryMoraleDelta: -6,
            squadMoraleDelta: -2,
            cultureDelta: 6,
            synergyDelta: 0,
            cashDeltaK: 15,
            boardPressureDelta: -2,
          },
        },
      ],
    };
  }

  // 4. CAUSA: Burnout (desgaste de partidas + pressão alta ou moral baixa)
  const tired = eligible.find(
    (p) => !p.sub && p.wins + p.losses >= 4 && (p.morale < 66 || input.boardPressure >= 55),
  );
  if (tired && rng.chance(0.42)) {
    return {
      id: `sq_burn_${input.step}_${tired.id}`,
      kind: "burnout",
      step: input.step,
      splitLabel: input.splitLabel,
      playerId: tired.id,
      playerIgn: tired.ign,
      title: `Sinais de burnout em ${tired.ign}`,
      cause: `Carga intensa (${tired.wins + tired.losses} jogos no split) somada à pressão do clube (${input.boardPressure}/100).`,
      description: `A comissão alertou que ${tired.ign} tem virado noites na fila solo e apresenta queda de foco nos scrims.`,
      choices: [
        {
          id: "psych_recovery",
          label: "Liberar folga assistida com psicólogo",
          description: "Investe $40k em recuperação mental e reduz carga de scrims por 3 dias.",
          tradeoffTag: "Caixa -$40k · Moral +14 · Cultura +3",
          effects: {
            playerMoraleDelta: 14,
            squadMoraleDelta: 2,
            cultureDelta: 3,
            synergyDelta: 0,
            cashDeltaK: -40,
            boardPressureDelta: 0,
          },
        },
        {
          id: "push_through",
          label: "Manter rotina normal até os playoffs",
          description: "Mantém volume de treino e economiza caixa, mas acelera o desgaste do atleta.",
          tradeoffTag: "Sem custo · Sinergia +2 · Moral -8",
          effects: {
            playerMoraleDelta: -8,
            squadMoraleDelta: -1,
            cultureDelta: -2,
            synergyDelta: 2,
            cashDeltaK: 0,
            boardPressureDelta: -1,
          },
        },
      ],
    };
  }

  // 5. CAUSA: Lesão leve por esforço repetitivo (pulso/ergonomia)
  const heavyUse = eligible.find((p) => !p.sub && p.wins + p.losses >= 4);
  if (heavyUse && rng.chance(0.22)) {
    return {
      id: `sq_inj_${input.step}_${heavyUse.id}`,
      kind: "injury",
      step: input.step,
      splitLabel: input.splitLabel,
      playerId: heavyUse.id,
      playerIgn: heavyUse.ign,
      title: `Desconforto no pulso preocupa ${heavyUse.ign}`,
      cause: `Alta carga competitiva (${heavyUse.wins + heavyUse.losses} séries acumuladas no ${input.splitLabel}).`,
      description: `${heavyUse.ign} sentiu fisgada no punho durante o bloco de treinos e precisa de protocolo médico.`,
      choices: [
        {
          id: "specialist_physio",
          label: "Contratar fisioterapia esportiva intensiva",
          description: "Gasta $50k em tratamento especializado para zerar o risco de agravamento.",
          tradeoffTag: "Caixa -$50k · Moral +8 · Cultura +3",
          effects: {
            playerMoraleDelta: 8,
            squadMoraleDelta: 2,
            cultureDelta: 3,
            synergyDelta: 1,
            cashDeltaK: -50,
            boardPressureDelta: 0,
          },
        },
        {
          id: "conservative_care",
          label: "Protocolo caseiro e redução leve de horas",
          description: "Evita custo imediato, mas o jogador segue desconfortável e com confiança menor.",
          tradeoffTag: "Sem custo · Moral -5 · Sinergia -1",
          effects: {
            playerMoraleDelta: -5,
            squadMoraleDelta: -1,
            cultureDelta: -1,
            synergyDelta: -1,
            cashDeltaK: 0,
            boardPressureDelta: 0,
          },
        },
      ],
    };
  }

  // 6. CAUSA POSITIVA: Mentoria entre veterano (>=25) e jovem (<=20)
  const veteran = eligible
    .filter((p) => (p.age ?? 22) >= 25 && p.overall >= 74)
    .sort((a, b) => b.overall - a.overall)[0];
  const rookie = eligible
    .filter((p) => p.id !== veteran?.id && (p.age ?? 22) <= 20)
    .sort((a, b) => b.overall - a.overall)[0];

  if (veteran && rookie && rng.chance(0.5)) {
    return {
      id: `sq_ment_${input.step}_${rookie.id}`,
      kind: "mentorship",
      step: input.step,
      splitLabel: input.splitLabel,
      playerId: rookie.id,
      playerIgn: rookie.ign,
      secondaryPlayerId: veteran.id,
      secondaryPlayerIgn: veteran.ign,
      title: `Oportunidade de mentoria: ${veteran.ign} × ${rookie.ign}`,
      cause: `Convivência entre o veterano ${veteran.ign} (${veteran.age} anos, OVR ${veteran.overall}) e o jovem ${rookie.ign} (${rookie.age} anos).`,
      description: `${veteran.ign} se ofereceu para acompanhar a evolução de ${rookie.ign} em leitura de mapa e postura sob pressão.`,
      choices: [
        {
          id: "formal_mentorship",
          label: "Financiar programa estruturado de mentoria",
          description: "Investe $35k em sessões de VOD dedicadas para acelerar o salto técnico do jovem.",
          tradeoffTag: `Caixa -$35k · ${rookie.ign} +2 OVR · Cultura +4`,
          effects: {
            playerMoraleDelta: 10,
            secondaryMoraleDelta: 6,
            squadMoraleDelta: 2,
            cultureDelta: 4,
            synergyDelta: 3,
            cashDeltaK: -35,
            boardPressureDelta: -1,
            youngOvrBoost: 2,
          },
        },
        {
          id: "organic_mentorship",
          label: "Deixar fluir naturalmente nos scrims",
          description: "Sem custo financeiro; ganho técnico menor, mas ótimo impacto de sinergia.",
          tradeoffTag: `Sem custo · ${rookie.ign} +1 OVR · Sinergia +2`,
          effects: {
            playerMoraleDelta: 5,
            secondaryMoraleDelta: 3,
            squadMoraleDelta: 1,
            cultureDelta: 2,
            synergyDelta: 2,
            cashDeltaK: 0,
            boardPressureDelta: 0,
            youngOvrBoost: 1,
          },
        },
      ],
    };
  }

  return null;
}
