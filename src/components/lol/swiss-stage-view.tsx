import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronRight, X } from "lucide-react";
import type { Championship, Match, Phase, SwissConfig, Team } from "@/lib/lol/types";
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
}: {
  m: Match;
  teamById: Map<string, Team>;
  open: boolean;
  onToggle: () => void;
}) {
  const side = (id: string | null | undefined) => {
    const t = id ? teamById.get(id) : undefined;
    const won = !!m.winnerId && m.winnerId === id;
    const lost = !!m.winnerId && !!id && m.winnerId !== id;
    return (
      <span
        className={`grid h-11 w-11 place-items-center rounded-full border-2 bg-background/60 transition ${
          won
            ? "border-emerald-500 bg-emerald-500/25 shadow-[0_0_12px_-2px] shadow-emerald-500/70"
            : "border-border"
        } ${lost ? "opacity-40 grayscale" : ""}`}
        title={t?.name}
      >
        {t ? <TeamLogo team={t} size={28} /> : <span className="text-xs text-muted-foreground">?</span>}
      </span>
    );
  };
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className={`flex w-full items-center justify-between gap-2 border bg-card/80 px-3 py-1.5 transition hover:border-gold/60 ${
        open ? "border-gold" : "border-border"
      }`}
    >
      {side(m.teamAId)}
      <span className="font-display text-sm font-bold uppercase text-muted-foreground">vs</span>
      {side(m.teamBId)}
    </button>
  );
}

function ResultBox({
  label,
  ids,
  slots,
  tone,
  teamById,
}: {
  label: string;
  ids: string[];
  slots: number;
  tone: "win" | "lose";
  teamById: Map<string, Team>;
}) {
  const filled = [...ids, ...Array(Math.max(0, slots - ids.length)).fill(null)] as (string | null)[];
  return (
    <div
      className={`border-2 p-2 ${
        tone === "win" ? "border-emerald-400 bg-emerald-600/80" : "border-red-400 bg-red-700/80"
      }`}
    >
      <div className="mb-1 text-center font-display text-lg font-bold text-foreground">{label}</div>
      <div className="flex flex-wrap justify-center gap-2">
        {filled.map((id, i) => {
          const t = id ? teamById.get(id) : undefined;
          return (
            <span
              key={id ?? `e${i}`}
              className="grid h-10 w-10 place-items-center rounded-full border border-foreground/30 bg-background/40"
              title={t?.name}
            >
              {t ? (
                <TeamLogo team={t} size={26} />
              ) : (
                <span className="font-bold text-foreground/70">?</span>
              )}
            </span>
          );
        })}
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
        <ResultBox key={`w${l}`} label={`${W}-${l}`} ids={ids} slots={expected(W, l)} tone="win" teamById={teamById} />,
      );
    }
    for (let w = 0; w < W; w++) {
      if (w + L !== col) continue;
      const ids = [...rec.entries()]
        .filter(([id, r]) => r.l === L && r.w === w && finishedAt.has(id))
        .map(([id]) => id);
      boxes.push(
        <ResultBox key={`l${w}`} label={`${w}-${L}`} ids={ids} slots={expected(w, L)} tone="lose" teamById={teamById} />,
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
      <div key={col} className="flex min-w-0 flex-1 flex-col gap-4">
        {wins}
        {ordered.map(([key, list]) => {
          const [gw, gl] = key.split("-").map(Number);
          const decisive = gw === W - 1 || gl === L - 1;
          return (
            <div key={key}>
              <div
                className={`mb-1 font-display text-xl font-bold ${
                  decisive ? "text-gold" : "text-foreground"
                }`}
              >
                {key}
              </div>
              <div className="space-y-1">
                {list.map((m) => (
                  <div key={m.id}>
                    <MatchRow
                      m={m}
                      teamById={teamById}
                      open={openId === m.id}
                      onToggle={() => setOpenId(openId === m.id ? null : m.id)}
                    />
                  </div>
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
              className="rounded border border-emerald-500/30 bg-emerald-950/20 px-2.5 py-1.5 text-[11px] font-mono text-emerald-300"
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
            className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-4 backdrop-blur-[2px] animate-in fade-in duration-150"
            onClick={() => setOpenId(null)}
          >
            <div
              className="w-full max-w-xl rounded-xl border border-gold/40 bg-[#0b0c10] p-4 shadow-2xl space-y-3"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-2">
                <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-gold">
                  Fase Suíça · Rodada {(openMatch.round ?? 0) + 1}
                </span>
                <div className="flex items-center gap-2">
                  {nextUnplayedMatch && (
                    <button
                      type="button"
                      onClick={() => setOpenId(nextUnplayedMatch.id)}
                      className="inline-flex items-center gap-1 rounded border border-gold/40 bg-gold/10 px-2.5 py-1 text-[11px] font-mono font-bold text-gold transition hover:bg-gold/20"
                    >
                      Próxima partida
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setOpenId(null)}
                    aria-label="Fechar partida"
                    className="rounded-lg p-1 text-muted-foreground transition hover:bg-muted/40 hover:text-foreground"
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
      <div className="grid w-full grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {columns}
      </div>
      <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
        {W}V classifica · {L}D elimina
      </p>
      {openModal}
    </div>
  );
}
