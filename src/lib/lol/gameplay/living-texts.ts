import { createSeededRng, hashSeed } from "../negotiation-engine/rng";

export type NarrativeContext =
  | "match_win"
  | "match_loss"
  | "split_kickoff"
  | "social_feed";

export type NarrativeMood = "hot" | "calm" | "crisis" | "underdog" | "dominant";

export const DEFAULT_NO_REPEAT_WINDOW = 18;

export interface NarrativeTemplate {
  id: string;
  context: NarrativeContext;
  moods: NarrativeMood[];
  headline: (v: NarrativeVars) => string;
  detail: (v: NarrativeVars) => string;
}

export interface NarrativeVars {
  team: string;
  teamTag: string;
  opponent: string;
  opponentTag: string;
  score: string;
  round: number;
  splitLabel: string;
  mvp?: string;
  rank?: number;
  streak?: number;
}

export interface LivingTextResult {
  templateId: string;
  headline: string;
  detail: string;
  nextRecentIds: string[];
}

const MATCH_WIN_TEMPLATES: NarrativeTemplate[] = [
  {
    id: "win_01",
    context: "match_win",
    moods: ["dominant", "hot"],
    headline: (v) => `R${v.round}: ${v.teamTag} impõe ritmo sufocante e derruba ${v.opponentTag} (${v.score})`,
    detail: (v) => `${v.mvp ?? "O coletivo"} comandou o mapa do início ao fim sem dar respiro à ${v.opponent}.`,
  },
  {
    id: "win_02",
    context: "match_win",
    moods: ["calm", "dominant"],
    headline: (v) => `R${v.round}: Controle cirúrgico de objetivos garante vitória da ${v.team} sobre ${v.opponentTag}`,
    detail: (v) => `Macro limpo, visão impecável no rio e atuação segura de ${v.mvp ?? "toda a line-up"} (${v.score}).`,
  },
  {
    id: "win_03",
    context: "match_win",
    moods: ["underdog", "crisis"],
    headline: (v) => `R${v.round}: Reação de respeito! ${v.teamTag} cala críticos diante da ${v.opponent} (${v.score})`,
    detail: (v) => `Sob pressão da tabela, ${v.mvp ?? "o elenco"} chamou a responsabilidade na luta do Barão.`,
  },
  {
    id: "win_04",
    context: "match_win",
    moods: ["hot", "dominant"],
    headline: (v) => `R${v.round}: ${v.teamTag} passa por cima da ${v.opponentTag} em aula de teamfight (${v.score})`,
    detail: (v) => `Engages sincronizados e foco absoluto no alvo principal deram o ponto à ${v.team}.`,
  },
  {
    id: "win_05",
    context: "match_win",
    moods: ["calm", "underdog"],
    headline: (v) => `R${v.round}: Paciência premiada — ${v.team} vira no late game contra ${v.opponentTag} (${v.score})`,
    detail: (v) => `Mesmo atrás em ouro no começo, ${v.mvp ?? "o carry"} escalou e decidiu no Dragão Ancião.`,
  },
  {
    id: "win_06",
    context: "match_win",
    moods: ["hot", "calm"],
    headline: (v) => `R${v.round}: Draft inspirado desmonta plano da ${v.opponent} e dá ponto à ${v.teamTag} (${v.score})`,
    detail: (v) => `A leitura da comissão técnica travou a rota principal adversária desde os primeiros minutos.`,
  },
  {
    id: "win_07",
    context: "match_win",
    moods: ["dominant"],
    headline: (v) => `R${v.round}: Atropelo na Rodada ${v.round}: ${v.teamTag} fecha rápido contra ${v.opponentTag} (${v.score})`,
    detail: (v) => `Diferença técnica evidente em todas as rotas; ${v.mvp ?? "o MVP"} saiu aplaudido.`,
  },
  {
    id: "win_08",
    context: "match_win",
    moods: ["crisis", "underdog"],
    headline: (v) => `R${v.round}: Alívio no vestiário! ${v.team} vence batalha tensa frente à ${v.opponentTag} (${v.score})`,
    detail: (v) => `Vitória suada para tirar o peso das costas e recuperar a confiança da torcida.`,
  },
  {
    id: "win_09",
    context: "match_win",
    moods: ["hot", "calm"],
    headline: (v) => `R${v.round}: ${v.mvp ?? v.teamTag} brilha e conduz ${v.team} ao triunfo sobre ${v.opponentTag} (${v.score})`,
    detail: (v) => `Sequência de jogadas individuais colocou o público de pé e consolidou o momento do clube.`,
  },
  {
    id: "win_10",
    context: "match_win",
    moods: ["calm", "dominant"],
    headline: (v) => `R${v.round}: Sem sustos: ${v.teamTag} administra vantagem e supera ${v.opponent} (${v.score})`,
    detail: (v) => `Zero erros não forçados nas transições de mapa; vitória com cara de time pronto para playoffs.`,
  },
  {
    id: "win_11",
    context: "match_win",
    moods: ["underdog", "hot"],
    headline: (v) => `R${v.round}: Luta cinematográfica no covil do Barão sela vitória da ${v.teamTag} (${v.score})`,
    detail: (v) => `Chamada corajosa no meio do jogo surpreendeu a ${v.opponent} e virou o placar.`,
  },
  {
    id: "win_12",
    context: "match_win",
    moods: ["dominant", "hot"],
    headline: (v) => `R${v.round}: ${v.team} mostra força de favorita e derruba ${v.opponentTag} (${v.score})`,
    detail: (v) => `Com controle de visão sufocante, a ${v.opponentTag} mal conseguiu contestar o terceiro dragão.`,
  },
  {
    id: "win_13",
    context: "match_win",
    moods: ["calm"],
    headline: (v) => `R${v.round}: Disciplina tática fala mais alto e ${v.teamTag} bate ${v.opponentTag} (${v.score})`,
    detail: (v) => `Pressão coordenada nas rotas laterais abriu o inibidor sem precisar arriscar 50/50.`,
  },
  {
    id: "win_14",
    context: "match_win",
    moods: ["crisis", "calm"],
    headline: (v) => `R${v.round}: Resposta em campo — ${v.teamTag} reencontra o caminho das vitórias vs ${v.opponentTag}`,
    detail: (v) => `Depois de semana turbulenta, ${v.mvp ?? "o elenco"} entregou frieza e fechou em ${v.score}.`,
  },
  {
    id: "win_15",
    context: "match_win",
    moods: ["hot", "underdog"],
    headline: (v) => `R${v.round}: Ritmo alucinante! ${v.team} acelera early game e atropela ${v.opponentTag} (${v.score})`,
    detail: (v) => `Abates cedo na selva quebraram o tempo de resposta da ${v.opponent}.`,
  },
  {
    id: "win_16",
    context: "match_win",
    moods: ["calm", "dominant"],
    headline: (v) => `R${v.round}: Aula de controle de ondas: ${v.teamTag} asfixia ${v.opponentTag} (${v.score})`,
    detail: (v) => `Vantagem constante de farm virou bola de neve irreversível nas mãos de ${v.mvp ?? "seus titulares"}.`,
  },
  {
    id: "win_17",
    context: "match_win",
    moods: ["underdog"],
    headline: (v) => `R${v.round}: Zebra na arena! ${v.teamTag} desarma a ${v.opponent} em série eletrizante (${v.score})`,
    detail: (v) => `Ninguém esperava tamanha agressividade — ${v.mvp ?? "o destaque"} roubou a cena.`,
  },
  {
    id: "win_18",
    context: "match_win",
    moods: ["hot", "dominant"],
    headline: (v) => `R${v.round}: Embalada, ${v.team} soma mais um ponto contra ${v.opponentTag} (${v.score})`,
    detail: (v) => `Entrosamento em alta faz cada rotação parecer ensaiada no detalhe.`,
  },
  {
    id: "win_19",
    context: "match_win",
    moods: ["calm", "crisis"],
    headline: (v) => `R${v.round}: Frieza nos minutos finais dá vitória crucial à ${v.teamTag} (${v.score})`,
    detail: (v) => `Quando a partida parecia escapar, uma iniciação limpa no mid encerrou o confronto contra ${v.opponentTag}.`,
  },
  {
    id: "win_20",
    context: "match_win",
    moods: ["dominant", "calm"],
    headline: (v) => `R${v.round}: ${v.teamTag} sobra em execução e despacho seguro sobre ${v.opponent} (${v.score})`,
    detail: (v) => `Torcida em festa celebrando mais uma atuação sólida no ${v.splitLabel}.`,
  },
  {
    id: "win_21",
    context: "match_win",
    moods: ["hot", "underdog"],
    headline: (v) => `R${v.round}: Pickoff decisivo! ${v.teamTag} pune vacilo da ${v.opponentTag} e leva o ponto (${v.score})`,
    detail: (v) => `Armadilha perfeita na selva inimiga abriu caminho livre até o Nexus.`,
  },
  {
    id: "win_22",
    context: "match_win",
    moods: ["calm", "hot"],
    headline: (v) => `R${v.round}: Sinergia em dia: ${v.team} vence duelo estudado diante da ${v.opponentTag} (${v.score})`,
    detail: (v) => `${v.mvp ?? "O time"} ditou as trocas no mapa e deixou a ${v.opponent} sem resposta.`,
  },
  {
    id: "win_23",
    context: "match_win",
    moods: ["crisis", "underdog"],
    headline: (v) => `R${v.round}: Ponto de ouro! ${v.teamTag} segura pressão e vence ${v.opponent} (${v.score})`,
    detail: (v) => `Resultado fundamental para acalmar os bastidores e ganhar fôlego na tabela.`,
  },
  {
    id: "win_24",
    context: "match_win",
    moods: ["dominant", "hot"],
    headline: (v) => `R${v.round}: Show de mecânica garante triunfo incontestável da ${v.teamTag} vs ${v.opponentTag} (${v.score})`,
    detail: (v) => `Trocas 1v1 e 2v2 vencidas desde o nível 3 deixaram a ${v.opponentTag} sem espaço para jogar.`,
  },
];

const MATCH_LOSS_TEMPLATES: NarrativeTemplate[] = [
  {
    id: "loss_01",
    context: "match_loss",
    moods: ["crisis", "calm"],
    headline: (v) => `R${v.round}: ${v.teamTag} tropeça diante da ${v.opponentTag} e liga alerta (${v.score})`,
    detail: (v) => `Faltou resposta nas transições do mid game; ${v.opponent} aproveitou cada espaço concedido.`,
  },
  {
    id: "loss_02",
    context: "match_loss",
    moods: ["dominant", "hot"],
    headline: (v) => `R${v.round}: Balde de água fria! ${v.opponentTag} surpreende a favorita ${v.team} (${v.score})`,
    detail: (v) => `A ${v.teamTag} sofreu com o ritmo inicial rival e não conseguiu reverter a desvantagem.`,
  },
  {
    id: "loss_03",
    context: "match_loss",
    moods: ["crisis", "underdog"],
    headline: (v) => `R${v.round}: Pressão aumenta após derrota da ${v.teamTag} para a ${v.opponent} (${v.score})`,
    detail: (v) => `Torcida cobra postura mais firme depois de um jogo marcado por erros de posicionamento.`,
  },
  {
    id: "loss_04",
    context: "match_loss",
    moods: ["calm", "underdog"],
    headline: (v) => `R${v.round}: ${v.opponentTag} domina objetivos e supera a ${v.team} (${v.score})`,
    detail: (v) => `Sem controle de visão no rio, a ${v.teamTag} ficou encurralada até perder o Barão.`,
  },
  {
    id: "loss_05",
    context: "match_loss",
    moods: ["crisis"],
    headline: (v) => `R${v.round}: Clima pesa no vestiário com novo revés da ${v.teamTag} vs ${v.opponentTag} (${v.score})`,
    detail: (v) => `Sequência negativa cobra preço na confiança e amplia os questionamentos da diretoria.`,
  },
  {
    id: "loss_06",
    context: "match_loss",
    moods: ["calm", "hot"],
    headline: (v) => `R${v.round}: Detalhe decide no fim e ${v.team} cai para a ${v.opponentTag} (${v.score})`,
    detail: (v) => `Partida parelha até os 30 minutos, mas um pickoff fora de hora selou o placar.`,
  },
  {
    id: "loss_07",
    context: "match_loss",
    moods: ["underdog", "calm"],
    headline: (v) => `R${v.round}: Draft da ${v.opponent} encaixa melhor e neutraliza a ${v.teamTag} (${v.score})`,
    detail: (v) => `A composição inimiga anulou as janelas de luta planejadas pela comissão técnica.`,
  },
  {
    id: "loss_08",
    context: "match_loss",
    moods: ["crisis", "dominant"],
    headline: (v) => `R${v.round}: Apagão no mid game custa caro à ${v.teamTag} contra ${v.opponentTag} (${v.score})`,
    detail: (v) => `Depois de largar bem, decisões precipitadas devolveram o mapa inteiro à ${v.opponent}.`,
  },
  {
    id: "loss_09",
    context: "match_loss",
    moods: ["calm"],
    headline: (v) => `R${v.round}: ${v.team} peca na execução e sai zerada contra ${v.opponentTag} (${v.score})`,
    detail: (v) => `Faltou sincronia nas lutas de dragão para traduzir o plano de treino no palco.`,
  },
  {
    id: "loss_10",
    context: "match_loss",
    moods: ["underdog", "crisis"],
    headline: (v) => `R${v.round}: Diferença de ritmo pesa e ${v.opponentTag} bate a ${v.teamTag} (${v.score})`,
    detail: (v) => `Os adversários ditaram as rotações desde cedo e impediram qualquer tentativa de reação.`,
  },
  {
    id: "loss_11",
    context: "match_loss",
    moods: ["hot", "dominant"],
    headline: (v) => `R${v.round}: Série invicta freada: ${v.opponent} derruba a ${v.teamTag} (${v.score})`,
    detail: (v) => `Derrota que serve de alerta para não baixar a guarda antes dos confrontos diretos.`,
  },
  {
    id: "loss_12",
    context: "match_loss",
    moods: ["crisis", "calm"],
    headline: (v) => `R${v.round}: Virada dolorida! ${v.teamTag} deixa vantagem escapar para ${v.opponentTag} (${v.score})`,
    detail: (v) => `Um Barão contestado no limite virou a economia da partida e esfriou a torcida.`,
  },
  {
    id: "loss_13",
    context: "match_loss",
    moods: ["calm", "underdog"],
    headline: (v) => `R${v.round}: ${v.teamTag} luta até o fim, mas ${v.opponent} fecha o cerco (${v.score})`,
    detail: (v) => `Mesmo defendendo dois inibidores, o controle do Dragão Ancião definiu o resultado.`,
  },
  {
    id: "loss_14",
    context: "match_loss",
    moods: ["crisis"],
    headline: (v) => `R${v.round}: Cobrança na arquibancada após queda da ${v.team} para ${v.opponentTag} (${v.score})`,
    detail: (v) => `O time precisa de ajustes urgentes antes que a vaga nos playoffs fique distante.`,
  },
  {
    id: "loss_15",
    context: "match_loss",
    moods: ["calm", "hot"],
    headline: (v) => `R${v.round}: Noite pouco inspirada faz ${v.teamTag} perder ponto para ${v.opponentTag} (${v.score})`,
    detail: (v) => `A equipe esteve abaixo da média em farm e prioridade de rota durante toda a série.`,
  },
  {
    id: "loss_16",
    context: "match_loss",
    moods: ["underdog"],
    headline: (v) => `R${v.round}: Peso do elenco rival aparece e ${v.opponent} supera ${v.teamTag} (${v.score})`,
    detail: (v) => `Apesar de lampejos no early game, a experiência adversária decidiu nas lutas 5v5.`,
  },
  {
    id: "loss_17",
    context: "match_loss",
    moods: ["crisis", "calm"],
    headline: (v) => `R${v.round}: Chamada arriscada no Barão dá errado e ${v.teamTag} cai vs ${v.opponentTag} (${v.score})`,
    detail: (v) => `O contragolpe da ${v.opponent} puniu a pressa e decretou o fim do mapa.`,
  },
  {
    id: "loss_18",
    context: "match_loss",
    moods: ["calm", "dominant"],
    headline: (v) => `R${v.round}: Excesso de confiança custa ponto à ${v.team} frente à ${v.opponentTag} (${v.score})`,
    detail: (v) => `Lutas forçadas sem visão abriram caminho para a reação da ${v.opponentTag}.`,
  },
  {
    id: "loss_19",
    context: "match_loss",
    moods: ["crisis", "underdog"],
    headline: (v) => `R${v.round}: Rota lateral sofre e ${v.teamTag} não resiste à pressão da ${v.opponentTag} (${v.score})`,
    detail: (v) => `O splitpush adversário dividiu a defesa e deixou o Nexus exposto.`,
  },
  {
    id: "loss_20",
    context: "match_loss",
    moods: ["calm"],
    headline: (v) => `R${v.round}: Tropeço fora do script para a ${v.team} diante da ${v.opponent} (${v.score})`,
    detail: (v) => `Comissão técnica já mapeia correções para evitar o mesmo roteiro na próxima rodada.`,
  },
  {
    id: "loss_21",
    context: "match_loss",
    moods: ["crisis"],
    headline: (v) => `R${v.round}: Sinal vermelho: ${v.teamTag} volta a perder, agora contra ${v.opponentTag} (${v.score})`,
    detail: (v) => `Diretoria acompanha de perto o desempenho enquanto o time tenta estancar a queda.`,
  },
  {
    id: "loss_22",
    context: "match_loss",
    moods: ["hot", "calm"],
    headline: (v) => `R${v.round}: ${v.opponentTag} lê o plano da ${v.teamTag} e sai com a vitória (${v.score})`,
    detail: (v) => `Ganks antecipados no início travaram a principal condição de vitória da equipe.`,
  },
  {
    id: "loss_23",
    context: "match_loss",
    moods: ["underdog", "calm"],
    headline: (v) => `R${v.round}: Faltou fôlego no final — ${v.team} superada pela ${v.opponentTag} (${v.score})`,
    detail: (v) => `O desgaste da série pesou nos últimos minutos e a ${v.opponentTag} fechou sem erro.`,
  },
  {
    id: "loss_24",
    context: "match_loss",
    moods: ["crisis", "dominant"],
    headline: (v) => `R${v.round}: Derrota dura contra ${v.opponentTag} expõe brechas na ${v.team} (${v.score})`,
    detail: (v) => `Semana de revisão intensa pela frente para recuperar a consistência no ${v.splitLabel}.`,
  },
];

const SPLIT_KICKOFF_TEMPLATES: NarrativeTemplate[] = [
  {
    id: "kick_01",
    context: "split_kickoff",
    moods: ["calm", "hot", "dominant", "underdog", "crisis"],
    headline: (v) => `${v.splitLabel} oficialmente aberto — novos patrocinadores e metas na mesa da ${v.team}`,
    detail: (v) => `A temporada vira a página com janela movimentada, orçamento renovado e holofotes sobre ${v.teamTag}.`,
  },
  {
    id: "kick_02",
    context: "split_kickoff",
    moods: ["hot", "dominant"],
    headline: (v) => `Largada do ${v.splitLabel}: ${v.team} entra sob expectativa máxima da liga`,
    detail: (v) => `Marcas disputam espaço na camisa enquanto os rivais montam projetos para frear ${v.teamTag}.`,
  },
  {
    id: "kick_03",
    context: "split_kickoff",
    moods: ["crisis", "underdog"],
    headline: (v) => `Recomeço no ${v.splitLabel}: ${v.teamTag} tem nova chance de provar seu projeto`,
    detail: (v) => `Diretoria renovou as metas e o patrocinador master será peça-chave para financiar o elenco.`,
  },
  {
    id: "kick_04",
    context: "split_kickoff",
    moods: ["calm", "underdog"],
    headline: (v) => `Cortinas abertas para o ${v.splitLabel} — defina o patrocínio e a rota da ${v.team}`,
    detail: (v) => `Os adversários já se reforçaram na offseason; cada decisão financeira agora pesa o dobro.`,
  },
  {
    id: "kick_05",
    context: "split_kickoff",
    moods: ["dominant", "calm"],
    headline: (v) => `Novo ciclo no ${v.splitLabel}: vestiário da ${v.teamTag} pronto para a maratona`,
    detail: (v) => `Escolha o contrato comercial mais inteligente entre segurança de caixa e bônus de título.`,
  },
  {
    id: "kick_06",
    context: "split_kickoff",
    moods: ["hot", "crisis"],
    headline: (v) => `Aposte alto ou proteja o caixa: ${v.splitLabel} começa quente para a ${v.team}`,
    detail: (v) => `Com o mercado global agitado, o planejamento das primeiras rodadas define o ritmo do split.`,
  },
];

const SOCIAL_FEED_TEMPLATES: NarrativeTemplate[] = [
  {
    id: "soc_01",
    context: "social_feed",
    moods: ["hot", "dominant"],
    headline: (v) => `[Rift Wire] ${v.teamTag} assusta rivais após ${v.score} sobre ${v.opponentTag}`,
    detail: (v) => `"Se continuarem nesse nível no ${v.splitLabel}, ninguém segura nos playoffs."`,
  },
  {
    id: "soc_02",
    context: "social_feed",
    moods: ["crisis", "underdog"],
    headline: (v) => `[Voz da Torcida] Cobrança sobe nas redes depois de ${v.teamTag} vs ${v.opponentTag}`,
    detail: (v) => `"A diretoria precisa reagir agora — não dá para desperdiçar mais um split!"`,
  },
  {
    id: "soc_03",
    context: "social_feed",
    moods: ["calm", "hot"],
    headline: (v) => `[Analistas BR] Leitura de draft vira assunto após confronto ${v.teamTag} × ${v.opponentTag}`,
    detail: (v) => `"O ajuste no meio do jogo mudou completamente a curva de ouro da série."`,
  },
  {
    id: "soc_04",
    context: "social_feed",
    moods: ["underdog", "hot"],
    headline: (v) => `[Esports Memes] O clip do Barão entre ${v.teamTag} e ${v.opponentTag} já bateu recorde`,
    detail: (v) => `"${v.mvp ?? "O MVP"} simplesmente desconectou a equipe adversária da partida."`,
  },
  {
    id: "soc_05",
    context: "social_feed",
    moods: ["dominant", "calm"],
    headline: (v) => `[Power Ranking] ${v.team} ganha destaque na atualização semanal do ${v.splitLabel}`,
    detail: (v) => `"Consistência em séries disputadas coloca o clube no radar internacional."`,
  },
  {
    id: "soc_06",
    context: "social_feed",
    moods: ["crisis"],
    headline: (v) => `[Bastidores LoL] Rumores de cobrança interna rondam a ${v.team} na Rodada ${v.round}`,
    detail: (v) => `"Fontes apontam reunião de emergência se o aproveitamento não subir nas próximas semanas."`,
  },
];

const ALL_TEMPLATES: NarrativeTemplate[] = [
  ...MATCH_WIN_TEMPLATES,
  ...MATCH_LOSS_TEMPLATES,
  ...SPLIT_KICKOFF_TEMPLATES,
  ...SOCIAL_FEED_TEMPLATES,
];

export function pickLivingText(params: {
  context: NarrativeContext;
  mood: NarrativeMood;
  recentIds: string[];
  noRepeatWindow?: number;
  vars: NarrativeVars;
  seedKey: string;
}): LivingTextResult {
  const windowSize = params.noRepeatWindow ?? DEFAULT_NO_REPEAT_WINDOW;
  const blocked = new Set(params.recentIds.slice(0, windowSize));
  const contextPool = ALL_TEMPLATES.filter((t) => t.context === params.context);

  // 1. Prefer templates NOT in recent window AND matching mood
  let candidates = contextPool.filter(
    (t) => !blocked.has(t.id) && t.moods.includes(params.mood),
  );
  // 2. Otherwise any template in context NOT in recent window
  if (candidates.length === 0) {
    candidates = contextPool.filter((t) => !blocked.has(t.id));
  }
  // 3. Last resort (only if pool smaller than window): least recently used
  if (candidates.length === 0) {
    candidates = contextPool.slice().sort((a, b) => {
      const ia = params.recentIds.indexOf(a.id);
      const ib = params.recentIds.indexOf(b.id);
      return ib - ia;
    });
    candidates = candidates.slice(0, Math.max(1, Math.min(3, candidates.length)));
  }

  const rng = createSeededRng(hashSeed(`living:${params.seedKey}`));
  const picked = candidates[rng.int(0, candidates.length - 1)];
  const nextRecentIds = [
    picked.id,
    ...params.recentIds.filter((id) => id !== picked.id),
  ].slice(0, Math.max(48, windowSize * 2));

  return {
    templateId: picked.id,
    headline: picked.headline(params.vars),
    detail: picked.detail(params.vars),
    nextRecentIds,
  };
}

// ---------------------------------------------------------------------------
// Arcos Narrativos Multi-Split (Histórias em Andamento)
// ---------------------------------------------------------------------------

export type StorylineArcKind =
  | "rivalry_boil"
  | "veteran_farewell"
  | "wonderkid_rise"
  | "redemption_arc";

export interface OngoingStoryline {
  id: string;
  kind: StorylineArcKind;
  title: string;
  subjectName: string;
  secondaryName?: string;
  chapter: number; // 1..maxChapters
  maxChapters: number;
  startedSplit: string;
  lastUpdatedSplit: string;
  status: "active" | "resolved";
  summary: string;
  chaptersLog: string[];
}

export interface AdvanceStorylinesInput {
  currentStorylines: OngoingStoryline[];
  splitLabel: string;
  userTeamName: string;
  userRank: number;
  wonLeague: boolean;
  roster: Array<{ ign: string; age?: number; overall: number; sub?: boolean }>;
  rivalryHeatByTeam: Record<string, number>;
  seedKey: string;
}

export function advanceOngoingStorylines(
  input: AdvanceStorylinesInput,
): { storylines: OngoingStoryline[]; headlineUpdates: string[] } {
  const headlineUpdates: string[] = [];
  const nextList: OngoingStoryline[] = [];

  // 1. Avança capítulos dos arcos ativos
  for (const arc of input.currentStorylines) {
    if (arc.status === "resolved") {
      nextList.push(arc);
      continue;
    }

    const nextChapter = arc.chapter + 1;
    const isFinal = nextChapter >= arc.maxChapters;
    let chapterLine = "";

    if (arc.kind === "rivalry_boil") {
      chapterLine = isFinal
        ? `${input.splitLabel}: O clássico contra ${arc.secondaryName ?? "o rival"} atingiu o auge — ${input.wonLeague ? "título selou a supremacia histórica!" : "a conta ainda segue aberta na memória da torcida."}`
        : `${input.splitLabel}: A tensão com ${arc.secondaryName ?? "o rival"} esquentou ainda mais após provocações e confrontos diretos.`;
    } else if (arc.kind === "veteran_farewell") {
      chapterLine = isFinal
        ? `${input.splitLabel}: Capítulo final da turnê de ${arc.subjectName} — ${input.wonLeague ? "despedida lendária com troféu na mão!" : "ovacionado pela entrega e liderança no vestiário."}`
        : `${input.splitLabel}: ${arc.subjectName} segue na última dança, liderando o vestiário em busca de um fechamento memorável.`;
    } else if (arc.kind === "wonderkid_rise") {
      chapterLine = isFinal
        ? `${input.splitLabel}: Consagração! ${arc.subjectName} deixou de ser promessa e virou rosto da franquia ${input.userTeamName}.`
        : `${input.splitLabel}: ${arc.subjectName} ganhou respeito dos rivais e já sofre target-bans todo fim de semana.`;
    } else {
      chapterLine = isFinal
        ? `${input.splitLabel}: ${input.userRank <= 4 ? `Redenção completa da ${input.userTeamName} de volta ao topo (#${input.userRank})!` : `O ciclo de reconstrução da ${input.userTeamName} encerra com lições duras.`}`
        : `${input.splitLabel}: ${input.userTeamName} segue a escalada (#${input.userRank}) tentando deixar para trás a temporada difícil.`;
    }

    headlineUpdates.push(`[Arco: ${arc.title}] ${chapterLine}`);
    nextList.push({
      ...arc,
      chapter: nextChapter,
      lastUpdatedSplit: input.splitLabel,
      status: isFinal ? "resolved" : "active",
      summary: chapterLine,
      chaptersLog: [...arc.chaptersLog, chapterLine].slice(-5),
    });
  }

  // 2. Abre novos arcos se houver menos de 2 ativos
  const activeCount = nextList.filter((a) => a.status === "active").length;
  const hasKindActive = (k: StorylineArcKind) =>
    nextList.some((a) => a.status === "active" && a.kind === k);

  if (activeCount < 2) {
    // Tenta arco de promessa (<= 20 anos)
    const prodigy = input.roster
      .filter((p) => !p.sub && (p.age ?? 22) <= 20)
      .sort((a, b) => b.overall - a.overall)[0];
    if (prodigy && !hasKindActive("wonderkid_rise")) {
      const line = `${input.splitLabel}: ${prodigy.ign} (${prodigy.age ?? 19} anos, OVR ${prodigy.overall}) começa a roubar holofotes na ${input.userTeamName}.`;
      nextList.unshift({
        id: `arc_wk_${Math.abs(hashSeed(`${input.seedKey}:${prodigy.ign}`)) % 99999}`,
        kind: "wonderkid_rise",
        title: `Ascensão de ${prodigy.ign}`,
        subjectName: prodigy.ign,
        chapter: 1,
        maxChapters: 3,
        startedSplit: input.splitLabel,
        lastUpdatedSplit: input.splitLabel,
        status: "active",
        summary: line,
        chaptersLog: [line],
      });
      headlineUpdates.push(`[Novo Arco] ${line}`);
    }
  }

  if (nextList.filter((a) => a.status === "active").length < 2) {
    // Tenta arco de rivalidade quente
    const hottestRival = Object.entries(input.rivalryHeatByTeam)
      .sort((a, b) => b[1] - a[1])
      .find(([, heat]) => heat >= 28);
    if (hottestRival && !hasKindActive("rivalry_boil")) {
      const [rivalTag, heat] = hottestRival;
      const line = `${input.splitLabel}: O clássico ${input.userTeamName} × ${rivalTag} atingiu calor ${heat}/100 e promete capítulos explosivos nos próximos splits.`;
      nextList.unshift({
        id: `arc_riv_${Math.abs(hashSeed(`${input.seedKey}:${rivalTag}`)) % 99999}`,
        kind: "rivalry_boil",
        title: `Clássico em Ebulição: vs ${rivalTag}`,
        subjectName: input.userTeamName,
        secondaryName: rivalTag,
        chapter: 1,
        maxChapters: 3,
        startedSplit: input.splitLabel,
        lastUpdatedSplit: input.splitLabel,
        status: "active",
        summary: line,
        chaptersLog: [line],
      });
      headlineUpdates.push(`[Novo Arco] ${line}`);
    }
  }

  if (nextList.filter((a) => a.status === "active").length < 2) {
    // Tenta arco de despedida de veterano (>= 26 anos)
    const veteran = input.roster
      .filter((p) => !p.sub && (p.age ?? 22) >= 26)
      .sort((a, b) => (b.age ?? 26) - (a.age ?? 26))[0];
    if (veteran && !hasKindActive("veteran_farewell")) {
      const line = `${input.splitLabel}: Aos ${veteran.age} anos, o veterano ${veteran.ign} inicia os capítulos finais de sua carreira buscando um último troféu.`;
      nextList.unshift({
        id: `arc_vet_${Math.abs(hashSeed(`${input.seedKey}:${veteran.ign}`)) % 99999}`,
        kind: "veteran_farewell",
        title: `Última Dança de ${veteran.ign}`,
        subjectName: veteran.ign,
        chapter: 1,
        maxChapters: 3,
        startedSplit: input.splitLabel,
        lastUpdatedSplit: input.splitLabel,
        status: "active",
        summary: line,
        chaptersLog: [line],
      });
      headlineUpdates.push(`[Novo Arco] ${line}`);
    }
  }

  return {
    storylines: nextList.slice(0, 12),
    headlineUpdates,
  };
}
