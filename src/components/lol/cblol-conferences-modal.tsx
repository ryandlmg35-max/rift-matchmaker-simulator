import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  Crown,
  Globe,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
  XCircle,
} from "lucide-react";
import type { Championship, GameId, Team } from "@/lib/lol/types";
import { useStore } from "@/lib/lol/store";
import { LOCAL_REGIONS } from "@/lib/lol/local-teams";
import { getOfficialRegionRanking, normalizeRegion } from "@/lib/lol/international";
import { pickStarters, playerOverall } from "@/lib/lol/players";
import { TeamLogo } from "./team-logo";
import { toast } from "sonner";

interface GlobalApplication {
  key: string;
  name: string;
  tag: string;
  originRegion: string;
  originRank: number;
  logo?: string;
  roster?: Team["roster"];
  reason: string;
  pitchSummary: string;
  startingBudgetK: number;
  startingCulture: number;
  highlightStars: string[];
}

function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function CblolConferencesModal({
  championship,
  onClose,
}: {
  championship: Championship;
  onClose: () => void;
}) {
  const {
    championships,
    career,
    convertCblolToConferences,
    togglePartnerTeam,
    replaceNonPartnerWithGlobalApplicant,
  } = useStore();

  const [tab, setTab] = useState<"partners" | "global">("partners");
  const [selectedOutId, setSelectedOutId] = useState<string>("");
  const [rejectedKeys, setRejectedKeys] = useState<Set<string>>(() => new Set());
  const [batchSeed, setBatchSeed] = useState<number>(1);
  const [showCustomInvite, setShowCustomInvite] = useState(false);
  const [customName, setCustomName] = useState("");
  const [customTag, setCustomTag] = useState("");

  const activeGame = (championship.game ?? "lol") as GameId;
  const isConferences = !!championship.conferencesEnabled;
  const partnerSet = useMemo(
    () => new Set((championship.partnerTeamNames ?? []).map((n) => n.trim().toLowerCase())),
    [championship.partnerTeamNames],
  );

  const conferenceOf = useMemo(() => {
    const map = new Map<string, string>();
    const gp = championship.phases.find((p) => p.kind === "groups" && p.groups?.length);
    for (const g of gp?.groups ?? []) {
      for (const id of g.teamIds) map.set(id, g.name);
    }
    return map;
  }, [championship.phases]);

  const openTeams = useMemo(
    () => championship.teams.filter((t) => !partnerSet.has(t.name.trim().toLowerCase())),
    [championship.teams, partnerSet],
  );

  const effectiveOutId =
    selectedOutId && openTeams.some((t) => t.id === selectedOutId)
      ? selectedOutId
      : (openTeams[0]?.id ?? "");

  // Ranking Mundial Real das Regiões para definir que tipo de clube realmente quer entrar no CBLOL
  const regionRanking = useMemo(
    () => getOfficialRegionRanking(career, activeGame),
    [career, activeGame],
  );
  const rankByRegion = useMemo(() => {
    const m = new Map<string, number>();
    regionRanking.forEach((r) => m.set(normalizeRegion(r.region, activeGame), r.rank));
    return m;
  }, [regionRanking, activeGame]);

  const cblolNorm = normalizeRegion(championship.region || "CBLOL", activeGame);
  const cblolRank = rankByRegion.get(cblolNorm) ?? 5;
  const isCblolTop2 = cblolRank <= 2;

  const existingNames = useMemo(
    () => new Set(championship.teams.map((t) => t.name.trim().toLowerCase())),
    [championship.teams],
  );

  // Gera uma fila realista de 3 a 5 candidaturas formais (com motivo + contrapartida concreta)
  const formalApplications = useMemo<GlobalApplication[]>(() => {
    const careerTable = career[activeGame] ?? {};
    const rawPool = new Map<
      string,
      {
        name: string;
        tag: string;
        originRegion: string;
        logo?: string;
        roster?: Team["roster"];
        rating: number;
        inSerieB: boolean;
        rankInOwnLeague: number;
        ownLeagueSize: number;
      }
    >();

    // 1) Clubes vivos de outras ligas do save (sabemos exatamente quem está em má fase / fora do topo)
    for (const c of championships) {
      if (c.id === championship.id || (c.game ?? "lol") !== activeGame) continue;
      const reg = normalizeRegion(c.region || c.name, activeGame);
      if (!reg || reg === "INTERNACIONAL") continue;

      const sortedA = [...c.teams].sort((a, b) => {
        const ra = careerTable[a.name.trim().toLowerCase()]?.rating ?? 50;
        const rb = careerTable[b.name.trim().toLowerCase()]?.rating ?? 50;
        return rb - ra;
      });
      sortedA.forEach((t, idx) => {
        const k = t.name.trim().toLowerCase();
        if (existingNames.has(k) || rawPool.has(k)) return;
        rawPool.set(k, {
          name: t.name,
          tag: t.tag,
          originRegion: reg,
          logo: t.logo,
          roster: t.roster,
          rating: careerTable[k]?.rating ?? 50,
          inSerieB: false,
          rankInOwnLeague: idx + 1,
          ownLeagueSize: sortedA.length,
        });
      });
      for (const t of c.serieB?.teams ?? []) {
        const k = t.name.trim().toLowerCase();
        if (existingNames.has(k) || rawPool.has(k)) continue;
        rawPool.set(k, {
          name: t.name,
          tag: t.tag,
          originRegion: reg,
          logo: t.logo,
          roster: t.roster,
          rating: careerTable[k]?.rating ?? 46,
          inSerieB: true,
          rankInOwnLeague: 12,
          ownLeagueSize: 12,
        });
      }
    }

    // 2) Clubes regionais/emergentes do catálogo (ex: LATAM / LCP / LCS fora do CBLOL)
    for (const reg of LOCAL_REGIONS) {
      const regNorm = normalizeRegion(reg.name, activeGame);
      for (const t of reg.teams) {
        const k = t.name.trim().toLowerCase();
        if (existingNames.has(k) || rawPool.has(k)) continue;
        rawPool.set(k, {
          name: t.name,
          tag: t.tag,
          originRegion: regNorm,
          logo: t.logo,
          rating: careerTable[k]?.rating ?? 48,
          inSerieB: false,
          rankInOwnLeague: 8,
          ownLeagueSize: 10,
        });
      }
    }

    // Filtra de forma REALISTA pelo Ranking Mundial do CBLOL:
    // - Se o CBLOL NÃO é Top 2: gigantes de regiões acima do CBLOL (LCK/LPL/LEC topo) NÃO se inscrevem!
    //   Apenas clubes de regiões abaixo/vizinhas, times da parte de baixo da tabela querendo recomeçar
    //   ou projetos comerciais atraídos pelas Conferências e audiência do Brasil.
    // - Se o CBLOL É Top 2: clubes ambiciosos de qualquer região do mundo disputam vaga!
    const eligible: GlobalApplication[] = [];
    const giantRegex = /\b(t1|gen\.g|hanwha|blg|bilibili|top esports|jdg|g2|fnatic|flyquest|liquid)\b/i;

    for (const [k, item] of rawPool.entries()) {
      if (rejectedKeys.has(k)) continue;
      const originRank = rankByRegion.get(item.originRegion) ?? 6;
      const isStrongerOrigin = originRank < cblolRank;
      const isTopHalfOwnLeague = item.rankInOwnLeague <= Math.ceil(item.ownLeagueSize * 0.5);

      if (!isCblolTop2) {
        // Sem o CBLOL no Top 2, gigantes consolidados de regiões maiores não abandonam sua liga
        if (giantRegex.test(item.name) && isStrongerOrigin) continue;
        if (isStrongerOrigin && (isTopHalfOwnLeague || item.rating >= 56) && !item.inSerieB) {
          continue;
        }
      }

      const h = hashSeed(`${k}:${championship.id}:${batchSeed}`);
      const stars = item.roster
        ? [...pickStarters(item.roster)]
            .sort((a, b) => playerOverall(b) - playerOverall(a))
            .slice(0, 2)
            .map((p) => `${p.ign} (${p.role.toUpperCase()} · OVR ${Math.round(playerOverall(p))})`)
        : [];

      const budgetBase = isCblolTop2 ? 2200 : 1300;
      const startingBudgetK = budgetBase + (h % 6) * 250; // $1.3M–$2.55M (ou $2.2M–$3.45M se Top 2)
      const startingCulture = (isCblolTop2 ? 64 : 58) + (h % 14);

      let reason: string;
      let pitchSummary: string;

      if (isCblolTop2) {
        reason = `O CBLOL chegou ao #${cblolRank} do Ranking Mundial com formato de Conferências; queremos sair da ${item.originRegion} para brigar por vagas diretas de elite no Mundial.`;
        pitchSummary = `Aporte imediato de $${startingBudgetK.toLocaleString("pt-BR")}k no elenco + marca internacional forte + projeto estruturado com 3 titulares brasileiros.`;
      } else if (item.originRegion === "CBLOL" || /isurus|estral|leviat|9z|flamengo/i.test(item.name)) {
        reason = `Buscamos a vitrine e a audiência massiva do Brasil no novo formato sem rebaixamento do CBLOL para consolidar nossa marca na América do Sul.`;
        pitchSummary = `Investimento inicial garantido de $${startingBudgetK.toLocaleString("pt-BR")}k, base sul-americana pronta e compromisso integral com 3+ titulares brasileiros.`;
      } else if (item.inSerieB || !isTopHalfOwnLeague) {
        reason = `Sem espaço no topo da ${item.originRegion} (#${item.rankInOwnLeague} na liga), vemos nas Conferências do CBLOL a chance real de reconstruir o projeto com calendário estilo NFL e torcida engajada.`;
        pitchSummary = `Orçamento próprio de $${startingBudgetK.toLocaleString("pt-BR")}k (sem depender de cota de parceira), gestão profissional (Cultura ${startingCulture}) e 2 peças de experiência para puxar 3 brasileiros.`;
      } else {
        reason = `Mesmo com o CBLOL em #${cblolRank} no ranking, o modelo de Conferências Norte × Sul e o mercado comercial brasileiro superam a estrutura atual da ${item.originRegion}.`;
        pitchSummary = `Entrada com $${startingBudgetK.toLocaleString("pt-BR")}k em caixa de contratações, estrutura de comissão técnica (Cultura ${startingCulture}) e desenvolvimento de 3 talentos brasileiros.`;
      }

      eligible.push({
        key: k,
        name: item.name,
        tag: item.tag,
        originRegion: item.originRegion,
        originRank,
        logo: item.logo,
        roster: item.roster,
        reason,
        pitchSummary,
        startingBudgetK,
        startingCulture,
        highlightStars: stars,
      });
    }

    // Seleciona apenas 3 a 4 candidaturas por janela (nunca 40 times aleatórios!)
    const maxProposals = isCblolTop2 ? 5 : 3;
    return eligible
      .sort((a, b) => hashSeed(`${a.key}:${batchSeed}`) - hashSeed(`${b.key}:${batchSeed}`))
      .slice(0, maxProposals);
  }, [
    career,
    activeGame,
    championships,
    championship.id,
    existingNames,
    rejectedKeys,
    rankByRegion,
    cblolRank,
    isCblolTop2,
    batchSeed,
  ]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm animate-in fade-in"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-gold/40 bg-[#0a0c12] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 bg-gradient-to-r from-gold/15 via-transparent to-emerald-500/10 px-5 py-4">
          <div>
            <h2 className="font-display text-xl font-extrabold uppercase tracking-wider text-gold">
              🏛️ Conferências &amp; Comissão de Admissão · {championship.name}
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Sem rebaixamento · Conferência Norte × Sul (estilo NFL) · Equipes Parceiras e Propostas Globais com veto da liga.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Conteúdo */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {!isConferences ? (
            <div className="space-y-4 rounded-xl border border-gold/35 bg-gold/5 p-5 text-center">
              <Sparkles className="mx-auto h-10 w-10 text-gold" />
              <h3 className="font-display text-lg font-bold uppercase tracking-wider text-white">
                Ativar Novo Formato de Conferências (Norte × Sul)
              </h3>
              <p className="mx-auto max-w-xl text-xs leading-relaxed text-muted-foreground">
                Encerra a Série B e o rebaixamento, unificando os clubes em <strong>2 Conferências (Norte e Sul)</strong>{" "}
                com calendário estilo NFL (jogos intra + 4 rodadas inter-conferência). Você define quais times são{" "}
                <strong>Equipes Parceiras</strong> (200M/mês · vaga protegida) e analisa pedidos de entrada nas{" "}
                <strong>Vagas Abertas</strong>.
              </p>
              <button
                type="button"
                onClick={() => convertCblolToConferences(championship.id)}
                className="inline-flex items-center gap-2 rounded-lg border border-gold bg-gold px-5 py-2.5 font-display text-sm font-bold uppercase tracking-wider text-ink transition hover:bg-gold/90"
              >
                <Crown className="h-4 w-4" />
                Ativar Conferências &amp; Encerrar Série B
              </button>
            </div>
          ) : (
            <>
              {/* Abas */}
              <div className="flex gap-2 border-b border-white/10 pb-3">
                <button
                  type="button"
                  onClick={() => setTab("partners")}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 font-mono text-xs font-bold uppercase tracking-wider transition ${
                    tab === "partners"
                      ? "border-gold bg-gold/15 text-gold"
                      : "border-white/10 bg-white/5 text-muted-foreground hover:text-white"
                  }`}
                >
                  <Crown className="h-3.5 w-3.5" />
                  Equipes Parceiras ({partnerSet.size}/{championship.teams.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTab("global")}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 font-mono text-xs font-bold uppercase tracking-wider transition ${
                    tab === "global"
                      ? "border-emerald-400 bg-emerald-500/15 text-emerald-300"
                      : "border-white/10 bg-white/5 text-muted-foreground hover:text-white"
                  }`}
                >
                  <Globe className="h-3.5 w-3.5" />
                  Propostas Recebidas ({formalApplications.length})
                </button>
              </div>

              {tab === "partners" ? (
                <div className="space-y-3">
                  <div className="rounded-lg border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-xs text-muted-foreground">
                    Clique em qualquer clube para alternar entre{" "}
                    <strong className="text-gold">Equipe Parceira (200M/mês · vaga protegida)</strong> e{" "}
                    <strong className="text-emerald-300">Vaga Aberta (sujeita a perder a vaga se jogar mal)</strong>.
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {championship.teams.map((t) => {
                      const isP = partnerSet.has(t.name.trim().toLowerCase());
                      const conf = conferenceOf.get(t.id) ?? "Conferência";
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => togglePartnerTeam(championship.id, t.name)}
                          className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition ${
                            isP
                              ? "border-gold/50 bg-gold/10 hover:bg-gold/15"
                              : "border-white/10 bg-white/[0.02] hover:border-white/25"
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <TeamLogo team={t} size={26} />
                            <div className="min-w-0">
                              <div className="truncate text-sm font-bold text-white">{t.name}</div>
                              <div className="font-mono text-[10px] text-muted-foreground">
                                {conf} · {isP ? "200M/mês" : "Vaga Aberta"}
                              </div>
                            </div>
                          </div>
                          <span
                            className={`shrink-0 rounded px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                              isP
                                ? "border border-gold/50 bg-gold/20 text-gold"
                                : "border border-white/15 bg-white/5 text-muted-foreground"
                            }`}
                          >
                            {isP ? "👑 Parceira" : "Aberta"}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Leitura realista do apelo global do CBLOL baseada no Ranking Mundial */}
                  <div
                    className={`flex items-start gap-2.5 rounded-lg border p-3 text-xs ${
                      isCblolTop2
                        ? "border-gold/40 bg-gold/10 text-gold"
                        : "border-white/15 bg-white/[0.03] text-muted-foreground"
                    }`}
                  >
                    <ShieldCheck
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        isCblolTop2 ? "text-gold" : "text-emerald-400"
                      }`}
                    />
                    <div>
                      <strong className="text-white">
                        Atratividade Atual do CBLOL · #{cblolRank} no Ranking Mundial:
                      </strong>{" "}
                      {isCblolTop2
                        ? "No Top 2 do mundo, grandes marcas globais disputam vaga e enviam propostas pesadas para entrar na liga."
                        : "Fora do Top 2 mundial, gigantes consolidados de LCK/LPL/LEC não pedem entrada — apenas clubes de regiões vizinhas, times sem espaço no topo da própria liga e projetos focados no mercado brasileiro enviam dossiê. Todo clube aceito vira brasileiro (mín. 3 titulares BR)."}
                    </div>
                  </div>

                  {openTeams.length === 0 ? (
                    <div className="rounded-xl border border-white/10 bg-black/30 p-6 text-center text-xs text-muted-foreground">
                      Todos os times estão protegidos como Parceiros. Desmarque ao menos 1 clube na aba{" "}
                      <strong>Equipes Parceiras</strong> para abrir uma vaga para análise.
                    </div>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-end justify-between gap-3">
                        <div className="min-w-60 flex-1 space-y-1">
                          <label className="block font-mono text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                            Vaga Aberta em avaliação (caso você aceite uma proposta):
                          </label>
                          <select
                            value={effectiveOutId}
                            onChange={(e) => setSelectedOutId(e.target.value)}
                            className="w-full rounded-lg border border-white/15 bg-[#0f121a] px-3 py-2 text-sm text-white"
                          >
                            {openTeams.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.name} ({t.tag}) · {conferenceOf.get(t.id) ?? "Conferência"}
                              </option>
                            ))}
                          </select>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setRejectedKeys(new Set());
                            setBatchSeed((s) => s + 1);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-2 font-mono text-[11px] font-bold uppercase text-white/80 hover:border-gold/50 hover:text-gold"
                        >
                          <RefreshCw className="h-3.5 w-3.5" /> Nova rodada de pedidos
                        </button>
                      </div>

                      {/* Fila de Dossiês / Propostas Formais com Aceitar e Recusar */}
                      {formalApplications.length === 0 ? (
                        <div className="rounded-xl border border-white/10 bg-black/35 p-6 text-center space-y-2">
                          <p className="text-sm font-bold text-white">
                            Nenhuma proposta pendente na mesa da liga.
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Todas as candidaturas desta rodada foram recusadas ou avaliadas. Clique em{" "}
                            <strong>Nova rodada de pedidos</strong> quando quiser abrir o edital novamente.
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {formalApplications.map((app) => (
                            <div
                              key={app.key}
                              className="space-y-3 rounded-xl border border-white/15 bg-[#0e1119] p-4"
                            >
                              <div className="flex flex-wrap items-start justify-between gap-3">
                                <div className="flex items-center gap-3">
                                  <TeamLogo
                                    team={{
                                      id: app.name,
                                      name: app.name,
                                      tag: app.tag,
                                      logo: app.logo,
                                    }}
                                    size={34}
                                  />
                                  <div>
                                    <div className="flex items-center gap-2">
                                      <h4 className="font-display text-base font-bold uppercase tracking-wide text-white">
                                        {app.name}
                                      </h4>
                                      <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white/75">
                                        {app.tag}
                                      </span>
                                    </div>
                                    <span className="font-mono text-[11px] text-muted-foreground">
                                      Origem: {app.originRegion} (#{app.originRank} mundial) → Solicita filiação 🇧🇷 CBLOL
                                    </span>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setRejectedKeys((prev) => new Set(prev).add(app.key));
                                      toast.info(`❌ Pedido de ${app.name} recusado pelo CBLOL.`);
                                    }}
                                    className="inline-flex items-center gap-1 rounded-lg border border-red-500/45 bg-red-500/10 px-3 py-1.5 font-mono text-[11px] font-bold uppercase text-red-300 transition hover:bg-red-500/25"
                                  >
                                    <XCircle className="h-3.5 w-3.5" /> Recusar
                                  </button>
                                  <button
                                    type="button"
                                    disabled={!effectiveOutId}
                                    onClick={() => {
                                      const ok = replaceNonPartnerWithGlobalApplicant(
                                        championship.id,
                                        effectiveOutId,
                                        {
                                          name: app.name,
                                          tag: app.tag,
                                          logo: app.logo,
                                          roster: app.roster,
                                          startingBudgetK: app.startingBudgetK,
                                          startingCulture: app.startingCulture,
                                        },
                                      );
                                      if (ok) {
                                        setRejectedKeys((prev) => new Set(prev).add(app.key));
                                      }
                                    }}
                                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/50 bg-emerald-500/20 px-3 py-1.5 font-mono text-[11px] font-bold uppercase text-emerald-300 transition hover:bg-emerald-500/35 disabled:opacity-40"
                                  >
                                    <Check className="h-3.5 w-3.5" /> Aceitar na Liga
                                  </button>
                                </div>
                              </div>

                              {/* Motivo + Proposta Concreta */}
                              <div className="space-y-2 rounded-lg border border-white/[0.07] bg-black/35 p-3 text-xs">
                                <div>
                                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-gold">
                                    Motivo da candidatura:
                                  </span>
                                  <p className="mt-0.5 leading-relaxed text-white/85">{app.reason}</p>
                                </div>
                                <div className="border-t border-white/[0.06] pt-2">
                                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                                    O que oferece ao CBLOL:
                                  </span>
                                  <p className="mt-0.5 leading-relaxed text-white/80">
                                    {app.pitchSummary}
                                  </p>
                                </div>
                                <div className="flex flex-wrap gap-1.5 pt-1 font-mono text-[10px]">
                                  <span className="rounded border border-gold/35 bg-gold/10 px-2 py-0.5 text-gold">
                                    💰 Caixa inicial: ${app.startingBudgetK.toLocaleString("pt-BR")}k
                                  </span>
                                  <span className="rounded border border-sky-500/35 bg-sky-500/10 px-2 py-0.5 text-sky-300">
                                    🏛️ Cultura: {app.startingCulture}
                                  </span>
                                  <span className="rounded border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-emerald-300">
                                    🇧🇷 Mín. 3 titulares BR garantidos
                                  </span>
                                  {app.highlightStars.length > 0 ? (
                                    <span className="rounded border border-white/15 bg-white/5 px-2 py-0.5 text-white/80">
                                      ⭐ Traz: {app.highlightStars.join(" · ")}
                                    </span>
                                  ) : null}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Convite manual opcional */}
                      <div className="border-t border-white/10 pt-3">
                        <button
                          type="button"
                          onClick={() => setShowCustomInvite((v) => !v)}
                          className="font-mono text-[11px] text-muted-foreground underline-offset-4 hover:text-gold hover:underline"
                        >
                          {showCustomInvite
                            ? "Ocultar convite direto personalizado"
                            : "+ Fazer convite direto para uma organização personalizada"}
                        </button>
                        {showCustomInvite ? (
                          <div className="mt-2 flex flex-wrap gap-2 rounded-xl border border-white/10 bg-white/[0.02] p-3">
                            <input
                              type="text"
                              value={customName}
                              onChange={(e) => setCustomName(e.target.value)}
                              placeholder="Nome da organização convidada"
                              className="min-w-44 flex-1 rounded-lg border border-white/15 bg-black/40 px-3 py-1.5 text-xs text-white"
                            />
                            <input
                              type="text"
                              value={customTag}
                              onChange={(e) =>
                                setCustomTag(e.target.value.toUpperCase().slice(0, 5))
                              }
                              placeholder="TAG"
                              className="w-24 rounded-lg border border-white/15 bg-black/40 px-3 py-1.5 font-mono text-xs uppercase text-white"
                            />
                            <button
                              type="button"
                              disabled={!customName.trim() || !effectiveOutId}
                              onClick={() => {
                                const tag =
                                  customTag.trim() ||
                                  customName
                                    .trim()
                                    .replace(/[^A-Za-z0-9]/g, "")
                                    .toUpperCase()
                                    .slice(0, 4) ||
                                  "NEW";
                                if (
                                  replaceNonPartnerWithGlobalApplicant(
                                    championship.id,
                                    effectiveOutId,
                                    {
                                      name: customName.trim(),
                                      tag,
                                      startingBudgetK: 1600,
                                      startingCulture: 60,
                                    },
                                  )
                                ) {
                                  setCustomName("");
                                  setCustomTag("");
                                  setShowCustomInvite(false);
                                }
                              }}
                              className="rounded-lg border border-emerald-500/50 bg-emerald-500/20 px-3.5 py-1.5 font-mono text-xs font-bold text-emerald-300 hover:bg-emerald-500/30 disabled:opacity-40"
                            >
                              Convidar para o CBLOL
                            </button>
                          </div>
                        ) : null}
                      </div>
                    </>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
