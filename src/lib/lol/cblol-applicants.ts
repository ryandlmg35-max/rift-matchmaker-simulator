import type { CareerLedger, Championship, Team } from "./types";
import { LOCAL_REGIONS } from "./local-teams";
import { getOfficialLogo } from "./official-logos";
import { getOfficialRegionRanking, normalizeRegion } from "./international";
import { playerOverall } from "./players";

export type ApplicantTier =
  | "megacorp"
  | "mid_company"
  | "other_esports"
  | "small_company"
  | "br_academy";

export interface CblolApplicant {
  key: string;
  name: string;
  tag: string;
  tier: ApplicantTier;
  originLabel: string;
  color: string;
  logo?: string;
  roster?: Team["roster"];
  reason: string;
  pitchSummary: string;
  /** Caixa inicial real em $k (ex.: 120_000 = $120M para megacorp). */
  startingBudgetK: number;
  /** Aporte mensal em $M (ex.: 22 = $264M/ano para megacorp; 8 = $96M/ano base). */
  monthlyRevenueM: number;
  /** Bônus de OVR no Draft de Expansão (megacorps chegam contratando pesado). */
  draftOvrBonus: number;
  startingCulture: number;
}

export interface CblolDominanceProfile {
  eraTier: "normal" | "rising" | "dynasty";
  cblolRank: number | null;
  cblolIntlTitles: number;
  recentCblolTitles: number;
  maxApplicantsPerSplit: number;
  headline: string;
  subheadline: string;
}

export const APPLICANT_TIER_META: Record<
  ApplicantTier,
  { label: string; emoji: string; badgeClass: string }
> = {
  megacorp: {
    label: "Megacorporação",
    emoji: "🏢",
    badgeClass: "border-gold/60 bg-gold/20 text-gold",
  },
  mid_company: {
    label: "Grande Empresa",
    emoji: "💼",
    badgeClass: "border-sky-400/50 bg-sky-500/15 text-sky-300",
  },
  other_esports: {
    label: "Outro Esport / Clube",
    emoji: "🎮",
    badgeClass: "border-purple-400/50 bg-purple-500/15 text-purple-300",
  },
  small_company: {
    label: "Empresa Menor",
    emoji: "🚀",
    badgeClass: "border-amber-400/50 bg-amber-500/15 text-amber-300",
  },
  br_academy: {
    label: "Academy / Liga BR",
    emoji: "🇧🇷",
    badgeClass: "border-emerald-500/45 bg-emerald-500/15 text-emerald-300",
  },
};

interface CatalogEntry {
  name: string;
  tag: string;
  tier: ApplicantTier;
  originLabel: string;
  color: string;
  budgetK: number;
  monthlyRevenueM: number;
  draftOvrBonus: number;
  culture: number;
  reason: string;
  pitchSummary: string;
}

/** Megacorporações globais/nacionais entrando pesado no CBLOL (nunca tiveram time próprio de LoL ou montam divisão bilionária). */
const MEGACORP_CATALOG: CatalogEntry[] = [
  {
    name: "Mercedes-Benz Esports",
    tag: "MBZ",
    tier: "megacorp",
    originLabel: "Megacorporação · Automotivo",
    color: "#00d2be",
    budgetK: 135_000,
    monthlyRevenueM: 25,
    draftOvrBonus: 5,
    culture: 82,
    reason:
      "Com o CBLOL dominando o cenário mundial, a Mercedes-Benz decidiu criar sua própria equipe oficial no Brasil — estrutura padrão Fórmula 1 e orçamento agressivo para brigar pelo título já no 1º split.",
    pitchSummary: "Aporte bilionário · CT padrão F1 · Projeto de título imediato",
  },
  {
    name: "Porsche Motorsport LoL",
    tag: "POR",
    tier: "megacorp",
    originLabel: "Megacorporação · Automotivo",
    color: "#d5001c",
    budgetK: 120_000,
    monthlyRevenueM: 23,
    draftOvrBonus: 4,
    culture: 80,
    reason:
      "Impressionada pela audiência recorde do CBLOL, a Porsche quer estrear no League of Legends com um supertime brasileiro e comissão técnica internacional de engenharia de dados.",
    pitchSummary: "Engenharia de dados · Caixa pesado · Visibilidade global",
  },
  {
    name: "Red Bull Racing BR",
    tag: "RBR",
    tier: "megacorp",
    originLabel: "Megacorporação · Bebidas & Esportes",
    color: "#1e41ff",
    budgetK: 125_000,
    monthlyRevenueM: 24,
    draftOvrBonus: 5,
    culture: 81,
    reason:
      "A Red Bull quer deixar de ser apenas patrocinadora e lançar sua franquia própria no maior campeonato do mundo, trazendo ciência esportiva de elite para o CBLOL.",
    pitchSummary: "Performance lab próprio · Dinheiro forte · Marca mundial",
  },
  {
    name: "Ferrari Scuderia Gaming",
    tag: "FER",
    tier: "megacorp",
    originLabel: "Megacorporação · Luxo & Motor",
    color: "#dc0000",
    budgetK: 130_000,
    monthlyRevenueM: 24,
    draftOvrBonus: 5,
    culture: 80,
    reason:
      "A Scuderia Ferrari escolheu o CBLOL como porta de entrada definitiva no LoL competitivo, disposta a pagar multas milionárias para montar uma line-up galáctica com 3 craques brasileiros.",
    pitchSummary: "Marca lendária · Orçamento top 1 · Ambição de Worlds",
  },
  {
    name: "BMW M Esports",
    tag: "BMW",
    tier: "megacorp",
    originLabel: "Megacorporação · Automotivo",
    color: "#0066b1",
    budgetK: 110_000,
    monthlyRevenueM: 21,
    draftOvrBonus: 4,
    culture: 78,
    reason:
      "A divisão BMW M quer investir pesado no mercado brasileiro após a hegemonia internacional do CBLOL, prometendo centro de treinamento de última geração em São Paulo.",
    pitchSummary: "Divisão M · Estrutura europeia no BR · Investimento pesado",
  },
  {
    name: "Nvidia GeForce Squad",
    tag: "NVD",
    tier: "megacorp",
    originLabel: "Megacorporação · Big Tech",
    color: "#76b900",
    budgetK: 140_000,
    monthlyRevenueM: 26,
    draftOvrBonus: 5,
    culture: 82,
    reason:
      "Gigante global de IA e hardware, a Nvidia quer transformar sua equipe no laboratório competitivo mais avançado do mundo dentro do CBLOL, entrando com o maior caixa da janela.",
    pitchSummary: "Big Tech trilionária · Analytics de IA · Caixa gigantesco",
  },
  {
    name: "Amazon Prime Gaming BR",
    tag: "AMZ",
    tier: "megacorp",
    originLabel: "Megacorporação · Big Tech",
    color: "#00a8e1",
    budgetK: 128_000,
    monthlyRevenueM: 23,
    draftOvrBonus: 4,
    culture: 79,
    reason:
      "A Amazon aposta no CBLOL como principal produto de entretenimento jovem da América Latina e entra com verba pesada para transmissão, marketing e contratações de impacto.",
    pitchSummary: "Ecossistema Twitch/Prime · Verba agressiva · Mídia massiva",
  },
  {
    name: "Samsung Galaxy Brasil",
    tag: "SSG",
    tier: "megacorp",
    originLabel: "Megacorporação · Tecnologia",
    color: "#1428a0",
    budgetK: 115_000,
    monthlyRevenueM: 22,
    draftOvrBonus: 4,
    culture: 79,
    reason:
      "De volta ao LoL competitivo agora pelo Brasil, a Samsung quer reviver a mística da Samsung Galaxy investindo pesado em talentos brasileiros e 2 imports coreanos de ponta.",
    pitchSummary: "Retorno histórico · Intercâmbio KR-BR · Caixa pesado",
  },
  {
    name: "Nubank Purple Force",
    tag: "NUB",
    tier: "megacorp",
    originLabel: "Megacorporação · Fintech BR",
    color: "#820ad1",
    budgetK: 95_000,
    monthlyRevenueM: 20,
    draftOvrBonus: 4,
    culture: 77,
    reason:
      "Maior banco digital da América Latina, o Nubank quer conquistar a geração gamer liderando uma franquia própria no CBLOL com gestão moderna e orçamento de gigante.",
    pitchSummary: "Fintech gigante BR · Marketing massivo · Gestão moderna",
  },
  {
    name: "Itaú Arena Esports",
    tag: "ITU",
    tier: "megacorp",
    originLabel: "Megacorporação · Banco BR",
    color: "#ec7000",
    budgetK: 105_000,
    monthlyRevenueM: 21,
    draftOvrBonus: 4,
    culture: 78,
    reason:
      "O Itaú entra diretamente no CBLOL após a explosão de audiência internacional da liga, garantindo receita estável de longo prazo e contratação de estrelas brasileiras.",
    pitchSummary: "Solidez bancária · Aporte plurianual · Estrutura premium",
  },
  {
    name: "Petrobras Energia Gaming",
    tag: "PBR",
    tier: "megacorp",
    originLabel: "Megacorporação · Energia",
    color: "#008542",
    budgetK: 98_000,
    monthlyRevenueM: 19,
    draftOvrBonus: 3,
    culture: 75,
    reason:
      "Com o CBLOL virando orgulho esportivo nacional no cenário mundial, a Petrobras projeta investir forte em uma equipe 100% estruturada para disputar títulos internacionais.",
    pitchSummary: "Aporte nacional pesado · Foco em atletas BR · Longo prazo",
  },
  {
    name: "Embraer Aero Esports",
    tag: "EMB",
    tier: "megacorp",
    originLabel: "Megacorporação · Aeroespacial",
    color: "#0055a4",
    budgetK: 88_000,
    monthlyRevenueM: 18,
    draftOvrBonus: 3,
    culture: 76,
    reason:
      "Referência brasileira em engenharia de precisão, a Embraer quer levar sua marca ao público global através do CBLOL com um projeto disciplinado e altamente financiado.",
    pitchSummary: "Engenharia BR · Caixa robusto · Projeto de alto nível",
  },
  {
    name: "Mastercard Titans",
    tag: "MST",
    tier: "megacorp",
    originLabel: "Megacorporação · Finanças Global",
    color: "#eb001b",
    budgetK: 112_000,
    monthlyRevenueM: 21,
    draftOvrBonus: 4,
    culture: 78,
    reason:
      "Parceira global histórica do LoL, a Mastercard resolveu investir em uma equipe própria na liga mais quente do planeta para ativar sua marca o ano inteiro.",
    pitchSummary: "Gigante global · Ativações mundiais · Folha de elite",
  },
  {
    name: "XP Black Esports",
    tag: "XPB",
    tier: "megacorp",
    originLabel: "Megacorporação · Investimentos",
    color: "#f5c400",
    budgetK: 90_000,
    monthlyRevenueM: 19,
    draftOvrBonus: 3,
    culture: 76,
    reason:
      "A XP reuniu um fundo de investidores esportivos focado exclusivamente no CBLOL, pronta para entrar comprando talentos prontos e valorizar a franquia na liga.",
    pitchSummary: "Fundo esportivo · Gestão orientada a resultados · Caixa forte",
  },
];

/** Empresas médias / grandes varejistas e marcas nacionais querendo entrar na vitrine do CBLOL. */
const MID_COMPANY_CATALOG: CatalogEntry[] = [
  {
    name: "Mercado Livre Gaming",
    tag: "MLG",
    tier: "mid_company",
    originLabel: "Empresa · E-commerce",
    color: "#ffe600",
    budgetK: 44_000,
    monthlyRevenueM: 14,
    draftOvrBonus: 2,
    culture: 72,
    reason:
      "O Mercado Livre quer transformar o CBLOL em sua principal vitrine na América do Sul, entrando com estrutura profissional e contrato comercial agressivo.",
    pitchSummary: "Líder de e-commerce · Aporte forte · Grande alcance",
  },
  {
    name: "iFood Delivery Squad",
    tag: "IFD",
    tier: "mid_company",
    originLabel: "Empresa · Tech BR",
    color: "#ea1d2c",
    budgetK: 38_000,
    monthlyRevenueM: 13,
    draftOvrBonus: 2,
    culture: 70,
    reason:
      "Presente na casa de todo fã de LoL nos dias de rodada, o iFood quer montar time próprio no CBLOL com forte apelo de comunidade e investimento sólido.",
    pitchSummary: "Conexão direta com fãs · Caixa saudável · Marketing viral",
  },
  {
    name: "Magalu Esports",
    tag: "MGL",
    tier: "mid_company",
    originLabel: "Empresa · Varejo Tech",
    color: "#0086ff",
    budgetK: 35_000,
    monthlyRevenueM: 12,
    draftOvrBonus: 2,
    culture: 69,
    reason:
      "Com a força do ecossistema gamer no grupo, o Magazine Luiza quer consolidar presença própria nas conferências do CBLOL com elenco competitivo desde o início.",
    pitchSummary: "Ecossistema varejo gamer · Receita estável · Projeto sólido",
  },
  {
    name: "Pichau Hardware Team",
    tag: "PCH",
    tier: "mid_company",
    originLabel: "Empresa · Hardware Gamer",
    color: "#e11d48",
    budgetK: 30_000,
    monthlyRevenueM: 11,
    draftOvrBonus: 1,
    culture: 68,
    reason:
      "Marca nativa do público de PC gamer brasileiro, a Pichau quer dar o passo definitivo criando uma equipe própria de LoL para brigar por playoffs.",
    pitchSummary: "DNA 100% PC Gamer · Infraestrutura pronta · Torcida fiel",
  },
  {
    name: "C6 Bank Esports",
    tag: "C6B",
    tier: "mid_company",
    originLabel: "Empresa · Banco Digital",
    color: "#1f2937",
    budgetK: 42_000,
    monthlyRevenueM: 13,
    draftOvrBonus: 2,
    culture: 71,
    reason:
      "O C6 Bank aposta na explosão internacional do CBLOL para posicionar sua marca entre jovens investidores, entrando com caixa robusto para contratações.",
    pitchSummary: "Aporte financeiro estável · Boa estrutura · Meta Playoffs",
  },
  {
    name: "Guaraná Antarctica LoL",
    tag: "GUA",
    tier: "mid_company",
    originLabel: "Empresa · Bebidas BR",
    color: "#16a34a",
    budgetK: 36_000,
    monthlyRevenueM: 12,
    draftOvrBonus: 1,
    culture: 70,
    reason:
      "Símbolo nacional em esportes brasileiros, o Guaraná Antarctica quer ter uma equipe própria representando a identidade brasileira na maior liga de LoL do mundo.",
    pitchSummary: "Identidade 100% BR · Patrocínio forte · Grande apelo popular",
  },
  {
    name: "Stone Tech Gaming",
    tag: "STN",
    tier: "mid_company",
    originLabel: "Empresa · Fintech",
    color: "#00a868",
    budgetK: 32_000,
    monthlyRevenueM: 11,
    draftOvrBonus: 1,
    culture: 68,
    reason:
      "A Stone quer levar sua cultura de alta performance corporativa para o Rift, entrando no CBLOL com planejamento financeiro de 4 splits.",
    pitchSummary: "Gestão disciplinada · Caixa consistente · Foco em base+vet",
  },
  {
    name: "Terabyte Gaming",
    tag: "TBY",
    tier: "mid_company",
    originLabel: "Empresa · Hardware Gamer",
    color: "#f97316",
    budgetK: 26_000,
    monthlyRevenueM: 10,
    draftOvrBonus: 1,
    culture: 67,
    reason:
      "A Terabyte Shop quer enfrentar os gigantes no palco do CBLOL com investimento focado em jovens estrelas mecânicas do servidor brasileiro.",
    pitchSummary: "Marca gamer BR · Scouting agressivo · Custos enxutos",
  },
  {
    name: "PicPay Gaming",
    tag: "PCP",
    tier: "mid_company",
    originLabel: "Empresa · Fintech",
    color: "#21c25e",
    budgetK: 34_000,
    monthlyRevenueM: 12,
    draftOvrBonus: 1,
    culture: 69,
    reason:
      "Com milhões de usuários gamers no app, o PicPay quer lançar uma equipe competitiva no CBLOL com ativação direta para a torcida.",
    pitchSummary: "Base massiva de usuários · Aporte regular · Boa estrutura",
  },
  {
    name: "Centauro Arena",
    tag: "CNT",
    tier: "mid_company",
    originLabel: "Empresa · Varejo Esportivo",
    color: "#dc2626",
    budgetK: 28_000,
    monthlyRevenueM: 11,
    draftOvrBonus: 1,
    culture: 67,
    reason:
      "Maior rede de artigos esportivos do país, a Centauro enxerga o CBLOL no mesmo patamar dos grandes esportes tradicionais e quer disputar a liga.",
    pitchSummary: "Força no esporte BR · Merchandising forte · Longo prazo",
  },
];

/** Orgs de outros esports (CS2, Valorant, R6, Free Fire) e grandes clubes de futebol entrando no CBLOL. */
export const OTHER_ESPORTS_CATALOG: CatalogEntry[] = [
  {
    name: "MIBR",
    tag: "MIBR",
    tier: "other_esports",
    originLabel: "Gigante CS2 / Valorant",
    color: "#0ea5e9",
    budgetK: 38_000,
    monthlyRevenueM: 13,
    draftOvrBonus: 2,
    culture: 74,
    reason:
      "Ícone mundial no Counter-Strike e forte no Valorant, o MIBR quer expandir sua marca lendária para o League of Legends agora que o CBLOL domina o mundo.",
    pitchSummary: "Torcida gigante · Experiência internacional · Marca histórica",
  },
  {
    name: "Imperial Esports",
    tag: "IMP",
    tier: "other_esports",
    originLabel: "Org de CS2 / Esports BR",
    color: "#10b981",
    budgetK: 32_000,
    monthlyRevenueM: 12,
    draftOvrBonus: 2,
    culture: 72,
    reason:
      "A Imperial quer replicar no Rift o sucesso e a paixão construídos no CS2, chegando com patrocinadores fortes e comissão técnica experiente.",
    pitchSummary: "DNA vencedor no CS2 · Torcida apaixonada · Caixa competitivo",
  },
  {
    name: "Black Dragons",
    tag: "BD",
    tier: "other_esports",
    originLabel: "Org de R6 / CrossFire",
    color: "#2563eb",
    budgetK: 24_000,
    monthlyRevenueM: 10,
    draftOvrBonus: 1,
    culture: 70,
    reason:
      "Uma das organizações mais tradicionais do Brasil no Rainbow Six e FPS, a Black Dragons quer finalmente fincar bandeira na elite do LoL brasileiro.",
    pitchSummary: "Tradição nos esports BR · Gestão estável · Base forte",
  },
  {
    name: "Sharks Esports",
    tag: "SHK",
    tier: "other_esports",
    originLabel: "Org de CS2",
    color: "#0284c7",
    budgetK: 22_000,
    monthlyRevenueM: 10,
    draftOvrBonus: 1,
    culture: 68,
    reason:
      "Especialista em revelar talentos no CS2 com estrutura luso-brasileira, a Sharks quer aplicar seu modelo de desenvolvimento de jogadores no CBLOL.",
    pitchSummary: "Fábrica de talentos · Estrutura profissional · Projeto de 4 splits",
  },
  {
    name: "Case Esports",
    tag: "CSE",
    tier: "other_esports",
    originLabel: "Org de CS2 (Casemiro)",
    color: "#eab308",
    budgetK: 36_000,
    monthlyRevenueM: 12,
    draftOvrBonus: 2,
    culture: 71,
    reason:
      "A organização fundada por Casemiro quer entrar pesado no CBLOL aproveitando o boom global da liga, trazendo investimento europeu e forte mídia esportiva.",
    pitchSummary: "Investimento europeu · Peso de mídia · Ambição de playoffs",
  },
  {
    name: "00Nation",
    tag: "00N",
    tier: "other_esports",
    originLabel: "Org de CS2 / Lifestyle",
    color: "#a855f7",
    budgetK: 30_000,
    monthlyRevenueM: 11,
    draftOvrBonus: 1,
    culture: 68,
    reason:
      "Com forte pegada de lifestyle e experiência em palcos mundiais de CS2, a 00Nation quer conquistar o público jovem do CBLOL.",
    pitchSummary: "Marca lifestyle · Investidores globais · Forte marketing",
  },
  {
    name: "Magic Squad",
    tag: "MGS",
    tier: "other_esports",
    originLabel: "Campeã Mundial Free Fire",
    color: "#7c3aed",
    budgetK: 27_000,
    monthlyRevenueM: 11,
    draftOvrBonus: 1,
    culture: 70,
    reason:
      "Campeã mundial no Free Fire, a Magic Squad quer provar sua força no PC entrando no CBLOL com mentalidade agressiva e torcida jovem gigantesca.",
    pitchSummary: "DNA de campeã mundial · Audiência mobile-to-PC · Aporte sólido",
  },
  {
    name: "Ninjas in Pyjamas BR",
    tag: "NIP",
    tier: "other_esports",
    originLabel: "Org Global (R6 / CS2 / LPL)",
    color: "#c8ff00",
    budgetK: 52_000,
    monthlyRevenueM: 15,
    draftOvrBonus: 3,
    culture: 75,
    reason:
      "Já campeã mundial de R6 no Brasil e experiente na LPL, a NIP quer abrir operação dedicada no CBLOL (naturalizada BR com mín. 3 brasileiros) para disputar a maior liga do planeta.",
    pitchSummary: "Gigante multiesports · Know-how de LPL/R6 · Forte caixa",
  },
  {
    name: "FaZe Brasil",
    tag: "FAZE",
    tier: "other_esports",
    originLabel: "Org Global (R6 / CS2)",
    color: "#e11d48",
    budgetK: 56_000,
    monthlyRevenueM: 16,
    draftOvrBonus: 3,
    culture: 75,
    reason:
      "Com enorme sucesso da sua line brasileira no Rainbow Six, a FaZe Clan decidiu investir em uma divisão 100% sediada no CBLOL para capitalizar a era de ouro brasileira.",
    pitchSummary: "Marca global gigante · Base de fãs imensa · Alto orçamento",
  },
  {
    name: "Team Liquid Brasil",
    tag: "TLB",
    tier: "other_esports",
    originLabel: "Org Global (R6 / Valorant BR)",
    color: "#1d4ed8",
    budgetK: 58_000,
    monthlyRevenueM: 16,
    draftOvrBonus: 3,
    culture: 77,
    reason:
      "Com sede consolidada em São Paulo no R6 e Valorant, a Team Liquid quer ampliar sua operação brasileira com um projeto de ponta no CBLOL.",
    pitchSummary: "Alienware Training Facility SP · Infraestrutura de elite",
  },
  {
    name: "Flamengo Esports",
    tag: "FLA",
    tier: "other_esports",
    originLabel: "Clube de Futebol · Org BR",
    color: "#dc2626",
    budgetK: 34_000,
    monthlyRevenueM: 12,
    draftOvrBonus: 2,
    culture: 72,
    reason:
      "Campeão histórico do CBLOL e dono da maior torcida do país, o Flamengo quer retornar à elite em grande estilo agora que a liga lidera o mundo.",
    pitchSummary: "Maior torcida do Brasil · Retorno de campeão · Mídia gigante",
  },
  {
    name: "Corinthians Esports",
    tag: "COR",
    tier: "other_esports",
    originLabel: "Clube de Futebol · Free Fire",
    color: "#f8fafc",
    budgetK: 32_000,
    monthlyRevenueM: 12,
    draftOvrBonus: 1,
    culture: 71,
    reason:
      "Campeão mundial no Free Fire e gigante no futebol, o Corinthians quer estrear pesado no League of Legends aproveitando a fase histórica do CBLOL.",
    pitchSummary: "Fiel torcida · Histórico de títulos nos esports · Forte patrocínio",
  },
  {
    name: "Palmeiras Esports",
    tag: "SEP",
    tier: "other_esports",
    originLabel: "Clube de Futebol",
    color: "#15803d",
    budgetK: 36_000,
    monthlyRevenueM: 13,
    draftOvrBonus: 2,
    culture: 73,
    reason:
      "Com gestão financeira exemplar no futebol, o Palmeiras projeta sua estreia oficial no CBLOL com academia própria e elenco pronto para brigar por playoffs.",
    pitchSummary: "Gestão financeira elite · Grande torcida · Projeto organizado",
  },
  {
    name: "Botafogo Esports",
    tag: "BOT",
    tier: "other_esports",
    originLabel: "Clube de Futebol · SAF",
    color: "#e2e8f0",
    budgetK: 35_000,
    monthlyRevenueM: 12,
    draftOvrBonus: 2,
    culture: 71,
    reason:
      "Impulsionado pelo modelo SAF com investidores internacionais, o Botafogo quer levar sua marca ao topo do CBLOL com contratações agressivas.",
    pitchSummary: "Modelo SAF · Scouting global · Aporte agressivo",
  },
  {
    name: "São Paulo Esports",
    tag: "SPFC",
    tier: "other_esports",
    originLabel: "Clube de Futebol",
    color: "#ef4444",
    budgetK: 28_000,
    monthlyRevenueM: 11,
    draftOvrBonus: 1,
    culture: 69,
    reason:
      "O Tricolor Paulista quer entrar no CBLOL para conectar sua torcida milionária com o maior fenômeno esportivo digital do Brasil.",
    pitchSummary: "Torcida nacional · Estrutura de clube · Foco em jovens",
  },
  {
    name: "Vasco Esports",
    tag: "VAS",
    tier: "other_esports",
    originLabel: "Clube de Futebol",
    color: "#cbd5e1",
    budgetK: 24_000,
    monthlyRevenueM: 10,
    draftOvrBonus: 1,
    culture: 68,
    reason:
      "Com torcida extremamente engajada nas redes, o Vasco quer disputar o CBLOL trazendo rivalidade clássica de futebol para as conferências.",
    pitchSummary: "Torcida engajada · Clássicos de audiência · Projeto competitivo",
  },
  {
    name: "Cruzeiro Esports",
    tag: "CRU",
    tier: "other_esports",
    originLabel: "Clube de Futebol",
    color: "#2563eb",
    budgetK: 25_000,
    monthlyRevenueM: 10,
    draftOvrBonus: 1,
    culture: 68,
    reason:
      "Já experiente no cenário brasileiro de esports, o Cruzeiro volta a mirar o CBLOL com novo aporte da SAF mineira.",
    pitchSummary: "Aporte SAF · Experiência prévia no CBLOL · Boa torcida",
  },
  {
    name: "Santos Esports",
    tag: "SAN",
    tier: "other_esports",
    originLabel: "Clube de Futebol",
    color: "#f1f5f9",
    budgetK: 22_000,
    monthlyRevenueM: 10,
    draftOvrBonus: 1,
    culture: 68,
    reason:
      "Famoso por revelar craques na base, o Santos quer replicar a filosofia dos Meninos da Vila no LoL brasileiro.",
    pitchSummary: "Foco em base jovem · Tradição esportiva · Projeto enxuto",
  },
  {
    name: "ODDIK",
    tag: "ODK",
    tier: "other_esports",
    originLabel: "Org de CS2 / Valorant",
    color: "#f59e0b",
    budgetK: 20_000,
    monthlyRevenueM: 9,
    draftOvrBonus: 1,
    culture: 66,
    reason:
      "Organização brasileira em plena ascensão no CS2, a ODDIK quer estrear no CBLOL apostando em scouting criativo e elenco jovem.",
    pitchSummary: "Org em ascensão · Scouting jovem · Custo-benefício",
  },
  {
    name: "Legacy BR",
    tag: "LGC",
    tier: "other_esports",
    originLabel: "Org de CS2",
    color: "#eab308",
    budgetK: 21_000,
    monthlyRevenueM: 9,
    draftOvrBonus: 1,
    culture: 66,
    reason:
      "Com presença internacional no CS2, a Legacy quer expandir para o CBLOL e aproveitar a visibilidade mundial da liga.",
    pitchSummary: "Experiência internacional · Estrutura moderna · Ambição",
  },
];

/** Empresas menores / startups brasileiras tentando entrar na liga com orçamento mais enxuto. */
const SMALL_COMPANY_CATALOG: CatalogEntry[] = [
  {
    name: "Cacau Show Gaming",
    tag: "CCS",
    tier: "small_company",
    originLabel: "Empresa Menor · Varejo BR",
    color: "#92400e",
    budgetK: 15_500,
    monthlyRevenueM: 9,
    draftOvrBonus: 0,
    culture: 65,
    reason:
      "Querendo rejuvenescimento de marca, a Cacau Show entra com projeto enxuto e divertido, apostando em revelações do servidor brasileiro.",
    pitchSummary: "Marca querida no BR · Orçamento enxuto · Aposta em novatos",
  },
  {
    name: "Açaí Concept Esports",
    tag: "ACA",
    tier: "small_company",
    originLabel: "Empresa Menor · Franquia BR",
    color: "#6b21a8",
    budgetK: 11_500,
    monthlyRevenueM: 8,
    draftOvrBonus: 0,
    culture: 62,
    reason:
      "Rede brasileira em expansão quer surfar o hype histórico do CBLOL com um projeto criativo focado em streamers e jovens promessas.",
    pitchSummary: "Startup em expansão · Projeto leve · Foco em comunidade",
  },
  {
    name: "Buser Road Gaming",
    tag: "BSR",
    tier: "small_company",
    originLabel: "Startup · Mobilidade",
    color: "#ec4899",
    budgetK: 13_000,
    monthlyRevenueM: 8,
    draftOvrBonus: 0,
    culture: 63,
    reason:
      "Startup brasileira quer desafiar os gigantes das conferências com gestão enxuta baseada em dados e jovens baratos da fila solo.",
    pitchSummary: "Startup data-driven · Folha enxuta · Perfil azarão",
  },
  {
    name: "QuintoAndar Squad",
    tag: "QTA",
    tier: "small_company",
    originLabel: "Startup · Tech BR",
    color: "#3b82f6",
    budgetK: 16_000,
    monthlyRevenueM: 9,
    draftOvrBonus: 0,
    culture: 65,
    reason:
      "Startup de tecnologia quer entrar no CBLOL oferecendo estrutura de gaming house diferenciada em São Paulo para talentos emergentes.",
    pitchSummary: "Gaming house top · Startup tech · Crescimento gradual",
  },
  {
    name: "Madero Burger Esports",
    tag: "MDR",
    tier: "small_company",
    originLabel: "Empresa Menor · Gastronomia",
    color: "#b91c1c",
    budgetK: 14_500,
    monthlyRevenueM: 8,
    draftOvrBonus: 0,
    culture: 64,
    reason:
      "Rede nacional quer marcar presença nas transmissões do CBLOL montando um time competitivo de custo controlado.",
    pitchSummary: "Receita própria de varejo · Projeto pé no chão",
  },
  {
    name: "Café Pilão Gaming",
    tag: "CPG",
    tier: "small_company",
    originLabel: "Empresa Menor · Consumo",
    color: "#78350f",
    budgetK: 12_500,
    monthlyRevenueM: 8,
    draftOvrBonus: 0,
    culture: 63,
    reason:
      "Presente nas madrugadas de soloQ dos jogadores brasileiros, a marca decidiu patrocinar sua própria equipe para disputar uma vaga aberta no CBLOL.",
    pitchSummary: "Clube simpático · Folha baixa · Energia de madrugada",
  },
  {
    name: "Hering Originals LoL",
    tag: "HRG",
    tier: "small_company",
    originLabel: "Empresa Menor · Moda BR",
    color: "#334155",
    budgetK: 14_000,
    monthlyRevenueM: 8,
    draftOvrBonus: 0,
    culture: 64,
    reason:
      "Tradicional marca de vestuário brasileiro quer lançar linha gamer e entrar no CBLOL com foco em jerseys icônicas e elenco jovem.",
    pitchSummary: "Forte em vestuário · Projeto sustentável · Base jovem",
  },
];

/** Pool tradicional brasileiro (Academy, Circuito Desafiante e orgs históricas de LoL BR). */
export const BR_ACADEMY_CATALOG: Array<{
  name: string;
  tag: string;
  originLabel: string;
  color: string;
}> = [
  { name: "KaBuM! Academy", tag: "KBM.A", originLabel: "CBLOL Academy", color: "#f97316" },
  { name: "RED Academy", tag: "RED.A", originLabel: "CBLOL Academy", color: "#dc2626" },
  { name: "paiN Academy", tag: "PNG.A", originLabel: "CBLOL Academy", color: "#ef4444" },
  { name: "LOUD Academy", tag: "LLL.A", originLabel: "CBLOL Academy", color: "#22c55e" },
  { name: "FURIA Academy", tag: "FUR.A", originLabel: "CBLOL Academy", color: "#e5e7eb" },
  { name: "Vivo Keyd Academy", tag: "VKS.A", originLabel: "CBLOL Academy", color: "#9333ea" },
  { name: "Los Grandes Academy", tag: "LOS.A", originLabel: "CBLOL Academy", color: "#fb923c" },
  { name: "Fluxo Academy", tag: "FX.A", originLabel: "CBLOL Academy", color: "#a855f7" },
  { name: "Liberty", tag: "LBR", originLabel: "Circuito Desafiante", color: "#06b6d4" },
  { name: "INTZ", tag: "ITZ", originLabel: "Org BR Histórica", color: "#e2e8f0" },
  { name: "Rensga Esports", tag: "RNS", originLabel: "Circuito Desafiante", color: "#f59e0b" },
  { name: "Netshoes Miners", tag: "NMG", originLabel: "Circuito Desafiante", color: "#7c3aed" },
  { name: "TropiCaos", tag: "TRP", originLabel: "Circuito Desafiante", color: "#14b8a6" },
  { name: "Rise Gaming", tag: "RSG", originLabel: "Circuito Desafiante", color: "#ef4444" },
  { name: "CNB e-Sports Club", tag: "CNB", originLabel: "Org BR Histórica", color: "#3b82f6" },
  { name: "Team oNe", tag: "ONE", originLabel: "Org BR Histórica", color: "#eab308" },
  { name: "ProGaming Esports", tag: "PRG", originLabel: "Org BR Histórica", color: "#0ea5e9" },
  { name: "Uppercut Esports", tag: "UP", originLabel: "Circuito Desafiante", color: "#f43f5e" },
  { name: "Falkol Esports", tag: "FLK", originLabel: "Circuito Desafiante", color: "#6366f1" },
  { name: "Coritiba E-Sports", tag: "CFC", originLabel: "Circuito Desafiante", color: "#16a34a" },
];

const NON_BR_BLOCKLIST = [
  "9z",
  "azules",
  "coscu",
  "docta",
  "leviatan",
  "isurus",
  "estral",
  "rainbow7",
  "six karma",
  "all knights",
  "infinity",
  "furious",
  "malvinas",
  "undead",
  "ebro",
  "globant",
];

function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function normPlain(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function orgStem(name: string): string {
  const plain = normPlain(name);
  const isAcad = /\bacademy\b/.test(plain);
  const cleaned = plain
    .replace(
      /\b(esports|e sports|gaming|club|team|kalunga|stars|idl|hotforex|br|brasil|brazil|academy|trainee|fem|squad|arena|lol|motorsport|racing|scuderia)\b/g,
      " ",
    )
    .replace(/\s+/g, " ")
    .trim();
  const base = cleaned || plain;
  return isAcad ? `${base}::academy` : base;
}

export function isNonBrazilianLegacyName(name: string): boolean {
  const plain = normPlain(name);
  return NON_BR_BLOCKLIST.some((blocked) => plain.includes(blocked));
}

/**
 * Identifica clubes Academy / Trainee / Base ou filiados a algum clube principal do CBLOL.
 * Podem jogar o Tier 2 BR para desenvolver talentos, mas NÃO podem enviar convite nem subir.
 */
export function isAffiliatedAcademyOrBase(params: {
  name: string;
  tag?: string;
  originLabel?: string;
  cblolTeamNames?: string[];
}): boolean {
  const name = (params.name ?? "").trim();
  const tag = (params.tag ?? "").trim().toUpperCase();
  const origin = (params.originLabel ?? "").toLowerCase();

  if (origin.includes("academy")) return true;
  if (/\b(academy|trainee|youth|junior|jr\.?|acad)\b/i.test(name)) return true;
  if (/\.(a|t|b)$/i.test(tag)) return true;

  if (params.cblolTeamNames?.length) {
    const myParent = orgStem(name).replace(/::academy$/, "").trim();
    if (myParent.length >= 3) {
      for (const ctName of params.cblolTeamNames) {
        const cblolStem = orgStem(ctName).replace(/::academy$/, "").trim();
        if (cblolStem.length >= 3 && myParent === cblolStem) {
          return true;
        }
      }
    }
  }
  return false;
}

/**
 * Mede o prestígio e a hegemonia real do CBLOL no universo do simulador:
 * quanto mais títulos internacionais (Worlds, MSI, First Stand, Intercontinental)
 * e melhor a posição no Ranking Oficial de Regiões, maior o boom de investidores e megacorporações!
 */
export function computeCblolDominanceProfile(params: {
  career: CareerLedger;
  championships?: Championship[];
}): CblolDominanceProfile {
  const { career, championships = [] } = params;
  const ranking = getOfficialRegionRanking(career, "lol");
  const cblolRowIdx = ranking.findIndex(
    (r) => normalizeRegion(r.region, "lol") === "CBLOL",
  );
  const cblolRank = cblolRowIdx >= 0 ? cblolRowIdx + 1 : null;

  const cblolTeamNames = new Set<string>();
  for (const ch of championships) {
    if ((ch.game ?? "lol") !== "lol") continue;
    const isCblolChamp =
      normalizeRegion(ch.region, "lol") === "CBLOL" || /cblol/i.test(ch.name);
    if (isCblolChamp) {
      for (const t of [...ch.teams, ...(ch.serieB?.teams ?? []), ...(ch.formerTeams ?? [])]) {
        cblolTeamNames.add(normPlain(t.name));
      }
    }
  }
  for (const [, ct] of Object.entries(career.lol ?? {})) {
    if (normalizeRegion(ct.region, "lol") === "CBLOL") {
      cblolTeamNames.add(normPlain(ct.name));
    }
  }

  // 1) Conta títulos internacionais do CBLOL no histórico oficial de edições internacionais
  const intlHist = career.intlHistory?.lol ?? [];
  let cblolIntlTitles = 0;
  let recentCblolTitles = 0;
  intlHist.forEach((ed, idx) => {
    const wonByCblol = Boolean(
      ed.championRegion && normalizeRegion(ed.championRegion, "lol") === "CBLOL",
    );
    if (wonByCblol) {
      cblolIntlTitles++;
      if (idx < 8) recentCblolTitles++;
    }
  });

  // 2) Complementa com career.titles (caso o usuário tenha vencido Worlds/MSI/Intercontinental)
  const titleRecords = (career.titles ?? []).filter(
    (t) =>
      (t.game ?? "lol") === "lol" &&
      /(worlds|mundial|msi|mid-season|first stand|intercontinental)/i.test(
        t.champName,
      ),
  );
  let titlesFromLedger = 0;
  for (const tr of titleRecords) {
    if (cblolTeamNames.has(normPlain(tr.teamName))) {
      titlesFromLedger++;
    }
  }
  cblolIntlTitles = Math.max(cblolIntlTitles, titlesFromLedger);
  recentCblolTitles = Math.max(recentCblolTitles, Math.min(titlesFromLedger, 6));

  // 3) Classifica a era do CBLOL
  if (
    cblolIntlTitles >= 2 ||
    recentCblolTitles >= 2 ||
    cblolRank === 1 ||
    (cblolRank === 2 && cblolIntlTitles >= 1)
  ) {
    return {
      eraTier: "dynasty",
      cblolRank,
      cblolIntlTitles,
      recentCblolTitles,
      maxApplicantsPerSplit: 10,
      headline: `🔥 ERA DE OURO DO CBLOL · Corrida Mundial de Investidores!`,
      subheadline: `Com ${cblolIntlTitles > 0 ? `${cblolIntlTitles} título(s) internacional(is)` : "liderança no ranking mundial"}${cblolRank ? ` (Rank #${cblolRank} Global)` : ""}, megacorporações globais, marcas brasileiras e gigantes de outros esports disputam espaço para investir pesado na liga!`,
    };
  }

  if (cblolIntlTitles >= 1 || (cblolRank !== null && cblolRank <= 3)) {
    return {
      eraTier: "rising",
      cblolRank,
      cblolIntlTitles,
      recentCblolTitles,
      maxApplicantsPerSplit: 8,
      headline: `📈 CBLOL EM ALTA GLOBAL · Forte Interesse de Investidores`,
      subheadline: `O crescimento internacional da liga${cblolRank ? ` (Rank #${cblolRank})` : ""} atraiu grandes marcas, empresas nacionais e organizações de outros esports.`,
    };
  }

  return {
    eraTier: "normal",
    cblolRank,
    cblolIntlTitles,
    recentCblolTitles,
    maxApplicantsPerSplit: 6,
    headline: `💼 Janela de Expansão & Investidores do CBLOL`,
    subheadline: `Empresas investidoras, organizações de outros esports, startups e equipes do Academy/Desafiante disputam vagas abertas nas conferências.`,
  };
}

/**
 * Gera a fila diversificada de pedidos de entrada no CBLOL para o split atual:
 * - Garante variedade balanceada de perfis (Megacorporações bilionárias, Empresas Médias,
 *   Orgs de Outros Esports/Clubes, Empresas Menores e Academy/BR) conforme a dominância do CBLOL.
 * - Bloqueia rigorosamente duplicatas e clubes que já estão no CBLOL.
 */
export function generateCblolApplications(params: {
  championship: Championship;
  career: CareerLedger;
  championships?: Championship[];
  splitKey: string;
}): {
  dominance: CblolDominanceProfile;
  applications: CblolApplicant[];
} {
  const { championship, career, championships = [championship], splitKey } = params;
  const dominance = computeCblolDominanceProfile({ career, championships });

  // Índice rigoroso dos times já presentes no CBLOL
  const existingNames = new Set<string>();
  const existingStems = new Set<string>();
  const existingTags = new Set<string>();
  const existingRawStems: string[] = [];

  for (const t of championship.teams) {
    const n = normPlain(t.name);
    const st = orgStem(t.name);
    if (n) existingNames.add(n);
    if (st) {
      existingStems.add(st);
      if (!st.endsWith("::academy") && st.length >= 3) existingRawStems.push(st);
    }
    const tg = (t.tag ?? "").trim().toUpperCase();
    if (tg.length >= 2) existingTags.add(tg);
  }

  const isAlreadyInCblol = (name: string, tag: string): boolean => {
    const n = normPlain(name);
    const st = orgStem(name);
    const tg = tag.trim().toUpperCase();
    if (!n) return true;
    if (existingNames.has(n) || existingStems.has(st)) return true;
    if (tg.length >= 2 && existingTags.has(tg)) return true;
    if (!st.endsWith("::academy") && st.length >= 4) {
      for (const ex of existingRawStems) {
        if (ex.includes(st) || st.includes(ex)) return true;
      }
    }
    return false;
  };

  const usedStems = new Set<string>();
  const usedTags = new Set<string>();
  const byTier: Record<ApplicantTier, CblolApplicant[]> = {
    megacorp: [],
    mid_company: [],
    other_esports: [],
    small_company: [],
    br_academy: [],
  };

  const cblolMainNames = championship.teams.map((t) => t.name);
  const blockedOutsideTop7Stems = new Set<string>();
  const eligibleTier2Top7: Array<{ entry: NonNullable<Championship["brTier2"]>["teams"][number]; rankPos: number; evalSlot: number }> = [];
  const avgOvrOf = (t: Team) => {
    const starters = (t.roster ?? []).filter((p) => !p.sub);
    const pool = starters.length > 0 ? starters : t.roster ?? [];
    if (pool.length === 0) return 75;
    return pool.reduce((s, p) => s + playerOverall(p), 0) / pool.length;
  };
  const rankedTier2 = championship.brTier2?.teams?.length
    ? [...championship.brTier2.teams].sort(
        (a, b) =>
          b.w - a.w ||
          b.gameW - b.gameL - (a.gameW - a.gameL) ||
          avgOvrOf(b.team) - avgOvrOf(a.team) ||
          a.team.name.localeCompare(b.team.name),
      )
    : [];
  let assignedTier2Slots = 0;
  rankedTier2.forEach((entry, idx) => {
    const affiliated = isAffiliatedAcademyOrBase({
      name: entry.team.name,
      tag: entry.team.tag,
      originLabel: entry.originLabel,
      cblolTeamNames: cblolMainNames,
    });
    if (!affiliated && assignedTier2Slots < 7) {
      assignedTier2Slots += 1;
      eligibleTier2Top7.push({ entry, rankPos: idx + 1, evalSlot: assignedTier2Slots });
    } else {
      blockedOutsideTop7Stems.add(orgStem(entry.team.name));
    }
  });

  const tryAdd = (app: CblolApplicant) => {
    if (!app.name.trim()) return;
    if (app.tier === "br_academy" && isNonBrazilianLegacyName(app.name)) return;
    if (isAlreadyInCblol(app.name, app.tag)) return;
    // Times Academy / Trainee / Base nunca podem enviar convite nem entrar no CBLOL!
    if (
      (app.tier === "br_academy" || app.tier === "other_esports") &&
      isAffiliatedAcademyOrBase({
        name: app.name,
        tag: app.tag,
        originLabel: app.originLabel,
        cblolTeamNames: cblolMainNames,
      })
    ) {
      return;
    }
    const stem = orgStem(app.name);
    // Times do Tier 2 BR fora das 7 vagas independentes (com cascata) NÃO podem ser avaliados!
    if (
      (app.tier === "br_academy" || app.tier === "other_esports") &&
      blockedOutsideTop7Stems.has(stem)
    ) {
      return;
    }
    const tg = app.tag.trim().toUpperCase();
    if (usedStems.has(stem)) return;
    if (tg.length >= 2 && usedTags.has(tg)) return;
    usedStems.add(stem);
    if (tg.length >= 2) usedTags.add(tg);
    byTier[app.tier].push({ ...app, key: stem });
  };

  const pushCatalog = (entries: CatalogEntry[]) => {
    for (const e of entries) {
      tryAdd({
        key: orgStem(e.name),
        name: e.name,
        tag: e.tag,
        tier: e.tier,
        originLabel: e.originLabel,
        color: e.color,
        logo: getOfficialLogo(e.name, e.tag),
        reason: e.reason,
        pitchSummary: e.pitchSummary,
        startingBudgetK: e.budgetK,
        monthlyRevenueM: e.monthlyRevenueM,
        draftOvrBonus: e.draftOvrBonus,
        startingCulture: e.culture,
      });
    }
  };

  pushCatalog(MEGACORP_CATALOG);
  pushCatalog(MID_COMPANY_CATALOG);
  pushCatalog(OTHER_ESPORTS_CATALOG);
  pushCatalog(SMALL_COMPANY_CATALOG);

  // Apenas os 7 melhores clubes INDEPENDENTES do Tier 2 BR (Academies pulam e repassam a vaga!) podem ser avaliados!
  if (eligibleTier2Top7.length > 0) {
    for (const { entry, rankPos, evalSlot } of eligibleTier2Top7) {
      const t = entry.team;
      const wlLabel = entry.w + entry.l > 0 ? `${entry.w}V-${entry.l}D` : "Pré-temporada";
      const cascadeNote =
        rankPos > evalSlot ? ` (vaga #${evalSlot} herdada após Academies)` : "";
      tryAdd({
        key: orgStem(t.name),
        name: t.name,
        tag: t.tag || t.name.slice(0, 3).toUpperCase(),
        tier: "br_academy",
        originLabel: `Top 7 Tier 2 BR · #${rankPos} · Vaga ${evalSlot}/7 · ${wlLabel}`,
        color: t.color || "#10b981",
        logo: t.logo || getOfficialLogo(t.name, t.tag),
        roster: t.roster,
        reason: `Clube independente classificado na Vaga ${evalSlot}/7 do Tier 2 BR (${rankPos}º geral${cascadeNote} · ${wlLabel}${entry.lastSplitPos ? ` · ${entry.lastSplitPos}º no split anterior` : ""}) — elegível para avaliação direta contra o corte do CBLOL.`,
        pitchSummary: `Vaga ${evalSlot}/7 (#${rankPos} Tier 2 BR · ${wlLabel}) · Clube independente`,
        startingBudgetK: Math.max(14_500, t.budget ?? 14_500),
        monthlyRevenueM: 8,
        draftOvrBonus: 0,
        startingCulture: Math.max(64, t.culture ?? 64),
      });
    }
  }

  // Times BR que ainda estejam jogando de favor na LCS (compatibilidade com saves antigos)
  for (const other of championships) {
    if (other.id === championship.id || (other.game ?? "lol") !== "lol") continue;
    for (const gt of other.teams) {
      if (!gt.guestInLeague) continue;
      const isBrOrigin =
        (gt.originRegion ?? "").trim().toUpperCase() === "BR" ||
        normalizeRegion(gt.region ?? "", "lol") === "CBLOL";
      if (!isBrOrigin) continue;
      tryAdd({
        key: orgStem(gt.name),
        name: gt.name,
        tag: gt.tag || gt.name.slice(0, 3).toUpperCase(),
        tier: "br_academy",
        originLabel: "Convidado BR na LCS",
        color: gt.color || "#10b981",
        logo: gt.logo || getOfficialLogo(gt.name, gt.tag),
        roster: gt.roster,
        reason:
          "Clube brasileiro jogando atualmente de favor na LCS apenas para manter o elenco em atividade — mantém bandeira e jogadores BR e segue pedindo vaga definitiva no CBLOL!",
        pitchSummary: "Elenco BR em ritmo de jogo · Ativo na LCS · Vaga definitiva no CBLOL",
        startingBudgetK: Math.max(14_500, gt.budget ?? 14_500),
        monthlyRevenueM: 8,
        draftOvrBonus: 0,
        startingCulture: Math.max(64, gt.culture ?? 64),
      });
    }
  }

  // Ex-times BR da Série B / arquivados
  for (const ft of championship.formerTeams ?? []) {
    tryAdd({
      key: orgStem(ft.name),
      name: ft.name,
      tag: ft.tag || ft.name.slice(0, 3).toUpperCase(),
      tier: "br_academy",
      originLabel: "Ex-Série B / Liga BR",
      color: ft.color || "#10b981",
      logo: ft.logo,
      roster: ft.roster,
      reason:
        "Clube com histórico recente no cenário brasileiro quer retomar sua vaga na elite com elenco entrosado e patrocinadores locais.",
      pitchSummary: "Experiência na liga BR · Elenco já formado · Fome de retorno",
      startingBudgetK: 14_500,
      monthlyRevenueM: 8,
      draftOvrBonus: 0,
      startingCulture: 63,
    });
  }

  for (const br of BR_ACADEMY_CATALOG) {
    tryAdd({
      key: orgStem(br.name),
      name: br.name,
      tag: br.tag,
      tier: "br_academy",
      originLabel: br.originLabel,
      color: br.color,
      logo: getOfficialLogo(br.name, br.tag),
      reason:
        br.originLabel === "CBLOL Academy"
          ? "Destaque do cenário Academy buscando vaga independente na elite para manter sua geração de promessas brasileiras unida."
          : "Organização tradicional brasileira com base formada e torcida fiel pronta para disputar espaço nas conferências.",
      pitchSummary: "Base BR forte · Estrutura consolidada · Custo-benefício alto",
      startingBudgetK: br.originLabel === "Org BR Histórica" ? 18_000 : 12_500,
      monthlyRevenueM: 8,
      draftOvrBonus: 0,
      startingCulture: br.originLabel === "Org BR Histórica" ? 66 : 61,
    });
  }

  // Catálogo local CBLOL adicional
  const cblolLocal = LOCAL_REGIONS.find((r) => r.id === "CBLOL");
  for (const lt of cblolLocal?.teams ?? []) {
    tryAdd({
      key: orgStem(lt.name),
      name: lt.name,
      tag: lt.tag,
      tier: "br_academy",
      originLabel: /\bacademy\b/i.test(lt.name) ? "CBLOL Academy" : "Circuito Desafiante",
      color: "#10b981",
      logo: lt.logo || getOfficialLogo(lt.name, lt.tag),
      reason:
        "Organização do circuito brasileiro quer dar o salto definitivo para a conferência principal aproveitando o auge do CBLOL.",
      pitchSummary: "Talentos BR · Projeto competitivo · Baixo custo",
      startingBudgetK: 13_000,
      monthlyRevenueM: 8,
      draftOvrBonus: 0,
      startingCulture: 62,
    });
  }

  // Cotas garantidas por perfil de acordo com o momento histórico do CBLOL:
  // Dynasty (10 pedidos): 3 Megacorps + 2 Empresas Grandes + 2 Outros Esports + 1 Empresa Menor + 2 BR/Academy
  // Rising  (8 pedidos):  2 Megacorps + 2 Empresas Grandes + 2 Outros Esports + 1 Empresa Menor + 1 BR/Academy
  // Normal  (6 pedidos):  1 Megacorp  + 1 Empresa Grande   + 2 Outros Esports + 1 Empresa Menor + 1 BR/Academy
  const quotas: Record<ApplicantTier, number> =
    dominance.eraTier === "dynasty"
      ? { megacorp: 3, mid_company: 2, other_esports: 2, small_company: 1, br_academy: 2 }
      : dominance.eraTier === "rising"
        ? { megacorp: 2, mid_company: 2, other_esports: 2, small_company: 1, br_academy: 1 }
        : { megacorp: 1, mid_company: 1, other_esports: 2, small_company: 1, br_academy: 1 };

  const picked: CblolApplicant[] = [];
  const pickedKeys = new Set<string>();
  const tierOrder: ApplicantTier[] = [
    "megacorp",
    "mid_company",
    "other_esports",
    "small_company",
    "br_academy",
  ];

  for (const tier of tierOrder) {
    const sorted = byTier[tier]
      .slice()
      .sort((a, b) => {
        // Prioriza clubes independentes do Top 7 do Tier 2 BR na avaliação!
        if (tier === "br_academy") {
          const aActive =
            a.originLabel.startsWith("Top 7 Tier 2 BR") ||
            a.originLabel.startsWith("Top 6 Tier 2 BR") ||
            a.originLabel.startsWith("Tier 2 BR") ||
            a.originLabel === "Convidado BR na LCS"
              ? 1
              : 0;
          const bActive =
            b.originLabel.startsWith("Top 7 Tier 2 BR") ||
            b.originLabel.startsWith("Top 6 Tier 2 BR") ||
            b.originLabel.startsWith("Tier 2 BR") ||
            b.originLabel === "Convidado BR na LCS"
              ? 1
              : 0;
          if (aActive !== bActive) return bActive - aActive;
        }
        return (
          hashSeed(`${splitKey}|${tier}|${a.key}`) -
          hashSeed(`${splitKey}|${tier}|${b.key}`)
        );
      });
    for (const item of sorted.slice(0, quotas[tier])) {
      picked.push(item);
      pickedKeys.add(item.key);
    }
  }

  // Completa até maxApplicantsPerSplit se algum tier esgotou
  if (picked.length < dominance.maxApplicantsPerSplit) {
    const leftovers = tierOrder
      .flatMap((t) => byTier[t])
      .filter((a) => !pickedKeys.has(a.key))
      .sort(
        (a, b) =>
          hashSeed(`${splitKey}|fill|${a.key}`) -
          hashSeed(`${splitKey}|fill|${b.key}`),
      );
    for (const item of leftovers) {
      if (picked.length >= dominance.maxApplicantsPerSplit) break;
      picked.push(item);
      pickedKeys.add(item.key);
    }
  }

  return {
    dominance,
    applications: picked,
  };
}
