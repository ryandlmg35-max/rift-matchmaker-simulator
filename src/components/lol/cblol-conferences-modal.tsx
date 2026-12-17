import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Crown, Flag, RefreshCw, ShieldCheck, Sparkles, TrendingDown, X, XCircle } from "lucide-react";
import type { Championship, Team } from "@/lib/lol/types";
import { useStore } from "@/lib/lol/store";
import { LOCAL_REGIONS } from "@/lib/lol/local-teams";
import { getOfficialLogo } from "@/lib/lol/official-logos";
import { TeamLogo } from "./team-logo";
import { toast } from "sonner";

interface BrApplication {
  key: string;
  name: string;
  tag: string;
  originLabel: "CBLOL Academy" | "Ex-Série B / Liga BR" | "Circuito Desafiante" | "Org BR Histórica";
  logo?: string;
  roster?: Team["roster"];
  reason: string;
  pitchSummary: string;
  startingBudgetK: number;
  startingCulture: number;
}

const MAX_APPLICANTS_PER_SPLIT = 4;

/** Pool curado de organizações 100% brasileiras (Academy, Circuito Desafiante e orgs históricas BR). */
const CURATED_BR_ORGS: Array<{
  name: string;
  tag: string;
  originLabel: BrApplication["originLabel"];
}> = [
  { name: "KaBuM! Academy", tag: "KBM.A", originLabel: "CBLOL Academy" },
  { name: "RED Academy", tag: "RED.A", originLabel: "CBLOL Academy" },
  { name: "paiN Academy", tag: "PNG.A", originLabel: "CBLOL Academy" },
  { name: "LOUD Academy", tag: "LLL.A", originLabel: "CBLOL Academy" },
  { name: "FURIA Academy", tag: "FUR.A", originLabel: "CBLOL Academy" },
  { name: "Vivo Keyd Academy", tag: "VKS.A", originLabel: "CBLOL Academy" },
  { name: "Los Grandes Academy", tag: "LOS.A", originLabel: "CBLOL Academy" },
  { name: "Fluxo Academy", tag: "FX.A", originLabel: "CBLOL Academy" },
  { name: "Liberty", tag: "LBR", originLabel: "Circuito Desafiante" },
  { name: "Flamengo Esports", tag: "FLA", originLabel: "Org BR Histórica" },
  { name: "Cruzeiro Esports", tag: "CRU", originLabel: "Org BR Histórica" },
  { name: "INTZ", tag: "ITZ", originLabel: "Org BR Histórica" },
  { name: "Rensga Esports", tag: "RNS", originLabel: "Circuito Desafiante" },
  { name: "Netshoes Miners", tag: "NMG", originLabel: "Circuito Desafiante" },
  { name: "TropiCaos", tag: "TRP", originLabel: "Circuito Desafiante" },
  { name: "Rise Gaming", tag: "RSG", originLabel: "Circuito Desafiante" },
  { name: "CNB e-Sports Club", tag: "CNB", originLabel: "Org BR Histórica" },
  { name: "Team oNe", tag: "ONE", originLabel: "Org BR Histórica" },
  { name: "ProGaming Esports", tag: "PRG", originLabel: "Org BR Histórica" },
  { name: "Uppercut Esports", tag: "UP", originLabel: "Circuito Desafiante" },
  { name: "Falkol Esports", tag: "FLK", originLabel: "Circuito Desafiante" },
  { name: "Santos Esports", tag: "SAN", originLabel: "Org BR Histórica" },
  { name: "Coritiba E-Sports", tag: "CFC", originLabel: "Circuito Desafiante" },
  { name: "Botafogo Esports", tag: "BOT", originLabel: "Org BR Histórica" },
  { name: "MIBR", tag: "MIBR", originLabel: "Org BR Histórica" },
  { name: "Imperial Esports", tag: "IMP", originLabel: "Org BR Histórica" },
  { name: "ODDIK", tag: "ODK", originLabel: "Circuito Desafiante" },
  { name: "Legacy BR", tag: "LGC", originLabel: "Circuito Desafiante" },
  { name: "Vasco Esports", tag: "VAS", originLabel: "Org BR Histórica" },
  { name: "Corinthians Esports", tag: "COR", originLabel: "Org BR Histórica" },
];

/** Nomes não-brasileiros presentes no legado LATAM/Sul para nunca misturar no pool BR. */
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

function normPlain(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Radical canônico da organização para bloquear duplicatas e impedir que
 * um time já presente no CBLOL (ex.: "FURIA" vs "FURIA Esports",
 * "RED Canids" vs "RED Canids Kalunga") apareça pedindo vaga na própria liga.
 * Mantém o sufixo "academy" distinto para permitir candidaturas de elencos Academy.
 */
function orgStem(name: string): string {
  const plain = normPlain(name);
  const isAcad = /\bacademy\b/.test(plain);
  const cleaned = plain
    .replace(
      /\b(esports|e sports|gaming|club|team|kalunga|stars|idl|hotforex|br|brasil|brazil|academy|trainee|fem)\b/g,
      " ",
    )
    .replace(/\s+/g, " ")
    .trim();
  const base = cleaned || plain;
  return isAcad ? `${base}::academy` : base;
}

function isNonBrazilianName(name: string): boolean {
  const plain = normPlain(name);
  return NON_BR_BLOCKLIST.some((blocked) => plain.includes(blocked));
}

function loadRejectedSet(storageKey: string): Set<string> {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

export function CblolConferencesModal({
  championship,
  onClose,
}: {
  championship: Championship;
  onClose: () => void;
}) {
  const {
    career,
    convertCblolToConferences,
    togglePartnerTeam,
    replaceNonPartnerWithGlobalApplicant,
  } = useStore();

  const [tab, setTab] = useState<"partners" | "applications">("partners");
  const [selectedOutId, setSelectedOutId] = useState<string>("");

  // Identificador automático de split/ciclo: muda sempre que um novo split é criado,
  // um campeão é arquivado no histórico ou as fases são resetadas!
  const baseCycleId = `${championship.id}_${championship.season ?? "s"}_${championship.history?.length ?? 0}_${championship.phases[0]?.id ?? "p0"}`;
  const nonceKey = `cblol_br_nonce_${baseCycleId}`;
  const [windowNonce, setWindowNonce] = useState<number>(() => {
    try {
      return Number(localStorage.getItem(nonceKey) || "0") || 0;
    } catch {
      return 0;
    }
  });

  const splitStorageKey = `cblol_br_rejected_${baseCycleId}_w${windowNonce}`;
  const filledSlotsStorageKey = `cblol_br_filled_slots_${baseCycleId}_w${windowNonce}`;
  const [rejectedKeys, setRejectedKeys] = useState<Set<string>>(() =>
    loadRejectedSet(splitStorageKey),
  );
  const [filledSlotIds, setFilledSlotIds] = useState<Set<string>>(() =>
    loadRejectedSet(filledSlotsStorageKey),
  );

  useEffect(() => {
    setRejectedKeys(loadRejectedSet(splitStorageKey));
    setFilledSlotIds(loadRejectedSet(filledSlotsStorageKey));
  }, [splitStorageKey, filledSlotsStorageKey]);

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

  // Ranking automático dos PIORES times não-parceiros baseado na JANELA DOS ÚLTIMOS 4 SPLITS:
  // O CBLOL dá 4 splits para um clube não-parceiro se estabilizar; só quem já completou 4 splits
  // entra como elegível prioritário para corte!
  const worstNonPartners = useMemo(() => {
    const gameKey = (championship.game ?? "lol") as "lol" | "cs2";
    const ledger = career[gameKey] ?? {};

    // Calcula V-D no split atual direto das partidas desta edição
    const curWins = new Map<string, number>();
    const curLosses = new Map<string, number>();
    for (const p of championship.phases) {
      for (const m of p.matches) {
        if (!m.winnerId || !m.teamAId || !m.teamBId || m.bye) continue;
        const loserId = m.winnerId === m.teamAId ? m.teamBId : m.teamAId;
        curWins.set(m.winnerId, (curWins.get(m.winnerId) ?? 0) + 1);
        curLosses.set(loserId, (curLosses.get(loserId) ?? 0) + 1);
      }
    }

    const historySnapshots = championship.splitHistory ?? [];
    const ledgerEntries = Object.entries(ledger);

    return championship.teams
      .filter((t) => !partnerSet.has(t.name.trim().toLowerCase()))
      .map((t) => {
        const key = t.name.trim().toLowerCase();
        const plainKey = normPlain(t.name);
        const tagKey = (t.tag ?? "").trim().toUpperCase();
        const entry =
          ledger[key] ??
          ledgerEntries.find(
            ([k, v]) =>
              normPlain(k) === plainKey ||
              (tagKey.length >= 2 && (v.tag ?? "").trim().toUpperCase() === tagKey && normPlain(v.name).includes(plainKey)),
          )?.[1];

        const cW = curWins.get(t.id) ?? 0;
        const cL = curLosses.get(t.id) ?? 0;
        const hasCurrentSplit = cW + cL > 0;

        // Se o clube entrou recentemente via pedido de entrada no CBLOL (`joinedAtSplitCount`),
        // só conta os splits realizados APÓS sua entrada na liga!
        const eligibleSnapshots =
          typeof t.joinedAtSplitCount === "number"
            ? historySnapshots.slice(0, Math.max(0, historySnapshots.length - t.joinedAtSplitCount))
            : historySnapshots;

        // Reúne os últimos splits reais registrados para este time (até 4 splits no total)
        const teamSplits: Array<{ label: string; w: number; l: number }> = [];
        if (hasCurrentSplit) {
          teamSplits.push({ label: championship.season || "Atual", w: cW, l: cL });
        }
        for (const snap of eligibleSnapshots) {
          if (teamSplits.length >= 4) break;
          let rec = snap.records[key];
          if (!rec) {
            const matchKey = Object.keys(snap.records).find((rk) => normPlain(rk) === plainKey);
            if (matchKey) rec = snap.records[matchKey];
          }
          if (rec && rec.w + rec.l > 0) {
            teamSplits.push({ label: snap.splitLabel, w: rec.w, l: rec.l });
          }
        }

        let splitsCount = teamSplits.length;
        let windowW = teamSplits.reduce((s, r) => s + r.w, 0);
        let windowL = teamSplits.reduce((s, r) => s + r.l, 0);

        // Bootstrap/recuperação para clubes veteranos de saves anteriores ao `splitHistory`
        // (ou que tiveram splits resetados antes da gravação automática):
        // só NÃO aplica para clubes recém-aprovados (`joinedAtSplitCount != null`), que têm 4 splits novos garantidos.
        const isFreshApplicant = typeof t.joinedAtSplitCount === "number" || filledSlotIds.has(t.id);
        const careerW = entry?.wins ?? 0;
        const careerL = entry?.losses ?? 0;
        const careerPlayed = careerW + careerL;
        const unrecordedCareerGames = Math.max(0, careerPlayed - (windowW + windowL));

        if (!isFreshApplicant && splitsCount < 4 && unrecordedCareerGames > 0) {
          const missingSplits = 4 - splitsCount;
          const estPriorSplits = Math.min(missingSplits, Math.max(1, Math.round(unrecordedCareerGames / 9)));
          if (estPriorSplits > 0) {
            const estWr = careerPlayed > 0 ? careerW / careerPlayed : 0.5;
            const estGames = Math.min(unrecordedCareerGames, estPriorSplits * 10);
            const estW = Math.round(estGames * estWr);
            const estL = Math.max(0, estGames - estW);
            windowW += estW;
            windowL += estL;
            splitsCount = Math.min(4, splitsCount + estPriorSplits);
          }
        }

        const windowPlayed = windowW + windowL;
        const winRate = windowPlayed > 0 ? windowW / windowPlayed : 0.5;
        const titles = entry?.titles ?? 0;
        const alreadyReplaced = filledSlotIds.has(t.id);
        const eligibleForCut = splitsCount >= 4 && !alreadyReplaced;

        // Score dos últimos 4 splits: quanto MENOR, PIOR o desempenho na janela de 4 splits
        const windowScore = winRate * 100 + (cW - cL) * 0.8;

        return {
          team: t,
          conference: conferenceOf.get(t.id) ?? "Liga",
          windowW,
          windowL,
          windowPlayed,
          splitsCount,
          eligibleForCut,
          winRatePct: Math.round(winRate * 100),
          curW: cW,
          curL: cL,
          titles,
          alreadyReplaced,
          windowScore,
        };
      })
      .sort((a, b) => {
        // Times que já completaram os 4 splits (elegíveis para corte) aparecem PRIMEIRO!
        if (a.eligibleForCut !== b.eligibleForCut) return a.eligibleForCut ? -1 : 1;
        return (
          a.windowScore - b.windowScore ||
          a.winRatePct - b.winRatePct ||
          a.windowW - b.windowW
        );
      });
  }, [
    championship.teams,
    championship.phases,
    championship.splitHistory,
    championship.season,
    championship.game,
    career,
    partnerSet,
    filledSlotIds,
    conferenceOf,
  ]);

  // Exclui equipes parceiras E vagas que já receberam um novo clube neste split,
  // já ordenadas do PIOR para o MELHOR desempenho geral!
  const openTeams = useMemo(
    () => worstNonPartners.filter((row) => !row.alreadyReplaced).map((row) => row.team),
    [worstNonPartners],
  );

  const effectiveOutId =
    selectedOutId && openTeams.some((t) => t.id === selectedOutId)
      ? selectedOutId
      : (openTeams[0]?.id ?? "");

  // Conjunto rigoroso de times já presentes no CBLOL (nome, radical da org e tag)
  // para impedir que qualquer time da liga envie pedido de entrada para o próprio CBLOL.
  const currentLeagueIndex = useMemo(() => {
    const names = new Set<string>();
    const stems = new Set<string>();
    const tags = new Set<string>();
    const rawStems: string[] = [];

    for (const t of championship.teams) {
      const n = normPlain(t.name);
      const st = orgStem(t.name);
      if (n) names.add(n);
      if (st) {
        stems.add(st);
        if (!st.endsWith("::academy") && st.length >= 3) rawStems.push(st);
      }
      const tg = (t.tag ?? "").trim().toUpperCase();
      if (tg.length >= 2) tags.add(tg);
    }

    const isAlreadyInCblol = (name: string, tag: string): boolean => {
      const n = normPlain(name);
      const st = orgStem(name);
      const tg = tag.trim().toUpperCase();
      if (!n) return true;
      if (names.has(n) || stems.has(st)) return true;
      if (tg.length >= 2 && tags.has(tg)) return true;
      // Bloqueia variantes compostas (ex.: "Fluxo" quando "Fluxo W7M" já está na liga),
      // exceto quando o candidato é explicitamente uma equipe Academy.
      if (!st.endsWith("::academy") && st.length >= 4) {
        for (const existingStem of rawStems) {
          if (existingStem.includes(st) || st.includes(existingStem)) {
            return true;
          }
        }
      }
      return false;
    };

    return { isAlreadyInCblol };
  }, [championship.teams]);

  // Gera exatamente até 4 pedidos de entrada por split, 100% brasileiros e sem duplicatas.
  const brApplications = useMemo<BrApplication[]>(() => {
    const dedup = new Map<
      string,
      {
        name: string;
        tag: string;
        originLabel: BrApplication["originLabel"];
        logo?: string;
        roster?: Team["roster"];
      }
    >();
    const usedTags = new Set<string>();

    const tryAdd = (cand: {
      name: string;
      tag: string;
      originLabel: BrApplication["originLabel"];
      logo?: string;
      roster?: Team["roster"];
    }) => {
      if (!cand.name.trim()) return;
      if (isNonBrazilianName(cand.name)) return;
      if (/\b(fem|trainee|vorax)\b/i.test(normPlain(cand.name)) && !/vorax liberty/i.test(cand.name)) {
        return;
      }
      if (currentLeagueIndex.isAlreadyInCblol(cand.name, cand.tag)) return;
      const stem = orgStem(cand.name);
      const tagUpper = cand.tag.trim().toUpperCase();
      if (dedup.has(stem)) return;
      if (tagUpper.length >= 2 && usedTags.has(tagUpper)) return;
      dedup.set(stem, cand);
      if (tagUpper.length >= 2) usedTags.add(tagUpper);
    };

    // 1) Ex-times brasileiros da Série B / arquivados deste campeonato
    for (const ft of championship.formerTeams ?? []) {
      tryAdd({
        name: ft.name,
        tag: ft.tag || ft.name.slice(0, 3).toUpperCase(),
        originLabel: "Ex-Série B / Liga BR",
        logo: ft.logo,
        roster: ft.roster,
      });
    }

    // 2) Pool curado de orgs BR (Academy, Circuito Desafiante e orgs históricas)
    for (const org of CURATED_BR_ORGS) {
      tryAdd({
        name: org.name,
        tag: org.tag,
        originLabel: org.originLabel,
        logo: getOfficialLogo(org.name, org.tag),
      });
    }

    // 3) Catálogo local CBLOL (somente BRs reais que não estejam na liga)
    const cblolCatalog = LOCAL_REGIONS.find((r) => r.id === "CBLOL");
    for (const lt of cblolCatalog?.teams ?? []) {
      tryAdd({
        name: lt.name,
        tag: lt.tag,
        originLabel: /\bacademy\b/i.test(lt.name) ? "CBLOL Academy" : "Circuito Desafiante",
        logo: lt.logo || getOfficialLogo(lt.name, lt.tag),
      });
    }

    const splitKey = `${baseCycleId}|w${windowNonce}`;
    const candidates = Array.from(dedup.entries())
      .map(([stem, data]) => ({
        stem,
        data,
        roll: hashSeed(`${splitKey}|${stem}`),
      }))
      .sort((a, b) => a.roll - b.roll)
      .slice(0, MAX_APPLICANTS_PER_SPLIT);

    const pitches: Array<{ reason: string; summary: string; budgetK: number; culture: number }> = [
      {
        reason:
          "Projeto focado em revelar jovens talentos brasileiros da base com gaming office em São Paulo e investimento garantido para 3 splits.",
        summary: "Base BR forte · Investimento estável · Foco em desenvolvimento",
        budgetK: 14_000,
        culture: 62,
      },
      {
        reason:
          "Organização brasileira tradicional com torcida engajada e patrocinadores nacionais prontos para ampliar a audiência das conferências.",
        summary: "Grande torcida nacional · Patrocínio fechado · Estrutura completa",
        budgetK: 18_500,
        culture: 66,
      },
      {
        reason:
          "Destaque do cenário Academy/Desafiante buscando vaga na elite para manter sua line-up jovem junta e brigar por playoffs.",
        summary: "Elenco entrosado · Destaque do Academy · Custo-benefício alto",
        budgetK: 12_000,
        culture: 60,
      },
      {
        reason:
          "Grupo investidor brasileiro montou comissão técnica experiente e centro de treinamento próprio para disputar a Conferência.",
        summary: "CT próprio · Comissão técnica experiente · Projeto agressivo",
        budgetK: 16_500,
        culture: 64,
      },
    ];

    return candidates.map(({ stem, data, roll }, idx) => {
      const pitch = pitches[(roll + idx) % pitches.length];
      return {
        key: stem,
        name: data.name,
        tag: data.tag,
        originLabel: data.originLabel,
        logo: data.logo,
        roster: data.roster,
        reason: pitch.reason,
        pitchSummary: pitch.summary,
        startingBudgetK: pitch.budgetK,
        startingCulture: pitch.culture,
      };
    });
  }, [baseCycleId, windowNonce, championship.formerTeams, currentLeagueIndex]);

  const visibleApplications = useMemo(
    () => brApplications.filter((app) => !rejectedKeys.has(app.key)),
    [brApplications, rejectedKeys],
  );

  const handleReject = (app: BrApplication) => {
    const next = new Set(rejectedKeys);
    next.add(app.key);
    setRejectedKeys(next);
    try {
      localStorage.setItem(splitStorageKey, JSON.stringify(Array.from(next)));
    } catch {
      /* ignore */
    }
    toast.info(`Pedido de ${app.name} recusado para este split.`);
  };

  const handleAccept = (app: BrApplication) => {
    if (!effectiveOutId) {
      toast.error("Não há mais vagas abertas disponíveis neste split (todas são Parceiras ou já foram preenchidas).");
      return;
    }
    const targetSlotId = effectiveOutId;
    const ok = replaceNonPartnerWithGlobalApplicant(championship.id, targetSlotId, {
      name: app.name,
      tag: app.tag,
      logo: app.logo,
      roster: app.roster,
      startingBudgetK: app.startingBudgetK,
      startingCulture: app.startingCulture,
    });
    if (ok) {
      const nextRej = new Set(rejectedKeys);
      nextRej.add(app.key);
      setRejectedKeys(nextRej);

      const nextFilled = new Set(filledSlotIds);
      nextFilled.add(targetSlotId);
      setFilledSlotIds(nextFilled);

      // Avança automaticamente para a próxima vaga aberta livre
      const nextOpen = openTeams.find((t) => t.id !== targetSlotId);
      setSelectedOutId(nextOpen?.id ?? "");

      try {
        localStorage.setItem(splitStorageKey, JSON.stringify(Array.from(nextRej)));
        localStorage.setItem(filledSlotsStorageKey, JSON.stringify(Array.from(nextFilled)));
      } catch {
        /* ignore */
      }
    }
  };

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
              🏛️ Conferências &amp; Equipes Parceiras · {championship.name}
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Sem rebaixamento · Conferência Norte × Sul (estilo NFL) · Pedidos de entrada exclusivos para orgs BR (4 por split).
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

        {/* Abas */}
        {isConferences ? (
          <div className="flex border-b border-white/10 bg-black/30 px-5">
            <button
              type="button"
              onClick={() => setTab("partners")}
              className={`flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-xs font-bold uppercase tracking-wider transition ${
                tab === "partners"
                  ? "border-gold text-gold"
                  : "border-transparent text-muted-foreground hover:text-white"
              }`}
            >
              <Crown className="h-3.5 w-3.5" /> Equipes Parceiras ({partnerSet.size})
            </button>
            <button
              type="button"
              onClick={() => setTab("applications")}
              className={`flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-xs font-bold uppercase tracking-wider transition ${
                tab === "applications"
                  ? "border-emerald-400 text-emerald-400"
                  : "border-transparent text-muted-foreground hover:text-white"
              }`}
            >
              <Flag className="h-3.5 w-3.5" /> Pedidos BR ({visibleApplications.length}/
              {MAX_APPLICANTS_PER_SPLIT})
            </button>
          </div>
        ) : null}

        {/* Conteúdo */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {!isConferences ? (
            <div className="space-y-4 rounded-xl border border-gold/35 bg-gold/5 p-5 text-center">
              <Sparkles className="mx-auto h-10 w-10 text-gold" />
              <h3 className="font-display text-lg font-bold uppercase tracking-wider text-white">
                Ativar Novo Formato de Conferências (Norte × Sul)
              </h3>
              <p className="mx-auto max-w-xl text-xs leading-relaxed text-muted-foreground">
                Encerra a Série B e o rebaixamento, unificando as organizações brasileiras em{" "}
                <strong>2 Conferências (Norte e Sul)</strong> com calendário estilo NFL (jogos intra + 4 rodadas
                inter-conferência), gestão das <strong>Equipes Parceiras</strong> (200M/ano) e até{" "}
                <strong>4 pedidos de entrada por split</strong> de organizações brasileiras (Academy / Desafiante).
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
          ) : tab === "partners" ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-xs text-muted-foreground">
                <span>
                  Clique em qualquer organização para alternar o status de{" "}
                  <strong className="text-gold">Equipe Parceira (200M/ano · vaga protegida)</strong>.
                </span>
                <span className="font-mono text-[11px] font-bold text-gold">
                  👑 {partnerSet.size}/{championship.teams.length} Parceiras
                </span>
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
                            {conf} · {isP ? "200M/ano · Protegida" : "96M/ano · Vaga Aberta"}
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
              {/* Seletor de vaga aberta a substituir */}
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-300">
                    <ShieldCheck className="h-4 w-4" />
                    Pedidos de Organizações Brasileiras · {championship.season ?? "Split Atual"}
                  </div>
                  <span className="font-mono text-[10px] text-muted-foreground">
                    Máx. {MAX_APPLICANTS_PER_SPLIT} pedidos por split · Somente orgs BR fora da liga
                  </span>
                </div>

                {openTeams.length === 0 ? (
                  <p className="text-xs text-amber-300">
                    Todas as equipes atuais estão marcadas como Parceiras (ou já foram substituídas nesta janela). Desmarque uma na aba{" "}
                    <strong>Equipes Parceiras</strong> para liberar uma vaga aberta.
                  </p>
                ) : (
                  <label className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span>Se aceitar um pedido, substituir a vaga aberta de:</span>
                    <select
                      value={effectiveOutId}
                      onChange={(e) => setSelectedOutId(e.target.value)}
                      className="rounded-lg border border-white/15 bg-[#121622] px-2.5 py-1.5 text-xs font-semibold text-white outline-none focus:border-emerald-400"
                    >
                      {worstNonPartners
                        .filter((r) => !r.alreadyReplaced)
                        .map((row, idx) => (
                          <option key={row.team.id} value={row.team.id}>
                            #{idx + 1} · {row.team.name} ({row.winRatePct}% WR · {row.windowW}V-{row.windowL}D · {row.splitsCount}/4 splits{row.eligibleForCut ? " · ELEGÍVEL CORTE" : " · Em Estabilização"})
                          </option>
                        ))}
                    </select>
                  </label>
                )}
              </div>

              {/* Ranking Automático dos Piores Não-Parceiros (Janela dos Últimos 4 Splits) */}
              {worstNonPartners.length > 0 && (
                <div className="rounded-xl border border-red-500/35 bg-red-950/15 p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-red-300">
                      <TrendingDown className="h-4 w-4" />
                      Avaliação de 4 Splits · Piores Não-Parceiros
                    </div>
                    <span className="font-mono text-[10px] text-muted-foreground">
                      4 splits p/ estabilizar · Só quem fecha 4/4 entra na Zona de Corte
                    </span>
                  </div>

                  <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                    {worstNonPartners.map((row, idx) => {
                      const isSelected = effectiveOutId === row.team.id;
                      const isDanger = row.eligibleForCut && idx < 3;
                      return (
                        <div
                          key={row.team.id}
                          className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition ${
                            row.alreadyReplaced
                              ? "border-emerald-500/30 bg-emerald-950/20 opacity-75"
                              : isSelected
                                ? "border-red-400 bg-red-500/20"
                                : isDanger
                                  ? "border-red-500/30 bg-black/40 hover:border-red-400/60"
                                  : "border-white/10 bg-black/30 hover:border-white/25"
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              className={`w-12 shrink-0 text-center rounded px-1 py-0.5 font-mono text-[10px] font-black uppercase ${
                                row.alreadyReplaced
                                  ? "bg-emerald-500/20 text-emerald-300"
                                  : isDanger
                                    ? "bg-red-500/25 text-red-300"
                                    : !row.eligibleForCut
                                      ? "bg-sky-500/20 text-sky-300"
                                      : "bg-white/10 text-muted-foreground"
                              }`}
                            >
                              {row.alreadyReplaced ? "NOVO" : `#${idx + 1}`}
                            </span>
                            <TeamLogo team={row.team} size={22} />
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="truncate font-bold text-white">{row.team.name}</span>
                                {!row.alreadyReplaced && !row.eligibleForCut ? (
                                  <span className="rounded border border-sky-400/40 bg-sky-500/15 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-sky-300">
                                    🛡️ Estabilização ({row.splitsCount}/4 splits)
                                  </span>
                                ) : isDanger ? (
                                  <span className="rounded border border-red-400/50 bg-red-500/20 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-red-300">
                                    🔴 Zona de Corte (4/4 splits)
                                  </span>
                                ) : !row.alreadyReplaced ? (
                                  <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-muted-foreground">
                                    4/4 splits
                                  </span>
                                ) : null}
                              </div>
                              <div className="font-mono text-[10px] text-muted-foreground">
                                {row.conference} · Últimos 4 splits:{" "}
                                <strong className={row.winRatePct < 45 ? "text-red-300" : "text-white"}>
                                  {row.windowW}V-{row.windowL}D ({row.winRatePct}%)
                                </strong>
                                {" · "}Atual: {row.curW}V-{row.curL}D
                              </div>
                            </div>
                          </div>

                          {!row.alreadyReplaced && (
                            <button
                              type="button"
                              onClick={() => setSelectedOutId(row.team.id)}
                              className={`shrink-0 rounded border px-2 py-1 font-mono text-[10px] font-bold uppercase transition ${
                                isSelected
                                  ? "border-red-400 bg-red-500/30 text-white"
                                  : "border-white/15 bg-white/5 text-muted-foreground hover:border-red-400 hover:text-red-300"
                              }`}
                            >
                              {isSelected ? "✓ Alvo do Corte" : "Selecionar"}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {visibleApplications.length === 0 ? (
                <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6 text-center space-y-3">
                  <p className="text-xs text-muted-foreground">
                    Todos os {MAX_APPLICANTS_PER_SPLIT} pedidos de organizações brasileiras desta janela já foram
                    avaliados. Novos pedidos chegam automaticamente na virada do próximo split — ou abra uma nova rodada agora:
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      const next = windowNonce + 1;
                      setWindowNonce(next);
                      try {
                        localStorage.setItem(nonceKey, String(next));
                      } catch {
                        /* ignore */
                      }
                      toast.success("Nova janela aberta com 4 pedidos de organizações brasileiras!");
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/50 bg-emerald-500/15 px-3.5 py-2 text-xs font-bold uppercase tracking-wider text-emerald-300 hover:bg-emerald-500/25"
                  >
                    <RefreshCw className="h-3.5 w-3.5" /> Receber 4 Novos Pedidos BR
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {visibleApplications.map((app) => (
                    <div
                      key={app.key}
                      className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 transition hover:border-emerald-400/40"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <TeamLogo
                            team={{ id: app.key, name: app.name, tag: app.tag, logo: app.logo }}
                            size={34}
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-extrabold text-white">{app.name}</span>
                              <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                                🇧🇷 {app.originLabel}
                              </span>
                              <span className="font-mono text-[10px] text-muted-foreground">
                                [{app.tag}]
                              </span>
                            </div>
                            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                              {app.reason}
                            </p>
                            <div className="mt-1.5 flex flex-wrap items-center gap-3 font-mono text-[10px] text-white/75">
                              <span>💰 Caixa inicial: ${(app.startingBudgetK / 1000).toFixed(1)}M</span>
                              <span>🏛️ Cultura: {app.startingCulture}</span>
                              <span className="text-emerald-300/90">{app.pitchSummary}</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleReject(app)}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-red-300 transition hover:bg-red-500/20"
                          >
                            <XCircle className="h-3.5 w-3.5" /> Recusar
                          </button>
                          <button
                            type="button"
                            disabled={!effectiveOutId}
                            onClick={() => handleAccept(app)}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/60 bg-emerald-500/20 px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-emerald-200 transition hover:bg-emerald-500/30 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <Check className="h-3.5 w-3.5" /> Aceitar
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
