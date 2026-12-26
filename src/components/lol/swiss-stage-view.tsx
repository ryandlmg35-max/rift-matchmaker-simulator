import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, ChevronRight, Dices, X } from "lucide-react";
import type { Championship, Match, Phase, SwissConfig, Team } from "@/lib/lol/types";
import { useStore } from "@/lib/lol/store";
import { simulateForMatch } from "@/lib/lol/momentum";
import { randomResult } from "@/lib/lol/generate";
import { TeamLogo } from "./team-logo";

type Rec = { w: number; l: number };

/**
 * Calcula, rodada a rodada, o recorde PRÉ-jogo de cada partida e o recorde
 * final de cada time — base para montar o chaveamento suíço em colunas.
 */
function buildSwiss(phase: Phase) {
  const rec = new Map<string, Rec>();
  const get = (id: string) => {
    if (!rec.has(id)) rec.set(id, { w: 0, l: 0 });
    return rec.get(id)!;
  };
  const pre = new Map<string, { a: Rec; b: Rec }>();
  /** Rodada (índice) após a qual o time encerrou sua campanha. */
  const finishedAt = new Map<string, number>();
  const rounds = Array.from(new Set(phase.matches.map((m) => m.round ?? 0))).sort((a, b) => a - b);
  for (const r of rounds) {
    for (const m of phase.matches.filter((x) => (x.round ?? 0) === r)) {
      if (m.bye) {
        if (m.winnerId) get(m.winnerId).w++;
        continue;
      }
      if (!m.teamAId || !m.teamBId) continue;
      const a = get(m.teamAId);
      const b = get(m.teamBId);
      pre.set(m.id, { a: { ...a }, b: { ...b } });
      if (!m.winnerId) continue;
      const [win, lose] = m.winnerId === m.teamAId ? [a, b] : [b, a];
      win.w++;
      lose.l++;
      finishedAt.set(m.teamAId, r);
      finishedAt.set(m.teamBId, r);
    }
  }
  return { rec, pre, rounds, finishedAt };
}

function MatchRow({
  m,
  teamById,
  open,
  onToggle,
  onQuickSim,
}: {
  m: Match;
  teamById: Map<string, Team>;
  open: boolean;
  onToggle: () => void;
  onQuickSim: () => void;
}) {
  const teamA = m.teamAId ? teamById.get(m.teamAId) : undefined;
  const teamB = m.teamBId ? teamById.get(m.teamBId) : undefined;
  const wonA = !!m.winnerId && m.winnerId === m.teamAId;
  const wonB = !!m.winnerId && m.winnerId === m.teamBId;
  const isFinished = !!m.winnerId;
  const hasScore = isFinished && m.scoreA !== undefined && m.scoreB !== undefined;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onToggle}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onToggle();
        }
      }}
      aria-expanded={open}
      className={`group flex w-full cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1.5 transition-all ${
        open
          ? "border-[#d4af37]/75 bg-[#1f2433] shadow-[0_0_12px_rgba(212,175,55,0.18)]"
          : isFinished
            ? "border-white/[0.06] bg-[#141925] hover:border-[#d4af37]/45 hover:bg-[#192030]"
            : "border-white/[0.07] bg-[#161c2a] hover:border-[#d4af37]/50 hover:bg-[#1c2436]"
      }`}
      title={`${teamA?.name ?? "TBD"} vs ${teamB?.name ?? "TBD"} — clique para abrir detalhes/placar`}
    >
      {/* Lado A */}
      <div className={`flex min-w-0 flex-1 items-center gap-1.5 ${wonB ? "opacity-45" : ""}`}>
        <div className="shrink-0">
          {teamA ? (
            <TeamLogo team={teamA} size={18} />
          ) : (
            <span className="inline-flex h-[18px] w-[18px] items-center justify-center rounded bg-black/40 font-mono text-[9px] text-slate-500">
              ?
            </span>
          )}
        </div>
        <span
          className={`truncate font-display text-[11px] font-bold uppercase tracking-wide ${
            wonA ? "text-white" : isFinished ? "text-slate-400" : "text-slate-200"
          }`}
        >
          {teamA?.tag || teamA?.name || "TBD"}
        </span>
      </div>

      {/* Placar ou VS central */}
      {hasScore ? (
        <span className="shrink-0 rounded border border-white/10 bg-[#0b0e16] px-1.5 py-0.5 font-mono text-[10px] font-black tabular-nums">
          <span className={wonA ? "text-[#e5bf52]" : "text-slate-500"}>{m.scoreA}</span>
          <span className="mx-0.5 text-slate-600">-</span>
          <span className={wonB ? "text-[#e5bf52]" : "text-slate-500"}>{m.scoreB}</span>
        </span>
      ) : (
        <span className="shrink-0 font-mono text-[9px] font-bold uppercase tracking-widest text-slate-500">
          VS
        </span>
      )}

      {/* Lado B */}
      <div className={`flex min-w-0 flex-1 items-center justify-end gap-1.5 ${wonA ? "opacity-45" : ""}`}>
        <span
          className={`truncate text-right font-display text-[11px] font-bold uppercase tracking-wide ${
            wonB ? "text-white" : isFinished ? "text-slate-400" : "text-slate-200"
          }`}
        >
          {teamB?.tag || teamB?.name || "TBD"}
        </span>
        <div className="shrink-0">
          {teamB ? (
            <TeamLogo team={teamB} size={18} />
          ) : (
            <span className="inline-flex h-[18px] w-[18px] items-center justify-center rounded bg-black/40 font-mono text-[9px] text-slate-500">
              ?
            </span>
          )}
        </div>
      </div>

      {/* Ação rápida / status à direita */}
      {isFinished ? (
        <CheckCircle2
          className="h-3.5 w-3.5 shrink-0 text-emerald-400"
          aria-label="Partida finalizada"
        />
      ) : (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onQuickSim();
          }}
          title="Simular esta partida agora"
          aria-label="Simular partida"
          className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-white/10 bg-[#0d111a] text-slate-400 transition-colors hover:border-[#d4af37]/70 hover:bg-[#d4af37]/20 hover:text-[#e5bf52]"
        >
          <Dices className="h-3 w-3" />
        </button>
      )}
    </div>
  );
}

function ResultBox({
  winsCount,
  lossesCount,
  ids,
  slots,
  tone,
  teamById,
}: {
  winsCount: number;
  lossesCount: number;
  ids: string[];
  slots: number;
  tone: "win" | "lose";
  teamById: Map<string, Team>;
}) {
  const filled = [...ids, ...Array(Math.max(0, slots - ids.length)).fill(null)] as (string | null)[];
  const isWin = tone === "win";
  return (
    <div
      className={`overflow-hidden rounded-xl border shadow-lg ${
        isWin
          ? "border-emerald-500/40 bg-gradient-to-b from-[#0d2a22] to-[#0b1816] shadow-[0_12px_28px_-16px_rgba(16,185,129,0.35)]"
          : "border-rose-500/40 bg-gradient-to-b from-[#2b1116] to-[#190c10] shadow-[0_12px_28px_-16px_rgba(239,68,68,0.35)]"
      }`}
    >
      <div
        className={`flex items-center justify-between px-3 py-2 font-mono text-[11px] font-black uppercase tracking-[0.14em] ${
          isWin
            ? "bg-gradient-to-r from-[#10b981] to-[#059669] text-[#042416]"
            : "bg-gradient-to-r from-[#ef4444] to-[#dc2626] text-white"
        }`}
      >
        <span>
          {winsCount} - {lossesCount} · {isWin ? "CLASSIFICADOS" : "ELIMINADOS"}
        </span>
        <span className="text-[10px] opacity-80">
          {ids.length}/{Math.max(slots, ids.length)}
        </span>
      </div>
      <div className="space-y-2.5 p-3">
        <div
          className={`text-center font-mono text-[9px] font-bold uppercase tracking-[0.14em] ${
            isWin ? "text-emerald-300/75" : "text-rose-300/75"
          }`}
        >
          {isWin
            ? `Classificados para os playoffs (${winsCount}V - ${lossesCount}D)`
            : `Eliminados do torneio (${winsCount}V - ${lossesCount}D)`}
        </div>
        <div className="flex flex-wrap justify-center gap-1.5">
          {filled.map((id, i) => {
            const t = id ? teamById.get(id) : undefined;
            return (
              <span
                key={id ?? `e${i}`}
                title={t?.name ?? "Vaga em aberto"}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 font-mono text-[10px] font-bold uppercase tracking-wider ${
                  t
                    ? isWin
                      ? "border-emerald-400/35 bg-[#0a211b] text-emerald-100"
                      : "border-rose-400/35 bg-[#261016] text-rose-100"
                    : isWin
                      ? "border-emerald-500/20 bg-black/25 text-emerald-400/40"
                      : "border-rose-500/20 bg-black/25 text-rose-400/40"
                }`}
              >
                {t ? (
                  <>
                    <TeamLogo team={t} size={16} />
                    <span>{t.tag || t.name}</span>
                  </>
                ) : (
                  <span className="px-1.5">?</span>
                )}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** Chaveamento suíço em colunas (estilo Major/Worlds). */
export function SwissStageView({
  championship,
  phase,
  teams,
  renderMatch,
}: {
  championship: Championship;
  phase: Phase;
  teams: Team[];
  renderMatch: (matchId: string) => React.ReactNode;
}) {
  const { setMatchResult, career } = useStore();
  const cfg = phase.config as SwissConfig;
  const W = cfg.winsToAdvance;
  const L = cfg.lossesToEliminate;
  const [openId, setOpenId] = useState<string | null>(null);
  const teamById = new Map(
    [...teams, ...(championship.formerTeams ?? [])].map((t) => [t.id, t] as const),
  );
  const { rec, pre, rounds, finishedAt } = buildSwiss(phase);
  const totalTeams =
    rec.size > 0
      ? rec.size
      : phase.seededTeamIds && phase.seededTeamIds.length > 0
        ? phase.seededTeamIds.length
        : teams.length;
  const maxRounds = W + L - 1;
  const colCount = Math.max(rounds.length + 1, maxRounds + 1);

  const quickSimMatch = (m: Match) => {
    if (!m.teamAId || !m.teamBId || m.winnerId) return;
    const ratings = career[championship.game ?? "lol"];
    const { a, b } = simulateForMatch(championship, m, ratings) ?? randomResult(m.bestOf);
    const winnerId = a > b ? m.teamAId : m.teamBId;
    setMatchResult(championship.id, phase.id, m.id, winnerId, { a, b });
  };

  // Quantos times terminam com cada recorde (estimativa binomial do suíço).
  const expected = (w: number, l: number) => {
    const games = w + l - 1;
    let c = 1;
    const k = w === W ? l : w;
    for (let i = 0; i < k; i++) c = (c * (games - i)) / (i + 1);
    return Math.round((totalTeams * c) / 2 ** (games + 1));
  };

  const finishBoxes = (col: number) => {
    const boxes: React.ReactNode[] = [];
    for (let l = 0; l < L; l++) {
      if (W + l !== col) continue;
      const ids = [...rec.entries()]
        .filter(([id, r]) => r.w === W && r.l === l && finishedAt.has(id))
        .map(([id]) => id);
      boxes.push(
        <ResultBox
          key={`w${l}`}
          winsCount={W}
          lossesCount={l}
          ids={ids}
          slots={expected(W, l)}
          tone="win"
          teamById={teamById}
        />,
      );
    }
    for (let w = 0; w < W; w++) {
      if (w + L !== col) continue;
      const ids = [...rec.entries()]
        .filter(([id, r]) => r.l === L && r.w === w && finishedAt.has(id))
        .map(([id]) => id);
      boxes.push(
        <ResultBox
          key={`l${w}`}
          winsCount={w}
          lossesCount={L}
          ids={ids}
          slots={expected(w, L)}
          tone="lose"
          teamById={teamById}
        />,
      );
    }
    return boxes;
  };

  const columns = Array.from({ length: colCount }, (_, col) => {
    const r = rounds[col];
    const ms =
      r === undefined
        ? []
        : phase.matches.filter((m) => (m.round ?? 0) === r && !m.bye && m.teamAId && m.teamBId);
    const groups = new Map<string, Match[]>();
    for (const m of ms) {
      const p = pre.get(m.id);
      const key = p
        ? p.a.w === p.b.w && p.a.l === p.b.l
          ? `${p.a.w}-${p.a.l}`
          : `${p.a.w}-${p.a.l} × ${p.b.w}-${p.b.l}`
        : "?";
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(m);
    }
    const ordered = [...groups.entries()].sort(([a], [b]) => {
      const [wa = 0, la = 0] = a.split(" ")[0].split("-").map(Number);
      const [wb = 0, lb = 0] = b.split(" ")[0].split("-").map(Number);
      return wb - wa || la - lb;
    });
    const roundByes =
      r === undefined
        ? []
        : phase.matches.filter((m) => (m.round ?? 0) === r && m.bye && m.teamAId);
    const wins = finishBoxes(col).filter((b) => (b as { key: string }).key.startsWith("w"));
    const loses = finishBoxes(col).filter((b) => (b as { key: string }).key.startsWith("l"));
    if (!ordered.length && !wins.length && !loses.length) return null;
    return (
      <div key={col} className="flex min-w-0 flex-1 flex-col gap-3.5">
        {wins}
        {ordered.map(([key, list]) => {
          const [gw, gl] = key.split("-").map(Number);
          const isOpening = key === "0-0";
          const isPromotion = gw === W - 1 && gl < L - 1;
          const isElimination = gl === L - 1 && gw < W - 1;
          const isDecider = gw === W - 1 && gl === L - 1;
          const doneCount = list.filter((m) => !!m.winnerId).length;
          const formattedKey = key.includes("×") ? key : key.replace("-", " - ");

          return (
            <div
              key={key}
              className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#111520] shadow-[0_12px_28px_-16px_rgba(0,0,0,0.85)]"
            >
              <div
                className={`flex items-center justify-between border-b border-white/[0.06] px-3 py-2 font-mono text-[11px] font-extrabold uppercase tracking-[0.12em] ${
                  isDecider
                    ? "bg-gradient-to-r from-[#282012] to-[#1a1816] text-[#e5bf52]"
                    : isPromotion
                      ? "bg-gradient-to-r from-[#112620] to-[#171d29] text-emerald-300"
                      : isElimination
                        ? "bg-gradient-to-r from-[#261419] to-[#171c29] text-rose-300"
                        : "bg-[#19202e] text-slate-200"
                }`}
              >
                <span className="truncate">
                  {formattedKey}
                  {isOpening ? " · RODADA DE ABERTURA" : ""}
                  {isDecider ? " · DECISIVA" : ""}
                </span>
                <span className="ml-2 shrink-0 text-[9px] font-semibold text-slate-400">
                  {doneCount}/{list.length}
                </span>
              </div>
              <div className="space-y-1.5 p-2">
                {list.map((m) => (
                  <MatchRow
                    key={m.id}
                    m={m}
                    teamById={teamById}
                    open={openId === m.id}
                    onToggle={() => setOpenId(openId === m.id ? null : m.id)}
                    onQuickSim={() => quickSimMatch(m)}
                  />
                ))}
              </div>
            </div>
          );
        })}
        {roundByes.map((b) => {
          const t = b.teamAId ? teamById.get(b.teamAId) : undefined;
          return (
            <div
              key={b.id}
              className="rounded-lg border border-emerald-500/30 bg-emerald-950/30 px-3 py-2 font-mono text-[11px] text-emerald-300"
            >
              ✓ BYE (Vaga): <strong>{t?.tag ?? t?.name ?? "Time"}</strong>
            </div>
          );
        })}
        {loses}
      </div>
    );
  });

  const openMatch = openId ? phase.matches.find((m) => m.id === openId) : null;

  useEffect(() => {
    if (!openMatch) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openMatch]);

  const nextUnplayedMatch = openMatch
    ? phase.matches.find(
        (m) => m.id !== openMatch.id && !m.bye && m.teamAId && m.teamBId && !m.winnerId,
      ) ?? null
    : null;

  const openModal =
    openMatch && typeof document !== "undefined"
      ? createPortal(
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px] animate-in fade-in duration-150"
            onClick={() => setOpenId(null)}
          >
            <div
              className="w-full max-w-xl space-y-3 rounded-xl border border-[#d4af37]/45 bg-[#0e1118] p-4 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] pb-2.5">
                <span className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[#e5bf52]">
                  Fase Suíça · Rodada {(openMatch.round ?? 0) + 1}
                </span>
                <div className="flex items-center gap-2">
                  {nextUnplayedMatch && (
                    <button
                      type="button"
                      onClick={() => setOpenId(nextUnplayedMatch.id)}
                      className="inline-flex items-center gap-1 rounded-md border border-[#d4af37]/45 bg-[#221c10] px-2.5 py-1 font-mono text-[11px] font-bold text-[#e5bf52] transition hover:bg-[#d4af37] hover:text-[#0b0e14]"
                    >
                      Próxima partida
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setOpenId(null)}
                    aria-label="Fechar partida"
                    className="rounded-lg p-1 text-slate-400 transition hover:bg-white/10 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <div>{renderMatch(openMatch.id)}</div>
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <div className="w-full space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5 text-emerald-400">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            {W}V classifica
          </span>
          <span className="inline-flex items-center gap-1.5 text-rose-400">
            <span className="h-2 w-2 rounded-full bg-rose-400" />
            {L}D elimina
          </span>
        </div>
        <span className="text-slate-500">
          Clique no dado para simular rápido · clique no confronto para Ao Vivo / Placar
        </span>
      </div>
      <div className="grid w-full grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {columns}
      </div>
      {openModal}
    </div>
  );
}
